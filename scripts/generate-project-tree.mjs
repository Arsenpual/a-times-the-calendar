import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outPath = path.join(repoRoot, "docs", "project-structure.md");

const IGNORED_NAMES = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  ".firebase",
  ".vite",
  ".cache",
  "__pycache__",
  ".venv",
  "venv",
  ".pytest_cache",
  "coverage",
  "secrets",
  ".env",
  "package-lock.json",
]);

function shouldInclude(relPosix, name) {
  if (IGNORED_NAMES.has(name)) return false;
  if (name.startsWith(".env.") && name !== ".env.example") return false;
  if (name.endsWith(".pyc")) return false;
  if (relPosix.startsWith("ai/lab/reports/") && name !== ".gitkeep") {
    return false;
  }
  if (
    relPosix.startsWith("ai/lab/data/") &&
    !["sample-activities.json", "scheduling-evaluation.json", "priority-confidence.json", "weekly-patterns.json"].includes(name)
  ) {
    return false;
  }
  return true;
}

function buildTreeLines(dirAbs, prefix = "", relBase = "") {
  const entries = fs
    .readdirSync(dirAbs, { withFileTypes: true })
    .filter((e) => {
      const rel = relBase ? `${relBase}/${e.name}` : e.name;
      return shouldInclude(rel, e.name);
    })
    .sort((a, b) => {
      if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
      return a.name.localeCompare(b.name, "en");
    });

  const lines = [];
  entries.forEach((entry, idx) => {
    const isLast = idx === entries.length - 1;
    const connector = isLast ? "└── " : "├── ";
    const nextPrefix = prefix + (isLast ? "    " : "│   ");
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      lines.push(`${prefix}${connector}${entry.name}/`);
      lines.push(...buildTreeLines(path.join(dirAbs, entry.name), nextPrefix, rel));
    } else {
      lines.push(`${prefix}${connector}${entry.name}`);
    }
  });
  return lines;
}

const treeText = ["a-times-the-calendar/", ...buildTreeLines(repoRoot)].join("\n");

const docContent = `# T.i.M.E.S. — โครงสร้างภาพรวมทั้งโปรเจกต์ (Project Structure)

> เอกสารนี้สร้างและซิงก์กับไฟล์จริงบนดิสก์อัตโนมัติด้วยคำสั่ง \`npm run docs:tree\` (\`node scripts/generate-project-tree.mjs\`)

---

## 1. แผนภาพสถาปัตยกรรมและทิศทางการพึ่งพา (4-Tier Frontend & Feature-Based Backend)

\`\`\`mermaid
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
\`\`\`

---

## 2. กฎสถาปัตยกรรมและมาตรฐานการตั้งชื่อ (Architecture & Naming Rules)

กฎด้านล่างนี้ถูกบังคับใช้อัตโนมัติใน CI ผ่าน \`frontend/tests/integration/architecture-boundaries.test.mjs\`:

1. **ทิศทาง Dependency 4 ชั้นฝั่ง Frontend (\`app\` → \`features\` → \`domains\` → \`shared\`):**
   - ห้าม \`features/A\` import ข้ามไป \`features/B\` โดยตรง (0 cross-feature imports)
   - โค้ดโดเมนที่ใช้ร่วมกันหลายฟีเจอร์อยู่ใต้ \`src/domains/{ai,reminder-core,schedule,smart-home}/\`
   - \`src/shared/\` เก็บเฉพาะ Infrastructure, Firebase config, i18n, UI พื้นฐาน และ pure utilities ที่ไม่ผูกกับโดเมนธุรกิจ
   - \`src/dev/mockups/\` ถูกแยกออกจาก Production dependency graph และมี Rollup build guard ป้องกันหลุดเข้า bundle
2. **Feature-Based Backend (\`backend/index.js\` → \`backend/features/*\` → \`backend/shared/*\`):**
   - ห้ามเทไฟล์รวมใน \`backend/routes/\` หรือ \`backend/lib/\` แบบแบนๆ
   - ห้าม \`backend/shared/*\` require ย้อนขึ้นไปหา \`backend/features/*\`
   - ทุกไฟล์ \`*.routes.js\` ต้องถูก mount หรืออ้างอิงจริง (ป้องกัน Dead Routes)
3. **เพดานขนาดไฟล์ (Universal Line-Count Ceilings) & Zero \`no-undef\`:**
   - ไฟล์ JS/JSX/TS/TSX ฝั่ง Production ทั้ง \`frontend/src/\` และ \`backend/\` ห้ามเกิน **850 บรรทัด** (เฉพาะ \`features/cozy-desk/\` ล็อกเข้มที่ **≤ 800 บรรทัด**)
   - ไฟล์ CSS ทุกไฟล์ใน \`frontend/src/\` ห้ามเกิน **1,000 บรรทัด**
   - ตรวจ \`no-undef\` อัตโนมัติผ่าน \`esbuild\` + \`eslint\` กับไฟล์ซอร์สโค้ด Production ทุกไฟล์ใน \`frontend/src/\`
4. **มาตรฐานชื่อไฟล์และการวาง Test:**
   - เอกสารใน \`docs/\` ทุกไฟล์และทุกโฟลเดอร์ต้องใช้ \`kebab-case\` ไม่มีเว้นวรรค
   - ฟีเจอร์ JavaScript ฝั่ง Frontend และ Backend ใช้ \`kebab-case\` (สำหรับ Backend route ลงท้ายด้วย \`.routes.js\`) ส่วนฟีเจอร์ TypeScript (\`features/cozy-desk/\`) ใช้ \`PascalCase.tsx\` สำหรับ Component และ \`camelCase.ts\` สำหรับ Hook/Engine
   - Unit tests ของ pure logic วาง co-located ข้างไฟล์จริง (\`*.test.mjs\` / \`*.test.ts\`) ส่วน Cross-feature Integration & Browser smoke tests วางใน \`frontend/tests/{integration,browser,fixtures}/\`

---

## 3. โครงสร้างไฟล์จริงทั้งระบบ (Live Repository Tree)

\`\`\`text
${treeText}
\`\`\`
`;

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, docContent, "utf8");
console.log(`Generated ${path.relative(repoRoot, outPath)} (${docContent.split(/\r?\n/).length} lines).`);
