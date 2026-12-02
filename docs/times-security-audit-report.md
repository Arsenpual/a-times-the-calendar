# รายงานการตรวจสอบความปลอดภัยและประเมินความเสี่ยง — T.i.M.E.S (`a-times-the-calendar`)

> [!IMPORTANT]
> **ประเภทการตรวจ:** Static Code & Configuration Security Audit (Read-Only, Non-Destructive)  
> **วันที่ตรวจ:** 1 ธันวาคม 2026 | **ขอบเขต:** `frontend/`, `backend/`, `functions/`, `cloud-run-reminder-worker/`, `firestore.rules`, `.github/workflows/`, `.env*`, Git history  
> **ข้อกำหนดด้านความลับ:** ค่า Secret/Credential ทั้งหมดถูก Redact ไม่แสดงค่าจริงในรายงานฉบับนี้ และไม่มีการแก้ไขไฟล์ใด ๆ ในโปรเจกต์ระหว่างการตรวจ

---

## A. Executive Summary

### คำตอบต่อคำถามหลัก (Final Objective)

> **บุคคลที่ไม่ได้รับอนุญาต (หรือบัญชีผู้ใช้ทั่วไปที่สมัครใหม่ฟรี) สามารถทำให้เจ้าของ T.i.M.E.S เกิดค่าใช้จ่ายสูงผิดปกติ, เข้าถึงข้อมูลผู้ใช้อื่น, หรือกระทบระบบโดยเจ้าของไม่รู้ตัวได้หรือไม่?**

**คำตอบ: ได้ — ยืนยันด้วยหลักฐานโค้ดจริงในระดับ Critical ทั้ง 3 ด้าน:**

1. **ความเสียหายทางการเงิน (API Cost Abuse — CRITICAL):**
   - **Cozy Desk AI เปิดให้ผู้ใช้ Google/Firebase ทุกคนเรียกใช้ Gemini (`gemini-4-hydrogen`) โดยตรง** โดยไม่ผ่าน developer gate (`GEMINI_CHAT_DEVELOPER_UIDS`), ไม่สนใจ kill switch (`GEMINI_CHAT_ENABLED=false`), ไม่มี global cap, ไม่มี `maxOutputTokens`, และมีช่องโหว่ให้ผู้ใช้ **รีเซ็ตโควต้าของตัวเองเป็น 0 และขยายลิมิตเป็น 1,000,000 token ได้เองไม่จำกัด** ผ่าน `POST /api/cozy-desk/characters/quota-config`
   - ผู้ใช้สามารถส่ง payload ขนาดสูงสุดเกือบ **14 MB** (`express.json({ limit: "15mb" })`) ยัดเข้า `systemInstruction` ของ Gemini ผ่าน `sleepLogsContext` หรือ `tasksContext.errorDetail` ที่ไม่จำกัดความยาว
   - **Google Geocoding API v4 + Google Weather API (5 Billable GCP Calls/ครั้ง)** เปิดให้ผู้ใช้ Firebase/Telegram ทุกคนเรียกได้โดยไม่มี cache, ไม่มี daily/global quota และไม่มี kill switch (บน Telegram ทุกครั้งที่กดปุ่มสลับโหมด/กิจกรรมจะยิง 5 API calls ใหม่ทุกครั้ง)
2. **การเข้าถึงข้อมูลและการยึดบัญชีข้ามผู้ใช้ (Cross-User Takeover — CRITICAL):**
   - `firestore.rules` เปิด wildcard `match /users/{userId}/{document=**}` ให้ client อ่าน/เขียนเอกสารทุกชิ้นใต้ `users/{uid}` รวมทั้งโฟลเดอร์ `private/` ที่ backend สมมติว่าเป็น server-only (`telegramAuth`, `calendarAuth`, `gemini-usage-*`, `notification-limits`)
   - เมื่อเชื่อมกับโค้ด auto-repair ใน `GET /api/telegram/status` ผู้ใช้ทั่วไปสามารถเขียน `chatId` ของเหยื่อ (รวมถึงแอดมิน) ลงเอกสาร `private/telegramAuth` ของตัวเองผ่าน Firebase Client SDK แล้วเรียก `/api/telegram/status` เพื่อ **ยึด `telegram-chat-owners/{victimChatId}` มาเป็นของตัวเอง** ทำให้ดักอ่านข้อความ Telegram ขาเข้าของเหยื่อและส่งข้อความบอทไปยังแชทใดก็ได้
3. **การบายพาสยืนยันตัวตนเมื่อคอนฟิกผิดพลาด (Fail-Open Auth — CRITICAL):**
   - `backend/lib/firestore-db.js` สลับไปใช้ `createInMemoryAuthStub()` **โดยอัตโนมัติ** หาก Firebase Admin init ล้มเหลว (ไม่มี guard สำหรับ production) ซึ่งยอมรับ token คงที่ `"sandbox-preview-token"` และถอดรหัส **JWT ปลอมที่ไม่ได้ตรวจลายเซ็น** เพื่อสวมรอยเป็น `uid` ใดก็ได้ (รวมถึง developer UID)
   - `backend/lib/telegram-webhook.js` ตรวจ `X-Telegram-Bot-Api-Secret-Token` ด้วย `!==` ซึ่งหาก `TELEGRAM_WEBHOOK_SECRET` ว่างหรือไม่ได้ตั้ง จะเกิด `undefined !== undefined` (`false`) ปล่อยให้ผู้ไม่หวังดีปลอม Telegram webhook ได้ทั้งหมด
   - ในเครื่องพัฒนาพบ `GOOGLE_OAUTH_STATE_SECRET` ถูกคัดลอกเป็นคำสั่ง shell ตัวอย่าง (`node -e "..."`) แทนค่าสุ่มจริง — **ต้องตรวจสอบทันทีว่าค่าเดียวกันนี้ถูกวางไว้บน Render Production หรือไม่**

### สรุปสถานะความเสี่ยงรวม (Overall Posture: **High / Critical Risk**)

| ระดับความรุนแรง | จำนวนข้อค้นพบ | ตัวอย่างประเด็นหลัก |
|---|---:|---|
| **Critical** | 6 | Firestore `private/*` exposure → Telegram Hijack, Cozy Desk Open AI + Self-Reset Quota, 14 MB Prompt Stuffing + No `maxOutputTokens`, Uncapped Google Weather/Geocoding, Fail-Open Auth Stub, Telegram Webhook Unset-Secret Bypass |
| **High** | 5 | Literal `GOOGLE_OAUTH_STATE_SECRET` / Secrets in `frontend/.env`, Calendar `RRULE` Event-Loop DoS, Cozy Desk Full Google Drive Scope + Unused Token/Gmail Forwarding, Multimodal/Timeout Retry Multiplication (2×–3×), Telegram Linking Flaws |
| **Medium** | 7 | Prototype-Key Allowlist Bypass, Firestore `.doc()` Path Injection, OAuth Nonce Replay & UTF-8 Bug, Client-Only Activity Lock, Shared-Device FCM Push Leak, Permissive CORS & Missing CSP/Headers, Local Dev Webhook Clobbering & Logging PII |
| **Low** | 3 | Outbound `..` Path Traversal on Calendar/Geocoding, Unvalidated Fields/Batch Limits & CSV Formula Injection, CI/CD Workflow Permissions/Pinning & Retired Cloud Run Dockerfile |

> [!TIP]
> **จุดแข็งที่ตรวจพบในโค้ดจริง:** ทีมพัฒนามีความตระหนักด้านความปลอดภัยในหลายจุดที่ดีมาก เช่น การเข้ารหัส Google Calendar refresh token ด้วย AES-256-GCM, ระบบ quota แบบ Firestore Transaction + Developer Gate ใน `gemini-chat.js` (สำหรับ `/api/ai/*` และ Telegram AI), การแยก dev mockups ออกจาก production bundle ผ่าน Rollup build guard, การไม่มี sink เสี่ยง XSS (`dangerouslySetInnerHTML`/`eval`) ใน frontend, และการ redact คีย์ API ใน error wrapper ของ Gemini/Weather/Telegram

---

## B. Architecture Overview & Data Flow / Trust Boundaries

### สถาปัตยกรรมที่ค้นพบจริงใน Repository

- **Frontend SPA (React 18 + Vite 5):** Deploy บน **GitHub Pages** (`timesapp.online` / `arsenpual.github.io`) ผ่าน [deploy-frontend.yml](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/.github/workflows/deploy-frontend.yml) ไม่มีการนำเข้า `firebase/firestore` client SDK เลย ทุกคำขอข้อมูลแอปวิ่งผ่าน Backend REST API ยกเว้น **Cozy Desk** ที่ขอ Google OAuth token แยกฝั่ง client แล้วเรียก Google Tasks, Drive, Gmail และ YouTube Data API โดยตรงจากเบราว์เซอร์
- **Backend API (Node.js + Express 4):** Deploy บน **Render.com** (`times-the-calendar-backend`) มีหน้าที่ตรวจ Firebase ID Token (`requireAuth`), คุยกับ Firestore ผ่าน Firebase Admin SDK, จัดการ Google Calendar OAuth (server-managed refresh token), รับ Telegram Webhook, รัน Priority News Watcher (background interval ทุก 5 นาที), และเป็น proxy เรียก Gemini API, Google Weather/Geocoding API และ Google News RSS
- **Scheduled Notification Worker:** ใช้ **Firebase Functions v2** (`asia-southeast3`) [functions/index.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/functions/index.js) รัน `checkDueReminders` ทุก 1 นาที อ่าน Firestore `collectionGroup` และส่ง FCM Push (`cloud-run-reminder-worker/` ถูกปลดระวางแล้วและ exit code 1 ทันที)

### แผนภาพ Data Flow และ Trust Boundaries

```mermaid
flowchart LR
    subgraph TB1["Trust Boundary 1: Untrusted Client Browser"]
        UI["React SPA (Activity / Reminder / Cozy Desk)"]
        SW["firebase-messaging-sw.js (FCM)"]
        Store["IndexedDB (Firebase) + sessionStorage (Cozy OAuth) + localStorage"]
    end

    subgraph TB2["Trust Boundary 2: Public Internet / Google Client APIs"]
        GClient["Google Tasks / Drive / Gmail / YouTube API"]
        FBDirect["Firestore Client REST/SDK (Exposed via firestore.rules!)"]
        TGUser["Telegram Users / Webhook"]
    end

    subgraph TB3["Trust Boundary 3: Render Express Backend (Admin SDK)"]
        AuthMW["requireAuth (verifyIdToken / Fail-Open Stub)"]
        CoreAPI["Core CRUD + Calendar + Data Lab"]
        AIAPI["/api/ai/* (Dev-Gated + Txn Quota)"]
        CozyAPI["/api/cozy-desk/* (Open Auth + In-Mem Quota)"]
        TGAPI["/api/telegram/* + Webhook + News Watcher"]
    end

    subgraph TB4["Trust Boundary 4: Cloud & Billable Providers"]
        FS["Cloud Firestore (Admin SDK bypasses rules)"]
        Fn["Firebase Functions v2 (checkDueReminders 1m)"]
        Gemini["Gemini API (GEMINI_API_KEY)"]
        GWeather["Google Geocoding v4 + Weather API"]
        GCal["Google Calendar API + OAuth"]
    end

    UI -->|"Bearer Firebase ID Token"| AuthMW
    UI -->|"Cozy OAuth Access Token"| GClient
    UI -.->|"Unintended Bypass via Web API Key"| FBDirect
    FBDirect --> FS
    TGUser -->|"X-Telegram-Bot-Api-Secret-Token"| TGAPI

    AuthMW --> CoreAPI
    AuthMW --> AIAPI
    AuthMW --> CozyAPI
    AuthMW --> TGAPI

    CoreAPI --> FS
    CoreAPI --> GCal
    AIAPI --> Gemini
    AIAPI --> GWeather
    CozyAPI --> Gemini
    CozyAPI --> FS
    TGAPI --> FS
    TGAPI --> Gemini
    TGAPI --> GWeather
    Fn --> FS
    Fn -->|"FCM Multicast"| SW
```

### การวิเคราะห์ Trust Boundaries ทั้ง 4 เส้นทางหลัก

| เส้นทางข้อมูล | จุด AuthN / AuthZ | จุด Validate Input | สมมติฐานความปลอดภัยที่ Backend **ไม่ได้บังคับใช้จริง** |
|---|---|---|---|
| **1. Client → Backend → AI Provider** | `requireAuth` ตรวจ Firebase ID Token; `/api/ai/*` บังคับ `isDeveloperUser`; `/api/cozy-desk/*` **ไม่บังคับ** developer gate (ยกเว้น Antigravity/AI Studio ที่ล็อก localhost แล้ว) | `/api/ai/*` จำกัด 1,200 chars; `/api/cozy-desk/*` **ไม่จำกัด** `sleepLogsContext` / `tasksContext.errorDetail` และไม่มี `maxOutputTokens` | Backend สมมติว่า Cozy Desk token quota ควบคุมค่าใช้จ่ายได้ แต่ `/characters/quota-config` ให้ผู้ใช้รีเซ็ตเองได้ และ Weather API ถูกเรียกก่อนตรวจโควต้า AI |
| **2. Client → Firebase → Backend** | Frontend คุยเฉพาะ Firebase Auth และส่ง ID Token ให้ Backend แต่ Firestore เปิดรับ Client SDK ตรงใต้ `users/{uid}/**` | `firestore.rules` **ไม่มี** type/size/schema validation เลย | คอมเมนต์ใน `firestore-db.js:352-372` และ `privacy.html:120` สมมติว่า `users/{uid}/private/*` เข้าถึงได้เฉพาะ Backend แต่ `firestore.rules:51-55` อนุญาต client อ่าน/เขียนทั้งหมด |
| **3. Activity → Reminder → Cozy Desk → Backend** | ทุกฟีเจอร์แชร์ `req.userId`; Cozy Desk มี secondary Firebase Auth (`cozy-desk-google-auth`) + `sessionStorage` token | Lock กิจกรรมตรวจเฉพาะฝั่ง Frontend; `reminders.js` ไม่ตรวจ type/size ของ 8 fields; `calendar.js` ไม่ตรวจ `lockedActivities` | Backend สมมติว่า client เคารพ Activity Lock และ overlap limit; `useCozyAssistantStreaming.ts` ส่ง `X-Google-Access-Token` และ `gmailContext` ไปยัง Backend ทั้งที่ Backend ไม่ได้ใช้ |
| **4. Google Auth → AuthZ → Protected Resources** | Calendar OAuth ใช้ server-side AES-256-GCM + HMAC `state`; Cozy Desk ใช้ client-side Firebase popup OAuth | OAuth `state` ตรวจ HMAC + 10m TTL แต่ **ไม่ consume `nonce`**; ไม่มี PKCE/cookie binding | สมมติว่า `GOOGLE_OAUTH_STATE_SECRET` เป็นค่าสุ่มจริง (แต่ใน `.env` เป็นคำสั่ง shell ตัวอย่าง), และสมมติว่า Logout หลักล้างทุก token (แต่ไม่ revoke Cozy token และไม่ unregister FCM token) |

---

## C. Critical Findings (ข้อค้นพบระดับวิกฤตและสูง)

### [SEC-01] `firestore.rules` เปิดสิทธิ์อ่าน/เขียน `users/{userId}/private/*` → ยึดแชท Telegram ข้ามผู้ใช้, รีเซ็ตโควต้า และสแปม Cloud Functions
- **Severity:** **Critical** | **Classification:** Confirmed Vulnerability | **CVSS 4.0:** `CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:N/VC:H/VI:H/VA:H/SC:H/SI:H/SA:L` (**8.7 / High–Critical**; Critical จากผลกระทบข้ามบัญชีและ Privacy/Financial chain)
- **Affected Components:** [firestore.rules](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/firestore.rules#L51-L55), [firestore-db.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/firestore-db.js#L352-L374), [telegram.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/telegram.js#L608-L611), [telegram.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/telegram.js#L691-L702), [gemini-chat.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/gemini-chat.js#L79-L82), [functions/index.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/functions/index.js#L43-L56)
- **Attack Prerequisites:** บัญชีผู้ใช้ทั่วไปที่ล็อกอิน Firebase Auth ได้ (สมัครฟรีด้วยบัญชี Google ใดก็ได้) และรู้ Firebase Web Config (ซึ่งเป็นค่าสาธารณะใน bundle)
- **Evidence:**
  ```javascript
  // firestore.rules:51-55
  match /users/{userId}/{document=**} {
    allow read: if isOwner(userId);
    allow write: if isOwner(userId) && !isActivityCategoryPath(document);
  }
  ```
  ```js
  // backend/routes/telegram.js:693-700
  const data = (await telegramAuthDoc(req.userId).get()).data();
  if (data?.chatId && data.chatOwnerIndexedFor !== String(data.chatId)) {
    const batch = db.batch();
    batch.set(telegramChatOwnerDoc(data.chatId), { userId: req.userId, updatedAt: Date.now() }, { merge: true });
    batch.set(telegramAuthDoc(req.userId), { chatOwnerIndexedFor: String(data.chatId) }, { merge: true });
    await batch.commit();
  }
  ```
- **Conceptual Exploit & Impact:**
  1. **Cross-User Telegram Hijacking:** ผู้โจมตีเขียน `{ chatId: "<victimChatId>", chatOwnerIndexedFor: "" }` ลง `users/{attackerUid}/private/telegramAuth` ตรงผ่าน Firestore Client REST/SDK แล้วเรียก `GET /api/telegram/status` ส่งผลให้ Backend ใช้สิทธิ์ Admin SDK เขียนทับ `telegram-chat-owners/{victimChatId}` เป็นของ `attackerUid` ข้อความ Telegram ขาเข้าของเหยื่อหลังจากนั้นจะถูก mirror เข้า `telegramMessagesCol(attackerUid)` และผู้โจมตีส่งข้อความจากบอทไปยัง `chatId` ใดก็ได้ผ่าน `POST /api/telegram/messages` และ `/notify`
  2. **Quota & Lock Bypass:** ผู้ใช้ลบหรือแก้ `users/{uid}/private/telegramAuth/notification-limits/*`, `deliveries/*`, `gemini-usage-days/*`, `gemini-usage-windows/*` และ `lockedActivities/*` ได้โดยตรง
  3. **Encrypted Credential Exposure:** Client อ่าน/เขียนทับ `users/{uid}/private/calendarAuth` (AES-256-GCM blob) ได้ตรง ขัดกับ `privacy.html:120`
  4. **Firestore & Cloud Functions Cost Amplification:** เขียนเอกสาร `reminders`/`activity-notifications`/`fcmTokens` ขนาดใหญ่หรือจำนวนมากโดยข้าม Express rate limiter ทำให้ `checkDueReminders` (รันทุก 1 นาที) เกิด read/write/FCM fanout มหาศาล
- **Recommended Mitigation:** เนื่องจาก Frontend ปัจจุบัน **ไม่ได้ใช้ Firestore Client SDK เลย** ให้เปลี่ยน `firestore.rules` เป็น `match /{document=**} { allow read, write: if false; }` ทันที (Default Deny ทั้งฐานข้อมูล) และปรับ `GET /api/telegram/status` ให้ห้ามเขียนทับ `telegram-chat-owners/{chatId}` หากมี `userId` อื่นเป็นเจ้าของอยู่แล้ว
- **Verification:** ทดสอบด้วย `@firebase/rules-unit-testing` ว่าการอ่าน/เขียนทุก path (รวม `users/{uid}/private/*`) จาก authenticated client ถูกปฏิเสธทั้งหมด และทดสอบ `GET /api/telegram/status` ว่าไม่ยึด `chatId` ของผู้ใช้อื่น

---

### [SEC-02] Cozy Desk AI เปิดให้ผู้ใช้ทั่วไปทุกคนเรียกใช้ Gemini + ช่องโหว่รีเซ็ตโควต้าตัวเองไม่จำกัด (`/characters/quota-config`)
- **Severity:** **Critical** | **Classification:** Confirmed Vulnerability | **CVSS 4.0:** `CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:N/VC:N/VI:L/VA:H/SC:N/SI:N/SA:H` (**8.6 / High–Critical**; Critical ด้าน Financial Security)
- **Affected Components:** [backend/index.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/index.js#L252), [cozy-desk.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/cozy-desk.js#L237-L275), [cozy-desk.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/cozy-desk.js#L570-L586), [cozy-desk.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/cozy-desk.js#L698-L721), [cozy-desk.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/cozy-desk.js#L1002-L1026), [cozy-desk.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/cozy-desk.js#L1124-L1150), [cozy-desk-state.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/cozy-desk-state.js#L9-L26)
- **Evidence:**
  - `cozyDeskRouter` ผูกเฉพาะ `requireAuth` ไม่มี `isDeveloperUser` และไม่ตรวจ `GEMINI_CHAT_ENABLED`
  - `POST /api/cozy-desk/characters/quota-config` (`cozy-desk.js:698-721`) ไม่มี `requireLocalDevOnly` หรือ admin check — อนุญาตให้ผู้ใช้ทุกคนส่ง `{ "dailyLimit": 1000000, "resetUsage": true }` เพื่อตั้งโควต้าใหม่เป็น 1,000,000 token, รีเซ็ต `tokensUsed = 0`, และล้าง `RESOURCE_EXHAUSTED`/`QUOTA_EXHAUSTED` cooldown ได้ 60 ครั้ง/15 นาที
  - โควต้าอยู่ในหน่วยความจำ (`userQuotaStates = new Map()`) เท่านั้น ไม่มี global daily cap ระดับระบบ และรีเซ็ตทุกครั้งที่ server restart
- **Financial Impact:** ผู้ใช้ทั่วไป 1 คน (หรือ bot สมัครหลายบัญชี Google ฟรี) สามารถเรียกใช้ `gemini-4-hydrogen` ได้ไม่จำกัดผ่าน 4 endpoints (`/sleep/extract`, `/sleep/analyze`, `/assistant/chat`, `/assistant/execute-task`) และแม้เจ้าของจะปิด `GEMINI_CHAT_ENABLED=false` ก็หยุดไม่ได้ — ก่อค่าใช้จ่าย Gemini API ได้หลายร้อยถึงหลายพันดอลลาร์ต่อวันหากเปิด Billing ไว้โดยไม่มี Budget Cap
- **Recommended Mitigation:** ล็อก `POST /api/cozy-desk/characters/quota-config` ด้วย `requireLocalDevOnly` (หรือตัดออกใน production) และบังคับให้ทุก Gemini endpoint ใน Cozy Desk ผ่าน `claimGeminiChatUsage(req.userId)` (หรือ Firestore transactional quota ที่มี global cap + developer gate + `GEMINI_CHAT_ENABLED` kill switch)
- **Verification:** ทดสอบเรียก `/api/cozy-desk/characters/quota-config` และ `/api/cozy-desk/assistant/chat` ด้วยบัญชีที่ไม่ใช่ developer หรือเมื่อ `GEMINI_CHAT_ENABLED=false` ต้องคืน `403`/`503`

---

### [SEC-03] Unbounded ~14 MB Prompt Stuffing เข้า `systemInstruction` ของ Gemini + ไม่มี `maxOutputTokens` / `thinkingLevel` Cap
- **Severity:** **Critical** | **Classification:** Confirmed Vulnerability | **CVSS 4.0:** `CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:N/VC:N/VI:N/VA:H/SC:N/SI:N/SA:H` (**8.6 / High–Critical**; Critical ด้าน Financial Security)
- **Affected Components:** [backend/index.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/index.js#L92), [cozy-desk-sleep.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/cozy-desk-sleep.js#L613-L661), [cozy-desk-prompts.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/cozy-desk-prompts.js#L264), [cozy-desk.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/cozy-desk.js#L355-L1261), [gemini-api.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/gemini-api.js#L309-L348), [ai-activity-draft.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/ai-activity-draft.js#L407)
- **Evidence:**
  - `backend/index.js:92`: `app.use(express.json({ limit: "15mb" }));` ใช้กับทุก route ทั่วระบบ
  - `cozy-desk-sleep.js:621-655`: `formatSleepLogsContext(req.body.sleepLogsContext)` ไม่ทำ `.slice()`, ไม่เรียก `sanitizeSleepRecord()`, และไม่จำกัดความยาวของ `log.date`, `log.dateLabel`, `log.bedtime`, `durationText` แล้วนำไปต่อเข้า `systemInstruction` ในทั้ง `/assistant/chat` (`cozy-desk.js:1042`) และ `/assistant/execute-task` (`cozy-desk.js:1173`)
  - `cozy-desk-prompts.js:264`: เมื่อ `tasksContext.status === "unavailable"` ค่า `tasksContext.errorDetail` ถูกแทรกเข้า `systemInstruction` โดยไม่จำกัดความยาว
  - **ทุกคำขอ Gemini ใน Cozy Desk** และ `generateActivityWithGemini` ไม่กำหนด `maxOutputTokens` และไม่จำกัด `thinkingLevel` (`gemini-4-hydrogen` จึงสร้าง thinking + output token ได้เต็มเพดานโมเดล)
- **Financial Impact:** เพียง 1 HTTP request ภายใต้ rate limit 25 req/15m สามารถส่ง input ระดับหลายแสนถึงหลักล้าน token (จนถึง context window ของโมเดล) พร้อม output + thinking token แบบไม่จำกัด ทำให้ต้นทุนต่อคำขอพุ่งสูงกว่าปกติหลายสิบถึงหลายร้อยเท่า
- **Recommended Mitigation:** ลด global `express.json({ limit: "256kb" })` และแยก `express.json({ limit: "6mb" })` เฉพาะ `/sleep/extract`; บังคับ sanitize และ cap `sleepLogsContext` (เช่น สูงสุด 14 รายการผ่าน `sanitizeSleepRecord`) และ `errorDetail` (≤ 200 ตัวอักษร); บังคับ `maxOutputTokens` และ `thinkingLevel: "LOW"` บนทุกคำขอ AI รวมทั้งเพิ่มรองรับ `maxOutputTokens` ใน `generateContentStream`
- **Verification:** ส่ง payload `sleepLogsContext` ยาว 500 KB หรือ 100 รายการ ต้องถูกปฏิเสธ (413/400) หรือตัดสั้นอย่างเข้มงวดก่อนถึง Gemini; ตรวจสอบ unit test ว่าทุก call มี `maxOutputTokens`

---

### [SEC-04] Google Geocoding API v4 + Weather API (5 Billable GCP Calls/ครั้ง) เปิดใช้งานโดยไม่มี Cache, Quota หรือ Kill Switch
- **Severity:** **Critical** | **Classification:** Confirmed Vulnerability | **CVSS 4.0:** `CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:N/VC:N/VI:N/VA:H/SC:N/SI:N/SA:H` (**8.6 / High–Critical**; Critical ด้าน Financial Security)
- **Affected Components:** [ai-weather-plan.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/ai-weather-plan.js#L46-L47), [google-weather.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/google-weather.js#L43-L87), [telegram-weather.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/telegram-weather.js#L88-L99)
- **Evidence:**
  - `google-weather.js:48,68-69,76-84`: ทุก 1 การค้นหาจะยิง 1 Geocoding v4 + 1 `currentConditions` + 1 `forecast/days` + 2 `forecast/hours` (48 ชม. ทีละ 24) = **5 billable Google Maps/Weather API calls**
  - `ai-weather-plan.js:46-47` เรียก `find()` + `lookup()` **ก่อน** `claimUsage(req.userId)` (L74) จึงไม่มี developer gate, ไม่มี daily/global quota และไม่มี kill switch
  - `telegram-weather.js:92-93`: `show()` ยิง Geocoding + Weather ใหม่ 5 calls **ทุกครั้งที่กดปุ่ม inline บน Telegram** (`mode:*`, `activity:*`, `duration:*`, `view:*`, `refresh`) ไม่มี cache เลย ที่ `isChatRateLimited = 24/min` แค่ 1 บัญชีที่เชื่อม Telegram ยิงได้ถึง **120 GCP API calls/นาที (7,200 calls/ชม.)**
- **Financial Impact:** Google Maps Platform (Geocoding v4 + Weather API) คิดค่าบริการตามจำนวน request; บอทหรือผู้ใช้ไม่กี่บัญชีสามารถเผา credit ฟรีรายเดือนหมดภายในไม่กี่ชั่วโมงและสร้างบิลส่วนเกินบน GCP Billing
- **Recommended Mitigation:** เพิ่ม `GOOGLE_WEATHER_ENABLED` kill switch, ใส่ Firestore transactional daily/global quota ก่อนเรียก `find()`/`lookup()` (หรือล็อก developer-only ระหว่างทดสอบ), และเพิ่ม cache พิกัดและผลพยากรณ์ (เช่น 15–30 นาทีต่อตำแหน่ง) เพื่อไม่ให้การกดปุ่มสลับ UI บน Telegram เสียค่า API ซ้ำ
- **Verification:** กดสลับปุ่ม `activity`/`duration`/`view` บน Telegram 5 ครั้งติดกันต้องเรียก `lookupGoogleWeather` เพียง 1 ครั้ง; เกิน global cap ต้องตอบ 429 โดยไม่เรียก Google API

---

### [SEC-05] Fail-Open Authentication Stub ใน Backend & Frontend ที่สามารถเปิดทำงานได้ใน Production
- **Severity:** **Critical** | **Classification:** Confirmed Vulnerability (Conditional on Credential Misconfiguration) | **CVSS 4.0:** `CVSS:4.0/AV:N/AC:L/AT:P/PR:N/UI:N/VC:H/VI:H/VA:H/SC:H/SI:H/SA:H` (**9.2 / Critical** เมื่อเข้าสู่เงื่อนไข)
- **Affected Components:** [firestore-db.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/firestore-db.js#L248-L309), [firebase-auth.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/src/shared/config/firebase-auth.js#L4-L42), `frontend/dist/assets/index-*.js`
- **Evidence:**
  - `firestore-db.js:248-270, 292-309`: เมื่อ `hasFirebaseAdminCreds` เป็น `false` หรือ `initializeApp()` โยน error ใด ๆ (เช่น วาง `GOOGLE_APPLICATION_CREDENTIALS_JSON` หลายบรรทัดผิดรูป) ระบบไม่ crash แต่สลับไปใช้ `createInMemoryAuthStub()` ที่รับ `"sandbox-preview-token"` และถอดรหัส payload ของ JWT 3 ส่วนใด ๆ โดย **ไม่ตรวจลายเซ็น, ไม่ตรวจ `exp`, ไม่ตรวจ `aud`/`iss`**
  - `firebase-auth.js:4-42`: ไม่มี guard `import.meta.env.DEV` และพบ `"sandbox-preview-token"` ถูกคอมไพล์อยู่ใน `frontend/dist/` จริง
- **Impact:** หากเกิด misconfiguration ระหว่าง rotate credential บน Render ขณะที่ `GEMINI_API_KEY` / `GOOGLE_WEATHER_API_KEY` ยังอยู่ ผู้โจมตีที่ไม่ต้องล็อกอินสามารถปลอม unsigned JWT ระบุ `uid` ใดก็ได้ (รวมถึง `GEMINI_CHAT_DEVELOPER_UIDS`) เพื่อผ่าน `requireAuth` และเผาโควต้า AI/Weather ได้ทันที
- **Recommended Mitigation:** บน Backend ให้ **fail closed** (throw error ปิด process ทันทีตอน startup) หาก `!isFirebaseAdminConfigured` ยกเว้นเมื่อตั้งค่า `ALLOW_IN_MEMORY_SANDBOX=true` ร่วมกับ `NODE_ENV !== "production"` และไม่มี `RENDER`/`K_SERVICE`; บน Frontend ให้ครอบ `createSandboxFallbackAuth` ด้วย `import.meta.env.DEV` เท่านั้น
- **Verification:** รัน Backend ด้วย `NODE_ENV=production` โดยไม่ใส่ Firebase creds ต้อง exit non-zero ทันที; ตรวจสอบ `frontend/dist` ต้องไม่พบ `sandbox-preview-token`

---

### [SEC-06] Telegram Webhook Secret Bypass เมื่อไม่ได้ตั้งค่า (`undefined !== undefined`) + Non-Timing-Safe Compare
- **Severity:** **Critical** (when unset/empty) / **Medium** (timing compare when set) | **Classification:** Confirmed Vulnerability | **CVSS 4.0:** `CVSS:4.0/AV:N/AC:L/AT:P/PR:N/UI:N/VC:L/VI:H/VA:H/SC:L/SI:H/SA:L` (**8.2 / High**; Critical เมื่อ secret ว่าง)
- **Affected Components:** [telegram-webhook.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/telegram-webhook.js#L321-L322), [backend/index.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/index.js#L278)
- **Evidence:**
  ```js
  // backend/lib/telegram-webhook.js:322
  if (req.get("X-Telegram-Bot-Api-Secret-Token") !== process.env.TELEGRAM_WEBHOOK_SECRET) return res.sendStatus(401);
  ```
- **Conceptual Exploit & Impact:** หาก `TELEGRAM_WEBHOOK_SECRET` เป็น `undefined` หรือ `""` การส่ง `POST /api/telegram/webhook` โดยไม่แนบ header (หรือส่งค่าว่าง) จะผ่านการตรวจทันที ทำให้ผู้โจมตีภายนอกปลอม `chatId` ของแอดมินเพื่อแก้ประกาศทั้งแอป (`/announce`), สั่ง `/ai on` เผา Gemini API, ยิง `/weather` เผา Google Weather API, และยัดข้อความปลอมเข้าประวัติแชทของผู้ใช้ที่เชื่อมไว้
- **Recommended Mitigation:** Fail closed ทันทีเมื่อ `!expectedSecret` (คืน `503` หรือ `401`) และเทียบค่าด้วย `crypto.timingSafeEqual` บน SHA-256 digest หรือ Buffer ที่เช็ค byte length แล้ว
- **Verification:** เพิ่ม unit test ส่ง `POST /api/telegram/webhook` เมื่อ `TELEGRAM_WEBHOOK_SECRET` เป็น `undefined` และ `""` ต้องได้ `401`/`503` เสมอ

---

### [SEC-07] `GOOGLE_OAUTH_STATE_SECRET` ในไฟล์ `.env` เป็นคำสั่ง Shell ตัวอย่าง + Secret Backend รั่วซ้ำใน `frontend/.env`
- **Severity:** **High** (Critical หากค่าเดียวกันถูกคัดลอกไปใช้บน Render Production) | **Classification:** Confirmed Vulnerability (Local Config) / Potential Vulnerability (Production)
- **Affected Components:** `backend/.env:45` (redacted), `frontend/.env:9-21, 38, 40-43, 48` (redacted), `backend/secrets/` (2 redundant service-account JSONs), [backend/.env.example](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/.env.example#L72)
- **Evidence:**
  - `backend/.env:45` และ `frontend/.env:41` ใส่ค่า `GOOGLE_OAUTH_STATE_SECRET` เป็นข้อความคำสั่ง shell ตัวอย่างจาก `.env.example:72` (`node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`) ตรง ๆ แทนผลลัพธ์สุ่ม
  - `frontend/.env` มี backend secrets ครบชุด (Service Account Private Key, `GOOGLE_OAUTH_CLIENT_SECRET`, `CALENDAR_TOKEN_ENCRYPTION_KEY`, `TELEGRAM_BOT_TOKEN`, `GOOGLE_WEATHER_API_KEY`) ซึ่งขัดกับกฎใน `frontend/.env.example:11-13` แม้ตอนนี้ `vite.config.js` จะ allowlist เฉพาะ 7 คีย์สาธารณะไม่ให้หลุดเข้า `dist/` แต่เพิ่มความเสี่ยงสูงหากมีการเปลี่ยน config ในอนาคต
  - `backend/.env:13-25` วาง `GOOGLE_APPLICATION_CREDENTIALS_JSON` แบบหลายบรรทัด ทำให้ `dotenv` ตัดเหลือแค่ `"{"` (ใช้งานไม่ได้แต่ทิ้ง private key ไว้ในไฟล์)
- **Recommended Mitigation:** ตรวจสอบ Render Dashboard ทันที — หาก `GOOGLE_OAUTH_STATE_SECRET` เป็นคำสั่ง shell ให้เปลี่ยนเป็นค่าสุ่ม 32-byte `base64url` ใหม่ทันที; ลบ backend secrets ทั้งหมดออกจาก `frontend/.env`; ลบคีย์ Service Account ที่ซ้ำซ้อนใน `backend/secrets/` และ revoke คีย์ที่ไม่ได้ใช้งานบน GCP IAM; เพิ่ม `*.pem`, `*-firebase-adminsdk-*.json`, `*service-account*.json` ใน `.gitignore`

---

### [SEC-08] Algorithmic CPU DoS (Event-Loop Freeze) ในการตรวจ Calendar `RRULE`
- **Severity:** **High** | **Classification:** Confirmed Vulnerability | **CVSS 4.0:** `CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:N/VC:N/VI:N/VA:H/SC:N/SI:N/SA:N` (**7.1 / High**)
- **Affected Components:** [calendar.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/calendar.js#L58-L121)
- **Evidence:** `calendar.js:85-97` วนลูปแบบ synchronous ทีละ 1 วัน (`while (cursor <= until && count <= limit)`) หากส่ง `FREQ=WEEKLY` ที่มี `start` ปีเก่ามาก (เช่น `0001-01-01`), `UNTIL=99991231`, และ `BYDAY=XX` (หรือไม่ตรงวันใดเลย) หรือ `INTERVAL=999999` ค่า `count` จะเป็น `0` ตลอดลูปหลายล้านรอบ ทำให้ Node.js single-threaded event loop ค้างและหยุดให้บริการผู้ใช้ทุกคนบน instance นั้น นอกจากนี้ `L102` ตรวจเฉพาะ `RRULE:` ตัวแรกแบบ case-sensitive
- **Recommended Mitigation:** ตรวจสอบว่าทุกค่าใน `BYDAY` อยู่ใน `RRULE_WEEKDAYS`, จำกัด `INTERVAL` (เช่น `1..52`), จำกัดระยะห่าง `until - start` (เช่น ไม่เกิน 5 ปี) และใส่ hard iteration cap ในทุก `while` loop; ตรวจทุกบรรทัดใน `recurrence` แบบ case-insensitive

---

### [SEC-09] Cozy Desk ขอสิทธิ์ Google Drive เต็มรูปแบบ (`auth/drive`), เก็บ Token ใน `sessionStorage`, ส่ง Token/Gmail เกินจำเป็น และขัดกับ `privacy.html`
- **Severity:** **High** | **Classification:** Confirmed Vulnerability / Compliance Gap | **CVSS 4.0:** `CVSS:4.0/AV:N/AC:H/AT:N/PR:N/UI:R/VC:H/VI:H/VA:N/SC:H/SI:H/SA:N` (**7.5 / High** เมื่อรวม blast radius หากเกิด XSS)
- **Affected Components:** [youtubeAuth.ts](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/src/features/cozy-desk/api/youtubeAuth.ts#L14-L21), [youtubeAuth.ts](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/src/features/cozy-desk/api/youtubeAuth.ts#L101-L118), [youtubeAuth.ts](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/src/features/cozy-desk/api/youtubeAuth.ts#L280-L303), [useCozyAssistantStreaming.ts](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/src/features/cozy-desk/hooks/useCozyAssistantStreaming.ts#L369-L371), [useCozyTaskDeliveryAndScheduler.ts](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/src/features/cozy-desk/hooks/useCozyTaskDeliveryAndScheduler.ts#L304-L322), [google-auth.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/src/features/auth/api/google-auth.js#L63-L83), [privacy.html](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/public/privacy.html#L154-L156)
- **Evidence:**
  1. `youtubeAuth.ts:299` ขอ scope `https://www.googleapis.com/auth/drive` (อ่าน/เขียน/ลบ **ทุกไฟล์ใน Google Drive ของผู้ใช้**) แทน `drive.file` เพื่อเลี่ยงปัญหา `localhost` OAuth handler
  2. เก็บ access token รวม 4 บริการ (`drive`, `gmail.readonly`, `tasks`, `youtube.readonly`) แบบ plaintext ใน `sessionStorage` (`cozy_desk_google_oauth_token_v1`)
  3. `useCozyAssistantStreaming.ts:369-371` ส่ง token นี้ไปใน header `X-Google-Access-Token` ให้ Backend ทั้งที่ `backend/routes/cozy-desk.js` ไม่เคยอ่าน header นี้เลย
  4. `useCozyTaskDeliveryAndScheduler.ts:304-322, 354` อ่านอีเมลล่าสุด 8 ฉบับจาก Gmail INBOX (`subject`, `from`, `snippet`) ส่งไป Backend (`gmailContext`) ทั้งที่ Backend ไม่ได้ใช้
  5. `google-auth.js:63-83` ตอน Logout หลักไม่ revoke Cozy Google OAuth token และไม่ล้าง `cachedAccessToken` ใน memory
  6. `privacy.html:154-156` ระบุว่า *"แอปไม่ขอสิทธิ์เข้าถึง Gmail, Google Drive..."* และ `L166` ระบุว่า Gemini เปิดเฉพาะนักพัฒนา ซึ่งขัดแย้งกับการทำงานจริงของ Cozy Desk (เสี่ยงต่อ Google OAuth Verification rejection และข้อกฎหมายข้อมูลส่วนบุคคล)
- **Recommended Mitigation:** ลบการส่ง `X-Google-Access-Token` และ `gmailContext` ที่ไม่ได้ใช้ทันที; ลด scope เป็น `drive.file` (หรือย้ายไป server-managed OAuth เหมือน Calendar); เรียก revoke & clear token ใน memory เมื่อ logout หลัก; อัปเดต `privacy.html` ให้ตรงความจริง 100%

---

### [SEC-10] Multimodal & Non-Aborted Timeout Retry Amplification (2×–3× Gemini Calls ต่อ 1 Request)
- **Severity:** **High** | **Classification:** Confirmed Vulnerability | **CVSS 4.0:** `CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:N/VC:N/VI:N/VA:M/SC:N/SI:N/SA:H` (**7.1 / High**)
- **Affected Components:** [gemini-api.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/gemini-api.js#L285-L302), [cozy-desk.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/cozy-desk.js#L50-L57), [cozy-desk.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/cozy-desk.js#L343-L472), [cozy-desk.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/cozy-desk.js#L628-L657), [cozy-desk.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/cozy-desk.js#L1231-L1274)
- **Evidence:**
  - `gemini-api.js:287-300` ใช้ `Promise.race` คู่กับ `setTimeout(50_000)` โดย **ไม่ส่ง `AbortSignal`** เข้า `@google/genai` SDK — เมื่อคำขอช้าเกิน 50 วินาที คำขอแรกยังคงประมวลผลและถูกคิดเงินฝั่ง Google ต่อไป ขณะที่ Cozy Desk จับ error แล้วสั่ง fallback retry ไปอีกโมเดลทันที (`shouldSkipFallbackRetry` ไม่ข้าม `TIMEOUT`)
  - `/sleep/extract` ยิงภาพขนาด 4 MB ซ้ำได้ถึง **3 ครั้งต่อ 1 HTTP request** (date pre-scan + primary + fallback) และหาก primary ล้มเหลว/parse JSON ไม่ผ่าน token ที่ใช้ไปในรอบแรกจะ **ไม่ถูกบันทึก** ลง `recordTokenUsage`
- **Recommended Mitigation:** ส่ง `AbortController.signal` เข้า SDK timeout (หรือยกเลิก fallback retry เมื่อเกิด `TIMEOUT`), บันทึก token usage ก่อนการ parse JSON เสมอ, และลดจำนวน multimodal pass ใน `/sleep/extract`

---

### [SEC-11] ช่องโหว่กระบวนการเชื่อม Telegram: ไม่บังคับ Private Chat, ไม่ Consume Token แบบ Atomic และทิ้งสิทธิ์ค้างข้ามบัญชี
- **Severity:** **High** (Medium–High) | **Classification:** Confirmed Vulnerability | **CVSS 4.0:** `CVSS:4.0/AV:N/AC:L/AT:P/PR:L/UI:R/VC:H/VI:H/VA:N/SC:N/SI:N/SA:N` (**7.0 / High**)
- **Affected Components:** [telegram-webhook.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/telegram-webhook.js#L608-L623)
- **Evidence:**
  - ไม่มีเงื่อนไข `message.chat.type === "private"` → หากกด `/start <token>` ในกลุ่ม Telegram การแจ้งเตือนส่วนตัวจะถูกส่งเข้ากลุ่มสาธารณะ
  - เมื่อเชื่อม `chatId` ใหม่หรือย้ายบัญชี ไม่ล้าง `telegramAuthDoc(oldUserId).chatId`, ไม่ลบ `telegramChatOwnerDoc(oldChatId)`, และไม่อัปเดต `telegram-priority-news/{userId}` ทำให้เกิด dual-ownership ข้ามบัญชี
  - การอ่านและลบ `telegramLinkDoc` อยู่นอก `db.runTransaction`
- **Recommended Mitigation:** บังคับ `message.chat.type === "private"`, ทำ account linking ทั้งหมดใน `db.runTransaction` เพื่อ consume link token ครั้งเดียว, และทำความสะอาด old `chatId` / old `userId` / priority-news mapping ให้ครบ

---

## D. API Financial Abuse Assessment (การประเมินความเสี่ยงค่าใช้จ่าย API และ Cloud)

### ตารางสรุปพื้นผิวที่ก่อค่าใช้จ่ายได้ (Billable Surfaces Matrix)

| Endpoint / Background Job | บริการที่ถูกเรียกเก็บเงิน | สิทธิ์ผู้เรียก | Rate Limit | Quota ถาวร / Global Cap | Kill Switch | ความเสี่ยงค่าใช้จ่าย |
|---|---|---|---|---|---|---|
| `POST /api/cozy-desk/sleep/extract` | Gemini Multimodal (สูงสุด 3 calls/req, ภาพ 4 MB) | **ผู้ใช้ Firebase ทุกคน** | 25/15m/user (in-mem) | In-mem (**รีเซ็ตเองได้**); ไม่มี global cap | **ไม่มี** | **CRITICAL** |
| `POST /api/cozy-desk/assistant/chat` & `/execute-task` (`mina`) | Gemini (`gemini-4-hydrogen`, prompt สูงสุด ~14 MB, no `maxOutputTokens`) | **ผู้ใช้ Firebase ทุกคน** | 25/15m/user (in-mem) | In-mem (**รีเซ็ตเองได้**); ไม่มี global cap | **ไม่มี** | **CRITICAL** |
| `POST /api/cozy-desk/sleep/analyze` | Gemini (สูงสุด 2 calls/req, no `maxOutputTokens`) | **ผู้ใช้ Firebase ทุกคน** | 25/15m/user (in-mem) | In-mem (**รีเซ็ตเองได้**); ไม่มี global cap | **ไม่มี** | **CRITICAL** |
| `POST /api/ai/weather-plan` | Google Geocoding v4 (1×) + Weather API (4×) = **5 GCP calls**; Gemini (dev) | **ผู้ใช้ Firebase ทุกคน** (Weather) | 10/15m/user effective (in-mem, ซ้ำ 2 รอบ) | **ไม่มี quota สำหรับ Weather** | **ไม่มี** (Weather) | **CRITICAL** |
| Telegram `/weather`, `weather:*`, `/weather_ask` | **5 GCP calls ต่อทุกคำสั่งและทุกครั้งที่กดปุ่ม UI** | **ผู้ใช้ Telegram ที่เชื่อมแล้วทุกคน** | 24/min/chatId (in-mem) | **ไม่มี quota, ไม่มี cache** | **ไม่มี** | **CRITICAL** |
| `POST /api/cozy-desk/aistudio/chat` & `/antigravity/*` | Gemini (เลือกโมเดล + `thinkingLevel: HIGH`) | Localhost dev only (`requireLocalDevOnly`) | ข้ามบน localhost | In-mem | **ไม่มี** | **LOW** (ล็อก localhost แล้ว) |
| `POST /api/ai/free-conversation`, `/activity-conversation`, `/activity-template-draft` | Gemini (1×/req); Deterministic Calendar (สูงสุด 21 calls) | **Developer-only** (Gemini); ทุกคน (Calendar) | 20/15m/user (in-mem) | Firestore txn: 1,000 chat/day + 300 draft/day global | `GEMINI_CHAT_ENABLED=false` | **LOW** (AI) / **MEDIUM** (Calendar/NaN bug) |
| `GET /api/cozy-desk/sleep/logs` | Firestore (สูงสุด 180 reads/req) | **ผู้ใช้ Firebase ทุกคน** | 600/15m/IP เท่านั้น | ไม่มี (108k reads/15m/IP) | Circuit 5m (ไม่ผ่าน `next()`) | **HIGH** |
| `functions/index.js` `checkDueReminders` | Firestore `collectionGroup` (ทุก 1 นาที = 43,200 รอบ/เดือน) + FCM | ถูกกระตุ้นจากเอกสารของ **ผู้ใช้ทุกคน** | 1 รอบ/นาที | ไม่มี cap จำนวน reminder / FCM token ต่อผู้ใช้ | **ไม่มี** | **HIGH** (โดยเฉพาะเมื่อรวม `SEC-01`) |
| `startPriorityNewsWatcher` + Telegram `/news*` | Firestore + Google News RSS (สูงสุด 20 fetches/tap) + Telegram + Gemini (dev) | ทุกคน (RSS/Priority); unlinked (`/news_now`) | 5m global lease / 24/min/chat | 720 notif/day/user; ไม่มี global subscriber cap | **ไม่มี** | **MEDIUM** |
| `GET/POST/PATCH/DELETE /api/calendar/*` | Firestore + Google OAuth token refresh (ทุก req ไม่มี cache) + Calendar API | ผู้ใช้ที่เชื่อม Calendar | 600/15m IP (GET) / 120/15m user | ไม่มี access token cache | **ไม่มี** | **LOW–MEDIUM** |

### สถานการณ์โจมตีเชิงแนวคิด (Non-Destructive Attack Scenarios)

1. **Scenario 1 — เผางบ Gemini API ด้วยบัญชีฟรี 1 บัญชี (Cozy Desk Quota Reset + Prompt Stuffing):**
   - *เงื่อนไข:* ผู้โจมตีสมัครบัญชี Google ฟรี 1 บัญชี ล็อกอินเข้า T.i.M.E.S เพื่อรับ Firebase ID Token ที่ถูกต้อง
   - *กลไก:* ส่ง `POST /api/cozy-desk/assistant/chat` โดยแนบ `sleepLogsContext` หรือ `tasksContext.errorDetail` ขนาดหลาย MB เพื่อปั่น input token สูงสุด พร้อมสั่งให้ตอบยาวที่สุด (ไม่มี `maxOutputTokens`) เมื่อครบ 250k token เรียก `POST /api/cozy-desk/characters/quota-config` (`{"dailyLimit": 1000000, "resetUsage": true}`) เพื่อรีเซ็ตเป็น 0 แล้ววนซ้ำ หรือใช้หลายบัญชี Google ฟรีเพื่อข้าม `cozyAiLimiter` (25/15m ต่อ user)
   - *ผลกระทบ:* เจ้าของระบบไม่สามารถหยุดได้แม้ตั้ง `GEMINI_CHAT_ENABLED=false` และไม่มีการแจ้งเตือนจนกว่า GCP/AI Studio Billing จะเรียกเก็บเงิน
2. **Scenario 2 — เผางบ Google Maps/Weather API ผ่านปุ่ม Telegram หรือ `/api/ai/weather-plan`:**
   - *เงื่อนไข:* บัญชีผู้ใช้ทั่วไป 1–5 บัญชีเชื่อม Telegram หรือเรียก `POST /api/ai/weather-plan`
   - *กลไก:* กดปุ่ม inline บนแผง `/weather` 24 ครั้ง/นาที (หรือยิง `/api/ai/weather-plan` จากหลายบัญชี) แต่ละครั้งสร้าง 5 billable GCP API calls (Geocoding v4 + 4 Weather endpoints) โดยไม่มี cache และไม่มี daily/global cap
   - *ผลกระทบ:* 1 บัญชีบน Telegram สร้างได้สูงสุด ~7,200 GCP API calls/ชั่วโมง (~172,800 calls/วัน)
3. **Scenario 3 — ยึดแชท Telegram และสแปมข้ามผู้ใช้ผ่าน `firestore.rules`:**
   - *เงื่อนไข:* ผู้โจมตีล็อกอิน Firebase ด้วยบัญชีตัวเอง และทราบ `chatId` ของเหยื่อ/แอดมิน (Telegram user ID เป็นตัวเลข)
   - *กลไก:* ใช้ Firebase Client SDK เขียน `{ chatId: "<victimChatId>" }` ลง `users/{attackerUid}/private/telegramAuth` (อนุญาตโดย `firestore.rules:51-55`) แล้วเรียก `GET /api/telegram/status` เพื่อยึด `telegram-chat-owners/{victimChatId}` จากนั้นอ่านข้อความเหยื่อและส่งสแปมผ่าน `/api/telegram/notify` โดยลบ `notification-limits/*` ใน Firestore เพื่อข้ามเพดาน 720/วัน
4. **Scenario 4 — ล่มทั้งระบบ 5 นาที (Global DoS) หรือแช่แข็ง Event Loop:**
   - *เงื่อนไข:* บัญชีผู้ใช้ทั่วไป 1 บัญชี
   - *กลไก A (CPU Freeze):* ส่ง `POST /api/calendar/events` ที่มี `RRULE:FREQ=WEEKLY;INTERVAL=999999;UNTIL=99991231;BYDAY=XX` เพื่อแช่แข็ง Node.js event loop (`calendar.js:91-96`)
   - *กลไก B (Circuit Breaker DoS):* ส่ง request ที่ทำให้ upstream ตอบข้อความที่มีคำว่า `"Quota exceeded"` ผ่านเข้า error handler กลาง (`backend/index.js:330`) เพื่อเปิด `firestoreQuotaCircuit` ปิด API ของ **ผู้ใช้ทุกคนทั้งระบบ** เป็นเวลา 5 นาที
5. **Scenario 5 — ขยายค่าใช้จ่าย Firestore & Cloud Functions ผ่าน Direct Client SDK:**
   - *เงื่อนไข:* บัญชีผู้ใช้ทั่วไป 1 บัญชี
   - *กลไก:* เขียนเอกสาร `reminders` ที่ `enabled: true, nextDueAt: 1` จำนวนหลายพันรายการและ `fcmTokens` จำนวนมากเข้า `users/{uid}/modes/reminder-mode/...` โดยตรงผ่าน Firestore Client SDK (ข้าม Express rate limiter) ทำให้ Cloud Function `checkDueReminders` อ่าน/เขียนเอกสารและส่ง FCM จำนวนมหาศาลทุก 1 นาที

### จุดอ่อนเพิ่มเติมในระบบควบคุมโควต้า
- **`NaN` Fail-Open ใน [gemini-chat.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/gemini-chat.js#L4-L11):** หาก env var อย่าง `GEMINI_CHAT_GLOBAL_DAILY_LIMIT` ถูกตั้งค่าผิดรูปเป็น string ที่ไม่ใช่ตัวเลข `Number(...)` จะได้ `NaN` ทำให้ `globalCount >= NaN` เป็น `false` และ **ปิดเพดานโควต้าไปเงียบ ๆ**
- **TOCTOU & Unbilled Errors ใน [cozy-desk-state.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/cozy-desk-state.js#L151-L208):** นับ token หลังตอบเสร็จ ทำให้ 2 concurrent requests ผ่านได้แม้เหลือ 1 token และไม่นับ token ของคำขอที่ parse JSON พลาดหรือ retry
- **ไม่มี Spending Alerts / Anomaly Detection:** ไม่มี webhook หรือการแจ้งเตือน Telegram แอดมินเมื่อยอดใช้ global daily quota แตะ 50% / 80% / 100% หรือเมื่อมีอัตรา 429/503 พุ่งสูงผิดปกติ

---

## E. Authentication & Authorization Assessment (การประเมินตาม OWASP Top 10 & API Top 10)

| OWASP Category | สถานะ | ข้อค้นพบที่ยืนยันจากโค้ด |
|---|---|---|
| **API1: Broken Object Level AuthZ (BOLA/IDOR)** | **ล้มเหลว (Critical)** | Express routes แยก scope ด้วย `users/{req.userId}` ถูกต้อง **แต่** `SEC-01` (`firestore.rules` + `GET /api/telegram/status`) และ `SEC-11` (Telegram relink ค้างสิทธิ์) ทำให้เกิด cross-user Telegram takeover |
| **API2: Broken Authentication** | **ล้มเหลว (Critical)** | `SEC-05` (Fail-open `createInMemoryAuthStub` รับ unsigned JWT), `SEC-06` (Telegram webhook bypass เมื่อ secret ว่าง), `SEC-14` (OAuth `state` nonce replay + UTF-8 `timingSafeEqual` bug + ไม่มี PKCE), `requireAuth` ไม่ตรวจ `checkRevoked: true` ([require-auth.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/middleware/require-auth.js#L33)) |
| **API3: Broken Object Property Level AuthZ** | **มีจุดอ่อน (Medium)** | `SEC-12` (Prototype-key allowlist bypass ใน `assistant-preferences.js`, `ai-weather-plan.js`, `telegram-webhook.js`), `SEC-19` (8 fields ใน `reminders.js` และ fields ใน `activity-archive.js` ไม่ตรวจ type/size) |
| **API4: Unrestricted Resource Consumption** | **ล้มเหลว (Critical)** | `SEC-02`, `SEC-03`, `SEC-04`, `SEC-08`, `SEC-10`, Global `15mb` JSON limit, `sleep/logs` 180 reads/req ไม่มี route limiter, `fcm-tokens` ไม่จำกัดจำนวนต่อผู้ใช้, `isLocalhostRequest` ใน `backend/index.js:149-160` ไม่ตรวจ `X-Forwarded-For`/cloud env |
| **API5: Broken Function Level AuthZ** | **ล้มเหลว (Critical)** | `SEC-02` (`POST /api/cozy-desk/characters/quota-config` และ Cozy Desk Gemini routes ไม่มี developer/admin gate), `SEC-15` (Activity lock บังคับเฉพาะ Frontend ไม่ตรวจใน Backend routes) |
| **API7: SSRF** | **ต่ำ (Low–Medium)** | YouTube oEmbed และ Google News RSS ปลอดภัย (hardcoded host + strict regex); แต่พบ **Relative Path Traversal (`..`)** ใน [calendar.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/calendar.js#L193-L216) และ [google-weather.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/google-weather.js#L48) (`encodeURIComponent("..") === ".."`) และ `calendar.js` ส่งผ่าน `req.query`/`req.body` โดยไม่ allowlist |
| **API8: Security Misconfiguration** | **มีจุดอ่อน (Medium–High)** | `SEC-07`, `SEC-17` (CORS regex กว้าง `*.run.app`, `*.webcontainer.io`, `*.googleusercontent.com`, `/aistudio\.google\.com$/i` ไม่มี anchor; ไม่มี CSP/Helmet/HSTS/X-Frame-Options), `SEC-18` (local dev เขียนทับ production Telegram webhook) |
| **A03: Injection / XSS** | **ดีมากฝั่ง XSS / มีจุดอ่อนฝั่ง Path & CSV** | **ไม่พบ XSS** (`0` `dangerouslySetInnerHTML`/`eval`/`new Function`/`srcDoc`; Gmail & Markdown เป็น React text-safe; YouTube iframe validate 11-char ID); แต่พบ **Firestore `.doc()` path injection** (`SEC-13`) และ **CSV Formula Injection** ใน [driveExport.ts](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/src/features/cozy-desk/lib/driveExport.ts#L314-L320) |
| **A01/A09: Privacy & Logging** | **มีจุดอ่อน (Medium)** | `SEC-16` (FCM push token ไม่แยกตาม UID และไม่ลบตอน logout → notification รั่วข้ามผู้ใช้บนเครื่องใช้ร่วม), `functions/index.js:128` log ชื่อ reminder ส่วนตัวลง Cloud Logging, `backend/index.js:344` และ `calendar.js:176` สะท้อน `err.message`/upstream error กลับให้ client |

### รายละเอียดเพิ่มเติมของข้อค้นพบระดับ Medium ที่ยืนยันแล้ว
- **[SEC-12] Prototype-Key Allowlist Bypass:** [assistant-preferences.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/assistant-preferences.js#L28) (`!PREFERENCE_DEFINITIONS[key]`), [ai-weather-plan.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/ai-weather-plan.js#L40) (`!ACTIVITIES[activity]`), และ [telegram-webhook.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/telegram-webhook.js#L143) (`!PRODUCT_QUESTION_NODES[nodeId]`) ใช้ property lookup ตรงแทน `Object.hasOwn()` ทำให้ค่าเช่น `toString`, `constructor`, `__proto__` ผ่าน validation ได้ (ใน `assistant-preferences.js:55` มีการเขียน `next["__proto__"]` และ `L67, L76` ใช้ dotted key ใน `.set(..., { merge: true })` ซึ่งไม่ลบ nested field จริง)
- **[SEC-13] Unvalidated Firestore Document IDs:** [activity-categories.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/activity-categories.js#L42-L74), [reminders.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/reminders.js#L280-L302), [categories.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/categories.js#L66-L100), [reminder-groups.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/reminder-groups.js#L57-L96), [summary.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/summary.js#L82-L85), และ [cozy-desk.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/cozy-desk.js#L225-L228) ส่ง ID ที่รับจากผู้ใช้เข้า `.doc(id)` โดยไม่ตรวจ `/`, `.`, `..` (ต่างจาก `activity-notifications.js:8-14` ที่ตรวจถูกต้อง) ทำให้เขียน subcollection ซ้อนที่ซ่อนจากการ list หรือทำให้เกิด unhandled 500 ได้
- **[SEC-14] OAuth `state` Nonce Replay & UTF-8 `timingSafeEqual` Bug:** [calendar-oauth.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/calendar-oauth.js#L49-L59) สร้าง `nonce` แต่ไม่เคยบันทึก/ตัดสิทธิ์ใช้ครั้งเดียว (replay ได้ 10 นาที), ไม่มี browser cookie binding / PKCE, เทียบ `signature.length !== expected.length` (UTF-16 length) ก่อน `Buffer.from(...)` ซึ่งอาจ throw `RangeError` เมื่อเจอ multi-byte UTF-8, และ `/oauth/google/calendar/callback` ([backend/index.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/index.js#L282)) อยู่นอก `/api` จึงไม่มี rate limiter
- **[SEC-15] Client-Only Activity Lock Enforcement:** [activity-categories.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/activity-categories.js#L52-L80), [categories.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/categories.js#L97-L118), และ [calendar.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/calendar.js#L206-L217) ไม่ตรวจสอบ `lockedActivitiesCol(req.userId)` ฝั่งเซิร์ฟเวอร์ (Admin SDK ข้าม `firestore.rules`) ทำให้ client ที่เรียก API ตรงสามารถแก้ไข/ลบกิจกรรมที่ล็อกไว้ได้
- **[SEC-16] Cross-User FCM Push Notification Leakage:** [use-push-notifications.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/src/features/notifications/hooks/use-push-notifications.js#L21-L22) เก็บ `PUSH_TOKEN_KEY` โดยไม่ผูก UID และ [account-app.jsx](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/src/app/account-app.jsx#L258-L269) ไม่เรียก `unregisterFcmToken()` ตอน logout ทำให้บนเครื่องใช้ร่วม ผู้ใช้ B ยังคงได้รับ push notification พร้อมชื่อ reminder ส่วนตัวของผู้ใช้ A นอกจากนี้ [firebase-messaging-sw.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/public/firebase-messaging-sw.js#L23-L24) โหลด Firebase SDK `10.14.1` ห่างจาก app (`^12.17.0`) 2 major versions

---

## F. Data Security & Secret / Credential Audit

### ตารางตรวจสอบ Secret & Credential (Redacted 100%)

| แหล่งที่ตรวจ | ตำแหน่ง / ประเภท | สถานะ | จำแนกประเภท | การดำเนินการที่แนะนำ |
|---|---|---|---|---|
| **Tracked Git HEAD** | ทุกไฟล์ที่ track ใน repo ปัจจุบัน | **ไม่พบ Backend Secret** | Clean | คงมาตรฐานและเพิ่ม Secret Scanning ใน CI |
| **`frontend/dist/`** | ไฟล์ build production | **ไม่พบ Backend Secret** (พบเฉพาะ public Firebase web config + projectId) | Public Client Config | คง allowlist 7 คีย์ใน `vite.config.js` |
| **Untracked `backend/.env` & `frontend/.env`** | `GOOGLE_OAUTH_STATE_SECRET` (`backend/.env:45`, `frontend/.env:41`) | **พบเป็นคำสั่ง shell ตัวอย่าง** (`node -e "..."`) | **Genuine Secret (Weak/Predictable)** | **ตรวจ Render ทันที** และ generate ค่าสุ่ม 32-byte `base64url` ใหม่ |
| **Untracked `frontend/.env`** | `GOOGLE_APPLICATION_CREDENTIALS_JSON` (`L9-21`, `[REDACTED:PEM]`), `GOOGLE_OAUTH_CLIENT_SECRET` (`L38`), `CALENDAR_TOKEN_ENCRYPTION_KEY` (`L40`), `TELEGRAM_BOT_TOKEN` (`L43`), `GOOGLE_WEATHER_API_KEY` (`L48`) | **Duplicate Backend Secrets** (gitignored) | **Genuine Backend Secrets** | ลบ backend secrets ทั้งหมดออกจาก `frontend/.env` ทันที |
| **Untracked `backend/.env`** | `GEMINI_API_KEY` (`L8`), `GOOGLE_APPLICATION_CREDENTIALS_JSON` (`L13-25`, multi-line broken), `GOOGLE_OAUTH_CLIENT_SECRET` (`L42`), `CALENDAR_TOKEN_ENCRYPTION_KEY` (`L44`), `TELEGRAM_BOT_TOKEN` (`L47`), `TELEGRAM_WEBHOOK_SECRET` (`L48`), `GOOGLE_WEATHER_API_KEY` (`L52`) | อยู่ในไฟล์ local (gitignored) | **Genuine Backend Secrets** | ลบ block JSON หลายบรรทัดที่พังออก ใช้ไฟล์หรือ single-line base64 เฉพาะจุดเดียว |
| **Untracked `backend/secrets/`** | Service Account JSONs **2 ไฟล์** (`*-a09c63eb74ce.json`, `*-fbsvc-8809f1f5c9.json`) + `client_secret_*.json` | อยู่ในดิสก์ local (gitignored) | **Genuine Private Keys / OAuth Secret** | Revoke & ลบคีย์ Service Account ตัวที่ไม่ได้ใช้งานบน GCP IAM |
| **Git History** | Commit `30936f9` → ลบใน `f69b0e1` (`firebase-config.js`) | เคยมี Firebase Web `apiKey` (`AIza...[REDACTED]`) | **Public Web Identifier** (ไม่ใช่ backend secret) | ยืนยัน HTTP Referrer & API Restriction บน GCP Console |
| **Git History** | Commits `c7cc11f`, `3703dc9`, `d456489` → ลบใน `5ab2d5c` | เคย commit ไฟล์ personal activity export JSON (~630 บรรทัด) | **Personal Data (PII/Schedule)** | หาก repo เป็น public ควรพิจารณา rewrite history (`git filter-repo`) เพื่อลบข้อมูลส่วนตัวออกจากประวัติ |

### ประเด็น Data Protection & Logging
- **การเก็บข้อมูลในเครื่อง (Client Storage):** `localStorage` เก็บประวัติแชท AI, reminder, archive และ sleep logs (แยก UID ดีแล้ว แต่ไม่ถูกล้างตอน logout → บนเครื่องสาธารณะเปิด DevTools อ่านได้); `sessionStorage` เก็บ Cozy Desk Google OAuth token ที่มีสิทธิ์กว้าง
- **Logging PII & Error Leakage:**
  - [functions/index.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/functions/index.js#L128) บันทึก `reminder.title` แบบ plaintext ลง Cloud Logging ทุกครั้งที่ส่ง push
  - [backend/index.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/index.js#L342-L344), [calendar.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/calendar.js#L176), และ [cozy-desk.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/cozy-desk.js#L560-L564) log raw error object และส่ง `err.message` / upstream Google error body กลับไปยัง client
  - [telegram-webhook.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/telegram-webhook.js#L415) คำสั่ง `/myid` ตอบผู้ใช้ Telegram ทุกคนด้วยชื่อ env var ภายใน (`TELEGRAM_ANNOUNCEMENT_ADMIN_CHAT_IDS`) และชื่อโฮสต์ (`Render`)
  - [calendar-auth.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/calendar-auth.js#L34-L40) log `req.query.error` โดยไม่ sanitize newline (CRLF log forging)

---

## G. Infrastructure, CI/CD & Dependency Assessment

### โครงสร้างพื้นฐานและการ Deploy
1. **[SEC-17] CORS กว้างเกินจำเป็นและขาด HTTP Security Headers:**
   - [backend/index.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/index.js#L73-L91) อนุญาตทุกโดเมนใต้ `*.run.app`, `*.webcontainer.io`, `*.googleusercontent.com` และ regex `/aistudio\.google\.com$/i` (ไม่มี anchor หน้า → แมตช์ `https://evil-aistudio.google.com`) แบบ unconditional ใน production
   - ไม่มีการติดตั้ง `helmet`, ไม่ปิด `X-Powered-By: Express`, ไม่มี `CSP`, `HSTS`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` ทั้งฝั่ง Express และ [frontend/index.html](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/index.html#L1-L55) (และ `index.html:49` ยังโหลด script `https://accounts.google.com/gsi/client` ที่ไม่ได้ใช้งานในโค้ด)
2. **[SEC-18] Local Dev Startup เสี่ยงเขียนทับ Production Telegram Webhook:**
   - [backend/index.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/index.js#L355-L358): หาก `TELEGRAM_WEBHOOK_BASE_URL` ว่าง (ซึ่งว่างอยู่ใน `backend/.env` ปัจจุบัน) จะ fallback ไปที่ `"https://times-the-calendar-backend.onrender.com"` — การรัน backend บนเครื่อง dev จะยิง `setWebhook` ไปทับ production webhook ด้วย secret ของเครื่อง dev ทันที!
3. **CI/CD ([deploy-frontend.yml](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/.github/workflows/deploy-frontend.yml#L12-L15) & [backend-ci.yml](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/.github/workflows/backend-ci.yml#L27-L45)):**
   - `deploy-frontend.yml` ให้สิทธิ์ `pages: write` และ `id-token: write` ที่ระดับบนสุด (ครอบคลุม job test/build ทั้งหมด แทนที่จะจำกัดเฉพาะ `deploy`)
   - Action ทั้งหมดอ้างอิงด้วย tag (`@v4`, `@v3`) แทน commit SHA
   - ไม่มีขั้นตอน `npm audit`, secret scanning หรือทดสอบ `functions/` ใน CI; `frontend` lint ตรวจเพียง 3 โฟลเดอร์ย่อย
4. **Firebase & Cloud Run:**
   - [firebase.json](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/firebase.json#L4-L10): `functions.ignore` ไม่ได้ยกเว้น `*.test.cjs`, `.env*`, `secrets/`
   - [cloud-run-reminder-worker/Dockerfile](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/cloud-run-reminder-worker/Dockerfile#L1-L9): แม้โค้ดจะถูกปลดระวางแล้ว แต่ยังใช้ `node:20-slim` (Node 20 EOL เม.ย. 2026), รันเป็น `root`, ไม่มี lockfile และไม่มี `.dockerignore` ควรลบทิ้งเมื่อยืนยันว่าปิดบน GCP แล้ว

### Dependencies ที่ตรวจพบความเสี่ยง (Static Lockfile Audit)
> [!NOTE]
> **ข้อจำกัดการตรวจ:** คำสั่ง `npm audit` ไม่สามารถเชื่อมต่อ `registry.npmjs.org` ได้ในสภาพแวดล้อม sandbox (ถูกบล็อกด้วย HTTP 403 policy) จึงตรวจสอบจาก `package.json` และ `package-lock.json` โดยตรง แนะนำให้รัน `npm audit` ในเครื่องที่ออกอินเทอร์เน็ตหรือใน GitHub Actions

| แพ็กเกจ | ตำแหน่ง | เวอร์ชัน | ประเด็นที่พบ |
|---|---|---|---|
| `vite` / `esbuild` | [frontend/package.json](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/package.json#L31) | `vite@5.4.21` / `esbuild@0.21.5` | `esbuild <= 0.24.2` มี **GHSA-67mh-4wv8-2f99** (dev server cross-origin read) ซ้ำเติมด้วย [vite.config.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/vite.config.js#L95-L97) ที่ตั้ง `host: "0.0.0.0"` และ `allowedHosts: "all"` (ปิดการกัน DNS rebinding ขณะ dev proxy ชี้เข้า Antigravity localhost!) |
| `@grpc/grpc-js` | `frontend/package-lock.json` | `1.9.16` | ต่ำกว่า `1.10.9` (CVE-2024-37168 memory allocation DoS; transitive ของ Firebase SDK) |
| Firebase SW CDN | [firebase-messaging-sw.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/public/firebase-messaging-sw.js#L23-L24) | `10.14.1` vs `^12.17.0` | ห่างจาก SDK หลัก 2 major versions |
| `functions/` runtime | [functions/package.json](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/functions/package.json#L4-L17) | Node `20`, `firebase-admin@12.7.0` | Node 20 EOL (ควรอัปเกรดเป็น Node 22 ให้ตรง CI) และ `firebase-admin` ล้าหลัง backend (`14.2.0`) |
| `google-auth-library` | [backend/package.json](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/package.json#L23) | `^9.15.1` | ไม่มีการ import ใช้งานใน `backend/` ลบออกได้เพื่อลด dependency tree ซ้ำซ้อน |
| `fast-xml-parser` | [google-news.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/google-news.js#L43) | `5.11.2` | เวอร์ชันใหม่แล้ว แต่ควรตั้ง `processEntities: false` และจำกัดขนาด response byte ก่อน `response.text()` |

### ขอบเขตที่ไม่สามารถตรวจสอบได้จาก Repository (Insufficient Evidence / Out-of-Repo)
1. ค่า env จริงบน **Render Dashboard** (`srv-d9qcdbrm8hqs73871mlg`) โดยเฉพาะ `GOOGLE_OAUTH_STATE_SECRET`, `TELEGRAM_WEBHOOK_SECRET`, `GEMINI_CHAT_DEVELOPER_UIDS`, และการเปิด HTTPS/HSTS
2. **Google Cloud & Firebase Console (`times-the-calendar`)**: Billing Budgets & Alerts, API Key restrictions (`VITE_FIREBASE_API_KEY`, `GEMINI_API_KEY`, `GOOGLE_WEATHER_API_KEY`), IAM roles ของ service account ทั้ง 2 ตัว, สถานะ Cloud Run Job เดิม, และกฎ Firestore ที่ deploy อยู่จริงบนเซิร์ฟเวอร์
3. **GitHub Repository Settings**: Branch protection บน `main`, Dependabot/Secret Scanning, และค่า Secrets/Variables จริง
4. ผล `npm audit` แบบ live จาก npm registry

---

## H. Risk Register (ตารางจัดลำดับความเสี่ยงทั้งหมด)

| ID | ข้อค้นพบ | หมวดหมู่ | Classification | Severity | CVSS 4.0 | Priority | ตำแหน่งหลัก |
|---|---|---|---|---|---|---:|---|
| **SEC-01** | `firestore.rules` เปิด `users/{uid}/private/*` → ยึด Telegram ข้ามผู้ใช้, รีเซ็ตโควต้า, สแปม FCM | Access Control / DB | Confirmed Vulnerability | **Critical** | 8.7 | **P0** | [firestore.rules](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/firestore.rules#L51-L55), [telegram.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/telegram.js#L695-L700) |
| **SEC-02** | Cozy Desk AI เปิดให้ทุกคน + รีเซ็ต/ขยายโควต้าเองได้ไม่จำกัด (`/characters/quota-config`) | API Cost Abuse | Confirmed Vulnerability | **Critical** | 8.6 | **P0** | [cozy-desk.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/cozy-desk.js#L698-L721) |
| **SEC-03** | ~14 MB Prompt Stuffing เข้า `systemInstruction` + ไม่มี `maxOutputTokens`/`thinkingLevel` cap | API Cost Abuse | Confirmed Vulnerability | **Critical** | 8.6 | **P0** | [cozy-desk-sleep.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/cozy-desk-sleep.js#L613-L661), [cozy-desk-prompts.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/cozy-desk-prompts.js#L264) |
| **SEC-04** | Google Geocoding v4 + Weather API (5 calls/req) ไม่มี Cache, Quota, Kill Switch | API Cost Abuse | Confirmed Vulnerability | **Critical** | 8.6 | **P0** | [ai-weather-plan.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/ai-weather-plan.js#L46-L47), [telegram-weather.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/telegram-weather.js#L92-L93) |
| **SEC-05** | Fail-Open Sandbox Auth Stub (รับ unsigned JWT / hardcoded token) ใน Production | AuthN Failure | Confirmed Vulnerability | **Critical** | 9.2* | **P0** | [firestore-db.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/firestore-db.js#L248-L309), [firebase-auth.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/src/shared/config/firebase-auth.js#L4-L42) |
| **SEC-06** | Telegram Webhook Secret Bypass เมื่อ unset/empty + non-timing-safe compare | AuthN Failure | Confirmed Vulnerability | **Critical** | 8.2* | **P0** | [telegram-webhook.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/telegram-webhook.js#L322) |
| **SEC-07** | `GOOGLE_OAUTH_STATE_SECRET` เป็นคำสั่ง shell ตัวอย่าง + Backend secrets ใน `frontend/.env` + 2 SA keys | Secrets Mgmt | Confirmed / Potential | **High** | — | **P0** | `backend/.env:45`, `frontend/.env`, `backend/secrets/` |
| **SEC-08** | Algorithmic CPU DoS (Event-Loop Freeze) ใน Calendar `RRULE` Validation | DoS / Availability | Confirmed Vulnerability | **High** | 7.1 | **P1** | [calendar.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/calendar.js#L85-L97) |
| **SEC-09** | Cozy Desk ขอสิทธิ์ `auth/drive` เต็ม + เก็บใน `sessionStorage` + ส่ง Token/Gmail ไม่ใช้ + ขัด `privacy.html` | OAuth / Privacy | Confirmed Vulnerability | **High** | 7.5 | **P1** | [youtubeAuth.ts](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/src/features/cozy-desk/api/youtubeAuth.ts#L280-L303), [useCozyAssistantStreaming.ts](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/src/features/cozy-desk/hooks/useCozyAssistantStreaming.ts#L369-L371) |
| **SEC-10** | Multimodal/Timeout Retry Amplification (2×–3× calls) & ไม่ Abort SDK timeout + `NaN` quota cap | API Cost Abuse | Confirmed Vulnerability | **High** | 7.1 | **P1** | [gemini-api.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/gemini-api.js#L285-L302), [cozy-desk.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/cozy-desk.js#L343-L472) |
| **SEC-11** | Telegram Linking: ไม่มี private-chat check, ไม่ atomic consume, ทิ้งสิทธิ์ข้ามบัญชีตอน relink | Access Control | Confirmed Vulnerability | **High** | 7.0 | **P1** | [telegram-webhook.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/telegram-webhook.js#L608-L623) |
| **SEC-12** | Prototype-Key Allowlist Bypass (`__proto__`/`toString`) & dotted-key delete bug | Input Validation | Confirmed Vulnerability | **Medium** | 5.3 | **P1** | [assistant-preferences.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/assistant-preferences.js#L28-L76), [ai-weather-plan.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/ai-weather-plan.js#L40) |
| **SEC-13** | Unvalidated Firestore `.doc(id)` Path Injection & `summary.js` TypeError 500 | Input Validation | Confirmed Vulnerability | **Medium** | 5.3 | **P2** | [activity-categories.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/activity-categories.js#L42-L74), [reminders.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/reminders.js#L280-L302) |
| **SEC-14** | OAuth `state` Nonce Replay (10m), ไม่มี PKCE/Cookie Binding, UTF-8 `timingSafeEqual` bug, no rate limit | OAuth Security | Confirmed Weakness | **Medium** | 5.4 | **P2** | [calendar-oauth.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/lib/calendar-oauth.js#L49-L59), [backend/index.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/index.js#L282) |
| **SEC-15** | Activity Lock บังคับเฉพาะ Frontend (Backend Admin SDK ไม่ตรวจ `lockedActivitiesCol`) | Trust Boundary | Confirmed Weakness | **Medium** | 5.3 | **P2** | [activity-categories.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/activity-categories.js#L52-L80), [calendar.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/calendar.js#L206-L217) |
| **SEC-16** | Shared-Device FCM Push Leak (ไม่ unregister ตอน logout) & SW SDK 10.14.1 mismatch | Data Privacy | Confirmed Vulnerability | **Medium** | 5.1 | **P2** | [use-push-notifications.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/src/features/notifications/hooks/use-push-notifications.js#L21-L22), [account-app.jsx](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/src/app/account-app.jsx#L258-L269) |
| **SEC-17** | CORS Wildcard กว้าง + Regex Bug, ขาด CSP/Helmet/Headers, Global 5m Circuit Breaker DoS & `isLocalhostRequest` | Misconfiguration | Confirmed Weakness | **Medium** | 5.8 | **P2** | [backend/index.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/index.js#L73-L91), [backend/index.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/index.js#L149-L160), [backend/index.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/index.js#L329-L341) |
| **SEC-18** | Local Dev Startup เขียนทับ Production Telegram Webhook + Logging PII (`reminder.title`) & Error Leakage | Ops / Privacy | Confirmed Weakness | **Medium** | — | **P2** | [backend/index.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/index.js#L342-L358), [functions/index.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/functions/index.js#L128) |
| **SEC-19** | Unvalidated Fields ใน `reminders.js` / `activity-archive.js`, 15 MB global JSON, Unbounded Collections/Maps & Batch >500 | Resource / DoS | Confirmed Weakness | **Low–Med** | 5.3 | **P2** | [reminders.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/reminders.js#L136-L218), [backend/index.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/index.js#L92) |
| **SEC-20** | Outbound `..` Path Traversal บน Google Calendar/Geocoding + CSV Formula Injection + `window.open` opener + Vite Dev DNS Rebinding | AppSec / DevSec | Confirmed Weakness | **Low–Med** | 4.8 | **P3** | [calendar.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/backend/routes/calendar.js#L193-L216), [driveExport.ts](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/src/features/cozy-desk/lib/driveExport.ts#L314-L320), [vite.config.js](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/frontend/vite.config.js#L95-L97) |
| **SEC-21** | CI/CD Top-Level Permissions & Unpinned Actions, Node 20 EOL, Unaudited Lockfiles, Historical Personal Exports in Git | Supply Chain / Infra | Missing Control | **Low–Med** | — | **P3** | [deploy-frontend.yml](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/.github/workflows/deploy-frontend.yml#L12-L15), [functions/package.json](file:///c:/Users/newwi/Desktop/a-times-the-calendar-main/functions/package.json#L4-L17) |

*\*คะแนน CVSS 4.0 ที่มีเครื่องหมาย `*` มี Attack Requirements (`AT:P`) คือเกิดขึ้นเมื่อคอนฟิก Production ผิดพลาดหรือ env var ขาดหาย*

---

## I. Remediation Roadmap (แผนการแก้ไขตามลำดับความสำคัญ)

### P0 — Immediate Action (ทำทันทีภายใน 24–48 ชั่วโมง)
1. **ล็อก `firestore.rules` เป็น Default Deny ทั้งหมด (`SEC-01`):**
   - เปลี่ยนเป็น `match /{document=**} { allow read, write: if false; }` และ deploy (`firebase deploy --only firestore:rules`) ทันที พร้อมป้องกัน `GET /api/telegram/status` ไม่ให้เขียนทับ `telegram-chat-owners/{chatId}` ที่มีเจ้าของเดิมอยู่แล้ว
2. **อุดรูรั่วค่าใช้จ่าย Cozy Desk AI และ Google Weather ทันที (`SEC-02`, `SEC-03`, `SEC-04`):**
   - ล็อก `POST /api/cozy-desk/characters/quota-config` ด้วย `requireLocalDevOnly`
   - นำ Cozy Desk AI endpoints ทั้ง 4 ตัว (`/sleep/extract`, `/sleep/analyze`, `/assistant/chat`, `/assistant/execute-task`) เข้าสู่ `claimGeminiChatUsage` (บังคับ `GEMINI_CHAT_ENABLED`, developer gate หรือ global Firestore quota)
   - ลด `express.json({ limit: "256kb" })` แบบ global (แยก `6mb` เฉพาะ `/sleep/extract`), sanitize & cap `sleepLogsContext` / `tasksContext.errorDetail`, และใส่ `maxOutputTokens` + `thinkingLevel: "LOW"` ให้ครบทุก Gemini call
   - ใส่ `GOOGLE_WEATHER_ENABLED` kill switch, global daily Firestore quota และ in-memory/Firestore cache (15–30 นาที) ก่อนเรียก `findGoogleWeatherLocation` / `lookupGoogleWeather` ในทั้ง `ai-weather-plan.js` และ `telegram-weather.js`
3. **Fail-Closed Auth & Webhook (`SEC-05`, `SEC-06`):**
   - ปิด `createInMemoryAuthStub()` และ `createSandboxFallbackAuth()` ใน production build / hosted runtime โดยบังคับ fail closed
   - แก้ `telegram-webhook.js:322` ให้ปฏิเสธทุกคำขอเมื่อ `TELEGRAM_WEBHOOK_SECRET` ว่าง และใช้ `crypto.timingSafeEqual`
4. **ตรวจและหมุนเวียน Secret + ตั้ง GCP Billing Alerts (`SEC-07`):**
   - ตรวจ `GOOGLE_OAUTH_STATE_SECRET` บน Render ทันที (หากเป็นคำสั่ง shell ให้เปลี่ยนเป็นค่าสุ่ม 32-byte ใหม่)
   - ลบ backend secrets ทั้งหมดออกจาก `frontend/.env` และ revoke service account key ส่วนเกินบน GCP
   - ตั้ง **GCP Billing Budget Alerts** (50%, 80%, 100%) และจำกัด API Quota Cap รายวันบน Google Cloud Console สำหรับ Gemini API, Geocoding API และ Weather API

### P1 — High Priority (ภายใน 1 สัปดาห์)
1. **ปิด Calendar `RRULE` CPU DoS (`SEC-08`):** ตรวจสอบ `BYDAY`, จำกัด `INTERVAL` และช่วงวันที่สูงสุด พร้อม hard iteration cap ใน `calendar.js`
2. **ปรับสถาปัตยกรรม Cozy Desk OAuth & Privacy Alignment (`SEC-09`):** ลบ header `X-Google-Access-Token` และ `gmailContext` ที่ไม่ใช้, ลด scope `auth/drive` เป็น `drive.file`, revoke & ล้าง token ใน memory ตอน logout หลัก, และอัปเดต `privacy.html` ให้ตรงความจริง
3. **แก้ Retry/Timeout Amplification และ `NaN` Quota Cap (`SEC-10`):** ส่ง `AbortSignal` เข้า Gemini SDK timeout, บันทึก token usage ก่อน parse JSON, และตรวจ `Number.isFinite` บนตัวแปร limit ทั้งหมดใน `gemini-chat.js`
4. **อุดช่องโหว่ Telegram Linking และ Prototype-Key Bypass (`SEC-11`, `SEC-12`):** บังคับ `chat.type === "private"`, consume link token ใน transaction พร้อมล้างสิทธิ์บัญชีเก่า, และเปลี่ยน lookup table ทั้งหมดเป็น `Object.hasOwn(...)`

### P2 — Medium Priority (ภายใน 2–4 สัปดาห์)
1. **Validation & Trust Boundary Hardening (`SEC-13`, `SEC-15`, `SEC-19`):** ใช้ตัวตรวจ Firestore doc ID กลางกับทุก route, ตรวจ `lockedActivitiesCol` ฝั่ง Backend, ตรวจ type/size ทุกฟิลด์ใน `reminders.js` / `activity-archive.js`, จำกัดจำนวน FCM token/reminder ต่อผู้ใช้ และแบ่ง chunk batch ที่ 450 ใน `categories.js` / `reminder-groups.js`
2. **OAuth Hardening (`SEC-14`):** เก็บ/consume `state.nonce` แบบ single-use, เทียบ `Buffer.length`, เพิ่ม rate limiter ให้ `/oauth/google/calendar/callback` และ cache Google Calendar access token ตาม `expires_in` เพื่อลด OAuth refresh call ซ้ำ
3. **Shared-Device Push Privacy & SW Upgrade (`SEC-16`):** Unregister FCM token และล้างค่า UID-scoped ใน `handleLogout` พร้อมอัปเกรด `firebase-messaging-sw.js` เป็น SDK เวอร์ชันเดียวกับแอป
4. **CORS, Security Headers, Logging & Ops Safety (`SEC-17`, `SEC-18`):** ติดตั้ง `helmet`, เพิ่ม CSP, จำกัด CORS production เฉพาะโดเมนจริง, แยก error 5xx แบบ generic ไม่ส่ง `err.message` ดิบกลับ client, ลบ `reminder.title` ออกจาก Cloud Logging, และไม่เรียก `setWebhook` จาก local dev หากไม่ตั้ง `TELEGRAM_WEBHOOK_BASE_URL` ชัดเจน; จำกัด `firestoreQuotaExceeded` เฉพาะ error จาก Firestore และแก้ duplicate `aiLimiter` ใน `backend/index.js:274-275`

### P3 — Long-Term Improvements (1–2 เดือน)
1. **Supply Chain & CI/CD (`SEC-20`, `SEC-21`):** Scope `permissions` ใน `deploy-frontend.yml` เฉพาะ job `deploy`, pin GitHub Actions ด้วย commit SHA, เพิ่ม `npm audit` + secret scanning + `functions` tests ใน CI, อัปเกรด `vite` (แก้ `esbuild` GHSA) และ `functions/` เป็น Node 22, ป้องกัน CSV formula injection (`=`, `+`, `-`, `@`), และลบ `cloud-run-reminder-worker/` ที่ปลดระวางแล้ว
2. **Observability & Automated Kill Switch:** เพิ่ม Structured Audit Logging (เฉพาะ event สำคัญ เช่น OAuth connect/disconnect, Telegram link, quota exhaustion), ส่งแจ้งเตือนเข้า Telegram แอดมินอัตโนมัติเมื่อ global quota แตะ 80%, และย้าย Express rate limiter ไปใช้ shared store (เช่น Redis/Upstash) หากขยาย Render เป็นหลาย instance

---

## J. Verification Checklist (เกณฑ์ทดสอบเพื่อยืนยันการแก้ไข)

- [ ] **Firestore Lockdown (`SEC-01`):** รัน Firestore Emulator test ยืนยันว่า authenticated client ถูกปฏิเสธ `PERMISSION_DENIED` เมื่อพยายามอ่าน/เขียน `users/{uid}/private/telegramAuth`, `calendarAuth`, `gemini-usage-days/*`, และ `reminders/*`
- [ ] **Telegram Cross-User Safety (`SEC-01`, `SEC-11`):** ยืนยันว่า `GET /api/telegram/status` ไม่เขียนทับ `telegram-chat-owners/{chatId}` ของผู้ใช้อื่น และการ link `/start <token>` จาก group chat ถูกปฏิเสธ + ล้าง `chatId` เดิมของบัญชีเก่าออกครบ
- [ ] **Cozy Desk Financial Gate (`SEC-02`, `SEC-03`):**
  - เรียก `POST /api/cozy-desk/characters/quota-config` ด้วย public host ต้องได้ `403`
  - ตั้ง `GEMINI_CHAT_ENABLED=false` แล้วเรียก `/sleep/extract`, `/sleep/analyze`, `/assistant/chat`, `/assistant/execute-task` ต้องถูกบล็อกทั้งหมด
  - ส่ง `sleepLogsContext` หรือ `tasksContext.errorDetail` เกิน 256 KB ต้องได้ `413`/`400`
  - Unit test ยืนยันทุก Gemini call กำหนด `maxOutputTokens`
- [ ] **Weather Quota & Cache (`SEC-04`):** กดสลับปุ่มบน Telegram Weather 5 ครั้งติดกันต้องเรียก `lookupGoogleWeather` เพียง 1 ครั้ง และเมื่อเกิน global daily limit ต้องตอบ 429 โดยไม่เรียก Google API
- [ ] **Fail-Closed Auth & Webhook (`SEC-05`, `SEC-06`):**
  - สตาร์ต Backend ด้วย `NODE_ENV=production` โดยไม่มี Firebase creds ต้อง fail-fast ไม่เปิดพอร์ต
  - `grep` ใน `frontend/dist/` ต้องไม่พบ `sandbox-preview-token`
  - `POST /api/telegram/webhook` เมื่อ `TELEGRAM_WEBHOOK_SECRET` ว่างหรือผิดต้องได้ `401`/`503` เสมอ
- [ ] **Secrets Hygiene (`SEC-07`):** ยืนยันบน Render Dashboard ว่า `GOOGLE_OAUTH_STATE_SECRET` เป็นค่าสุ่ม 32-byte จริง (ไม่ใช่คำสั่ง `node -e`), `frontend/.env` ไม่มี backend secret, และคีย์ service account เกินจำเป็นถูก revoke แล้ว
- [ ] **RRULE DoS & Prototype Bypass (`SEC-08`, `SEC-12`):**
  - ส่ง `RRULE:FREQ=WEEKLY;INTERVAL=999999;UNTIL=99991231;BYDAY=XX` ต้องตอบ `400` ภายใน `< 10ms`
  - ส่ง `PUT /api/assistant-preferences/toString`, `POST /api/assistant-preferences/observations` (`__proto__`), `POST /api/ai/weather-plan` (`activity: "toString"`), และ Telegram `product:toString` ต้องตอบ `400` / ถูกปฏิเสธอย่างปลอดภัย
- [ ] **Client Privacy & Headers (`SEC-09`, `SEC-16`, `SEC-17`):**
  - Network tab ของ Cozy Desk chat ต้องไม่ส่ง `X-Google-Access-Token` และ `gmailContext`
  - Logout แล้วต้องเรียก `DELETE /api/fcm-tokens/:token` และล้าง Cozy Desk OAuth token
  - ตรวจ response headers จาก Backend มี `X-Content-Type-Options: nosniff`, `X-Frame-Options`, `Referrer-Policy` และไม่แสดง `X-Powered-By`, และ CORS ปฏิเสธ `https://attacker.run.app` และ `https://evilaistudio.google.com`
- [ ] **Live Dependency Audit (`SEC-21`):** รัน `npm audit` ใน `backend/`, `frontend/`, และ `functions/` บนเครื่องที่ต่ออินเทอร์เน็ตหรือใน GitHub Actions และไม่พบ Critical/High vulnerability ค้างอยู่
