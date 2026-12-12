import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_MAP_CENTER,
  formatCoords,
  geocodePlaceName,
  isLikelyOnlineOrNonGeographicLocation,
  normalizeActivityLocationInput,
  parseActivityLocation
} from "../lib/activity-location.js";
import DayViewInteractiveMap from "./day-view-interactive-map.jsx";

export function LocationPinIcon({ size = 12 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="activity-day-view-location-icon"
    >
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.3" />
    </svg>
  );
}

/**
 * Unified inline map + GPS/location editor rendered directly inside the
 * Day View activity card (.activity-day-view-event-body).
 * Supports zoom in/out, panning, moving the pin directly on the map,
 * GPS lookup, and place search — while never allowing storage in the Vault.
 */
export default function DayViewLocationCard({
  entry,
  location = "",
  isEditing = false,
  isDark = false,
  onSaveLocation,
  onCloseEditor
}) {
  const inputRef = useRef(null);
  const existingParsed = useMemo(() => parseActivityLocation(location), [location]);

  const [locationInput, setLocationInput] = useState(() => (
    existingParsed?.coords
      ? formatCoords(existingParsed.coords.lat, existingParsed.coords.lng)
      : (existingParsed?.raw || "")
  ));
  const [labelInput, setLabelInput] = useState(() => (
    existingParsed?.coords && existingParsed.label !== formatCoords(existingParsed.coords.lat, existingParsed.coords.lng)
      ? existingParsed.label
      : ""
  ));
  const [resolvedCoords, setResolvedCoords] = useState(() => existingParsed?.coords || null);
  const [pendingViewCoords, setPendingViewCoords] = useState(null);
  const [locating, setLocating] = useState(false);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Sync local state when saved location changes externally
  useEffect(() => {
    const parsed = parseActivityLocation(location);
    setLocationInput(
      parsed?.coords
        ? formatCoords(parsed.coords.lat, parsed.coords.lng)
        : (parsed?.raw || "")
    );
    setLabelInput(
      parsed?.coords && parsed.label !== formatCoords(parsed.coords.lat, parsed.coords.lng)
        ? parsed.label
        : ""
    );
    setResolvedCoords(parsed?.coords || null);
    setPendingViewCoords(null);
    setError("");
  }, [location, isEditing]);

  // Auto-geocode text-only geographic locations (rate-limited, cached, and abortable)
  useEffect(() => {
    if (!existingParsed || existingParsed.coords || resolvedCoords) return undefined;
    if (isLikelyOnlineOrNonGeographicLocation(existingParsed.raw)) return undefined;
    let cancelled = false;
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    geocodePlaceName(existingParsed.raw, { background: true, signal: controller?.signal })
      .then((found) => {
        if (!cancelled && found) {
          setResolvedCoords({ lat: found.lat, lng: found.lng });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      controller?.abort();
    };
  }, [existingParsed, resolvedCoords]);

  useEffect(() => {
    if (!isEditing) return undefined;
    if (!entry?.isLocked) inputRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === "Escape") onCloseEditor?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isEditing, entry?.isLocked, onCloseEditor]);

  const normalizedEditValue = useMemo(
    () => normalizeActivityLocationInput(locationInput, labelInput),
    [locationInput, labelInput]
  );
  const editParsed = useMemo(
    () => parseActivityLocation(normalizedEditValue),
    [normalizedEditValue]
  );

  const activeMapCoords = isEditing
    ? (editParsed?.coords || resolvedCoords || DEFAULT_MAP_CENTER)
    : (pendingViewCoords || existingParsed?.coords || resolvedCoords || DEFAULT_MAP_CENTER);

  const activeDisplayLabel = isEditing
    ? (editParsed?.label || "คลิกหรือลากหมุดบนแผนที่")
    : (
        pendingViewCoords
          ? (existingParsed?.label && existingParsed.label !== formatCoords(existingParsed.coords?.lat || 0, existingParsed.coords?.lng || 0)
              ? existingParsed.label
              : formatCoords(pendingViewCoords.lat, pendingViewCoords.lng))
          : (existingParsed?.label || formatCoords(activeMapCoords.lat, activeMapCoords.lng))
      );

  const activeExternalUrl = useMemo(() => {
    const query = pendingViewCoords
      ? `${pendingViewCoords.lat},${pendingViewCoords.lng}`
      : isEditing && editParsed
        ? editParsed.query
        : existingParsed?.query || `${activeMapCoords.lat},${activeMapCoords.lng}`;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }, [pendingViewCoords, isEditing, editParsed, existingParsed, activeMapCoords.lat, activeMapCoords.lng]);

  const handleMapMovePin = (nextCoords) => {
    if (entry?.isLocked || saving) return;
    if (isEditing) {
      setResolvedCoords(nextCoords);
      setLocationInput(formatCoords(nextCoords.lat, nextCoords.lng));
      if (error) setError("");
      return;
    }
    setPendingViewCoords(nextCoords);
  };

  const handleUseCurrentGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setError("เบราว์เซอร์นี้ไม่รองรับการดึงพิกัด GPS");
      return;
    }
    setLocating(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextCoords = {
          lat: position.coords.latitude,
          lng: position.coords.longitude
        };
        setResolvedCoords(nextCoords);
        setLocationInput(formatCoords(nextCoords.lat, nextCoords.lng));
        setLocating(false);
      },
      (geoError) => {
        setLocating(false);
        if (geoError?.code === 1) {
          setError("กรุณาอนุญาตสิทธิ์เข้าถึงตำแหน่ง (Location) ในเบราว์เซอร์");
        } else {
          setError("ไม่สามารถดึงพิกัด GPS ปัจจุบันได้ กรุณาลองใหม่หรือลากหมุดบนแผนที่");
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleSearchPlace = async () => {
    const query = locationInput.trim();
    if (!query || searching || saving) return;
    setSearching(true);
    setError("");
    try {
      const found = await geocodePlaceName(query);
      if (!found) {
        setError("ไม่พบสถานที่นี้ ลองพิมพ์ชื่อให้ชัดเจนขึ้นหรือลากหมุดบนแผนที่");
        return;
      }
      setResolvedCoords({ lat: found.lat, lng: found.lng });
      setLocationInput(formatCoords(found.lat, found.lng));
      if (!labelInput.trim() && found.displayName) {
        setLabelInput(found.displayName);
      }
    } catch {
      setError("ค้นหาสถานที่ไม่ได้ชั่วคราว สามารถลากหมุดบนแผนที่ได้โดยตรง");
    } finally {
      setSearching(false);
    }
  };

  const handleSaveEditor = async (event) => {
    event.preventDefault();
    if (saving || entry?.isLocked) return;
    let valueToSave = normalizedEditValue;
    if (!valueToSave && resolvedCoords) {
      valueToSave = normalizeActivityLocationInput(
        formatCoords(resolvedCoords.lat, resolvedCoords.lng),
        labelInput
      );
    }
    if (!valueToSave) {
      setError("กรุณาคลิก/ลากหมุดบนแผนที่ หรือระบุพิกัด/ชื่อสถานที่");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const ok = await onSaveLocation?.(entry, valueToSave);
      if (ok !== false) {
        onCloseEditor?.();
      }
    } catch (saveError) {
      setError(saveError?.message || "บันทึกสถานที่/GPS ไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveViewMovedPin = async () => {
    if (!pendingViewCoords || saving || entry?.isLocked) return;
    const preservedLabel =
      existingParsed?.coords && existingParsed.label !== formatCoords(existingParsed.coords.lat, existingParsed.coords.lng)
        ? existingParsed.label
        : (!existingParsed?.coords && existingParsed?.label ? existingParsed.label : "");
    const valueToSave = normalizeActivityLocationInput(
      formatCoords(pendingViewCoords.lat, pendingViewCoords.lng),
      preservedLabel
    );
    setSaving(true);
    setError("");
    try {
      const ok = await onSaveLocation?.(entry, valueToSave);
      if (ok !== false) {
        setPendingViewCoords(null);
      }
    } catch (saveError) {
      setError(saveError?.message || "บันทึกพิกัดใหม่ไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (saving || entry?.isLocked) return;
    setSaving(true);
    setError("");
    try {
      const ok = await onSaveLocation?.(entry, "");
      if (ok !== false) {
        onCloseEditor?.();
      }
    } catch (removeError) {
      setError(removeError?.message || "ลบสถานที่/GPS ไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={`activity-day-view-event-map-wrap${isEditing ? " is-editing activity-day-view-location-popover" : ""}`}
      draggable={false}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <DayViewInteractiveMap
        coords={activeMapCoords}
        editable={!entry?.isLocked && !saving}
        isDark={isDark}
        onChangeCoords={handleMapMovePin}
      />

      {!isEditing && !entry?.isLocked && Boolean(existingParsed) && (
        <button
          type="button"
          className="activity-day-view-map-quick-remove"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            handleRemove();
          }}
          disabled={saving}
          aria-label="ลบสถานที่/แผนที่"
          title="ลบสถานที่/แผนที่"
        >
          ×
        </button>
      )}

      <div className="activity-day-view-event-map-footer">
        <span className="activity-day-view-event-map-label" title={existingParsed?.raw || activeDisplayLabel}>
          <LocationPinIcon size={10} />
          <span>{activeDisplayLabel}</span>
        </span>
        {!isEditing && pendingViewCoords ? (
          <span className="activity-day-view-map-inline-save">
            <button
              type="button"
              className="activity-day-view-map-save-btn"
              onClick={handleSaveViewMovedPin}
              disabled={saving}
            >
              {saving ? "กำลังบันทึก…" : "บันทึกพิกัด"}
            </button>
            <button
              type="button"
              className="activity-day-view-map-cancel-btn"
              onClick={() => setPendingViewCoords(null)}
              disabled={saving}
              aria-label="ยกเลิกการย้ายหมุด"
              title="ยกเลิกการย้ายหมุด"
            >
              ✕
            </button>
          </span>
        ) : (
          <a
            href={activeExternalUrl}
            target="_blank"
            rel="noopener noreferrer"
            draggable={false}
            className="activity-day-view-event-map-open"
            title={`เปิด ${activeDisplayLabel} ใน Google Maps`}
          >
            เปิดแผนที่ ↗
          </a>
        )}
      </div>

      {isEditing && (
        <div className="activity-day-view-location-inline-editor">
          {!entry?.isLocked ? (
            <form className="activity-day-view-location-compact-form" onSubmit={handleSaveEditor}>
              <div className="activity-day-view-location-compact-row">
                <input
                  ref={inputRef}
                  type="text"
                  className="activity-day-view-location-compact-input"
                  placeholder="ชื่อสถานที่ / พิกัด / ลิงก์ Maps…"
                  value={locationInput}
                  onChange={(event) => {
                    setLocationInput(event.target.value);
                    if (error) setError("");
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !locationInput.includes(",") && !/^https?:\/\//i.test(locationInput.trim())) {
                      event.preventDefault();
                      handleSearchPlace();
                    }
                  }}
                  disabled={saving}
                  aria-label="พิกัด GPS หรือชื่อสถานที่"
                />
                <button
                  type="button"
                  className="activity-day-view-location-search-btn"
                  onClick={handleSearchPlace}
                  disabled={searching || saving || !locationInput.trim()}
                  title="ค้นหาสถานที่บนแผนที่"
                >
                  {searching ? "…" : "ค้นหา"}
                </button>
                <button
                  type="button"
                  className="activity-day-view-location-gps-btn"
                  onClick={handleUseCurrentGps}
                  disabled={locating || saving}
                  aria-label="ใช้ตำแหน่ง GPS ปัจจุบัน"
                  title="ใช้ตำแหน่ง GPS ปัจจุบัน"
                >
                  <LocationPinIcon size={11} />
                  <span>{locating ? "…" : "GPS"}</span>
                </button>
                <button
                  type="button"
                  className="activity-day-view-location-close-btn"
                  onClick={onCloseEditor}
                  aria-label="ปิดเครื่องมือแผนที่"
                  title="ปิด"
                >
                  ✕
                </button>
              </div>

              <div className="activity-day-view-location-compact-row">
                <input
                  type="text"
                  className="activity-day-view-location-compact-input"
                  placeholder="ชื่อแสดงบนการ์ด (ไม่บังคับ)"
                  value={labelInput}
                  onChange={(event) => setLabelInput(event.target.value)}
                  disabled={saving}
                  aria-label="ชื่อสถานที่ (ไม่บังคับ)"
                />
                {Boolean(existingParsed) && (
                  <button
                    type="button"
                    className="activity-day-view-location-remove-btn"
                    onClick={handleRemove}
                    disabled={saving}
                    title="ลบพิกัด/สถานที่"
                  >
                    ลบ
                  </button>
                )}
                <button
                  type="submit"
                  className="activity-day-view-location-save-btn"
                  disabled={saving || (!normalizedEditValue && !resolvedCoords)}
                >
                  {saving ? "…" : "บันทึก"}
                </button>
              </div>

              {error && <p className="activity-day-view-sheet-popover-error" role="alert">{error}</p>}
            </form>
          ) : (
            <div className="activity-day-view-location-locked-row">
              <p className="activity-day-view-sheet-popover-note">
                กิจกรรมนี้ถูกล็อกอยู่ — ปลดล็อกก่อนแก้ไขพิกัด
              </p>
              <button
                type="button"
                className="activity-day-view-location-close-btn"
                onClick={onCloseEditor}
                aria-label="ปิดเครื่องมือแผนที่"
              >
                ✕
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
