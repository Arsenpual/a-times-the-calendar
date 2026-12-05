import { useState, useRef } from "react";

const CSS = `
.aah{--ink:#1f2a37;--mute:#6b7685;--line:#e3e7ec;--bg:#f5f6f8;--card:#fff;--accent:#2f5bd8;--soft:#e8eefc;--warn:#b45309;--warnbg:#fff4e0;
font-family:"Noto Sans Thai","Sarabun",system-ui,sans-serif;color:var(--ink);background:var(--bg);min-height:760px;position:relative;overflow:hidden}
.aah *{box-sizing:border-box}
.aah button{font-family:inherit}
.aah__bar{display:flex;align-items:center;gap:12px;padding:14px 20px;background:var(--card);border-bottom:1px solid var(--line)}
.aah__views{display:flex;gap:4px;margin-right:auto}
.aah__view{padding:6px 12px;border-radius:8px;font-size:14px;color:var(--mute)}
.aah__view--on{background:var(--soft);color:var(--accent);font-weight:600}
.aah__primary{border:0;background:var(--accent);color:#fff;padding:9px 16px;border-radius:10px;font-size:14px;font-weight:600;cursor:pointer}
.aah__ghost{border:1px solid var(--line);background:#fff;padding:9px 14px;border-radius:10px;font-size:14px;cursor:pointer;color:var(--ink)}
.aah__grid{display:grid;grid-template-columns:repeat(7,1fr);gap:1px;background:var(--line);margin:16px 20px;border:1px solid var(--line);border-radius:12px;overflow:hidden}
.aah__day{background:var(--card);min-height:220px;padding:8px;font-size:12px;color:var(--mute)}
.aah__dayhead{display:flex;justify-content:space-between;align-items:center}
.aah__plus{width:22px;height:22px;border-radius:6px;border:1px solid var(--line);background:#fff;color:var(--accent);cursor:pointer;line-height:1}
.aah__plus:hover{background:var(--soft)}
.aah__chip{display:block;margin-top:6px;padding:3px 6px;border-radius:5px;color:#fff;font-size:11px}
.aah__hint{margin:0 20px;font-size:13px;color:var(--mute)}

.aah__veil{position:absolute;inset:0;z-index:10}
.aah__veil--dim{background:rgba(20,28,40,.35)}
.aah__pop{position:absolute;z-index:11;width:324px;background:var(--card);border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.22);border:1px solid var(--line)}
.aah__drawer{position:absolute;z-index:11;top:0;right:0;bottom:0;width:min(780px,100%);background:var(--card);box-shadow:-12px 0 40px rgba(0,0,0,.2);display:flex;flex-direction:column;animation:aah-in .22s ease-out}
@keyframes aah-in{from{transform:translateX(40px);opacity:0}to{transform:none;opacity:1}}
@media(prefers-reduced-motion:reduce){.aah__drawer{animation:none}}
.aah__dhead{display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid var(--line)}
.aah__dhead h2{margin:0;font-size:17px}
.aah__dbody{flex:1;display:grid;grid-template-columns:1fr 250px;min-height:0}
.aah__dleft{padding:16px 18px;overflow:auto}
.aah__dright{border-left:1px solid var(--line);display:flex;flex-direction:column;min-height:0;background:#fafbfc}
.aah__dright h3{margin:0;padding:12px 14px 8px;font-size:13px;color:var(--mute);font-weight:600}
.aah__dfoot{display:flex;justify-content:flex-end;gap:10px;padding:12px 18px;border-top:1px solid var(--line)}

.aah__form{display:grid;gap:10px;padding:12px}
.aah__form--full{padding:0;gap:14px}
.aah__titlein{width:100%;font-size:17px;font-weight:600;font-family:inherit;border:0;border-bottom:2px solid var(--line);padding:6px 0;outline:0;background:none;color:var(--ink)}
.aah__titlein:focus{border-color:var(--accent)}
.aah__row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.aah__in{font-family:inherit;font-size:13px;padding:7px 9px;border:1px solid var(--line);border-radius:8px;background:#fff;color:var(--ink);min-width:0}
.aah__in:focus{outline:2px solid #bcd0ff;border-color:var(--accent)}
.aah__note{font-size:12px;border-radius:8px;padding:6px 9px;background:#eef3ff;color:#2a4aa8}
.aah__note--warn{background:var(--warnbg);color:var(--warn)}
.aah__field{display:grid;gap:6px;padding:10px;border:1px solid var(--line);border-radius:10px;position:relative}
.aah__fieldhead{display:flex;justify-content:space-between;font-size:12px;color:var(--mute)}
.aah__fieldhead button{border:0;background:none;color:var(--mute);cursor:pointer;font-size:12px}
.aah__addrow{display:flex;gap:6px;flex-wrap:wrap}
.aah__addchip{border:1px dashed #b7c0cc;background:#fff;color:var(--mute);padding:5px 10px;border-radius:999px;font-size:12px;cursor:pointer}
.aah__addchip:hover{border-color:var(--accent);color:var(--accent)}
.aah__cat{position:relative}
.aah__catbtn{display:flex;align-items:center;gap:6px;cursor:pointer}
.aah__dot{width:11px;height:11px;border-radius:50%;flex:none}
.aah__menu{position:absolute;z-index:20;left:0;min-width:220px;top:calc(100% + 4px);background:#fff;border:1px solid var(--line);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.16);padding:6px}
.aah__opt{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:7px;cursor:pointer;font-size:13px}
.aah__opt:hover{background:var(--bg)}
.aah__del{margin-left:auto;color:var(--mute)}
.aah__tags{display:flex;flex-wrap:wrap;gap:5px;padding:5px;border:1px solid var(--line);border-radius:8px}
.aah__tag{background:#eef0f4;border-radius:999px;padding:2px 9px;font-size:12px}
.aah__tag button{border:0;background:none;color:var(--mute);cursor:pointer;margin-left:3px}
.aah__taginput{border:0;outline:0;flex:1;min-width:110px;font-size:13px;font-family:inherit}
.aah__seg{display:inline-flex;border:1px solid var(--line);border-radius:8px;overflow:hidden}
.aah__seg button{border:0;background:#fff;padding:6px 10px;font-size:12px;cursor:pointer;color:var(--mute)}
.aah__seg button.on{background:var(--soft);color:var(--accent);font-weight:600}
.aah__wd{display:flex;gap:5px}
.aah__wd button{width:28px;height:28px;border-radius:50%;border:1px solid var(--line);background:#fff;cursor:pointer;font-size:12px}
.aah__wd button.on{background:var(--accent);border-color:var(--accent);color:#fff}
.aah__acts{display:flex;justify-content:space-between;align-items:center;gap:8px;padding-top:2px}
.aah__link{border:0;background:none;color:var(--accent);font-size:13px;cursor:pointer;padding:6px 4px}

.aah__tl{position:relative;overflow-y:auto;flex:1;margin:0 10px 10px;border:1px solid var(--line);border-radius:10px;background:#fff}
.aah__hour{position:absolute;left:0;right:0;border-top:1px solid #eef0f3;font-size:10px;color:var(--mute);padding-left:4px}
.aah__busy{position:absolute;left:44px;right:6px;border-radius:6px;background:repeating-linear-gradient(135deg,#e6e9ee,#e6e9ee 5px,#f1f3f6 5px,#f1f3f6 10px);color:var(--mute);font-size:11px;padding:2px 6px;overflow:hidden}
.aah__block{position:absolute;left:44px;right:6px;border-radius:7px;color:#fff;font-size:11px;padding:4px 6px;cursor:grab;touch-action:none;user-select:none;box-shadow:0 2px 8px rgba(0,0,0,.25)}
.aah__block:active{cursor:grabbing}
.aah__grip{position:absolute;left:0;right:0;bottom:0;height:8px;cursor:ns-resize}
.aah__grip::after{content:"";position:absolute;left:50%;bottom:2px;width:22px;height:2px;margin-left:-11px;background:rgba(255,255,255,.8);border-radius:2px}

@media(max-width:700px){
 .aah__grid{display:none}
 .aah__pop{left:0 !important;right:0;top:auto !important;bottom:0;width:auto;border-radius:16px 16px 0 0}
 .aah__dbody{grid-template-columns:1fr;overflow:auto}
 .aah__dright{border-left:0;border-top:1px solid var(--line);min-height:300px}
}
`;

const WD = ["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"];
const DATES = [7, 8, 9, 10, 11, 12, 13];
const pad = (n) => String(n).padStart(2, "0");
const fmt = (m) => pad(Math.floor(m / 60) % 24) + ":" + pad(m % 60);
const toMin = (t) => parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3), 10);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const BUSY = [{ s: 600, e: 660, n: "ประชุมทีม" }, { s: 840, e: 930, n: "ติวสอบ" }];
const PX = 26;

const quick = (txt) => {
  let time = null;
  const tags = [];
  let t = txt.replace(/#([^\s#]+)/g, (_, g) => { tags.push(g); return ""; });
  t = t.replace(/(\d{1,2})(?:[:.](\d{2}))?\s*-\s*(\d{1,2})(?:[:.](\d{2}))?/, (m, a, b, c, e) => {
    const s = +a * 60 + (+b || 0), en = +c * 60 + (+e || 0);
    if (+a < 24 && +c <= 24) { time = [s, en % 1440]; return ""; }
    return m;
  });
  return { title: t.replace(/\s+/g, " ").trim(), tags, time };
};

const newDraft = (day) => ({
  title: "", day, s: 540, e: 600, catId: 1, tags: [], tagText: "",
  repeat: "none", wd: [day], endMode: "count", count: 10, until: "2027-03-31",
  sheet: "", sheetName: "", memo: "", shown: {},
});

function Timeline({ d, set, color }) {
  const drag = useRef(null);
  const overnight = d.e <= d.s;
  const effEnd = overnight ? d.e + 1440 : d.e;
  const shownEnd = Math.min(effEnd, 1440);
  const down = (mode) => (ev) => {
    ev.stopPropagation();
    ev.currentTarget.parentElement.setPointerCapture?.(ev.pointerId);
    drag.current = { mode, y: ev.clientY, s: d.s, eff: effEnd };
  };
  const move = (ev) => {
    const g = drag.current;
    if (!g) return;
    const delta = Math.round((((ev.clientY - g.y) / PX) * 60) / 15) * 15;
    if (g.mode === "move") {
      const dur = g.eff - g.s;
      const ns = clamp(g.s + delta, 0, 1439);
      set({ s: ns, e: (ns + dur) % 1440 });
    } else {
      const ne = clamp(g.eff + delta, g.s + 15, g.s + 1425);
      set({ e: ne % 1440 });
    }
  };
  const up = () => { drag.current = null; };
  return (
    <div
      className="aah__tl"
      ref={(el) => { if (el && !el.dataset.init) { el.dataset.init = "1"; el.scrollTop = Math.max(0, (d.s / 60) * PX - 70); } }}
      onPointerMove={move} onPointerUp={up}
    >
      <div style={{ height: 24 * PX, position: "relative" }}>
        {Array.from({ length: 24 }, (_, h) => (
          <div className="aah__hour" key={h} style={{ top: h * PX, height: PX }}>{pad(h)}</div>
        ))}
        {BUSY.map((b) => (
          <div className="aah__busy" key={b.n} style={{ top: (b.s / 60) * PX, height: ((b.e - b.s) / 60) * PX }}>{b.n}</div>
        ))}
        <div
          className="aah__block"
          style={{ top: (d.s / 60) * PX, height: Math.max(((shownEnd - d.s) / 60) * PX, 18), background: color }}
          onPointerDown={down("move")}
        >
          {d.title || "กิจกรรมใหม่"}<br />{fmt(d.s)}–{fmt(d.e)}{overnight ? " (+1 วัน)" : ""}
          <div className="aah__grip" onPointerDown={down("resize")} />
        </div>
      </div>
    </div>
  );
}

function Form({ d, set, full, cats, setCats, onSave, onExpand, onCancel }) {
  const [catOpen, setCatOpen] = useState(false);
  const cat = cats.find((c) => c.id === d.catId) || cats[0];
  const overnight = d.e <= d.s;
  const effEnd = overnight ? 1440 : d.e;
  const clash = BUSY.find((b) => d.s < b.e && effEnd > b.s);
  const q = quick(d.title);
  const show = (k) => full || d.shown[k];
  const open = (k) => set({ shown: { ...d.shown, [k]: true } });
  const close = (k) => set({ shown: { ...d.shown, [k]: false } });

  const addTag = (v) => {
    const t = v.trim();
    if (t && d.tags.length < 20 && !d.tags.includes(t)) set({ tags: [...d.tags, t], tagText: "" });
    else set({ tagText: "" });
  };
  const onSheet = (v) =>
    set({ sheet: v, sheetName: v.includes("docs.google.com/spreadsheets") ? "ตารางสรุปงบประมาณ Q1" : "" });
  const enter = () => {
    const patch = { title: q.title };
    if (q.tags.length) patch.tags = [...new Set([...d.tags, ...q.tags])].slice(0, 20);
    if (q.time) { patch.s = q.time[0]; patch.e = q.time[1]; }
    onSave(patch);
  };

  const wrap = (k, label, body) => (
    <div className="aah__field">
      <div className="aah__fieldhead"><span>{label}</span>{!full && <button onClick={() => close(k)} aria-label="ซ่อน">✕</button>}</div>
      {body}
    </div>
  );

  return (
    <div className={"aah__form" + (full ? " aah__form--full" : "")}>
      <input
        className="aah__titlein" autoFocus value={d.title}
        placeholder="ชื่อกิจกรรม เช่น ประชุมทีม 10-11 #งาน"
        onChange={(e) => set({ title: e.target.value })}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); enter(); } }}
      />
      {(q.tags.length > 0 || q.time) && (
        <div className="aah__note">
          ⚡ กด Enter เพื่อบันทึกทันที{q.time ? ` · ${fmt(q.time[0])}–${fmt(q.time[1])}` : ""}{q.tags.length ? ` · ${q.tags.map((t) => "#" + t).join(" ")}` : ""}
        </div>
      )}

      <div className="aah__row">
        <select className="aah__in" value={d.day} onChange={(e) => set({ day: +e.target.value })}>
          {WD.map((w, i) => <option key={w} value={i}>{w}. {DATES[i]} ธ.ค.</option>)}
        </select>
        <input className="aah__in" type="time" value={fmt(d.s)} onChange={(e) => e.target.value && set({ s: toMin(e.target.value) })} />
        <span>–</span>
        <input className="aah__in" type="time" value={fmt(d.e)} onChange={(e) => e.target.value && set({ e: toMin(e.target.value) })} />
        <div className="aah__cat">
          <button className="aah__in aah__catbtn" onClick={() => setCatOpen(!catOpen)} aria-label="หมวดหมู่">
            <span className="aah__dot" style={{ background: cat.color }} />{cat.name} ▾
          </button>
          {catOpen && (
            <div className="aah__menu">
              {cats.map((c) => (
                <div className="aah__opt" key={c.id} onClick={() => { set({ catId: c.id }); setCatOpen(false); }}>
                  <input type="color" value={c.color} onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setCats(cats.map((x) => (x.id === c.id ? { ...x, color: e.target.value } : x)))}
                    style={{ width: 20, height: 20, border: 0, padding: 0, background: "none" }} />
                  {c.name}
                  <span className="aah__del" onClick={(e) => {
                    e.stopPropagation();
                    if (cats.length > 1) { setCats(cats.filter((x) => x.id !== c.id)); if (d.catId === c.id) set({ catId: cats.find((x) => x.id !== c.id).id }); }
                  }}>🗑</span>
                </div>
              ))}
              <div className="aah__opt" style={{ color: "#2f5bd8", fontWeight: 600 }}
                onClick={() => { const id = Date.now(); setCats([...cats, { id, name: "หมวดใหม่", color: "#8a5cf6" }]); set({ catId: id }); setCatOpen(false); }}>
                + สร้างหมวดหมู่ใหม่
              </div>
            </div>
          )}
        </div>
      </div>
      {overnight && <div className="aah__note">🌙 จบวันถัดไป {fmt(d.e)}</div>}
      {clash && <div className="aah__note aah__note--warn">⚠ ซ้อนกับ "{clash.n}" {fmt(clash.s)}–{fmt(clash.e)}</div>}

      {show("tag") && wrap("tag", `Tag (${d.tags.length}/20)`, (
        <div className="aah__tags">
          {d.tags.map((t) => (
            <span className="aah__tag" key={t}>#{t}<button onClick={() => set({ tags: d.tags.filter((x) => x !== t) })}>✕</button></span>
          ))}
          <input className="aah__taginput" placeholder="พิมพ์แล้วกด Enter หรือ ," value={d.tagText}
            onChange={(e) => (e.target.value.endsWith(",") ? addTag(e.target.value.slice(0, -1)) : set({ tagText: e.target.value }))}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(d.tagText); } }} />
        </div>
      ))}

      {show("repeat") && wrap("repeat", "ทำซ้ำ", (
        <>
          <div className="aah__seg">
            {[["none", "ไม่ซ้ำ"], ["daily", "รายวัน"], ["weekly", "รายสัปดาห์"]].map(([k, l]) => (
              <button key={k} className={d.repeat === k ? "on" : ""} onClick={() => set({ repeat: k })}>{l}</button>
            ))}
          </div>
          {d.repeat === "weekly" && (
            <div className="aah__wd">
              {WD.map((w, i) => (
                <button key={w} className={d.wd.includes(i) ? "on" : ""} onClick={() => set({ wd: d.wd.includes(i) ? d.wd.filter((x) => x !== i) : [...d.wd, i] })}>{w}</button>
              ))}
            </div>
          )}
          {d.repeat !== "none" && (
            <div className="aah__row">
              <div className="aah__seg">
                <button className={d.endMode === "count" ? "on" : ""} onClick={() => set({ endMode: "count" })}>จบหลัง</button>
                <button className={d.endMode === "date" ? "on" : ""} onClick={() => set({ endMode: "date" })}>จบวันที่</button>
              </div>
              {d.endMode === "count"
                ? <><input className="aah__in" type="number" min="1" value={d.count} onChange={(e) => set({ count: e.target.value })} style={{ width: 64 }} /> ครั้ง</>
                : <input className="aah__in" type="date" value={d.until} onChange={(e) => set({ until: e.target.value })} />}
            </div>
          )}
        </>
      ))}

      {show("sheet") && wrap("sheet", "ลิงก์ Google Sheet", (
        <>
          <input className="aah__in" placeholder="วางลิงก์ Sheet" value={d.sheet} onChange={(e) => onSheet(e.target.value)} />
          {d.sheetName && <input className="aah__in" value={d.sheetName} onChange={(e) => set({ sheetName: e.target.value })} />}
        </>
      ))}

      {show("memo") && wrap("memo", "โน้ต", (
        <textarea className="aah__in" rows={full ? 4 : 2} value={d.memo} onChange={(e) => set({ memo: e.target.value })} />
      ))}

      {!full && (
        <div className="aah__addrow">
          {!d.shown.tag && <button className="aah__addchip" onClick={() => open("tag")}>+ Tag</button>}
          {!d.shown.repeat && <button className="aah__addchip" onClick={() => open("repeat")}>+ ทำซ้ำ</button>}
          {!d.shown.sheet && <button className="aah__addchip" onClick={() => open("sheet")}>+ Sheet</button>}
          {!d.shown.memo && <button className="aah__addchip" onClick={() => open("memo")}>+ โน้ต</button>}
        </div>
      )}

      {!full && (
        <div className="aah__acts">
          <button className="aah__link" onClick={onExpand}>⤢ ขยาย + ไทม์ไลน์</button>
          <div className="aah__row">
            <button className="aah__ghost" onClick={onCancel}>ยกเลิก</button>
            <button className="aah__primary" onClick={() => onSave({})}>บันทึก</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AddActivityHybridMockup() {
  const root = useRef(null);
  const [cats, setCats] = useState([
    { id: 1, name: "งาน", color: "#2f5bd8" },
    { id: 2, name: "ส่วนตัว", color: "#d9486b" },
    { id: 3, name: "เรียน", color: "#2e9e6b" },
  ]);
  const [events, setEvents] = useState([
    { id: "a", day: 0, s: 600, e: 660, title: "ประชุมทีม", color: "#2f5bd8" },
    { id: "b", day: 2, s: 840, e: 930, title: "ติวสอบ", color: "#2e9e6b" },
  ]);
  const [pos, setPos] = useState(null);
  const [mode, setMode] = useState("closed");
  const [d, setD] = useState(newDraft(0));
  const set = (p) => setD((x) => ({ ...x, ...p }));
  const cat = cats.find((c) => c.id === d.catId) || cats[0];

  const openAt = (ev, day) => {
    const r = ev.currentTarget.getBoundingClientRect();
    const c = root.current.getBoundingClientRect();
    setPos({ x: clamp(r.left - c.left - 150, 8, c.width - 332), y: clamp(r.bottom - c.top + 6, 8, c.height - 140) });
    setD(newDraft(day));
    setMode("pop");
  };
  const save = (patch) => {
    const x = { ...d, ...patch };
    const c = cats.find((k) => k.id === x.catId) || cats[0];
    setEvents((list) => [...list, { id: String(Date.now()), day: x.day, s: x.s, e: x.e, title: x.title || "กิจกรรมใหม่", color: c.color }]);
    setMode("closed");
  };
  const cancel = () => setMode("closed");
  const formProps = { d, set, cats, setCats, onSave: save, onCancel: cancel };

  return (
    <div className="aah" ref={root}>
      <style>{CSS}</style>
      <div className="aah__bar">
        <div className="aah__views">
          {["1 วัน", "7 วัน", "เดือน", "4 สัปดาห์"].map((v, i) => (
            <span key={v} className={"aah__view" + (i === 1 ? " aah__view--on" : "")}>{v}</span>
          ))}
        </div>
        <button className="aah__primary" onClick={(e) => openAt(e, 0)}>+ เพิ่มกิจกรรม</button>
      </div>

      <div className="aah__grid">
        {WD.map((w, i) => (
          <div className="aah__day" key={w}>
            <div className="aah__dayhead">
              <span>{w} {DATES[i]}</span>
              <button className="aah__plus" onClick={(e) => openAt(e, i)} aria-label={`เพิ่มกิจกรรมวัน ${w}`}>+</button>
            </div>
            {events.filter((x) => x.day === i).sort((a, b) => a.s - b.s).map((x) => (
              <span className="aah__chip" key={x.id} style={{ background: x.color }}>{fmt(x.s)} {x.title}</span>
            ))}
          </div>
        ))}
      </div>
      <p className="aah__hint">ลองกด + ในช่องวันไหนก็ได้ หรือพิมพ์ "ซ้อมสอบ 19-21 #เรียน" แล้วกด Enter</p>

      {mode === "pop" && (
        <>
          <div className="aah__veil" onClick={cancel} />
          <div className="aah__pop" style={{ left: pos.x, top: pos.y }} role="dialog" aria-label="เพิ่มกิจกรรม">
            <Form {...formProps} full={false} onExpand={() => setMode("full")} />
          </div>
        </>
      )}

      {mode === "full" && (
        <>
          <div className="aah__veil aah__veil--dim" onClick={cancel} />
          <div className="aah__drawer" role="dialog" aria-label="เพิ่มกิจกรรม">
            <div className="aah__dhead">
              <h2>เพิ่มกิจกรรม</h2>
              <button className="aah__link" onClick={() => setMode("pop")}>⤡ ย่อ</button>
            </div>
            <div className="aah__dbody">
              <div className="aah__dleft"><Form {...formProps} full /></div>
              <div className="aah__dright">
                <h3>ลากบล็อกเพื่อกำหนดเวลา · ลากขอบล่างเพื่อยืด</h3>
                <Timeline d={d} set={set} color={cat.color} />
              </div>
            </div>
            <div className="aah__dfoot">
              <button className="aah__ghost" onClick={cancel}>ยกเลิก</button>
              <button className="aah__primary" onClick={() => save({})}>บันทึกลง Google Calendar</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
