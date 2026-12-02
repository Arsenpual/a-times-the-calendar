Windows PowerShell 5.1
Copyright (C) Microsoft Corporation. All rights reserved.

PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix frontend install --save-dev vite@^6.2.0

added 3 packages, changed 3 packages, and audited 241 packages in 6s

31 packages are looking for funding
  run `npm fund` for details

12 vulnerabilities (3 moderate, 8 high, 1 critical)

To address issues that do not require attention, run:
  npm audit fix

To address all issues (including breaking changes), run:
  npm audit fix --force

Run `npm audit` for details.
npm warn allow-scripts 3 packages have install scripts not yet covered by allowScripts:
npm warn allow-scripts   @firebase/util@1.15.2 (install: (install scripts present))
npm warn allow-scripts   protobufjs@7.6.5 (install: (install scripts present))
npm warn allow-scripts   esbuild@0.25.12 (postinstall: node install.js)
npm warn allow-scripts
npm warn allow-scripts Run `npm approve-scripts --allow-scripts-pending` to review, or `npm approve-scripts <pkg>` to allow.
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix functions install firebase-admin@^14.2.0
npm warn ERESOLVE overriding peer dependency
npm warn While resolving: times-the-calendar-functions@undefined
npm warn Found: firebase-admin@12.7.0
npm warn node_modules/firebase-admin
npm warn   peer firebase-admin@"^11.10.0 || ^12.0.0" from firebase-functions@5.1.1
npm warn   node_modules/firebase-functions
npm warn     firebase-functions@"^5.1.1" from the root project
npm warn   1 more (the root project)
npm warn
npm warn Could not resolve dependency:
npm warn peer firebase-admin@"^11.10.0 || ^12.0.0" from firebase-functions@5.1.1
npm warn node_modules/firebase-functions
npm warn   firebase-functions@"^5.1.1" from the root project
npm warn EBADENGINE Unsupported engine {
npm warn EBADENGINE   package: undefined,
npm warn EBADENGINE   required: { node: '22' },
npm warn EBADENGINE   current: { node: 'v24.18.0', npm: '11.16.0' }
npm warn EBADENGINE }
npm warn deprecated node-domexception@1.0.0: Use your platform's native DOMException instead

added 8 packages, removed 30 packages, changed 42 packages, and audited 218 packages in 13s

35 packages are looking for funding
  run `npm fund` for details

4 vulnerabilities (2 moderate, 1 high, 1 critical)

To address all issues, run:
  npm audit fix

Run `npm audit` for details.
npm warn allow-scripts 2 packages have install scripts not yet covered by allowScripts:
npm warn allow-scripts   protobufjs@7.6.5 (install: (install scripts present))
npm warn allow-scripts   @firebase/util@1.15.3 (postinstall: node ./postinstall.js)
npm warn allow-scripts
npm warn allow-scripts Run `npm approve-scripts --allow-scripts-pending` to review, or `npm approve-scripts <pkg>` to allow.
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix backend audit --audit-level=high
# npm audit report

@fastify/busboy  <=3.2.1
Severity: high
@fastify/busboy vulnerable to Denial of Service via oversized multipart boundary - https://github.com/advisories/GHSA-xjh9-v7x6-24jw
@fastify/busboy vulnerable to Denial of Service via prototype-named multipart part header - https://github.com/advisories/GHSA-x8mw-p69m-v3mx
@fastify/busboy vulnerable to CRLF injection via multipart Content-Disposition filename and name - https://github.com/advisories/GHSA-gxm5-99cw-xjw9
fix available via `npm audit fix`
node_modules/@fastify/busboy

@grpc/grpc-js  1.14.0 - 1.14.4
Severity: high
@grpc/grpc-js: In certain configurations, getAuthContext can return unauthorized certificates as though they were authorized - https://github.com/advisories/GHSA-m9gg-hp2v-232j
@grpc/grpc-js: The server transmits some error messages thrown by method handlers to the client in status messages - https://github.com/advisories/GHSA-f596-whhp-79r4
fix available via `npm audit fix`
node_modules/@grpc/grpc-js

body-parser  <1.20.9
Severity: high
body-parser vulnerable to Denial of Service via trailing bytes after a compressed request body - https://github.com/advisories/GHSA-27r3-jxmh-p828
fix available via `npm audit fix`
node_modules/body-parser

brace-expansion  2.0.0 - 2.1.6
Severity: high
brace-expansion: Quadratic-time expansion of the `{a},b}` rewrite causes CPU denial of service - https://github.com/advisories/GHSA-q2hr-2g5m-vwhr
brace-expansion: DoS via uncontrolled recursion on nested brace groups causing stack exhaustion - https://github.com/advisories/GHSA-qhr7-859c-m2p7
brace-expansion: DoS via uncontrolled recursion in parseCommaParts causing stack exhaustion - https://github.com/advisories/GHSA-6j4f-fj2g-mc7p
fix available via `npm audit fix`
node_modules/brace-expansion

cross-spawn  7.0.0 - 7.0.6
Severity: critical
cross-spawn: Command injection on Windows when spawning batch files - https://github.com/advisories/GHSA-ghv9-86vm-4v8m
fix available via `npm audit fix`
node_modules/cross-spawn

fast-xml-parser  <=5.11.2
fast-xml-parser: Quadratic CPU consumption scanning unterminated stop-node tags - https://github.com/advisories/GHSA-474x-hrwr-fgx4
fix available via `npm audit fix`
node_modules/fast-xml-parser

glob  9.0.0 - 13.0.7
Severity: moderate
Glob: AbortSignal cancellation bypass allows post-timeout filesystem traversal - https://github.com/advisories/GHSA-3g3m-2fjr-6pw4
Depends on vulnerable versions of minimatch
fix available via `npm audit fix`
node_modules/glob
  rimraf  4.2.0 - 6.1.1
  Depends on vulnerable versions of glob
  node_modules/rimraf
    google-gax  5.0.5 - 5.0.8
    Depends on vulnerable versions of rimraf
    node_modules/google-gax

ip-address  <=10.7.3
Severity: moderate
ip-address: Address6.isLinkLocal() recognizes fe80::/64 rather than fe80::/10, allowing SSRF and trust-boundary bypass to on-link hosts - https://github.com/advisories/GHSA-rpw4-54j3-4h4q
ip-address: no classifier recognizes the NAT64 local-use range 64:ff9b:1::/48, allowing SSRF and trust-boundary bypass - https://github.com/advisories/GHSA-2vr4-cq9g-pvrc
ip-address: isInSubnet() and isHostInSubnet() compare addresses of different families as if they shared an address space, allowing an allowlist check to admit an address outside its range - https://github.com/advisories/GHSA-j6r3-76f7-8jcv
ip-address: Address6 builds a parse diagnostic proportional to the input with no length bound, allowing a single long string to stall or crash the process - https://github.com/advisories/GHSA-h3mg-xc3c-68pw
ip-address: Address6 matches a zone identifier in quadratic time ahead of its length limit, allowing a single long string to stall the process - https://github.com/advisories/GHSA-rxp7-6hxx-x8q5
fix available via `npm audit fix`
node_modules/ip-address

minimatch  7.0.0 - 11.0.0
Severity: moderate
minimatch has potential denial of service via globparts amplification - https://github.com/advisories/GHSA-g3hv-75wg-m249
fix available via `npm audit fix`
node_modules/minimatch

proxy-addr  1.1.0 - 2.0.7
Severity: critical
proxy-addr vulnerable to IP spoofing via IPv4-mapped IPv6 trust subnet - https://github.com/advisories/GHSA-jqcg-44mw-7w3h
fix available via `npm audit fix`
node_modules/proxy-addr

qs  2.2.5 - 6.16.0
Severity: moderate
qs array-limit bypass via bracket-key comma parsing - https://github.com/advisories/GHSA-x5fp-wj9c-mxmx
qs: Denial of Service via Attacker Controlled isBuffer - https://github.com/advisories/GHSA-4mjr-xmp4-gh2g
qs : qs.stringify with arrayFormat 'comma' throws an uncaught TypeError on array elements carrying a non-callable own toString (DoS) - https://github.com/advisories/GHSA-6pq8-jhm2-2vcw
fix available via `npm audit fix`
node_modules/qs

uuid  <11.1.1
Severity: moderate
uuid: Missing buffer bounds check in v3/v5/v6 when buf is provided - https://github.com/advisories/GHSA-w5hq-g745-h8pq
fix available via `npm audit fix`
node_modules/uuid
  gaxios  6.4.0 - 6.7.1
  Depends on vulnerable versions of uuid
  node_modules/gaxios
  teeny-request  3.9.1 - 9.0.0
  Depends on vulnerable versions of uuid
  node_modules/teeny-request
    @google-cloud/storage  2.2.0 - 2.5.0 || 5.19.0 - 8.0.0
    Depends on vulnerable versions of retry-request
    Depends on vulnerable versions of teeny-request
    node_modules/@google-cloud/storage
      firebase-admin  7.0.0 - 8.2.0 || 11.0.0 - 14.3.0
      Depends on vulnerable versions of @google-cloud/storage
      node_modules/firebase-admin
    retry-request  7.0.0 - 7.0.2
    Depends on vulnerable versions of teeny-request
    node_modules/retry-request

19 vulnerabilities (1 low, 12 moderate, 4 high, 2 critical)

To address all issues, run:
  npm audit fix
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix frontend audit --audit-level=high
# npm audit report

@grpc/grpc-js  <=1.13.5
Severity: high
@grpc/grpc-js: In certain configurations, getAuthContext can return unauthorized certificates as though they were authorized - https://github.com/advisories/GHSA-m9gg-hp2v-232j
@grpc/grpc-js: The server transmits some error messages thrown by method handlers to the client in status messages - https://github.com/advisories/GHSA-f596-whhp-79r4
fix available via `npm audit fix --force`
Will install firebase@9.14.0, which is a breaking change
node_modules/@grpc/grpc-js
  @firebase/firestore  1.3.1-0 - 1.3.1-canary.df1b588 || 1.3.2-0 - 1.3.3-canary.bc4a844 || 1.13.1-0 - 1.13.1-canary.ce3addba || 1.14.0-0 - 1.15.1 || 3.7.3-20221108184443 - 3.7.3-canary.fde5adf63 || >=3.8.0-20221206221533
  Depends on vulnerable versions of @grpc/grpc-js
  node_modules/@firebase/firestore
    @firebase/firestore-compat  <=0.0.900-exp.520ca39d0 || 0.2.3-20221108184443 - 0.2.3-canary.fde5adf63 || >=0.3.0-20221206221533
    Depends on vulnerable versions of @firebase/firestore
    node_modules/@firebase/firestore-compat
      firebase  0.900.22 || 6.0.2-0 - 6.0.2-canary.42eae23 || 6.0.3-0 - 6.0.4-canary.bc4a844 || 7.9.1-0 - 7.9.1-canary.0396117e || 7.13.2-0 - 7.13.2-canary.ce3addba || 7.14.0-0 - 7.15.1 || 8.10.0-20217172214 - 8.10.0-canary.f40c0db53 || 9.0.0-20217250818 - 9.0.0-canary.d0d3acb10 || 9.0.1-2021727231341 - 9.0.1-canary.e039e1472 || 9.0.2-2021891633 - 9.0.2-canary.ff9baf70c || 9.0.3-202181503543 - 9.1.0-canary.f7d8324a1 || 9.1.1-2021830195733 - 9.1.1-canary.e70de6201 || 9.1.2-20219523556 - 9.1.2-canary.fc1d36497 || 9.13.1-20221108184443 - 9.14.0-canary.fde5adf63 || >=9.15.0-20221206221533
      Depends on vulnerable versions of @firebase/firestore
      Depends on vulnerable versions of @firebase/firestore-compat
      node_modules/firebase

cross-spawn  7.0.0 - 7.0.6
Severity: critical
cross-spawn: Command injection on Windows when spawning batch files - https://github.com/advisories/GHSA-ghv9-86vm-4v8m
fix available via `npm audit fix`
node_modules/cross-spawn

minimatch  7.0.0 - 11.0.0
Severity: moderate
minimatch has potential denial of service via globparts amplification - https://github.com/advisories/GHSA-g3hv-75wg-m249
fix available via `npm audit fix`
node_modules/minimatch
  @eslint/config-array  0.23.0 - 0.23.5
  Depends on vulnerable versions of minimatch
  node_modules/@eslint/config-array
  eslint  10.0.0-alpha.0 - 10.14.0
  Depends on vulnerable versions of minimatch
  node_modules/eslint

nanoid  <3.3.18
Severity: high
nanoid: custom generators can loop indefinitely when size is zero - https://github.com/advisories/GHSA-2v37-7h3g-55p8
fix available via `npm audit fix`
node_modules/nanoid

re2js  2.2.0 - 2.8.6
Severity: high
RE2JS: Quadratic-time denial of service in re2js lookbehind matching - https://github.com/advisories/GHSA-gg6h-894w-4m9c
fix available via `npm audit fix`
node_modules/re2js

source-map-js  1.0.0 - 1.2.1
Severity: high
source-map-js allows event-loop denial of service through indexed source-map section offsets - https://github.com/advisories/GHSA-68fv-2mgg-jv7q
fix available via `npm audit fix`
node_modules/source-map-js

zod  <4.6.6
Severity: high
Zod can exhaust memory while validating oversized constrained collections - https://github.com/advisories/GHSA-mrhx-c7xc-m3w5
fix available via `npm audit fix`
node_modules/zod

12 vulnerabilities (3 moderate, 8 high, 1 critical)

To address issues that do not require attention, run:
  npm audit fix

To address all issues (including breaking changes), run:
  npm audit fix --force
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix functions audit --audit-level=high
# npm audit report

@fastify/busboy  <3.2.2
Severity: moderate
@fastify/busboy vulnerable to CRLF injection via multipart Content-Disposition filename and name - https://github.com/advisories/GHSA-gxm5-99cw-xjw9
fix available via `npm audit fix`
node_modules/@fastify/busboy

body-parser  <1.20.9
Severity: high
body-parser vulnerable to Denial of Service via trailing bytes after a compressed request body - https://github.com/advisories/GHSA-27r3-jxmh-p828
fix available via `npm audit fix`
node_modules/body-parser

proxy-addr  1.1.0 - 2.0.7
Severity: critical
proxy-addr vulnerable to IP spoofing via IPv4-mapped IPv6 trust subnet - https://github.com/advisories/GHSA-jqcg-44mw-7w3h
fix available via `npm audit fix`
node_modules/proxy-addr

qs  2.2.5 - 6.16.0
Severity: moderate
qs array-limit bypass via bracket-key comma parsing - https://github.com/advisories/GHSA-x5fp-wj9c-mxmx
qs: Denial of Service via Attacker Controlled isBuffer - https://github.com/advisories/GHSA-4mjr-xmp4-gh2g
qs : qs.stringify with arrayFormat 'comma' throws an uncaught TypeError on array elements carrying a non-callable own toString (DoS) - https://github.com/advisories/GHSA-6pq8-jhm2-2vcw
fix available via `npm audit fix`
node_modules/qs

4 vulnerabilities (2 moderate, 1 high, 1 critical)

To address all issues, run:
  npm audit fix
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix backend test

> times-the-calendar-backend@1.0.0 test
> node --test --test-concurrency=1 tests/*.test.js

✔ free web conversation uses shared quota, bounded history, and never reads Calendar (86.2325ms)
✔ free web conversation receives a bounded Activity Management snapshot only when supplied (18.4887ms)
✔ free web conversation keeps developer gate and quota-free product answers (15.4923ms)
✔ non-developers cannot invoke Gemini or load its Calendar context; templates still work (53.2871ms)
✔ knowledge answer is deterministic and skips Gemini quota (7.8642ms)
✔ product knowledge answers known and unknown questions without AI or Calendar access (56.1915ms)
✔ an explicitly approved bounded insight summary reaches AI context without report content (8.8627ms)
✔ calendar question reads a bounded context and returns a Gemini answer without any Calendar write (7.1907ms)
✔ Calendar read failures return distinct reauth and temporary error codes (12.7827ms)
✔ a complete explicit activity request skips AI quota and opens a reviewable draft (7.5888ms)
✔ a find-time request returns up to three reviewable drafts without using AI quota (7.5725ms)
✔ a plan-list request returns sequential drafts and keeps an unscheduled task visible (8.2565ms)
✔ a split-task request protects a 90-minute focus block with a 15-minute break (7.0698ms)
✔ valid Gemini result becomes a reviewable draft and never calls a Calendar writer (6.6971ms)
✔ malformed Gemini datetime is rejected and its claimed quota is released (69.9135ms)
✔ guided template drafts use the same overlap limit as typed AI drafts (7.0847ms)
✔ insight context keeps only bounded metrics for its matching report type (3.0122ms)
✔ period late-night sets missing time (24.3491ms)
✔ period dawn sets missing time (0.9367ms)
✔ period morning sets missing time (0.8382ms)
✔ period noon sets missing time (0.6719ms)
✔ period afternoon sets missing time (0.6715ms)
✔ period dusk sets missing time (0.4964ms)
✔ period evening sets missing time (0.438ms)
✔ period night sets missing time (0.5306ms)
✔ explicit start time wins over period (0.907ms)
✔ explicit datetime wins over period (0.6209ms)
✔ period does not change all-day midnight (0.4365ms)
✔ unknown tag falls back (0.4952ms)
✔ homework uses the one-hour default until a duration is supplied (0.5847ms)
✔ Thai breakfast gets morning tag and the one-hour default immediately (0.5597ms)
✔ Thai breakfast corrects an incorrect model period tag (0.6032ms)
✔ Thai breakfast replaces an arbitrary model time when user gave no clock time (0.4763ms)
✔ a generic morning activity uses the morning default, not breakfast time (0.4364ms)
✔ explicit clock time wins over an inferred situation tag (0.4782ms)
✔ Thai 16.00 is normalized as 16:00, not 04:00 (0.4992ms)
✔ Thai 16.00 supplies a missing start time (0.4066ms)
✔ 24:00 from an AI response becomes next-day midnight (0.4396ms)
✔ sleep defaults to seven hours when the person did not state a duration (0.4514ms)
✔ an explicit sleep duration overrides the seven-hour default (0.4666ms)
✔ a stated Thai period overrides an incorrect AI time and period tag (0.453ms)
✔ a latest activity intent replaces stale assumptions from an earlier unsaved proposal (0.5963ms)
✔ every timed activity gets an hour, 30-minute start, and duration tag (0.5361ms)
✔ a supplied hour tag supplies an empty start time when no period is stated (0.3808ms)
✔ hour tag rolls over cleanly at midnight (0.1529ms)
✔ one-calendar-day activity receives a single-day tag (0.4902ms)
✔ one all-day activity receives a single-day tag despite exclusive end (0.4969ms)
✔ an overnight activity receives a multi-day tag (0.4739ms)
✔ a long activity receives each crossed time-period tag (0.5477ms)
✔ start and duration tags use 30-minute frames without changing exact times (0.542ms)
✔ generic defaults today evening (0.6197ms)
✔ generic lasts one hour (0.4008ms)
✔ homework without a duration lasts one hour (0.3891ms)
✔ tomorrow Thai (0.3853ms)
✔ tomorrow English (0.8433ms)
✔ explicit date wins (0.4818ms)
✔ explicit time and duration (0.5129ms)
✔ overnight duration (0.6029ms)
✔ all day exclusive end (0.4003ms)
✔ unknown category cleared (0.3474ms)
✔ known category preserved (0.4375ms)
✔ tags deduplicated while retaining system time tags (0.3814ms)
✔ Gemini semantic analysis tags are retained alongside system tags (0.4098ms)
✔ assumptions are visible data (0.3332ms)
✔ missing title rejected (0.5514ms)
✔ invalid date rejected (0.3112ms)
✔ 24:00 rejected (0.2665ms)
✔ UTC output rejected (0.3305ms)
✔ end before start rejected (0.3537ms)
✔ oversized notes rejected (0.3587ms)
✔ recurrence rejected in single activity phase (0.3977ms)
✔ manual invalid all day rejected (0.3758ms)
✔ bad timezone rejected before AI call (0.2637ms)
✔ current text is removed when it is duplicated as newest history (0.3839ms)
✔ guided task accepts only the bounded edit mode (0.4756ms)
✔ incomplete AI result rejected (0.3547ms)
✔ a usable Gemini draft receives a local summary when reply is empty (0.6339ms)
✔ unclear title can request clarification (0.3669ms)
✔ third unclear turn requests manual title without inventing one (0.3021ms)
✔ a complete explicit request is promoted to an ActivityPopup draft even when Gemini asks for confirmation (0.528ms)
✔ guided flow keeps Gemini next-field question after earlier answers (0.6345ms)
✔ guided flow never returns a final draft before the guided summary step (0.3581ms)
✔ personal homework defaults apply only when timing is not explicit (0.4879ms)
✔ an explicit activity time and duration override personal defaults (0.4122ms)
✔ unrelated calendar overcrowding does not invalidate a free draft (1.713ms)
✔ a draft may share a time range with up to three activities when start times differ (0.3044ms)
✔ a draft sharing the exact start time with a timed activity is blocked and offers nearby alternatives (2.4964ms)
✔ an existing all-day event does not cause a same-start-time collision at midnight (0.238ms)
✔ a fourth overlapping activity is blocked and offers nearby alternatives (0.5562ms)
✔ all-day drafts are not evaluated as timed overlaps (0.1798ms)
✔ an existing all-day range counts toward a timed draft's overlap limit (0.3518ms)
✔ available windows are compact, daytime-only schedule hints (1.3252ms)
✔ today's available windows and alternatives do not point into the past (0.7064ms)
✔ find-time options fit the requested duration and date without overlaps (0.8172ms)
✔ web weather plan uses Google data and deterministic slots even without AI access (100.2593ms)
✔ web weather plan asks AI only with the verified compact weather context (15.6349ms)
✔ weather recheck never claims AI quota (10.5534ms)
✔ invalid web weather request does not call Google (9.9163ms)
✔ incomplete hourly data does not invent a recommended slot (11.247ms)
✔ missing forecast timestamp returns a controlled error (9.3873ms)
✔ Google lookup failure is reported without running the AI planner (7.5532ms)
✔ assistant preferences retain only explicit valid and inspectable values (1.748ms)
✔ a correction becomes a candidate only after two separate observations (0.3564ms)
✔ one save cannot artificially count the same preference correction twice (0.6352ms)
✔ Calendar 403 errors request reauth only for credential failures (0.9559ms)
✔ calendar questions detect common Thai planning intents (0.4536ms)
✔ factual Calendar questions are answered without an AI interpretation (20.9399ms)
✔ calendar question date ranges stay bounded and support past/current/next periods (1.3446ms)
[firestore-db] ยังไม่ได้ตั้งค่า Firebase Admin credentials — ระบบยืนยันตัวตนทำงานแบบ fail-closed (ปฏิเสธทุก token)
✔ Cozy Desk sleep logs CRUD isolates data per userId (145.3793ms)
✔ Cozy Desk character status and SSE assistant chat work with Gemini transport (20.9432ms)
[cozy-desk] /assistant/execute-task failed: Error: Resource has been exhausted (e.g. check quota).
    at generateContent (C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\tests\cozy-desk.test.js:210:21)
    at C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\routes\cozy-desk.js:1358:27
    at Layer.handle [as handle_request] (C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\node_modules\express\lib\router\layer.js:95:5)
    at next (C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\node_modules\express\lib\router\route.js:149:13)
    at C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\node_modules\express-rate-limit\dist\index.cjs:1058:7
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
    at async C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\node_modules\express-rate-limit\dist\index.cjs:878:5 {
  status: 429
}
✔ Cozy Desk enforces per-user AI rate limit, daily token quota, and skips fallback retry on 429 (123.1705ms)
✔ Cozy Desk Google AI Studio chat streams chunks and forwards model and thinkingLevel (8.9106ms)
✔ Cozy Desk sleep extraction uses Huawei Health as canonical standard and sets missing other-app fields to null (17.9556ms)
[cozy-desk] /sleep/extract primary attempt failed, retrying with fallback model: Expected property name or '}' in JSON at position 1 (line 1 column 2)
✔ Cozy Desk sleep extraction retries fallback on malformed JSON and returns 422 for non-sleep images (14.3906ms)
✔ Cozy Desk /sleep/extract handles real Huawei Health prototype (sporthealth-1) with awakeCount=0 and ต่ำ continuity (14.0688ms)
[cozy-desk] /sleep/extract primary attempt failed, retrying with fallback model: {"error":{"code":503,"message":"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.","status":"UNAVAILABLE"}}
[cozy-desk] /sleep/extract primary attempt failed, retrying with fallback model: {"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}
[cozy-desk] /sleep/extract failed: Error: {"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}
    at generateContent (C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\tests\cozy-desk.test.js:826:19)
    at C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\routes\cozy-desk.js:553:25
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5) {
  status: 503
}
✔ Cozy Desk /sleep/extract retries fallback on 503 high-demand spike and classifies persistent 503 as SERVICE_UNAVAILABLE (not API_KEY_INVALID) (14.6918ms)
✔ Cozy Desk /sleep/extract scans date first and skips full extraction when date already exists unless forceRescan is true (21.5324ms)
✔ Cozy Desk manual sleep record normalizes time range (22.00 - 06.00) without storing redundant duration fields (7.7875ms)
✔ cozy-desk: blocks Antigravity/AI Studio on public hosts and enforces Option A developer-only for Mina (122.9294ms)
✔ data lab export joins bounded Calendar data with safe activity metadata (71.9855ms)
✔ data lab export rejects missing, invalid, reversed, and oversized windows (0.6224ms)
✔ Firestore reset uses Pacific midnight during daylight saving time (1.2807ms)
✔ Firestore reset uses Pacific midnight during standard time (0.2089ms)
✔ resource exhaustion does not invent a daily read balance or reset time (0.2225ms)
✔ October incident shows the daily reset at 14:00 Bangkok, independently of retry cooldown (1.0404ms)
✔ daily reset follows DST transitions and advances after midnight Pacific (0.283ms)
✔ unchanged chat reads only metadata; changed revision loads bounded messages (3.4544ms)
✔ unchanged news uses supplied snapshot and performs no transaction or writes (1.1579ms)
✔ news watcher scans beyond 100 subscriptions and other instances skip the same interval (3.8282ms)
✔ mark-read skips history when the unread counter is zero (1.2403ms)
✔ news changed/deleted during search is not delivered or written (1.0119ms)
✔ repair marker survives process restarts; incomplete repairs remain retryable (4.2083ms)
✔ Developer API uses server header and preserves structured output settings (2.2665ms)
✔ legacy and invalid model aliases normalize to active Gemini models (0.6311ms)
✔ missing key fails before network; quota and errors are safe (1.7652ms)
✔ ordinary users cannot spend chat/draft quota even with legacy allowlist/local bypass (5.3152ms)
✔ only explicit developer UID receives access; global off still wins (23.7596ms)
[firestore-db] ยังไม่ได้ตั้งค่า Firebase Admin credentials — ระบบยืนยันตัวตนทำงานแบบ fail-closed (ปฏิเสธทุก token)
✔ Phase 1 / SEC-06: Telegram webhook fails closed when secret is unset, empty, or wrong (5.5414ms)
✔ Phase 1 / SEC-01: GET /api/telegram/status never overwrites another user's telegram-chat-owners mapping (2.9196ms)
✔ Phase 1 / SEC-05: Backend auth fails closed in production and by default without explicit local opt-in (1.4967ms)
[firestore-db] ยังไม่ได้ตั้งค่า Firebase Admin credentials — ระบบยืนยันตัวตนทำงานแบบ fail-closed (ปฏิเสธทุก token)
✔ Phase 2 / SEC-02: /characters/quota-config is blocked on public hosts and GEMINI_CHAT_ENABLED=false stops all Cozy Desk AI (165.2562ms)
[cozy-desk] /assistant/execute-task failed: Error: timeout exceeded
    at generateContent (C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\tests\phase2-financial-shield.test.js:154:25)
    at C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\routes\cozy-desk.js:1358:27
    at Layer.handle [as handle_request] (C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\node_modules\express\lib\router\layer.js:95:5)
    at next (C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\node_modules\express\lib\router\route.js:149:13)
    at C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\node_modules\express-rate-limit\dist\index.cjs:1058:7
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
    at async C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\node_modules\express-rate-limit\dist\index.cjs:878:5 {
  status: 504
}
✔ Phase 2 / SEC-03 & SEC-10: Prompt stuffing capped, maxOutputTokens always enforced, and TIMEOUT skips fallback retry (16.2404ms)
✔ Phase 2 / SEC-04: Google Weather API enforces Option A dev-only/kill-switch/quota and caches Telegram UI button clicks (48.0005ms)
[firestore-db] ยังไม่ได้ตั้งค่า Firebase Admin credentials — ระบบยืนยันตัวตนทำงานแบบ fail-closed (ปฏิเสธทุก token)
✔ SEC-08: malicious RRULE (INTERVAL=999999;UNTIL=99991231;BYDAY=XX) fails with 400 in < 10ms (64.4518ms)
✔ SEC-08: RRULE rejects invalid BYDAY, >5y span, lowercase bypass, duplicate RRULE, and RDATE; allows valid RRULE+EXDATE (1.0907ms)
✔ SEC-20: Calendar rejects dot/slash eventIds, allowlists query params & body fields (36.2935ms)
✔ SEC-20: Google Weather rejects dot-segment path traversal addresses before calling network (1.0922ms)
✔ SEC-12: prototype keys (toString, constructor, __proto__) rejected on assistant-preferences, ai-weather-plan, Telegram product & weather (242.3657ms)
✔ SEC-13: isValidFirestoreDocId and all routes reject /, ., .., and __reserved__ with 400 (545.3576ms)
✔ SEC-15: locked activities cannot be patched/deleted via Calendar, re-categorized/re-tagged, or indirectly unlinked by category delete (51.9803ms)
✔ SEC-19: batch chunking splits > 450 operations across multiple commits and reminders rejects invalid field types (8.9794ms)
✔ SEC-11: Telegram /start <token> rejects group chats, consumes atomically, and cleans old owner/chat/priority-news on relink (5.3248ms)
[firestore-db] ยังไม่ได้ตั้งค่า Firebase Admin credentials — ระบบยืนยันตัวตนทำงานแบบ fail-closed (ปฏิเสธทุก token)
[calendar-oauth] callback ล้มเหลว: ไม่พบหรือค่า FRONTEND_URL ไม่ถูกต้อง
[calendar-oauth] callback ล้มเหลว: OAuth state ถูกใช้งานไปแล้วหรือไม่ถูกต้อง
✔ Phase 4 / SEC-14: OAuth state nonce is single-use and rejects replay on second attempt (3.3494ms)
✔ Phase 4 / SEC-14: verifyState compares UTF-8 Buffer length and never throws RangeError on multi-byte signatures (0.7438ms)
✔ Phase 4 / SEC-14: calendar OAuth callback validates FRONTEND_URL, consumes single-use state, and blocks replay (5.3361ms)
✔ Phase 4 / SEC-14: getFreshAccessToken caches by expires_in, refreshes after expiry, and clears on disconnect (19.9419ms)
✔ Phase 4 / SEC-14: backend/index.js applies oauthCallbackLimiter to /oauth/google/calendar/callback (0.8011ms)
[firestore-db] ยังไม่ได้ตั้งค่า Firebase Admin credentials — ระบบยืนยันตัวตนทำงานแบบ fail-closed (ปฏิเสธทุก token)
✔ Phase 5 / SEC-17: production CORS rejects attacker.run.app, evilaistudio.google.com, webcontainer, and localhost; allows explicit FRONTEND_URL (71.7208ms)
✔ Phase 5 / SEC-17: security headers omit X-Powered-By and enforce nosniff, DENY, Referrer-Policy, COOP popup-safe, and HSTS (15.423ms)
✔ Phase 5 / SEC-17: isLocalhostRequest refuses production/hosted env and external X-Forwarded-For (0.9273ms)
✔ Phase 5 / SEC-17 & SEC-18: non-Firestore 'Quota exceeded' error does not trip circuit breaker; 5xx masks raw err.message (25.3506ms)
✔ Phase 5 / SEC-18: local dev without TELEGRAM_WEBHOOK_BASE_URL or RENDER_EXTERNAL_URL never triggers setWebhook (0.8039ms)
✔ Phase 5 / SEC-18: /myid omits internal env var and Render; functions/index.js omits reminder.title from logs (2.2932ms)
✔ Phase 5 / SEC-18: Google News XML parser disables entity expansion and enforces 1 MiB response cap (9.5176ms)
[firestore-db] ยังไม่ได้ตั้งค่า Firebase Admin credentials — ระบบยืนยันตัวตนทำงานแบบ fail-closed (ปฏิเสธทุก token)
✔ Phase 6: proactive Telegram admin quota alerts fire once per day per threshold (80% and 100%) without spamming (18.8586ms)
✔ Phase 6 / SEC-21: GitHub Actions workflows pin every action to a 40-char commit SHA, scope permissions, and run functions tests + npm audit (1.1648ms)
✔ Phase 6 / SEC-20 & SEC-21: Vite dev server defaults to localhost, firebase.json ignores test/secret files, functions targets Node 22, and unused google-auth-library is removed (1.3305ms)
✔ quota backoff retries only cleanup; successful webhook and menu stay complete (1.9892ms)
✔ transient startup failures retry with bounded backoff (0.5367ms)
✔ webhook registration succeeds independently of Firestore and menu cleanup (3.0095ms)
✔ enabling AI creates and pins a status panel with a disable button (5.2856ms)
✔ disabling AI edits and repins the same status panel (1.7232ms)
✔ a deleted panel is replaced, while a pin failure does not undo AI mode (1.8119ms)
[telegram] sendMessage: connection failed before sending; retrying once
[telegram] sendMessage: connection failed before sending; retrying once
✔ failed connection retries once with the same request; successful response is returned (3.1216ms)
✔ aggregate of failed connections retries; final error identifies operation without exposing token (1.6754ms)
✔ ambiguous socket failures or timeouts are never retried (0.5419ms)
✔ abort after sending and mixed aggregate failures are never retried (0.5878ms)
✔ HTTP errors are returned without resending requests (0.2679ms)
✔ caller cancellation prevents a retry and preserves the supplied signal (0.3571ms)
✔ legacy chat menu is removed so the current command menu becomes effective (6.4281ms)
✔ legacy cleanup reaches chats beyond the first page (7.107ms)
✔ failed cleanup propagates to its own retry task and leaves migration incomplete (2.992ms)
✔ registering the current menu does not access Firestore (2.2295ms)
[telegram] AI weather failed: test AI failure
[telegram] AI weather failed: quota unavailable
✔ today/tomorrow use local date across UTC midnight; zero and missing data stay distinct (26.8168ms)
✔ recommendations use complete continuous windows with non-overlapping alternatives and actual end times (22.2772ms)
✔ missing or adverse weather never produces a recommendation; every hour must pass (20.986ms)
✔ windows exclude elapsed hours, gaps, and laundry at night (2.6797ms)
✔ wind units are normalized and three-day reports ask for a day before ranking (10.1725ms)
✔ controller scopes location input to explicit replies; ordinary notes and locations are untouched (3.5084ms)
✔ forecast mode and questions request hourly data; AI receives location and forecast boundaries (7.3669ms)
✔ activity buttons refresh a full forecast and give the deterministic recommendation to AI (2.9333ms)
✔ favorites store user query, not weather or Google geocoded coordinates; selection and deletion work (3.4433ms)
✔ duration and activity choices reach AI, and criteria do not consume API quota (23.6995ms)
✔ expanded reports show more hours, split Telegram messages, and keep controls at the end (23.8545ms)
✔ AI failure returns real weather and releases claim; no rights still show real data (4.1162ms)
✔ private linked account required; cancel stops pending input (0.6963ms)
✔ GPS is accepted only for the place prompt; another command cancels pending input (1.7563ms)
✔ quota storage failure still produces the weather report (1.3675ms)
✔ Google hourly transport follows pagination, rejects invalid coordinates and ambiguous places, and hides keys (4.6446ms)
✔ reviewed answers match their exact questions and reference existing implementations (3.7438ms)
✔ every reachable general question has a deterministic backend answer (3.451ms)
✔ Telegram conversation composes Afterlight character, optional owner tone and open conversation requirements (2.6649ms)
✔ news generation receives the character without changing the report template and factual restrictions (1.4849ms)
✔ news reports cap a single report at 10 items and all-topics mode at 3 per topic (2.2233ms)
✔ breaking-news alerts omit the final summary and key-date section (0.2429ms)
ℹ tests 205
ℹ suites 0
ℹ pass 205
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 10997.6112
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix frontend test

> times-the-calendar-frontend@0.1.0 test
> node scripts/run-tests.mjs


[test] tests/integration/activity-collections.test.mjs
PASS: isolated Reminder data, tag OR/substring matching, recurring archives, delete/restore and source identity

[test] tests/integration/activity-phase1.test.mjs
PASS history: batch undo/redo, save failure, concurrent edits, duplicate save, cross-planner transfer
PASS archive: edit/delete while hydrating, failed-write retry, serialized PUT/DELETE, stale account response, cleanup
PASS week names: account switch and cancel editing
PASS Calendar/archive boundary: failed delete rollback, failed restore retention, unmounted session guard

[test] tests/integration/app-lifecycle.test.mjs
PASS App lifecycle: modal races, tag cancellation, mode persistence, account teardown, stale task guard
PASS Auth lifecycle: stale account status cannot overwrite active connection

[test] tests/integration/app-mode-boundaries.test.mjs
PASS: Reminder date range, stale responses, archive exclusion, edit refresh, retry and independent Auth/Activity errors

[test] tests/integration/cycle-data.test.mjs
PASS: Cycle fetch, archive filtering, range/account isolation, failure/retry, logout and unmount

[test] tests/integration/event-anchor-session.test.mjs
event anchor session tests passed

[test] tests/integration/loading-performance.test.mjs
PASS concurrent GETs: 2 callers → 1 request; fresh reads, mutation invalidation, account isolation and retry
PASS same-week navigation: 0 extra reads; stale week/account response rejected; summary burst → 1 request; explicit reload still fetches

[test] tests/integration/reminder-phase2.test.mjs
PASS: reminder actions retain routine stats, stopwatch accumulation, countdown restart and one-shot safeguards

[test] tests/integration/reminder-sync.test.mjs
PASS: cloud hydration, cache backup, explicit mutations, runtime isolation, ordered PUT/DELETE, remount, account change, and temporary warning recovery

[test] tests/integration/quota-polling.test.mjs
PASS: revision polling, single-flight, hidden-tab budget, retry backoff, account isolation, and reminder resume

[test] src/features/activity/lib/activity-modal-logic.test.mjs
PASS: Activity modal dates, all-day payload, overnight payload and repeat normalization

[test] src/features/activity/lib/activity-mutation-logic.test.mjs
PASS: Activity mutation overlap, same-start-time, copy naming, duplicate and timed/all-day move payloads

[test] src/features/activity/lib/activity-popup-logic.test.mjs
PASS: Activity popup formatting, back navigation and series warning threshold

[test] src/features/activity/services/activity-metadata-actions.test.mjs
PASS: Activity metadata actions update category state and recover failed lock writes

[test] src/features/activity/services/activity-calendar-actions.test.mjs
PASS: Activity calendar save ordering, overlap boundaries, and recurring occurrence metadata retention

[test] src/shared/i18n/i18n-catalog.test.mjs
PASS: i18n language parity, interpolation, fallback and locale data

[test] src/shared/lib/lonth-engine.test.mjs
✔ TIMES-CAL-001 Section 5: Exact 2026 Lonth specification (3.1775ms)
✔ TIMES-CAL-001 Section 6 & 7: Leap year 2024 (366 days) (1.7704ms)
✔ TIMES-CAL-001 Invariant: Every single day in year maps to exactly one Lonth without gap (2.6358ms)
✔ Date lookup and adjacent navigation (1.1556ms)
✔ Format Lonth readable range (0.3104ms)
✔ shiftYearWeek steps through partial boundary weeks without skipping week 53 or week 1 (1.0839ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 18.3349

[test] src/features/settings/lib/data-lab-export-window.test.mjs
✔ data lab export defaults to an explicit seven-day window (2.5541ms)
✔ data lab export accepts only bounded forward date windows (0.584ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 10.9107

[test] src/features/settings/lib/data-lab-insight-report.test.mjs
✔ recognizes each supported Data Lab report without importing activity detail (1.7762ms)
✔ rejects malformed or unsupported input (0.7219ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 10.0004

[test] src/features/activity/assistant/tests/activity-popup-handoff.test.mjs
✔ assistant draft hand-off opens ActivityPopup only for a complete ready draft (2.5169ms)
✔ incomplete or unready assistant output cannot reach ActivityPopup save flow (0.23ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 10.2527

[test] src/features/activity/assistant/tests/assistant-boundaries.test.mjs
✔ alternatives stay in the future and respect the candidate overlap limit (2.0648ms)
✔ unrelated overcrowding cannot block an empty candidate slot (0.2623ms)
✔ all-day assistant drafts are outside the timed overlap rule (0.177ms)
✔ same-start-time drafts are blocked even below the 3-overlap limit (0.3289ms)
✔ chat restore isolates accounts and never adopts ownerless legacy history (0.4963ms)
✔ chat restore keeps only supported tool card metadata (0.3488ms)
✔ preference learning observes supported corrections only (1.1467ms)
ℹ tests 7
ℹ suites 0
ℹ pass 7
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 13.4013

[test] src/features/activity/assistant/tests/assistant-source-label.test.mjs
✔ assistant labels distinguish AI from calendar and deterministic planning (0.83ms)
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 7.7825

[test] src/features/activity/assistant/tests/guided-activity-validation.test.mjs
✔ guided activity accepts a complete draft and rejects invalid rail edits before handoff (1.4805ms)
✔ rail marks each step complete from its own valid value (0.2228ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 9.2599

[test] src/features/activity/assistant/tests/validate-plan-draft.test.mjs
✔ edited plan drafts require a title and a real forward local-time range (2.1602ms)
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 9.1504

[test] src/features/activity/assistant/tests/weather-slot-validation.test.mjs
✔ weather slot recheck accepts only an unchanged recommendation (0.907ms)
✔ weather draft rechecks at save without AI and blocks changed forecasts or edited time (0.7481ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 9.9209

[test] src/features/reminder/hooks/reminder-timeline-export.test.mjs
✔ timeline filters, all-day exclusion, spans, zoom and viewport cleanup (17.2283ms)
✔ export uses fresh reminders and filters; resets busy state on success/failure (1.988ms)
✔ now-indicator aligns to exact real time across 60m, 15m, 5m, and 1m scales including visibility and programmatic scroll (6.2307ms)
✔ timeline snaps immediately to realtime after 2-hour sleep/background pause using DOM geometry and wake listeners (2.202ms)
ℹ tests 4
ℹ suites 0
ℹ pass 4
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 34.6901

[test] tests/integration/app-header-view-mode.test.mjs
PASS: AppHeader supports week, month, lonth view modes and editable week name in app-title-date

[test] tests/integration/phase4-client-security.test.mjs
PASS: Phase 4 client security — CSV formula neutralization, shared-device push cleanup, SW v12, Cozy OAuth minimization, and URL/DOM guards

[test] tests/integration/phase5-csp.test.mjs
PASS: Phase 5 CSP meta policy covers required app origins strictly without unsafe-inline/unsafe-eval scripts

[test] tests/integration/architecture-boundaries.test.mjs
PASS: Feature boundaries, zero cross-feature imports, standard folders, <=800 lines, zero circular imports & zero no-undef in cozy-desk, backend root hygiene, and domain single-source parity

[test] ผ่าน 30 ชุด
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix frontend run build

> times-the-calendar-frontend@0.1.0 build
> vite build

vite v6.4.6 building for production...
✓ 2001 modules transformed.
dist/index.html                              4.96 kB │ gzip:   1.84 kB
dist/assets/login-bento-bg-Cau6RITd.png  1,355.41 kB
dist/assets/index-CcgQvk8L.css             404.17 kB │ gzip:  69.08 kB
dist/assets/index.esm-B3dHgHCA.js           17.53 kB │ gzip:   4.67 kB
dist/assets/index.esm-Dzj99Ddj.js           19.49 kB │ gzip:   3.46 kB
dist/assets/index.esm-FtYOT5WT.js           33.62 kB │ gzip:   6.45 kB
dist/assets/index.esm-B0GMIj1D.js           39.89 kB │ gzip:   9.49 kB
dist/assets/CozyDeskApp-BaF6qU-x.js        741.22 kB │ gzip: 198.48 kB
dist/assets/index-SpZMA7cf.js              908.85 kB │ gzip: 253.55 kB

(!) Some chunks are larger than 500 kB after minification. Consider:
- Using dynamic import() to code-split the application
- Use build.rollupOptions.output.manualChunks to improve chunking: https://rollupjs.org/configuration-options/#output-manualchunks
- Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.
✓ built in 5.79s
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> node --test functions/domain.test.cjs functions/worker-schema.test.cjs
✔ frontend and Functions share the same scheduling implementations (9.6753ms)
✔ functions: current schema routes notifications to the correct user (13.1919ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 150.1149
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix backend audit fix

added 4 packages, removed 81 packages, changed 35 packages, and audited 220 packages in 26s

39 packages are looking for funding
  run `npm fund` for details

# npm audit report

qs  2.2.5 - 6.16.0
Severity: moderate
qs: Denial of Service via Attacker Controlled isBuffer - https://github.com/advisories/GHSA-4mjr-xmp4-gh2g
qs : qs.stringify with arrayFormat 'comma' throws an uncaught TypeError on array elements carrying a non-callable own toString (DoS) - https://github.com/advisories/GHSA-6pq8-jhm2-2vcw
fix available via `npm audit fix`
node_modules/qs
  express  4.10.0 - 4.22.2 || 5.0.0-alpha.1 - 5.0.1
  Depends on vulnerable versions of qs
  node_modules/express

2 moderate severity vulnerabilities

To address all issues, run:
  npm audit fix
npm warn allow-scripts 2 packages have install scripts not yet covered by allowScripts:
npm warn allow-scripts   @firebase/util@1.15.2 (install: (install scripts present))
npm warn allow-scripts   protobufjs@7.6.5 (install: (install scripts present))
npm warn allow-scripts
npm warn allow-scripts Run `npm approve-scripts --allow-scripts-pending` to review, or `npm approve-scripts <pkg>` to allow.
PS C:\Users\newwi\Desktop\a-times-the-calendar-main>
PS C:\Users\newwi\Desktop\a-times-the-calendar-main>
PS C:\Users\newwi\Desktop\a-times-the-calendar-main>
PS C:\Users\newwi\Desktop\a-times-the-calendar-main>
PS C:\Users\newwi\Desktop\a-times-the-calendar-main>
PS C:\Users\newwi\Desktop\a-times-the-calendar-main>
PS C:\Users\newwi\Desktop\a-times-the-calendar-main>
PS C:\Users\newwi\Desktop\a-times-the-calendar-main>
PS C:\Users\newwi\Desktop\a-times-the-calendar-main>
PS C:\Users\newwi\Desktop\a-times-the-calendar-main>
PS C:\Users\newwi\Desktop\a-times-the-calendar-main>
PS C:\Users\newwi\Desktop\a-times-the-calendar-main>
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix functions install firebase-functions@latest
npm warn EBADENGINE Unsupported engine {
npm warn EBADENGINE   package: undefined,
npm warn EBADENGINE   required: { node: '22' },
npm warn EBADENGINE   current: { node: 'v24.18.0', npm: '11.16.0' }
npm warn EBADENGINE }

added 2 packages, removed 13 packages, changed 30 packages, and audited 207 packages in 6s

52 packages are looking for funding
  run `npm fund` for details

1 moderate severity vulnerability

To address all issues, run:
  npm audit fix

Run `npm audit` for details.
npm warn allow-scripts 2 packages have install scripts not yet covered by allowScripts:
npm warn allow-scripts   @firebase/util@1.15.3 (install: (install scripts present))
npm warn allow-scripts   protobufjs@7.6.5 (install: (install scripts present))
npm warn allow-scripts
npm warn allow-scripts Run `npm approve-scripts --allow-scripts-pending` to review, or `npm approve-scripts <pkg>` to allow.
PS C:\Users\newwi\Desktop\a-times-the-calendar-main>
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix functions audit fix
npm warn EBADENGINE Unsupported engine {
npm warn EBADENGINE   package: undefined,
npm warn EBADENGINE   required: { node: '22' },
npm warn EBADENGINE   current: { node: 'v24.18.0', npm: '11.16.0' }
npm warn EBADENGINE }

changed 1 package, and audited 207 packages in 2s

52 packages are looking for funding
  run `npm fund` for details

found 0 vulnerabilities
npm warn allow-scripts 2 packages have install scripts not yet covered by allowScripts:
npm warn allow-scripts   @firebase/util@1.15.3 (install: (install scripts present))
npm warn allow-scripts   protobufjs@7.6.5 (install: (install scripts present))
npm warn allow-scripts
npm warn allow-scripts Run `npm approve-scripts --allow-scripts-pending` to review, or `npm approve-scripts <pkg>` to allow.
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix frontend install

added 2 packages, changed 1 package, and audited 243 packages in 5s

32 packages are looking for funding
  run `npm fund` for details

8 vulnerabilities (3 moderate, 4 high, 1 critical)

To address all issues, run:
  npm audit fix

Run `npm audit` for details.
npm warn allow-scripts 3 packages have install scripts not yet covered by allowScripts:
npm warn allow-scripts   @firebase/util@1.15.2 (install: (install scripts present))
npm warn allow-scripts   esbuild@0.25.12 (install: (install scripts present))
npm warn allow-scripts   protobufjs@7.6.5 (install: (install scripts present))
npm warn allow-scripts
npm warn allow-scripts Run `npm approve-scripts --allow-scripts-pending` to review, or `npm approve-scripts <pkg>` to allow.
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix frontend audit fix

added 1 package, changed 9 packages, and audited 244 packages in 8s

32 packages are looking for funding
  run `npm fund` for details

found 0 vulnerabilities
npm warn allow-scripts 3 packages have install scripts not yet covered by allowScripts:
npm warn allow-scripts   @firebase/util@1.15.2 (install: (install scripts present))
npm warn allow-scripts   esbuild@0.25.12 (install: (install scripts present))
npm warn allow-scripts   protobufjs@7.6.5 (install: (install scripts present))
npm warn allow-scripts
npm warn allow-scripts Run `npm approve-scripts --allow-scripts-pending` to review, or `npm approve-scripts <pkg>` to allow.
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix backend audit --audit-level=high
# npm audit report

qs  2.2.5 - 6.16.0
Severity: moderate
qs: Denial of Service via Attacker Controlled isBuffer - https://github.com/advisories/GHSA-4mjr-xmp4-gh2g
qs : qs.stringify with arrayFormat 'comma' throws an uncaught TypeError on array elements carrying a non-callable own toString (DoS) - https://github.com/advisories/GHSA-6pq8-jhm2-2vcw
fix available via `npm audit fix`
node_modules/qs
  express  4.10.0 - 4.22.2 || 5.0.0-alpha.1 - 5.0.1
  Depends on vulnerable versions of qs
  node_modules/express

2 moderate severity vulnerabilities

To address all issues, run:
  npm audit fix
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix frontend audit --audit-level=high
found 0 vulnerabilities
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix functions audit --audit-level=high
found 0 vulnerabilities
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix backend test

> times-the-calendar-backend@1.0.0 test
> node --test --test-concurrency=1 tests/*.test.js

✔ free web conversation uses shared quota, bounded history, and never reads Calendar (112.7734ms)
✔ free web conversation receives a bounded Activity Management snapshot only when supplied (14.392ms)
✔ free web conversation keeps developer gate and quota-free product answers (14.1022ms)
✔ non-developers cannot invoke Gemini or load its Calendar context; templates still work (108.5043ms)
✔ knowledge answer is deterministic and skips Gemini quota (7.5879ms)
✔ product knowledge answers known and unknown questions without AI or Calendar access (54.261ms)
✔ an explicitly approved bounded insight summary reaches AI context without report content (8.2967ms)
✔ calendar question reads a bounded context and returns a Gemini answer without any Calendar write (8.4392ms)
✔ Calendar read failures return distinct reauth and temporary error codes (14.5195ms)
✔ a complete explicit activity request skips AI quota and opens a reviewable draft (8.6394ms)
✔ a find-time request returns up to three reviewable drafts without using AI quota (7.295ms)
✔ a plan-list request returns sequential drafts and keeps an unscheduled task visible (8.0145ms)
✔ a split-task request protects a 90-minute focus block with a 15-minute break (10.7768ms)
✔ valid Gemini result becomes a reviewable draft and never calls a Calendar writer (7.0101ms)
✔ malformed Gemini datetime is rejected and its claimed quota is released (78.5273ms)
✔ guided template drafts use the same overlap limit as typed AI drafts (8.2987ms)
✔ insight context keeps only bounded metrics for its matching report type (2.9109ms)
✔ period late-night sets missing time (22.2525ms)
✔ period dawn sets missing time (0.8708ms)
✔ period morning sets missing time (0.5183ms)
✔ period noon sets missing time (0.6353ms)
✔ period afternoon sets missing time (0.579ms)
✔ period dusk sets missing time (0.4393ms)
✔ period evening sets missing time (0.3804ms)
✔ period night sets missing time (0.4998ms)
✔ explicit start time wins over period (0.7989ms)
✔ explicit datetime wins over period (0.5828ms)
✔ period does not change all-day midnight (0.4765ms)
✔ unknown tag falls back (0.5992ms)
✔ homework uses the one-hour default until a duration is supplied (0.5575ms)
✔ Thai breakfast gets morning tag and the one-hour default immediately (0.457ms)
✔ Thai breakfast corrects an incorrect model period tag (0.3848ms)
✔ Thai breakfast replaces an arbitrary model time when user gave no clock time (0.4329ms)
✔ a generic morning activity uses the morning default, not breakfast time (0.3642ms)
✔ explicit clock time wins over an inferred situation tag (0.4343ms)
✔ Thai 16.00 is normalized as 16:00, not 04:00 (0.4386ms)
✔ Thai 16.00 supplies a missing start time (0.3846ms)
✔ 24:00 from an AI response becomes next-day midnight (0.358ms)
✔ sleep defaults to seven hours when the person did not state a duration (0.4101ms)
✔ an explicit sleep duration overrides the seven-hour default (0.4081ms)
✔ a stated Thai period overrides an incorrect AI time and period tag (0.3883ms)
✔ a latest activity intent replaces stale assumptions from an earlier unsaved proposal (0.5041ms)
✔ every timed activity gets an hour, 30-minute start, and duration tag (0.5252ms)
✔ a supplied hour tag supplies an empty start time when no period is stated (0.3607ms)
✔ hour tag rolls over cleanly at midnight (0.1353ms)
✔ one-calendar-day activity receives a single-day tag (0.391ms)
✔ one all-day activity receives a single-day tag despite exclusive end (0.4281ms)
✔ an overnight activity receives a multi-day tag (0.3992ms)
✔ a long activity receives each crossed time-period tag (0.5408ms)
✔ start and duration tags use 30-minute frames without changing exact times (1.3372ms)
✔ generic defaults today evening (0.5259ms)
✔ generic lasts one hour (0.3479ms)
✔ homework without a duration lasts one hour (0.3464ms)
✔ tomorrow Thai (0.3626ms)
✔ tomorrow English (0.7518ms)
✔ explicit date wins (0.4279ms)
✔ explicit time and duration (0.4761ms)
✔ overnight duration (0.5216ms)
✔ all day exclusive end (0.3608ms)
✔ unknown category cleared (0.3257ms)
✔ known category preserved (0.2856ms)
✔ tags deduplicated while retaining system time tags (0.3047ms)
✔ Gemini semantic analysis tags are retained alongside system tags (0.3291ms)
✔ assumptions are visible data (0.2618ms)
✔ missing title rejected (1.6479ms)
✔ invalid date rejected (0.3259ms)
✔ 24:00 rejected (0.2913ms)
✔ UTC output rejected (0.2815ms)
✔ end before start rejected (0.3241ms)
✔ oversized notes rejected (0.3318ms)
✔ recurrence rejected in single activity phase (0.3289ms)
✔ manual invalid all day rejected (0.3466ms)
✔ bad timezone rejected before AI call (0.2139ms)
✔ current text is removed when it is duplicated as newest history (0.297ms)
✔ guided task accepts only the bounded edit mode (0.3805ms)
✔ incomplete AI result rejected (0.3434ms)
✔ a usable Gemini draft receives a local summary when reply is empty (0.5945ms)
✔ unclear title can request clarification (0.3553ms)
✔ third unclear turn requests manual title without inventing one (0.3662ms)
✔ a complete explicit request is promoted to an ActivityPopup draft even when Gemini asks for confirmation (0.5043ms)
✔ guided flow keeps Gemini next-field question after earlier answers (0.5565ms)
✔ guided flow never returns a final draft before the guided summary step (0.3332ms)
✔ personal homework defaults apply only when timing is not explicit (0.4957ms)
✔ an explicit activity time and duration override personal defaults (0.375ms)
✔ unrelated calendar overcrowding does not invalidate a free draft (1.6825ms)
✔ a draft may share a time range with up to three activities when start times differ (0.2684ms)
✔ a draft sharing the exact start time with a timed activity is blocked and offers nearby alternatives (2.3762ms)
✔ an existing all-day event does not cause a same-start-time collision at midnight (0.2155ms)
✔ a fourth overlapping activity is blocked and offers nearby alternatives (0.5557ms)
✔ all-day drafts are not evaluated as timed overlaps (0.1713ms)
✔ an existing all-day range counts toward a timed draft's overlap limit (0.3238ms)
✔ available windows are compact, daytime-only schedule hints (1.1339ms)
✔ today's available windows and alternatives do not point into the past (0.6297ms)
✔ find-time options fit the requested duration and date without overlaps (0.6042ms)
✔ web weather plan uses Google data and deterministic slots even without AI access (105.7439ms)
✔ web weather plan asks AI only with the verified compact weather context (14.8909ms)
✔ weather recheck never claims AI quota (12.5628ms)
✔ invalid web weather request does not call Google (8.6785ms)
✔ incomplete hourly data does not invent a recommended slot (11.4435ms)
✔ missing forecast timestamp returns a controlled error (8.5762ms)
✔ Google lookup failure is reported without running the AI planner (9.2999ms)
✔ assistant preferences retain only explicit valid and inspectable values (1.7552ms)
✔ a correction becomes a candidate only after two separate observations (0.3738ms)
✔ one save cannot artificially count the same preference correction twice (0.6529ms)
✔ Calendar 403 errors request reauth only for credential failures (1.6667ms)
✔ calendar questions detect common Thai planning intents (0.6979ms)
✔ factual Calendar questions are answered without an AI interpretation (25.3044ms)
✔ calendar question date ranges stay bounded and support past/current/next periods (1.464ms)
[firestore-db] ยังไม่ได้ตั้งค่า Firebase Admin credentials — ระบบยืนยันตัวตนทำงานแบบ fail-closed (ปฏิเสธทุก token)
✔ Cozy Desk sleep logs CRUD isolates data per userId (136.9213ms)
✔ Cozy Desk character status and SSE assistant chat work with Gemini transport (19.107ms)
[cozy-desk] /assistant/execute-task failed: Error: Resource has been exhausted (e.g. check quota).
    at generateContent (C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\tests\cozy-desk.test.js:210:21)
    at C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\routes\cozy-desk.js:1358:27
    at Layer.handle [as handle_request] (C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\node_modules\express\lib\router\layer.js:95:5)
    at next (C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\node_modules\express\lib\router\route.js:149:13)
    at C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\node_modules\express-rate-limit\dist\index.cjs:1058:7
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
    at async C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\node_modules\express-rate-limit\dist\index.cjs:878:5 {
  status: 429
}
✔ Cozy Desk enforces per-user AI rate limit, daily token quota, and skips fallback retry on 429 (132.3293ms)
✔ Cozy Desk Google AI Studio chat streams chunks and forwards model and thinkingLevel (11.1565ms)
✔ Cozy Desk sleep extraction uses Huawei Health as canonical standard and sets missing other-app fields to null (17.8132ms)
[cozy-desk] /sleep/extract primary attempt failed, retrying with fallback model: Expected property name or '}' in JSON at position 1 (line 1 column 2)
✔ Cozy Desk sleep extraction retries fallback on malformed JSON and returns 422 for non-sleep images (14.6419ms)
✔ Cozy Desk /sleep/extract handles real Huawei Health prototype (sporthealth-1) with awakeCount=0 and ต่ำ continuity (14.7727ms)
[cozy-desk] /sleep/extract primary attempt failed, retrying with fallback model: {"error":{"code":503,"message":"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.","status":"UNAVAILABLE"}}
[cozy-desk] /sleep/extract primary attempt failed, retrying with fallback model: {"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}
[cozy-desk] /sleep/extract failed: Error: {"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}
    at generateContent (C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\tests\cozy-desk.test.js:826:19)
    at C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\routes\cozy-desk.js:553:25
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5) {
  status: 503
}
✔ Cozy Desk /sleep/extract retries fallback on 503 high-demand spike and classifies persistent 503 as SERVICE_UNAVAILABLE (not API_KEY_INVALID) (18.7145ms)
✔ Cozy Desk /sleep/extract scans date first and skips full extraction when date already exists unless forceRescan is true (11.5157ms)
✔ Cozy Desk manual sleep record normalizes time range (22.00 - 06.00) without storing redundant duration fields (8.0619ms)
✔ cozy-desk: blocks Antigravity/AI Studio on public hosts and enforces Option A developer-only for Mina (124.1529ms)
✔ data lab export joins bounded Calendar data with safe activity metadata (70.9666ms)
✔ data lab export rejects missing, invalid, reversed, and oversized windows (0.4269ms)
✔ Firestore reset uses Pacific midnight during daylight saving time (2.0064ms)
✔ Firestore reset uses Pacific midnight during standard time (0.3824ms)
✔ resource exhaustion does not invent a daily read balance or reset time (0.4041ms)
✔ October incident shows the daily reset at 14:00 Bangkok, independently of retry cooldown (1.6273ms)
✔ daily reset follows DST transitions and advances after midnight Pacific (0.5212ms)
✔ unchanged chat reads only metadata; changed revision loads bounded messages (3.4861ms)
✔ unchanged news uses supplied snapshot and performs no transaction or writes (1.9678ms)
✔ news watcher scans beyond 100 subscriptions and other instances skip the same interval (4.9941ms)
✔ mark-read skips history when the unread counter is zero (1.3689ms)
✔ news changed/deleted during search is not delivered or written (1.2651ms)
✔ repair marker survives process restarts; incomplete repairs remain retryable (4.954ms)
✔ Developer API uses server header and preserves structured output settings (2.328ms)
✔ legacy and invalid model aliases normalize to active Gemini models (0.4858ms)
✔ missing key fails before network; quota and errors are safe (0.9614ms)
✔ ordinary users cannot spend chat/draft quota even with legacy allowlist/local bypass (5.382ms)
✔ only explicit developer UID receives access; global off still wins (23.5052ms)
[firestore-db] ยังไม่ได้ตั้งค่า Firebase Admin credentials — ระบบยืนยันตัวตนทำงานแบบ fail-closed (ปฏิเสธทุก token)
✔ Phase 1 / SEC-06: Telegram webhook fails closed when secret is unset, empty, or wrong (6.5262ms)
✔ Phase 1 / SEC-01: GET /api/telegram/status never overwrites another user's telegram-chat-owners mapping (3.6542ms)
✔ Phase 1 / SEC-05: Backend auth fails closed in production and by default without explicit local opt-in (1.3411ms)
[firestore-db] ยังไม่ได้ตั้งค่า Firebase Admin credentials — ระบบยืนยันตัวตนทำงานแบบ fail-closed (ปฏิเสธทุก token)
✔ Phase 2 / SEC-02: /characters/quota-config is blocked on public hosts and GEMINI_CHAT_ENABLED=false stops all Cozy Desk AI (157.6966ms)
[cozy-desk] /assistant/execute-task failed: Error: timeout exceeded
    at generateContent (C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\tests\phase2-financial-shield.test.js:154:25)
    at C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\routes\cozy-desk.js:1358:27
    at Layer.handle [as handle_request] (C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\node_modules\express\lib\router\layer.js:95:5)
    at next (C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\node_modules\express\lib\router\route.js:149:13)
    at C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\node_modules\express-rate-limit\dist\index.cjs:1058:7
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
    at async C:\Users\newwi\Desktop\a-times-the-calendar-main\backend\node_modules\express-rate-limit\dist\index.cjs:878:5 {
  status: 504
}
✔ Phase 2 / SEC-03 & SEC-10: Prompt stuffing capped, maxOutputTokens always enforced, and TIMEOUT skips fallback retry (17.126ms)
✔ Phase 2 / SEC-04: Google Weather API enforces Option A dev-only/kill-switch/quota and caches Telegram UI button clicks (46.2187ms)
[firestore-db] ยังไม่ได้ตั้งค่า Firebase Admin credentials — ระบบยืนยันตัวตนทำงานแบบ fail-closed (ปฏิเสธทุก token)
✔ SEC-08: malicious RRULE (INTERVAL=999999;UNTIL=99991231;BYDAY=XX) fails with 400 in < 10ms (66.0354ms)
✔ SEC-08: RRULE rejects invalid BYDAY, >5y span, lowercase bypass, duplicate RRULE, and RDATE; allows valid RRULE+EXDATE (1.0988ms)
✔ SEC-20: Calendar rejects dot/slash eventIds, allowlists query params & body fields (36.037ms)
✔ SEC-20: Google Weather rejects dot-segment path traversal addresses before calling network (1.0417ms)
✔ SEC-12: prototype keys (toString, constructor, __proto__) rejected on assistant-preferences, ai-weather-plan, Telegram product & weather (183.4327ms)
✔ SEC-13: isValidFirestoreDocId and all routes reject /, ., .., and __reserved__ with 400 (555.8383ms)
✔ SEC-15: locked activities cannot be patched/deleted via Calendar, re-categorized/re-tagged, or indirectly unlinked by category delete (65.4826ms)
✔ SEC-19: batch chunking splits > 450 operations across multiple commits and reminders rejects invalid field types (15.5865ms)
✔ SEC-11: Telegram /start <token> rejects group chats, consumes atomically, and cleans old owner/chat/priority-news on relink (9.4846ms)
[firestore-db] ยังไม่ได้ตั้งค่า Firebase Admin credentials — ระบบยืนยันตัวตนทำงานแบบ fail-closed (ปฏิเสธทุก token)
[calendar-oauth] callback ล้มเหลว: ไม่พบหรือค่า FRONTEND_URL ไม่ถูกต้อง
[calendar-oauth] callback ล้มเหลว: OAuth state ถูกใช้งานไปแล้วหรือไม่ถูกต้อง
✔ Phase 4 / SEC-14: OAuth state nonce is single-use and rejects replay on second attempt (5.3883ms)
✔ Phase 4 / SEC-14: verifyState compares UTF-8 Buffer length and never throws RangeError on multi-byte signatures (0.6977ms)
✔ Phase 4 / SEC-14: calendar OAuth callback validates FRONTEND_URL, consumes single-use state, and blocks replay (6.2826ms)
✔ Phase 4 / SEC-14: getFreshAccessToken caches by expires_in, refreshes after expiry, and clears on disconnect (20.1178ms)
✔ Phase 4 / SEC-14: backend/index.js applies oauthCallbackLimiter to /oauth/google/calendar/callback (0.8659ms)
[firestore-db] ยังไม่ได้ตั้งค่า Firebase Admin credentials — ระบบยืนยันตัวตนทำงานแบบ fail-closed (ปฏิเสธทุก token)
✔ Phase 5 / SEC-17: production CORS rejects attacker.run.app, evilaistudio.google.com, webcontainer, and localhost; allows explicit FRONTEND_URL (62.3498ms)
✔ Phase 5 / SEC-17: security headers omit X-Powered-By and enforce nosniff, DENY, Referrer-Policy, COOP popup-safe, and HSTS (15.024ms)
✔ Phase 5 / SEC-17: isLocalhostRequest refuses production/hosted env and external X-Forwarded-For (0.8211ms)
✔ Phase 5 / SEC-17 & SEC-18: non-Firestore 'Quota exceeded' error does not trip circuit breaker; 5xx masks raw err.message (18.7495ms)
✔ Phase 5 / SEC-18: local dev without TELEGRAM_WEBHOOK_BASE_URL or RENDER_EXTERNAL_URL never triggers setWebhook (0.8622ms)
✔ Phase 5 / SEC-18: /myid omits internal env var and Render; functions/index.js omits reminder.title from logs (3.4096ms)
✔ Phase 5 / SEC-18: Google News XML parser disables entity expansion and enforces 1 MiB response cap (10.5533ms)
[firestore-db] ยังไม่ได้ตั้งค่า Firebase Admin credentials — ระบบยืนยันตัวตนทำงานแบบ fail-closed (ปฏิเสธทุก token)
✔ Phase 6: proactive Telegram admin quota alerts fire once per day per threshold (80% and 100%) without spamming (19.905ms)
✔ Phase 6 / SEC-21: GitHub Actions workflows pin every action to a 40-char commit SHA, scope permissions, and run functions tests + npm audit (1.2201ms)
✔ Phase 6 / SEC-20 & SEC-21: Vite dev server defaults to localhost, firebase.json ignores test/secret files, functions targets Node 22, and unused google-auth-library is removed (1.2643ms)
✔ quota backoff retries only cleanup; successful webhook and menu stay complete (2.052ms)
✔ transient startup failures retry with bounded backoff (0.5456ms)
✔ webhook registration succeeds independently of Firestore and menu cleanup (2.9901ms)
✔ enabling AI creates and pins a status panel with a disable button (5.7078ms)
✔ disabling AI edits and repins the same status panel (1.788ms)
✔ a deleted panel is replaced, while a pin failure does not undo AI mode (1.7215ms)
[telegram] sendMessage: connection failed before sending; retrying once
[telegram] sendMessage: connection failed before sending; retrying once
✔ failed connection retries once with the same request; successful response is returned (3.1898ms)
✔ aggregate of failed connections retries; final error identifies operation without exposing token (1.5452ms)
✔ ambiguous socket failures or timeouts are never retried (0.5111ms)
✔ abort after sending and mixed aggregate failures are never retried (0.6209ms)
✔ HTTP errors are returned without resending requests (0.2767ms)
✔ caller cancellation prevents a retry and preserves the supplied signal (0.3685ms)
✔ legacy chat menu is removed so the current command menu becomes effective (6.6069ms)
✔ legacy cleanup reaches chats beyond the first page (7.0861ms)
✔ failed cleanup propagates to its own retry task and leaves migration incomplete (2.8657ms)
✔ registering the current menu does not access Firestore (2.2267ms)
[telegram] AI weather failed: test AI failure
[telegram] AI weather failed: quota unavailable
✔ today/tomorrow use local date across UTC midnight; zero and missing data stay distinct (26.8941ms)
✔ recommendations use complete continuous windows with non-overlapping alternatives and actual end times (22.3833ms)
✔ missing or adverse weather never produces a recommendation; every hour must pass (21.5937ms)
✔ windows exclude elapsed hours, gaps, and laundry at night (2.609ms)
✔ wind units are normalized and three-day reports ask for a day before ranking (9.9261ms)
✔ controller scopes location input to explicit replies; ordinary notes and locations are untouched (3.492ms)
✔ forecast mode and questions request hourly data; AI receives location and forecast boundaries (3.7984ms)
✔ activity buttons refresh a full forecast and give the deterministic recommendation to AI (2.6843ms)
✔ favorites store user query, not weather or Google geocoded coordinates; selection and deletion work (3.4704ms)
✔ duration and activity choices reach AI, and criteria do not consume API quota (28.1893ms)
✔ expanded reports show more hours, split Telegram messages, and keep controls at the end (23.7073ms)
✔ AI failure returns real weather and releases claim; no rights still show real data (3.6782ms)
✔ private linked account required; cancel stops pending input (0.7023ms)
✔ GPS is accepted only for the place prompt; another command cancels pending input (1.4234ms)
✔ quota storage failure still produces the weather report (1.3426ms)
✔ Google hourly transport follows pagination, rejects invalid coordinates and ambiguous places, and hides keys (5.433ms)
✔ reviewed answers match their exact questions and reference existing implementations (3.1409ms)
✔ every reachable general question has a deterministic backend answer (3.4029ms)
✔ Telegram conversation composes Afterlight character, optional owner tone and open conversation requirements (1.8552ms)
✔ news generation receives the character without changing the report template and factual restrictions (1.4139ms)
✔ news reports cap a single report at 10 items and all-topics mode at 3 per topic (2.0242ms)
✔ breaking-news alerts omit the final summary and key-date section (0.2137ms)
ℹ tests 205
ℹ suites 0
ℹ pass 205
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 11368.1112
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix frontend test

> times-the-calendar-frontend@0.1.0 test
> node scripts/run-tests.mjs


[test] tests/integration/activity-collections.test.mjs
PASS: isolated Reminder data, tag OR/substring matching, recurring archives, delete/restore and source identity

[test] tests/integration/activity-phase1.test.mjs
PASS history: batch undo/redo, save failure, concurrent edits, duplicate save, cross-planner transfer
PASS archive: edit/delete while hydrating, failed-write retry, serialized PUT/DELETE, stale account response, cleanup
PASS week names: account switch and cancel editing
PASS Calendar/archive boundary: failed delete rollback, failed restore retention, unmounted session guard

[test] tests/integration/app-lifecycle.test.mjs
PASS App lifecycle: modal races, tag cancellation, mode persistence, account teardown, stale task guard
PASS Auth lifecycle: stale account status cannot overwrite active connection

[test] tests/integration/app-mode-boundaries.test.mjs
PASS: Reminder date range, stale responses, archive exclusion, edit refresh, retry and independent Auth/Activity errors

[test] tests/integration/cycle-data.test.mjs
PASS: Cycle fetch, archive filtering, range/account isolation, failure/retry, logout and unmount

[test] tests/integration/event-anchor-session.test.mjs
event anchor session tests passed

[test] tests/integration/loading-performance.test.mjs
PASS concurrent GETs: 2 callers → 1 request; fresh reads, mutation invalidation, account isolation and retry
PASS same-week navigation: 0 extra reads; stale week/account response rejected; summary burst → 1 request; explicit reload still fetches

[test] tests/integration/reminder-phase2.test.mjs
PASS: reminder actions retain routine stats, stopwatch accumulation, countdown restart and one-shot safeguards

[test] tests/integration/reminder-sync.test.mjs
PASS: cloud hydration, cache backup, explicit mutations, runtime isolation, ordered PUT/DELETE, remount, account change, and temporary warning recovery

[test] tests/integration/quota-polling.test.mjs
PASS: revision polling, single-flight, hidden-tab budget, retry backoff, account isolation, and reminder resume

[test] src/features/activity/lib/activity-modal-logic.test.mjs
PASS: Activity modal dates, all-day payload, overnight payload and repeat normalization

[test] src/features/activity/lib/activity-mutation-logic.test.mjs
PASS: Activity mutation overlap, same-start-time, copy naming, duplicate and timed/all-day move payloads

[test] src/features/activity/lib/activity-popup-logic.test.mjs
PASS: Activity popup formatting, back navigation and series warning threshold

[test] src/features/activity/services/activity-metadata-actions.test.mjs
PASS: Activity metadata actions update category state and recover failed lock writes

[test] src/features/activity/services/activity-calendar-actions.test.mjs
PASS: Activity calendar save ordering, overlap boundaries, and recurring occurrence metadata retention

[test] src/shared/i18n/i18n-catalog.test.mjs
PASS: i18n language parity, interpolation, fallback and locale data

[test] src/shared/lib/lonth-engine.test.mjs
✔ TIMES-CAL-001 Section 5: Exact 2026 Lonth specification (2.7278ms)
✔ TIMES-CAL-001 Section 6 & 7: Leap year 2024 (366 days) (1.866ms)
✔ TIMES-CAL-001 Invariant: Every single day in year maps to exactly one Lonth without gap (2.7544ms)
✔ Date lookup and adjacent navigation (1.1637ms)
✔ Format Lonth readable range (0.3139ms)
✔ shiftYearWeek steps through partial boundary weeks without skipping week 53 or week 1 (1.0676ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 18.338

[test] src/features/settings/lib/data-lab-export-window.test.mjs
✔ data lab export defaults to an explicit seven-day window (2.8797ms)
✔ data lab export accepts only bounded forward date windows (0.5738ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 10.7368

[test] src/features/settings/lib/data-lab-insight-report.test.mjs
✔ recognizes each supported Data Lab report without importing activity detail (1.7619ms)
✔ rejects malformed or unsupported input (0.6565ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 10.4314

[test] src/features/activity/assistant/tests/activity-popup-handoff.test.mjs
✔ assistant draft hand-off opens ActivityPopup only for a complete ready draft (2.5639ms)
✔ incomplete or unready assistant output cannot reach ActivityPopup save flow (0.2472ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 10.3182

[test] src/features/activity/assistant/tests/assistant-boundaries.test.mjs
✔ alternatives stay in the future and respect the candidate overlap limit (2.9009ms)
✔ unrelated overcrowding cannot block an empty candidate slot (0.2145ms)
✔ all-day assistant drafts are outside the timed overlap rule (0.1601ms)
✔ same-start-time drafts are blocked even below the 3-overlap limit (0.3528ms)
✔ chat restore isolates accounts and never adopts ownerless legacy history (0.4649ms)
✔ chat restore keeps only supported tool card metadata (0.3494ms)
✔ preference learning observes supported corrections only (1.0785ms)
ℹ tests 7
ℹ suites 0
ℹ pass 7
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 13.2449

[test] src/features/activity/assistant/tests/assistant-source-label.test.mjs
✔ assistant labels distinguish AI from calendar and deterministic planning (0.9097ms)
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 8.0594

[test] src/features/activity/assistant/tests/guided-activity-validation.test.mjs
✔ guided activity accepts a complete draft and rejects invalid rail edits before handoff (1.3078ms)
✔ rail marks each step complete from its own valid value (0.2032ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 8.9861

[test] src/features/activity/assistant/tests/validate-plan-draft.test.mjs
✔ edited plan drafts require a title and a real forward local-time range (2.134ms)
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 9.1917

[test] src/features/activity/assistant/tests/weather-slot-validation.test.mjs
✔ weather slot recheck accepts only an unchanged recommendation (0.9296ms)
✔ weather draft rechecks at save without AI and blocks changed forecasts or edited time (0.7927ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 9.1574

[test] src/features/reminder/hooks/reminder-timeline-export.test.mjs
✔ timeline filters, all-day exclusion, spans, zoom and viewport cleanup (17.8821ms)
✔ export uses fresh reminders and filters; resets busy state on success/failure (2.0036ms)
✔ now-indicator aligns to exact real time across 60m, 15m, 5m, and 1m scales including visibility and programmatic scroll (6.27ms)
✔ timeline snaps immediately to realtime after 2-hour sleep/background pause using DOM geometry and wake listeners (2.1559ms)
ℹ tests 4
ℹ suites 0
ℹ pass 4
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 35.418

[test] tests/integration/app-header-view-mode.test.mjs
PASS: AppHeader supports week, month, lonth view modes and editable week name in app-title-date

[test] tests/integration/phase4-client-security.test.mjs
PASS: Phase 4 client security — CSV formula neutralization, shared-device push cleanup, SW v12, Cozy OAuth minimization, and URL/DOM guards

[test] tests/integration/phase5-csp.test.mjs
PASS: Phase 5 CSP meta policy covers required app origins strictly without unsafe-inline/unsafe-eval scripts

[test] tests/integration/architecture-boundaries.test.mjs
PASS: Feature boundaries, zero cross-feature imports, standard folders, <=800 lines, zero circular imports & zero no-undef in cozy-desk, backend root hygiene, and domain single-source parity

[test] ผ่าน 30 ชุด
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> npm --prefix frontend run build

> times-the-calendar-frontend@0.1.0 build
> vite build

vite v6.4.6 building for production...
✓ 2001 modules transformed.
dist/index.html                              4.96 kB │ gzip:   1.84 kB
dist/assets/login-bento-bg-Cau6RITd.png  1,355.41 kB
dist/assets/index-CcgQvk8L.css             404.17 kB │ gzip:  69.08 kB
dist/assets/index.esm-B3dHgHCA.js           17.53 kB │ gzip:   4.67 kB
dist/assets/index.esm-Dzj99Ddj.js           19.49 kB │ gzip:   3.46 kB
dist/assets/index.esm-FtYOT5WT.js           33.62 kB │ gzip:   6.45 kB
dist/assets/index.esm-B0GMIj1D.js           39.89 kB │ gzip:   9.49 kB
dist/assets/CozyDeskApp-BaF6qU-x.js        741.22 kB │ gzip: 198.48 kB
dist/assets/index-SpZMA7cf.js              908.85 kB │ gzip: 253.55 kB

(!) Some chunks are larger than 500 kB after minification. Consider:
- Using dynamic import() to code-split the application
- Use build.rollupOptions.output.manualChunks to improve chunking: https://rollupjs.org/configuration-options/#output-manualchunks
- Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.
✓ built in 5.63s
PS C:\Users\newwi\Desktop\a-times-the-calendar-main> node --test functions/domain.test.cjs functions/worker-schema.test.cjs
✔ frontend and Functions share the same scheduling implementations (10.3556ms)
✔ functions: current schema routes notifications to the correct user (16.5051ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 133.9085
PS C:\Users\newwi\Desktop\a-times-the-calendar-main>