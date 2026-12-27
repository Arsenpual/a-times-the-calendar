# T.i.M.E.S. — โครงสร้างภาพรวมทั้งโปรเจกต์ (Project Structure)

> เอกสารนี้สร้างและซิงก์กับไฟล์จริงบนดิสก์อัตโนมัติด้วยคำสั่ง `npm run docs:tree` (`node scripts/generate-project-tree.mjs`)

---

## 1. แผนภาพสถาปัตยกรรมและทิศทางการพึ่งพา (4-Tier Frontend & Feature-Based Backend)

```mermaid
flowchart LR
  subgraph Client["frontend (React + Vite)"]
    APP["src/app/<br/>(Shell & Mode Composition)"]
    FEAT["src/features/*<br/>(activity, ai, reminder, cozy-desk,<br/>notifications, auth, settings,<br/>announcements, calendar-connection)"]
    DOM["src/domains/*<br/>(ai, reminder-core,<br/>schedule, smart-home)"]
    SHARED["src/shared/*<br/>(api, config, hooks, i18n, lib, styles, ui)"]

    APP --> FEAT --> DOM --> SHARED
  end

  subgraph Server["backend (Express API :4000)"]
    IDX["index.js"]
    BFEAT["features/*<br/>(activity, ai, announcements, calendar,<br/>cozy-desk, push, reminder, telegram)"]
    BSHARED["shared/*<br/>(ai, config, db, http, middleware, security, tts)"]

    IDX --> BFEAT --> BSHARED
  end

  subgraph Cloud["Firebase"]
    FUNC["functions/<br/>(Cloud Functions & domain/)"]
    FS[("Firestore")]
  end

  subgraph Lab["ai (MR. Zettascale Docs & Python Data Lab)"]
    PY["lab/src/mr_zettascale_data/"]
  end

  DOM -->|"#times-domain/*"| FUNC
  SHARED -->|"HTTP /api/*"| IDX
  BSHARED --> FS
  FUNC --> FS
```

---

## 2. กฎสถาปัตยกรรมและมาตรฐานการตั้งชื่อ (Architecture & Naming Rules)

กฎด้านล่างนี้ถูกบังคับใช้อัตโนมัติใน CI ผ่าน `frontend/tests/integration/architecture-boundaries.test.mjs`:

1. **ทิศทาง Dependency 4 ชั้นฝั่ง Frontend (`app` → `features` → `domains` → `shared`):**
   - ห้าม `features/A` import ข้ามไป `features/B` โดยตรง (0 cross-feature imports)
   - โค้ดโดเมนที่ใช้ร่วมกันหลายฟีเจอร์อยู่ใต้ `src/domains/{ai,reminder-core,schedule,smart-home}/`
   - `src/shared/` เก็บเฉพาะ Infrastructure, Firebase config, i18n, UI พื้นฐาน และ pure utilities ที่ไม่ผูกกับโดเมนธุรกิจ
   - `src/dev/mockups/` ถูกแยกออกจาก Production dependency graph และมี Rollup build guard ป้องกันหลุดเข้า bundle
2. **Feature-Based Backend (`backend/index.js` → `backend/features/*` → `backend/shared/*`):**
   - ห้ามเทไฟล์รวมใน `backend/routes/` หรือ `backend/lib/` แบบแบนๆ
   - ห้าม `backend/shared/*` require ย้อนขึ้นไปหา `backend/features/*`
   - ทุกไฟล์ `*.routes.js` ต้องถูก mount หรืออ้างอิงจริง (ป้องกัน Dead Routes)
3. **เพดานขนาดไฟล์ (Universal Line-Count Ceilings) & Zero `no-undef`:**
   - ไฟล์ JS/JSX/TS/TSX ฝั่ง Production ทั้ง `frontend/src/` และ `backend/` ห้ามเกิน **850 บรรทัด** (เฉพาะ `features/cozy-desk/` ล็อกเข้มที่ **≤ 800 บรรทัด**)
   - ไฟล์ CSS ทุกไฟล์ใน `frontend/src/` ห้ามเกิน **1,000 บรรทัด**
   - ตรวจ `no-undef` อัตโนมัติผ่าน `esbuild` + `eslint` กับไฟล์ซอร์สโค้ด Production ทุกไฟล์ใน `frontend/src/`
4. **มาตรฐานชื่อไฟล์และการวาง Test:**
   - เอกสารใน `docs/` ทุกไฟล์และทุกโฟลเดอร์ต้องใช้ `kebab-case` ไม่มีเว้นวรรค
   - ฟีเจอร์ JavaScript ฝั่ง Frontend และ Backend ใช้ `kebab-case` (สำหรับ Backend route ลงท้ายด้วย `.routes.js`) ส่วนฟีเจอร์ TypeScript (`features/cozy-desk/`) ใช้ `PascalCase.tsx` สำหรับ Component และ `camelCase.ts` สำหรับ Hook/Engine
   - Unit tests ของ pure logic วาง co-located ข้างไฟล์จริง (`*.test.mjs` / `*.test.ts`) ส่วน Cross-feature Integration & Browser smoke tests วางใน `frontend/tests/{integration,browser,fixtures}/`

---

## 3. โครงสร้างไฟล์จริงทั้งระบบ (Live Repository Tree)

```text
a-times-the-calendar/
├── .agents/
│   └── skills/
│       └── match-existing-ui-pattern/
│           └── SKILL.md
├── .github/
│   ├── instructions/
│   │   └── mermaid.instructions.md
│   ├── workflows/
│   │   ├── backend-ci.yml
│   │   └── deploy-frontend.yml
│   └── copilot-instructions.md
├── ai/
│   ├── lab/
│   │   ├── data/
│   │   │   ├── priority-confidence.json
│   │   │   ├── sample-activities.json
│   │   │   ├── scheduling-evaluation.json
│   │   │   └── weekly-patterns.json
│   │   ├── reports/
│   │   │   └── .gitkeep
│   │   ├── src/
│   │   │   ├── mr_zettascale_data/
│   │   │   │   ├── __init__.py
│   │   │   │   ├── __main__.py
│   │   │   │   ├── loader.py
│   │   │   │   ├── models.py
│   │   │   │   ├── priority_report.py
│   │   │   │   ├── priority.py
│   │   │   │   ├── quality.py
│   │   │   │   ├── report.py
│   │   │   │   ├── schedule_report.py
│   │   │   │   ├── scheduling.py
│   │   │   │   ├── weekly_report.py
│   │   │   │   └── weekly.py
│   │   │   └── __init__.py
│   │   ├── tests/
│   │   │   ├── test_priority.py
│   │   │   ├── test_quality.py
│   │   │   ├── test_scheduling.py
│   │   │   └── test_weekly.py
│   │   ├── pyproject.toml
│   │   └── README.md
│   ├── CHARACTER.md
│   ├── mermaid-diagram.png
│   ├── mr-zettascale-development-plan-th.md
│   ├── MR-ZETTASCALE-DEVELOPMENT-PLAN.md
│   ├── PHASE-1-STATUS.md
│   └── PYTHON-DATA-LAB-PLAN.md
├── backend/
│   ├── assets/
│   │   ├── fonts/
│   │   │   ├── Sarabun-Bold.ttf
│   │   │   └── Sarabun-Regular.ttf
│   │   └── share-card-template.png
│   ├── features/
│   │   ├── activity/
│   │   │   ├── activity-archive.routes.js
│   │   │   ├── activity-categories.routes.js
│   │   │   ├── activity-notifications.routes.js
│   │   │   ├── activity-shares.routes.js
│   │   │   ├── attachment-links.js
│   │   │   ├── link-vault.routes.js
│   │   │   ├── python-visual-renderer.js
│   │   │   ├── render_daily_overview.py
│   │   │   ├── share-card-renderer.js
│   │   │   └── summary.routes.js
│   │   ├── ai/
│   │   │   ├── ai-assistant.routes.js
│   │   │   ├── ai-prompts.js
│   │   │   ├── ai-tts.routes.js
│   │   │   ├── assistant-identity.js
│   │   │   ├── mina-tool-security.js
│   │   │   ├── mina-tools.js
│   │   │   ├── mina-youtube-music-drive.js
│   │   │   ├── mina-youtube-music-helpers.js
│   │   │   ├── mina-youtube-music-playlists.js
│   │   │   ├── mina-youtube-music-tools.js
│   │   │   ├── times-knowledge.js
│   │   │   └── zettascale-persona.js
│   │   ├── announcements/
│   │   │   ├── announcement-config.js
│   │   │   └── announcement.routes.js
│   │   ├── calendar/
│   │   │   ├── calendar-auth.routes.js
│   │   │   ├── calendar-oauth.js
│   │   │   └── calendar.routes.js
│   │   ├── cozy-desk/
│   │   │   ├── cozy-desk-sleep-summary.js
│   │   │   ├── cozy-desk-sleep.js
│   │   │   ├── cozy-desk-sleep.routes.js
│   │   │   ├── cozy-desk-state.js
│   │   │   ├── cozy-desk.routes.js
│   │   │   └── cozy-google-oauth.js
│   │   ├── push/
│   │   │   └── fcm-tokens.routes.js
│   │   ├── reminder/
│   │   │   ├── categories.routes.js
│   │   │   ├── reminder-groups.routes.js
│   │   │   └── reminders.routes.js
│   │   └── telegram/
│   │       ├── google-news.js
│   │       ├── google-weather.js
│   │       ├── telegram-delivery.routes.js
│   │       ├── telegram-news-controller.js
│   │       ├── telegram-product-questions.js
│   │       ├── telegram-weather.js
│   │       ├── telegram-webhook.js
│   │       ├── telegram.routes.js
│   │       └── weather-planning.js
│   ├── scripts/
│   │   └── firestore-rules.test.js
│   ├── shared/
│   │   ├── ai/
│   │   │   ├── gemini-api.js
│   │   │   └── gemini-chat.js
│   │   ├── config/
│   │   │   ├── load-env.js
│   │   │   └── startup-task.js
│   │   ├── db/
│   │   │   ├── firestore-db.js
│   │   │   ├── firestore-quota.js
│   │   │   └── quota-alerts.js
│   │   ├── http/
│   │   │   └── telegram-fetch.js
│   │   ├── middleware/
│   │   │   └── require-auth.js
│   │   ├── security/
│   │   │   ├── server-security.js
│   │   │   └── validation.js
│   │   └── tts/
│   │       ├── edge-tts.js
│   │       ├── gemini-tts.js
│   │       └── google-cloud-tts.js
│   ├── tests/
│   │   ├── activity-shares.test.js
│   │   ├── activity-sheets.test.js
│   │   ├── cozy-desk.test.js
│   │   ├── firestore-quota.test.js
│   │   ├── firestore-read-budget.test.js
│   │   ├── gemini-api.test.js
│   │   ├── gemini-developer-access.test.js
│   │   ├── gemini-tts.test.js
│   │   ├── link-vault.test.js
│   │   ├── mina-tools.test.js
│   │   ├── phase1-access-lockdown.test.js
│   │   ├── phase2-financial-shield.test.js
│   │   ├── phase3-core-validation.test.js
│   │   ├── phase4-oauth-hardening.test.js
│   │   ├── phase5-infra-hardening.test.js
│   │   ├── phase6-supply-chain-and-alerts.test.js
│   │   ├── startup-task.test.js
│   │   ├── telegram-ai-status-panel.test.js
│   │   ├── telegram-fetch.test.js
│   │   ├── telegram-menu.test.js
│   │   ├── telegram-weather.test.js
│   │   ├── times-knowledge.test.js
│   │   └── zettascale-persona.test.js
│   ├── .env.example
│   ├── index.js
│   └── package.json
├── docs/
│   ├── activity-mode/
│   │   ├── activity-popup.md
│   │   ├── add-activity.md
│   │   ├── day-view.md
│   │   └── timer-and-stopwatch-reminder-card.md
│   ├── cozy-desk/
│   │   ├── cozy-desk-controls.md
│   │   ├── cozy-desk-google-tasks.md
│   │   └── cozy-desk-workspace.md
│   ├── reminder-mode/
│   │   ├── add-reminder.md
│   │   ├── reminder-card.md
│   │   ├── routine-and-one-time.md
│   │   ├── timer-and-stopwatch-reminder-card.md
│   │   └── weekly-and-routine.md
│   ├── cycle-year-specification.md
│   ├── project-structure.md
│   └── times-security-audit-report.md
├── frontend/
│   ├── public/
│   │   ├── cozy-desk/
│   │   │   ├── aistudio/
│   │   │   │   ├── sporthealth-1-20261123-182816_1fde3a7c.jpg
│   │   │   │   └── sporthealth-3-20261123-001010_02a8143c.jpg
│   │   │   └── images/
│   │   │       ├── cozy_window_afternoon_1796104408795.jpg
│   │   │       ├── cozy_window_morning_1796104407482.jpg
│   │   │       ├── cozy_window_night_1796104410255.jpg
│   │   │       ├── pixel_assistant_mina_1795272162729.jpg
│   │   │       ├── pixel_home_title_banner_1795272163110.jpg
│   │   │       └── pixel_player_avatar_1795272163275.jpg
│   │   ├── logo/
│   │   │   ├── times-mono/
│   │   │   │   ├── times-wordmark-dark-text.svg
│   │   │   │   └── times-wordmark-text.svg
│   │   │   ├── times-original/
│   │   │   │   ├── times-wordmark-dark-text.svg
│   │   │   │   ├── times-wordmark-dark.svg
│   │   │   │   ├── times-wordmark-text.svg
│   │   │   │   └── times-wordmark.svg
│   │   │   ├── capsule-favicon.svg
│   │   │   ├── google-calendar.svg
│   │   │   ├── times-icon-180.png
│   │   │   ├── times-icon-32.png
│   │   │   ├── times-icon-512.png
│   │   │   └── times-social.png
│   │   ├── firebase-messaging-sw.js
│   │   ├── googlef113841c92abc28d.html
│   │   ├── login-guide-step1.jpg
│   │   ├── login-guide-step2.jpg
│   │   ├── login-guide-step3.jpg
│   │   ├── mr_zettascale_avatar_profile.png
│   │   ├── privacy.html
│   │   ├── robots.txt
│   │   └── sitemap.xml
│   ├── scripts/
│   │   ├── generate-brand-assets.mjs
│   │   └── run-tests.mjs
│   ├── src/
│   │   ├── app/
│   │   │   ├── components/
│   │   │   │   ├── account-activity-workspace.jsx
│   │   │   │   ├── activity-auth-state.jsx
│   │   │   │   ├── app-header.jsx
│   │   │   │   ├── app-taskbar.jsx
│   │   │   │   ├── firestore-quota-banner.jsx
│   │   │   │   ├── header-right-utilities.jsx
│   │   │   │   └── reminder-unified-header.jsx
│   │   │   ├── hooks/
│   │   │   │   ├── README.md
│   │   │   │   ├── use-app-navigation.js
│   │   │   │   ├── use-app-shell-ui.js
│   │   │   │   └── use-guest-shared-session.js
│   │   │   ├── styles/
│   │   │   │   ├── app-header.css
│   │   │   │   ├── app-shell.css
│   │   │   │   ├── app-taskbar.css
│   │   │   │   └── header-right-utilities.css
│   │   │   ├── account-app.jsx
│   │   │   ├── app.jsx
│   │   │   ├── dev-mockups.production.jsx
│   │   │   └── README.md
│   │   ├── dev/
│   │   │   └── mockups/
│   │   │       ├── activity-mode/
│   │   │       │   ├── activity-mode-activity-popup-mockup.jsx
│   │   │       │   └── activity-mode-add-activity-hybrid-mockup.jsx
│   │   │       ├── login/
│   │   │       │   ├── login-concept-2-cozy-desk-mockup.jsx
│   │   │       │   ├── login-concept-5-bento-mockup.jsx
│   │   │       │   ├── login-concept-bento.css
│   │   │       │   └── login-concept-cozy-window.css
│   │   │       ├── reminder-mode/
│   │   │       │   ├── merged_card_with_hybrid_badge.html
│   │   │       │   ├── reminder_card_live_interactive_pair.html
│   │   │       │   ├── reminder-mode-add-reminder-mockup.jsx
│   │   │       │   ├── reminder-mode-cards-showcase-mockup.jsx
│   │   │       │   ├── reminder-mode-once-routine-hybrid-mockup.jsx
│   │   │       │   ├── reminder-mode-weekly-routine-hybrid-mockup.jsx
│   │   │       │   └── weekly_routine_hybrid_card.html
│   │   │       ├── activity-mode-mockup-preview.jsx
│   │   │       ├── activity-mode-mockup-support.css
│   │   │       ├── cozy-desk-ambient-room.html
│   │   │       ├── cozy-desk-hud-controls-mockup.jsx
│   │   │       ├── cozy-desk-workspace-drawer-mockup.jsx
│   │   │       ├── dev-mockups-entry.jsx
│   │   │       └── README.md
│   │   ├── domains/
│   │   │   ├── ai/
│   │   │   │   ├── activity-room-session.js
│   │   │   │   ├── activity-room-session.test.mjs
│   │   │   │   ├── assistant-identity.js
│   │   │   │   ├── assistant-shortcuts.js
│   │   │   │   ├── assistantPrivateNotesApi.ts
│   │   │   │   ├── cozyApi.ts
│   │   │   │   ├── daily-summary-chat.js
│   │   │   │   ├── mina-screen-context.js
│   │   │   │   ├── mina-voice-tts.js
│   │   │   │   ├── mina-voice-tts.test.mjs
│   │   │   │   ├── minaAvailability.ts
│   │   │   │   ├── minaDailySummary.ts
│   │   │   │   ├── product-knowledge-questions.d.ts
│   │   │   │   ├── product-knowledge-questions.js
│   │   │   │   ├── productKnowledgeApi.ts
│   │   │   │   ├── realTimeClock.ts
│   │   │   │   ├── tasksApi.ts
│   │   │   │   └── types.ts
│   │   │   ├── reminder-core/
│   │   │   │   ├── interval-schedule.js
│   │   │   │   ├── reminder-due-logic.js
│   │   │   │   └── reminder-notification-format.js
│   │   │   ├── schedule/
│   │   │   │   ├── activity-buffer.js
│   │   │   │   ├── activity-colors.js
│   │   │   │   └── timeline-layout.js
│   │   │   └── smart-home/
│   │   │       ├── smart-home-bridge.js
│   │   │       └── smart-home-bridge.test.mjs
│   │   ├── features/
│   │   │   ├── activity/
│   │   │   │   ├── api/
│   │   │   │   │   ├── archive.js
│   │   │   │   │   ├── buffers.js
│   │   │   │   │   ├── categories.js
│   │   │   │   │   ├── link-vault.js
│   │   │   │   │   ├── locks.js
│   │   │   │   │   ├── notifications.js
│   │   │   │   │   ├── README.md
│   │   │   │   │   ├── shares.js
│   │   │   │   │   ├── sheets.js
│   │   │   │   │   ├── summary.js
│   │   │   │   │   └── tags.js
│   │   │   │   ├── components/
│   │   │   │   │   ├── activity-agenda-panel.jsx
│   │   │   │   │   ├── activity-app-mode-switch.jsx
│   │   │   │   │   ├── activity-archive-panel.jsx
│   │   │   │   │   ├── activity-daily-planner.jsx
│   │   │   │   │   ├── activity-day-gantt.jsx
│   │   │   │   │   ├── activity-day-view.jsx
│   │   │   │   │   ├── activity-header-right.jsx
│   │   │   │   │   ├── activity-modal-form-body.jsx
│   │   │   │   │   ├── activity-modal-sections.jsx
│   │   │   │   │   ├── activity-modal-shell.jsx
│   │   │   │   │   ├── activity-modal-timeline.jsx
│   │   │   │   │   ├── activity-modal.jsx
│   │   │   │   │   ├── activity-mode-week-spine.jsx
│   │   │   │   │   ├── activity-popup-sections.jsx
│   │   │   │   │   ├── activity-popup.jsx
│   │   │   │   │   ├── activity-sheet-field.jsx
│   │   │   │   │   ├── activity-summary-hero.jsx
│   │   │   │   │   ├── activity-time-streamgraph.jsx
│   │   │   │   │   ├── activity-view-mode-switch.jsx
│   │   │   │   │   ├── archive-card-fields.jsx
│   │   │   │   │   ├── cycle-summary-panel.jsx
│   │   │   │   │   ├── cycle-year-date-picker.jsx
│   │   │   │   │   ├── cycle-zero-view.jsx
│   │   │   │   │   ├── day-nav-bar.jsx
│   │   │   │   │   ├── day-tab-date-picker.jsx
│   │   │   │   │   ├── day-view-event-block.jsx
│   │   │   │   │   ├── day-view-floating-overlays.jsx
│   │   │   │   │   ├── day-view-interactive-map.jsx
│   │   │   │   │   ├── day-view-location-popover.jsx
│   │   │   │   │   ├── day-view-schedule-stage.jsx
│   │   │   │   │   ├── day-view-sheet-popover.jsx
│   │   │   │   │   ├── day-view-tabs.jsx
│   │   │   │   │   ├── day-view-zoom-bar.jsx
│   │   │   │   │   ├── header-summary.jsx
│   │   │   │   │   ├── link-vault-section.jsx
│   │   │   │   │   ├── mini-timeline-panel.jsx
│   │   │   │   │   ├── planner-time-actions.jsx
│   │   │   │   │   ├── shared-activity-overlay.jsx
│   │   │   │   │   ├── tag-search-results.jsx
│   │   │   │   │   ├── vertical-weekly-event-card.jsx
│   │   │   │   │   ├── vertical-weekly-timeline.jsx
│   │   │   │   │   ├── week-name-field.jsx
│   │   │   │   │   ├── week-nav-bar.jsx
│   │   │   │   │   ├── week-spine-day-surface.jsx
│   │   │   │   │   ├── week-spine-seven-day-surface.jsx
│   │   │   │   │   ├── week-tab-date-picker.jsx
│   │   │   │   │   ├── week-view-tabs.jsx
│   │   │   │   │   └── weekly-summary-panel.jsx
│   │   │   │   ├── hooks/
│   │   │   │   │   ├── README.md
│   │   │   │   │   ├── use-activity-archive-calendar-actions.js
│   │   │   │   │   ├── use-activity-archive-editor.js
│   │   │   │   │   ├── use-activity-archive-state.js
│   │   │   │   │   ├── use-activity-archive-sync.js
│   │   │   │   │   ├── use-activity-archive.js
│   │   │   │   │   ├── use-activity-collections.js
│   │   │   │   │   ├── use-activity-error.js
│   │   │   │   │   ├── use-activity-modal-submit.js
│   │   │   │   │   ├── use-activity-modal-violation.js
│   │   │   │   │   ├── use-activity-modal.js
│   │   │   │   │   ├── use-activity-mutations.js
│   │   │   │   │   ├── use-activity-onboarding.js
│   │   │   │   │   ├── use-activity-view.js
│   │   │   │   │   ├── use-activity-workspace.js
│   │   │   │   │   ├── use-archived-activity-ids.js
│   │   │   │   │   ├── use-calendar-data.js
│   │   │   │   │   ├── use-cycle-activities.js
│   │   │   │   │   ├── use-day-view-archive-drop.js
│   │   │   │   │   ├── use-day-view-base-entries.js
│   │   │   │   │   ├── use-day-view-link-drag.js
│   │   │   │   │   ├── use-day-view-overlap-layout.js
│   │   │   │   │   ├── use-day-view-quick-move.js
│   │   │   │   │   ├── use-day-view-schedule-drag.js
│   │   │   │   │   ├── use-day-view-schedule-drag.test.mjs
│   │   │   │   │   ├── use-guest-local-activities.js
│   │   │   │   │   ├── use-link-vault.js
│   │   │   │   │   ├── use-planner-drag.js
│   │   │   │   │   ├── use-tag-search.js
│   │   │   │   │   ├── use-week-names.js
│   │   │   │   │   ├── use-week-navigation.js
│   │   │   │   │   ├── use-week-spine-drag-controller.js
│   │   │   │   │   ├── use-week-spine-drag-state.js
│   │   │   │   │   ├── use-week-spine-selection.js
│   │   │   │   │   ├── use-week-spine-staged-actions.js
│   │   │   │   │   ├── use-week-spine-time-changes.js
│   │   │   │   │   └── use-week-spine-ui-state.js
│   │   │   │   ├── lib/
│   │   │   │   │   ├── activity-location.js
│   │   │   │   │   ├── activity-location.test.mjs
│   │   │   │   │   ├── activity-modal-logic.js
│   │   │   │   │   ├── activity-modal-logic.test.mjs
│   │   │   │   │   ├── activity-mutation-logic.js
│   │   │   │   │   ├── activity-mutation-logic.test.mjs
│   │   │   │   │   ├── activity-popup-actions.js
│   │   │   │   │   ├── activity-popup-logic.js
│   │   │   │   │   ├── activity-popup-logic.test.mjs
│   │   │   │   │   ├── activity-share-utils.js
│   │   │   │   │   ├── activity-share-utils.test.mjs
│   │   │   │   │   ├── archive-schedule-utils.js
│   │   │   │   │   ├── archive-schedule-utils.test.mjs
│   │   │   │   │   ├── daily-planner-layout.js
│   │   │   │   │   ├── daily-planner-layout.test.mjs
│   │   │   │   │   ├── day-view-drag-preview.js
│   │   │   │   │   ├── day-view-drag-preview.test.mjs
│   │   │   │   │   ├── google-sheet-links.js
│   │   │   │   │   ├── google-sheet-links.test.mjs
│   │   │   │   │   ├── planner-time-draft.js
│   │   │   │   │   ├── quick-activity-parser.js
│   │   │   │   │   ├── rrule-utils.js
│   │   │   │   │   ├── week-spine-data.js
│   │   │   │   │   └── week-spine-time-changes.js
│   │   │   │   ├── services/
│   │   │   │   │   ├── activity-calendar-actions.js
│   │   │   │   │   ├── activity-calendar-actions.test.mjs
│   │   │   │   │   ├── activity-calendar-lifecycle-actions.js
│   │   │   │   │   ├── activity-metadata-actions.js
│   │   │   │   │   └── activity-metadata-actions.test.mjs
│   │   │   │   ├── styles/
│   │   │   │   │   ├── activity-daily-planner.css
│   │   │   │   │   ├── activity-day-view.css
│   │   │   │   │   ├── activity-mini-timeline.css
│   │   │   │   │   ├── activity-modal-base.css
│   │   │   │   │   ├── activity-modal-drawer-timeline.css
│   │   │   │   │   ├── activity-modal-fields.css
│   │   │   │   │   ├── activity-modal.css
│   │   │   │   │   ├── activity-mode.css
│   │   │   │   │   ├── activity-popup.css
│   │   │   │   │   ├── activity-share-page.css
│   │   │   │   │   ├── activity-summaries-dark.css
│   │   │   │   │   ├── activity-summaries-headers.css
│   │   │   │   │   ├── activity-summaries-panels.css
│   │   │   │   │   ├── activity-summaries.css
│   │   │   │   │   ├── activity-timeline-editor.css
│   │   │   │   │   ├── activity-view-mode-switch.css
│   │   │   │   │   ├── activity-week-spine-core.css
│   │   │   │   │   ├── activity-week-spine-cycle-grid.css
│   │   │   │   │   ├── activity-week-spine.css
│   │   │   │   │   ├── activity-workspace.css
│   │   │   │   │   ├── activity-z-index.css
│   │   │   │   │   ├── day-view-agenda-archive.css
│   │   │   │   │   ├── day-view-dark-theme.css
│   │   │   │   │   ├── day-view-events.css
│   │   │   │   │   ├── day-view-link-vault.css
│   │   │   │   │   ├── day-view-location-map.css
│   │   │   │   │   ├── day-view-location-popover.css
│   │   │   │   │   ├── day-view-reminder-overlay.css
│   │   │   │   │   ├── day-view-workspace.css
│   │   │   │   │   ├── mini-timeline-panel.css
│   │   │   │   │   └── vertical-weekly-timeline.css
│   │   │   │   └── README.md
│   │   │   ├── ai/
│   │   │   │   ├── components/
│   │   │   │   │   ├── ActivityRoomDrawerLayers.tsx
│   │   │   │   │   ├── AssistantPrivateNotesModal.tsx
│   │   │   │   │   ├── MinaDrawerLayers.tsx
│   │   │   │   │   ├── MinaShortcutsCard.tsx
│   │   │   │   │   ├── MinaVisualOverviewCard.tsx
│   │   │   │   │   ├── WorkspacePanel.tsx
│   │   │   │   │   └── WorkspaceSubcomponents.tsx
│   │   │   │   ├── hooks/
│   │   │   │   │   ├── use-activity-room-notifications.js
│   │   │   │   │   ├── use-activity-room-session.js
│   │   │   │   │   ├── use-cozy-activity-bridge.js
│   │   │   │   │   └── useAssistantStreaming.ts
│   │   │   │   ├── styles/
│   │   │   │   │   ├── mina-drawer-overlays.css
│   │   │   │   │   └── mina-drawer.css
│   │   │   │   └── index.ts
│   │   │   ├── announcements/
│   │   │   │   ├── api/
│   │   │   │   │   └── announcement.js
│   │   │   │   ├── components/
│   │   │   │   │   └── announcement-ticker.jsx
│   │   │   │   ├── hooks/
│   │   │   │   │   └── use-announcement-message.js
│   │   │   │   ├── styles/
│   │   │   │   │   └── announcement-ticker.css
│   │   │   │   └── README.md
│   │   │   ├── auth/
│   │   │   │   ├── api/
│   │   │   │   │   └── google-auth.js
│   │   │   │   ├── assets/
│   │   │   │   │   └── login-bento-bg.png
│   │   │   │   ├── components/
│   │   │   │   │   └── bento-login-screen.jsx
│   │   │   │   ├── hooks/
│   │   │   │   │   └── use-auth.js
│   │   │   │   ├── styles/
│   │   │   │   │   ├── auth.css
│   │   │   │   │   └── bento-login.css
│   │   │   │   └── README.md
│   │   │   ├── calendar-connection/
│   │   │   │   ├── components/
│   │   │   │   │   └── calendar-connection-overlays.jsx
│   │   │   │   ├── styles/
│   │   │   │   │   └── calendar-connection.css
│   │   │   │   └── README.md
│   │   │   ├── cozy-desk/
│   │   │   │   ├── api/
│   │   │   │   │   ├── driveApi.ts
│   │   │   │   │   ├── gmailApi.ts
│   │   │   │   │   ├── sleepLogsApi.ts
│   │   │   │   │   ├── youtubeApi.ts
│   │   │   │   │   └── youtubeAuth.ts
│   │   │   │   ├── components/
│   │   │   │   │   ├── CozyModalsLayer.tsx
│   │   │   │   │   ├── CozyStageOverlays.tsx
│   │   │   │   │   ├── CozyViewportChrome.tsx
│   │   │   │   │   ├── DriveTableDialogs.tsx
│   │   │   │   │   ├── DriveTableModal.tsx
│   │   │   │   │   ├── DriveTableSubsections.tsx
│   │   │   │   │   ├── DriveTableViews.tsx
│   │   │   │   │   ├── GameCanvas.tsx
│   │   │   │   │   ├── GrandfatherClockBanner.tsx
│   │   │   │   │   ├── GrandfatherClockScheduleModal.tsx
│   │   │   │   │   ├── GymMusicLibraryTabs.tsx
│   │   │   │   │   ├── GymMusicModal.tsx
│   │   │   │   │   ├── GymMusicPlayerStage.tsx
│   │   │   │   │   ├── GymMusicPlaylistTab.tsx
│   │   │   │   │   ├── MailboxModal.tsx
│   │   │   │   │   ├── RoomNotebookModal.tsx
│   │   │   │   │   ├── SaveToDriveModal.tsx
│   │   │   │   │   ├── SleepDriveImagePicker.tsx
│   │   │   │   │   ├── SleepQuestModal.tsx
│   │   │   │   │   ├── SleepQuestSubsections.tsx
│   │   │   │   │   ├── SleepTimeFieldInput.tsx
│   │   │   │   │   ├── TasksPinboardListCard.tsx
│   │   │   │   │   ├── TasksPinboardModal.tsx
│   │   │   │   │   ├── TasksPinboardRow.tsx
│   │   │   │   │   ├── TasksPinboardSubsections.tsx
│   │   │   │   │   ├── TasksScheduleModal.tsx
│   │   │   │   │   ├── TitleScreen.tsx
│   │   │   │   │   ├── TopHud.tsx
│   │   │   │   │   ├── TvModal.tsx
│   │   │   │   │   └── TvModalSubsections.tsx
│   │   │   │   ├── game/
│   │   │   │   │   ├── atmosphereLightingRenderer.ts
│   │   │   │   │   ├── bathroomRenderer.ts
│   │   │   │   │   ├── cameraAndProximity.ts
│   │   │   │   │   ├── canvasPointerController.ts
│   │   │   │   │   ├── characterRenderer.ts
│   │   │   │   │   ├── gameLoopStep.ts
│   │   │   │   │   ├── houseCollisionAndInteractables.ts
│   │   │   │   │   ├── houseLayout.ts
│   │   │   │   │   ├── houseMap.ts
│   │   │   │   │   ├── inspectableObjects.ts
│   │   │   │   │   ├── interactableInspectables.ts
│   │   │   │   │   ├── lowerRoomsRenderer.ts
│   │   │   │   │   ├── minaNpcSimulation.ts
│   │   │   │   │   ├── officeDriveTableRenderer.ts
│   │   │   │   │   ├── pathfinding.ts
│   │   │   │   │   ├── pixelRenderer.ts
│   │   │   │   │   ├── playerRenderer.ts
│   │   │   │   │   ├── roomNotebookLayout.ts
│   │   │   │   │   ├── simulationStep.ts
│   │   │   │   │   ├── southBadgesAndMailboxRenderer.ts
│   │   │   │   │   ├── southExteriorAndPropsRenderer.ts
│   │   │   │   │   ├── southGymFurnitureRenderer.ts
│   │   │   │   │   ├── southRoomsRenderer.ts
│   │   │   │   │   ├── southWallsRenderer.ts
│   │   │   │   │   ├── upperRoomsArchitectureRenderer.ts
│   │   │   │   │   ├── upperRoomsFurnitureRenderer.ts
│   │   │   │   │   └── westBedroomRenderer.ts
│   │   │   │   ├── hooks/
│   │   │   │   │   ├── useCanvasCommandEffects.ts
│   │   │   │   │   ├── useCozyGoogleAuthActions.ts
│   │   │   │   │   ├── useCozyInboxAndTasksSync.ts
│   │   │   │   │   ├── useCozyQuestsAndStatuses.ts
│   │   │   │   │   ├── useCozyTaskDeliveryAndScheduler.ts
│   │   │   │   │   ├── useCozyViewportRuntime.ts
│   │   │   │   │   ├── useCozyWorldInteractions.ts
│   │   │   │   │   ├── useGrandfatherClockActivities.ts
│   │   │   │   │   ├── useRoomNotebookReminders.ts
│   │   │   │   │   └── useTasksPinboardMutations.ts
│   │   │   │   ├── lib/
│   │   │   │   │   ├── cozyDeskDefaults.ts
│   │   │   │   │   ├── driveExport.ts
│   │   │   │   │   ├── googleTasksLocalMeta.ts
│   │   │   │   │   ├── gymMusicHelpers.ts
│   │   │   │   │   ├── plantQuestStorage.ts
│   │   │   │   │   ├── sleepReportCompiler.ts
│   │   │   │   │   ├── sleepSchema.test.ts
│   │   │   │   │   ├── sleepSchema.ts
│   │   │   │   │   └── sound.ts
│   │   │   │   ├── styles/
│   │   │   │   │   ├── cozy-desk.css
│   │   │   │   │   ├── cozy-gym-music.css
│   │   │   │   │   ├── google-drive-views.css
│   │   │   │   │   ├── google-drive.css
│   │   │   │   │   ├── google-tasks-rows.css
│   │   │   │   │   └── google-tasks.css
│   │   │   │   ├── types/
│   │   │   │   │   └── game.ts
│   │   │   │   ├── cozy-desk-mode.jsx
│   │   │   │   ├── CozyDeskApp.tsx
│   │   │   │   └── README.md
│   │   │   ├── notifications/
│   │   │   │   ├── api/
│   │   │   │   │   ├── push-api.js
│   │   │   │   │   ├── telegram-api.js
│   │   │   │   │   └── telegram-chat-api.js
│   │   │   │   ├── components/
│   │   │   │   │   └── telegram-connection-toast.jsx
│   │   │   │   ├── hooks/
│   │   │   │   │   ├── use-activity-telegram-notifications.js
│   │   │   │   │   ├── use-push-notifications.js
│   │   │   │   │   ├── use-telegram-connection.js
│   │   │   │   │   └── use-telegram-web-chat.js
│   │   │   │   ├── lib/
│   │   │   │   │   ├── push-storage.js
│   │   │   │   │   └── telegram-notification-preferences.js
│   │   │   │   └── README.md
│   │   │   ├── reminder/
│   │   │   │   ├── api/
│   │   │   │   │   ├── groups.js
│   │   │   │   │   ├── README.md
│   │   │   │   │   └── reminders.js
│   │   │   │   ├── components/
│   │   │   │   │   ├── reminder-alerts.jsx
│   │   │   │   │   ├── reminder-card.jsx
│   │   │   │   │   ├── reminder-composer.jsx
│   │   │   │   │   ├── reminder-countdown-card.jsx
│   │   │   │   │   ├── reminder-hybrid-merge-preview.jsx
│   │   │   │   │   ├── reminder-interval-card.jsx
│   │   │   │   │   ├── reminder-list-panel.jsx
│   │   │   │   │   ├── reminder-mode.jsx
│   │   │   │   │   ├── reminder-once-card.jsx
│   │   │   │   │   ├── reminder-once-hybrid-card.jsx
│   │   │   │   │   ├── reminder-routine-card.jsx
│   │   │   │   │   ├── reminder-routine-picker-modal.jsx
│   │   │   │   │   ├── reminder-sidebar.jsx
│   │   │   │   │   ├── reminder-stopwatch-card.jsx
│   │   │   │   │   ├── reminder-timeline-panel.jsx
│   │   │   │   │   ├── reminder-timeline-rows.jsx
│   │   │   │   │   ├── reminder-topbar.jsx
│   │   │   │   │   ├── reminder-weekly-card.jsx
│   │   │   │   │   └── reminder-weekly-hybrid-card.jsx
│   │   │   │   ├── hooks/
│   │   │   │   │   ├── reminder-timeline-export.test.mjs
│   │   │   │   │   ├── use-activity-context-menu.js
│   │   │   │   │   ├── use-due-reminders.js
│   │   │   │   │   ├── use-reminder-actions.js
│   │   │   │   │   ├── use-reminder-calendar.js
│   │   │   │   │   ├── use-reminder-composer-actions.js
│   │   │   │   │   ├── use-reminder-composer-preview.js
│   │   │   │   │   ├── use-reminder-composer-state.js
│   │   │   │   │   ├── use-reminder-export.js
│   │   │   │   │   ├── use-reminder-filters.js
│   │   │   │   │   ├── use-reminder-groups.js
│   │   │   │   │   ├── use-reminder-menus.js
│   │   │   │   │   ├── use-reminder-omnibar.js
│   │   │   │   │   ├── use-reminder-store.js
│   │   │   │   │   ├── use-reminder-timeline.js
│   │   │   │   │   ├── use-reminders-sync.js
│   │   │   │   │   └── use-routine-merge-drag.js
│   │   │   │   ├── lib/
│   │   │   │   │   ├── export-reminder-image.js
│   │   │   │   │   ├── interval-schedule.js
│   │   │   │   │   ├── reminder-composer-payload.js
│   │   │   │   │   ├── reminder-config.js
│   │   │   │   │   ├── reminder-date-view.js
│   │   │   │   │   ├── reminder-defaults.js
│   │   │   │   │   ├── reminder-due-logic.js
│   │   │   │   │   ├── reminder-formatters.js
│   │   │   │   │   ├── reminder-notification-format.js
│   │   │   │   │   ├── reminder-quick-parse.js
│   │   │   │   │   ├── reminder-sync-fields.js
│   │   │   │   │   ├── reminder-telemetry.js
│   │   │   │   │   ├── reminder-time-conflict.js
│   │   │   │   │   ├── reminder-time-conflict.test.mjs
│   │   │   │   │   ├── reminder-upcoming-time.js
│   │   │   │   │   └── reminder-upcoming-time.test.mjs
│   │   │   │   ├── styles/
│   │   │   │   │   ├── reminder-composer.css
│   │   │   │   │   ├── reminder-countdown-card.css
│   │   │   │   │   ├── reminder-foundation.css
│   │   │   │   │   ├── reminder-hybrid-card.css
│   │   │   │   │   ├── reminder-hybrid-merge-ghosts.css
│   │   │   │   │   ├── reminder-interval-card.css
│   │   │   │   │   ├── reminder-list-cards.css
│   │   │   │   │   ├── reminder-material.css
│   │   │   │   │   ├── reminder-mode.css
│   │   │   │   │   ├── reminder-once-card.css
│   │   │   │   │   ├── reminder-once-hybrid-card.css
│   │   │   │   │   ├── reminder-routine-card.css
│   │   │   │   │   ├── reminder-sidebar.css
│   │   │   │   │   ├── reminder-timeline.css
│   │   │   │   │   ├── reminder-topbar-telegram.css
│   │   │   │   │   ├── reminder-weekly-card.css
│   │   │   │   │   ├── reminder-weekly-hybrid-calendar.css
│   │   │   │   │   └── reminder-weekly-hybrid-checklist.css
│   │   │   │   └── README.md
│   │   │   └── settings/
│   │   │       ├── components/
│   │   │       │   └── settings-drawer.jsx
│   │   │       ├── hooks/
│   │   │       │   └── use-display-preferences.js
│   │   │       └── README.md
│   │   ├── shared/
│   │   │   ├── api/
│   │   │   │   ├── client.js
│   │   │   │   ├── firestore-quota-status.js
│   │   │   │   ├── google-calendar.js
│   │   │   │   └── in-flight-reads.js
│   │   │   ├── config/
│   │   │   │   ├── firebase-auth.js
│   │   │   │   └── firebase-config.js
│   │   │   ├── hooks/
│   │   │   │   └── use-session-task-guard.js
│   │   │   ├── i18n/
│   │   │   │   ├── i18n-catalog.js
│   │   │   │   ├── i18n-catalog.test.mjs
│   │   │   │   └── i18n.jsx
│   │   │   ├── lib/
│   │   │   │   ├── cozy-sound.ts
│   │   │   │   ├── cycle-year-engine.js
│   │   │   │   ├── cycle-year-engine.test.mjs
│   │   │   │   ├── date-utils.js
│   │   │   │   ├── fullscreen-utils.js
│   │   │   │   ├── id-utils.js
│   │   │   │   ├── lonth-engine.js
│   │   │   │   ├── lonth-engine.test.mjs
│   │   │   │   ├── safe-url.js
│   │   │   │   └── session-cleanup.js
│   │   │   ├── styles/
│   │   │   │   ├── global.css
│   │   │   │   ├── popup-layer.css
│   │   │   │   └── portal-theme.css
│   │   │   ├── ui/
│   │   │   │   ├── auto-shrink-text.jsx
│   │   │   │   ├── brand-wordmark.jsx
│   │   │   │   ├── popup-layer.jsx
│   │   │   │   └── theme-toggle-button.jsx
│   │   │   └── README.md
│   │   ├── index.css
│   │   └── main.jsx
│   ├── tests/
│   │   ├── browser/
│   │   │   ├── activity-daily-planner-browser.mjs
│   │   │   ├── activity-phase1-browser.mjs
│   │   │   ├── activity-summary-hero-browser.mjs
│   │   │   ├── activity-view-browser.mjs
│   │   │   ├── app-navigation-browser.mjs
│   │   │   ├── app-taskbar-browser.mjs
│   │   │   ├── dev-mockups-browser.mjs
│   │   │   ├── header-summary-browser.mjs
│   │   │   ├── i18n-provider-browser.mjs
│   │   │   ├── popup-layer-browser.mjs
│   │   │   ├── reminder-header-browser.mjs
│   │   │   ├── reminder-phase2-browser.mjs
│   │   │   └── reminder-shell-browser.mjs
│   │   ├── fixtures/
│   │   │   ├── activity-phase1.html
│   │   │   ├── activity-phase1.jsx
│   │   │   ├── activity-view.html
│   │   │   ├── activity-view.jsx
│   │   │   ├── app-navigation.html
│   │   │   ├── app-navigation.jsx
│   │   │   ├── app-taskbar.html
│   │   │   ├── header-summary.html
│   │   │   ├── header-summary.jsx
│   │   │   ├── i18n-provider.html
│   │   │   ├── i18n-provider.jsx
│   │   │   ├── popup-layer.html
│   │   │   ├── reminder-composer.html
│   │   │   ├── reminder-composer.jsx
│   │   │   ├── reminder-header.html
│   │   │   ├── reminder-header.jsx
│   │   │   ├── reminder-shell.html
│   │   │   └── reminder-shell.jsx
│   │   └── integration/
│   │       ├── activity-buffer.test.mjs
│   │       ├── activity-collections.test.mjs
│   │       ├── activity-phase1.test.mjs
│   │       ├── app-header-view-mode.test.mjs
│   │       ├── app-lifecycle.test.mjs
│   │       ├── app-mode-boundaries.test.mjs
│   │       ├── architecture-boundaries.test.mjs
│   │       ├── cycle-data.test.mjs
│   │       ├── fetch-activities-pagination.test.mjs
│   │       ├── loading-performance.test.mjs
│   │       ├── phase4-client-security.test.mjs
│   │       ├── phase5-csp.test.mjs
│   │       ├── quota-polling.test.mjs
│   │       ├── reminder-phase2.test.mjs
│   │       └── reminder-sync.test.mjs
│   ├── .env.example
│   ├── eslint.config.js
│   ├── FRONTEND-REFACTOR-BASELINE.md
│   ├── Frontend.md
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── functions/
│   ├── domain/
│   │   ├── interval-schedule.js
│   │   ├── package.json
│   │   ├── reminder-due-logic.js
│   │   └── reminder-notification-format.js
│   ├── domain.test.cjs
│   ├── index.js
│   ├── package.json
│   ├── README.md
│   ├── reminder-emulator.test.cjs
│   └── worker-schema.test.cjs
├── scripts/
│   ├── dev.mjs
│   └── generate-project-tree.mjs
├── .env.example
├── .firebaserc
├── .gitignore
├── firebase.json
├── firestore.indexes.json
├── firestore.rules
├── metadata.json
├── package.json
└── SECURITY.md
```
