import { useState, useRef, useEffect, useLayoutEffect } from "react";

const CSS = `
.chh{--paper:rgba(255,251,244,.94);--ink:#2b2420;--mute:#85766b;--line:#e8dfd2;--accent:#2f6f6a;--soft:#dcece9;--gold:#e0a21e;--danger:#b5372b;
font-family:"Noto Sans Thai","Sarabun",system-ui,sans-serif;color:var(--ink);position:relative;overflow:hidden;min-height:780px;background:#3b3029;outline:0;user-select:none}
.chh *{box-sizing:border-box}
.chh button{font-family:inherit;color:inherit}
.chh__canvas{position:absolute;inset:0;overflow:hidden;cursor:grab;touch-action:none}
.chh__canvas:active{cursor:grabbing}
.chh__world{position:absolute;left:0;top:0;width:800px;height:440px;transform-origin:0 0;transition:transform .35s ease}
.chh__world--drag{transition:none}
@media(prefers-reduced-motion:reduce){.chh__world{transition:none}}
.chh__room{position:absolute;width:200px;height:220px;border:3px solid #6b5444;padding:6px 8px;font-size:11px;color:rgba(43,36,32,.55);font-weight:600}
.chh__obj{position:absolute;width:44px;height:44px;margin:-22px 0 0 -22px;display:grid;place-items:center;font-size:28px;border-radius:50%}
.chh__obj--near{background:rgba(255,255,255,.55);box-shadow:0 0 0 3px var(--gold)}
.chh__char{position:absolute;margin:-16px 0 0 -16px;font-size:30px;transition:left .08s linear,top .08s linear;z-index:3}
.chh__tint{position:absolute;inset:0;pointer-events:none;z-index:1;transition:background .4s}

.chh__navstrip{position:absolute;z-index:20;left:0;right:0;top:0;height:30px;background:#1f2a37;color:#cbd5e1;font-size:12px;display:flex;align-items:center;padding:0 14px}
.chh__top{position:absolute;z-index:20;left:12px;right:12px;display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap}
.chh__pill{background:var(--paper);backdrop-filter:blur(6px);border-radius:14px;box-shadow:0 4px 16px rgba(0,0,0,.28);border:1px solid var(--line)}
.chh__cap{border:0;padding:9px 14px;font-size:14px;font-weight:700;cursor:pointer;display:flex;gap:6px;align-items:center}
.chh__modes{display:flex;padding:4px;gap:2px}
.chh__mode{border:0;background:none;border-radius:10px;padding:6px 12px;font-size:13px;cursor:pointer;color:var(--mute);display:flex;gap:6px;align-items:center}
.chh__mode--on{background:var(--accent);color:#fff;font-weight:600}
.chh__mbadge{background:#fff;color:var(--accent);border-radius:9px;min-width:18px;height:18px;line-height:18px;font-size:11px;font-weight:700;text-align:center;padding:0 4px}
.chh__mode:not(.chh__mode--on) .chh__mbadge{background:var(--danger);color:#fff}
.chh__end{border:0;background:var(--danger);color:#fff;border-radius:12px;padding:9px 14px;font-size:13px;font-weight:600;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.28)}
.chh__panel{position:absolute;z-index:25;left:12px;min-width:260px;padding:12px;display:grid;gap:10px;font-size:13px}
.chh__row{display:flex;align-items:center;justify-content:space-between;gap:10px}
.chh__seg{display:inline-flex;border:1px solid var(--line);border-radius:9px;overflow:hidden}
.chh__seg button{border:0;background:#fff;padding:6px 12px;font-size:13px;cursor:pointer;color:var(--mute)}
.chh__seg button.on{background:var(--soft);color:var(--accent);font-weight:700}
.chh__btn{border:1px solid var(--line);background:#fff;border-radius:9px;padding:6px 11px;font-size:13px;cursor:pointer}
.chh__btn:hover{background:#f1eadd}
:where(.chh button):focus-visible{outline:2px solid var(--accent);outline-offset:2px}

.chh__rail{position:absolute;z-index:20;left:12px;display:grid;gap:8px}
.chh__ring{position:relative;width:52px;height:52px;border:0;padding:0;cursor:pointer;border-radius:50%;background:var(--paper);box-shadow:0 4px 14px rgba(0,0,0,.28)}
.chh__ring svg{position:absolute;inset:4px;width:44px;height:44px}
.chh__ring .ic{position:absolute;inset:0;display:grid;place-items:center;font-size:18px;padding-bottom:7px}
.chh__ring em{position:absolute;left:0;right:0;bottom:7px;text-align:center;font-style:normal;font-size:9px;font-weight:700}
.chh__ring--done{background:#e6f3ea}
.chh__ringtip{position:absolute;left:60px;top:50%;transform:translateY(-50%);background:var(--ink);color:#fff;font-size:12px;border-radius:8px;padding:4px 9px;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .12s}
.chh__ring:hover .chh__ringtip,.chh__ring:focus-visible .chh__ringtip{opacity:1}
.chh__pin{position:absolute;z-index:26;left:76px;padding:12px;width:260px;display:grid;gap:8px;font-size:13px}
.chh__pin label{display:flex;gap:8px;align-items:flex-start;cursor:pointer}

.chh__mini{position:absolute;z-index:20;right:12px;bottom:12px;width:214px;padding:8px;display:grid;gap:6px;opacity:.62;transition:opacity .2s}
.chh__mini:hover,.chh__mini:focus-within{opacity:1}
.chh__grid{display:grid;grid-template-columns:repeat(4,1fr);gap:3px}
.chh__cell{position:relative;border:2px solid transparent;border-radius:7px;background:#f1eadd;height:44px;font-size:10px;cursor:pointer;padding:0;display:grid;place-items:center;line-height:1.1}
.chh__cell--here{background:#dcece9}
.chh__cell--cam{border-color:var(--accent)}
.chh__cell--due{background:#fbe9b7;border-color:var(--gold);animation:chh-pulse 1.4s ease-in-out infinite}
@keyframes chh-pulse{50%{box-shadow:0 0 0 4px rgba(224,162,30,.35)}}
@media(prefers-reduced-motion:reduce){.chh__cell--due{animation:none}}
.chh__cell b{position:absolute;top:-6px;right:-5px;background:var(--gold);color:#3b2a00;border-radius:9px;min-width:17px;height:17px;line-height:17px;font-size:10px;text-align:center}
.chh__cell i{position:absolute;bottom:1px;right:3px;font-style:normal;font-size:11px}
.chh__tools{display:flex;gap:4px;justify-content:space-between;align-items:center}
.chh__tools .chh__btn{padding:4px 8px;font-size:12px}

.chh__stack{position:absolute;z-index:20;left:50%;bottom:14px;transform:translateX(-50%);display:grid;gap:8px;justify-items:center;width:min(640px,calc(100% - 260px))}
@media(max-width:900px){.chh__stack{width:calc(100% - 24px);bottom:150px}}
.chh__toast{padding:8px 14px;font-size:13px;background:var(--ink);color:#fff;border-radius:12px;animation:chh-in .2s ease-out}
@keyframes chh-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.chh__toast{animation:none}}
.chh__island{padding:9px 14px;font-size:14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:center;max-width:100%;transition:all .2s}
.chh__key{display:inline-grid;place-items:center;min-width:26px;height:26px;border-radius:7px;background:var(--ink);color:#fff;font-weight:700;font-size:13px;padding:0 6px}
.chh__key--btn{border:0;cursor:pointer}
.chh__drive{display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:center}
.chh__gear{display:inline-flex;gap:3px}
.chh__gear span{width:22px;height:22px;border-radius:6px;display:grid;place-items:center;font-size:12px;font-weight:700;background:#eee6d8;color:var(--mute)}
.chh__gear span.on{background:var(--accent);color:#fff}
.chh__speed{font-weight:700;font-variant-numeric:tabular-nums}
.chh__hint{font-size:12px;color:var(--mute)}
.chh__help{position:absolute;z-index:40;inset:0;display:grid;place-items:center;background:rgba(0,0,0,.4)}
.chh__card{background:#fff;border-radius:16px;padding:18px 20px;width:min(380px,90%);display:grid;gap:8px;font-size:14px}
.chh__card h3{margin:0}
`;

const ROOMS = [
  { n: "ห้องทำงาน", s: "ทำงาน", c: "#cfdcc9", g: "ห้องทำงาน: เดินไปโต๊ะคอมแล้วกด E เพื่อนั่งทำงาน" },
  { n: "ห้องนอนใหญ่", s: "นอน", c: "#d9cfe6", g: "ห้องนอน: เตียงใช้บันทึกการนอน และมีสมุดแจ้งเตือนข้างเตียง" },
  { n: "ห้องพักผ่อน", s: "พักผ่อน", c: "#ecd9c0", g: "ห้องพักผ่อน: นั่งโซฟาพักได้เลย" },
  { n: "ห้องครัว", s: "ครัว", c: "#f0e4b8", g: "ห้องครัว: นั่งโต๊ะอาหารได้ และมีสมุดแจ้งเตือนประจำห้อง" },
  { n: "ห้องออกกำลังกาย", s: "ออกกำลัง", c: "#cde0e8", g: "ห้องออกกำลังกาย: ยกบาร์เบลล์ที่มุมห้อง" },
  { n: "ห้องน้ำ", s: "น้ำ", c: "#d3e8e4", g: "ห้องน้ำ: อาบน้ำให้สดชื่น" },
  { n: "โถงทางเข้า", s: "ทางเข้า", c: "#e6d6c4", g: "โถงทางเข้า: รดน้ำต้นไม้ 5 กระถาง และตรวจตู้ไปรษณีย์" },
  { n: "โรงจอดรถ", s: "โรงรถ", c: "#cfd2d6", g: "โรงจอดรถ: ขึ้นรถสีเขียวแล้วขับสำรวจได้" },
];
const OBJS = [
  { id: "desk", room: 0, x: 100, y: 110, e: "💻", k: "sit", lab: "โต๊ะคอม", verb: "นั่งทำงาน", leave: "ลุกจากโต๊ะคอม" },
  { id: "bed", room: 1, x: 300, y: 110, e: "🛏", k: "sit", lab: "เตียงนอน", verb: "นอนพัก", leave: "ลุกจากเตียงนอน" },
  { id: "nb1", room: 1, x: 370, y: 190, e: "📓", k: "note", lab: "สมุดประจำห้อง" },
  { id: "sofa", room: 2, x: 500, y: 110, e: "🛋", k: "sit", lab: "โซฟา", verb: "นั่งโซฟา", leave: "ลุกจากโซฟา" },
  { id: "dine", room: 3, x: 700, y: 110, e: "🍽", k: "sit", lab: "โต๊ะอาหาร", verb: "นั่งเก้าอี้โต๊ะอาหาร", leave: "ลุกจากเก้าอี้โต๊ะอาหาร" },
  { id: "nb2", room: 3, x: 760, y: 190, e: "📓", k: "note", lab: "สมุดประจำห้อง" },
  { id: "gym", room: 4, x: 100, y: 330, e: "🏋", k: "lift", lab: "บาร์เบลล์" },
  { id: "shower", room: 5, x: 300, y: 330, e: "🚿", k: "shower", lab: "ฝักบัว" },
  { id: "plants", room: 6, x: 470, y: 330, e: "🪴", k: "water", lab: "ต้นไม้" },
  { id: "mail", room: 6, x: 560, y: 390, e: "📮", k: "mail", lab: "ตู้ไปรษณีย์" },
  { id: "car", room: 7, x: 700, y: 330, e: "🚗", k: "drive", lab: "รถสีเขียว" },
];
const MODES = ["Activity", "Reminder", "Cozy Desk"];
const roomAt = (x, y) => Math.min(3, Math.floor(x / 200)) + (y >= 220 ? 4 : 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function Ring({ pct, color, icon, text, label, done, onClick }) {
  return (
    <button className={"chh__ring" + (done ? " chh__ring--done" : "")} onClick={onClick} aria-label={label}>
      <svg viewBox="0 0 44 44" aria-hidden="true">
        <circle cx="22" cy="22" r="18" fill="none" stroke="#e3e7ec" strokeWidth="4" />
        <circle cx="22" cy="22" r="18" fill="none" stroke={color} strokeWidth="4" strokeLinecap="round"
          strokeDasharray={`${Math.max(0, Math.min(1, pct)) * 113.1} 113.1`} transform="rotate(-90 22 22)" />
      </svg>
      <span className="ic">{icon}</span><em>{text}</em>
      <span className="chh__ringtip">{label}</span>
    </button>
  );
}

export default function CozyDeskHudMockup() {
  const root = useRef(null);
  const vp = useRef(null);
  const [size, setSize] = useState({ w: 900, h: 700 });
  const [ch, setCh] = useState({ x: 150, y: 170 });
  const [act, setAct] = useState(null);
  const [cam, setCam] = useState("follow");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [light, setLight] = useState("บ่าย");
  const [sound, setSound] = useState(true);
  const [navOn, setNavOn] = useState(false);
  const [capOpen, setCapOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [water, setWater] = useState(3);
  const [sleep, setSleep] = useState(false);
  const [due, setDue] = useState({ 1: 2, 3: 1 });
  const [ai, setAi] = useState([
    { id: 1, t: "สรุปประชุมทีม (MR. Zettascaleเขียนสรุปแล้ว)", done: false },
    { id: 2, t: "จัดตารางสัปดาห์หน้า", done: false },
  ]);
  const [toast, setToast] = useState(null);
  const [drive, setDrive] = useState({ g: "P", v: 0 });
  const dragStart = useRef(null);
  const toastT = useRef(null);
  const driveT = useRef(null);

  useLayoutEffect(() => {
    const m = () => { if (vp.current) { const r = vp.current.getBoundingClientRect(); setSize({ w: r.width, h: r.height }); } };
    m();
    window.addEventListener("resize", m);
    return () => window.removeEventListener("resize", m);
  }, []);
  useEffect(() => { root.current && root.current.focus(); }, []);

  const say = (icon, text) => {
    setToast({ icon, text, id: Date.now() });
    clearTimeout(toastT.current);
    toastT.current = setTimeout(() => setToast(null), 3000);
  };

  const here = roomAt(ch.x, ch.y);
  const near = !act ? OBJS.map((o) => ({ o, d: Math.hypot(o.x - ch.x, o.y - ch.y) })).filter((a) => a.d < 46).sort((a, b) => a.d - b.d)[0]?.o : null;
  const aiLeft = ai.filter((t) => !t.done).length;

  const leave = (msg) => { setAct(null); if (msg) say("🚶", msg); };
  const interact = () => {
    if (act) { leave(act.k === "drive" ? "จอดรถแล้ว" : null); return; }
    if (!near) return;
    const o = near;
    if (o.k === "sit") {
      setAct({ k: "sit", o }); setCh({ x: o.x, y: o.y });
      if (o.id === "bed" && !sleep) { setSleep(true); say("😴", "บันทึกการนอนวันนี้แล้ว"); }
    } else if (o.k === "lift") { setAct({ k: "lift", o, n: 0 }); }
    else if (o.k === "drive") { setAct({ k: "drive", o }); setCh({ x: o.x, y: o.y }); setDrive({ g: "P", v: 0 }); }
    else if (o.k === "water") {
      if (water >= 5) say("🌱", "วันนี้รดน้ำครบ 5 กระถางแล้ว");
      else { setWater(water + 1); say("💧", `รดน้ำกระถางที่ ${water + 1}/5`); }
    } else if (o.k === "mail") say("📮", "Gmail ใหม่ 3 ฉบับ");
    else if (o.k === "note") {
      const n = due[o.room] || 0;
      if (n) { setDue((d) => { const c = { ...d }; delete c[o.room]; return c; }); say("📓", `เปิดสมุดแล้ว · อ่านแจ้งเตือน ${n} รายการ`); }
      else say("📓", "ไม่มีแจ้งเตือนที่ถึงเวลา");
    } else if (o.k === "shower") say("🚿", "อาบน้ำเสร็จ สดชื่นขึ้นเยอะ");
  };

  const onKey = (e) => {
    const k = e.key.toLowerCase();
    if (k === "escape") {
      if (help) setHelp(false);
      else if (pinOpen) setPinOpen(false);
      else if (capOpen) setCapOpen(false);
      else if (chatOpen) { setChatOpen(false); say("💬", "จบการสนทนากับMR. Zettascale"); }
      else if (act && act.k !== "drive") leave();
      return;
    }
    if (k === "e") { interact(); return; }
    if (k === " " && act && act.k === "lift") { e.preventDefault(); setAct((a) => ({ ...a, n: a.n + 1 })); return; }
    const dirs = { w: [0, -1], arrowup: [0, -1], s: [0, 1], arrowdown: [0, 1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };
    const dv = dirs[k];
    if (!dv) return;
    e.preventDefault();
    if (act && act.k !== "drive") return;
    const step = act && act.k === "drive" ? 16 : 8;
    setCh((c) => ({ x: clamp(c.x + dv[0] * step, 12, 788), y: clamp(c.y + dv[1] * step, 12, 428) }));
    if (act && act.k === "drive") {
      setDrive({ g: k === "s" || k === "arrowdown" ? "R" : "D", v: k === "s" || k === "arrowdown" ? 12 : 36 });
      clearTimeout(driveT.current);
      driveT.current = setTimeout(() => setDrive({ g: "P", v: 0 }), 450);
    }
  };

  const fit = Math.min(size.w / 800, size.h / 440) * 0.92;
  let cx, cy, sc;
  if (cam === "all") { cx = 400; cy = 220; sc = fit; }
  else if (cam === "follow") { cx = ch.x; cy = ch.y; sc = fit * 1.7; }
  else { cx = (cam % 4) * 200 + 100; cy = Math.floor(cam / 4) * 220 + 110; sc = fit * 1.9; }
  sc *= zoom; cx -= pan.x / sc; cy -= pan.y / sc;
  const tint = light === "เช้า" ? "rgba(255,214,140,.16)" : light === "ค่ำ" ? "rgba(34,44,120,.42)" : "rgba(255,255,255,0)";

  const pd = (e) => { dragStart.current = { x: e.clientX, y: e.clientY }; setDragging(true); root.current && root.current.focus(); };
  const pm = (e) => { if (dragStart.current) setPan({ x: e.clientX - dragStart.current.x, y: e.clientY - dragStart.current.y }); };
  const pu = () => { dragStart.current = null; setDragging(false); setPan({ x: 0, y: 0 }); };

  let island;
  if (act && act.k === "drive") {
    island = (
      <div className="chh__drive">
        <button className="chh__key chh__key--btn" onClick={interact}>E</button><span>จอดและลงจากรถ</span>
        <span className="chh__gear" aria-label={`เกียร์ ${drive.g}`}>{["P", "D", "R"].map((g) => <span key={g} className={drive.g === g ? "on" : ""}>{g}</span>)}</span>
        <span className="chh__speed">{drive.v} km/h</span>
        <span className="chh__hint">W/S A/D · Space · H</span>
      </div>
    );
  } else if (act && act.k === "lift") {
    island = <><button className="chh__key chh__key--btn" onClick={interact}>E</button><span>วางบาร์เบลล์ลง · ยกแล้ว <b>{act.n}</b> ครั้ง</span><span className="chh__hint">Space = ยก</span></>;
  } else if (act) {
    island = <><button className="chh__key chh__key--btn" onClick={interact}>E</button><span>{act.o.leave}</span></>;
  } else if (near) {
    const live = {
      desk: "", bed: `วันนี้: ${sleep ? "บันทึกแล้ว" : "ยังไม่บันทึกการนอน"}`,
      nb1: `แจ้งเตือนถึงเวลา ${due[near.room] || 0}`, nb2: `แจ้งเตือนถึงเวลา ${due[near.room] || 0}`,
      plants: `รดแล้ว ${water}/5 กระถาง`, mail: "Gmail ใหม่ 3 ฉบับ",
    }[near.id];
    const verb = near.k === "sit" ? near.verb : near.k === "lift" ? "ยกบาร์เบลล์" : near.k === "drive" ? "ขึ้นรถ" : near.k === "water" ? "รดน้ำต้นไม้" : near.k === "mail" ? "เปิดตู้ไปรษณีย์" : near.k === "note" ? "เปิดสมุดประจำห้อง" : "ใช้งาน";
    island = <><button className="chh__key chh__key--btn" onClick={interact}>E</button><span>{verb} · {near.lab}</span>{live && <span className="chh__hint">{live}</span>}</>;
  } else if (chatOpen) {
    island = <><span>💬</span><span>กำลังคุยกับMR. Zettascale</span><span className="chh__hint">กด <b>Esc</b> เพื่อจบการสนทนา</span></>;
  } else {
    island = <><span aria-hidden="true">🧭</span><span>{ROOMS[here].g}</span>{dragging && <span className="chh__hint">ปล่อยเมาส์เพื่อกลับมาที่ตัวละคร · ล้อเมาส์ = ซูม</span>}</>;
  }

  const topOffset = navOn ? 42 : 12;

  return (
    <div className="chh" ref={root} tabIndex={0} onKeyDown={onKey} aria-label="ห้อง Cozy Desk จำลอง ใช้ W A S D เดิน และ E โต้ตอบ">
      <style>{CSS}</style>

      <div className="chh__canvas" ref={vp} onPointerDown={pd} onPointerMove={pm} onPointerUp={pu} onPointerLeave={pu}
        onWheel={(e) => setZoom((z) => clamp(Math.round((z + (e.deltaY < 0 ? 0.1 : -0.1)) * 10) / 10, 0.5, 2))}>
        <div className={"chh__world" + (dragging ? " chh__world--drag" : "")} style={{ transform: `translate(${size.w / 2 - cx * sc}px, ${size.h / 2 - cy * sc}px) scale(${sc})` }}>
          {ROOMS.map((r, i) => (
            <div key={r.n} className="chh__room" style={{ left: (i % 4) * 200, top: Math.floor(i / 4) * 220, background: r.c }}>{r.n}</div>
          ))}
          {OBJS.map((o) => <div key={o.id} className={"chh__obj" + (near && near.id === o.id ? " chh__obj--near" : "")} style={{ left: o.x, top: o.y }}>{o.e}</div>)}
          <div className="chh__char" style={{ left: ch.x, top: ch.y }}>{act && act.k === "drive" ? "🚙" : act && act.k === "sit" ? "🪑" : "🧍"}</div>
          <div className="chh__tint" style={{ background: tint, width: 800, height: 440 }} />
        </div>
      </div>

      {navOn && <div className="chh__navstrip">แถบนำทางหลักของแอป (จำลอง) · Activity · Reminder · Cozy Desk</div>}

      <div className="chh__top" style={{ top: topOffset }}>
        <button className="chh__pill chh__cap" onClick={() => setCapOpen(!capOpen)} aria-expanded={capOpen}>📍 {ROOMS[here].n} {capOpen ? "▴" : "▾"}</button>
        <div className="chh__pill chh__modes" role="group" aria-label="โหมดหลัก">
          {MODES.map((m) => (
            <button key={m} className={"chh__mode" + (m === "Cozy Desk" ? " chh__mode--on" : "")} onClick={() => m !== "Cozy Desk" && say("↔", `สลับไปโหมด ${m} (ตัวอย่าง)`)}>
              {m}{m === "Cozy Desk" && <span className="chh__mbadge" aria-label="Telegram ยังไม่ได้อ่าน 2">2</span>}
            </button>
          ))}
        </div>
        {chatOpen && <button className="chh__end" onClick={() => { setChatOpen(false); say("💬", "จบการสนทนากับMR. Zettascale"); }}>✕ จบการสนทนา</button>}
      </div>

      {capOpen && (
        <div className="chh__pill chh__panel" style={{ top: topOffset + 48 }}>
          <div className="chh__row"><span>ช่วงเวลาแสง</span>
            <div className="chh__seg">{["เช้า", "บ่าย", "ค่ำ"].map((l) => <button key={l} className={light === l ? "on" : ""} onClick={() => setLight(l)}>{l}</button>)}</div>
          </div>
          <div className="chh__row"><span>เสียงเอฟเฟกต์</span><button className="chh__btn" onClick={() => setSound(!sound)}>{sound ? "🔊 เปิด" : "🔇 ปิด"}</button></div>
          <div className="chh__row"><span>แถบนำทางหลัก</span><button className="chh__btn" onClick={() => setNavOn(!navOn)}>☰ {navOn ? "ซ่อน" : "แสดง"}</button></div>
          <div className="chh__row"><span>ลิ้นชักMR. Zettascale</span><button className="chh__btn" onClick={() => { setChatOpen(!chatOpen); setCapOpen(false); }}>{chatOpen ? "ปิด" : "💬 เปิด"}</button></div>
          <div className="chh__row"><span>คู่มือการเล่น</span><button className="chh__btn" onClick={() => { setHelp(true); setCapOpen(false); }}>? เปิดคู่มือ</button></div>
        </div>
      )}

      <div className="chh__rail" style={{ top: topOffset + 58 }}>
        <Ring pct={water / 5} color="#2f8fb0" icon="💧" text={`${water}/5`} done={water >= 5} label={`รดน้ำต้นไม้ ${water}/5 กระถาง · กดเพื่อไปโถงทางเข้า`}
          onClick={() => { setCam(6); say("🌱", water >= 5 ? "วันนี้รดน้ำครบแล้ว" : "ไปรดน้ำต่อที่โถงทางเข้า"); }} />
        <Ring pct={sleep ? 1 : 0} color="#6b5cc4" icon="😴" text={sleep ? "✓" : "—"} done={sleep} label={sleep ? "บันทึกการนอนวันนี้แล้ว" : "ยังไม่บันทึกการนอน · กดเพื่อไปห้องนอน"}
          onClick={() => { setCam(1); say("😴", sleep ? "บันทึกแล้ว ดูผลที่เตียงนอน" : "ไปห้องนอนเพื่อบันทึกการนอน"); }} />
        {aiLeft > 0 && (
          <Ring pct={1 - aiLeft / ai.length} color="#e0a21e" icon="🤖" text={String(aiLeft)} label={`งาน AI รอตรวจ ${aiLeft} รายการ`} onClick={() => setPinOpen(!pinOpen)} />
        )}
      </div>
      {pinOpen && aiLeft > 0 && (
        <div className="chh__pill chh__pin" style={{ top: topOffset + 58 + 120 }}>
          <b>กระดาน Tasks · งาน AI รอตรวจ</b>
          {ai.map((t) => (
            <label key={t.id}><input type="checkbox" checked={t.done} onChange={() => setAi((l) => l.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))} />{t.t}</label>
          ))}
        </div>
      )}

      <div className="chh__pill chh__mini" aria-label="แผนผังบ้าน">
        <div className="chh__grid">
          {ROOMS.map((r, i) => (
            <button key={r.n} className={"chh__cell" + (here === i ? " chh__cell--here" : "") + (cam === i ? " chh__cell--cam" : "") + (due[i] ? " chh__cell--due" : "")}
              onClick={() => setCam(i)} aria-label={`${r.n}${due[i] ? ` มีแจ้งเตือน ${due[i]} รายการ` : ""}`}>
              {r.s}{due[i] ? <b>{due[i]}</b> : null}{here === i && <i>📍</i>}
            </button>
          ))}
        </div>
        <div className="chh__tools">
          <button className={"chh__btn"} style={cam === "follow" ? { background: "#dcece9" } : null} onClick={() => setCam("follow")}>ตามตัว</button>
          <button className={"chh__btn"} style={cam === "all" ? { background: "#dcece9" } : null} onClick={() => setCam("all")}>ทั้งบ้าน</button>
        </div>
        <div className="chh__tools">
          <button className="chh__btn" onClick={() => setZoom((z) => clamp(Math.round((z - 0.25) * 100) / 100, 0.5, 2))} aria-label="ซูมออก">−</button>
          <button className="chh__btn" onClick={() => setZoom(1)} aria-label="รีเซ็ตซูม 100%">{Math.round(zoom * 100)}%</button>
          <button className="chh__btn" onClick={() => setZoom((z) => clamp(Math.round((z + 0.25) * 100) / 100, 0.5, 2))} aria-label="ซูมเข้า">+</button>
        </div>
      </div>

      <div className="chh__stack">
        {toast && <div className="chh__toast" key={toast.id} role="status">{toast.icon} {toast.text}</div>}
        <div className="chh__pill chh__island" aria-live="polite">{island}</div>
      </div>

      {help && (
        <div className="chh__help" onClick={() => setHelp(false)}>
          <div className="chh__card" onClick={(e) => e.stopPropagation()}>
            <h3>วิธีควบคุม</h3>
            <div>W A S D / ลูกศร — เดิน (ขับรถใช้ปุ่มเดียวกัน)</div>
            <div>E — โต้ตอบ / ลุก / จอดรถ</div>
            <div>Space — ยกบาร์เบลล์</div>
            <div>ลากเมาส์ — ดูรอบแมพ ปล่อยแล้วกลับมาที่ตัวละคร · ล้อเมาส์ — ซูม</div>
            <div>Esc — จบการสนทนา / ลุกจากที่นั่ง / ปิดหน้าต่าง</div>
            <button className="chh__btn" onClick={() => setHelp(false)}>ปิด</button>
          </div>
        </div>
      )}
    </div>
  );
}
