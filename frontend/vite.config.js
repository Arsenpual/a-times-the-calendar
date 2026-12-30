import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const frontendDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(frontendDir, "..");

function rejectDevMockupsInProduction() {
  return {
    name: "reject-dev-mockups-in-production",
    generateBundle(_options, bundle) {
      const leakedModules = Object.values(bundle)
        .filter((output) => output.type === "chunk")
        .flatMap((chunk) => Object.keys(chunk.modules))
        .filter((moduleId) => moduleId.replaceAll("\\", "/").includes("/src/dev/mockups/"));

      if (leakedModules.length > 0) {
        this.error(`Production bundle contains development mockups:\n${leakedModules.join("\n")}`);
      }
    },
  };
}

function excludeCozyDeskFromProduction(outDir) {
  return {
    name: "exclude-cozy-desk-from-production",
    generateBundle(_options, bundle) {
      const leakedModules = Object.values(bundle)
        .filter((output) => output.type === "chunk")
        .flatMap((chunk) => Object.keys(chunk.modules))
        .filter((moduleId) => {
          const normalized = moduleId.replaceAll("\\", "/");
          return (
            normalized.includes("/src/features/cozy-desk/") ||
            normalized.includes("/src/features/ai/components/")
          );
        });

      if (leakedModules.length > 0) {
        this.error(`Production bundle contains localhost-only Cozy Desk modules:\n${leakedModules.join("\n")}`);
      }
    },
    closeBundle() {
      for (const relPath of ["cozy-desk", "mr_zettascale_avatar_profile.png"]) {
        const target = path.resolve(outDir, relPath);
        if (fs.existsSync(target)) {
          fs.rmSync(target, { recursive: true, force: true });
        }
      }
    },
  };
}

function adaptCspForEnvironment(command, apiBaseUrl) {
  return {
    name: "adapt-csp-for-environment",
    transformIndexHtml(html) {
      let next = html;
      if (command === "serve") {
        // Allow Vite React Refresh inline preamble and localhost dev backend/WS only during local `vite` serve.
        next = next
          .replace(
            "script-src 'self'",
            "script-src 'self' 'unsafe-inline'"
          )
          .replace(
            "connect-src 'self'",
            "connect-src 'self' http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*"
          );
      } else if (apiBaseUrl) {
        try {
          const parsed = new URL(apiBaseUrl);
          if (parsed.protocol === "https:" && !next.includes(parsed.origin)) {
            next = next.replace("connect-src 'self'", `connect-src 'self' ${parsed.origin}`);
          }
        } catch {
          // Ignore invalid VITE_API_BASE_URL
        }
      }
      return next;
    },
  };
}

function parseBundledWebConfig(rawValue) {
  if (!rawValue || typeof rawValue !== "string") return {};
  let trimmed = rawValue.trim();
  if (!trimmed) return {};
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  for (const candidate of [trimmed, Buffer.from(trimmed, "base64").toString("utf8")]) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      // Try next candidate
    }
  }
  return {};
}

export default defineConfig(({ command, mode }) => {
  const rootEnv = loadEnv(mode, rootDir, "");
  const localEnv = loadEnv(mode, frontendDir, "");
  const mergedEnv = { ...rootEnv, ...localEnv, ...process.env };

  const bundledWebConfig = parseBundledWebConfig(
    mergedEnv.FIREBASE_WEB_CONFIG_JSON || mergedEnv.VITE_FIREBASE_CONFIG_JSON
  );

  const resolvePublicFirebaseVar = (viteKey, plainKey, camelKey) =>
    mergedEnv[viteKey] ||
    mergedEnv[plainKey] ||
    bundledWebConfig[viteKey] ||
    bundledWebConfig[plainKey] ||
    bundledWebConfig[camelKey] ||
    "";

  const firebaseDefines = {};
  const publicPairs = [
    ["VITE_FIREBASE_API_KEY", "FIREBASE_API_KEY", "apiKey"],
    ["VITE_FIREBASE_AUTH_DOMAIN", "FIREBASE_AUTH_DOMAIN", "authDomain"],
    ["VITE_FIREBASE_PROJECT_ID", "FIREBASE_PROJECT_ID", "projectId"],
    ["VITE_FIREBASE_STORAGE_BUCKET", "FIREBASE_STORAGE_BUCKET", "storageBucket"],
    ["VITE_FIREBASE_MESSAGING_SENDER_ID", "FIREBASE_MESSAGING_SENDER_ID", "messagingSenderId"],
    ["VITE_FIREBASE_APP_ID", "FIREBASE_APP_ID", "appId"],
    ["VITE_FIREBASE_VAPID_KEY", "FIREBASE_VAPID_KEY", "vapidKey"],
  ];
  for (const [viteKey, plainKey, camelKey] of publicPairs) {
    const val = resolvePublicFirebaseVar(viteKey, plainKey, camelKey);
    if (val) {
      firebaseDefines[`import.meta.env.${viteKey}`] = JSON.stringify(val);
    }
  }

  const includeDevMockups =
    command === "serve" || mergedEnv.VITE_ENABLE_DEV_MOCKUPS === "1";
  const includeCozyDesk =
    command === "serve" || mergedEnv.VITE_ENABLE_COZY_DESK === "1";
  const distDir = path.resolve(frontendDir, "dist");

  return {
    base: mergedEnv.VITE_BASE_PATH || "/",
    plugins: [
      react(),
      adaptCspForEnvironment(command, mergedEnv.VITE_API_BASE_URL || ""),
      ...(command === "build" && !includeDevMockups ? [rejectDevMockupsInProduction()] : []),
      ...(command === "build" && !includeCozyDesk ? [excludeCozyDeskFromProduction(distDir)] : []),
    ],
    resolve: {
      alias: {
        "#times-domain": fileURLToPath(new URL("./src/domains/reminder-core", import.meta.url)),
        "@dev-mockups": fileURLToPath(new URL(
          includeDevMockups ? "./src/dev/mockups/dev-mockups-entry.jsx" : "./src/app/dev-mockups.production.jsx",
          import.meta.url,
        )),
        "@cozy-desk": fileURLToPath(new URL(
          includeCozyDesk ? "./src/app/cozy-desk.dev.jsx" : "./src/app/cozy-desk.production.jsx",
          import.meta.url,
        )),
      },
    },
    define: firebaseDefines,
    server: {
      host: mergedEnv.VITE_DEV_ALLOW_LAN === "true" ? "0.0.0.0" : "localhost",
      port: 3000,
      ...(mergedEnv.VITE_DEV_ALLOW_LAN === "true" ? { allowedHosts: "all" } : {}),
      proxy: {
        "/api": {
          target: mergedEnv.VITE_BACKEND_PROXY_TARGET || "http://localhost:4000",
          changeOrigin: true,
        },
        "/oauth": {
          target: mergedEnv.VITE_BACKEND_PROXY_TARGET || "http://localhost:4000",
          changeOrigin: true,
        },
      },
      headers: {
        "Cross-Origin-Opener-Policy": "same-origin-allow-popups"
      }
    }
  };
});
