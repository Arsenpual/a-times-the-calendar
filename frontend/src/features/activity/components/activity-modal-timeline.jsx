import React, { useEffect, useRef } from "react";
import { clampNumber, minutesToTime } from "../lib/quick-activity-parser.js";

const PX_PER_HOUR = 28;
const pad2 = (n) => String(n).padStart(2, "0");

/**
 * Interactive 24-hour day timeline shown inside the expanded ActivityModal drawer.
 * Displays real existing activities on the selected date as busy blocks, and lets
 * the user drag the new/edited activity block to move or resize its start/end time.
 */
export default function ActivityModalTimeline({
  title,
  startMin,
  endMin,
  overnight,
  color,
  busyBlocks = [],
  onChangeTimes
}) {
  const scrollRef = useRef(null);
  const trackRef = useRef(null);
  const dragRef = useRef(null);
  const initializedScrollRef = useRef(false);

  const safeStart = Number.isFinite(startMin) ? startMin : 540;
  const safeEnd = Number.isFinite(endMin) ? endMin : 600;
  const effEnd = overnight || safeEnd <= safeStart ? safeEnd + 1440 : safeEnd;
  const shownEnd = Math.min(effEnd, 1440);

  useEffect(() => {
    if (scrollRef.current && !initializedScrollRef.current) {
      initializedScrollRef.current = true;
      scrollRef.current.scrollTop = Math.max(0, (safeStart / 60) * PX_PER_HOUR - 72);
    }
  }, [safeStart]);

  const startDrag = (mode) => (event) => {
    event.stopPropagation();
    event.preventDefault();
    scrollRef.current?.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      mode,
      startY: event.clientY,
      originStart: safeStart,
      originEffEnd: effEnd
    };
  };

  const handlePointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const deltaMin = Math.round((((event.clientY - drag.startY) / PX_PER_HOUR) * 60) / 15) * 15;
    if (drag.mode === "move") {
      const duration = Math.max(15, drag.originEffEnd - drag.originStart);
      const nextStart = clampNumber(drag.originStart + deltaMin, 0, 1425);
      const nextEnd = (nextStart + duration) % 1440;
      onChangeTimes(minutesToTime(nextStart), minutesToTime(nextEnd));
    } else {
      const nextEffEnd = clampNumber(drag.originEffEnd + deltaMin, drag.originStart + 15, drag.originStart + 1425);
      onChangeTimes(minutesToTime(drag.originStart), minutesToTime(nextEffEnd % 1440));
    }
  };

  const endDrag = (event) => {
    if (!dragRef.current || dragRef.current.pointerId !== event.pointerId) return;
    scrollRef.current?.releasePointerCapture?.(event.pointerId);
    dragRef.current = null;
  };

  const handleTrackClick = (event) => {
    if (event.target.closest(".aah-block")) return;
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect) return;
    const relY = event.clientY - rect.top;
    const clickedMin = clampNumber(Math.floor(((relY / PX_PER_HOUR) * 60) / 15) * 15, 0, 1425);
    const duration = Math.max(15, effEnd - safeStart);
    onChangeTimes(minutesToTime(clickedMin), minutesToTime((clickedMin + duration) % 1440));
  };

  const blockTop = (safeStart / 60) * PX_PER_HOUR;
  const blockHeight = Math.max(((shownEnd - safeStart) / 60) * PX_PER_HOUR, 22);

  return (
    <div
      ref={scrollRef}
      className="aah-tl"
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <div
        ref={trackRef}
        className="aah-tl-track"
        style={{ height: 24 * PX_PER_HOUR }}
        onClick={handleTrackClick}
      >
        {Array.from({ length: 24 }, (_, hour) => (
          <div
            className="aah-hour"
            key={hour}
            style={{ top: hour * PX_PER_HOUR, height: PX_PER_HOUR }}
          >
            {pad2(hour)}
          </div>
        ))}

        {busyBlocks.map((block) => (
          <div
            className="aah-busy"
            key={block.id}
            title={`${block.title} (${block.actualStartTime}–${block.actualEndTime})`}
            style={{
              top: (block.startMin / 60) * PX_PER_HOUR,
              height: Math.max(((block.endMin - block.startMin) / 60) * PX_PER_HOUR, 16)
            }}
          >
            {block.title}
          </div>
        ))}

        <div
          className="aah-block"
          style={{
            top: blockTop,
            height: blockHeight,
            background: color || "#2f5bd8"
          }}
          onPointerDown={startDrag("move")}
        >
          <div className="aah-block-title">{title || "กิจกรรมใหม่"}</div>
          <div className="aah-block-time">
            {minutesToTime(safeStart)}–{minutesToTime(safeEnd)}
            {overnight ? " (+1 วัน)" : ""}
          </div>
          <div
            className="aah-grip"
            onPointerDown={startDrag("resize")}
            aria-label="ลากเพื่อปรับเวลาสิ้นสุด"
          />
        </div>
      </div>
    </div>
  );
}
