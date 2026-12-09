// Real-time collaboration client: room creation/joining, WebSocket delta sync, live presence, selections & cursors.
import { state } from "./state.js";
import { cloneData, normalizeCover, normalizeElement, defaults } from "./model.js?v=modules-9";
import { diffProjectChanges } from "./collab-diff.js?v=modules-9";
import { showToast } from "./ui.js?v=modules-9";

const PROFILE_KEY = "lapbook-collab-profile-v1";
const ROOM_CODE_RE = /^[A-Z2-9]{6}$/;
const COLLAB_COLORS = ["#7957c8", "#e85d75", "#2a9d8f", "#e07a2f", "#3b82f6", "#c026d3"];

const app = {};

const session = {
  active: false,
  status: "idle", // "idle" | "connecting" | "connected" | "reconnecting"
  code: null,
  clientId: null,
  rev: 0,
  ws: null,
  users: new Map(), // clientId -> { clientId, name, color, selectedId }
  cursors: new Map(), // clientId -> { x, y, visible, closed, ts }
  pendingActions: [],
  reconnectAttempts: 0,
  reconnectTimer: null,
  intentionalClose: false,
  lastSyncedProject: null
};

let isApplyingRemote = false;
let collabReturnFocus = null;
let lastCursorSentAt = 0;
let lastMoveSentAt = 0;
let pendingMoveTimer = null;
let pendingMoveItem = null;
let cursorPruneTimer = null;

function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        name: typeof parsed.name === "string" ? parsed.name.slice(0, 24) : "",
        color: typeof parsed.color === "string" && /^#[0-9a-f]{6}$/i.test(parsed.color)
          ? parsed.color.toLowerCase()
          : COLLAB_COLORS[Math.floor(Math.random() * COLLAB_COLORS.length)]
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

function sanitizeCode(raw) {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toUpperCase().replace(/[\s-]+/g, "");
  return ROOM_CODE_RE.test(cleaned) ? cleaned : null;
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

function getWsUrl() {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return protocol + "//" + window.location.host + "/ws";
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

function updateSaveStateBadge() {
  const saveState = document.getElementById("save-state");
  if (!saveState || !session.active) return;
  const isWarning = session.status !== "connected";
  saveState.classList.toggle("is-warning", isWarning);
  const dot = document.createElement("span");
  dot.className = "save-dot";
  const label = session.status === "connected"
    ? " Live · Raum " + session.code
    : (session.status === "reconnecting" ? " Verbindet neu …" : " Verbindet …");
  saveState.replaceChildren(dot, document.createTextNode(label));
}

function renderCollabUi() {
  const collabBtn = document.getElementById("collab-button");
  const collabLabel = document.getElementById("collab-button-label");
  const avatarsBar = document.getElementById("collab-avatars");
  const setupView = document.getElementById("collab-setup-view");
  const activeView = document.getElementById("collab-active-view");
  const codeDisplay = document.getElementById("collab-room-code");
  const statusBadge = document.getElementById("collab-status-badge");
  const memberList = document.getElementById("collab-member-list");
  const memberCount = document.getElementById("collab-member-count");
  const syncBanner = document.getElementById("sync-banner");

  if (session.active && syncBanner) {
    syncBanner.hidden = true;
  }

  const users = Array.from(session.users.values());

  if (collabBtn) {
    collabBtn.classList.toggle("is-collab-live", session.active);
    collabBtn.setAttribute("aria-expanded", String(isCollabOpen()));
    if (collabLabel) {
      collabLabel.textContent = session.active ? (session.code || "Live") : "Zusammen";
    }
    collabBtn.title = session.active
      ? "Gemeinsamer Raum " + session.code + " (" + users.length + " aktiv)"
      : "Zusammen an einem Lapbook arbeiten";
  }

  if (avatarsBar) {
    avatarsBar.hidden = !session.active || users.length === 0;
    avatarsBar.replaceChildren();
    if (session.active) {
      const visible = users.slice(0, 4);
      visible.forEach(function (user) {
        const chip = document.createElement("span");
        chip.className = "collab-avatar";
        if (user.clientId === session.clientId) chip.classList.add("is-self");
        chip.style.backgroundColor = user.color;
        chip.textContent = initialsFor(user.name);
        chip.title = user.clientId === session.clientId ? user.name + " (Du)" : user.name;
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

  if (setupView) setupView.hidden = session.active;
  if (activeView) activeView.hidden = !session.active;

  if (session.active) {
    if (codeDisplay) codeDisplay.textContent = session.code || "------";
    if (statusBadge) {
      const isOk = session.status === "connected";
      statusBadge.classList.toggle("is-warning", !isOk);
      statusBadge.textContent = isOk
        ? "Live verbunden"
        : (session.status === "reconnecting" ? "Verbindung wird wiederhergestellt …" : "Verbinde …");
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

        if (user.clientId === session.clientId) {
          const selfTag = document.createElement("span");
          selfTag.className = "collab-self-tag";
          selfTag.textContent = "Du";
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
    if (user.clientId === session.clientId || !user.selectedId) return;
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

function renderRemoteCursors() {
  const layer = document.getElementById("collab-cursors");
  if (!layer) return;
  if (!session.active || state.closed) {
    layer.replaceChildren();
    return;
  }

  const now = Date.now();
  const activeIds = new Set();

  session.cursors.forEach(function (cursor, clientId) {
    if (clientId === session.clientId) return;
    const user = session.users.get(clientId);
    if (!user || !cursor.visible || cursor.closed || now - cursor.ts > 6000) return;
    activeIds.add(clientId);

    let el = layer.querySelector('[data-cursor-id="' + CSS.escape(clientId) + '"]');
    if (!el) {
      el = document.createElement("div");
      el.className = "collab-cursor";
      el.dataset.cursorId = clientId;
      el.setAttribute("aria-hidden", "true");

      const svgNS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNS, "svg");
      svg.setAttribute("class", "collab-cursor-arrow");
      svg.setAttribute("width", "16");
      svg.setAttribute("height", "16");
      svg.setAttribute("viewBox", "0 0 16 16");
      const path = document.createElementNS(svgNS, "path");
      path.setAttribute("d", "M2 1.5 L13.5 7.5 L8.2 9.1 L6.2 14.2 Z");
      path.setAttribute("stroke", "#ffffff");
      path.setAttribute("stroke-width", "1.4");
      path.setAttribute("stroke-linejoin", "round");
      svg.append(path);

      const label = document.createElement("span");
      label.className = "collab-cursor-label";

      el.append(svg, label);
      layer.append(el);
    }

    const pathNode = el.querySelector("path");
    const labelNode = el.querySelector(".collab-cursor-label");
    if (pathNode) pathNode.setAttribute("fill", user.color);
    if (labelNode) {
      labelNode.style.backgroundColor = user.color;
      labelNode.textContent = user.name;
    }
    el.style.left = (cursor.x / 10) + "%";
    el.style.top = (cursor.y / 7) + "%";
  });

  Array.from(layer.children).forEach(function (child) {
    if (!activeIds.has(child.dataset.cursorId)) child.remove();
  });
}

function sendMessage(payload) {
  if (!session.active) return;
  if (session.ws && session.ws.readyState === WebSocket.OPEN) {
    session.ws.send(JSON.stringify(payload));
  } else if (payload.type !== "cursor:move" && payload.type !== "selection:change") {
    if (session.pendingActions.length < 40) {
      session.pendingActions.push(payload);
    }
  }
}

function isInspectorFocused() {
  const inspector = document.getElementById("inspector-content");
  return Boolean(inspector && document.activeElement && inspector.contains(document.activeElement));
}

function applyRemoteProject(projectData) {
  const prevSelected = state.project.selectedId;
  const elements = Array.isArray(projectData.elements)
    ? projectData.elements.map(function (el) { return normalizeElement(el, false); })
    : [];
  state.project = {
    title: String(projectData.title != null ? projectData.title : defaults.title).slice(0, 60),
    paper: /^#[0-9a-f]{6}$/i.test(projectData.paper) ? projectData.paper : defaults.paper,
    guides: projectData.guides !== false,
    cover: normalizeCover(projectData.cover),
    elements: elements,
    selectedId: elements.some(function (el) { return el.id === prevSelected; }) ? prevSelected : null
  };
  const titleInput = document.getElementById("project-title");
  if (titleInput && document.activeElement !== titleInput) {
    titleInput.value = state.project.title;
  }
  session.lastSyncedProject = extractProjectData(state.project);
  if (app.renderStage) app.renderStage();
  if (!isInspectorFocused() && app.renderInspector) app.renderInspector();
  else if (app.updateQuickActions) app.updateQuickActions();
}

function handleServerMessage(msg) {
  if (!msg || typeof msg !== "object") return;

  if (msg.type === "room:error") {
    const errText = msg.message || "Verbindungsfehler im gemeinsamen Raum.";
    showCollabError(errText);
    showToast(errText);
    if (!session.code || session.status === "connecting" || session.status === "reconnecting") {
      cleanupConnection(false);
      renderCollabUi();
    }
    return;
  }

  if (msg.type === "room:init") {
    showCollabError("");
    session.active = true;
    session.status = "connected";
    session.code = msg.code;
    session.clientId = msg.clientId;
    session.rev = msg.rev || 1;
    session.reconnectAttempts = 0;
    session.users.clear();
    if (Array.isArray(msg.users)) {
      msg.users.forEach(function (u) { session.users.set(u.clientId, u); });
    }
    syncRoomUrl(session.code);

    isApplyingRemote = true;
    try {
      applyRemoteProject(msg.project || defaults);
      if (app.resetHistoryBase) app.resetHistoryBase();
    } finally {
      isApplyingRemote = false;
    }

    if (session.pendingActions.length > 0 && session.ws && session.ws.readyState === WebSocket.OPEN) {
      const queued = session.pendingActions.splice(0);
      queued.forEach(function (action) { session.ws.send(JSON.stringify(action)); });
    }
    if (state.project.selectedId) {
      sendMessage({ type: "selection:change", selectedId: state.project.selectedId });
    }

    renderCollabUi();
    renderRemoteSelections();
    renderRemoteCursors();
    return;
  }

  if (msg.type === "room:left") {
    return;
  }

  if (msg.type === "user:joined" && msg.user) {
    session.users.set(msg.user.clientId, msg.user);
    renderCollabUi();
    showToast(msg.user.name + " ist beigetreten");
    return;
  }

  if (msg.type === "user:left" && msg.clientId) {
    const departed = session.users.get(msg.clientId);
    session.users.delete(msg.clientId);
    session.cursors.delete(msg.clientId);
    renderCollabUi();
    renderRemoteSelections();
    renderRemoteCursors();
    if (departed && departed.clientId !== session.clientId) {
      showToast(departed.name + " hat den Raum verlassen");
    }
    return;
  }

  if (msg.type === "user:updated" && msg.user) {
    session.users.set(msg.user.clientId, msg.user);
    renderCollabUi();
    renderRemoteSelections();
    renderRemoteCursors();
    return;
  }

  if (msg.type === "selection:change" && msg.clientId) {
    const user = session.users.get(msg.clientId);
    if (user) {
      user.selectedId = msg.selectedId || null;
      renderRemoteSelections();
    }
    return;
  }

  if (msg.type === "cursor:move" && msg.clientId) {
    session.cursors.set(msg.clientId, {
      x: msg.x,
      y: msg.y,
      visible: msg.visible !== false,
      closed: Boolean(msg.closed),
      ts: Date.now()
    });
    renderRemoteCursors();
    return;
  }

  isApplyingRemote = true;
  try {
    if (typeof msg.rev === "number") session.rev = msg.rev;

    if (msg.type === "element:upsert" && msg.element) {
      const incoming = normalizeElement(msg.element, false);
      const isLocallyDragged = state.drag && state.drag.id === incoming.id;
      const existingIndex = state.project.elements.findIndex(function (el) { return el.id === incoming.id; });
      if (existingIndex >= 0) {
        if (isLocallyDragged) {
          incoming.x = state.project.elements[existingIndex].x;
          incoming.y = state.project.elements[existingIndex].y;
        }
        state.project.elements[existingIndex] = incoming;
      } else {
        const idx = Number.isInteger(msg.index)
          ? Math.max(0, Math.min(msg.index, state.project.elements.length))
          : state.project.elements.length;
        state.project.elements.splice(idx, 0, incoming);
      }
      session.lastSyncedProject = extractProjectData(state.project);
      if (app.renderStage) app.renderStage();
      if (state.project.selectedId === incoming.id && !isInspectorFocused() && app.renderInspector) {
        app.renderInspector();
      } else if (app.updateQuickActions) {
        app.updateQuickActions();
      }
    } else if (msg.type === "element:delete" && msg.id) {
      const before = state.project.elements.length;
      state.project.elements = state.project.elements.filter(function (el) { return el.id !== msg.id; });
      if (state.project.elements.length !== before) {
        const wasSelected = state.project.selectedId === msg.id;
        if (wasSelected) state.project.selectedId = null;
        session.lastSyncedProject = extractProjectData(state.project);
        if (app.renderStage) app.renderStage();
        if (wasSelected && app.renderInspector) app.renderInspector();
        else if (app.updateQuickActions) app.updateQuickActions();
      }
    } else if (msg.type === "element:reorder" && Array.isArray(msg.order)) {
      const byId = new Map(state.project.elements.map(function (el) { return [el.id, el]; }));
      const ordered = [];
      const seen = new Set();
      msg.order.forEach(function (id) {
        if (byId.has(id) && !seen.has(id)) {
          ordered.push(byId.get(id));
          seen.add(id);
        }
      });
      state.project.elements.forEach(function (el) {
        if (!seen.has(el.id)) ordered.push(el);
      });
      state.project.elements = ordered;
      session.lastSyncedProject = extractProjectData(state.project);
      if (app.renderStage) app.renderStage();
      if (app.updateQuickActions) app.updateQuickActions();
    } else if (msg.type === "project:meta") {
      if (typeof msg.title === "string") state.project.title = msg.title.slice(0, 60);
      if (typeof msg.paper === "string" && /^#[0-9a-f]{6}$/i.test(msg.paper)) state.project.paper = msg.paper;
      if (typeof msg.guides === "boolean") state.project.guides = msg.guides;
      const titleInput = document.getElementById("project-title");
      if (titleInput && document.activeElement !== titleInput) {
        titleInput.value = state.project.title;
      }
      session.lastSyncedProject = extractProjectData(state.project);
      if (app.renderStage) app.renderStage();
    } else if (msg.type === "cover:update") {
      state.project.cover = normalizeCover(msg.cover);
      session.lastSyncedProject = extractProjectData(state.project);
      if (app.renderCover) app.renderCover();
      if (state.closed && !isInspectorFocused() && app.renderInspector) app.renderInspector();
    } else if (msg.type === "project:replace" && msg.project) {
      applyRemoteProject(msg.project);
    }
  } finally {
    isApplyingRemote = false;
  }
  renderRemoteSelections();
}

function cleanupConnection(keepRoomMeta) {
  clearTimeout(session.reconnectTimer);
  session.reconnectTimer = null;
  clearTimeout(pendingMoveTimer);
  pendingMoveTimer = null;
  pendingMoveItem = null;
  if (session.ws) {
    session.intentionalClose = true;
    try { session.ws.close(); } catch { /* ignore */ }
    session.ws = null;
  }
  session.cursors.clear();
  if (!keepRoomMeta) {
    session.active = false;
    session.status = "idle";
    session.code = null;
    session.clientId = null;
    session.rev = 0;
    session.users.clear();
    session.pendingActions = [];
    session.lastSyncedProject = null;
    syncRoomUrl(null);
  }
  renderRemoteSelections();
  renderRemoteCursors();
}

function openSocketAndSend(initialMessage) {
  cleanupConnection(true);
  session.intentionalClose = false;
  session.status = session.active ? "reconnecting" : "connecting";
  renderCollabUi();

  let ws;
  try {
    ws = new WebSocket(getWsUrl());
  } catch {
    showCollabError("WebSocket-Verbindung konnte nicht gestartet werden.");
    cleanupConnection(false);
    renderCollabUi();
    return;
  }

  session.ws = ws;

  ws.addEventListener("open", function () {
    if (session.ws !== ws) return;
    ws.send(JSON.stringify(initialMessage));
  });

  ws.addEventListener("message", function (event) {
    if (session.ws !== ws) return;
    let parsed;
    try {
      parsed = JSON.parse(String(event.data));
    } catch {
      return;
    }
    handleServerMessage(parsed);
  });

  ws.addEventListener("close", function () {
    if (session.ws !== ws) return;
    session.ws = null;
    if (session.intentionalClose) return;
    if (!session.active || !session.code) {
      showCollabError("Verbindung zum Server fehlgeschlagen. Läuft der Server?");
      cleanupConnection(false);
      renderCollabUi();
      return;
    }
    session.status = "reconnecting";
    renderCollabUi();
    const delay = Math.min(10000, 1000 * Math.pow(2, session.reconnectAttempts));
    session.reconnectAttempts += 1;
    session.reconnectTimer = window.setTimeout(function () {
      if (!session.active || !session.code) return;
      openSocketAndSend({
        type: "room:join",
        code: session.code,
        name: profile.name || "Gast",
        color: profile.color
      });
    }, delay);
  });

  ws.addEventListener("error", function () {
    // Close event handles fallback & reconnect messaging.
  });
}

function readNameFromInput() {
  const input = document.getElementById("collab-name");
  if (input) {
    profile.name = input.value.trim().slice(0, 24);
    saveProfile();
  }
  return profile.name || "Gast";
}

function startNewRoom() {
  showCollabError("");
  const name = readNameFromInput();
  openSocketAndSend({
    type: "room:create",
    name: name,
    color: profile.color,
    project: extractProjectData(state.project)
  });
}

function joinExistingRoom(rawCode) {
  showCollabError("");
  const code = sanitizeCode(rawCode);
  if (!code) {
    showCollabError("Bitte gib einen 6-stelligen Raumcode ein (z. B. K4M9QP).");
    const input = document.getElementById("collab-join-code");
    if (input) input.focus();
    return;
  }
  const name = readNameFromInput();
  openSocketAndSend({
    type: "room:join",
    code: code,
    name: name,
    color: profile.color
  });
}

export function leaveRoom() {
  if (!session.active) return;
  if (session.ws && session.ws.readyState === WebSocket.OPEN) {
    try { session.ws.send(JSON.stringify({ type: "room:leave" })); } catch { /* ignore */ }
  }
  cleanupConnection(false);
  if (app.resumeLocalStorage) app.resumeLocalStorage();
  renderCollabUi();
  showToast("Raum verlassen – Änderungen bleiben lokal erhalten");
}

export function isCollabActive() {
  return session.active;
}

export function notifyCollabProjectChanged() {
  if (!session.active || isApplyingRemote) return;
  const next = extractProjectData(state.project);
  const actions = diffProjectChanges(session.lastSyncedProject, next);
  session.lastSyncedProject = next;
  actions.forEach(function (action) { sendMessage(action); });
}

export function notifyCollabElementMove(item) {
  if (!session.active || isApplyingRemote || !item) return;
  pendingMoveItem = cloneData(item);
  const flush = function () {
    if (!pendingMoveItem || !session.active) return;
    const toSend = pendingMoveItem;
    pendingMoveItem = null;
    lastMoveSentAt = Date.now();
    if (session.lastSyncedProject && Array.isArray(session.lastSyncedProject.elements)) {
      const idx = session.lastSyncedProject.elements.findIndex(function (el) { return el.id === toSend.id; });
      if (idx >= 0) session.lastSyncedProject.elements[idx] = cloneData(toSend);
    }
    sendMessage({ type: "element:upsert", element: toSend });
  };
  const elapsed = Date.now() - lastMoveSentAt;
  if (elapsed >= 45) {
    clearTimeout(pendingMoveTimer);
    pendingMoveTimer = null;
    flush();
  } else if (!pendingMoveTimer) {
    pendingMoveTimer = window.setTimeout(function () {
      pendingMoveTimer = null;
      flush();
    }, 45 - elapsed);
  }
}

export function notifyCollabSelection(selectedId) {
  if (!session.active || isApplyingRemote) return;
  sendMessage({ type: "selection:change", selectedId: selectedId || null });
}

export function openCollabModal(prefillCode) {
  const modal = document.getElementById("collab-modal");
  if (!modal) return;
  showCollabError("");
  const nameInput = document.getElementById("collab-name");
  if (nameInput && nameInput.value !== profile.name) nameInput.value = profile.name;
  syncColorSwatches();
  const codeInput = document.getElementById("collab-join-code");
  if (prefillCode && codeInput) {
    codeInput.value = prefillCode;
  }
  renderCollabUi();
  collabReturnFocus = document.activeElement;
  modal.hidden = false;
  if (session.active) {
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
    showToast("Kopieren nicht möglich – Code: " + text);
  }
  area.remove();
}

export function initCollab(context) {
  Object.assign(app, context);

  const collabBtn = document.getElementById("collab-button");
  const modal = document.getElementById("collab-modal");
  const closeBtn = document.getElementById("collab-modal-close");
  const nameInput = document.getElementById("collab-name");
  const createBtn = document.getElementById("collab-create-btn");
  const joinForm = document.getElementById("collab-join-form");
  const codeInput = document.getElementById("collab-join-code");
  const copyCodeBtn = document.getElementById("collab-copy-code");
  const copyLinkBtn = document.getElementById("collab-copy-link");
  const leaveBtn = document.getElementById("collab-leave-btn");
  const stage = document.getElementById("lapbook-stage");

  if (nameInput) {
    nameInput.value = profile.name;
    nameInput.addEventListener("input", function () {
      profile.name = nameInput.value.slice(0, 24);
      saveProfile();
    });
  }

  document.querySelectorAll("[data-collab-color]").forEach(function (button) {
    button.addEventListener("click", function () {
      profile.color = button.dataset.collabColor.toLowerCase();
      saveProfile();
      syncColorSwatches();
      if (session.active) {
        sendMessage({ type: "user:update", name: profile.name || "Gast", color: profile.color });
      }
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
  if (createBtn) createBtn.addEventListener("click", startNewRoom);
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
      if (session.code) copyText(session.code, "Raumcode kopiert");
    });
  }
  if (copyLinkBtn) {
    copyLinkBtn.addEventListener("click", function () {
      if (session.code) copyText(buildInviteUrl(session.code), "Einladungslink kopiert");
    });
  }
  if (leaveBtn) leaveBtn.addEventListener("click", leaveRoom);

  if (stage) {
    stage.addEventListener("pointermove", function (event) {
      if (!session.active || state.closed) return;
      const now = Date.now();
      if (now - lastCursorSentAt < 40) return;
      lastCursorSentAt = now;
      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = ((event.clientX - rect.left) / rect.width) * 1000;
      const y = ((event.clientY - rect.top) / rect.height) * 700;
      sendMessage({ type: "cursor:move", x: x, y: y, visible: true, closed: false });
    });
    stage.addEventListener("pointerleave", function () {
      if (!session.active) return;
      sendMessage({ type: "cursor:move", x: 0, y: 0, visible: false, closed: state.closed });
    });
  }

  cursorPruneTimer = window.setInterval(function () {
    if (session.active && session.cursors.size > 0) renderRemoteCursors();
  }, 2500);

  renderCollabUi();

  // If opened with ?room=XXXXXX, prefill and open the collaboration dialog so the user can join immediately.
  try {
    const paramCode = sanitizeCode(new URLSearchParams(window.location.search).get("room"));
    if (paramCode) {
      openCollabModal(paramCode);
    }
  } catch {
    // Ignore malformed URL search
  }
}
