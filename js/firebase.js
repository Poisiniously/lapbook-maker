// Zero-build CDN ESM Firebase initialization, Google Auth, startup connectivity check, and structured Firestore error handling.
import { t } from "./i18n.js?v=modules-47";
import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut
} from "https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js";
import {
  getFirestore,
  doc,
  collection,
  query,
  where,
  limit,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js";

export const OperationType = Object.freeze({
  CREATE: "create",
  UPDATE: "update",
  DELETE: "delete",
  LIST: "list",
  GET: "get",
  WRITE: "write"
});

let firebaseApp = null;
let firebaseAuth = null;
let firestoreDb = null;
let googleProvider = null;
let initPromise = null;
let initError = null;
let authReady = false;
let currentUser = null;
const authListeners = new Set();

function notifyAuthListeners() {
  const snapshot = { authReady, user: currentUser, error: initError };
  authListeners.forEach((listener) => {
    try {
      listener(snapshot);
    } catch (err) {
      console.error("Auth listener error:", err);
    }
  });
}

async function testConnection(db) {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}

export function initFirebase() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      const response = await fetch("./firebase-applet-config.json", { cache: "no-store" });
      if (!response.ok) {
        throw new Error(t("Firebase-Konfiguration konnte nicht geladen werden (HTTP {status}).", { status: response.status }));
      }
      const cfg = await response.json();
      if (!cfg || !cfg.apiKey || !cfg.projectId || !cfg.firestoreDatabaseId) {
        throw new Error(t("Unvollständige Firebase-Konfiguration."));
      }
      firebaseApp = getApps().length ? getApp() : initializeApp(cfg);
      firebaseAuth = getAuth(firebaseApp);
      // CRITICAL: Always pass cfg.firestoreDatabaseId (never default to '(default)')
      firestoreDb = getFirestore(firebaseApp, cfg.firestoreDatabaseId);
      googleProvider = new GoogleAuthProvider();
      googleProvider.setCustomParameters({ prompt: "select_account" });

      onAuthStateChanged(firebaseAuth, (user) => {
        currentUser = user || null;
        authReady = true;
        notifyAuthListeners();
      });

      if (typeof window !== "undefined") {
        testConnection(firestoreDb);
      }

      return { ready: true, app: firebaseApp, auth: firebaseAuth, db: firestoreDb };
    } catch (error) {
      initError = error instanceof Error ? error.message : String(error);
      authReady = true;
      console.error("Firebase initialization failed:", error);
      notifyAuthListeners();
      return { ready: false, error: initError };
    }
  })();
  return initPromise;
}

export function getFirebaseServices() {
  return { app: firebaseApp, auth: firebaseAuth, db: firestoreDb, error: initError };
}

export function getAuthState() {
  return { authReady, user: currentUser, error: initError };
}

export function subscribeAuth(listener) {
  authListeners.add(listener);
  listener({ authReady, user: currentUser, error: initError });
  return () => {
    authListeners.delete(listener);
  };
}

export async function signInWithGoogle() {
  const result = await initFirebase();
  if (!result.ready || !firebaseAuth || !googleProvider) {
    throw new Error(result.error || t("Firebase ist nicht verfügbar."));
  }
  return signInWithPopup(firebaseAuth, googleProvider);
}

export async function signOutUser() {
  if (!firebaseAuth) return;
  await signOut(firebaseAuth);
}

export function handleFirestoreError(error, operationType, path) {
  const user = firebaseAuth ? firebaseAuth.currentUser : null;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user ? user.uid : undefined,
      email: user ? user.email : undefined,
      emailVerified: user ? user.emailVerified : undefined,
      isAnonymous: user ? user.isAnonymous : undefined,
      tenantId: user ? user.tenantId : undefined,
      providerInfo: user && Array.isArray(user.providerData)
        ? user.providerData.map((provider) => ({
            providerId: provider.providerId,
            email: provider.email
          }))
        : []
    },
    operationType,
    path
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export {
  doc,
  collection,
  query,
  where,
  limit,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  onSnapshot,
  serverTimestamp
};
