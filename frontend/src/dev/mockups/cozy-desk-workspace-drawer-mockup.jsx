import { useState, useRef, useEffect } from "react";

const CSS = `
.czd{--paper:#fbf7f0;--paper2:#f1eadd;--ink:#3a2f29;--mute:#85766b;--line:#e8dfd2;--accent:#2f6f6a;--soft:#dcece9;--tg:#4a6a8a;--tgsoft:#e8eff6;--ok:#2e7d4f;--danger:#b5372b;--dangerbg:#fbe9e6;
font-family:"Noto Sans Thai","Sarabun",system-ui,sans-serif;color:var(--ink);position:relative;overflow:hidden;min-height:780px;
background:linear-gradient(#efe4cf 0 63%,#b98b5e 63% 100%)}
.czd *{box-sizing:border-box}
.czd button{font-family:inherit}
.czd__window{position:absolute;left:6%;top:9%;width:150px;height:170px;border:8px solid #fff8ea;background:linear-gradient(#cfe5ee,#eaf4f1);border-radius:6px}
.czd__shelf{position:absolute;left:34%;top:20%;font-size:30px;letter-spacing:2px;border-bottom:7px solid #a8794d;padding-bottom:2px}
.czd__desk{position:absolute;left:4%;bottom:12%;font-size:44px;display:flex;gap:26px;align-items:flex-end}
.czd__lamp{position:absolute;left:24%;top:38%;font-size:40px}

.czd__panel{position:absolute;z-index:5;right:16px;bottom:16px;width:min(440px,calc(100% - 32px));background:var(--paper);border-radius:18px;box-shadow:0 16px 48px rgba(58,47,41,.32);display:flex;flex-direction:column;transition:height .26s ease}
.czd__panel--1{height:86px}
.czd__panel--2{height:58%}
.czd__panel--3{height:calc(100% - 32px)}
@media(prefers-reduced-motion:reduce){.czd__panel{transition:none}}
.czd__handle{height:20px;flex:none;display:flex;align-items:center;justify-content:center;cursor:grab;touch-action:none}
.czd__handle i{width:40px;height:4px;border-radius:4px;background:#d3c6b4}
.czd__head{display:flex;align-items:center;gap:4px;padding:0 10px 8px 14px;flex:none}
.czd__avatar{width:30px;height:30px;border-radius:50%;background:var(--accent);color:#fff;display:grid;place-items:center;font-weight:700;font-size:14px}
.czd__name{font-weight:700;font-size:15px;margin:0 auto 0 8px}
.czd__name small{display:block;font-weight:400;font-size:11px;color:var(--mute)}
.czd__ib{position:relative;border:0;background:none;width:34px;height:34px;border-radius:10px;font-size:16px;cursor:pointer;color:var(--ink)}
.czd__ib:hover:not(:disabled){background:var(--paper2)}
.czd__ib:focus-visible,.czd__btn:focus-visible,.czd__chip:focus-visible,.czd__in:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.czd__ib:disabled{opacity:.35;cursor:not-allowed}
.czd__badge{position:absolute;top:0;right:-1px;min-width:16px;height:16px;border-radius:8px;background:var(--danger);color:#fff;font-size:10px;line-height:16px;text-align:center;padding:0 4px}
.czd__badge--soft{background:var(--accent)}
.czd__menu{position:absolute;z-index:30;right:8px;top:54px;background:#fff;border:1px solid var(--line);border-radius:12px;box-shadow:0 8px 28px rgba(58,47,41,.2);padding:5px;min-width:200px}
.czd__mi{display:block;width:100%;text-align:left;border:0;background:none;padding:8px 10px;border-radius:8px;font-size:13px;cursor:pointer;color:var(--ink)}
.czd__mi:hover:not(:disabled){background:var(--paper2)}
.czd__mi:disabled{opacity:.4;cursor:not-allowed}

.czd__bodywrap{flex:1;min-height:0;position:relative;overflow:hidden;border-top:1px solid var(--line)}
.czd__chat{height:100%;overflow:auto;padding:12px 12px 6px;display:flex;flex-direction:column;gap:10px}
.czd__row{display:flex;flex-direction:column;align-items:flex-start;gap:3px;position:relative}
.czd__row--user{align-items:flex-end}
.czd__bubble{max-width:88%;padding:8px 12px;border-radius:14px;font-size:14px;line-height:1.5;background:var(--paper2)}
.czd__row--user .czd__bubble{background:var(--accent);color:#fff}
.czd__bubble--err{background:var(--dangerbg);color:var(--danger)}
.czd__tray{display:flex;gap:2px;opacity:0;transition:opacity .15s}
.czd__row:hover .czd__tray,.czd__row:focus-within .czd__tray{opacity:1}
@media(hover:none){.czd__tray{opacity:1}}
.czd__tray button{border:0;background:none;font-size:13px;padding:2px 6px;border-radius:7px;cursor:pointer;color:var(--mute)}
.czd__tray button:hover{background:var(--paper2);color:var(--ink)}
.czd__tray button.on{color:var(--accent)}
.czd__card{width:92%;background:#fff;border:1px solid var(--line);border-radius:14px;padding:10px 12px;display:grid;gap:6px}
.czd__ctitle{font-weight:700;font-size:14px;display:flex;gap:6px;align-items:center}
.czd__cline{font-size:13px;color:var(--mute)}
.czd__cbtns{display:flex;gap:6px;flex-wrap:wrap;margin-top:2px}
.czd__btn{border:1px solid var(--line);background:#fff;border-radius:9px;padding:6px 11px;font-size:13px;cursor:pointer;color:var(--ink)}
.czd__btn:hover{background:var(--paper2)}
.czd__btn--go{background:var(--accent);border-color:var(--accent);color:#fff;font-weight:600}
.czd__btn--go:hover{background:#255a56}
.czd__btn--danger{background:var(--danger);border-color:var(--danger);color:#fff}
.czd__status{font-size:12px;font-weight:600}
.czd__status--ok{color:var(--ok)}
.czd__status--no{color:var(--mute)}
.czd__in{font-family:inherit;font-size:14px;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:#fff;color:var(--ink);min-width:0}
.czd__typing{font-size:13px;color:var(--mute);padding-left:4px}
.czd__empty{margin:auto;text-align:center;color:var(--mute);font-size:13px;display:grid;gap:8px}
.czd__chips{display:flex;gap:6px;flex-wrap:wrap;justify-content:center}
.czd__chip{border:1px solid var(--line);background:#fff;border-radius:999px;padding:5px 11px;font-size:12px;cursor:pointer;color:var(--ink)}
.czd__chip.on{background:var(--soft);border-color:var(--accent);color:var(--accent);font-weight:600}

.czd__modes{display:flex;gap:6px;padding:6px 12px 0;flex:none}
.czd__composer{position:relative;display:flex;gap:6px;align-items:center;padding:8px 10px 10px;flex:none}
.czd__composer .czd__in{flex:1;border-radius:12px}
.czd__send{border:0;background:var(--accent);color:#fff;width:38px;height:38px;border-radius:12px;font-size:16px;cursor:pointer}
.czd__pal{position:absolute;z-index:40;left:10px;right:10px;bottom:calc(100% - 4px);background:#fff;border:1px solid var(--line);border-radius:12px;box-shadow:0 8px 28px rgba(58,47,41,.2);padding:5px}
.czd__pi{display:flex;gap:10px;align-items:baseline;width:100%;text-align:left;border:0;background:none;padding:7px 10px;border-radius:8px;font-size:13px;cursor:pointer;color:var(--ink)}
.czd__pi.on,.czd__pi:hover{background:var(--soft)}
.czd__pi b{min-width:78px;color:var(--accent)}
.czd__peek{position:absolute;bottom:calc(100% + 8px);left:0;right:0;background:var(--ink);color:#fff;border-radius:12px;padding:8px 12px;font-size:13px;cursor:pointer;animation:czd-pop .2s ease-out}
@keyframes czd-pop{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.czd__peek{animation:none}}

.czd__scrim{position:absolute;inset:0;background:rgba(58,47,41,.28);z-index:10}
.czd__layer{position:absolute;z-index:11;left:0;right:0;bottom:0;height:74%;background:var(--paper);border-radius:16px 16px 0 0;box-shadow:0 -8px 24px rgba(58,47,41,.18);display:flex;flex-direction:column;animation:czd-up .22s ease-out}
@keyframes czd-up{from{transform:translateY(30px);opacity:.4}to{transform:none;opacity:1}}
@media(prefers-reduced-motion:reduce){.czd__layer{animation:none}}
.czd__lhead{display:flex;align-items:center;gap:6px;padding:10px 12px;border-bottom:1px solid var(--line);font-weight:700;font-size:14px}
.czd__lhead span.sp{margin-left:auto}
.czd__lbody{flex:1;overflow:auto;padding:10px 12px;display:flex;flex-direction:column;gap:8px}
.czd__tg{max-width:86%;padding:7px 11px;border-radius:12px;background:var(--tgsoft);border:1px solid #cfdceb;font-size:14px;position:relative}
.czd__tg small{display:block;font-size:11px;color:var(--tg);font-weight:600}
.czd__tg--mine{align-self:flex-end;background:#fff}
.czd__tg--new::after{content:"";position:absolute;top:8px;right:-6px;width:9px;height:9px;border-radius:50%;background:var(--danger)}
.czd__lfoot{display:flex;gap:6px;padding:8px 10px 10px;border-top:1px solid var(--line)}
.czd__lfoot .czd__in{flex:1}
.czd__draft{background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px;display:grid;gap:6px;font-size:13px;white-space:pre-wrap}
.czd__confirm{position:absolute;z-index:50;inset:0;display:grid;place-items:center;background:rgba(58,47,41,.4)}
.czd__dlg{background:#fff;border-radius:14px;padding:16px;width:min(300px,86%);display:grid;gap:10px;font-size:14px}
.czd__toast{position:absolute;z-index:60;left:50%;top:16px;transform:translateX(-50%);background:var(--ink);color:#fff;padding:8px 14px;border-radius:10px;font-size:13px}
@media(max-width:760px){
 .czd__panel{left:8px;right:8px;bottom:8px;width:auto}
 .czd__panel--3{height:calc(100% - 16px)}
 .czd__window,.czd__shelf,.czd__lamp{display:none}
}
`;

const PAL = [
  { id: "qa", cmd: "/งาน", label: "โหมดถาม-ตอบ (Google Tasks)" },
  { id: "event", cmd: "/กิจกรรม", label: "โหมดสร้างกิจกรรม" },
  { id: "tg", cmd: "/telegram", label: "เปิดข้อความ Telegram" },
  { id: "drafts", cmd: "/ดราฟต์", label: "เปิดดราฟต์ที่บันทึกไว้" },
  { id: "pin", cmd: "/ปักหมุด", label: "เปิดกระดานปักหมุด" },
  { id: "clear", cmd: "/ล้าง", label: "ล้างประวัติแชท" },
];
const SLOTS = ["จ. 7 ธ.ค. 14:00–15:00", "อ. 8 ธ.ค. 10:00–11:00", "พฤ. 10 ธ.ค. 16:00–17:00"];
let seq = 100;
const uid = () => ++seq;

const START_MSGS = [
  { id: 1, role: "mina", kind: "text", text: "สวัสดีค่ะ วันนี้อยากให้MR. Zettascaleช่วยอะไรดี" },
  { id: 2, role: "user", kind: "text", text: "เพิ่มงานส่งรายงานลูกค้า พรุ่งนี้ 10 โมง" },
  { id: 3, role: "mina", kind: "task", text: "ร่างงานให้แล้วค่ะ ตรวจรายละเอียดก่อนบันทึกนะคะ", card: { title: "ส่งรายงานลูกค้า", due: "อา. 6 ธ.ค.", time: "10:00", status: "draft", editing: false } },
  { id: 4, role: "user", kind: "text", text: "ช่วยหาเวลาซ้อมพรีเซนต์ 1 ชม. สัปดาห์หน้า" },
  { id: 5, role: "mina", kind: "event", text: "เจอเวลาว่าง 3 ช่วงค่ะ เลือกช่วงที่สะดวกได้เลย", card: { title: "ซ้อมพรีเซนต์", slotIdx: 0, status: "draft", editing: false } },
];
const START_TG = [
  { id: 1, from: "คุณเอ", text: "ส่งไฟล์สไลด์ให้แล้วนะ", read: false },
  { id: 2, from: "คุณเอ", text: "พรุ่งนี้ประชุมกี่โมง?", read: false },
  { id: 3, from: "ฉัน", mine: true, text: "ได้เลย เดี๋ยวดูให้", read: true },
];

const cardText = (m) =>
  m.kind === "task" ? `งาน: ${m.card.title}\nครบกำหนด ${m.card.due} ${m.card.time}`
  : m.kind === "event" ? `กิจกรรม: ${m.card.title}\n${SLOTS[m.card.slotIdx]}`
  : m.text;

export default function CozyDeskDrawerMockup() {
  const [level, setLevel] = useState(2);
  const [layer, setLayer] = useState(null);
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [mode, setMode] = useState("qa");
  const [msgs, setMsgs] = useState(START_MSGS);
  const [tg, setTg] = useState(START_TG);
  const [drafts, setDrafts] = useState([]);
  const [text, setText] = useState("");
  const [tgText, setTgText] = useState("");
  const [palIdx, setPalIdx] = useState(0);
  const [peek, setPeek] = useState(null);
  const [typing, setTyping] = useState(false);
  const [toast, setToast] = useState("");
  const levelRef = useRef(level);
  levelRef.current = level;
  const dragY = useRef(null);
  const peekT = useRef(null);
  const toastT = useRef(null);
  const chatRef = useRef(null);

  const unread = tg.filter((x) => !x.mine && !x.read).length;
  const say = (m) => { setToast(m); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(""), 2000); };
  const showPeek = (m) => { setPeek(m); clearTimeout(peekT.current); peekT.current = setTimeout(() => setPeek(null), 5000); };

  useEffect(() => { if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight; }, [msgs, typing, level]);
  useEffect(() => {
    const t = setTimeout(() => {
      setTg((l) => [...l, { id: uid(), from: "คุณบี", text: "ฝากเช็กตารางวันพฤหัสด้วยนะ", read: false }]);
      if (levelRef.current === 1) showPeek("✈ คุณบี: ฝากเช็กตารางวันพฤหัสด้วยนะ");
    }, 9000);
    return () => clearTimeout(t);
  }, []);

  const up = () => setLevel((l) => Math.min(3, l + 1));
  const down = () => { setLevel((l) => Math.max(1, l - 1)); setLayer(null); setMenu(false); };
  const hDown = (e) => { dragY.current = e.clientY; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const hUp = (e) => {
    if (dragY.current == null) return;
    const dy = e.clientY - dragY.current;
    dragY.current = null;
    if (dy < -30) up(); else if (dy > 30) down(); else (level < 3 ? up() : down());
  };

  const openLayer = (k) => { if (level === 1) setLevel(2); setLayer(k); setMenu(false); setPeek(null); };

  const reply = (t, m, ok) => {
    const id = uid();
    if (!ok && /error|ผิดพลาด/i.test(t)) return { id, role: "error", kind: "text", text: "ส่งข้อความไม่สำเร็จ", retry: t };
    if (m === "event") return { id, role: "mina", kind: "event", text: "ร่างกิจกรรมให้แล้วค่ะ เลือกช่วงเวลาได้เลย", card: { title: t.replace(/^(สร้างกิจกรรม|ช่วยหาเวลา)\s*/, ""), slotIdx: 0, status: "draft", editing: false } };
    if (/เพิ่ม|จด/.test(t)) return { id, role: "mina", kind: "task", text: "ร่างงานให้แล้วค่ะ ตรวจรายละเอียดก่อนบันทึกนะคะ", card: { title: t.replace(/^(เพิ่มงาน|เพิ่ม|จด)\s*/, ""), due: "อา. 6 ธ.ค.", time: "10:00", status: "draft", editing: false } };
    if (/งาน|ค้าง|สรุป/.test(t)) return { id, role: "mina", kind: "text", text: "งานค้างใน Google Tasks มี 3 รายการค่ะ: ส่งรายงานลูกค้า, จองห้องประชุม, ตอบอีเมลฝ่ายบัญชี" };
    return { id, role: "mina", kind: "text", text: "รับทราบค่ะ ลองบอกเป็นประโยค เช่น “เพิ่มงาน …” หรือเปลี่ยนเป็นโหมดสร้างกิจกรรมก็ได้นะคะ" };
  };

  const run = (id) => {
    if (id === "qa" || id === "event") { setMode(id); say(id === "qa" ? "โหมดถาม-ตอบ" : "โหมดสร้างกิจกรรม"); }
    else if (id === "tg" || id === "drafts") openLayer(id);
    else if (id === "pin") say("เปิดกระดานปักหมุด (ตัวอย่าง)");
    else if (id === "clear") { if (level === 1) setLevel(2); setConfirm("chat"); }
  };

  const send = (raw, ok) => {
    const t = (raw ?? text).trim();
    if (!t) return;
    setText("");
    if (t.startsWith("/")) {
      const it = PAL.find((p) => p.cmd === t.split(" ")[0]);
      if (it) { run(it.id); return; }
    }
    setMsgs((l) => [...l, { id: uid(), role: "user", kind: "text", text: t }]);
    setTyping(true);
    setTimeout(() => {
      setTyping(false);
      const r = reply(t, mode, ok);
      setMsgs((l) => [...l, r]);
      if (levelRef.current === 1) showPeek("MR. Zettascale: " + r.text);
    }, 700);
  };
  const retry = (m) => { setMsgs((l) => l.filter((x) => x.id !== m.id)); send(m.retry, true); };

  const card = (id, p) => setMsgs((l) => l.map((x) => (x.id === id ? { ...x, card: { ...x.card, ...p } } : x)));
  const pin = (m) => {
    const exists = drafts.find((d) => d.src === m.id);
    if (exists) { setDrafts((l) => l.filter((d) => d.src !== m.id)); say("เอาออกจากดราฟต์แล้ว"); }
    else { setDrafts((l) => [...l, { id: uid(), src: m.id, text: cardText(m) }]); say("เก็บเป็นดราฟต์แล้ว"); }
  };
  const copy = (t) => { try { navigator.clipboard?.writeText(t); } catch (e) { /* ignore */ } say("คัดลอกแล้ว"); };

  // palette
  const palOpen = text.startsWith("/") && !text.includes(" ");
  const palItems = palOpen ? PAL.filter((p) => p.cmd.includes(text.toLowerCase())) : [];
  const onKey = (e) => {
    if (palOpen && palItems.length) {
      if (e.key === "ArrowDown") { e.preventDefault(); setPalIdx((palIdx + 1) % palItems.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setPalIdx((palIdx - 1 + palItems.length) % palItems.length); return; }
      if (e.key === "Enter") { e.preventDefault(); setText(""); run(palItems[Math.min(palIdx, palItems.length - 1)].id); return; }
      if (e.key === "Escape") { e.preventDefault(); setText(""); return; }
    }
    if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
  };
  const panelKey = (e) => {
    if (e.key !== "Escape") return;
    if (confirm) setConfirm(null); else if (layer) setLayer(null); else if (menu) setMenu(false);
  };

  const lastErr = msgs.length && msgs[msgs.length - 1].role === "error" ? msgs[msgs.length - 1] : null;

  const tray = (m) => (
    <div className="czd__tray">
      <button className={drafts.some((d) => d.src === m.id) ? "on" : ""} onClick={() => pin(m)} aria-label="เก็บเป็นดราฟต์" title="เก็บเป็นดราฟต์">📌</button>
      <button onClick={() => say("ส่งขึ้น Google Drive แล้ว")} aria-label="ส่งขึ้น Drive" title="ส่งขึ้น Drive">⬆</button>
      <button onClick={() => copy(cardText(m))} aria-label="คัดลอก" title="คัดลอก">⧉</button>
    </div>
  );

  const renderMsg = (m) => {
    if (m.role === "user") return <div className="czd__row czd__row--user" key={m.id}><div className="czd__bubble">{m.text}</div></div>;
    if (m.role === "error") return (
      <div className="czd__row" key={m.id}>
        <div className="czd__bubble czd__bubble--err">⚠ {m.text}</div>
        <button className="czd__btn" onClick={() => retry(m)}>↻ ลองส่งใหม่</button>
      </div>
    );
    const c = m.card;
    const done = c && c.status !== "draft";
    return (
      <div className="czd__row" key={m.id}>
        <div className="czd__bubble">{m.text}</div>
        {m.kind === "task" && (
          <div className="czd__card">
            <div className="czd__ctitle">✅ {c.editing
              ? <input className="czd__in" autoFocus defaultValue={c.title} onBlur={(e) => card(m.id, { title: e.target.value || c.title, editing: false })} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
              : <span style={c.status === "cancelled" ? { textDecoration: "line-through", color: "var(--mute)" } : null}>{c.title}</span>}</div>
            <div className="czd__cline">ครบกำหนด {c.due} · เวลานัด {c.time}</div>
            {c.status === "saved" && <span className="czd__status czd__status--ok">✓ บันทึกลง Google Tasks แล้ว</span>}
            {c.status === "cancelled" && <span className="czd__status czd__status--no">ยกเลิกแล้ว</span>}
            {!done && (
              <div className="czd__cbtns">
                <button className="czd__btn czd__btn--go" onClick={() => { card(m.id, { status: "saved" }); say("บันทึกลง Google Tasks แล้ว"); }}>✓ บันทึกลง Tasks</button>
                <button className="czd__btn" onClick={() => card(m.id, { editing: true })}>✎ แก้</button>
                <button className="czd__btn" onClick={() => card(m.id, { status: "cancelled" })}>ยกเลิก</button>
              </div>
            )}
          </div>
        )}
        {m.kind === "event" && (
          <div className="czd__card">
            <div className="czd__ctitle">📅 {c.editing
              ? <input className="czd__in" autoFocus defaultValue={c.title} onBlur={(e) => card(m.id, { title: e.target.value || c.title, editing: false })} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
              : <span style={c.status === "cancelled" ? { textDecoration: "line-through", color: "var(--mute)" } : null}>{c.title}</span>}</div>
            <div className="czd__cline">{SLOTS[c.slotIdx]}</div>
            {c.status === "saved" && <span className="czd__status czd__status--ok">✓ ลง Google Calendar แล้ว</span>}
            {c.status === "cancelled" && <span className="czd__status czd__status--no">ยกเลิกแล้ว</span>}
            {!done && (
              <div className="czd__cbtns">
                <button className="czd__btn czd__btn--go" onClick={() => { card(m.id, { status: "saved" }); say("ลงปฏิทินแล้ว"); }}>📅 ลงปฏิทิน</button>
                <button className="czd__btn" onClick={() => card(m.id, { slotIdx: (c.slotIdx + 1) % SLOTS.length })}>เวลาอื่น</button>
                <button className="czd__btn" onClick={() => card(m.id, { editing: true })}>✎ แก้</button>
                <button className="czd__btn" onClick={() => card(m.id, { status: "cancelled" })}>ยกเลิก</button>
              </div>
            )}
          </div>
        )}
        {tray(m)}
      </div>
    );
  };

  return (
    <div className="czd" onKeyDown={panelKey}>
      <style>{CSS}</style>
      <div className="czd__window" aria-hidden="true" />
      <div className="czd__shelf" aria-hidden="true">📚📖🪴</div>
      <div className="czd__lamp" aria-hidden="true">💡</div>
      <div className="czd__desk" aria-hidden="true"><span>💻</span><span>☕</span><span>📝</span></div>
      {toast && <div className="czd__toast" role="status">{toast}</div>}

      <section className={`czd__panel czd__panel--${level}`} aria-label="ลิ้นชักผู้ช่วย MR. Zettascale">
        {level === 1 && peek && <div className="czd__peek" onClick={() => { setPeek(null); setLevel(2); }}>{peek}</div>}

        <div className="czd__handle" onPointerDown={hDown} onPointerUp={hUp} role="button" aria-label="ลากหรือกดเพื่อเปลี่ยนขนาดลิ้นชัก"><i /></div>

        {level > 1 && (
          <div className="czd__head">
            <div className="czd__avatar">ม</div>
            <div className="czd__name">MR. Zettascale<small>{mode === "qa" ? "ถาม-ตอบ · Google Tasks" : "สร้างกิจกรรม · Calendar"}</small></div>
            <button className="czd__ib" onClick={() => openLayer("tg")} aria-label={`Telegram ยังไม่ได้อ่าน ${unread}`}>✈{unread > 0 && <span className="czd__badge">{unread}</span>}</button>
            <button className="czd__ib" onClick={() => openLayer("drafts")} aria-label={`ดราฟต์ ${drafts.length}`}>📄{drafts.length > 0 && <span className="czd__badge czd__badge--soft">{drafts.length}</span>}</button>
            <button className="czd__ib" onClick={() => setMenu(!menu)} aria-label="เมนูเพิ่มเติม" aria-expanded={menu}>⋯</button>
            {level === 2 ? <button className="czd__ib" onClick={up} aria-label="ขยายเต็ม">⤢</button> : <button className="czd__ib" onClick={down} aria-label="ย่อ">⤡</button>}
            <button className="czd__ib" onClick={() => setLevel(1)} aria-label="พับเหลือแถบพิมพ์">⌄</button>
          </div>
        )}
        {level > 1 && menu && (
          <div className="czd__menu" role="menu">
            <button className="czd__mi" onClick={() => { run("pin"); setMenu(false); }}>📌 กระดานปักหมุด</button>
            <button className="czd__mi" disabled={!lastErr} onClick={() => { setMenu(false); retry(lastErr); }}>↻ ลองส่งข้อความล่าสุดใหม่</button>
            <button className="czd__mi" onClick={() => { setMenu(false); setConfirm("chat"); }}>🧹 ล้างประวัติแชท</button>
          </div>
        )}

        {level > 1 && (
          <div className="czd__bodywrap">
            <div className="czd__chat" ref={chatRef}>
              {msgs.length === 0 && (
                <div className="czd__empty">
                  <div>เริ่มคุยกับMR. Zettascaleได้เลยค่ะ</div>
                  <div className="czd__chips">
                    {["สรุปงานค้างวันนี้", "เพิ่มงานใหม่", "หาเวลาว่างสัปดาห์นี้"].map((s) => (
                      <button key={s} className="czd__chip" onClick={() => send(s)}>{s}</button>
                    ))}
                  </div>
                </div>
              )}
              {msgs.map(renderMsg)}
              {typing && <div className="czd__typing" aria-live="polite">MR. Zettascaleกำลังพิมพ์…</div>}
            </div>

            {layer && (
              <>
                <div className="czd__scrim" onClick={() => setLayer(null)} />
                <div className="czd__layer" role="dialog" aria-label={layer === "tg" ? "Telegram" : "ดราฟต์"}>
                  <div className="czd__lhead">
                    <span>{layer === "tg" ? "✈ Telegram" : "📄 ดราฟต์ที่บันทึกไว้"}</span>
                    <span className="sp" />
                    {layer === "tg" && (
                      <>
                        <button className="czd__btn" disabled={!unread} onClick={() => setTg((l) => l.map((x) => ({ ...x, read: true })))}>อ่านแล้วทั้งหมด</button>
                        <button className="czd__btn" onClick={() => setConfirm("tg")}>ล้าง</button>
                      </>
                    )}
                    <button className="czd__ib" onClick={() => setLayer(null)} aria-label="ปิด">✕</button>
                  </div>
                  <div className="czd__lbody">
                    {layer === "tg" && tg.length === 0 && <div className="czd__empty">ยังไม่มีข้อความจาก Telegram</div>}
                    {layer === "tg" && tg.map((x) => (
                      <div key={x.id} className={"czd__tg" + (x.mine ? " czd__tg--mine" : "") + (!x.mine && !x.read ? " czd__tg--new" : "")}>
                        <small>{x.mine ? "ฉัน" : `✈ ${x.from} · Telegram`}</small>{x.text}
                      </div>
                    ))}
                    {layer === "drafts" && drafts.length === 0 && <div className="czd__empty">ยังไม่มีดราฟต์<br />กด 📌 ที่ข้อความของMR. Zettascaleเพื่อเก็บไว้</div>}
                    {layer === "drafts" && drafts.map((d) => (
                      <div className="czd__draft" key={d.id}>
                        {d.text}
                        <div className="czd__cbtns">
                          <button className="czd__btn" onClick={() => copy(d.text)}>⧉ คัดลอก</button>
                          <button className="czd__btn" onClick={() => say("ส่งขึ้น Google Drive แล้ว")}>⬆ ส่งขึ้น Drive</button>
                          <button className="czd__btn" onClick={() => setDrafts((l) => l.filter((x) => x.id !== d.id))}>ลบ</button>
                        </div>
                      </div>
                    ))}
                  </div>
                  {layer === "tg" && (
                    <div className="czd__lfoot">
                      <input className="czd__in" placeholder="ตอบกลับใน Telegram" value={tgText} onChange={(e) => setTgText(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter" && tgText.trim()) { setTg((l) => [...l.map((x) => ({ ...x, read: true })), { id: uid(), from: "ฉัน", mine: true, text: tgText.trim(), read: true }]); setTgText(""); } }} />
                    </div>
                  )}
                </div>
              </>
            )}

            {confirm && (
              <div className="czd__confirm">
                <div className="czd__dlg" role="alertdialog">
                  <div>{confirm === "chat" ? "ล้างประวัติแชทกับMR. Zettascaleทั้งหมด?" : "ล้างข้อความ Telegram ทั้งหมดในลิ้นชัก?"}</div>
                  <div className="czd__cbtns" style={{ justifyContent: "flex-end" }}>
                    <button className="czd__btn" autoFocus onClick={() => setConfirm(null)}>ยกเลิก</button>
                    <button className="czd__btn czd__btn--danger" onClick={() => { if (confirm === "chat") setMsgs([]); else setTg([]); setConfirm(null); say("ล้างแล้ว"); }}>ล้าง</button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {level > 1 && (
          <div className="czd__modes">
            <button className={"czd__chip" + (mode === "qa" ? " on" : "")} onClick={() => setMode("qa")}>ถาม-ตอบ</button>
            <button className={"czd__chip" + (mode === "event" ? " on" : "")} onClick={() => setMode("event")}>สร้างกิจกรรม</button>
          </div>
        )}

        <div className="czd__composer">
          {palOpen && palItems.length > 0 && (
            <div className="czd__pal" role="listbox">
              {palItems.map((p, i) => (
                <button key={p.id} role="option" aria-selected={i === palIdx} className={"czd__pi" + (i === Math.min(palIdx, palItems.length - 1) ? " on" : "")}
                  onClick={() => { setText(""); run(p.id); }}>
                  <b>{p.cmd}</b>{p.label}{p.id === "tg" && unread > 0 ? ` (${unread})` : ""}
                </button>
              ))}
            </div>
          )}
          <input className="czd__in" value={text} placeholder="พิมพ์คุยกับMR. Zettascale หรือ / เพื่อเลือกคำสั่ง" aria-label="ข้อความถึงMR. Zettascale"
            onChange={(e) => { setText(e.target.value); setPalIdx(0); }} onKeyDown={onKey} />
          {level === 1 && (
            <>
              <button className="czd__ib" onClick={() => openLayer("tg")} aria-label={`Telegram ยังไม่ได้อ่าน ${unread}`}>✈{unread > 0 && <span className="czd__badge">{unread}</span>}</button>
              <button className="czd__ib" onClick={up} aria-label="ขยายลิ้นชัก">⤢</button>
            </>
          )}
          {level > 1 && <button className="czd__send" onClick={() => send()} aria-label="ส่ง">➤</button>}
        </div>
      </section>
    </div>
  );
}
