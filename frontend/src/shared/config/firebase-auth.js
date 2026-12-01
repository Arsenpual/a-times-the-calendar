import { getAuth } from "firebase/auth";
import { firebaseApp, isFirebaseConfigured } from "./firebase-config.js";

function createUnconfiguredAuth() {
  const listeners = new Set();
  return {
    isUnconfigured: true,
    currentUser: null,
    _subscribe(cb) {
      listeners.add(cb);
      Promise.resolve().then(() => cb(null));
      return () => listeners.delete(cb);
    },
    _signIn() {
      throw new Error("ระบบยังไม่ได้ตั้งค่า Firebase Authentication สำหรับสภาพแวดล้อมนี้ กรุณาติดต่อผู้ดูแลระบบ");
    },
    _signOut() {
      for (const cb of listeners) {
        try {
          cb(null);
        } catch {
          // Ignore listener errors
        }
      }
    }
  };
}

function createSandboxFallbackAuth() {
  const listeners = new Set();
  const sandboxUser = {
    uid: "sandbox-preview-user",
    displayName: "Local Sandbox Preview",
    email: "preview@localhost",
    photoURL: null,
    getIdToken: async () => "sandbox-preview-token"
  };
  const stub = {
    currentUser: sandboxUser,
    _notify() {
      for (const cb of listeners) {
        try {
          cb(stub.currentUser);
        } catch {
          // Ignore listener errors
        }
      }
    },
    _subscribe(cb) {
      listeners.add(cb);
      Promise.resolve().then(() => cb(stub.currentUser));
      return () => listeners.delete(cb);
    },
    _signIn() {
      stub.currentUser = sandboxUser;
      stub._notify();
      return { user: sandboxUser };
    },
    _signOut() {
      stub.currentUser = null;
      stub._notify();
    }
  };
  return stub;
}

// Fail closed in production builds: Vite replaces import.meta.env.DEV with
// literal `false`, allowing Rollup to completely tree-shake createSandboxFallbackAuth
// out of production dist/.
export const auth = isFirebaseConfigured && firebaseApp
  ? getAuth(firebaseApp)
  : import.meta.env.DEV && import.meta.env.VITE_ALLOW_SANDBOX_AUTH === "true"
    ? createSandboxFallbackAuth()
    : createUnconfiguredAuth();
