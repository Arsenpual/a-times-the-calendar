import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  MAX_MAP_ZOOM,
  MIN_MAP_ZOOM,
  clampMapZoom,
  fallbackTileUrl,
  latLngToWorldPixel,
  osmTileUrl,
  worldPixelToLatLng
} from "../lib/activity-location.js";

const TILE_SIZE = 256;

export default function DayViewInteractiveMap({
  coords = null,
  editable = true,
  isDark = false,
  onChangeCoords = null,
  initialZoom = DEFAULT_MAP_ZOOM,
  className = ""
}) {
  const containerRef = useRef(null);
  const effectivePin = coords || DEFAULT_MAP_CENTER;
  const [center, setCenter] = useState(() => ({ lat: effectivePin.lat, lng: effectivePin.lng }));
  const [zoom, setZoom] = useState(() => clampMapZoom(initialZoom));
  const [size, setSize] = useState({ width: 280, height: 140 });
  const [isDraggingPin, setIsDraggingPin] = useState(false);
  const [isPanning, setIsPanning] = useState(false);

  // Re-center when external coords change significantly (e.g. GPS button or search)
  const prevExternalRef = useRef(effectivePin);
  useEffect(() => {
    const prev = prevExternalRef.current;
    if (
      Math.abs(prev.lat - effectivePin.lat) > 0.00001 ||
      Math.abs(prev.lng - effectivePin.lng) > 0.00001
    ) {
      prevExternalRef.current = effectivePin;
      setCenter({ lat: effectivePin.lat, lng: effectivePin.lng });
    }
  }, [effectivePin.lat, effectivePin.lng]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize((cur) => (
          Math.abs(cur.width - rect.width) < 1 && Math.abs(cur.height - rect.height) < 1
            ? cur
            : { width: rect.width, height: rect.height }
        ));
      }
    };
    updateSize();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, []);

  const centerWorld = useMemo(
    () => latLngToWorldPixel(center.lat, center.lng, zoom),
    [center.lat, center.lng, zoom]
  );

  const pinWorld = useMemo(
    () => latLngToWorldPixel(effectivePin.lat, effectivePin.lng, zoom),
    [effectivePin.lat, effectivePin.lng, zoom]
  );

  const pinScreen = {
    x: size.width / 2 + (pinWorld.x - centerWorld.x),
    y: size.height / 2 + (pinWorld.y - centerWorld.y)
  };

  const tiles = useMemo(() => {
    const topLeftX = centerWorld.x - size.width / 2;
    const topLeftY = centerWorld.y - size.height / 2;
    const minTileX = Math.floor(topLeftX / TILE_SIZE);
    const maxTileX = Math.floor((topLeftX + size.width) / TILE_SIZE);
    const minTileY = Math.floor(topLeftY / TILE_SIZE);
    const maxTileY = Math.floor((topLeftY + size.height) / TILE_SIZE);

    const list = [];
    for (let tx = minTileX; tx <= maxTileX; tx += 1) {
      for (let ty = minTileY; ty <= maxTileY; ty += 1) {
        const src = osmTileUrl(zoom, tx, ty);
        if (!src) continue;
        list.push({
          key: `${zoom}/${tx}/${ty}`,
          src,
          fallbackSrc: fallbackTileUrl(zoom, tx, ty),
          left: Math.round(tx * TILE_SIZE - topLeftX),
          top: Math.round(ty * TILE_SIZE - topLeftY)
        });
      }
    }
    return list;
  }, [centerWorld.x, centerWorld.y, size.width, size.height, zoom]);

  const handleViewportPointerDown = (event) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.stopPropagation();
    const startX = event.clientX;
    const startY = event.clientY;
    const startCenterWorld = { ...centerWorld };
    let moved = false;

    const handleMove = (moveEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      moved = true;
      setIsPanning(true);
      const next = worldPixelToLatLng(startCenterWorld.x - dx, startCenterWorld.y - dy, zoom);
      setCenter(next);
    };

    const handleUp = (upEvent) => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      setIsPanning(false);
      // Click without dragging moves the pin to the clicked position
      if (!moved && editable && onChangeCoords && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const offsetX = upEvent.clientX - rect.left - rect.width / 2;
        const offsetY = upEvent.clientY - rect.top - rect.height / 2;
        const nextCoords = worldPixelToLatLng(
          startCenterWorld.x + offsetX,
          startCenterWorld.y + offsetY,
          zoom
        );
        prevExternalRef.current = nextCoords;
        onChangeCoords(nextCoords);
      }
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };

  const handlePinPointerDown = (event) => {
    if (!editable || !onChangeCoords) return;
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.stopPropagation();
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const startPinWorld = { ...pinWorld };
    setIsDraggingPin(true);

    const handleMove = (moveEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      const nextCoords = worldPixelToLatLng(startPinWorld.x + dx, startPinWorld.y + dy, zoom);
      prevExternalRef.current = nextCoords;
      onChangeCoords(nextCoords);
    };

    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      setIsDraggingPin(false);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };

  const handleZoomBy = (delta, event) => {
    event.stopPropagation();
    setZoom((current) => clampMapZoom(current + delta));
  };

  const handleRecenter = (event) => {
    event.stopPropagation();
    setCenter({ lat: effectivePin.lat, lng: effectivePin.lng });
  };

  return (
    <div
      ref={containerRef}
      className={`activity-day-view-imap${isPanning ? " is-panning" : ""}${isDraggingPin ? " is-dragging-pin" : ""}${editable ? " is-editable" : ""}${className ? ` ${className}` : ""}`}
      draggable={false}
      onPointerDown={handleViewportPointerDown}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => {
        event.stopPropagation();
        setZoom((current) => clampMapZoom(current + 1));
      }}
      role="application"
      aria-label="แผนที่แบบโต้ตอบได้ — ลากเพื่อเลื่อนแผนที่ หรือคลิก/ลากหมุดเพื่อเปลี่ยนตำแหน่ง"
    >
      <div className="activity-day-view-imap-tiles" aria-hidden="true">
        {tiles.map((tile) => (
          <img
            key={tile.key}
            src={tile.src}
            alt=""
            draggable={false}
            loading="lazy"
            referrerPolicy="origin"
            onError={(event) => {
              if (tile.fallbackSrc && event.currentTarget.dataset.fallbackUsed !== "1") {
                event.currentTarget.dataset.fallbackUsed = "1";
                event.currentTarget.src = tile.fallbackSrc;
              }
            }}
            style={{ left: `${tile.left}px`, top: `${tile.top}px` }}
          />
        ))}
      </div>

      <button
        type="button"
        className={`activity-day-view-imap-pin${isDraggingPin ? " is-dragging" : ""}`}
        style={{ left: `${pinScreen.x}px`, top: `${pinScreen.y}px` }}
        draggable={false}
        onPointerDown={handlePinPointerDown}
        onClick={(event) => event.stopPropagation()}
        aria-label={editable ? "ลากหมุดเพื่อย้ายตำแหน่งสถานที่" : "ตำแหน่งสถานที่"}
        title={editable ? "ลากหมุด หรือคลิกบนแผนที่เพื่อย้ายตำแหน่ง" : "ตำแหน่งสถานที่"}
      >
        <svg viewBox="0 0 28 36" width="24" height="31" aria-hidden="true">
          <path
            d="M14 1C7.37 1 2 6.37 2 13c0 8.5 12 21.5 12 21.5S26 21.5 26 13C26 6.37 20.63 1 14 1Z"
            fill="#e11d48"
            stroke="#ffffff"
            strokeWidth="2.2"
          />
          <circle cx="14" cy="13" r="4.4" fill="#ffffff" />
        </svg>
      </button>

      <div
        className="activity-day-view-imap-controls"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={(event) => handleZoomBy(1, event)}
          disabled={zoom >= MAX_MAP_ZOOM}
          aria-label="ซูมเข้า"
          title="ซูมเข้า (+)"
        >
          +
        </button>
        <button
          type="button"
          onClick={(event) => handleZoomBy(-1, event)}
          disabled={zoom <= MIN_MAP_ZOOM}
          aria-label="ซูมออก"
          title="ซูมออก (−)"
        >
          −
        </button>
        <button
          type="button"
          onClick={handleRecenter}
          aria-label="กลับไปที่หมุด"
          title="จัดกึ่งกลางที่หมุด"
        >
          ◎
        </button>
      </div>

      <span className="activity-day-view-imap-attrib" aria-hidden="true">
        © OSM · z{zoom}
      </span>
    </div>
  );
}
