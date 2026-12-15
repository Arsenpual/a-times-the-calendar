import { useState } from "react";

const CSS = `
.arc{--ink:#1f2a37;--mute:#6b7685;--line:#e3e7ec;--bg:#f5f6f8;--card:#fff;--accent:#2f5bd8;--soft:#e8eefc;--warn:#b45309;--warnbg:#fff4e0;--danger:#c0392b;--dangerbg:#fdecea;--ok:#2e7d4f;
font-family:"Noto Sans Thai","Sarabun",system-ui,sans-serif;color:var(--ink);background:var(--bg);min-height:800px;position:relative;overflow:hidden;display:grid;grid-template-columns:190px 1fr}
.arc *{box-sizing:border-box}
.arc button{font-family:inherit}
.arc__side{background:var(--card);border-right:1px solid var(--line);padding:16px 12px;display:grid;gap:4px;align-content:start}
.arc__side h4{margin:0 0 6px 8px;font-size:12px;color:var(--mute);font-weight:600}
.arc__grp{padding:7px 10px;border-radius:8px;font-size:14px;color:var(--ink)}
.arc__grp--on{background:var(--soft);color:var(--accent);font-weight:600}
.arc__main{position:relative;min-width:0}
.arc__top{display:flex;align-items:center;gap:12px;padding:14px 20px;background:var(--card);border-bottom:1px solid var(--line)}
.arc__top h1{margin:0;font-size:18px;margin-right:auto}
.arc__primary{border:0;background:var(--accent);color:#fff;padding:9px 16px;border-radius:10px;font-size:14px;font-weight:600;cursor:pointer}
.arc__primary:disabled{opacity:.45;cursor:not-allowed}
.arc__ghost{border:1px solid var(--line);background:#fff;padding:9px 14px;border-radius:10px;font-size:14px;cursor:pointer;color:var(--ink)}
.arc__list{padding:16px 20px;display:grid;gap:8px}
.arc__item{display:flex;align-items:center;gap:12px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 14px;font-size:14px}
.arc__bar{width:5px;align-self:stretch;border-radius:4px}
.arc__item small{display:block;color:var(--mute);font-size:12px}
.arc__item em{margin-left:auto;font-style:normal;font-size:12px;color:var(--mute)}
.arc__veil{position:absolute;left:0;right:0;top:61px;bottom:0;z-index:10;background:rgba(20,28,40,.25)}
.arc__panel{position:absolute;z-index:11;top:70px;right:16px;width:min(600px,calc(100% - 32px));max-height:calc(100% - 86px);background:var(--card);border-radius:16px;box-shadow:0 18px 56px rgba(0,0,0,.26);display:flex;flex-direction:column}
.arc__body{padding:16px 18px;overflow:auto;display:grid;gap:14px}
.arc__h{margin:0;font-size:15px;font-weight:700}
.arc__sub{font-size:12px;color:var(--mute);margin:-8px 0 0}
.arc__presets{display:flex;gap:6px;flex-wrap:wrap}
.arc__preset{border:1px solid var(--line);background:#fff;border-radius:999px;padding:6px 12px;font-size:13px;cursor:pointer;color:var(--ink)}
.arc__preset:hover{border-color:var(--accent);background:var(--soft)}
.arc__cards{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}
.arc__tcard{display:flex;gap:10px;text-align:left;border:1px solid var(--line);background:#fff;border-radius:12px;padding:10px 12px;cursor:pointer;color:var(--ink)}
.arc__tcard:hover,.arc__tcard:focus-visible{border-color:var(--accent);background:var(--soft);outline:0}
.arc__tcard .ic{font-size:22px;line-height:1.2}
.arc__tcard b{display:block;font-size:14px}
.arc__tcard small{display:block;color:var(--mute);font-size:12px;margin-top:1px}
.arc__typechip{align-self:start;justify-self:start;border:1px solid var(--accent);background:var(--soft);color:var(--accent);border-radius:999px;padding:5px 12px;font-size:13px;font-weight:600;cursor:pointer}
.arc__sent{display:grid;gap:10px;padding:12px 14px;border:1px solid var(--line);border-radius:12px;background:#fafbfc;font-size:14px}
.arc__line{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.arc__in{font-family:inherit;font-size:14px;padding:6px 9px;border:1px solid var(--line);border-radius:8px;background:#fff;color:var(--ink);min-width:0}
.arc__in:focus-visible{outline:2px solid #bcd0ff;border-color:var(--accent)}
.arc__in--name{flex:1;min-width:150px;font-weight:600}
.arc__in--num{width:70px}
.arc__in--bad{border-color:var(--danger)}
.arc__seg{display:inline-flex;border:1px solid var(--line);border-radius:8px;overflow:hidden}
.arc__seg button{border:0;background:#fff;padding:6px 10px;font-size:13px;cursor:pointer;color:var(--mute)}
.arc__seg button.on{background:var(--soft);color:var(--accent);font-weight:600}
.arc__wd{display:flex;gap:5px}
.arc__wd button{width:30px;height:30px;border-radius:50%;border:1px solid var(--line);background:#fff;cursor:pointer;font-size:13px}
.arc__wd button.on{background:var(--accent);border-color:var(--accent);color:#fff}
.arc__time{display:inline-flex;align-items:center;gap:2px;background:#eef0f4;border-radius:999px;padding:2px 4px 2px 8px}
.arc__time button{border:0;background:none;color:var(--mute);cursor:pointer;padding:0 4px}
.arc__result{font-size:13px;color:var(--accent);font-weight:600;background:var(--soft);border-radius:8px;padding:6px 10px}
.arc__err{font-size:12px;color:var(--danger)}
.arc__addrow{display:flex;gap:6px;flex-wrap:wrap}
.arc__addchip{border:1px dashed #b7c0cc;background:#fff;color:var(--mute);padding:5px 10px;border-radius:999px;font-size:12px;cursor:pointer}
.arc__addchip:hover{border-color:var(--accent);color:var(--accent)}
.arc__sub-box{display:grid;gap:7px;padding:10px;border:1px solid var(--line);border-radius:10px;background:#fff}
.arc__sub-head{display:flex;justify-content:space-between;font-size:12px;color:var(--mute)}
.arc__sub-head button{border:0;background:none;color:var(--mute);cursor:pointer;font-size:12px}
.arc__sw{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.arc__sw button{width:24px;height:24px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px var(--line);cursor:pointer}
.arc__sw button.on{box-shadow:0 0 0 2px var(--ink)}
.arc__step{display:flex;gap:6px;align-items:center}
.arc__step span{width:20px;color:var(--mute);font-size:12px;text-align:center}

.arc__foot{border-top:1px solid var(--line);padding:10px 18px 14px;display:grid;gap:8px;background:#fff;border-radius:0 0 16px 16px}
.arc__banner{font-size:13px;border-radius:9px;padding:8px 10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.arc__banner--warn{background:var(--warnbg);color:var(--warn)}
.arc__banner--over{background:var(--dangerbg);color:var(--danger)}
.arc__banner button{border:1px solid currentColor;background:#fff;color:inherit;border-radius:7px;padding:3px 9px;font-size:12px;cursor:pointer;margin-left:auto}
.arc__qbtn{border:0;background:none;padding:0;text-align:left;cursor:pointer;display:grid;gap:5px;color:var(--ink)}
.arc__qhead{display:flex;justify-content:space-between;font-size:13px}
.arc__qhead b.over{color:var(--danger)}
.arc__qtrack{height:10px;border-radius:6px;background:#eceff3;display:flex;overflow:hidden}
.arc__qseg{height:100%;transition:width .2s}
.arc__legend{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--mute)}
.arc__legend i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:4px}
.arc__strip{display:flex;align-items:flex-end;gap:2px;height:64px;padding-top:4px}
.arc__col{flex:1;display:flex;flex-direction:column-reverse;height:100%;position:relative}
.arc__col span{display:block;width:100%}
.arc__col label{position:absolute;top:100%;left:0;font-size:9px;color:var(--mute);margin-top:2px}
.arc__acts{display:flex;justify-content:flex-end;gap:8px;margin-top:2px}
.arc__toast{position:absolute;z-index:30;left:50%;bottom:20px;transform:translateX(-50%);background:var(--ink);color:#fff;padding:9px 16px;border-radius:10px;font-size:13px}
@media(max-width:760px){.arc{grid-template-columns:1fr}.arc__side{display:none}.arc__cards{grid-template-columns:1fr}.arc__panel{left:8px;right:8px;width:auto;top:66px}}
`;

const LIMIT = 720;
const BASE_REM = 412;
const BASE_ACT = 38;
const BASE = BASE_REM + BASE_ACT;
const EXIST_HOUR = [...Array(6).fill(2), ...Array(17).fill(25), 13];
const WD = ["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"];
const GROUPS = ["สุขภาพ", "งาน", "บ้าน", "เรียน"];
const ROOMS = ["ห้องนั่งเล่น", "ห้องครัว", "ห้องนอน", "ห้องทำงาน"];
const COLORS = ["#2f5bd8", "#2e9e6b", "#d9486b", "#e08a1e", "#8a5cf6", "#0f9fb0"];

const TYPES = [
  { id: "interval", ic: "🔁", name: "ซ้ำตามช่วงเวลา", ex: "ทุก 1 ชม. · ดื่มน้ำ" },
  { id: "weekly", ic: "📆", name: "รายสัปดาห์", ex: "จ–ศ 08:00 · กินยา" },
  { id: "anchor", ic: "⚓", name: "หลังเหตุการณ์", ex: "หลังประชุมจบ 10 นาที" },
  { id: "routine", ic: "☑", name: "กิจวัตร", ex: "ยืดเส้น → อาบน้ำ → กินข้าว" },
  { id: "once", ic: "🕘", name: "ครั้งเดียวตามวันเวลา", ex: "12 ธ.ค. 09:00" },
  { id: "countdown", ic: "⏳", name: "นับถอยหลัง", ex: "โฟกัส 25 นาที" },
  { id: "stopwatch", ic: "⏱", name: "จับเวลา", ex: "ทำงานต่อเนื่อง" },
];

const PRESETS = [
  { ic: "💧", label: "ดื่มน้ำทุกชั่วโมง", type: "interval", p: { name: "ดื่มน้ำ", group: "สุขภาพ", n: 1, unit: "hr", allDay: false, from: "08:00", to: "18:00" } },
  { ic: "💊", label: "กินยาเช้า–เย็น", type: "weekly", p: { name: "กินยา", group: "สุขภาพ", days: [0, 1, 2, 3, 4, 5, 6], times: ["08:00", "20:00"] } },
  { ic: "🍅", label: "โฟกัส 25 นาที", type: "countdown", p: { name: "โฟกัส", group: "งาน", mins: 25 } },
  { ic: "🧘", label: "พักสายตาทุก 20 นาที", type: "interval", p: { name: "พักสายตา", group: "สุขภาพ", n: 20, unit: "min", allDay: false, from: "09:00", to: "18:00" } },
];

const blank = () => ({
  type: null, name: "", group: "สุขภาพ", color: COLORS[0], colorOn: false,
  n: 1, unit: "hr", allDay: true, from: "08:00", to: "18:00",
  days: [0, 1, 2, 3, 4], times: ["08:00"], roomOn: false, room: ROOMS[0],
  evName: "", evN: 10, evUnit: "min", cd: false, cdMin: 25, cdName: "", sw: false, swMin: 30, swName: "",
  start: "07:00", steps: [{ t: "ยืดเส้น", m: 5 }, { t: "อาบน้ำ", m: 15 }],
  date: "2026-12-12", time: "09:00", mins: 25,
});

const toMin = (t) => parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3), 10);
const fmt = (m) => String(Math.floor(m / 60) % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");

const intervalCount = (d, step) => {
  if (d.allDay) return Math.ceil(1440 / step);
  const span = (toMin(d.to) - toMin(d.from) + 1440) % 1440 || 1440;
  return Math.floor(span / step) + 1;
};

function plan(d) {
  switch (d.type) {
    case "interval": {
      const step = d.n * (d.unit === "hr" ? 60 : 1);
      if (!(step > 0)) return { count: 0, fires: [], text: "กรอกความถี่ที่ต้องการ", step };
      const from = d.allDay ? 0 : toMin(d.from);
      const count = intervalCount(d, step);
      const fires = [];
      for (let i = 0; i < Math.min(count, 1500); i++) fires.push((from + i * step) % 1440);
      return { count, fires, step, text: `เตือนทุก ${d.n} ${d.unit === "hr" ? "ชั่วโมง" : "นาที"} ${d.allDay ? "ตลอดวัน" : `ระหว่าง ${d.from}–${d.to}`} · วันละ ${count} ครั้ง` };
    }
    case "weekly": {
      const ts = [...d.times].sort();
      if (!d.days.length || !ts.length) return { count: 0, fires: [], text: "เลือกอย่างน้อย 1 วันและ 1 เวลา" };
      const same = d.days.length === 7 ? "ทุกวัน" : "ทุก" + [...d.days].sort().map((i) => WD[i]).join(" ");
      return { count: ts.length, fires: ts.map(toMin), text: `เตือน${same} เวลา ${ts.join(", ")} · วันละ ${ts.length} ครั้ง${d.roomOn ? ` · ผูกสมุด ${d.room}` : ""}` };
    }
    case "anchor": {
      const sess = (d.cd ? 1 : 0) + (d.sw ? 1 : 0);
      return { count: 1 + sess, fires: [], text: `เตือน ${d.evN} ${d.evUnit === "hr" ? "ชั่วโมง" : "นาที"} หลัง “${d.evName || "…"}”${d.cd ? ` · Countdown ${d.cdMin} น.` : ""}${d.sw ? ` · Stopwatch ${d.swMin} น.` : ""} · เวลาขึ้นกับเหตุการณ์จริง` };
    }
    case "routine": {
      const steps = d.steps.filter((s) => s.t.trim());
      let t = toMin(d.start);
      const fires = steps.map((s) => { const f = t % 1440; t += Number(s.m) || 0; return f; });
      return { count: steps.length, fires, text: steps.length ? `เริ่ม ${d.start} · ${steps.length} ขั้นตอน รวม ${steps.reduce((a, s) => a + (Number(s.m) || 0), 0)} นาที` : "เพิ่มอย่างน้อย 1 ขั้นตอน" };
    }
    case "once": return { count: 1, fires: [toMin(d.time)], text: `เตือนครั้งเดียว ${d.date.slice(8)} ธ.ค. ${d.time}` };
    case "countdown": return { count: 1, fires: [], text: `นับถอยหลัง ${d.mins} นาที · เวลาขึ้นกับตอนเริ่มจริง` };
    case "stopwatch": return { count: 1, fires: [], text: "จับเวลาไม่จำกัด · เวลาขึ้นกับตอนเริ่มจริง" };
    default: return { count: 0, fires: [], text: "" };
  }
}

export default function AddReminderMockup() {
  const [open, setOpen] = useState(false);
  const [d, setD] = useState(blank());
  const [qOpen, setQOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [items, setItems] = useState([
    { id: 1, name: "ดื่มน้ำ", text: "ทุก 1 ชั่วโมง 08:00–18:00", color: "#0f9fb0" },
    { id: 2, name: "กินยา", text: "ทุกวัน 08:00, 20:00", color: "#d9486b" },
    { id: 3, name: "พักสายตา", text: "ทุก 20 นาที 09:00–18:00", color: "#2e9e6b" },
  ]);
  const set = (p) => setD((x) => ({ ...x, ...p }));

  const P = plan(d);
  const total = BASE + P.count;
  const over = total > LIMIT;
  const full = total === LIMIT;
  const near = !over && !full && total >= LIMIT * 0.9;

  let fix = null;
  if (d.type === "interval" && over) {
    const room = LIMIT - BASE;
    for (let s = Math.max(1, P.step); s <= 1440 && room > 0; s++) {
      if (intervalCount(d, s) <= room) { fix = s; break; }
    }
  }
  const applyFix = () => {
    if (fix % 60 === 0) set({ n: fix / 60, unit: "hr" }); else set({ n: fix, unit: "min" });
  };

  const hourNew = Array(24).fill(0);
  P.fires.forEach((m) => { hourNew[Math.floor(m / 60) % 24]++; });
  const scale = Math.max(30, ...EXIST_HOUR.map((v, h) => v + hourNew[h]));

  const close = () => { setOpen(false); setQOpen(false); };
  const toggle = () => { if (open) close(); else { setD(blank()); setOpen(true); } };
  const pickPreset = (pr) => setD({ ...blank(), type: pr.type, ...pr.p });
  const flash = (m) => { setToast(m); setTimeout(() => setToast(""), 2200); };
  const bad = d.type === "countdown" && !(d.mins >= 1 && d.mins <= 1440);
  const canSave = d.type && d.name.trim() && P.count > 0 && !bad;
  const save = () => {
    const c = d.colorOn || d.type === "countdown" || d.type === "stopwatch" ? d.color : "#8a5cf6";
    setItems((l) => [{ id: Date.now(), name: d.name.trim(), text: P.text.split(" · ")[0], color: c }, ...l]);
    close();
    flash("บันทึกการแจ้งเตือนแล้ว");
  };

  const timeChips = (
    <div className="arc__line">
      {d.times.map((t, i) => (
        <span className="arc__time" key={i}>
          <input className="arc__in" type="time" value={t} style={{ border: 0, background: "none", padding: 2 }}
            onChange={(e) => e.target.value && set({ times: d.times.map((x, j) => (j === i ? e.target.value : x)) })} />
          {d.times.length > 1 && <button onClick={() => set({ times: d.times.filter((_, j) => j !== i) })} aria-label="ลบเวลา">✕</button>}
        </span>
      ))}
      <button className="arc__addchip" onClick={() => set({ times: [...d.times, "12:00"] })}>+ เพิ่มเวลา</button>
    </div>
  );

  const colorBox = (
    <div className="arc__sub-box">
      <div className="arc__sub-head"><span>สีเส้นบน Timeline</span>{d.type !== "countdown" && d.type !== "stopwatch" && <button onClick={() => set({ colorOn: false })}>✕</button>}</div>
      <div className="arc__sw">
        {COLORS.map((c) => <button key={c} className={d.color === c ? "on" : ""} style={{ background: c }} onClick={() => set({ color: c })} aria-label={`สี ${c}`} />)}
        <input type="color" value={d.color} onChange={(e) => set({ color: e.target.value })} style={{ width: 28, height: 28, border: 0, padding: 0, background: "none" }} aria-label="เลือกสีเอง" />
      </div>
    </div>
  );

  return (
    <div className="arc" onKeyDown={(e) => e.key === "Escape" && open && close()}>
      <style>{CSS}</style>
      <aside className="arc__side">
        <h4>กลุ่ม</h4>
        <div className="arc__grp arc__grp--on">ทั้งหมด</div>
        {GROUPS.map((g) => <div className="arc__grp" key={g}>{g}</div>)}
      </aside>

      <div className="arc__main">
        <div className="arc__top">
          <h1>การแจ้งเตือน</h1>
          <button className="arc__primary" onClick={toggle} aria-expanded={open}>{open ? "✕ ปิดฟอร์ม" : "+ เพิ่มการแจ้งเตือน"}</button>
        </div>
        <div className="arc__list">
          {items.map((x) => (
            <div className="arc__item" key={x.id}>
              <span className="arc__bar" style={{ background: x.color }} />
              <div>{x.name}<small>{x.text}</small></div>
            </div>
          ))}
        </div>

        {open && (
          <>
            <div className="arc__veil" onClick={close} />
            <div className="arc__panel" role="dialog" aria-label="เพิ่มการแจ้งเตือน">
              <div className="arc__body">
                {!d.type ? (
                  <>
                    <h2 className="arc__h">เริ่มจากแม่แบบ</h2>
                    <div className="arc__presets">
                      {PRESETS.map((pr) => <button key={pr.label} className="arc__preset" onClick={() => pickPreset(pr)}>{pr.ic} {pr.label}</button>)}
                    </div>
                    <h2 className="arc__h">หรือเลือกแบบการเตือน</h2>
                    <div className="arc__cards">
                      {TYPES.map((t) => (
                        <button key={t.id} className="arc__tcard" onClick={() => set({ type: t.id })}>
                          <span className="ic">{t.ic}</span>
                          <span><b>{t.name}</b><small>{t.ex}</small></span>
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <button className="arc__typechip" onClick={() => set({ type: null })} title="เปลี่ยนแบบการเตือน (ข้อมูลที่กรอกไว้ยังอยู่)">
                      {TYPES.find((t) => t.id === d.type).ic} {TYPES.find((t) => t.id === d.type).name} · เปลี่ยน ▾
                    </button>

                    <div className="arc__sent">
                      <div className="arc__line">
                        <span>เตือน</span>
                        <input className="arc__in arc__in--name" autoFocus placeholder="ชื่อรายการ เช่น ดื่มน้ำ" value={d.name} onChange={(e) => set({ name: e.target.value })} />
                        <span>กลุ่ม</span>
                        <select className="arc__in" value={d.group} onChange={(e) => set({ group: e.target.value })}>
                          {GROUPS.map((g) => <option key={g}>{g}</option>)}
                        </select>
                      </div>

                      {d.type === "interval" && (
                        <div className="arc__line">
                          <span>ทุก</span>
                          <input className="arc__in arc__in--num" type="number" min="1" value={d.n} onChange={(e) => set({ n: Math.max(0, Number(e.target.value)) })} />
                          <select className="arc__in" value={d.unit} onChange={(e) => set({ unit: e.target.value })}>
                            <option value="min">นาที</option><option value="hr">ชั่วโมง</option>
                          </select>
                          <div className="arc__seg">
                            <button className={d.allDay ? "on" : ""} onClick={() => set({ allDay: true })}>ทั้งวัน</button>
                            <button className={!d.allDay ? "on" : ""} onClick={() => set({ allDay: false })}>ช่วงเวลา</button>
                          </div>
                          {!d.allDay && (
                            <>
                              <span>จาก</span><input className="arc__in" type="time" value={d.from} onChange={(e) => e.target.value && set({ from: e.target.value })} />
                              <span>ถึง</span><input className="arc__in" type="time" value={d.to} onChange={(e) => e.target.value && set({ to: e.target.value })} />
                            </>
                          )}
                        </div>
                      )}

                      {d.type === "weekly" && (
                        <>
                          <div className="arc__line"><span>ทุกวัน</span>
                            <div className="arc__wd">
                              {WD.map((w, i) => (
                                <button key={w} className={d.days.includes(i) ? "on" : ""} onClick={() => set({ days: d.days.includes(i) ? d.days.filter((x) => x !== i) : [...d.days, i] })}>{w}</button>
                              ))}
                            </div>
                          </div>
                          <div className="arc__line"><span>เวลา</span>{timeChips}</div>
                        </>
                      )}

                      {d.type === "anchor" && (
                        <div className="arc__line">
                          <span>เตือนหลังจาก</span>
                          <input className="arc__in" placeholder="ชื่อเหตุการณ์" value={d.evName} onChange={(e) => set({ evName: e.target.value })} />
                          <input className="arc__in arc__in--num" type="number" min="1" value={d.evN} onChange={(e) => set({ evN: Math.max(0, Number(e.target.value)) })} />
                          <select className="arc__in" value={d.evUnit} onChange={(e) => set({ evUnit: e.target.value })}>
                            <option value="min">นาที</option><option value="hr">ชั่วโมง</option>
                          </select>
                        </div>
                      )}

                      {d.type === "routine" && (
                        <>
                          <div className="arc__line"><span>เริ่มเวลา</span><input className="arc__in" type="time" value={d.start} onChange={(e) => e.target.value && set({ start: e.target.value })} /></div>
                          {d.steps.map((s, i) => (
                            <div className="arc__step" key={i}>
                              <span>{i + 1}</span>
                              <input className="arc__in" style={{ flex: 1 }} placeholder="ขั้นตอน" value={s.t} onChange={(e) => set({ steps: d.steps.map((x, j) => (j === i ? { ...x, t: e.target.value } : x)) })} />
                              <input className="arc__in arc__in--num" type="number" min="0" value={s.m} onChange={(e) => set({ steps: d.steps.map((x, j) => (j === i ? { ...x, m: e.target.value } : x)) })} /> น.
                              <button className="arc__addchip" onClick={() => set({ steps: d.steps.filter((_, j) => j !== i) })} aria-label="ลบขั้นตอน">✕</button>
                            </div>
                          ))}
                          <div><button className="arc__addchip" onClick={() => set({ steps: [...d.steps, { t: "", m: 5 }] })}>+ เพิ่มขั้นตอน</button></div>
                        </>
                      )}

                      {d.type === "once" && (
                        <div className="arc__line">
                          <span>ครั้งเดียว วันที่</span><input className="arc__in" type="date" value={d.date} onChange={(e) => e.target.value && set({ date: e.target.value })} />
                          <span>เวลา</span><input className="arc__in" type="time" value={d.time} onChange={(e) => e.target.value && set({ time: e.target.value })} />
                        </div>
                      )}

                      {d.type === "countdown" && (
                        <div className="arc__line">
                          <span>นับถอยหลัง</span>
                          <input className={"arc__in arc__in--num" + (bad ? " arc__in--bad" : "")} type="number" value={d.mins} onChange={(e) => set({ mins: Number(e.target.value) })} />
                          <span>นาที</span>
                          {bad && <span className="arc__err">ต้องอยู่ระหว่าง 1–1,440 นาที</span>}
                        </div>
                      )}

                      {d.type === "stopwatch" && <div className="arc__line"><span>จับเวลาแบบไม่จำกัด เริ่มเมื่อกดเริ่ม</span></div>}

                      <div className="arc__result" aria-live="polite">→ {P.text}</div>
                    </div>

                    {(d.type === "weekly" || d.type === "anchor" || d.type === "countdown" || d.type === "stopwatch" || d.type === "interval") && (
                      <div className="arc__addrow">
                        {d.type === "weekly" && !d.roomOn && <button className="arc__addchip" onClick={() => set({ roomOn: true })}>+ ผูกสมุดบันทึก Cozy Desk</button>}
                        {d.type === "anchor" && !d.cd && <button className="arc__addchip" onClick={() => set({ cd: true })}>+ Countdown</button>}
                        {d.type === "anchor" && !d.sw && <button className="arc__addchip" onClick={() => set({ sw: true })}>+ Stopwatch</button>}
                        {(d.type === "interval" || d.type === "weekly" || d.type === "anchor") && !d.colorOn && <button className="arc__addchip" onClick={() => set({ colorOn: true })}>+ สีเส้น Timeline</button>}
                      </div>
                    )}

                    {d.type === "weekly" && d.roomOn && (
                      <div className="arc__sub-box">
                        <div className="arc__sub-head"><span>สมุดบันทึกแจ้งเตือนในบ้าน (Cozy Desk)</span><button onClick={() => set({ roomOn: false })}>✕</button></div>
                        <select className="arc__in" value={d.room} onChange={(e) => set({ room: e.target.value })}>{ROOMS.map((r) => <option key={r}>{r}</option>)}</select>
                      </div>
                    )}
                    {d.type === "anchor" && d.cd && (
                      <div className="arc__sub-box">
                        <div className="arc__sub-head"><span>ช่วง Countdown</span><button onClick={() => set({ cd: false })}>✕</button></div>
                        <div className="arc__line"><input className="arc__in" style={{ flex: 1 }} placeholder="ชื่อช่วง" value={d.cdName} onChange={(e) => set({ cdName: e.target.value })} />
                          <input className="arc__in arc__in--num" type="number" min="1" max="1440" value={d.cdMin} onChange={(e) => set({ cdMin: Number(e.target.value) })} /> นาที</div>
                      </div>
                    )}
                    {d.type === "anchor" && d.sw && (
                      <div className="arc__sub-box">
                        <div className="arc__sub-head"><span>ช่วง Stopwatch</span><button onClick={() => set({ sw: false })}>✕</button></div>
                        <div className="arc__line"><input className="arc__in" style={{ flex: 1 }} placeholder="ชื่อช่วง" value={d.swName} onChange={(e) => set({ swName: e.target.value })} />
                          <input className="arc__in arc__in--num" type="number" min="1" value={d.swMin} onChange={(e) => set({ swMin: Number(e.target.value) })} /> นาที</div>
                      </div>
                    )}
                    {(d.colorOn || d.type === "countdown" || d.type === "stopwatch") && colorBox}
                  </>
                )}
              </div>

              <div className="arc__foot">
                {(over || full || near) && d.type && (
                  <div className={"arc__banner " + (over ? "arc__banner--over" : "arc__banner--warn")} role="alert">
                    <span>{over ? `⚠ เกินโควตา ${total - LIMIT} ครั้ง — รายการนี้เพิ่ม ${P.count} ครั้ง` : full ? "⚠ ครบโควตา 720 ครั้ง/วันพอดี" : "⚠ ใกล้เต็มโควตาแล้ว"}</span>
                    {fix && <button onClick={applyFix}>ปรับเป็นทุก {fix % 60 === 0 ? `${fix / 60} ชม.` : `${fix} นาที`}</button>}
                  </div>
                )}
                <button className="arc__qbtn" onClick={() => setQOpen(!qOpen)} aria-expanded={qOpen}>
                  <span className="arc__qhead">
                    <span>โควตาวันนี้ {qOpen ? "▴" : "▾"}</span>
                    <b className={over ? "over" : ""}>{total}/{LIMIT} ครั้ง</b>
                  </span>
                  <span className="arc__qtrack">
                    <span className="arc__qseg" style={{ width: `${(BASE_REM / LIMIT) * 100}%`, background: "#94a3b8" }} />
                    <span className="arc__qseg" style={{ width: `${(BASE_ACT / LIMIT) * 100}%`, background: "#cbd5e1" }} />
                    <span className="arc__qseg" style={{ width: `${Math.min(P.count, Math.max(0, LIMIT - BASE)) / LIMIT * 100}%`, background: "var(--accent)" }} />
                    {over && <span className="arc__qseg" style={{ width: `${Math.min(100, ((total - LIMIT) / LIMIT) * 100)}%`, background: "var(--danger)" }} />}
                  </span>
                </button>
                {qOpen && (
                  <>
                    <div className="arc__legend">
                      <span><i style={{ background: "#94a3b8" }} />Reminder เดิม {BASE_REM}</span>
                      <span><i style={{ background: "#cbd5e1" }} />Activity {BASE_ACT}</span>
                      <span><i style={{ background: "var(--accent)" }} />รายการนี้ {P.count}</span>
                    </div>
                    <div className="arc__strip" style={{ paddingBottom: 14 }} aria-label="จำนวนการแจ้งเตือนรายชั่วโมง">
                      {EXIST_HOUR.map((v, h) => (
                        <div className="arc__col" key={h} title={`${String(h).padStart(2, "0")}:00 — เดิม ${v}, ใหม่ ${hourNew[h]}`}>
                          <span style={{ height: `${(v / scale) * 100}%`, background: "#cbd5e1" }} />
                          <span style={{ height: `${(hourNew[h] / scale) * 100}%`, background: "var(--accent)" }} />
                          {h % 3 === 0 && <label>{String(h).padStart(2, "0")}</label>}
                        </div>
                      ))}
                    </div>
                    {P.fires.length === 0 && d.type && <div className="arc__legend">เวลาแจ้งเตือนของแบบนี้ขึ้นกับตอนเริ่มจริง จึงยังไม่แสดงบนแถบ</div>}
                  </>
                )}
                <div className="arc__acts">
                  <button className="arc__ghost" onClick={close}>ยกเลิก</button>
                  <button className="arc__primary" disabled={!canSave} onClick={save} title={!d.type ? "เลือกแบบการเตือนก่อน" : !d.name.trim() ? "ตั้งชื่อรายการก่อน" : ""}>บันทึก</button>
                </div>
              </div>
            </div>
          </>
        )}
        {toast && <div className="arc__toast" role="status">{toast}</div>}
      </div>
    </div>
  );
}
