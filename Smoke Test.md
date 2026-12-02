Smoke Test 3 นาทีบนเว็บจริง
  1. สถานะ ในแท็บ network มี 3 สถานะ 304, 204, 200
  2. console log

render.com log จากการ deploy ล่าสุด
  2026-12-02T03:35:58.440228177Z ==> Downloading cache...
  2026-12-02T03:35:58.441627523Z ==> Cloning from https://github.com/Arsenpual/a-times-the-calendar
  2026-12-02T03:36:00.688556237Z ==> Checking out commit fe4850c09dd26a375ee798d1192f02845104b601 in branch main
  2026-12-02T03:36:01.510811571Z ==> Downloaded and extracted 182 MiB cache in 3s.
  2026-12-02T03:36:01.902181038Z ==> Using Node.js version 24.14.1 (default)
  2026-12-02T03:36:01.902195373Z ==> Docs on specifying a Node.js version: https://render.com/docs/node-version
  2026-12-02T03:36:01.902280982Z ==> Installing Node.js version 24.14.1...
  2026-12-02T03:36:02.632701782Z ==> Running build command 'npm install'...
  2026-12-02T03:36:03.464328502Z 
  2026-12-02T03:36:03.464338446Z up to date, audited 232 packages in 770ms
  2026-12-02T03:36:03.46436085Z 
  2026-12-02T03:36:03.464458505Z 40 packages are looking for funding
  2026-12-02T03:36:03.464505965Z   run `npm fund` for details
  2026-12-02T03:36:03.465422311Z 
  2026-12-02T03:36:03.465426527Z found 0 vulnerabilities
  2026-12-02T03:36:03.868707031Z ==> Uploading build...
  2026-12-02T03:36:07.385070053Z ==> Uploaded in 2.5s. Compression took 1.0s
  2026-12-02T03:36:07.386502549Z ==> Build successful 🎉
  2026-12-02T03:36:09.275059146Z ==> Deploying...
  2026-12-02T03:36:09.47746854Z ==> Setting WEB_CONCURRENCY=1 by default, based on available CPUs in the instance
  2026-12-02T03:36:30.427328238Z ==> Running 'node index.js'
  2026-12-02T03:36:36.9244556Z times-the-calendar backend รันที่ http://0.0.0.0:4000
  2026-12-02T03:36:37.13597317Z [telegram] เปิดตัวตรวจหัวข้อข่าวเร่งด่วนทุก 5 นาที
  2026-12-02T03:36:37.736434761Z [telegram-ai] ปิด webhook ของบอต AI แยกแล้ว
  2026-12-02T03:36:37.737976347Z [telegram] ยืนยัน bot @Zettascale_bot สำเร็จ
  2026-12-02T03:36:37.918127661Z [telegram] ตั้ง webhook สำเร็จ: https://api.timesapp.online/api/telegram/webhook
  2026-12-02T03:36:38.016984442Z The `credentials` option is deprecated. Please use the `auth` object constructor instead. For more details, see https://cloud.google.com/docs/authentication/external/externally-sourced-credentials.
  2026-12-02T03:36:40.269582503Z [telegram] ตั้ง Bot Command Menu สำเร็จ
  2026-12-02T03:36:42.177619513Z ==> Your service is live 🎉
  2026-12-02T03:36:42.378992449Z ==> 
  2026-12-02T03:36:42.38270777Z ==> ///////////////////////////////////////////////////////////
  2026-12-02T03:36:42.388416481Z ==> 
  2026-12-02T03:36:42.394533799Z ==> Available at your primary URL https://times-the-calendar-backend.onrender.com
  2026-12-02T03:36:42.401957735Z ==> 
  2026-12-02T03:36:42.406722393Z ==> ///////////////////////////////////////////////////////////