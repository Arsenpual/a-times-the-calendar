// The only product knowledge MR.Zettascale may use in a free-text answer.
// Keep this aligned with the grouped general-questions tree in
// frontend/src/shared/config/product-knowledge-questions.js.
const TEXT = `
PRODUCT IDENTITY
T.i.M.E.S. is a personal time-planning and daily-workspace app. It connects three main modes: Activity Mode (scheduled calendar blocks), Reminder Mode (independent alerts & routines), and Cozy Desk (an interactive 2D pixel-art home workspace with MR. Zettascale refacter). Its purpose is to help a person see what is planned, what needs attention, and what is due next without treating every scheduled block as a reminder.
T.i.M.E.S. stands for "Task Interactive & Management Efficiency Intelligent System". Its timeline concept is also described as "Time-in-Action Visualization": making the progress of time and scheduled activities visible on a real-time timeline.

CORE TERMS
- Activity: a scheduled block with a start and end time. It belongs to Activity Mode and can be placed on the calendar-like Week Spine.
- Reminder: something to track or be notified about. It belongs to Reminder Mode. A reminder is not automatically the same thing as an activity.
- Cozy Desk: a 2D pixel-art interactive house workspace with rooms, daily quests, Google Workspace furniture shortcuts, real-time lighting, and direct chat with MR. Zettascale refacter.
- Week Spine: the visual weekly schedule for activities, laid out by day and time.
- Cycle: a read-only overview that groups four calendar weeks. A user can enter a chosen week from this view to edit it normally.
- Category: a named, coloured grouping for activities. Tags are separate, free-form labels used to add context.

ACTIVITY MODE
Activity Mode is the planning surface for real scheduled activities. A user can add an activity, edit its title/time/category/tags, drag it to another time or day, resize its duration, copy it, lock or unlock it, and archive it. Activities can overlap up to two concurrent activities in the Week Spine, but two timed activities cannot share the exact same start time. If a user needs a more detailed or complex schedule, recommend using Reminder Mode to help lighten the load. A locked activity is protected from accidental editing, but an unrelated activity may still be scheduled at the same time (within the overlap and start-time limits).

An all-day activity is still an ordinary activity: it spans from 00:00 on its start date to 00:00 on the next date. It appears on the Week Spine and can be opened or moved like another activity. All-day activities do not appear on the Reminder Mode timeline and do not trigger Telegram notifications.

Activity Mode has a one-week editing view and a four-week Cycle overview. Weekly and Cycle summaries help read the selected period. The mini timeline/single-day summary helps inspect activities on one chosen day. Google Calendar activities can be brought into Activity Mode after connection.

REMINDER MODE
Reminder Mode manages reminders independently from activities. Supported reminder types include one-time (once-at), weekly, routine/checklist routine, interval, countdown, and stopwatch. Only active reminders are shown on the Reminder Mode timeline; completed or paused reminders are kept out of that timeline. Reminder cards can show their state and relevant timing details.

Interval reminders are intentionally kept simple. They use a start time, end time, and an interval frequency. Frequent interval reminders may be excluded from exported reminder images when they would make the image unreadable.

COZY DESK & DAILY QUESTS
Cozy Desk is an interactive 2D pixel-art house with 8 main zones (Master Bedroom, Living Room, Home Office, Gym, Bathroom, Kitchen, Entryway/Porch, and a 2-car Garage with a drivable green car on the neighborhood road).
- Real-Time Atmosphere: Cozy Desk automatically matches indoor/outdoor lighting to the user's real local clock (Morning 05:00-11:59, Afternoon 12:00-17:59, Evening 18:00-04:59) and displays live clock time on the top bar. Users can also override lighting manually from the top bar or by interacting with the house window.
- Camera & Fullscreen: The camera dock lets users switch between Follow, Whole House overview, or jump directly to any room, plus zoom in/out. Pressing Ctrl + Shift + F (or Cmd + Shift + F on macOS, working on both Thai and English keyboard layouts) toggles Fullscreen across Activity Mode, Reminder Mode, and Cozy Desk.
- Daily Quests (auto-reset at local midnight 00:00):
  1) Watering the 5 porch plants at the entryway.
  2) Sleep Quest at the bedroom nightstand: upload a .json or sleep-report image, or log sleep times manually, and optionally ask MR. Zettascale refacter to analyze sleep logs.
- Interactive Furniture & Room Tools: Living room sofa & YouTube TV, Office computer desk, Google Tasks Pinboard, Google Drive Table, Roadside Gmail Mailbox, Grandfather Clock showing today's activities and countdown to the next activity, Room Notebooks linked to Reminder Mode alerts per room, Gym barbell rack, and Christmas dining table.

GOOGLE CALENDAR & WORKSPACE
Google Calendar connection uses the signed-in user's Google OAuth permission. The backend stores a refresh token encrypted and uses it to request fresh access tokens automatically, so normal access-token expiry should not require a manual reconnection every hour. If the user revokes permission, Google rejects the refresh token, or the OAuth configuration changes, the user must reconnect Google Calendar.
In Cozy Desk, users can also sign in with Google to connect YouTube TV feeds, Google Tasks Pinboard, Google Drive Document Table, and Gmail Roadside Mailbox. All Google connections are optional: T.i.M.E.S. remains usable without them.

NOTIFICATIONS AND TELEGRAM
Telegram notifications are sent through the MR.Zettascale bot after the user connects Telegram. Notification controls can be set per device. This supports a setup where a main computer edits data while another device, such as a Raspberry Pi with the public web app open, is used to watch for notifications.
Inside the Cozy Desk chat drawer, connected users also have a 2-way Telegram mirror to read and reply to messages, alongside bot commands such as /cmd, /weather, /news, and /general_questions.
The app tracks notification counts and has a daily safety quota shared by reminders and activity notifications. Do not promise a notification beyond that quota. If the device responsible for checking notifications is offline, asleep, muted, or has not received the latest data, it may not send a notification at that time.

MR. ZETTASCALE REFACTER, VOICE (TTS) & SMART HOME
MR. Zettascale refacter is the built-in AI assistant available in Cozy Desk and the floating chat panel. It can draft one activity, propose free slots, plan multiple tasks, split work into focus blocks of up to 90 minutes with 15-minute breaks, run a Daily Summary (/summary), and generate a Daily Visual Overview SVG card (/overview, zero AI quota).
- Real-Time Clock Awareness: Each chat and scheduled task execution receives the user's real local date, clock time (HH:mm:ss), day period, and timezone so time-sensitive questions are answered accurately.
- Screen-Aware Focus: When enabled while browsing Activity Mode, the assistant focuses on the currently viewed date on screen.
- Voice (TTS) & Smart Home Bridge: Supports optional voice readout (TTS) with selectable voices and automatic fallback, plus a Smart Home Bridge (Virtual Simulator or Webhook mode) where users trigger Safe Scenes manually (AI does not autonomously toggle real devices).
- General Questions vs AI Quota: General-question buttons and follow-ups call a dedicated backend knowledge endpoint without AI or AI quota, and do not access personal user data. Free-text chat first checks deterministic knowledge answers and supported direct rules; other requests may use Gemini subject to account permissions and quota.

DATA LAB AND PREFERENCES
Python Data Lab runs offline on local exports. Settings exports Primary Calendar data for an explicit 1-31 day window, capped at 500 fetched events with a truncation flag. Python generates quality, priority-confidence, weekly-pattern, and synthetic scheduling reports. Insight Review accepts generated JSON reports up to 2 MB, not raw activity exports. Optional explicit consent lets activity-draft requests include a report type and up to four allowed aggregate metrics for this browser session. The raw report is not uploaded. Priority confidence measures data readiness, not urgency, importance, or an Eisenhower quadrant.
Settings supports explicit homework start/duration, exercise duration and evening start defaults. Supported saved corrections repeated at least twice can produce approval candidates. Candidates require consent before activation; explicit request timing takes precedence.

DATA, SYNC, AND PRIVACY
Main user data is separated by Firebase UID and stored in Firestore. Added, edited, and deleted data can synchronize between signed-in devices using the same account when those devices are online and able to refresh their data. This is not a promise of instant delivery in every offline or sleeping-device situation.
MR.Zettascale chat history (including AI replies), drafts, and unfinished guided activity state are saved in browser Local Storage scoped to the signed-in account. This chat history is not stored in Firestore or synced across devices. Pressing “ล้างประวัติแชท” / “เคลียร์แชท” resets the local conversation.

ANSWERING RULES
Use only the facts above for product questions. Do not invent pricing, guarantees, integrations, background services, notification schedules, or features not explicitly described here. If information is absent, say: "ผมยังไม่มีข้อมูลยืนยันเกี่ยวกับส่วนนั้นใน T.i.M.E.S. ครับ".
`;

const TOPICS = [
  // ── Reviewed exact Q&A entries (verified against implementation files) ──
  {
    question: "คำถามทั่วไปใช้ AI ไหม?",
    keywords: ["คำถามทั่วไปใช้ ai ไหม"],
    answer:
      "ปุ่มคำถามทั่วไปและคำถามต่อยอดรับคำตอบจากฐานความรู้ของ backend โดยตรง ไม่ใช้ AI quota และไม่ดึงข้อมูลส่วนตัวของคุณครับ หากไม่พบคำตอบจะบอกว่ายังไม่มีข้อมูลยืนยัน ส่วนข้อความที่พิมพ์อิสระจะตรวจคำตอบจากฐานความรู้ก่อน แล้วจึงเรียก AI ตามประเภทคำขอและสิทธิ์บัญชีครับ",
    sources: ["backend/routes/cozy-desk.js", "backend/lib/times-knowledge.js"],
    reviewedAt: "2026-12-24",
  },
  {
    question: "คำสั่งไหนใช้ AI quota?",
    keywords: ["คำสั่งไหนใช้ ai quota"],
    answer:
      "ปุ่มคำถามทั่วไปและภาพรวมรายวันแบบกราฟิก (/overview) ทำงานจากระบบโดยไม่เรียก Gemini จึงไม่ใช้ AI quota ครับ ส่วนการสนทนาอิสระ การขอสรุปรายวันด้วย AI การวิเคราะห์บันทึกการนอน หรือการสั่งงานผู้ช่วยผ่าน /mina จะใช้โควต้าตามสิทธิ์บัญชีครับ",
    sources: ["backend/routes/cozy-desk.js"],
    reviewedAt: "2026-12-24",
  },
  {
    question: "คีย์ลัดและโหมดเต็มจอใช้อย่างไร?",
    keywords: ["คีย์ลัด", "ปุ่มลัด", "โหมดเต็มจอ", "fullscreen", "ctrl+shift+f"],
    answer:
      "คุณสามารถสลับโหมดเต็มจอ (Fullscreen) ได้ทุกโหมดหลัก ทั้ง Activity Mode, Reminder Mode และ Cozy Desk ด้วยปุ่มลัด Ctrl + Shift + F (หรือ Cmd + Shift + F บน macOS — รองรับทั้งคีย์บอร์ดภาษาไทยและอังกฤษ) หรือกดปุ่มเต็มจอบนแถบด้านบนได้เลยครับ\n\nใน Cozy Desk ยังมีปุ่มลัดเพิ่มความสะดวก เช่น WASD/ลูกศร สำหรับเดิน, E โต้ตอบสิ่งของ, 0 ดูภาพรวมทั้งบ้าน, C กลับมาตามตัวละคร และ Esc สำหรับลุกจากที่นั่งหรือจบการสนทนาครับ",
    sources: [
      "frontend/src/shared/lib/fullscreen-utils.js",
      "frontend/src/features/cozy-desk/CozyDeskApp.tsx",
    ],
    reviewedAt: "2026-12-24",
  },
  {
    question: "Cozy Desk คืออะไรและทำอะไรได้บ้าง?",
    keywords: ["cozy desk คืออะไร", "cozy desk ทำอะไรได้", "บ้านจำลอง", "cozy desk"],
    answer:
      "Cozy Desk คือพื้นที่บ้านจำลองแบบ 2D Pixel Art ที่เชื่อมต่อการทำงานของ T.i.M.E.S. เข้ากับบรรยากาศผ่อนคลาย ภายในมี 8 โซนหลัก ได้แก่ ห้องนอนใหญ่, ห้องพักผ่อน, ห้องทำงาน, ห้องออกกำลังกาย, ห้องน้ำ, ห้องครัว, โถงทางเข้า และโรงจอดรถ 2 คัน (พร้อมรถคันสีเขียวที่ขึ้นขับวนรอบบ้านได้)\n\nคุณสามารถเดินคุยงานกับผู้ช่วย AI (MR. Zettascale refacter), ทำภารกิจประจำวัน (รดน้ำต้นไม้และบันทึกการนอน), ดูตารางผ่านนาฬิกาลูกตุ้มโบราณ, เช็กสมุดแจ้งเตือนประจำห้อง และเชื่อม YouTube, Google Tasks, Google Drive กับ Gmail ผ่านเฟอร์นิเจอร์ในบ้านได้ครับ",
    sources: [
      "frontend/src/features/cozy-desk/CozyDeskApp.tsx",
      "frontend/src/features/cozy-desk/components/CozyViewportChrome.tsx",
    ],
    reviewedAt: "2026-12-24",
  },
  {
    question: "บรรยากาศตามเวลาจริงและกล้องใน Cozy Desk ทำงานอย่างไร?",
    keywords: [
      "บรรยากาศตามเวลาจริง",
      "เวลาจริงใน cozy desk",
      "แสงในบ้าน",
      "กล้องใน cozy desk",
      "ซูมแผนที่",
    ],
    answer:
      "บรรยากาศแสงใน Cozy Desk จะปรับตามเวลาจริงของเครื่องโดยอัตโนมัติครับ แบ่งเป็นช่วงเช้า (05:00–11:59), บ่าย (12:00–17:59) และค่ำ (18:00–04:59) พร้อมแสดงเวลาปัจจุบันในแถบด้านบน หากอยากเปลี่ยนแสงเองก็กดเลือก เช้า / บ่าย / ค่ำ บนแถบด้านบน หรือคลิกที่หน้าต่างในบ้าน แล้วกดกลับมาที่โหมด “ตามจริง” ได้ตลอดครับ\n\nส่วนมุมกล้องสามารถเลือก “ตามตัว”, “ทั้งบ้าน” หรือกระโดดไปแต่ละห้องจากแถบกล้องด้านบน ลากเมาส์เพื่อเลื่อนดูรอบบ้าน และซูมเข้า–ออกด้วยลูกกลิ้งเมาส์หรือปุ่ม +/- ได้ครับ",
    sources: [
      "frontend/src/features/cozy-desk/lib/realTimeClock.ts",
      "frontend/src/features/cozy-desk/components/TopHud.tsx",
    ],
    reviewedAt: "2026-12-24",
  },
  {
    question: "ภารกิจประจำวันใน Cozy Desk มีอะไรบ้าง?",
    keywords: ["ภารกิจประจำวัน", "รดน้ำต้นไม้", "daily quest"],
    answer:
      "Cozy Desk มีภารกิจประจำวัน 2 อย่างที่รีเซ็ตอัตโนมัติทุกเที่ยงคืน (00:00 น.) และแสดงสถานะบนแถบด้านบนครับ:\n1. รดน้ำต้นไม้ 5 ต้นตรงระเบียงโถงทางเข้า (คลิกที่ปุ่มภารกิจเพื่อให้กล้องโฟกัส หรือเดินไปกด E / คลิกที่กระถาง)\n2. บันทึกการนอนประจำวัน (Sleep Quest) ที่โต๊ะข้างเตียงในห้องนอนใหญ่\n\nนอกจากนี้หากผู้ช่วย AI ทำงานตาม Task ที่ตั้งไว้เสร็จแล้ว จะมีปุ่ม “AI รอตรวจ” ขึ้นบนแถบด้านบนให้กดไปตรวจและติ๊กเสร็จได้ทันทีครับ",
    sources: ["frontend/src/features/cozy-desk/components/TopHud.tsx"],
    reviewedAt: "2026-12-24",
  },
  {
    question: "บันทึกการนอน (Sleep Quest) ทำงานอย่างไร?",
    keywords: ["บันทึกการนอน", "sleep quest", "sleep log", "อัปโหลดการนอน"],
    answer:
      "ที่โต๊ะข้างเตียงในห้องนอนใหญ่ (หรือปุ่มบันทึกการนอนบนแถบด้านบน) คุณสามารถบันทึกข้อมูลการนอนประจำวันได้ทั้งการอัปโหลดไฟล์ .json, อัปโหลดภาพผลตรวจการนอนให้ระบบสกัดเวลา, หรือกรอกเวลาเข้านอน–ตื่นนอนด้วยตัวเองครับ หลังจากบันทึกแล้วสามารถกดให้ MR. Zettascale refacter ช่วยวิเคราะห์แนวโน้มการนอนได้ด้วยครับ",
    sources: ["backend/routes/cozy-desk.js", "frontend/src/features/cozy-desk/CozyDeskApp.tsx"],
    reviewedAt: "2026-12-24",
  },
  {
    question: "สิ่งของในบ้าน Cozy Desk โต้ตอบอะไรได้บ้าง?",
    keywords: ["สิ่งของในบ้าน", "เฟอร์นิเจอร์", "โต้ตอบอะไรได้บ้าง"],
    answer:
      "เฟอร์นิเจอร์และสิ่งของใน Cozy Desk กด E หรือคลิกโต้ตอบได้หลายจุดครับ:\n• ห้องทำงาน: คุยกับ MR. Zettascale refacter, กระดานโน้ต (Google Tasks), โต๊ะเอกสารกลางห้อง (Google Drive) และโต๊ะคอมพิวเตอร์ส่วนตัว\n• ห้องพักผ่อน: โซฟา, ทีวีดู YouTube, นาฬิกาลูกตุ้มโบราณ, หน้าต่างเปลี่ยนแสง และชั้นหนังสือคำแนะนำ\n• ห้องนอนใหญ่: เตียงคิงไซส์ (นอนแล้วปิดไฟห้องนอนและเปลี่ยนวิวนอกหน้าต่างเป็นกลางคืน) และโต๊ะบันทึกการนอน\n• โถงทางเข้า / โรงจอดรถ / ห้องออกกำลังกาย / ห้องครัว: รดน้ำต้นไม้ 5 ต้น, ตู้ไปรษณีย์ Gmail ริมถนน, รถคันสีเขียวที่ขึ้นขับวนรอบบ้านได้, แร็คบาร์เบลยกน้ำหนัก, โต๊ะอาหาร และสมุดแจ้งเตือนประจำห้องครับ",
    sources: ["frontend/src/features/cozy-desk/hooks/useCozyWorldInteractions.ts"],
    reviewedAt: "2026-12-24",
  },
  {
    question: "สมุดแจ้งเตือนประจำห้องและนาฬิกาลูกตุ้มทำอะไรได้?",
    keywords: ["สมุดแจ้งเตือน", "นาฬิกาลูกตุ้ม", "grandfather clock", "room notebook"],
    answer:
      "นาฬิกาลูกตุ้มโบราณในบ้านเชื่อมต่อกับตาราง Activity ของคุณครับ คอยแสดงรายการกิจกรรมวันนี้ นับถอยหลังสู่กิจกรรมถัดไป และมีเสียงระฆังแจ้งเตือนเมื่อถึงเวลา\n\nส่วนสมุดแจ้งเตือนประจำห้องเชื่อมกับ Reminder Mode โดยตรง คุณสามารถผูก Reminder เข้ากับแต่ละห้องได้ และเมื่อมีรายการถึงกำหนด แถบปุ่มเลือกห้องด้านบนจะแสดงตัวเลขแจ้งเตือนให้เห็นทันทีครับ",
    sources: [
      "frontend/src/features/cozy-desk/hooks/useGrandfatherClockActivities.ts",
      "frontend/src/features/cozy-desk/hooks/useRoomNotebookReminders.ts",
    ],
    reviewedAt: "2026-12-24",
  },
  {
    question: "ผู้ช่วย AI รู้เวลาปัจจุบันไหม?",
    keywords: ["ผู้ช่วย ai รู้เวลา", "รู้เวลาปัจจุบัน", "เวลาตามจริง ai", "real-time clock"],
    answer:
      "รู้ครับ ทุกครั้งที่คุณคุยกับ MR. Zettascale refacter หรือเมื่อผู้ช่วยรันงานตามกำหนด ระบบจะส่งข้อมูลวัน เดือน ปี พ.ศ./ค.ศ., เวลาปัจจุบันตามจริง (ชั่วโมง นาที วินาที), ช่วงเวลาของวัน และเขตเวลา (Time Zone) จากเครื่องของคุณไปด้วยอัตโนมัติ เพื่อให้ตอบคำถามเรื่องเวลาหรือจัดตารางได้อย่างแม่นยำครับ",
    sources: [
      "backend/lib/cozy-desk-prompts.js",
      "frontend/src/features/cozy-desk/hooks/useCozyAssistantStreaming.ts",
    ],
    reviewedAt: "2026-12-24",
  },
  {
    question: "สรุปรายวัน ภาพรวมรายวัน และ Screen-Aware Focus คืออะไร?",
    keywords: ["สรุปรายวัน", "ภาพรวมรายวัน", "screen-aware", "visual overview"],
    answer:
      "ผู้ช่วยมีเครื่องมือช่วยดูแผนประจำวัน 3 ส่วนหลักครับ:\n• สรุปรายวัน (/summary): ให้ผู้ช่วยดึงตารางและงานมาช่วยสรุปและจัดลำดับความสำคัญ\n• ภาพรวมรายวัน (/overview): สร้างการ์ดภาพ SVG สรุปตารางประจำวันแบบอ่านง่ายจากข้อมูลจริงโดยไม่ใช้ AI quota\n• Screen-Aware Focus: เมื่อเปิดใช้งานระหว่างอยู่หน้า Activity Mode ผู้ช่วยจะรับรู้วันที่คุณกำลังเปิดดูบนหน้าจอและโฟกัสคำตอบให้ตรงวันนั้นโดยอัตโนมัติครับ",
    sources: [
      "backend/routes/cozy-desk.js",
      "frontend/src/features/cozy-desk/components/WorkspacePanel.tsx",
    ],
    reviewedAt: "2026-12-24",
  },
  {
    question: "เสียงพูด (TTS) และ Smart Home Bridge ทำงานอย่างไร?",
    keywords: ["เสียงพูด", "tts", "smart home", "safe scenes"],
    answer:
      "ระบบเสียงพูด (TTS) ช่วยอ่านออกเสียงแจ้งเตือนหรือข้อความในแชต โดยคุณเลือกเสียงที่ชอบและกดทดสอบเสียงได้จากเมนูในลิ้นชักแชต (มีระบบเสียงสำรองอัตโนมัติเมื่อผู้ให้บริการหลักไม่พร้อมใช้งาน)\n\nส่วน Smart Home Bridge รองรับทั้งโหมดจำลองห้อง (Virtual Simulator) และ Webhook พร้อม Safe Scenes ให้กดทดสอบด้วยมือและเก็บ Audit Log โดย AI จะยังไม่สั่งเปิด-ปิดอุปกรณ์จริงเองอัตโนมัติเพื่อความปลอดภัยครับ",
    sources: [
      "backend/routes/cozy-desk.js",
      "frontend/src/features/cozy-desk/components/MinaDrawerLayers.tsx",
    ],
    reviewedAt: "2026-12-24",
  },
  {
    question: "Google Workspace ใน Cozy Desk เชื่อมอะไรได้บ้าง?",
    keywords: ["google workspace", "youtube tv", "google tasks", "google drive", "gmail"],
    answer:
      "นอกจากการเชื่อม Google Calendar ในหน้าหลักแล้ว ใน Cozy Desk คุณยังลงชื่อเข้าใช้ Google เพิ่มเติม (เป็นทางเลือก) เพื่อใช้งานผ่านเฟอร์นิเจอร์ในบ้านได้ 4 บริการครับ:\n• ทีวี YouTube ในห้องพักผ่อน\n• กระดานโน้ต Google Tasks ในห้องทำงาน\n• โต๊ะเอกสาร Google Drive สำหรับบันทึกหรือเปิดไฟล์\n• ตู้ไปรษณีย์ Gmail ริมถนนพร้อมตัวนับข้อความใหม่ครับ",
    sources: ["frontend/src/features/cozy-desk/CozyDeskApp.tsx"],
    reviewedAt: "2026-12-24",
  },
  {
    question: "Telegram เชื่อมต่อและรับส่ง 2 ทางอย่างไร?",
    keywords: ["telegram เชื่อมต่อ", "รับส่ง 2 ทาง", "telegram 2 ทาง"],
    answer:
      "เมื่อเชื่อมต่อ Telegram ผ่านบอท MR.Zettascale ในหน้า Settings แล้ว คุณจะได้รับทั้งการแจ้งเตือน Activity/Reminder ตามอุปกรณ์ที่เปิดไว้ และสามารถเปิดแท็บ Telegram 2 ทางในลิ้นชักแชตเพื่ออ่านหรือพิมพ์ตอบกลับไปที่ Telegram ได้โดยตรง รวมถึงใช้คำสั่ง /cmd, /weather, /news และ /general_questions บน Telegram ได้ด้วยครับ",
    sources: [
      "backend/routes/telegram.js",
      "frontend/src/features/cozy-desk/components/MinaDrawerLayers.tsx",
    ],
    reviewedAt: "2026-12-24",
  },
  {
    question: "Activity Mode, Reminder Mode และ Cozy Desk ต่างกันอย่างไร?",
    keywords: [
      "activity mode, reminder mode และ cozy desk",
      "3 โหมดต่างกัน",
      "สามโหมดต่างกัน",
    ],
    answer:
      "ทั้ง 3 โหมดออกแบบมาให้ทำงานเสริมกันโดยไม่ปนกันครับ:\n• Activity Mode: ตารางวางแผนบล็อกกิจกรรมจริงที่มีวัน เวลาเริ่ม และเวลาสิ้นสุด (Week Spine / Cycle)\n• Reminder Mode: พื้นที่ติดตามสิ่งที่ต้องแจ้งเตือนหรือทำเป็นรอบ เช่น ครั้งเดียว รายสัปดาห์ Routine, Interval, Countdown และ Stopwatch\n• Cozy Desk: บ้านจำลอง 2D ที่รวมบรรยากาศเวลาจริง ภารกิจประจำวัน การเชื่อม Google Workspace และห้องทำงานสำหรับคุยกับผู้ช่วย AI ครับ",
    sources: [
      "frontend/src/features/cozy-desk/components/TopHud.tsx",
      "backend/lib/times-knowledge.js",
    ],
    reviewedAt: "2026-12-24",
  },
  {
    question: "MR. Zettascale refacter ช่วยทำอะไรได้บ้าง?",
    keywords: [
      "mr. zettascale refacter ช่วยทำอะไร",
      "mr. zettascale ช่วยทำอะไร",
      "ผู้ช่วยช่วยทำอะไร",
    ],
    answer:
      "MR. Zettascale refacter ช่วยวางแผนและทำงานร่วมกับข้อมูลเวลาของคุณได้หลายอย่างครับ เช่น ร่างกิจกรรมใหม่ หาเวลาว่าง วางแผนหลายงานพร้อมกัน แบ่งช่วงโฟกัสสูงสุด 90 นาทีพร้อมพัก 15 นาที สรุปรายวัน สร้างภาพรวมรายวันแบบ SVG (/overview) วิเคราะห์บันทึกการนอน และช่วยจัดการ Task บนกระดาน โดยคุณตรวจสอบและยืนยันก่อนบันทึกลงตารางจริงเสมอครับ",
    sources: [
      "backend/routes/cozy-desk.js",
      "backend/lib/cozy-desk-prompts.js",
    ],
    reviewedAt: "2026-12-24",
  },
  {
    question: "ข้อมูลและประวัติแชตเก็บไว้ที่ไหน?",
    keywords: ["ข้อมูลและประวัติแชตเก็บไว้ที่ไหน", "ประวัติแชตเก็บที่ไหน"],
    answer:
      "ข้อมูลหลักของคุณ เช่น กิจกรรม, Reminder, หมวดหมู่, Tag และการตั้งค่า ถูกแยกตามบัญชี (Firebase UID) และเก็บใน Firestore เพื่อซิงก์ข้ามอุปกรณ์ที่ออนไลน์ด้วยบัญชีเดียวกันครับ\n\nส่วนประวัติแชตกับ MR. Zettascale refacter, ดราฟต์ที่บันทึกไว้ และร่างที่ยังทำไม่เสร็จ จะเก็บอยู่ใน Local Storage ของเบราว์เซอร์เครื่องนั้นเท่านั้น ไม่ส่งขึ้น Firestore และไม่ซิงก์ไปเครื่องอื่น กด “ล้างประวัติแชท” เพื่อรีเซ็ตได้ทุกเมื่อครับ",
    sources: ["frontend/src/features/cozy-desk/CozyDeskApp.tsx"],
    reviewedAt: "2026-12-24",
  },

  // ── 1. Identity / ภาพรวมของ T.i.M.E.S. ────────────────────────────────
  {
    keywords: [
      "t.i.m.e.s ย่อมาจากอะไร",
      "t.i.m.e.s. ย่อมาจากอะไร",
      "times ย่อมาจากอะไร",
      "times ย่อมาจาก",
      "ชื่อเต็ม t.i.m.e.s",
      "ชื่อเต็ม times",
    ],
    answer:
      "T.i.M.E.S. ย่อมาจาก “Task Interactive & Management Efficiency Intelligent System” ครับ เป็นระบบที่มุ่งช่วยให้ผู้ใช้จัดการงานและเวลาได้อย่างมีประสิทธิภาพ โดยมี Timeline เป็นภาพรวมให้เห็นกิจกรรม สิ่งที่ต้องติดตาม และพื้นที่ทำงาน Cozy Desk อย่างเป็นระบบ",
  },

  // ── 2. สร้างกิจกรรม: เหตุผลของข้อมูลที่จำเป็น ──────────────────────────
  {
    keywords: ["ทำไมชื่อกิจกรรม", "ชื่อกิจกรรมสำคัญ", "ตั้งชื่อกิจกรรม", "ไม่แน่ใจชื่อกิจกรรม"],
    answer:
      "ชื่อกิจกรรมคือข้อมูลขั้นต่ำที่ทำให้ระบบและผู้ใช้รู้ว่าบล็อกเวลานี้มีไว้ทำอะไรครับ ถ้าไม่มีชื่อ MR.Zettascale ไม่ควรเดาว่าต้องสร้างกิจกรรมอะไร จึงยังสร้างร่างที่ตรวจสอบได้ไม่ได้ เลือกชื่อสั้น ๆ ที่บอกการกระทำได้ เช่น “ทำการบ้าน”, “ประชุมทีม” หรือ “ออกกำลังกาย” ก็เพียงพอครับ",
  },
  {
    keywords: ["ทำไมต้องระบุวัน", "ไม่แน่ใจวัน", "แก้วันของกิจกรรม"],
    answer:
      "วันช่วยระบุตำแหน่งของกิจกรรมบน Week Spine ครับ ถ้ายังไม่แน่ใจ สามารถเลือกวันที่ใกล้ที่สุดไว้ก่อนแล้วแก้ภายหลังได้ การเลือกวันตอนสร้างช่วยให้ร่างกิจกรรมมีจุดเริ่มต้นที่ชัดเจนและลดความสับสนกับกิจกรรมวันอื่น",
  },
  {
    keywords: ["ทำไมต้องระบุเวลาเริ่ม", "ไม่แน่ใจเวลาเริ่ม", "แก้เวลาเริ่ม"],
    answer:
      "เวลาเริ่มทำให้กิจกรรมวางลงบนตารางรายวันได้ตรงตำแหน่งครับ ถ้ายังไม่แน่ใจ ให้เลือกช่วงเวลาคร่าว ๆ ก่อน แล้วลากหรือแก้ไขเวลาใน Activity Mode ภายหลังได้ การระบุเวลาเริ่มช่วยให้เห็นกิจกรรมที่อาจชนกันได้ง่ายขึ้น",
  },
  {
    keywords: ["ทำไมต้องระบุระยะเวลา", "ไม่แน่ใจว่าจะใช้เวลา", "ปรับระยะเวลาภายหลัง"],
    answer:
      "ระยะเวลาบอกเวลาสิ้นสุดของกิจกรรม เพื่อให้เห็นว่าบล็อกเวลายาวแค่ไหนและมีโอกาสทับกับกิจกรรมอื่นหรือไม่ครับ ถ้ายังไม่แน่ใจ ให้เลือกระยะเวลาประมาณการก่อน แล้วปรับด้วยการแก้ไขหรือลากขอบล่างของกิจกรรมภายหลังได้",
  },

  // ── 3. แผนที่ฟีเจอร์: คำตอบภาพรวมและคำถามต่อยอด ───────────────────────
  {
    keywords: ["t.i.m.e.s. มีฟีเจอร์", "times มีฟีเจอร์"],
    answer:
      "T.i.M.E.S. แบ่งฟีเจอร์หลักออกเป็น 4 กลุ่มใหญ่ครับ:\n1. Activity Mode — วางแผนกิจกรรมบนตาราง Week Spine และ Cycle 4 สัปดาห์\n2. Reminder Mode — ระบบแจ้งเตือนและ Routine แยกจากตารางกิจกรรม\n3. Cozy Desk — บ้านจำลอง 2D ที่ปรับบรรยากาศตามเวลาจริง มีภารกิจประจำวัน นาฬิกาลูกตุ้ม สมุดแจ้งเตือนประจำห้อง และผู้ช่วย AI (MR. Zettascale refacter)\n4. การเชื่อมต่อและตั้งค่า — Google Calendar, Google Workspace (YouTube/Tasks/Drive/Gmail), Telegram 2 ทาง, เสียงพูด TTS, Smart Home Bridge และโหมดเต็มจอ Ctrl + Shift + F ครับ",
  },
  {
    keywords: ["ฟีเจอร์วางแผนกิจกรรม"],
    answer:
      "ฟีเจอร์วางแผนกิจกรรมอยู่ใน Activity Mode ครับ ใช้ Week Spine และ Cycle เพื่อดูตาราง, เพิ่มหรือแก้ไขกิจกรรมผ่าน Activity Popup, ลากย้าย ปรับเวลา ทำสำเนา และล็อกกิจกรรมได้ รวมถึงใช้กิจกรรมทั้งวัน หมวดหมู่ Tag และเปิดโหมดเต็มจอด้วย Ctrl + Shift + F ครับ",
  },
  {
    keywords: ["ฟีเจอร์ reminder และการแจ้งเตือน"],
    answer:
      "กลุ่ม Reminder และการแจ้งเตือนช่วยติดตามสิ่งที่ต้องทำแยกจากตารางกิจกรรมครับ เลือก Reminder ได้หลายประเภท (ครั้งเดียว, รายสัปดาห์, Routine, Interval, Countdown, Stopwatch) ผูกเข้ากับสมุดแจ้งเตือนประจำห้องใน Cozy Desk และเชื่อม Telegram เพื่อรับการแจ้งเตือนโดยควบคุมเปิด/ปิดแยกตามอุปกรณ์ได้ครับ",
  },
  {
    keywords: ["ฟีเจอร์การเชื่อมต่อและการตั้งค่า"],
    answer:
      "กลุ่มการเชื่อมต่อและการตั้งค่าช่วยให้ใช้ T.i.M.E.S. กับหลายอุปกรณ์และเครื่องมือรอบตัวได้ครับ ทั้งเชื่อม Google Calendar ผ่าน OAuth, ซิงก์ข้อมูลหลักผ่าน Firestore, เชื่อม YouTube/Tasks/Drive/Gmail ใน Cozy Desk, เชื่อม Telegram 2 ทาง, ตั้งค่าเสียงพูด TTS, Smart Home Bridge และปรับธีมกับภาษาของหน้าจอได้ครับ",
  },
  {
    keywords: ["week spine และ cycle ใช้", "week spine และ cycle คือ"],
    answer:
      "Week Spine ใช้ดูและแก้ไขตารางกิจกรรมรายสัปดาห์ตามวันและเวลา ส่วน Cycle ใช้ดูภาพรวมแบบ 4 สัปดาห์เพื่อวางแผนระยะยาวครับ เลือกสัปดาห์จาก Cycle แล้วเปิดกลับไปแก้ไขในมุมมองรายสัปดาห์ได้",
  },
  {
    keywords: ["ย้าย ปรับเวลา และทำสำเนา", "ทำสำเนากิจกรรมอย่างไร"],
    answer:
      "ใน Activity Mode คุณลากกิจกรรมเพื่อย้ายวันหรือเวลา ลากขอบล่างเพื่อปรับเวลาสิ้นสุด และใช้คำสั่งทำสำเนาเพื่อสร้างบล็อกใหม่ก่อนวางตำแหน่งที่ต้องการได้ครับ กิจกรรมที่ล็อกไว้จะป้องกันการแก้ไขโดยไม่ตั้งใจ",
  },
  {
    keywords: ["กิจกรรมทั้งวัน หมวดหมู่ และ tag"],
    answer:
      "กิจกรรมทั้งวันครอบคลุมเวลา 00:00 ถึง 00:00 ของวันถัดไปและยังจัดการบน Week Spine ได้ตามปกติครับ Category คือกลุ่มสีหลักของกิจกรรม ส่วน Tag คือป้ายกำกับหลายอันที่ช่วยบอกบริบทเพิ่มเติม",
  },
  {
    keywords: ["telegram แจ้งเตือนแยกตามอุปกรณ์"],
    answer:
      "หลังเชื่อม Telegram แล้ว คุณเปิดหรือปิดการแจ้งเตือนแยกตามอุปกรณ์ได้ครับ จึงใช้คอมพิวเตอร์หลักแก้ข้อมูล และให้อีกอุปกรณ์ที่เปิดเว็บค้างไว้ทำหน้าที่เฝ้าการแจ้งเตือนได้ โดยลดโอกาสเกิดข้อความซ้ำ",
  },
  {
    keywords: ["google calendar เชื่อมต่ออย่างไร"],
    answer:
      "เชื่อม Google Calendar จากหน้าจอเชื่อมต่อปฏิทินของ T.i.M.E.S. แล้วอนุญาตสิทธิ์ผ่าน Google OAuth ครับ backend เก็บ Refresh Token แบบเข้ารหัสเพื่อขอ Access Token ใหม่อัตโนมัติ หากถอนสิทธิ์หรือ token ใช้ไม่ได้ ระบบจะให้เชื่อมต่อใหม่",
  },
  {
    keywords: ["ตั้งค่าธีมและภาษา"],
    answer:
      "T.i.M.E.S. มีการตั้งค่าสำหรับเปลี่ยนธีมสว่างหรือมืด และเลือกภาษาของ UI ได้ครับ รวมถึงรองรับโหมดเต็มจอ (Ctrl + Shift + F) และการปรับบรรยากาศตามเวลาจริงใน Cozy Desk เพื่อให้ใช้งานได้สบายตาในทุกช่วงเวลาครับ",
  },

  // ── 4. Activity Mode / Week Spine / Activity Popup ────────────────────
  {
    keywords: ["activity mode คืออะไร"],
    answer:
      "Activity Mode คือพื้นที่วางแผนกิจกรรมจริงบนตารางเวลา คุณสร้างและแก้ไขบล็อกกิจกรรมที่มีวัน เวลาเริ่ม และเวลาสิ้นสุดได้ จากนั้นดูภาพรวมผ่าน Week Spine หรือ Cycle ครับ กิจกรรมสามารถใช้หมวดหมู่และ Tag, วางซ้อนกันได้สูงสุด 2 กิจกรรม (แต่ห้ามเริ่มพร้อมกัน), เปิดเต็มจอด้วย Ctrl + Shift + F และหากต้องการตารางที่มีรายละเอียดซับซ้อนขึ้น แนะนำใช้ Reminder Mode เสริมได้ครับ",
  },

  // ── 5. Reminder Mode / notification quota ─────────────────────────────
  {
    keywords: ["reminder mode คืออะไร"],
    answer:
      "Reminder Mode คือพื้นที่ติดตามสิ่งที่ต้องแจ้งเตือนหรือเช็กสถานะ ซึ่งแยกจากกิจกรรมที่วางบนตารางครับ เลือกประเภท Reminder ได้ตามลักษณะงาน เช่น ครั้งเดียว รายสัปดาห์ Routine, Interval, Countdown และ Stopwatch รองรับโหมดเต็มจอ (Ctrl + Shift + F) เชื่อมต่อสมุดแจ้งเตือนใน Cozy Desk และควบคุมโควต้าการแจ้งเตือนรายวันครับ",
  },

  // ── 6. ข้อมูล การซิงก์ Google Calendar และหลายอุปกรณ์ ────────────────
  {
    keywords: ["การซิงก์ข้อมูลและ google calendar"],
    answer:
      "T.i.M.E.S. เก็บข้อมูลหลักของบัญชีไว้ใน Firestore เพื่อให้การเพิ่ม แก้ไข และลบสะท้อนไปยังอุปกรณ์ที่ออนไลน์บัญชีเดียวกันได้ ส่วน Google Calendar เป็นการเชื่อมต่อเพิ่มเติมผ่าน OAuth โดยใช้ Refresh Token ที่เข้ารหัสเพื่อขอสิทธิ์ใช้งานใหม่อัตโนมัติครับ",
  },

  // ── 7. Activity: รายละเอียดการใช้งานและกรณีพิเศษ ─────────────────────
  {
    keywords: ["กิจกรรมที่เวลาเหลื่อมกัน", "กิจกรรมเวลาเดียวกัน", "กิจกรรมชนกัน"],
    answer:
      "กิจกรรมสามารถใช้ช่วงเวลาเดียวกันได้ครับ Week Spine แสดงกิจกรรมที่เหลื่อมกันได้สูงสุด 3 รายการพร้อมกัน เพื่อให้ยังอ่านตารางได้ หากกำลังปรับเวลาและขอบไปตรงกับกิจกรรมในแถวสัปดาห์ ระบบจะแสดงเอฟเฟกต์เรืองแสงช่วยสังเกต",
  },

  // ── 8. Reminder: ประเภทและขีดจำกัด ─────────────────────────────────────
  {
    keywords: ["reminder มีประเภท", "ประเภท reminder"],
    answer:
      "Reminder ที่ใช้หลัก ๆ มีแบบครั้งเดียว (one-time), รายสัปดาห์, Routine/checklist routine, Interval, Countdown และ Stopwatch ครับ เลือกประเภทตามรูปแบบเวลาที่ต้องติดตาม และ Reminder ที่พักหรือทำเสร็จแล้วจะไม่แสดงบน Timeline",
  },
  {
    keywords: ["โควต้าการแจ้งเตือน", "quota การแจ้งเตือน"],
    answer:
      "ระบบนับจำนวนการแจ้งเตือนรวมของ Reminder และ Activity ที่แจ้งเตือนได้ เพื่อคุมขีดจำกัดรายวันครับ หากถึงโควต้า ระบบไม่ควรสัญญาว่าจะแจ้งเตือนเพิ่ม และอุปกรณ์ที่ทำหน้าที่เฝ้าการแจ้งเตือนต้องออนไลน์และได้รับข้อมูลล่าสุด",
  },

  // ── 9. Data, Firestore และ Google OAuth ───────────────────────────────
  {
    keywords: ["firestore เก็บข้อมูล"],
    answer:
      "Firestore เก็บข้อมูลหลักของผู้ใช้โดยแยกตาม Firebase UID เช่น Reminder, ข้อมูล Activity Mode ที่เกี่ยวข้อง, หมวดหมู่, Tag และสถานะส่วนตัวที่จำเป็นครับ ส่วนประวัติแชต MR.Zettascale และดราฟต์เก็บใน Local Storage ของเบราว์เซอร์ ไม่ถูกส่งขึ้น Firestore",
  },
  {
    keywords: ["ข้อมูลซิงก์ข้ามอุปกรณ์"],
    answer:
      "เมื่ออุปกรณ์ลงชื่อเข้าใช้บัญชีเดียวกันและออนไลน์ การเพิ่ม แก้ไข หรือลบข้อมูลหลักจะซิงก์ผ่าน Firestore ได้ครับ แต่ไม่รับประกันทันทีหากอีกอุปกรณ์ออฟไลน์ หลับ หรือยังไม่ได้รีเฟรชข้อมูล และประวัติแชตของ MR.Zettascale ไม่ซิงก์ข้ามเครื่อง",
  },
  {
    keywords: ["refresh token ช่วยอะไร"],
    answer:
      "Refresh Token ช่วยให้ backend ขอ Access Token ใหม่จาก Google ได้อัตโนมัติหลัง Access Token หมดอายุ จึงไม่ควรต้องให้ผู้ใช้เชื่อม Google Calendar ใหม่ทุกชั่วโมงครับ Token นี้ถูกเก็บแบบเข้ารหัส และหากถอนสิทธิ์หรือ Google ปฏิเสธ token ต้องเชื่อมต่อใหม่",
  },

  // ── 10. Activity editor, categories, tags และ AI quota ────────────────
  {
    keywords: ["activity popup", "ฟอร์มกิจกรรม", "แก้ไขอะไรได้บ้าง"],
    answer:
      "Activity Popup คือฟอร์มเต็มสำหรับตรวจและแก้ไขกิจกรรมครับ ปรับชื่อ วันและเวลาเริ่ม–สิ้นสุด กิจกรรมทั้งวัน หมวดหมู่ Tag โน้ต และการทำซ้ำได้ ก่อนกดบันทึกลงปฏิทิน",
  },
  {
    keywords: ["category กับ tag", "category และ tag", "หมวดหมู่กับ tag", "tag ช่วยอะไร"],
    answer:
      "Category คือกลุ่มหลักที่มีสีเพื่ออ่านตาราง เช่น งานหรือสุขภาพ และเลือกได้หนึ่งกลุ่มต่อกิจกรรมครับ ส่วน Tag เป็นป้ายกำกับอิสระที่ใส่ได้หลายอันเพื่อเพิ่มบริบท เช่น #morning หรือ #สำคัญ",
  },
  {
    keywords: ["week spine", "cycle คืออะไร", "week spine และ cycle"],
    answer:
      "Week Spine คือมุมมองตารางกิจกรรมรายสัปดาห์ตามวันและเวลา ส่วน Cycle คือภาพรวมแบบอ่านอย่างเดียวที่รวม 4 สัปดาห์ เพื่อให้เห็นแผนระยะยาวก่อนเลือกสัปดาห์หนึ่งกลับไปแก้ไขครับ",
  },
  {
    keywords: ["ai quota", "โควต้า ai", "quota ใช้เมื่อไร", "ข้อความสำเร็จรูปต่าง", "คุย ai ต่าง"],
    answer:
      "ปุ่มคำถามทั่วไปและภาพรวมรายวันแบบภาพ SVG (/overview) ทำงานจาก backend โดยไม่ใช้ AI quota ครับ ข้อความพิมพ์เองที่ตรงกับคลังความรู้หรือคำสั่งที่ระบบอ่านได้ครบก็ใช้กฎของระบบ ส่วนคำขอที่ต้องใช้ Gemini ใช้โควต้าตามสิทธิ์บัญชีครับ",
  },

  // ── 11. Fallback แบบกว้าง (ต้องอยู่ท้ายสุดเสมอ) ──────────────────────
  // คำตอบในหมวดนี้มี keyword กว้าง เช่น “ข้อมูล”, “กิจกรรม”, “reminder”
  // จึงต้องวางหลังคำตอบแบบเจาะจงทั้งหมดเพื่อไม่ให้กลบคำตอบที่แม่นกว่า.
  {
    keywords: [
      "กิจกรรมข้ามวัน",
      "ข้ามเที่ยงคืน",
      "กิจกรรมเวลาเดียวกัน",
      "กิจกรรมชนกัน",
      "ย้ายเวลาบน week spine",
      "ปรับเวลาสิ้นสุดด้วยการลาก",
    ],
    answer:
      "กิจกรรมสามารถข้ามเที่ยงคืนได้ และกิจกรรมหลายรายการสามารถวางทับช่วงเวลาเดียวกันได้สูงสุด 3 รายการที่แสดงพร้อมกันบน Week Spine ครับ หลังบันทึกแล้ว คุณลากกิจกรรมเพื่อย้ายวันหรือเวลา และลากขอบล่างเพื่อปรับเวลาสิ้นสุดได้",
  },
  {
    keywords: ["กิจกรรมทั้งวันต่าง", "กิจกรรมทั้งวันทำงาน"],
    answer:
      "กิจกรรมทั้งวันยังเป็นกิจกรรมปกติ แต่ระบบกำหนดช่วงเวลาเป็น 00:00 ของวันเริ่มถึง 00:00 ของวันถัดไป จึงอยู่บน Week Spine และแก้ไขหรือย้ายวันได้เหมือนกิจกรรมทั่วไป เพียงแต่ไม่แสดงบน Reminder Timeline และไม่ส่ง Telegram notification",
  },
  {
    keywords: [
      "activity mode กับ reminder mode",
      "activity กับ reminder",
      "กิจกรรมกับ reminder",
      "ต่างกันอย่างไร",
      "ต่างกันยังไง",
    ],
    answer:
      "Activity คือบล็อกเวลาที่วางลงตารางใน Activity Mode มีเวลาเริ่มและสิ้นสุดชัดเจนครับ ส่วน Reminder คือสิ่งที่ต้องติดตามหรือแจ้งเตือนใน Reminder Mode และ Cozy Desk คือบ้านจำลอง 2D ที่เชื่อมทั้งตาราง แจ้งเตือน และผู้ช่วย AI เข้าด้วยกันครับ",
  },
  {
    keywords: ["google calendar", "ปฏิทิน google", "oauth", "refresh token", "access token", "เชื่อม google"],
    answer:
      "T.i.M.E.S. เชื่อม Google Calendar ผ่านสิทธิ์ Google OAuth ของผู้ใช้ครับ backend เก็บ Refresh Token แบบเข้ารหัสเพื่อขอ Access Token ใหม่อัตโนมัติ จึงไม่ควรต้องเชื่อมใหม่ทุกชั่วโมง แต่ถ้าถอนสิทธิ์หรือ token ใช้ไม่ได้ ต้องเชื่อมต่อใหม่ การเชื่อมต่อนี้เป็นทางเลือก แอปยังใช้งานได้โดยไม่เชื่อมครับ",
  },
  {
    keywords: ["telegram", "การแจ้งเตือน", "แจ้งเตือน", "notification", "noti", "mr.zettascale bot"],
    answer:
      "T.i.M.E.S. ส่งการแจ้งเตือนผ่านบอท MR.Zettascale ใน Telegram และเปิด/ปิดการแจ้งเตือนแยกตามอุปกรณ์ได้ พร้อมช่องแชต Telegram 2 ทางในลิ้นชักผู้ช่วยครับ ระบบนับจำนวนแจ้งเตือนรวมเพื่อควบคุมโควต้ารายวัน อุปกรณ์ที่เฝ้าการแจ้งเตือนต้องออนไลน์ ไม่หลับ และได้รับข้อมูลล่าสุดจึงจะทำงานได้ตามเวลา",
  },
  {
    keywords: ["reminder", "countdown", "stopwatch", "routine", "interval", "weekly", "one-time", "ครั้งเดียว"],
    answer:
      "Reminder Mode แยก Reminder ออกจากกิจกรรมในตาราง รองรับแบบครั้งเดียว รายสัปดาห์ Routine, Interval, Countdown และ Stopwatch ครับ Reminder ที่ active จะแสดงบน Timeline และเชื่อมกับสมุดแจ้งเตือนประจำห้องใน Cozy Desk ได้ด้วยครับ",
  },
  {
    keywords: ["sync", "ซิงก์", "firestore", "firebase", "ข้อมูล", "local storage", "privacy", "ส่วนตัว", "เก็บข้อมูล"],
    answer:
      "ข้อมูลหลักของผู้ใช้ถูกแยกตาม Firebase UID และเก็บใน Firestore จึงซิงก์การเพิ่ม แก้ไข และลบระหว่างอุปกรณ์ที่ลงชื่อเข้าใช้บัญชีเดียวกันเมื่อออนไลน์ได้ครับ แต่ประวัติแชต MR.Zettascale, ดราฟต์ และร่างที่ค้างอยู่ เก็บเฉพาะ Local Storage ของเบราว์เซอร์เครื่องนั้น ไม่ใช้ cloud และไม่ไปโผล่อีกอุปกรณ์",
  },
  {
    keywords: ["activity mode", "week spine", "cycle", "กิจกรรม", "กิจกรรมทั้งวัน", "all-day", "ตาราง"],
    answer:
      "Activity Mode ใช้วางกิจกรรมตามวันและเวลาบน Week Spine ครับ เพิ่ม แก้ไข ลากย้าย ปรับเวลา ทำสำเนา ล็อก และจัดหมวดหมู่หรือ Tag ได้ มีทั้งมุมมองรายสัปดาห์และ Cycle 4 สัปดาห์ กิจกรรมทั้งวันยังเป็นกิจกรรมปกติที่ยาว 00:00 ถึง 00:00 วันถัดไป แต่จะไม่แสดงบน Reminder Timeline และไม่แจ้ง Telegram",
  },
  {
    keywords: ["mr.zettascale", "ผู้ช่วย", "ai ทำอะไร", "ai ช่วยอะไร"],
    answer:
      "ผู้ช่วย MR. Zettascale refacter สามารถร่างกิจกรรม หาเวลาว่าง วางแผนหลายงาน แบ่งช่วงโฟกัส 90 นาทีพร้อมพัก 15 นาที สรุปรายวัน สร้างภาพรวมรายวันแบบภาพ SVG (/overview) วิเคราะห์การนอน และรับรู้เวลาปัจจุบันตามจริงได้ครับ คุณตรวจแก้และยืนยันก่อนบันทึกลงตารางจริงเสมอ ส่วนปุ่มคำถามทั่วไปตอบจาก backend โดยไม่ใช้ AI quota ครับ",
  },
  {
    keywords: ["times คืออะไร", "t.i.m.e.s คืออะไร", "t.i.m.e.s. คืออะไร", "แอปนี้", "โปรแกรมนี้"],
    answer:
      "T.i.M.E.S. ย่อมาจาก “Task Interactive & Management Efficiency Intelligent System” เป็นระบบวางแผนเวลาและพื้นที่ทำงานประจำวันที่เชื่อม 3 โหมดหลักเข้าด้วยกันครับ:\n• Activity Mode สำหรับวางแผนบล็อกกิจกรรมบนตาราง Week Spine และ Cycle\n• Reminder Mode สำหรับติดตามและแจ้งเตือนสิ่งที่ต้องทำแยกจากตารางกิจกรรม\n• Cozy Desk บ้านจำลอง 2D ที่ปรับบรรยากาศตามเวลาจริง มีภารกิจประจำวัน เชื่อม Google Workspace และมีผู้ช่วย AI (MR. Zettascale refacter) คอยช่วยวางแผน\n\nข้อมูลหลักเก็บแยกตามบัญชีใน Firestore เพื่อซิงก์ข้ามอุปกรณ์ที่ออนไลน์ ส่วนประวัติแชตและดราฟต์เก็บในเบราว์เซอร์เครื่องนั้นเพื่อความเป็นส่วนตัวครับ เลือกหัวข้อต่อยอดด้านล่างเพื่อดูรายละเอียดแต่ละส่วนได้เลยครับ",
  },
];

function matchTimesQuestion(input) {
  const text = String(input || "").toLowerCase().trim();
  if (!text) return null;
  const exact = TOPICS.find(
    (topic) => topic.question?.toLowerCase().replace(/\?$/, "") === text.replace(/\?$/, "")
  );
  if (exact) return { answer: exact.answer, question: exact.question || null };
  if (/สร้าง|เพิ่ม|นัดหมาย|วางกิจกรรม|กำหนดเวลา/.test(text)) return null;
  const topic = TOPICS.find(({ keywords }) =>
    keywords.some((keyword) => text.includes(keyword))
  );
  return topic ? { answer: topic.answer, question: topic.question || null } : null;
}

function answerTimesQuestion(input) {
  return matchTimesQuestion(input)?.answer || null;
}

module.exports = { TEXT, answerTimesQuestion, matchTimesQuestion, TOPICS };
