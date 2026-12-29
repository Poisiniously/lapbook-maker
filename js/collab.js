// Real-time collaboration client backed by Firebase Auth (Google host, anonymous guests) and Firestore.
import { t } from "./i18n.js?v=modules-53";
import { shrinkProjectImages } from "./image.js?v=modules-53";
import { state } from "./state.js";
import { cloneData, normalizeCover } from "./model.js?v=modules-53";
import { diffProjectChanges, rebaseForRetries, mergePending } from "./collab-diff.js?v=modules-53";
import {
  COLLAB_COLORS,
  VALID_ID_RE,
  sanitizeRoomCode,
  generateRoomCode,
  sanitizeDisplayName,
  sanitizeColor,
  sanitizeElementId,
  serializeRoomCreatePayload,
  serializeRoomMetaUpdate,
  serializeRoomCoverUpdate,
  serializeMemberCreatePayload,
  serializeMemberProfileUpdate,
  serializeMemberSelectionUpdate,
  serializeElementCreatePayload,
  serializeElementUpdatePayload,
  deserializeRoomProject
} from "./collab-schema.js?v=modules-53";
import {
  initFirebase,
  getFirebaseServices,
  subscribeAuth,
  signInWithGoogle,
  signInGuest,
  deleteGuest,
  signOutUser,
  OperationType,
  handleFirestoreError,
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
} from "./firebase.js?v=modules-53";
import { showToast, confirmAction } from "./ui.js?v=modules-53";

const PROFILE_KEY = "lapbook-collab-profile-v1";
const SYNC_DEBOUNCE_MS = 1000;
const BATCH_CHUNK_LIMIT = 400;

const app = {};

const authState = {
  ready: false,
  user: null,
  error: null,
  signingIn: false
};

const session = {
  active: false,
  busy: false,
  status: "idle", // "idle" | "connecting" | "connected" | "error"
  code: null,
  uid: null,
  users: new Map(), // uid -> { uid, name, color, selectedId }
  hasMembersSnapshot: false,
  hasRoomSnapshot: false,
  hasElementsSnapshot: false,
  roomData: null,
  elementDocs: [],
  knownElementIds: new Set(),
  lastSyncedProject: null,
  pendingRetry: new Set(), // element ids whose last write failed
  needsFullResync: false, // a meta/cover/replace write failed
  lastSentSelectedId: null,
  ownProject: null, // the local lapbook while visiting a room
  seenDocs: new Map(), // path id -> JSON, to spot changes by others
  ownDeletes: new Set(),
  foreignChange: false,
  closing: false, // the host is deleting the room
  beforeRemoval: null, // { project, at }: copy from just before elements disappeared
  unsubscribers: []
};

let isApplyingRemote = false;
let collabReturnFocus = null;
let pendingInviteCode = null;
let syncDebounceTimer = null;
let syncChain = Promise.resolve();

function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        name: typeof parsed.name === "string" ? parsed.name.slice(0, 24) : "",
        color: sanitizeColor(parsed.color, Math.floor(Math.random() * COLLAB_COLORS.length))
      };
    }
  } catch {
    // localStorage unavailable
  }
  return {
    name: "",
    color: COLLAB_COLORS[Math.floor(Math.random() * COLLAB_COLORS.length)]
  };
}

const profile = loadProfile();

function saveProfile() {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // localStorage unavailable
  }
}

// Verified Google users may create rooms.
function isVerifiedUser() {
  return Boolean(authState.ready && authState.user && authState.user.emailVerified);
}

// Anonymous guests may join them.
function isSignedIn() {
  return Boolean(authState.ready && authState.user && (authState.user.isAnonymous || authState.user.emailVerified));
}

function canWriteFirestore() {
  const { db } = getFirebaseServices();
  return Boolean(db && session.active && session.code && session.uid && !session.closing && isSignedIn());
}

function extractProjectData(project) {
  return cloneData({
    title: project.title,
    paper: project.paper,
    guides: project.guides !== false,
    cover: normalizeCover(project.cover),
    elements: project.elements
  });
}

function buildInviteUrl(code) {
  const url = new URL(window.location.href);
  url.searchParams.set("room", code);
  return url.toString();
}

function syncRoomUrl(code) {
  try {
    const url = new URL(window.location.href);
    if (code) url.searchParams.set("room", code);
    else url.searchParams.delete("room");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  } catch {
    // Ignore history restrictions in sandboxed environments
  }
}

// Guests are stored as "#1", "#2", … so everyone sees the number in their own language.
function memberName(raw) {
  const match = /^#(\d+)$/.exec(raw || "");
  if (!match) return sanitizeDisplayName(raw);
  return match[1] === "0" ? t("Gast") : t("Gast") + " " + match[1];
}

function initialsFor(name) {
  const clean = String(name || "G").trim();
  if (!clean) return "G";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

function showCollabError(message) {
  const errorBox = document.getElementById("collab-error");
  if (!errorBox) return;
  if (!message) {
    errorBox.hidden = true;
    errorBox.textContent = "";
    return;
  }
  errorBox.textContent = message;
  errorBox.hidden = false;
}

function mapAuthError(error) {
  const code = error && typeof error.code === "string" ? error.code : "";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
    return t("Anmeldung abgebrochen.");
  }
  if (code === "auth/popup-blocked") {
    return t("Das Anmeldefenster wurde vom Browser blockiert. Bitte erlaube Pop-ups für diese Seite.");
  }
  if (code === "auth/unauthorized-domain") {
    return t("Diese Domain ist in Firebase noch nicht freigegeben (Authentication → Authorized domains).");
  }
  if (code === "auth/network-request-failed") {
    return t("Keine Netzwerkverbindung zu Firebase. Bitte prüfe deine Internetverbindung.");
  }
  return t("Google-Anmeldung fehlgeschlagen. Bitte versuche es erneut.");
}

function updateSaveStateBadge() {
  const saveState = document.getElementById("save-state");
  if (!saveState || !session.active) return;
  const isWarning = session.status !== "connected";
  saveState.classList.toggle("is-warning", isWarning);
  const dot = document.createElement("span");
  dot.className = "save-dot";
  const label = session.status === "connected"
    ? " " + t("Live · Raum") + " " + session.code
    : (session.status === "error" ? t(" Sync-Fehler") : t(" Verbindet …"));
  saveState.replaceChildren(dot, document.createTextNode(label));
}

function renderCollabUi() {
  const collabBtn = document.getElementById("collab-button");
  const collabLabel = document.getElementById("collab-button-label");
  const avatarsBar = document.getElementById("collab-avatars");
  const authView = document.getElementById("collab-auth-view");
  const profileBox = document.getElementById("collab-profile-box");
  const createCard = document.getElementById("collab-create-card");
  const deleteBtn = document.getElementById("collab-delete-btn");
  const accountBar = document.getElementById("collab-account-bar");
  const accountName = document.getElementById("collab-account-name");
  const accountAvatar = document.getElementById("collab-account-avatar");
  const signInBtn = document.getElementById("collab-google-signin");
  const inviteNote = document.getElementById("collab-auth-invite");
  const setupView = document.getElementById("collab-setup-view");
  const activeView = document.getElementById("collab-active-view");
  const createBtn = document.getElementById("collab-create-btn");
  const joinBtn = document.getElementById("collab-join-btn");
  const codeDisplay = document.getElementById("collab-room-code");
  const statusBadge = document.getElementById("collab-status-badge");
  const memberList = document.getElementById("collab-member-list");
  const memberCount = document.getElementById("collab-member-count");
  const syncBanner = document.getElementById("sync-banner");

  if (session.active && syncBanner) {
    syncBanner.hidden = true;
  }

  const verified = isVerifiedUser();
  const users = Array.from(session.users.values());

  if (collabBtn) {
    collabBtn.classList.toggle("is-collab-live", session.active);
    collabBtn.setAttribute("aria-expanded", String(isCollabOpen()));
    if (collabLabel) {
      collabLabel.textContent = session.active ? (session.code || t("Live")) : t("Zusammen");
    }
    collabBtn.title = session.active
      ? t("Gemeinsamer Raum {code} ({n} aktiv)", { code: session.code, n: users.length })
      : t("Zusammen an einem Lapbook arbeiten");
  }

  if (avatarsBar) {
    avatarsBar.hidden = !session.active || users.length === 0;
    avatarsBar.replaceChildren();
    if (session.active) {
      const visible = users.slice(0, 4);
      visible.forEach(function (user) {
        const chip = document.createElement("span");
        chip.className = "collab-avatar";
        if (user.uid === session.uid) chip.classList.add("is-self");
        chip.style.backgroundColor = user.color;
        chip.textContent = initialsFor(user.name);
        chip.title = user.uid === session.uid ? user.name + t(" (Du)") : user.name;
        avatarsBar.append(chip);
      });
      if (users.length > 4) {
        const more = document.createElement("span");
        more.className = "collab-avatar collab-avatar-more";
        more.textContent = "+" + (users.length - 4);
        avatarsBar.append(more);
      }
    }
  }

  if (authView) authView.hidden = verified;
  if (accountBar) accountBar.hidden = !verified;
  if (profileBox) profileBox.hidden = !verified;
  if (createCard) createCard.hidden = !verified;
  if (setupView) setupView.hidden = session.active;
  if (activeView) activeView.hidden = !session.active;
  if (deleteBtn) {
    deleteBtn.hidden = !isRoomOwner();
    deleteBtn.disabled = session.busy;
  }

  if (signInBtn) {
    signInBtn.disabled = authState.signingIn || Boolean(authState.error);
    const labelSpan = signInBtn.querySelector("span");
    if (labelSpan) {
      labelSpan.textContent = authState.signingIn ? t("Anmeldung läuft …") : t("Mit Google anmelden");
    }
  }

  if (inviteNote) {
    if (pendingInviteCode) {
      inviteNote.textContent = t("Einladung für Raum {code} erkannt. Tippe auf Beitreten.", { code: pendingInviteCode });
      inviteNote.hidden = false;
    } else {
      inviteNote.hidden = true;
    }
  }

  if (verified && authState.user) {
    const labelName = sanitizeDisplayName(authState.user.displayName || profile.name, t("Google-Konto"));
    if (accountName) accountName.textContent = labelName;
    if (accountAvatar) {
      accountAvatar.style.backgroundColor = profile.color;
      accountAvatar.textContent = initialsFor(labelName);
    }
  }

  if (createBtn) createBtn.disabled = session.busy || !verified;
  if (joinBtn) joinBtn.disabled = session.busy || Boolean(authState.error);

  if (session.active) {
    if (codeDisplay) codeDisplay.textContent = session.code || "------";
    if (statusBadge) {
      const isOk = session.status === "connected";
      statusBadge.classList.toggle("is-warning", !isOk);
      statusBadge.textContent = isOk
        ? t("Live über Firebase")
        : (session.status === "error" ? t("Verbindungsproblem") : t("Verbinde …"));
    }
    if (memberCount) memberCount.textContent = String(users.length);
    if (memberList) {
      memberList.replaceChildren();
      users.forEach(function (user) {
        const li = document.createElement("li");
        li.className = "collab-member";

        const badge = document.createElement("span");
        badge.className = "collab-avatar";
        badge.style.backgroundColor = user.color;
        badge.textContent = initialsFor(user.name);

        const nameSpan = document.createElement("span");
        nameSpan.className = "collab-member-name";
        nameSpan.textContent = user.name;

        li.append(badge, nameSpan);

        if (user.uid === session.uid) {
          const selfTag = document.createElement("span");
          selfTag.className = "collab-self-tag";
          selfTag.textContent = t("Du");
          li.append(selfTag);
        }
        memberList.append(li);
      });
    }
    updateSaveStateBadge();
  }
}

export function renderRemoteSelections() {
  const stageElements = document.getElementById("stage-elements");
  const selectionLayer = document.getElementById("collab-selections");
  if (!stageElements) return;

  if (selectionLayer) selectionLayer.replaceChildren();
  stageElements.querySelectorAll(".element.is-remote-selected").forEach(function (node) {
    node.classList.remove("is-remote-selected");
    node.style.removeProperty("--remote-color");
  });

  if (!session.active) return;

  const byElement = new Map();
  session.users.forEach(function (user) {
    if (user.uid === session.uid || !user.selectedId) return;
    if (!byElement.has(user.selectedId)) byElement.set(user.selectedId, []);
    byElement.get(user.selectedId).push(user);
  });

  const elementsById = new Map(state.project.elements.map(function (el) { return [el.id, el]; }));

  byElement.forEach(function (selectors, elementId) {
    const node = stageElements.querySelector('[data-id="' + CSS.escape(elementId) + '"]');
    const item = elementsById.get(elementId);
    if (!node || !item) return;
    const primary = selectors[0];
    node.classList.add("is-remote-selected");
    node.style.setProperty("--remote-color", primary.color);

    if (selectionLayer) {
      const tag = document.createElement("div");
      tag.className = "collab-selection-tag";
      tag.style.backgroundColor = primary.color;
      tag.style.left = ((item.x + item.w) / 10) + "%";
      tag.style.top = (item.y / 7) + "%";
      tag.setAttribute("aria-hidden", "true");
      tag.textContent = selectors.length > 1
        ? primary.name + " +" + (selectors.length - 1)
        : primary.name;
      selectionLayer.append(tag);
    }
  });
}

function isInspectorFocused() {
  const inspector = document.getElementById("inspector-content");
  return Boolean(inspector && document.activeElement && inspector.contains(document.activeElement));
}

function applyRemoteSnapshotToState(resetHistory) {
  if (!session.roomData) return;
  const remote = extractProjectData(deserializeRoomProject(session.roomData, session.elementDocs));
  const merged = session.lastSyncedProject
    ? mergePending(session.lastSyncedProject, extractProjectData(state.project), remote)
    : remote;

  const prevSelected = state.project.selectedId;
  const keepSelection = merged.elements.some(function (el) { return el.id === prevSelected; });
  const reset = resetHistory || session.foreignChange;
  session.foreignChange = false;

  // Update existing objects in place: open inspector fields still point at them.
  const existing = new Map(state.project.elements.map(function (el) { return [el.id, el]; }));
  const elements = merged.elements.map(function (el) {
    const current = existing.get(el.id);
    return current ? Object.assign(current, cloneData(el)) : cloneData(el);
  });
  const cover = Object.assign(state.project.cover || {}, merged.cover);

  isApplyingRemote = true;
  try {
    state.project = {
      title: merged.title,
      paper: merged.paper,
      guides: merged.guides,
      cover: cover,
      elements: elements,
      selectedId: keepSelection ? prevSelected : null
    };
    const titleInput = document.getElementById("project-title");
    if (titleInput && document.activeElement !== titleInput) {
      titleInput.value = state.project.title;
    }
    // The baseline is what the server has, so unsent edits still go out.
    session.lastSyncedProject = remote;
    session.pendingRetry.clear();
    session.needsFullResync = false;
    // Undo must not revert what others did.
    if (reset && app.resetHistoryBase) {
      app.resetHistoryBase();
    }
    if (app.renderStage) app.renderStage();
    if (!isInspectorFocused() && app.renderInspector) app.renderInspector();
    else if (app.updateQuickActions) app.updateQuickActions();
    renderRemoteSelections();
  } finally {
    isApplyingRemote = false;
  }
}

// Remembers the documents and flags changes that did not come from this user.
function trackForeignChanges(docs, prefix) {
  const ids = new Set();
  docs.forEach(function (entry) {
    const key = prefix + entry.id;
    const json = JSON.stringify(entry.data);
    ids.add(key);
    if (session.seenDocs.get(key) !== json && entry.data.updatedBy !== session.uid) session.foreignChange = true;
    session.seenDocs.set(key, json);
  });
  Array.from(session.seenDocs.keys()).forEach(function (key) {
    if (!key.startsWith(prefix) || ids.has(key)) return;
    session.seenDocs.delete(key);
    if (!session.ownDeletes.has(key.slice(prefix.length))) session.foreignChange = true;
  });
}

function detachListeners() {
  clearTimeout(syncDebounceTimer);
  syncDebounceTimer = null;
  while (session.unsubscribers.length > 0) {
    const unsub = session.unsubscribers.pop();
    try { unsub(); } catch { /* ignore */ }
  }
}

function resetSessionState() {
  detachListeners();
  session.active = false;
  session.busy = false;
  session.status = "idle";
  session.code = null;
  session.uid = null;
  session.users.clear();
  session.hasMembersSnapshot = false;
  session.hasRoomSnapshot = false;
  session.hasElementsSnapshot = false;
  session.roomData = null;
  session.elementDocs = [];
  session.knownElementIds.clear();
  session.lastSyncedProject = null;
  session.pendingRetry.clear();
  session.needsFullResync = false;
  session.lastSentSelectedId = null;
  session.ownProject = null;
  session.seenDocs.clear();
  session.ownDeletes.clear();
  session.foreignChange = false;
  session.closing = false;
  session.beforeRemoval = null;
  syncRoomUrl(null);
  renderRemoteSelections();
}

// Ends the session. A visitor gets their own lapbook back; returns the room copy to offer.
function endRoom() {
  const own = session.ownProject;
  const room = own && session.hasElementsSnapshot && session.roomData ? extractProjectData(state.project) : null;
  resetSessionState();
  if (!own) {
    if (app.resumeLocalStorage) app.resumeLocalStorage();
    return null;
  }
  if (app.restoreOwnProject) app.restoreOwnProject(own);
  return room && JSON.stringify(room) !== JSON.stringify(extractProjectData(own)) ? room : null;
}

function offerRoomCopy(room) {
  if (room && app.keepRoomCopy) {
    closeCollabModal(); // it would cover the dialog
    app.keepRoomCopy(room).catch(function (err) { console.warn("Could not keep the room copy:", err); });
  }
}

function handleListenerFailure(error, opType, path, fallbackMessage) {
  try {
    handleFirestoreError(error, opType, path);
  } catch {
    // Structured error has been logged by handleFirestoreError.
  }
  session.status = "error";
  showCollabError(fallbackMessage);
  renderCollabUi();
}

function attachRoomListeners(code, isNewlyCreated) {
  const { db } = getFirebaseServices();
  if (!db || !isSignedIn()) return;

  detachListeners();
  // Visitors keep their own lapbook aside; the creator's lapbook is the room.
  session.ownProject = isNewlyCreated ? null : cloneData(state.project);
  session.lastSyncedProject = null;
  session.seenDocs.clear();
  session.ownDeletes.clear();
  session.foreignChange = false;
  session.active = true;
  session.status = "connecting";
  session.code = code;
  session.uid = authState.user.uid;
  session.hasMembersSnapshot = false;
  session.hasRoomSnapshot = false;
  session.hasElementsSnapshot = false;
  session.roomData = null;
  session.elementDocs = [];
  session.knownElementIds.clear();
  session.pendingRetry.clear();
  session.needsFullResync = false;
  session.lastSentSelectedId = null;
  pendingInviteCode = null;
  syncRoomUrl(code);
  renderCollabUi();

  let didResetHistory = isNewlyCreated;
  const roomPath = "rooms/" + code;
  const membersPath = "rooms/" + code + "/members";
  const elementsPath = "rooms/" + code + "/elements";

  const unsubRoom = onSnapshot(
    doc(db, "rooms", code),
    function (snap) {
      if (!session.active || session.code !== code) return;
      if (session.closing) return;
      if (!snap.exists()) {
        // Snapshots from our own cache may not know the room yet.
        if (snap.metadata && snap.metadata.fromCache) return;
        showToast(t("Der gemeinsame Raum wurde geschlossen."));
        restoreBeforeRemoval();
        const room = endRoom();
        renderCollabUi();
        offerRoomCopy(room);
        dropGuest();
        return;
      }
      session.roomData = snap.data();
      trackForeignChanges([{ id: code, data: session.roomData }], "room:");
      session.hasRoomSnapshot = true;
      session.status = syncHasProblem() ? "error" : "connected";
      if (session.hasElementsSnapshot) {
        const shouldReset = !didResetHistory;
        didResetHistory = true;
        applyRemoteSnapshotToState(shouldReset);
      }
      renderCollabUi();
    },
    function (err) {
      handleListenerFailure(err, OperationType.GET, roomPath, t("Verbindung zum Raum unterbrochen."));
    }
  );

  const membersQuery = query(
    collection(db, "rooms", code, "members"),
    where("roomId", "==", code),
    limit(20)
  );
  const unsubMembers = onSnapshot(
    membersQuery,
    function (snap) {
      if (!session.active || session.code !== code) return;
      const prevUsers = new Map(session.users);
      session.users.clear();
      snap.forEach(function (docSnap) {
        const data = docSnap.data();
        if (!data || !data.uid) return;
        session.users.set(data.uid, {
          uid: data.uid,
          name: memberName(data.name),
          color: sanitizeColor(data.color),
          selectedId: typeof data.selectedId === "string" && data.selectedId ? data.selectedId : null
        });
      });

      if (session.hasMembersSnapshot) {
        session.users.forEach(function (user, uid) {
          if (uid !== session.uid && !prevUsers.has(uid)) {
            showToast(user.name + t(" ist beigetreten"));
          }
        });
        prevUsers.forEach(function (user, uid) {
          if (uid !== session.uid && !session.users.has(uid)) {
            showToast(user.name + t(" hat den Raum verlassen"));
          }
        });
      }
      session.hasMembersSnapshot = true;
      numberGuest(snap);
      renderCollabUi();
      renderRemoteSelections();
    },
    function (err) {
      handleListenerFailure(err, OperationType.LIST, membersPath, t("Teilnehmenden-Liste konnte nicht geladen werden."));
    }
  );

  const elementsQuery = query(
    collection(db, "rooms", code, "elements"),
    where("roomId", "==", code),
    limit(500)
  );
  const unsubElements = onSnapshot(
    elementsQuery,
    function (snap) {
      if (!session.active || session.code !== code || session.closing) return;
      const docs = [];
      const tracked = [];
      const ids = new Set();
      snap.forEach(function (docSnap) {
        const data = docSnap.data();
        if (data) {
          docs.push(data);
          tracked.push({ id: docSnap.id, data: data });
          ids.add(docSnap.id);
        }
      });
      // A deleted room empties the list before we learn it is gone.
      const removed = Array.from(session.knownElementIds).some(function (id) { return !ids.has(id); });
      if (removed && (!session.beforeRemoval || Date.now() - session.beforeRemoval.at > 5000)) {
        session.beforeRemoval = { project: extractProjectData(state.project), at: Date.now() };
      }
      trackForeignChanges(tracked, "element:");
      session.elementDocs = docs;
      session.knownElementIds = ids;
      session.hasElementsSnapshot = true;
      session.status = syncHasProblem() ? "error" : "connected";
      if (session.hasRoomSnapshot) {
        const shouldReset = !didResetHistory;
        didResetHistory = true;
        applyRemoteSnapshotToState(shouldReset);
      }
      renderCollabUi();
    },
    function (err) {
      handleListenerFailure(err, OperationType.LIST, elementsPath, t("Lapbook-Elemente konnten nicht synchronisiert werden."));
    }
  );

  session.unsubscribers.push(unsubRoom, unsubMembers, unsubElements);
}

function readNameFromInput() {
  const input = document.getElementById("collab-name");
  if (input) {
    profile.name = input.value.trim().slice(0, 24);
    saveProfile();
  }
  const fallback = authState.user && authState.user.displayName ? authState.user.displayName : t("Gast");
  return sanitizeDisplayName(profile.name, sanitizeDisplayName(fallback));
}

// Gives a new guest the lowest free number.
function numberGuest(snap) {
  const names = [];
  let own = null;
  snap.forEach(function (docSnap) {
    const data = docSnap.data();
    if (data.uid === session.uid) own = data.name;
    else names.push(data.name);
  });
  if (own !== "#0" || !canWriteFirestore()) return;
  let number = 1;
  while (names.includes("#" + number)) number += 1;
  const { db } = getFirebaseServices();
  const path = "rooms/" + session.code + "/members/" + session.uid;
  updateDoc(
    doc(db, "rooms", session.code, "members", session.uid),
    serializeMemberProfileUpdate({ name: "#" + number, color: profile.color, timestamp: serverTimestamp() })
  ).catch(function (err) { logWriteError(err, OperationType.UPDATE, path); });
}

// Guest accounts are not kept after leaving.
function dropGuest() {
  deleteGuest().catch(function (err) { console.warn("Could not delete the guest account:", err); });
}

function isRoomOwner() {
  return Boolean(session.active && session.roomData && session.roomData.ownerId === session.uid && isVerifiedUser());
}

// Puts back what a deleted room had before its elements vanished.
function restoreBeforeRemoval() {
  const backup = session.beforeRemoval;
  if (!backup || Date.now() - backup.at > 5000) return;
  state.project = Object.assign(cloneData(backup.project), { selectedId: null });
  if (app.resetHistoryBase) app.resetHistoryBase();
  if (app.renderStage) app.renderStage();
  if (app.renderInspector) app.renderInspector();
}

// Removes the room with all its contents from the database.
async function deleteRoom() {
  if (!isRoomOwner()) return;
  const code = session.code;
  const uid = session.uid;
  closeCollabModal(); // it would cover the dialog
  const ok = await confirmAction({
    title: t("Raum löschen?"),
    message: t("Der Raum und sein Inhalt werden für alle dauerhaft aus der Datenbank gelöscht."),
    confirmLabel: t("Löschen"),
    danger: true
  });
  if (!ok || session.code !== code) return;

  const { db } = getFirebaseServices();
  session.busy = true;
  session.closing = true;
  clearTimeout(syncDebounceTimer);
  renderCollabUi();

  try {
    await syncChain;
    const found = await Promise.all(["elements", "members"].map(function (name) {
      return getDocs(query(collection(db, "rooms", code, name), where("roomId", "==", code), limit(500)));
    }));
    const refs = [];
    found.forEach(function (snap) {
      snap.forEach(function (docSnap) { refs.push(docSnap.ref); });
    });
    refs.push(doc(db, "rooms", code));
    // The room goes in the last batch; the rules need it for deleting the rest.
    for (let i = 0; i < refs.length; i += BATCH_CHUNK_LIMIT) {
      const batch = writeBatch(db);
      refs.slice(i, i + BATCH_CHUNK_LIMIT).forEach(function (ref) { batch.delete(ref); });
      await batch.commit();
    }
    if (session.code !== code || session.uid !== uid) return;
    const room = endRoom();
    session.busy = false;
    renderCollabUi();
    showToast(t("Raum gelöscht"));
    offerRoomCopy(room);
  } catch (err) {
    logWriteError(err, OperationType.DELETE, "rooms/" + code);
    session.busy = false;
    session.closing = false;
    openCollabModal();
    showCollabError(t("Raum konnte nicht gelöscht werden. Bitte versuche es erneut."));
  }
}

async function startNewRoom() {
  showCollabError("");
  const { db } = getFirebaseServices();
  if (!db || !isVerifiedUser()) {
    showCollabError(t("Bitte melde dich zuerst mit Google an."));
    return;
  }

  session.busy = true;
  renderCollabUi();
  const uid = authState.user.uid;
  const name = readNameFromInput();

  try {
    let code = null;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const candidate = generateRoomCode();
      const candidatePath = "rooms/" + candidate;
      let existingSnap;
      try {
        existingSnap = await getDoc(doc(db, "rooms", candidate));
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, candidatePath);
      }
      if (!existingSnap.exists()) {
        code = candidate;
        break;
      }
    }
    if (!code) {
      throw new Error(t("Kein freier Raumcode verfügbar. Bitte versuche es erneut."));
    }

    await shrinkProjectImages(state.project);
    const projectData = extractProjectData(state.project);
    const ts = serverTimestamp();

    // Atomic batch: create room + owner membership together (satisfies Pillar 7 existsAfter rule).
    const roomBatch = writeBatch(db);
    roomBatch.set(
      doc(db, "rooms", code),
      serializeRoomCreatePayload(projectData, { code, uid, timestamp: ts })
    );
    roomBatch.set(
      doc(db, "rooms", code, "members", uid),
      serializeMemberCreatePayload({
        uid,
        roomId: code,
        name,
        color: profile.color,
        selectedId: state.project.selectedId || "",
        timestamp: ts
      })
    );
    try {
      await roomBatch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, "rooms/" + code);
    }

    // Write initial elements in bounded chunks now that owner membership exists.
    // If a chunk fails, remove everything written so far instead of leaving a half-created room.
    const elements = Array.isArray(projectData.elements) ? projectData.elements : [];
    const attemptedIds = [];
    try {
      for (let offset = 0; offset < elements.length; offset += BATCH_CHUNK_LIMIT) {
        const chunk = elements.slice(offset, offset + BATCH_CHUNK_LIMIT);
        const elBatch = writeBatch(db);
        chunk.forEach(function (el, idx) {
          const order = offset + idx;
          const payload = serializeElementCreatePayload(el, {
            roomId: code,
            order,
            uid,
            timestamp: serverTimestamp()
          });
          attemptedIds.push(payload.id);
          elBatch.set(doc(db, "rooms", code, "elements", payload.id), payload);
        });
        await elBatch.commit();
      }
    } catch (err) {
      logWriteError(err, OperationType.CREATE, "rooms/" + code + "/elements");
      await rollbackNewRoom(db, code, uid, attemptedIds);
      throw err;
    }

    session.busy = false;
    attachRoomListeners(code, true);
    showToast(t("Raum {code} erstellt", { code: code }));
  } catch {
    session.busy = false;
    showCollabError(t("Raum konnte nicht erstellt werden. Bitte versuche es erneut."));
    renderCollabUi();
  }
}

async function joinExistingRoom(rawCode) {
  showCollabError("");
  const code = sanitizeRoomCode(rawCode);
  if (!code) {
    showCollabError(t("Bitte gib einen 6-stelligen Raumcode ein (z. B. K4M9QP)."));
    const input = document.getElementById("collab-join-code");
    if (input) input.focus();
    return;
  }

  session.busy = true;
  renderCollabUi();
  const roomPath = "rooms/" + code;

  try {
    if (!isSignedIn()) {
      authState.user = await signInGuest();
      authState.ready = true;
    }
    const { db } = getFirebaseServices();
    const uid = authState.user.uid;
    const name = authState.user.isAnonymous ? "#0" : readNameFromInput();
    const memberPath = "rooms/" + code + "/members/" + uid;
    let roomSnap;
    try {
      roomSnap = await getDoc(doc(db, "rooms", code));
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, roomPath);
    }

    if (!roomSnap.exists()) {
      session.busy = false;
      showCollabError(t("Raum „{code}“ wurde nicht gefunden. Prüfe den Code.", { code: code }));
      renderCollabUi();
      return;
    }

    const memberRef = doc(db, "rooms", code, "members", uid);
    let alreadyMember = false;
    try {
      const existingMember = await getDoc(memberRef);
      alreadyMember = existingMember.exists();
    } catch {
      // Non-members cannot read /members/{uid} before joining; proceed directly to create.
      alreadyMember = false;
    }

    if (alreadyMember) {
      try {
        await updateDoc(memberRef, {
          name,
          color: sanitizeColor(profile.color),
          selectedId: "",
          updatedAt: serverTimestamp()
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, memberPath);
      }
    } else {
      try {
        await setDoc(
          memberRef,
          serializeMemberCreatePayload({
            uid,
            roomId: code,
            name,
            color: profile.color,
            selectedId: "",
            timestamp: serverTimestamp()
          })
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, memberPath);
      }
    }

    session.busy = false;
    attachRoomListeners(code, false);
    showToast(t("Raum {code} beigetreten", { code: code }));
  } catch {
    session.busy = false;
    showCollabError(t("Beitritt zum Raum fehlgeschlagen. Bitte versuche es erneut."));
    renderCollabUi();
  }
}

export async function leaveRoom(silent) {
  if (!session.active) return;
  const code = session.code;
  const uid = session.uid;
  const { db } = getFirebaseServices();
  const visiting = Boolean(session.ownProject);

  const room = endRoom();
  renderCollabUi();

  if (db && code && uid && isSignedIn()) {
    const memberPath = "rooms/" + code + "/members/" + uid;
    const removal = deleteDoc(doc(db, "rooms", code, "members", uid)).catch(function (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, memberPath);
      } catch {
        // Ignore cleanup errors when leaving
      }
    });
    // Offline the delete never settles, so do not wait forever.
    await Promise.race([removal, new Promise(function (resolve) { setTimeout(resolve, 3000); })]);
  }
  dropGuest();

  if (!silent) {
    showToast(visiting ? t("Raum verlassen") : t("Raum verlassen – Änderungen bleiben lokal erhalten"));
  }
  // Not awaited: signing out must not wait for the dialog.
  offerRoomCopy(room);
}

export function isCollabActive() {
  return session.active;
}

function syncHasProblem() {
  return session.needsFullResync || session.pendingRetry.size > 0;
}

// Records a failed write so the next sync retries it. Ignored if the room changed meanwhile.
function markSyncFailed(code, options) {
  if (session.code !== code) return;
  const opts = options || {};
  if (opts.fullResync) session.needsFullResync = true;
  if (Array.isArray(opts.elementIds)) {
    opts.elementIds.forEach(function (id) { session.pendingRetry.add(id); });
  }
  session.status = "error";
  updateSaveStateBadge();
}

function logWriteError(err, operationType, path) {
  try {
    handleFirestoreError(err, operationType, path);
  } catch {
    // handleFirestoreError logs and rethrows; the caller records the failure and continues.
  }
}

// Removes a room that was created but could not be filled. Best effort, the rules limit what we may delete.
async function rollbackNewRoom(db, code, uid, elementIds) {
  for (let i = 0; i < elementIds.length; i += BATCH_CHUNK_LIMIT) {
    const batch = writeBatch(db);
    elementIds.slice(i, i + BATCH_CHUNK_LIMIT).forEach(function (id) {
      batch.delete(doc(db, "rooms", code, "elements", id));
    });
    try {
      await batch.commit();
    } catch {
      // Ignored, see above.
    }
  }
  try {
    await deleteDoc(doc(db, "rooms", code, "members", uid));
  } catch {
    // Ignored, see above.
  }
  try {
    await deleteDoc(doc(db, "rooms", code));
  } catch {
    // Ignored, see above.
  }
}

async function commitProjectDiffToFirestore(prevSnapshot, nextSnapshot) {
  const code = session.code;
  if (!canWriteFirestore()) {
    markSyncFailed(code, { fullResync: true });
    return;
  }
  const { db } = getFirebaseServices();
  const uid = session.uid;
  const actions = diffProjectChanges(prevSnapshot, nextSnapshot);
  if (actions.length === 0) return;

  const indexById = new Map();
  nextSnapshot.elements.forEach(function (el, idx) {
    indexById.set(el.id, idx);
  });

  // A failed action is recorded and the loop goes on, so one bad write does not drop the rest.
  for (const action of actions) {
    if (!canWriteFirestore() || session.code !== code) {
      markSyncFailed(code, { fullResync: true });
      return;
    }

    if (action.type === "project:meta") {
      const path = "rooms/" + code;
      try {
        await updateDoc(
          doc(db, "rooms", code),
          serializeRoomMetaUpdate({
            title: action.title,
            paper: action.paper,
            guides: action.guides,
            uid,
            timestamp: serverTimestamp()
          })
        );
      } catch (err) {
        logWriteError(err, OperationType.UPDATE, path);
        markSyncFailed(code, { fullResync: true });
      }
    } else if (action.type === "cover:update") {
      const path = "rooms/" + code;
      try {
        await updateDoc(
          doc(db, "rooms", code),
          serializeRoomCoverUpdate(action.cover, {
            uid,
            timestamp: serverTimestamp()
          })
        );
      } catch (err) {
        logWriteError(err, OperationType.UPDATE, path);
        markSyncFailed(code, { fullResync: true });
      }
    } else if (action.type === "element:delete") {
      const id = action.id;
      if (!VALID_ID_RE.test(id)) continue;
      const path = "rooms/" + code + "/elements/" + id;
      try {
        session.ownDeletes.add(id);
        await deleteDoc(doc(db, "rooms", code, "elements", id));
        session.knownElementIds.delete(id);
        session.pendingRetry.delete(id);
      } catch (err) {
        logWriteError(err, OperationType.DELETE, path);
        markSyncFailed(code, { elementIds: [id] });
      }
    } else if (action.type === "element:upsert" && action.element) {
      const id = sanitizeElementId(action.element.id);
      const order = indexById.has(id) ? indexById.get(id) : nextSnapshot.elements.length;
      const elRef = doc(db, "rooms", code, "elements", id);
      const path = "rooms/" + code + "/elements/" + id;
      const isUpdate = session.knownElementIds.has(id);
      try {
        if (isUpdate) {
          await updateDoc(
            elRef,
            serializeElementUpdatePayload(action.element, {
              order,
              uid,
              timestamp: serverTimestamp()
            })
          );
        } else {
          await setDoc(
            elRef,
            serializeElementCreatePayload(action.element, {
              roomId: code,
              order,
              uid,
              timestamp: serverTimestamp()
            })
          );
          session.knownElementIds.add(id);
        }
        session.pendingRetry.delete(action.element.id);
      } catch (err) {
        logWriteError(err, isUpdate ? OperationType.UPDATE : OperationType.CREATE, path);
        markSyncFailed(code, { elementIds: [action.element.id] });
      }
    } else if (action.type === "element:reorder" && Array.isArray(action.order)) {
      const batch = writeBatch(db);
      let writes = 0;
      action.order.forEach(function (id, idx) {
        if (!session.knownElementIds.has(id) || !VALID_ID_RE.test(id)) return;
        batch.update(doc(db, "rooms", code, "elements", id), {
          order: idx,
          updatedBy: uid,
          updatedAt: serverTimestamp()
        });
        writes += 1;
      });
      if (writes > 0) {
        try {
          await batch.commit();
        } catch (err) {
          logWriteError(err, OperationType.UPDATE, "rooms/" + code + "/elements");
          markSyncFailed(code, { fullResync: true });
        }
      }
    } else if (action.type === "project:replace" && action.project) {
      const target = action.project;
      let replaceOk = true;
      const roomUpdate = Object.assign(
        serializeRoomMetaUpdate({
          title: target.title,
          paper: target.paper,
          guides: target.guides,
          uid,
          timestamp: serverTimestamp()
        }),
        serializeRoomCoverUpdate(target.cover, {
          uid,
          timestamp: serverTimestamp()
        })
      );
      try {
        await updateDoc(doc(db, "rooms", code), roomUpdate);
      } catch (err) {
        logWriteError(err, OperationType.UPDATE, "rooms/" + code);
        replaceOk = false;
      }

      const nextIds = new Set(target.elements.map(function (el) { return sanitizeElementId(el.id); }));
      const toDelete = Array.from(session.knownElementIds).filter(function (id) { return !nextIds.has(id); });
      for (let i = 0; i < toDelete.length; i += BATCH_CHUNK_LIMIT) {
        const batch = writeBatch(db);
        const chunk = toDelete.slice(i, i + BATCH_CHUNK_LIMIT);
        chunk.forEach(function (id) {
          session.ownDeletes.add(id);
          batch.delete(doc(db, "rooms", code, "elements", id));
        });
        try {
          await batch.commit();
          chunk.forEach(function (id) { session.knownElementIds.delete(id); });
        } catch (err) {
          logWriteError(err, OperationType.DELETE, "rooms/" + code + "/elements");
          replaceOk = false;
        }
      }

      for (let i = 0; i < target.elements.length; i += BATCH_CHUNK_LIMIT) {
        const batch = writeBatch(db);
        const chunk = target.elements.slice(i, i + BATCH_CHUNK_LIMIT);
        const added = [];
        chunk.forEach(function (el, idx) {
          const order = i + idx;
          const id = sanitizeElementId(el.id);
          const ref = doc(db, "rooms", code, "elements", id);
          if (session.knownElementIds.has(id)) {
            batch.update(
              ref,
              serializeElementUpdatePayload(el, { order, uid, timestamp: serverTimestamp() })
            );
          } else {
            batch.set(
              ref,
              serializeElementCreatePayload(el, { roomId: code, order, uid, timestamp: serverTimestamp() })
            );
            added.push(id);
          }
        });
        try {
          await batch.commit();
          added.forEach(function (id) { session.knownElementIds.add(id); });
        } catch (err) {
          logWriteError(err, OperationType.WRITE, "rooms/" + code + "/elements");
          replaceOk = false;
        }
      }

      if (replaceOk) {
        // The full replace reached the server, so nothing is left to retry.
        session.needsFullResync = false;
        session.pendingRetry.clear();
      } else {
        markSyncFailed(code, { fullResync: true });
      }
    }
  }

  if (session.code === code && !syncHasProblem() && session.status === "error") {
    session.status = "connected";
    updateSaveStateBadge();
  }
}

function flushProjectSync() {
  if (!canWriteFirestore() || isApplyingRemote) return;
  const code = session.code;
  const next = extractProjectData(state.project);
  // After a failed write the baseline is rebased so the failed parts show up in the next diff.
  const base = session.needsFullResync
    ? null
    : rebaseForRetries(session.lastSyncedProject, next, session.pendingRetry);
  const preview = diffProjectChanges(base, next);
  if (preview.length === 0) return;

  session.lastSyncedProject = next;
  syncChain = syncChain
    .then(function () {
      return commitProjectDiffToFirestore(base, next);
    })
    .catch(function () {
      markSyncFailed(code, { fullResync: true });
    });
}

export function notifyCollabProjectChanged(forceImmediate) {
  if (!session.active || isApplyingRemote || !canWriteFirestore()) return;
  clearTimeout(syncDebounceTimer);
  syncDebounceTimer = null;
  if (forceImmediate === true) {
    flushProjectSync();
    return;
  }
  syncDebounceTimer = window.setTimeout(function () {
    syncDebounceTimer = null;
    flushProjectSync();
  }, SYNC_DEBOUNCE_MS);
}

export function notifyCollabSelection(selectedId) {
  if (!canWriteFirestore() || isApplyingRemote) return;
  const cleanId = typeof selectedId === "string" && VALID_ID_RE.test(selectedId) ? selectedId : "";
  if (cleanId === session.lastSentSelectedId) return;
  session.lastSentSelectedId = cleanId;
  const { db } = getFirebaseServices();
  const path = "rooms/" + session.code + "/members/" + session.uid;
  updateDoc(
    doc(db, "rooms", session.code, "members", session.uid),
    serializeMemberSelectionUpdate({
      selectedId: cleanId,
      timestamp: serverTimestamp()
    })
  ).catch(function (err) {
    try {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } catch {
      // Ignore transient selection sync failure
    }
  });
}

function syncProfileToActiveRoom() {
  if (!canWriteFirestore() || !isVerifiedUser()) return;
  const { db } = getFirebaseServices();
  const path = "rooms/" + session.code + "/members/" + session.uid;
  updateDoc(
    doc(db, "rooms", session.code, "members", session.uid),
    serializeMemberProfileUpdate({
      name: readNameFromInput(),
      color: profile.color,
      timestamp: serverTimestamp()
    })
  ).catch(function (err) {
    try {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } catch {
      // Logged via handleFirestoreError
    }
  });
}

export function openCollabModal(prefillCode) {
  const modal = document.getElementById("collab-modal");
  if (!modal) return;
  showCollabError(authState.error || "");
  const nameInput = document.getElementById("collab-name");
  if (nameInput && nameInput.value !== profile.name) nameInput.value = profile.name;
  syncColorSwatches();
  const codeInput = document.getElementById("collab-join-code");
  if (prefillCode) {
    pendingInviteCode = prefillCode;
    if (codeInput) codeInput.value = prefillCode;
  }
  renderCollabUi();
  collabReturnFocus = document.activeElement;
  modal.hidden = false;
  initFirebase().then(renderCollabUi);

  if (!isVerifiedUser() && !session.active) {
    if (prefillCode) document.getElementById("collab-join-btn").focus();
    else if (codeInput) codeInput.focus();
  } else if (session.active) {
    const closeBtn = document.getElementById("collab-modal-close");
    if (closeBtn) closeBtn.focus();
  } else if (prefillCode && nameInput && !profile.name) {
    nameInput.focus();
  } else if (prefillCode) {
    const joinBtn = document.getElementById("collab-join-btn");
    if (joinBtn) joinBtn.focus();
  } else if (nameInput) {
    nameInput.focus();
  }
}

export function isCollabOpen() {
  const modal = document.getElementById("collab-modal");
  return Boolean(modal && !modal.hidden);
}

export function closeCollabModal() {
  const modal = document.getElementById("collab-modal");
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  renderCollabUi();
  if (collabReturnFocus && typeof collabReturnFocus.focus === "function") collabReturnFocus.focus();
  collabReturnFocus = null;
}

function syncColorSwatches() {
  document.querySelectorAll("[data-collab-color]").forEach(function (btn) {
    const active = btn.dataset.collabColor.toLowerCase() === profile.color.toLowerCase();
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

async function copyText(text, successMsg) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
      return;
    }
  } catch {
    // Fall back to temporary textarea copy below
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  try {
    document.execCommand("copy");
    showToast(successMsg);
  } catch {
    showToast(t("Kopieren nicht möglich – Code: {code}", { code: text }));
  }
  area.remove();
}

export function initCollab(context) {
  Object.assign(app, context);

  const collabBtn = document.getElementById("collab-button");
  const modal = document.getElementById("collab-modal");
  const closeBtn = document.getElementById("collab-modal-close");
  const signInBtn = document.getElementById("collab-google-signin");
  const signOutBtn = document.getElementById("collab-signout-btn");
  const nameInput = document.getElementById("collab-name");
  const createBtn = document.getElementById("collab-create-btn");
  const joinForm = document.getElementById("collab-join-form");
  const codeInput = document.getElementById("collab-join-code");
  const copyCodeBtn = document.getElementById("collab-copy-code");
  const copyLinkBtn = document.getElementById("collab-copy-link");
  const leaveBtn = document.getElementById("collab-leave-btn");

  if (nameInput) {
    nameInput.value = profile.name;
    nameInput.addEventListener("input", function () {
      profile.name = nameInput.value.slice(0, 24);
      saveProfile();
    });
  }

  document.querySelectorAll("[data-collab-color]").forEach(function (button) {
    button.addEventListener("click", function () {
      profile.color = sanitizeColor(button.dataset.collabColor);
      saveProfile();
      syncColorSwatches();
      syncProfileToActiveRoom();
    });
  });
  syncColorSwatches();

  if (collabBtn) collabBtn.addEventListener("click", function () { openCollabModal(); });
  if (closeBtn) closeBtn.addEventListener("click", closeCollabModal);
  if (modal) {
    modal.addEventListener("click", function (event) {
      if (event.target === modal) closeCollabModal();
    });
  }

  if (signInBtn) {
    signInBtn.addEventListener("click", async function () {
      showCollabError("");
      authState.signingIn = true;
      renderCollabUi();
      try {
        await signInWithGoogle();
      } catch (error) {
        showCollabError(mapAuthError(error));
      } finally {
        authState.signingIn = false;
        renderCollabUi();
      }
    });
  }

  if (signOutBtn) {
    signOutBtn.addEventListener("click", async function () {
      if (session.active) {
        await leaveRoom(true);
      }
      try {
        await signOutUser();
        showToast(t("Abgemeldet"));
      } catch {
        showCollabError(t("Abmelden fehlgeschlagen."));
      }
      renderCollabUi();
    });
  }

  if (createBtn) createBtn.addEventListener("click", function () { startNewRoom(); });
  if (codeInput) {
    codeInput.addEventListener("input", function () {
      codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    });
  }
  if (joinForm) {
    joinForm.addEventListener("submit", function (event) {
      event.preventDefault();
      joinExistingRoom(codeInput ? codeInput.value : "");
    });
  }
  if (copyCodeBtn) {
    copyCodeBtn.addEventListener("click", function () {
      if (session.code) copyText(session.code, t("Raumcode kopiert"));
    });
  }
  if (copyLinkBtn) {
    copyLinkBtn.addEventListener("click", function () {
      if (session.code) copyText(buildInviteUrl(session.code), t("Einladungslink kopiert"));
    });
  }
  const deleteBtn = document.getElementById("collab-delete-btn");
  if (deleteBtn) deleteBtn.addEventListener("click", function () { deleteRoom(); });
  if (leaveBtn) leaveBtn.addEventListener("click", function () { leaveRoom(false); });

  subscribeAuth(function (nextAuth) {
    const wasSignedIn = isSignedIn();
    authState.ready = nextAuth.authReady;
    authState.user = nextAuth.user;
    authState.error = nextAuth.error;

    if (nextAuth.user && !profile.name && nextAuth.user.displayName) {
      profile.name = sanitizeDisplayName(nextAuth.user.displayName, "");
      saveProfile();
      if (nameInput) nameInput.value = profile.name;
    }

    const lostRoom = session.active && wasSignedIn && (!isSignedIn() || authState.user.uid !== session.uid) ? endRoom() : null;

    renderCollabUi();
    offerRoomCopy(lostRoom);
  });

  // Firebase is loaded when the dialog opens, not before.
  renderCollabUi();

  // If opened with ?room=XXXXXX, prefill and open the collaboration dialog so the user can join immediately.
  try {
    const paramCode = sanitizeRoomCode(new URLSearchParams(window.location.search).get("room"));
    if (paramCode) {
      openCollabModal(paramCode);
    }
  } catch {
    // Ignore malformed URL search
  }
}
