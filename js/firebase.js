// Zero-build CDN ESM Firebase initialization, Google Auth, startup connectivity check, and structured Firestore error handling.
import { t } from "./i18n.js?v=modules-53";
// The SDK is only loaded when someone opens collaboration, so nothing is sent to Google before that.
const SDK = [
  "https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js",
  "https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js",
  "https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js"
];

let initializeApp, getApps, getApp;
let getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInAnonymously, deleteUser, signOut;
let getFirestore, doc, collection, query, where, limit, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, onSnapshot, serverTimestamp;

async function loadSdk() {
  const [appSdk, authSdk, storeSdk] = await Promise.all(SDK.map((url) => import(url)));
  ({ initializeApp, getApps, getApp } = appSdk);
  ({ getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInAnonymously, deleteUser, signOut } = authSdk);
  ({ getFirestore, doc, collection, query, where, limit, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, onSnapshot, serverTimestamp } = storeSdk);
}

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

export function initFirebase() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    initError = null;
    try {
      const response = await fetch("./firebase-applet-config.json", { cache: "no-store" });
      if (!response.ok) {
        throw new Error(t("Firebase-Konfiguration konnte nicht geladen werden (HTTP {status}).", { status: response.status }));
      }
      const cfg = await response.json();
      if (!cfg || !cfg.apiKey || !cfg.projectId || !cfg.firestoreDatabaseId) {
        throw new Error(t("Unvollständige Firebase-Konfiguration."));
      }
      await loadSdk();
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

      return { ready: true, app: firebaseApp, auth: firebaseAuth, db: firestoreDb };
    } catch (error) {
      initError = error instanceof Error ? error.message : String(error);
      initPromise = null; // opening the window again retries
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

// Guests get a random ID, no name or login.
export async function signInGuest() {
  const result = await initFirebase();
  if (!result.ready || !firebaseAuth) {
    throw new Error(result.error || t("Firebase ist nicht verfügbar."));
  }
  await firebaseAuth.authStateReady();
  if (firebaseAuth.currentUser) return firebaseAuth.currentUser;
  return (await signInAnonymously(firebaseAuth)).user;
}

export async function deleteGuest() {
  const user = firebaseAuth ? firebaseAuth.currentUser : null;
  if (user && user.isAnonymous) await deleteUser(user);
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
