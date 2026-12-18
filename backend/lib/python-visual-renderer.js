const { spawn } = require("node:child_process");
const path = require("node:path");
const { redactSensitiveOutput, isValidIsoDate } = require("./mina-tool-security.js");

const DAILY_OVERVIEW_SCRIPT = path.resolve(__dirname, "../python/render_daily_overview.py");
const MAX_SVG_BYTES = 150_000;
const RENDER_TIMEOUT_MS = 5_000;
const UNSAFE_SVG_RE = /<\s*script\b|<\s*foreignObject\b|javascript:|on[a-z]+\s*=/i;

let cachedPythonBin = null;

function buildMinimalPythonEnv() {
  // Never pass GEMINI_API_KEY, OAuth secrets, Firebase keys, or any app secrets to Python!
  const env = {
    PYTHONIOENCODING: "utf-8",
    PYTHONUTF8: "1",
  };
  if (process.env.PATH) env.PATH = process.env.PATH;
  if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
  if (process.env.TEMP) env.TEMP = process.env.TEMP;
  if (process.env.TMP) env.TMP = process.env.TMP;
  return env;
}

function runPythonScriptOnce(pythonBin, scriptPath, inputJson, timeoutMs = RENDER_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const child = spawn(pythonBin, [scriptPath], {
      stdio: ["pipe", "pipe", "pipe"],
      shell: false,
      windowsHide: true,
      env: buildMinimalPythonEnv(),
    });

    const stdoutChunks = [];
    let stdoutBytes = 0;
    let stderrText = "";
    let settled = false;

    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(value);
    };

    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // ignore
      }
      const err = new Error("Python visual renderer timed out");
      err.code = "PYTHON_TIMEOUT";
      finish(err);
    }, timeoutMs);

    child.stdout.on("data", (chunk) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > MAX_SVG_BYTES) {
        try {
          child.kill("SIGKILL");
        } catch {
          // ignore
        }
        const err = new Error("Rendered SVG exceeded size cap");
        err.code = "SVG_TOO_LARGE";
        finish(err);
        return;
      }
      stdoutChunks.push(chunk);
    });

    child.stderr.on("data", (chunk) => {
      if (stderrText.length < 500) {
        stderrText += chunk.toString("utf8");
      }
    });

    child.on("error", (err) => finish(err));
    child.on("close", (code) => {
      if (code !== 0) {
        const err = new Error(`Python exited with code ${code}: ${stderrText.trim().slice(0, 160)}`);
        err.code = "PYTHON_EXIT_ERROR";
        finish(err);
        return;
      }
      finish(null, Buffer.concat(stdoutChunks).toString("utf8").trim());
    });

    child.stdin.on("error", () => {
      // Ignore EPIPE if child closed early
    });
    child.stdin.end(inputJson, "utf8");
  });
}

function validateStaticSvg(svg) {
  if (typeof svg !== "string" || !svg.startsWith("<svg") || !svg.endsWith("</svg>")) {
    throw new Error("Renderer did not return a valid static SVG");
  }
  if (UNSAFE_SVG_RE.test(svg)) {
    throw new Error("Rendered SVG contained disallowed active markup");
  }
  return svg;
}

async function renderDailyOverviewSvg(payload, { env = process.env, timeoutMs = RENDER_TIMEOUT_MS } = {}) {
  const inputJson = JSON.stringify(payload || {});
  const candidates = cachedPythonBin
    ? [cachedPythonBin]
    : process.platform === "win32"
      ? ["python", "python3"]
      : ["python3", "python"];

  let lastErr = null;
  for (const bin of candidates) {
    try {
      const rawSvg = await runPythonScriptOnce(bin, DAILY_OVERVIEW_SCRIPT, inputJson, timeoutMs);
      cachedPythonBin = bin;
      const safeSvg = validateStaticSvg(redactSensitiveOutput(rawSvg, env));
      return safeSvg;
    } catch (err) {
      lastErr = err;
      if (err?.code !== "ENOENT") {
        throw err;
      }
    }
  }
  throw lastErr || new Error("Python runtime not found");
}

/**
 * Assemble a complete daily visual overview payload from already-sanitized Mina tool results,
 * fetching any complementary read-only tools for the same target date (hitting 30s cache when warm),
 * then render via Python into a static SVG for the user.
 */
async function buildDailyVisualOverview({
  toolExecutor,
  date,
  collectedResults = {},
  env = process.env,
  renderSvg = renderDailyOverviewSvg,
} = {}) {
  const targetDate = isValidIsoDate(date) ? date.trim() : new Date().toISOString().slice(0, 10);

  const [calRes, freeRes, remRes] = await Promise.all([
    collectedResults.get_calendar_events
      ? Promise.resolve(collectedResults.get_calendar_events)
      : toolExecutor.executeTool("get_calendar_events", { startDate: targetDate, endDate: targetDate }),
    collectedResults.get_free_slots
      ? Promise.resolve(collectedResults.get_free_slots)
      : toolExecutor.executeTool("get_free_slots", { date: targetDate, minDurationMinutes: 30 }),
    collectedResults.get_reminders
      ? Promise.resolve(collectedResults.get_reminders)
      : toolExecutor.executeTool("get_reminders", { date: targetDate, status: "active" }),
  ]);

  const payload = {
    date: targetDate,
    calendarConnected: calRes?.status !== "not_connected",
    events: Array.isArray(calRes?.events) ? calRes.events : [],
    freeSlots: Array.isArray(freeRes?.freeSlots) ? freeRes.freeSlots : [],
    conflicts: Array.isArray(freeRes?.conflicts) ? freeRes.conflicts : [],
    totalBusyMinutes: Number(freeRes?.summaryCounts?.totalBusyMinutes || 0),
    reminders: Array.isArray(remRes?.reminders) ? remRes.reminders : [],
  };

  const svg = await renderSvg(payload, { env });
  return {
    date: targetDate,
    title: `ภาพรวมประจำวัน (${targetDate})`,
    svg,
  };
}

module.exports = {
  DAILY_OVERVIEW_SCRIPT,
  buildMinimalPythonEnv,
  validateStaticSvg,
  renderDailyOverviewSvg,
  buildDailyVisualOverview,
};
