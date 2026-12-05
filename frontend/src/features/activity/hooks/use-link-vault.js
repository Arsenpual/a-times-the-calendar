import { useCallback, useEffect, useRef, useState } from "react";
import { deleteLinkVaultItem, fetchLinkVault, saveLinkVaultItem } from "../api/link-vault.js";
import { defaultAttachmentLinkTitle, normalizeAttachmentUrl } from "../lib/google-sheet-links.js";

function generateLinkId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `lnk_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  }
  return `lnk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeLocalLinkItem(raw) {
  if (!raw || typeof raw !== "object") return null;
  const linkId = typeof raw.linkId === "string" && raw.linkId.trim() ? raw.linkId.trim() : null;
  const url = normalizeAttachmentUrl(raw.url);
  if (!linkId || !url) return null;
  const title = typeof raw.title === "string" && raw.title.trim()
    ? raw.title.trim().slice(0, 120)
    : defaultAttachmentLinkTitle(url);
  const note = typeof raw.note === "string" ? raw.note.trim().slice(0, 240) : "";
  const tags = Array.isArray(raw.tags)
    ? raw.tags.filter((t) => typeof t === "string" && t.trim()).map((t) => t.trim().slice(0, 40)).slice(0, 20)
    : [];
  const createdAt = typeof raw.createdAt === "string" && !Number.isNaN(Date.parse(raw.createdAt))
    ? raw.createdAt
    : new Date().toISOString();
  return { linkId, url, title, note, tags, createdAt };
}

/**
 * Account-scoped Link Vault state + Firestore sync (mirrors useActivityArchiveSync).
 */
export function useLinkVault({ userId } = {}) {
  const storageKey = `times-link-vault:${userId || "guest"}`;
  const [items, setItems] = useState([]);
  const [readyKey, setReadyKey] = useState(null);
  const [remoteKey, setRemoteKey] = useState(null);
  const [retry, setRetry] = useState(0);

  const snapshotRef = useRef(new Map());
  const pendingWritesRef = useRef(new Set());
  const pendingDeletesRef = useRef(new Set());
  const writeChainRef = useRef(Promise.resolve());

  useEffect(() => {
    let cancelled = false;
    let retryTimer;
    setReadyKey(null);
    setRemoteKey(null);
    snapshotRef.current = new Map();
    pendingWritesRef.current = new Set();
    pendingDeletesRef.current = new Set();

    try {
      const saved = JSON.parse(window.localStorage.getItem(storageKey) || "[]");
      const cleanLocal = Array.isArray(saved)
        ? saved.map(normalizeLocalLinkItem).filter(Boolean)
        : [];
      setItems(cleanLocal);
    } catch {
      setItems([]);
    }
    setReadyKey(storageKey);

    const hydrate = async () => {
      try {
        const remoteRaw = await fetchLinkVault();
        if (cancelled) return;
        const remote = (Array.isArray(remoteRaw) ? remoteRaw : [])
          .map(normalizeLocalLinkItem)
          .filter(Boolean);
        snapshotRef.current = new Map(remote.map((item) => [item.linkId, JSON.stringify(item)]));
        setItems((current) => {
          const merged = new Map(remote.map((item) => [item.linkId, item]));
          for (const item of current) {
            if (pendingWritesRef.current.has(item.linkId)) merged.set(item.linkId, item);
          }
          for (const id of pendingDeletesRef.current) merged.delete(id);
          return [...merged.values()].sort((a, b) =>
            String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
          );
        });
        setRemoteKey(storageKey);
      } catch (error) {
        if (cancelled) return;
        console.error("โหลดคลังลิ้งค์จาก Firebase ไม่สำเร็จ:", error.message);
        const delayMs = error?.retryAfterSeconds ? Math.max(15_000, error.retryAfterSeconds * 1000) : 15_000;
        retryTimer = window.setTimeout(hydrate, delayMs);
      }
    };

    if (userId) hydrate();
    return () => {
      cancelled = true;
      window.clearTimeout(retryTimer);
    };
  }, [storageKey, userId]);

  useEffect(() => {
    if (readyKey !== storageKey) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(items));
    } catch {
      // Ignore storage quota / privacy mode errors.
    }
    if (remoteKey !== storageKey || !userId) return;

    let cancelled = false;
    let timer;
    writeChainRef.current = writeChainRef.current.catch(() => {}).then(async () => {
      if (cancelled) return;
      const desired = new Map(items.map((item) => [item.linkId, JSON.stringify(item)]));
      let failed = false;
      let retryDelayMs = 15_000;

      for (const [id, json] of desired) {
        if (cancelled) return;
        if (snapshotRef.current.get(id) === json) continue;
        try {
          await saveLinkVaultItem(JSON.parse(json));
          snapshotRef.current.set(id, json);
          if (!cancelled) pendingWritesRef.current.delete(id);
        } catch (error) {
          failed = true;
          if (error?.retryAfterSeconds) retryDelayMs = Math.max(retryDelayMs, error.retryAfterSeconds * 1000);
          console.error("บันทึกคลังลิ้งค์ลง Firebase ไม่สำเร็จ:", error.message);
        }
      }

      for (const id of new Set([...snapshotRef.current.keys(), ...pendingDeletesRef.current])) {
        if (cancelled) return;
        if (desired.has(id)) continue;
        try {
          await deleteLinkVaultItem(id);
          snapshotRef.current.delete(id);
          pendingDeletesRef.current.delete(id);
        } catch (error) {
          failed = true;
          if (error?.retryAfterSeconds) retryDelayMs = Math.max(retryDelayMs, error.retryAfterSeconds * 1000);
          console.error("ลบคลังลิ้งค์จาก Firebase ไม่สำเร็จ:", error.message);
        }
      }

      if (failed && !cancelled) {
        timer = window.setTimeout(() => setRetry((value) => value + 1), retryDelayMs);
      }
    });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [items, storageKey, readyKey, remoteKey, userId, retry]);

  const addLink = useCallback(({ url, title = "", note = "", tags = [] }) => {
    const normalizedUrl = normalizeAttachmentUrl(url);
    if (!normalizedUrl) return null;
    const item = {
      linkId: generateLinkId(),
      url: normalizedUrl,
      title: String(title || "").trim().slice(0, 120) || defaultAttachmentLinkTitle(normalizedUrl),
      note: String(note || "").trim().slice(0, 240),
      tags: Array.isArray(tags) ? tags.filter(Boolean).slice(0, 20) : [],
      createdAt: new Date().toISOString()
    };
    pendingWritesRef.current.add(item.linkId);
    pendingDeletesRef.current.delete(item.linkId);
    setItems((prev) => [item, ...prev]);
    return item;
  }, []);

  const updateLink = useCallback((linkId, patch) => {
    setItems((prev) => prev.map((item) => {
      if (item.linkId !== linkId) return item;
      const nextUrl = patch.url !== undefined ? normalizeAttachmentUrl(patch.url) : item.url;
      if (!nextUrl) return item;
      const nextTitle = patch.title !== undefined
        ? (String(patch.title || "").trim().slice(0, 120) || defaultAttachmentLinkTitle(nextUrl))
        : item.title;
      const nextNote = patch.note !== undefined
        ? String(patch.note || "").trim().slice(0, 240)
        : (item.note || "");
      const nextTags = patch.tags !== undefined && Array.isArray(patch.tags)
        ? patch.tags.filter(Boolean).slice(0, 20)
        : (item.tags || []);
      pendingWritesRef.current.add(linkId);
      return { ...item, url: nextUrl, title: nextTitle, note: nextNote, tags: nextTags };
    }));
  }, []);

  const deleteLink = useCallback((linkId) => {
    pendingWritesRef.current.delete(linkId);
    pendingDeletesRef.current.add(linkId);
    setItems((prev) => prev.filter((item) => item.linkId !== linkId));
  }, []);

  return {
    items,
    onAddLink: addLink,
    onUpdateLink: updateLink,
    onDeleteLink: deleteLink
  };
}
