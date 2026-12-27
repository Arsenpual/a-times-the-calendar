import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const frontendRoot = fileURLToPath(new URL("../../", import.meta.url)).replaceAll("\\", "/");
const repoRoot = path.posix.normalize(`${frontendRoot}/..`);
const srcRoot = `${frontendRoot}src`;
const backendRoot = `${repoRoot}/backend`;

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name === "secrets") continue;
    const full = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

// ============================================================================
// 1. Frontend 4-tier Layer Hierarchy: app -> features -> domains -> shared
// ============================================================================
const files = walk(srcRoot);
const importRegex = /(?:from\s+|import\s*\(\s*|import\s+|@import\s+)["'](\.[^"']+)["']/g;
const violations = [];

for (const f of files) {
  const ext = path.extname(f);
  if (![".js", ".jsx", ".ts", ".tsx", ".css"].includes(ext)) continue;
  const content = fs.readFileSync(f, "utf8");
  let match;
  while ((match = importRegex.exec(content)) !== null) {
    const rel = match[1];
    const resolved = path.posix.normalize(`${path.posix.dirname(f)}/${rel}`);
    if (!resolved.startsWith(`${srcRoot}/`)) continue;
    const srcRel = f.slice(srcRoot.length + 1);
    const dstRel = resolved.slice(srcRoot.length + 1);
    const srcTop = srcRel.split("/")[0];
    const dstTop = dstRel.split("/")[0];

    if (srcTop !== "dev" && dstTop === "dev") {
      violations.push(`[${srcTop} -> dev] ${srcRel} imports ${dstRel}`);
    } else if (srcTop === "shared" && dstTop !== "shared") {
      violations.push(`[shared -> ${dstTop}] ${srcRel} imports ${dstRel}`);
    } else if (srcTop === "domains" && !["domains", "shared"].includes(dstTop)) {
      violations.push(`[domains -> ${dstTop}] ${srcRel} imports ${dstRel}`);
    } else if (srcTop === "features" && dstTop === "features") {
      const srcFeature = srcRel.split("/")[1];
      const dstFeature = dstRel.split("/")[1];
      if (srcFeature !== dstFeature) {
        violations.push(`[feature ${srcFeature} -> feature ${dstFeature}] ${srcRel} imports ${dstRel}`);
      }
    } else if (srcTop === "features" && dstTop === "app") {
      violations.push(`[features -> app] ${srcRel} imports ${dstRel}`);
    }
  }
}

assert.deepEqual(
  violations,
  [],
  `Frontend architecture boundary violations detected:\n${violations.join("\n")}`
);

// Verify feature subfolder conventions (no legacy utils/ directory inside features)
for (const featureEntry of fs.readdirSync(`${srcRoot}/features`, { withFileTypes: true })) {
  if (!featureEntry.isDirectory()) continue;
  const featurePath = `${srcRoot}/features/${featureEntry.name}`;
  assert.equal(
    fs.existsSync(`${featurePath}/utils`),
    false,
    `Feature "${featureEntry.name}" must use api/ and lib/ instead of utils/`
  );
}

// ============================================================================
// 2. Universal Frontend File Size Ceilings (JS/TS <= 850L, cozy-desk <= 800L, CSS <= 1000L)
// ============================================================================
const oversizedFrontendFiles = [];
for (const f of files) {
  if (f.includes("/src/dev/mockups/")) continue;
  const ext = path.extname(f);
  if (![".js", ".jsx", ".ts", ".tsx", ".css"].includes(ext)) continue;
  const rel = f.slice(srcRoot.length + 1);
  const lineCount = fs.readFileSync(f, "utf8").split(/\r?\n/).length;
  const limit = ext === ".css" ? 1000 : (rel.startsWith("features/cozy-desk/") || rel.startsWith("features/ai/")) ? 800 : 850;
  if (lineCount > limit) {
    oversizedFrontendFiles.push(`${rel} (${lineCount} lines > ${limit})`);
  }
}
assert.deepEqual(
  oversizedFrontendFiles,
  [],
  `Frontend production files exceeded line-count ceilings:\n${oversizedFrontendFiles.join("\n")}`
);

// ============================================================================
// 3. Backend Feature-Module Hygiene, Layer Boundaries, Line Ceilings & Dead-Route Guard
// ============================================================================
const backendRootJs = fs
  .readdirSync(backendRoot, { withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith(".js"))
  .map((entry) => entry.name);

assert.deepEqual(
  backendRootJs,
  ["index.js"],
  `Backend root must only contain index.js: ${backendRootJs.join(", ")}`
);

for (const legacyDir of ["routes", "lib", "middleware", "python"]) {
  assert.equal(
    fs.existsSync(`${backendRoot}/${legacyDir}`),
    false,
    `Legacy flat directory backend/${legacyDir}/ must not exist; place code in backend/features/<domain>/ or backend/shared/`
  );
}

const backendCodeFiles = [
  ...walk(`${backendRoot}/features`),
  ...walk(`${backendRoot}/shared`),
].filter((f) => f.endsWith(".js"));

const backendViolations = [];
const oversizedBackendFiles = [];
const referencedBackendFiles = new Set();

const requireRegex = /\brequire\(\s*["'](\.[^"']+)["']\s*\)/g;
for (const f of [`${backendRoot}/index.js`, ...backendCodeFiles]) {
  const content = fs.readFileSync(f, "utf8");
  if (f !== `${backendRoot}/index.js`) {
    const lineCount = content.split(/\r?\n/).length;
    if (lineCount > 850) {
      oversizedBackendFiles.push(`${f.slice(backendRoot.length + 1)} (${lineCount} lines > 850)`);
    }
  }
  let m;
  while ((m = requireRegex.exec(content)) !== null) {
    const base = path.posix.normalize(`${path.posix.dirname(f)}/${m[1]}`);
    const resolved = fs.existsSync(base) ? base : fs.existsSync(`${base}.js`) ? `${base}.js` : null;
    if (!resolved) continue;
    referencedBackendFiles.add(resolved);
    if (f.startsWith(`${backendRoot}/shared/`) && resolved.startsWith(`${backendRoot}/features/`)) {
      backendViolations.push(
        `[backend/shared -> backend/features] ${f.slice(backendRoot.length + 1)} requires ${resolved.slice(backendRoot.length + 1)}`
      );
    }
  }
}

assert.deepEqual(backendViolations, [], `Backend boundary violations:\n${backendViolations.join("\n")}`);
assert.deepEqual(oversizedBackendFiles, [], `Backend files exceeded 850 lines:\n${oversizedBackendFiles.join("\n")}`);

const unmountedRoutes = backendCodeFiles
  .filter((f) => f.endsWith(".routes.js") && !referencedBackendFiles.has(f))
  .map((f) => f.slice(backendRoot.length + 1));
assert.deepEqual(
  unmountedRoutes,
  [],
  `Dead/unmounted backend route modules detected:\n${unmountedRoutes.join("\n")}`
);

// ============================================================================
// 4. Single-source Domain Bridge Parity
// ============================================================================
const dueWrapper = fs.readFileSync(`${srcRoot}/domains/reminder-core/reminder-due-logic.js`, "utf8");
const intervalWrapper = fs.readFileSync(`${srcRoot}/domains/reminder-core/interval-schedule.js`, "utf8");
assert.match(dueWrapper, /functions\/domain\/reminder-due-logic\.js/);
assert.match(intervalWrapper, /functions\/domain\/interval-schedule\.js/);

// ============================================================================
// 5. Zero runtime circular imports in features/cozy-desk & Universal no-undef across frontend/src
// ============================================================================
const cozyDeskFiles = [
  ...walk(`${srcRoot}/features/cozy-desk`),
  ...walk(`${srcRoot}/features/ai`),
  ...walk(`${srcRoot}/domains/ai`),
];
const cozyGraph = new Map();
const cozyFileSet = new Set(cozyDeskFiles.filter((f) => [".js", ".jsx", ".ts", ".tsx"].includes(path.extname(f))));
const runtimeImportRegex = /^(?!\s*import\s+type\b)(?:\s*(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?["'](\.[^"']+)["'])/gm;

for (const f of cozyFileSet) {
  const content = fs.readFileSync(f, "utf8");
  const deps = [];
  let m;
  while ((m = runtimeImportRegex.exec(content)) !== null) {
    const base = path.posix.normalize(`${path.posix.dirname(f)}/${m[1]}`);
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}.jsx`]) {
      if (cozyFileSet.has(candidate)) {
        deps.push(candidate);
        break;
      }
    }
  }
  cozyGraph.set(f, deps);
}

const cycles = [];
const visited = new Set();
const inStack = new Set();
function dfs(node, trail) {
  visited.add(node);
  inStack.add(node);
  for (const next of cozyGraph.get(node) ?? []) {
    if (inStack.has(next)) {
      const cycleStart = trail.indexOf(next);
      cycles.push([...trail.slice(cycleStart), next].map((p) => p.slice(srcRoot.length + 1)).join(" -> "));
    } else if (!visited.has(next)) {
      dfs(next, [...trail, next]);
    }
  }
  inStack.delete(node);
}
for (const f of cozyFileSet) {
  if (!visited.has(f)) dfs(f, [f]);
}
assert.deepEqual(cycles, [], `Circular runtime imports detected in cozy-desk:\n${cycles.join("\n")}`);

const frontendRequire = createRequire(`${frontendRoot}package.json`);
const esbuild = frontendRequire("esbuild");
const { Linter } = frontendRequire("eslint");
const globals = frontendRequire("globals");
const linter = new Linter();
const undefErrors = [];
for (const f of files) {
  if (f.includes("/src/dev/mockups/")) continue;
  const ext = path.extname(f).slice(1);
  if (!["js", "jsx", "ts", "tsx"].includes(ext)) continue;
  if (f.endsWith(".d.ts") || f.endsWith(".test.mjs") || f.endsWith(".test.ts")) continue;
  const transformed = esbuild.transformSync(fs.readFileSync(f, "utf8"), {
    loader: ext,
    jsx: "automatic",
    format: "esm",
    target: "es2022",
  });
  const messages = linter.verify(transformed.code, [
    {
      languageOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
        globals: { ...globals.browser, ...globals.node, ...globals.es2022, React: "readonly" },
      },
      rules: {
        "no-undef": "error",
        "no-use-before-define": ["error", { functions: false, classes: true, variables: false }],
      },
    },
  ]);
  for (const msg of messages) {
    undefErrors.push(`${f.slice(srcRoot.length + 1)}:${msg.line} ${msg.message}`);
  }
}
assert.deepEqual(undefErrors, [], `Undefined references detected in frontend/src:\n${undefErrors.join("\n")}`);

// ============================================================================
// 6. Docs Hygiene: kebab-case filenames (zero whitespace) on disk AND in Git index
// ============================================================================
const docsFiles = walk(`${repoRoot}/docs`).map((f) => `docs/${f.slice(`${repoRoot}/docs/`.length)}`);
if (fs.existsSync(`${repoRoot}/.git`)) {
  try {
    const gitDocs = execFileSync("git", ["ls-files", "docs"], {
      cwd: repoRoot,
      encoding: "utf8",
    })
      .split(/\r?\n/)
      .filter(Boolean);
    docsFiles.push(...gitDocs);
  } catch {
    // Skip git index check when git binary is unavailable
  }
}
const badDocPaths = [];
for (const docPath of new Set(docsFiles)) {
  const rel = docPath.slice("docs/".length);
  for (const seg of rel.split("/")) {
    if (!/^[a-z0-9-]+(?:\.md)?$/.test(seg)) {
      badDocPaths.push(docPath);
      break;
    }
  }
}
assert.deepEqual(
  badDocPaths,
  [],
  `Docs files and folders must use lowercase kebab-case without spaces:\n${badDocPaths.join("\n")}`
);

console.log("PASS: 4-tier frontend boundaries (app->features->domains->shared), universal line caps, backend feature-module boundaries & zero dead routes, zero circular imports, universal no-undef, kebab-case docs, and domain parity");
