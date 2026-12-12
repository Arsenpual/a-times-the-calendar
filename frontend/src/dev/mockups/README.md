# Mockups

เก็บ mockup, ตัว preview และ CSS รองรับในโฟลเดอร์เดียวกัน โดยแยกออกจาก production bundle อย่างชัดเจน

## เปิดทดสอบ

รันด้วย `npm run dev` แล้วกด `Ctrl + Alt + W` บนหน้าหลักขณะที่ไม่ได้พิมพ์ในช่อง input/textarea หรือพื้นที่แก้ไขข้อความ จะเปิด preview ในหน้าต่างใหม่ กดปุ่ม Mockup เพื่อเลือกตัวอย่างที่มีอยู่

กด `Ctrl + Alt + L` เพื่อสลับเข้า/ออกหน้าตัวอย่าง Login Mockup (เปิด Concept 2 เป็นค่าเริ่มต้น และกดซ้ำเพื่อกลับหน้า Login ปกติ)

กด `Ctrl + Alt + 2` เพื่อเปิด **Login Concept 2 (Cozy Desk)** โดยตรง และกด `Ctrl + Alt + 5` เพื่อเปิด **Login Concept 5 (Bento Gateway)** โดยตรง

กด `Ctrl + Alt + P` เพื่อสลับเปิด/ปิด **Activity · Popup Menu** (`activity-mode-activity-popup-mockup`), กด `Ctrl + Alt + A` เพื่อสลับเปิด/ปิด **Activity · Add Activity (Hybrid)** (`activity-mode-add-activity-hybrid-mockup`), กด `Ctrl + Alt + C` เพื่อสลับเปิด/ปิด **Cozy Desk · Workspace Drawer** (`cozy-desk-workspace-drawer-mockup`), กด `Ctrl + Alt + H` เพื่อสลับเปิด/ปิด **Cozy Desk · HUD & Controls** (`cozy-desk-hud-controls-mockup`), กด `Ctrl + Alt + R` เพื่อสลับเปิด/ปิด **Reminder · Add Reminder** (`reminder-mode-add-reminder-mockup`) และกด `Ctrl + Alt + D` เพื่อสลับเปิด/ปิด **Reminder · Card (Weekly Dual Buffer)** (`reminder-mode-card-weekly-dual-buffer-mockup`) และกด `Ctrl + Alt + I` เพื่อสลับเปิด/ปิด **Reminder · Card (Interval)** (`reminder-mode-card-interval-mockup` จาก `interval-card-full.html`) และกด `Ctrl + Alt + T` เพื่อสลับเปิด/ปิด **Reminder · Card (Routine v2)** (`reminder-mode-card-routine-mockup` จาก `routine-card-v2.html`)

เพิ่ม Activity mockup ด้วยชื่อ `activity-mode-<ชื่อ>-mockup.jsx`, Login mockup ด้วยชื่อ `login-<ชื่อ>-mockup.jsx`, Cozy Desk mockup ด้วยชื่อ `cozy-desk-<ชื่อ>-mockup.jsx` หรือ Reminder mockup ด้วยชื่อ `reminder-mode-<ชื่อ>-mockup.jsx` ในโฟลเดอร์นี้หรือโฟลเดอร์ย่อย (เช่น `login-concept-5-bento/`) โดย export default component ระบบ lazy `import.meta.glob` ใน `dev-mockups-entry.jsx` จะพบให้อัตโนมัติ และโหลดไฟล์เมื่อเปิดตัวอย่างนั้นเท่านั้น

## ขอบเขต production

- `vite.config.js` ชี้ alias `@dev-mockups` มาที่ entry นี้ในโหมด dev server (`vite`) และโหมด dev preview (`VITE_ENABLE_DEV_MOCKUPS=1` จาก `scripts/dev.mjs`)
- production build ปกติ (`npm run build`) ใช้ inert stub ที่ `src/app/dev-mockups.production.jsx`
- build guard จะทำให้ `npm run build` ล้มทันที หาก module ใดใต้ `src/dev/mockups/` หลุดเข้า production bundle
- URL `?activity-mode-mockup=1` และคีย์ลัดจะไม่เปิดเครื่องมือ mockup บนเว็บ production
