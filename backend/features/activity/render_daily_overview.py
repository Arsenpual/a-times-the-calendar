#!/usr/bin/env python3
"""
Render a Cozy Desk Daily Overview (Calendar Timeline + Free Slots + Reminders + Tasks)
as a self-contained, static SVG image using Python's standard library only.

Security invariants:
- Reads ONLY sanitized JSON from stdin.
- Writes ONLY pure static SVG primitives to stdout (no <script>, no <foreignObject>, no external URLs).
- Escapes every user-supplied text field with html.escape(..., quote=True).
"""

from __future__ import annotations

import html
import json
import math
import sys
from datetime import datetime
from typing import Any

THAI_MONTHS = [
    "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
    "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
]

FONT_FAMILY = (
    "'Noto Sans Thai', 'Sarabun', 'Segoe UI', system-ui, -apple-system, sans-serif"
)


def esc(value: Any) -> str:
    return html.escape(str(value if value is not None else ""), quote=True)


def truncate(text: Any, max_chars: int) -> str:
    s = " ".join(str(text or "").split()).strip()
    if len(s) <= max_chars:
        return s
    return s[: max(1, max_chars - 1)].rstrip() + "…"


def format_thai_date(iso_date: str) -> str:
    try:
        dt = datetime.strptime(iso_date[:10], "%Y-%m-%d")
        return f"{dt.day} {THAI_MONTHS[dt.month - 1]} {dt.year + 543}"
    except Exception:
        return iso_date or "วันนี้"


def parse_hm_minutes(raw: Any) -> int | None:
    if not isinstance(raw, str):
        return None
    s = raw.strip()
    if not s:
        return None
    # Handle "HH:MM"
    if len(s) >= 5 and s[2] == ":" and s[:2].isdigit() and s[3:5].isdigit():
        hh, mm = int(s[:2]), int(s[3:5])
        if 0 <= hh <= 24 and 0 <= mm <= 59:
            return min(24 * 60, hh * 60 + mm)
    # Handle ISO timestamp "YYYY-MM-DDTHH:MM:SS+07:00"
    if "T" in s:
        time_part = s.split("T", 1)[1]
        if len(time_part) >= 5 and time_part[2] == ":":
            try:
                hh, mm = int(time_part[:2]), int(time_part[3:5])
                if 0 <= hh <= 24 and 0 <= mm <= 59:
                    return min(24 * 60, hh * 60 + mm)
            except ValueError:
                return None
    return None


def fmt_duration(minutes: int) -> str:
    if minutes <= 0:
        return "0 นาที"
    h, m = divmod(int(minutes), 60)
    if h and m:
        return f"{h} ชม. {m} น."
    if h:
        return f"{h} ชม."
    return f"{m} น."


def layout_overlapping_events(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Assign column index & column count for overlapping timeline blocks."""
    sorted_evs = sorted(events, key=lambda e: (e["start_min"], e["end_min"]))
    active: list[dict[str, Any]] = []
    clusters: list[list[dict[str, Any]]] = []
    current_cluster: list[dict[str, Any]] = []
    cluster_end = -1

    for ev in sorted_evs:
        if not current_cluster or ev["start_min"] < cluster_end:
            current_cluster.append(ev)
            cluster_end = max(cluster_end, ev["end_min"])
        else:
            clusters.append(current_cluster)
            current_cluster = [ev]
            cluster_end = ev["end_min"]
    if current_cluster:
        clusters.append(current_cluster)

    result: list[dict[str, Any]] = []
    for cluster in clusters:
        col_ends: list[int] = []
        for ev in cluster:
            placed_col = None
            for idx, end_m in enumerate(col_ends):
                if ev["start_min"] >= end_m:
                    placed_col = idx
                    col_ends[idx] = ev["end_min"]
                    break
            if placed_col is None:
                placed_col = len(col_ends)
                col_ends.append(ev["end_min"])
            ev["col"] = placed_col
        total_cols = max(1, len(col_ends))
        for ev in cluster:
            ev["total_cols"] = total_cols
            result.append(ev)
    return result


def render_daily_overview_svg(payload: dict[str, Any]) -> str:
    iso_date = str(payload.get("date") or "")[:10]
    thai_date = format_thai_date(iso_date)

    raw_events = payload.get("events") if isinstance(payload.get("events"), list) else []
    raw_free = payload.get("freeSlots") if isinstance(payload.get("freeSlots"), list) else []
    raw_conflicts = payload.get("conflicts") if isinstance(payload.get("conflicts"), list) else []
    raw_reminders = payload.get("reminders") if isinstance(payload.get("reminders"), list) else []
    calendar_connected = payload.get("calendarConnected", True)

    all_day_events: list[str] = []
    timed_events: list[dict[str, Any]] = []

    for ev in raw_events[:40]:
        if not isinstance(ev, dict):
            continue
        title = truncate(ev.get("title") or "(ไม่มีชื่อกิจกรรม)", 42)
        if ev.get("allDay"):
            all_day_events.append(title)
            continue
        s_min = parse_hm_minutes(ev.get("start"))
        e_min = parse_hm_minutes(ev.get("end"))
        if s_min is None or e_min is None:
            continue
        if e_min <= s_min:
            e_min = min(24 * 60, s_min + 30)
        timed_events.append({
            "title": title,
            "start_min": s_min,
            "end_min": e_min,
            "start_label": f"{s_min // 60:02d}:{s_min % 60:02d}",
            "end_label": f"{e_min // 60:02d}:{e_min % 60:02d}",
            "locked": bool(ev.get("locked")),
            "location": truncate(ev.get("location") or "", 28),
        })

    placed_events = layout_overlapping_events(timed_events)

    # Free slots (filter daytime / meaningful slots >= 30m)
    free_slots: list[dict[str, Any]] = []
    for slot in raw_free[:12]:
        if not isinstance(slot, dict):
            continue
        s_min = parse_hm_minutes(slot.get("start"))
        e_min = parse_hm_minutes(slot.get("end"))
        if s_min is None or e_min is None or e_min <= s_min:
            continue
        dur = int(slot.get("durationMinutes") or (e_min - s_min))
        free_slots.append({
            "start_min": s_min,
            "end_min": e_min,
            "start": f"{s_min // 60:02d}:{s_min % 60:02d}",
            "end": "24:00" if e_min >= 24 * 60 else f"{e_min // 60:02d}:{e_min % 60:02d}",
            "duration": dur,
        })

    # Timed reminder pins for today
    reminder_pins: list[tuple[int, str]] = []
    for rem in raw_reminders[:30]:
        if not isinstance(rem, dict):
            continue
        if rem.get("status") != "active":
            continue
        if not rem.get("isDueOnTargetDate", True):
            continue
        r_title = truncate(rem.get("title") or "Reminder", 24)
        times = rem.get("scheduledTimes") if isinstance(rem.get("scheduledTimes"), list) else []
        for t in times[:3]:
            m = parse_hm_minutes(t)
            if m is not None:
                reminder_pins.append((m, r_title))
        if not times and isinstance(rem.get("scheduledAt"), str) and " " in rem["scheduledAt"]:
            m = parse_hm_minutes(rem["scheduledAt"].split(" ", 1)[1])
            if m is not None:
                reminder_pins.append((m, r_title))

    # Determine timeline hour range (default 06:00 - 23:00, expand if needed)
    min_hour = 6
    max_hour = 23
    for ev in placed_events:
        min_hour = min(min_hour, ev["start_min"] // 60)
        max_hour = max(max_hour, math.ceil(ev["end_min"] / 60))
    for m, _ in reminder_pins:
        min_hour = min(min_hour, m // 60)
        max_hour = max(max_hour, min(24, (m // 60) + 1))
    min_hour = max(0, min(min_hour, 22))
    max_hour = max(min_hour + 6, min(24, max_hour))

    # Compute KPI stats
    total_busy_min = int(payload.get("totalBusyMinutes") or 0)
    if total_busy_min == 0 and placed_events:
        total_busy_min = sum(ev["end_min"] - ev["start_min"] for ev in placed_events)
    due_reminders = [
        r for r in raw_reminders
        if isinstance(r, dict) and r.get("status") == "active"
    ]

    # Canvas geometry
    width = 960
    pad_x = 28
    header_h = 112
    all_day_h = 34 if all_day_events else 0
    left_x = pad_x
    left_w = 532
    right_x = left_x + left_w + 22
    right_w = width - right_x - pad_x

    px_per_hour = 36
    timeline_top = header_h + 24 + all_day_h
    timeline_h = (max_hour - min_hour) * px_per_hour
    timeline_bottom = timeline_top + timeline_h

    # Estimate right column height (Reminders + Free Slots only)
    shown_reminders = due_reminders[:9]
    shown_free = [s for s in free_slots if s["end_min"] > min_hour * 60 and s["start_min"] < max_hour * 60][:6]

    right_h_reminders = 48 + max(1, len(shown_reminders)) * 34 + 14
    right_h_free = 48 + max(1, len(shown_free)) * 30 + 14
    right_total_bottom = header_h + 24 + right_h_reminders + 14 + right_h_free

    height = max(timeline_bottom + 46, right_total_bottom + 36, 600)

    parts: list[str] = []
    parts.append(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" '
        f'width="{width}" height="{height}" role="img" '
        f'aria-label="ภาพรวมประจำวัน {esc(thai_date)}">'
    )
    parts.append(
        "<defs>"
        '<linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">'
        '<stop offset="0%" stop-color="#FAF6F0"/>'
        '<stop offset="100%" stop-color="#F2E9DC"/>'
        "</linearGradient>"
        '<linearGradient id="hdrGrad" x1="0" y1="0" x2="1" y2="0">'
        '<stop offset="0%" stop-color="#3B2E26"/>'
        '<stop offset="100%" stop-color="#524034"/>'
        "</linearGradient>"
        "</defs>"
    )

    # Outer card background
    parts.append(f'<rect x="0" y="0" width="{width}" height="{height}" rx="20" fill="url(#bgGrad)"/>')
    parts.append(
        f'<rect x="1" y="1" width="{width - 2}" height="{height - 2}" rx="19" '
        f'fill="none" stroke="#D8C5AE" stroke-width="2"/>'
    )

    # Header bar
    parts.append(f'<rect x="0" y="0" width="{width}" height="{header_h}" rx="20" fill="url(#hdrGrad)"/>')
    parts.append(f'<rect x="0" y="{header_h - 20}" width="{width}" height="20" fill="url(#hdrGrad)"/>')
    parts.append(
        f'<text x="{pad_x}" y="38" fill="#F5E6D3" font-family="{FONT_FAMILY}" '
        f'font-size="13" font-weight="600" letter-spacing="0.4">COZY DESK · DAILY VISUAL OVERVIEW</text>'
    )
    parts.append(
        f'<text x="{pad_x}" y="68" fill="#FFFFFF" font-family="{FONT_FAMILY}" '
        f'font-size="24" font-weight="700">ภาพรวมประจำวัน · {esc(thai_date)}</text>'
    )

    # KPI pills in header
    kpis = [
        (f"กิจกรรม {len(timed_events) + len(all_day_events)}", "#4D7C6F"),
        (f"เวลายุ่ง {fmt_duration(total_busy_min)}", "#D97736"),
        (f"Reminder {len(due_reminders)}", "#9A5B25"),
    ]
    if raw_conflicts:
        kpis.append((f"ชนกัน {len(raw_conflicts)} คู่", "#B5472A"))

    pill_x = pad_x
    pill_y = 80
    for label, color in kpis:
        pill_w = max(84, len(label) * 7.6 + 24)
        parts.append(
            f'<rect x="{pill_x:.1f}" y="{pill_y}" width="{pill_w:.1f}" height="22" rx="11" fill="{color}"/>'
        )
        parts.append(
            f'<text x="{pill_x + pill_w / 2:.1f}" y="{pill_y + 15}" text-anchor="middle" '
            f'fill="#FFFFFF" font-family="{FONT_FAMILY}" font-size="11.5" font-weight="600">{esc(label)}</text>'
        )
        pill_x += pill_w + 8

    # Left panel container (Timeline)
    left_box_y = header_h + 16
    left_box_h = (timeline_bottom + 20) - left_box_y
    parts.append(
        f'<rect x="{left_x}" y="{left_box_y}" width="{left_w}" height="{left_box_h}" '
        f'rx="14" fill="#FFFDF9" stroke="#DFD2C0" stroke-width="1.5"/>'
    )

    # All-day strip
    if all_day_events:
        ad_y = left_box_y + 10
        parts.append(
            f'<text x="{left_x + 14}" y="{ad_y + 15}" fill="#6E6258" font-family="{FONT_FAMILY}" '
            f'font-size="11" font-weight="700">ทั้งวัน:</text>'
        )
        cx = left_x + 56
        for title in all_day_events[:3]:
            cw = min(148, len(title) * 7 + 20)
            parts.append(
                f'<rect x="{cx:.1f}" y="{ad_y}" width="{cw:.1f}" height="22" rx="6" '
                f'fill="#E8F2EE" stroke="#9DC3B8" stroke-width="1"/>'
            )
            parts.append(
                f'<text x="{cx + 8:.1f}" y="{ad_y + 15}" fill="#1F5347" font-family="{FONT_FAMILY}" '
                f'font-size="11" font-weight="600">{esc(truncate(title, 18))}</text>'
            )
            cx += cw + 6

    track_x = left_x + 58
    track_w = left_w - 74

    def min_to_y(minutes: int) -> float:
        return timeline_top + ((minutes - min_hour * 60) / 60.0) * px_per_hour

    # Hour grid lines
    for hr in range(min_hour, max_hour + 1):
        y = timeline_top + (hr - min_hour) * px_per_hour
        parts.append(
            f'<line x1="{track_x}" y1="{y:.1f}" x2="{track_x + track_w}" y2="{y:.1f}" '
            f'stroke="#ECE2D4" stroke-width="1"/>'
        )
        parts.append(
            f'<text x="{track_x - 8}" y="{y + 4:.1f}" text-anchor="end" fill="#8A7C70" '
            f'font-family="{FONT_FAMILY}" font-size="10.5" font-weight="600">{hr:02d}:00</text>'
        )

    # Free-slot subtle highlight bands
    for slot in free_slots:
        cs = max(min_hour * 60, slot["start_min"])
        ce = min(max_hour * 60, slot["end_min"])
        if ce - cs < 30:
            continue
        y1 = min_to_y(cs)
        y2 = min_to_y(ce)
        bh = max(14, y2 - y1)
        parts.append(
            f'<rect x="{track_x + 2}" y="{y1 + 2:.1f}" width="{track_w - 4}" height="{bh - 4:.1f}" '
            f'rx="8" fill="#EEF7F3" fill-opacity="0.72" stroke="#B7D8CB" stroke-dasharray="4 3" stroke-width="1"/>'
        )
        if bh >= 24:
            parts.append(
                f'<text x="{track_x + track_w - 10}" y="{y1 + bh / 2 + 4:.1f}" text-anchor="end" '
                f'fill="#3D7264" font-family="{FONT_FAMILY}" font-size="10.5" font-weight="600">'
                f'ว่าง {esc(slot["start"])}–{esc(slot["end"])} ({esc(fmt_duration(slot["duration"]))})</text>'
            )

    # Event blocks
    event_palette = [
        ("#4D7C6F", "#E6F3EE", "#1E4B40"),
        ("#D97736", "#FEF3E8", "#7C3D12"),
        ("#4F6D9A", "#EBF1FA", "#233A5C"),
        ("#8B5E83", "#F6EEF5", "#4D2B47"),
    ]
    if not calendar_connected:
        mid_y = timeline_top + timeline_h / 2
        parts.append(
            f'<rect x="{track_x + 20}" y="{mid_y - 26:.1f}" width="{track_w - 40}" height="52" '
            f'rx="10" fill="#FDF2EF" stroke="#DFB4A8" stroke-width="1"/>'
        )
        parts.append(
            f'<text x="{track_x + track_w / 2:.1f}" y="{mid_y + 4:.1f}" text-anchor="middle" '
            f'fill="#8C2F1B" font-family="{FONT_FAMILY}" font-size="12" font-weight="600">'
            f'ยังไม่ได้เชื่อมต่อ Google Calendar</text>'
        )
    elif not placed_events and not all_day_events:
        mid_y = timeline_top + timeline_h / 2
        parts.append(
            f'<text x="{track_x + track_w / 2:.1f}" y="{mid_y:.1f}" text-anchor="middle" '
            f'fill="#8A7C70" font-family="{FONT_FAMILY}" font-size="13" font-weight="600">'
            f'ไม่มีกิจกรรมลงตารางในวันนี้ (ตารางว่างทั้งวัน)</text>'
        )
    else:
        for idx, ev in enumerate(placed_events):
            accent, fill_bg, text_col = event_palette[idx % len(event_palette)]
            col_w = (track_w - 6) / ev["total_cols"]
            ex = track_x + 3 + ev["col"] * col_w
            ew = max(40, col_w - 4)
            y1 = min_to_y(ev["start_min"])
            y2 = min_to_y(ev["end_min"])
            eh = max(22, y2 - y1 - 2)
            parts.append(
                f'<rect x="{ex:.1f}" y="{y1 + 1:.1f}" width="{ew:.1f}" height="{eh:.1f}" '
                f'rx="8" fill="{fill_bg}" stroke="{accent}" stroke-width="1.3"/>'
            )
            parts.append(
                f'<rect x="{ex:.1f}" y="{y1 + 1:.1f}" width="4.5" height="{eh:.1f}" '
                f'rx="2" fill="{accent}"/>'
            )
            title_max = max(12, int((ew - 20) / 7.5))
            lock_prefix = "🔒 " if ev["locked"] else ""
            parts.append(
                f'<text x="{ex + 11:.1f}" y="{y1 + 16:.1f}" fill="{text_col}" '
                f'font-family="{FONT_FAMILY}" font-size="11.5" font-weight="700">'
                f'{esc(lock_prefix + truncate(ev["title"], title_max))}</text>'
            )
            if eh >= 34:
                meta_txt = f'{ev["start_label"]}–{ev["end_label"]}'
                if ev["location"]:
                    meta_txt += f' · {ev["location"]}'
                parts.append(
                    f'<text x="{ex + 11:.1f}" y="{y1 + 30:.1f}" fill="#5E5349" '
                    f'font-family="{FONT_FAMILY}" font-size="10">{esc(truncate(meta_txt, title_max + 4))}</text>'
                )

    # Timed reminder pins along right edge of timeline
    for m, r_title in reminder_pins[:10]:
        if m < min_hour * 60 or m > max_hour * 60:
            continue
        py = min_to_y(m)
        parts.append(
            f'<circle cx="{track_x + 3}" cy="{py:.1f}" r="4.5" fill="#D97736" stroke="#FFFDF9" stroke-width="1.5"/>'
        )

    # Right column helper: draw section card
    def draw_section_card(y_top: int, title: str, badge: str, badge_bg: str, items: list[tuple[str, str]], empty_text: str) -> int:
        row_h = 34
        body_rows = max(1, len(items))
        card_h = 46 + body_rows * row_h + 10
        parts.append(
            f'<rect x="{right_x}" y="{y_top}" width="{right_w}" height="{card_h}" '
            f'rx="14" fill="#FFFDF9" stroke="#DFD2C0" stroke-width="1.5"/>'
        )
        parts.append(
            f'<text x="{right_x + 14}" y="{y_top + 26}" fill="#29221D" '
            f'font-family="{FONT_FAMILY}" font-size="13.5" font-weight="700">{esc(title)}</text>'
        )
        bw = max(46, len(badge) * 7.2 + 16)
        parts.append(
            f'<rect x="{right_x + right_w - bw - 14:.1f}" y="{y_top + 11}" width="{bw:.1f}" height="20" rx="10" fill="{badge_bg}"/>'
        )
        parts.append(
            f'<text x="{right_x + right_w - bw / 2 - 14:.1f}" y="{y_top + 24.5}" text-anchor="middle" '
            f'fill="#FFFFFF" font-family="{FONT_FAMILY}" font-size="10.5" font-weight="600">{esc(badge)}</text>'
        )
        parts.append(
            f'<line x1="{right_x + 14}" y1="{y_top + 38}" x2="{right_x + right_w - 14}" y2="{y_top + 38}" '
            f'stroke="#EFE5D7" stroke-width="1"/>'
        )

        if not items:
            parts.append(
                f'<text x="{right_x + 14}" y="{y_top + 62}" fill="#8A7C70" '
                f'font-family="{FONT_FAMILY}" font-size="11.5">{esc(empty_text)}</text>'
            )
            return y_top + card_h

        for i, (main_txt, sub_txt) in enumerate(items):
            ry = y_top + 44 + i * row_h
            parts.append(
                f'<circle cx="{right_x + 20}" cy="{ry + 12}" r="3.5" fill="{badge_bg}"/>'
            )
            parts.append(
                f'<text x="{right_x + 31}" y="{ry + 14}" fill="#29221D" '
                f'font-family="{FONT_FAMILY}" font-size="11.5" font-weight="600">{esc(truncate(main_txt, 38))}</text>'
            )
            if sub_txt:
                parts.append(
                    f'<text x="{right_x + 31}" y="{ry + 27}" fill="#7A6D62" '
                    f'font-family="{FONT_FAMILY}" font-size="10">{esc(truncate(sub_txt, 44))}</text>'
                )
        return y_top + card_h

    # Section 1: Reminders
    rem_items: list[tuple[str, str]] = []
    for r in shown_reminders:
        sub_parts = [str(r.get("type") or "")]
        times = r.get("scheduledTimes") if isinstance(r.get("scheduledTimes"), list) else []
        if times:
            sub_parts.append(", ".join(str(t) for t in times[:3]))
        elif r.get("scheduledAt"):
            sub_parts.append(str(r["scheduledAt"]))
        if r.get("groupName"):
            sub_parts.append(str(r["groupName"]))
        rem_items.append((str(r.get("title") or "(ไม่มีชื่อ)"), " · ".join(p for p in sub_parts if p)))

    cur_y = draw_section_card(
        header_h + 16,
        "Reminders ที่เปิดอยู่",
        f"{len(due_reminders)} รายการ",
        "#D97736",
        rem_items,
        "ยังไม่มี Reminder ที่เปิดใช้งานในวันนี้",
    )

    # Section 2: Free Slots summary
    free_items = [
        (f'{s["start"]} – {s["end"]}', f'ว่าง {fmt_duration(s["duration"])}')
        for s in shown_free
    ]
    draw_section_card(
        cur_y + 14,
        "ช่วงเวลาว่างในตาราง",
        f"{len(shown_free)} ช่วง",
        "#3B7A67",
        free_items,
        "ไม่มีช่วงว่างต่อเนื่องตามเกณฑ์วันนี้",
    )

    # Footer caption
    parts.append(
        f'<text x="{pad_x}" y="{height - 14}" fill="#8A7C70" font-family="{FONT_FAMILY}" '
        f'font-size="10">Rendered by Python (Cozy Desk Overview) · อ้างอิงจากข้อมูลจริงของบัญชีคุณเท่านั้น</text>'
    )
    parts.append("</svg>")
    return "\n".join(parts)


def main() -> int:
    raw = sys.stdin.read()
    if not raw.strip():
        payload: dict[str, Any] = {}
    else:
        payload = json.loads(raw)
        if not isinstance(payload, dict):
            payload = {}
    svg = render_daily_overview_svg(payload)
    sys.stdout.write(svg)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
