import { useState, useRef, useLayoutEffect } from "react";

const CSS = `
.aap{--ink:#1f2a37;--mute:#6b7685;--line:#e3e7ec;--bg:#f5f6f8;--card:#fff;--accent:#2f5bd8;--soft:#e8eefc;--warn:#b45309;--warnbg:#fff4e0;--danger:#c0392b;--dangerbg:#fdecea;
font-family:"Noto Sans Thai","Sarabun",system-ui,sans-serif;color:var(--ink);background:var(--bg);min-height:780px;position:relative;overflow:hidden}
.aap *{box-sizing:border-box}
.aap button{font-family:inherit}
.aap__bar{display:flex;align-items:center;gap:12px;padding:14px 20px;background:var(--card);border-bottom:1px solid var(--line)}
.aap__views{display:flex;gap:4px;margin-right:auto}
.aap__view{padding:6px 12px;border-radius:8px;font-size:14px;color:var(--mute)}
.aap__view--on{background:var(--soft);color:var(--accent);font-weight:600}
.aap__vault{font-size:13px;color:var(--mute)}
.aap__grid{display:grid;grid-template-columns:repeat(7,1fr);gap:1px;background:var(--line);margin:16px 20px 8px;border:1px solid var(--line);border-radius:12px;overflow:hidden}
.aap__day{background:var(--card);min-height:250px;padding:8px;font-size:12px;color:var(--mute)}
.aap__ev{display:block;width:100%;text-align:left;margin-top:6px;padding:5px 7px;border-radius:6px;border:0;border-left:4px solid;background:#f3f5f9;color:var(--ink);font-size:12px;cursor:context-menu}
.aap__ev:focus-visible{outline:2px solid var(--accent)}
.aap__ev small{display:block;color:var(--mute);font-size:11px}
.aap__hint{margin:0 20px;font-size:13px;color:var(--mute)}
.aap__veil{position:absolute;inset:0;z-index:10}
.aap__card{position:absolute;z-index:11;width:328px;background:var(--card);border-radius:14px;border:1px solid var(--line);box-shadow:0 14px 44px rgba(0,0,0,.24);overflow:visible}

.aap__head{padding:12px 14px 10px;display:grid;gap:7px}
.aap__badges{display:flex;gap:6px;flex-wrap:wrap}
.aap__badge{font-size:11px;padding:2px 8px;border-radius:999px;background:#eef0f4;color:var(--mute)}
.aap__badge--lock{background:var(--warnbg);color:var(--warn)}
.aap__titlerow{display:flex;align-items:center;gap:8px;position:relative}
.aap__dotbtn{border:0;background:none;padding:4px;cursor:pointer;display:flex;align-items:center;gap:2px;color:var(--mute);font-size:10px;border-radius:6px}
.aap__dotbtn:hover:not(:disabled){background:var(--bg)}
.aap__dot{width:13px;height:13px;border-radius:50%;flex:none}
.aap__title{flex:1;text-align:left;border:0;background:none;font-size:16px;font-weight:600;color:var(--ink);padding:3px 4px;border-radius:6px;cursor:text}
.aap__title:hover:not(:disabled){background:var(--bg)}
.aap__titlein{flex:1;font:600 16px inherit;font-family:inherit;border:0;border-bottom:2px solid var(--accent);outline:0;padding:2px 4px;min-width:0}
.aap__time{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--mute);flex-wrap:wrap}
.aap__timebtn{border:0;background:none;font-size:13px;color:var(--ink);padding:3px 5px;border-radius:6px;cursor:pointer}
.aap__timebtn:hover:not(:disabled){background:var(--bg)}
.aap__in{font-family:inherit;font-size:13px;padding:4px 6px;border:1px solid var(--line);border-radius:7px;min-width:0}
.aap__in:focus{outline:2px solid #bcd0ff;border-color:var(--accent)}
.aap__tags{display:flex;flex-wrap:wrap;gap:5px;align-items:center}
.aap__tag{background:#eef0f4;border-radius:999px;padding:2px 8px;font-size:12px}
.aap__tag button{border:0;background:none;color:var(--mute);cursor:pointer;margin-left:3px;padding:0}
.aap__taginput{width:84px;font:12px inherit;font-family:inherit;border:1px dashed #b7c0cc;border-radius:999px;padding:2px 8px;outline:0}
.aap__taginput:focus{border-color:var(--accent)}
.aap__menu{position:absolute;z-index:20;left:0;top:100%;margin-top:4px;background:#fff;border:1px solid var(--line);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.16);padding:5px;min-width:160px}
.aap__opt{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:7px;cursor:pointer;font-size:13px;border:0;background:none;width:100%;text-align:left}
.aap__opt:hover{background:var(--bg)}

.aap__scope{margin:0 14px 8px;display:grid;gap:6px}
.aap__seg{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--line);border-radius:9px;overflow:hidden}
.aap__seg button{border:0;background:#fff;padding:7px 8px;font-size:13px;cursor:pointer;color:var(--mute)}
.aap__seg button.on{background:var(--soft);color:var(--accent);font-weight:600}
.aap__note{font-size:12px;border-radius:8px;padding:6px 9px;background:var(--warnbg);color:var(--warn);margin:0 14px 8px}

.aap__tier{border-top:1px solid var(--line);padding:8px 10px}
.aap__icons{display:grid;gap:4px}
.aap__icons--4{grid-template-columns:repeat(4,1fr)}
.aap__icons--3{grid-template-columns:repeat(3,1fr)}
.aap__act{display:flex;flex-direction:column;align-items:center;gap:2px;border:0;background:none;padding:7px 2px;border-radius:9px;cursor:pointer;color:var(--ink);font-size:11px}
.aap__act span:first-child{font-size:18px;line-height:1.1}
.aap__act:hover:not(:disabled){background:var(--bg)}
.aap__act:focus-visible,.aap__del:focus-visible,.aap__ev:focus-visible{outline:2px solid var(--accent)}
.aap__act:disabled,.aap__del:disabled{opacity:.38;cursor:not-allowed}
.aap__act--on{background:var(--soft);color:var(--accent)}
.aap__act--unlock{background:var(--warnbg);color:var(--warn);font-weight:600}
.aap__week{display:grid;grid-template-columns:repeat(7,1fr);gap:3px;margin-top:6px;padding:8px 4px 4px;background:#f8f9fb;border-radius:10px}
.aap__wk{display:flex;flex-direction:column;align-items:center;gap:3px;border:0;background:none;font-size:11px;color:var(--mute);cursor:pointer;padding:3px 0;border-radius:8px}
.aap__wk:hover{background:var(--soft)}
.aap__wk i{width:14px;height:14px;border-radius:50%;border:2px solid #c9d0da;display:block}
.aap__wk.cur i{background:var(--accent);border-color:var(--accent)}
.aap__tier--danger{background:var(--dangerbg);border-radius:0 0 14px 14px;padding:8px 10px}
.aap__del{position:relative;overflow:hidden;width:100%;border:1px solid #efb9b3;background:#fff;color:var(--danger);font-size:13px;font-weight:600;padding:8px;border-radius:9px;cursor:pointer}
.aap__del .aap__fill{position:absolute;left:0;top:0;bottom:0;width:0;background:#f5c6c1;z-index:0}
.aap__del.hold .aap__fill{width:100%;transition:width .7s linear}
.aap__del span{position:relative;z-index:1}
.aap__tiny{font-size:11px;color:var(--mute);text-align:center;margin-top:4px}
.aap__toast{position:absolute;z-index:30;left:50%;bottom:18px;transform:translateX(-50%);background:#1f2a37;color:#fff;padding:9px 16px;border-radius:10px;font-size:13px}

@media(max-width:700px){
 .aap__grid{display:none}
 .aap__card{left:0 !important;right:0;top:auto !important;bottom:0;width:auto;border-radius:16px 16px 0 0}
}
`;

const WD = ["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"];
const DATES = [7, 8, 9, 10, 11, 12, 13];
const pad = (n) => String(n).padStart(2, "0");
const fmt = (m) => pad(Math.floor(m / 60) % 24) + ":" + pad(m % 60);
const toMin = (t) => parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3), 10);
const SERIES_WARN = 10;
const durText = (s, e) => {
  const m = (e <= s ? e + 1440 : e) - s;
  const h = Math.floor(m / 60), r = m % 60;
  return (h ? h + " ชม." : "") + (h && r ? " " : "") + (r ? r + " น." : "");
};

const CATS = [
  { id: 1, name: "งาน", color: "#2f5bd8" },
  { id: 2, name: "ส่วนตัว", color: "#d9486b" },
  { id: 3, name: "เรียน", color: "#2e9e6b" },
  { id: 4, name: "สุขภาพ", color: "#e08a1e" },
];

const START = [
  { id: 1, day: 0, s: 600, e: 660, title: "ประชุมทีม", catId: 1, tags: ["งาน", "สัปดาห์"], series: 12, locked: false },
  { id: 2, day: 2, s: 840, e: 930, title: "ติวสอบ", catId: 3, tags: ["เรียน"], series: 0, locked: false },
  { id: 3, day: 3, s: 780, e: 840, title: "ส่งรายงานลูกค้า", catId: 1, tags: ["ด่วน"], series: 0, locked: true },
  { id: 4, day: 4, s: 1080, e: 1200, title: "ออกกำลังกาย", catId: 4, tags: [], series: 30, locked: false },
];

function Card({ ev, patch, act, close }) {
  const [edit, setEdit] = useState(null);
  const [scope, setScope] = useState("this");
  const [week, setWeek] = useState(false);
  const [armed, setArmed] = useState(false);
  const [hold, setHold] = useState(false);
  const [tagText, setTagText] = useState("");
  const timer = useRef(null);
  const cat = CATS.find((c) => c.id === ev.catId);
  const ro = ev.locked;
  const all = ev.series > 0 && scope === "all";

  const onKey = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      if (edit) setEdit(null);
      else if (week) setWeek(false);
      else close();
      return;
    }
    if (e.target.tagName === "INPUT") return;
    const keys = ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(e.key)) return;
    const els = [...e.currentTarget.querySelectorAll("[data-nav]:not(:disabled)")];
    const i = els.indexOf(document.activeElement);
    let n = i;
    if (e.key === "Home") n = 0;
    else if (e.key === "End") n = els.length - 1;
    else if (e.key === "ArrowDown" || e.key === "ArrowRight") n = (i + 1) % els.length;
    else n = (i - 1 + els.length) % els.length;
    e.preventDefault();
    els[n]?.focus();
  };

  const startHold = () => {
    if (ro) return;
    setHold(true);
    timer.current = setTimeout(() => act("delete", { all }), 700);
  };
  const endHold = () => { clearTimeout(timer.current); setHold(false); };
  const delKey = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (armed) act("delete", { all });
      else setArmed(true);
    }
  };
  const addTag = () => {
    const t = tagText.trim();
    if (t && !ev.tags.includes(t) && ev.tags.length < 20) patch({ tags: [...ev.tags, t] });
    setTagText("");
  };

  return (
    <div onKeyDown={onKey}>
      <div className="aap__head">
        <div className="aap__badges">
          {ev.locked && <span className="aap__badge aap__badge--lock">🔒 ล็อกอยู่</span>}
          {ev.series > 0 && <span className="aap__badge">🔁 ซ้ำ {ev.series} ครั้ง</span>}
        </div>

        <div className="aap__titlerow">
          <button className="aap__dotbtn" data-nav disabled={ro} onClick={() => setEdit(edit === "cat" ? null : "cat")} aria-label="เปลี่ยนหมวดหมู่">
            <span className="aap__dot" style={{ background: cat.color }} />▾
          </button>
          {edit === "cat" && (
            <div className="aap__menu">
              {CATS.map((c) => (
                <button key={c.id} className="aap__opt" onClick={() => { patch({ catId: c.id }); setEdit(null); }}>
                  <span className="aap__dot" style={{ background: c.color }} />{c.name}{c.id === ev.catId ? " ✓" : ""}
                </button>
              ))}
            </div>
          )}
          {edit === "title" ? (
            <input className="aap__titlein" autoFocus defaultValue={ev.title}
              onBlur={(e) => { patch({ title: e.target.value.trim() || ev.title }); setEdit(null); }}
              onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
          ) : (
            <button className="aap__title" data-nav disabled={ro} onClick={() => setEdit("title")}>{ev.title}</button>
          )}
        </div>

        <div className="aap__time">
          {edit === "time" ? (
            <>
              <input className="aap__in" type="time" autoFocus value={fmt(ev.s)} onChange={(e) => e.target.value && patch({ s: toMin(e.target.value) })} />–
              <input className="aap__in" type="time" value={fmt(ev.e)} onChange={(e) => e.target.value && patch({ e: toMin(e.target.value) })} />
              <button className="aap__timebtn" onClick={() => setEdit(null)}>✓</button>
            </>
          ) : (
            <>
              <button className="aap__timebtn" data-nav disabled={ro} onClick={() => setEdit("time")}>
                {WD[ev.day]}. {DATES[ev.day]} ธ.ค. · {fmt(ev.s)}–{fmt(ev.e)}
              </button>
              <span>{durText(ev.s, ev.e)}{ev.e <= ev.s ? " · จบวันถัดไป" : ""}</span>
            </>
          )}
        </div>

        <div className="aap__tags">
          {ev.tags.map((t) => (
            <span className="aap__tag" key={t}>#{t}{!ro && <button onClick={() => patch({ tags: ev.tags.filter((x) => x !== t) })} aria-label={`ลบ ${t}`}>✕</button>}</span>
          ))}
          {!ro && (
            <input className="aap__taginput" placeholder="+ แท็ก" value={tagText}
              onChange={(e) => setTagText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(); } }} />
          )}
        </div>
      </div>

      {ev.series > 0 && (
        <div className="aap__scope">
          <div className="aap__seg" role="group" aria-label="ขอบเขต">
            <button data-nav className={scope === "this" ? "on" : ""} onClick={() => setScope("this")}>แค่ครั้งนี้</button>
            <button data-nav className={scope === "all" ? "on" : ""} onClick={() => setScope("all")}>ทั้งชุด</button>
          </div>
        </div>
      )}
      {ro && <div className="aap__note">🔒 แก้ไข ย้าย และลบถูกปิดไว้จนกว่าจะปลดล็อก</div>}

      <div className="aap__tier">
        <div className="aap__icons aap__icons--4">
          <button className="aap__act" data-nav disabled={ro} onClick={() => act("edit", { all })}><span>✎</span><span>แก้ไข</span></button>
          <button className={"aap__act" + (week ? " aap__act--on" : "")} data-nav disabled={ro} onClick={() => setWeek(!week)}><span>📅</span><span>ย้ายวัน</span></button>
          <button className="aap__act" data-nav onClick={() => act("dup", { all })}><span>⧉</span><span>สำเนา</span></button>
          <button className="aap__act" data-nav disabled={ro || ev.day === 6} onClick={() => act("next", { all })}><span>→</span><span>พรุ่งนี้</span></button>
        </div>
        {week && !ro && (
          <div className="aap__week" role="group" aria-label="เลือกวัน">
            {WD.map((w, i) => (
              <button key={w} data-nav className={"aap__wk" + (i === ev.day ? " cur" : "")} onClick={() => act("moveTo", { day: i, all })}>
                {w}<i />{DATES[i]}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="aap__tier">
        <div className="aap__icons aap__icons--3">
          {ev.locked ? (
            <button className="aap__act aap__act--unlock" data-nav onClick={() => act("unlock")}><span>🔓</span><span>ปลดล็อก</span></button>
          ) : (
            <button className="aap__act" data-nav onClick={() => act("lock")}><span>🔒</span><span>ล็อก</span></button>
          )}
          <button className="aap__act" data-nav onClick={() => act("archive")}><span>🗄</span><span>เก็บเข้าคลัง</span></button>
          <button className="aap__act" data-nav onClick={() => act("gcal")}><span>↗</span><span>เปิดใน GCal</span></button>
        </div>
      </div>

      <div className="aap__tier aap__tier--danger">
        {all && ev.series >= SERIES_WARN && (
          <div className="aap__note" style={{ margin: "0 0 8px" }}>⚠ ชุดนี้มี {ev.series} ครั้ง การลบจะซิงก์ไปลบใน Google Calendar ทั้งหมด</div>
        )}
        <button
          className={"aap__del" + (hold ? " hold" : "")}
          data-nav disabled={ro}
          onPointerDown={startHold} onPointerUp={endHold} onPointerLeave={endHold}
          onKeyDown={delKey} onBlur={() => setArmed(false)}
        >
          <i className="aap__fill" />
          <span>🗑 {armed ? "กด Enter อีกครั้งเพื่อลบ" : all ? `ลบทั้งชุด ${ev.series} ครั้ง` : "ลบกิจกรรม"}</span>
        </button>
        {!ro && <div className="aap__tiny">กดค้างเพื่อลบ หรือกด Enter สองครั้ง</div>}
      </div>
    </div>
  );
}

export default function ActivityPopupMockup() {
  const root = useRef(null);
  const cardRef = useRef(null);
  const press = useRef(null);
  const [events, setEvents] = useState(START);
  const [open, setOpen] = useState(null); // {id,x,y}
  const [vault, setVault] = useState(0);
  const [toast, setToast] = useState("");
  const toastTimer = useRef(null);

  const say = (m) => {
    setToast(m);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2200);
  };
  const ev = open && events.find((x) => x.id === open.id);

  // keep the card inside the viewport, also after the card grows
  useLayoutEffect(() => {
    if (!open || !cardRef.current || !root.current) return;
    const c = root.current.getBoundingClientRect();
    const el = cardRef.current;
    const w = el.offsetWidth, h = el.offsetHeight;
    let left = Math.min(Math.max(8, open.x), c.width - w - 8);
    let top = open.y + h > c.height - 8 ? open.y - h : open.y;
    top = Math.min(Math.max(8, top), Math.max(8, c.height - h - 8));
    el.style.left = left + "px";
    el.style.top = top + "px";
  });

  const openAt = (e, id) => {
    e.preventDefault();
    const c = root.current.getBoundingClientRect();
    setOpen({ id, x: e.clientX - c.left, y: e.clientY - c.top });
  };
  const openByKey = (e, id) => {
    if (e.key === "Enter" || (e.key === "F10" && e.shiftKey) || e.key === "ContextMenu") {
      e.preventDefault();
      const r = e.currentTarget.getBoundingClientRect();
      const c = root.current.getBoundingClientRect();
      setOpen({ id, x: r.left - c.left + 12, y: r.bottom - c.top + 4 });
    }
  };
  const patch = (p) => setEvents((l) => l.map((x) => (x.id === open.id ? { ...x, ...p } : x)));
  const close = () => setOpen(null);

  const act = (type, o = {}) => {
    const tail = o.all ? " (ทั้งชุด)" : "";
    if (type === "edit") { say("เปิดหน้าต่างแก้ไขเต็ม" + tail); close(); }
    else if (type === "moveTo") { patch({ day: o.day }); say(`ย้ายไปวัน ${WD[o.day]}. ${DATES[o.day]} ธ.ค.` + tail); }
    else if (type === "next") { patch({ day: Math.min(6, ev.day + 1) }); say("เลื่อนไปวันถัดไป" + tail); }
    else if (type === "dup") {
      setEvents((l) => [...l, { ...ev, id: Date.now(), series: 0, locked: false, title: ev.title + " (สำเนา)" }]);
      say("ทำสำเนาแล้ว"); close();
    }
    else if (type === "lock") { patch({ locked: true }); say("ล็อกกิจกรรมแล้ว"); }
    else if (type === "unlock") { patch({ locked: false }); say("ปลดล็อกแล้ว"); }
    else if (type === "archive") { setEvents((l) => l.filter((x) => x.id !== ev.id)); setVault((v) => v + 1); say("เก็บเข้าคลังกิจกรรมแล้ว"); close(); }
    else if (type === "gcal") { say("เปิด Google Calendar ในแท็บใหม่"); close(); }
    else if (type === "delete") {
      setEvents((l) => l.filter((x) => x.id !== ev.id));
      say(o.all ? `ลบทั้งชุด ${ev.series} ครั้งแล้ว` : "ลบกิจกรรมแล้ว"); close();
    }
  };

  const cat = (id) => CATS.find((c) => c.id === id);

  return (
    <div className="aap" ref={root}>
      <style>{CSS}</style>
      <div className="aap__bar">
        <div className="aap__views">
          {["1 วัน", "7 วัน", "เดือน", "4 สัปดาห์"].map((v, i) => (
            <span key={v} className={"aap__view" + (i === 1 ? " aap__view--on" : "")}>{v}</span>
          ))}
        </div>
        <span className="aap__vault">🗄 คลังกิจกรรม: {vault}</span>
      </div>

      <div className="aap__grid">
        {WD.map((w, i) => (
          <div className="aap__day" key={w}>
            {w} {DATES[i]}
            {events.filter((x) => x.day === i).sort((a, b) => a.s - b.s).map((x) => (
              <button
                key={x.id} className="aap__ev" style={{ borderColor: cat(x.catId).color }}
                onContextMenu={(e) => openAt(e, x.id)}
                onKeyDown={(e) => openByKey(e, x.id)}
                onTouchStart={(e) => {
                  const t = e.touches[0];
                  press.current = setTimeout(() => openAt({ preventDefault() {}, clientX: t.clientX, clientY: t.clientY }, x.id), 500);
                }}
                onTouchEnd={() => clearTimeout(press.current)}
              >
                {x.title} {x.locked ? "🔒" : ""}{x.series ? "🔁" : ""}
                <small>{fmt(x.s)}–{fmt(x.e)}</small>
              </button>
            ))}
          </div>
        ))}
      </div>
      <p className="aap__hint">คลิกขวาที่กิจกรรมเพื่อเปิดเมนู (คีย์บอร์ด: โฟกัสแล้วกด Enter · มือถือ: กดค้าง) · ลองกับ "ประชุมทีม" (ซ้ำ), "ส่งรายงานลูกค้า" (ล็อก) และ "ออกกำลังกาย" (ซ้ำ 30 ครั้ง)</p>

      {open && ev && (
        <>
          <div className="aap__veil" onClick={close} onContextMenu={(e) => { e.preventDefault(); close(); }} />
          <div className="aap__card" ref={cardRef} role="dialog" aria-label={`เมนูกิจกรรม ${ev.title}`} style={{ left: open.x, top: open.y }}>
            <Card key={ev.id} ev={ev} patch={patch} act={act} close={close} />
          </div>
        </>
      )}
      {toast && <div className="aap__toast" role="status">{toast}</div>}
    </div>
  );
}
