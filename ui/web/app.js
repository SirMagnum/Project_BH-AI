const statusDot = document.getElementById("statusDot");
const statusLabel = document.getElementById("statusLabel");
const toggleBtn = document.getElementById("toggleBtn");
const toggleLabel = toggleBtn.querySelector(".nav-label");
const toggleIconStart = toggleBtn.querySelector(".toggle-icon-start");
const toggleIconStop = toggleBtn.querySelector(".toggle-icon-stop");

const pauseBtn = document.getElementById("pauseBtn");
const pauseLabel = pauseBtn.querySelector(".nav-label");
const pauseIconPause = pauseBtn.querySelector(".pause-icon-pause");
const pauseIconResume = pauseBtn.querySelector(".pause-icon-resume");

const confirmModal = document.getElementById("confirmModal");
const confirmCancelBtn = document.getElementById("confirmCancelBtn");
const confirmStopBtn = document.getElementById("confirmStopBtn");

const historyList = document.getElementById("historyList");

const minimizeBtn = document.getElementById("minimizeBtn");
const closeBtn = document.getElementById("closeBtn");

const sidebar = document.getElementById("sidebar");
const collapseBtn = document.getElementById("collapseBtn");
const navItems = document.querySelectorAll(".nav-item[data-panel]");
const panels = document.querySelectorAll(".panel");

const chatLog = document.getElementById("chatLog");
const queryInput = document.getElementById("queryInput");
const askBtn = document.getElementById("askBtn");

const regionInfo = document.getElementById("regionInfo");
const previewBox = document.getElementById("previewBox");
const previewImg = document.getElementById("previewImg");
const previewPlaceholder = document.getElementById("previewPlaceholder");
const currentReading = document.getElementById("currentReading");
const copyReadingBtn = document.getElementById("copyReadingBtn");
const readingHistory = document.getElementById("readingHistory");

const intervalInput = document.getElementById("intervalInput");
const thresholdInput = document.getElementById("thresholdInput");
const applySettingsBtn = document.getElementById("applySettingsBtn");
const settingsSaved = document.getElementById("settingsSaved");

const clearBtn = document.getElementById("clearBtn");

const blocklistInput = document.getElementById("blocklistInput");
const saveBlocklistBtn = document.getElementById("saveBlocklistBtn");
const blocklistSaved = document.getElementById("blocklistSaved");
const diagnosticsRow = document.getElementById("diagnosticsRow");

const apiKeyStatus = document.getElementById("apiKeyStatus");
const apiKeyInput = document.getElementById("apiKeyInput");
const apiKeyToggleBtn = document.getElementById("apiKeyToggleBtn");
const saveApiKeyBtn = document.getElementById("saveApiKeyBtn");
const apiKeySaved = document.getElementById("apiKeySaved");

const welcomeModal = document.getElementById("welcomeModal");
const welcomeApiKeyInput = document.getElementById("welcomeApiKeyInput");
const welcomeApiKeyToggleBtn = document.getElementById("welcomeApiKeyToggleBtn");
const welcomeSkipBtn = document.getElementById("welcomeSkipBtn");
const welcomeSaveBtn = document.getElementById("welcomeSaveBtn");

const currentKeyInput = document.getElementById("currentKeyInput");
const currentKeyToggleBtn = document.getElementById("currentKeyToggleBtn");
const savedKeysList = document.getElementById("savedKeysList");

const darkModeToggle = document.getElementById("darkModeToggle");
const intervalValue = document.getElementById("intervalValue");
const thresholdValue = document.getElementById("thresholdValue");

const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let sessionOn = false;
let pausedManually = false;
let pausedForPrivacy = false;
let asking = false;
let currentPanel = "live";
let livePollTimer = null;
let settingsPollTimer = null;
let globalStatusTimer = null;

const STATUS_LABELS = {
  idle: "Idle",
  watching: "Watching",
  paused: "Paused",
  "paused-privacy": "Paused (privacy)",
  thinking: "Thinking...",
  error: "Error",
};

function setStatus(state) {
  statusDot.className = "status-dot " + state;
  statusLabel.textContent = STATUS_LABELS[state] || state;
}

function setToggleVisual(running) {
  toggleLabel.textContent = running ? "Stop Session" : "Start Session";
  toggleBtn.classList.toggle("start", !running);
  toggleBtn.classList.toggle("stop", running);
  toggleBtn.setAttribute("aria-checked", running ? "true" : "false");
  toggleIconStart.classList.toggle("hidden", running);
  toggleIconStop.classList.toggle("hidden", !running);

  pauseBtn.disabled = !running;
  if (!running) {
    pausedManually = false;
    pausedForPrivacy = false;
  }
  updateLiveVisual();
}

function setPauseVisual(paused) {
  pauseLabel.textContent = paused ? "Resume" : "Pause";
  pauseIconPause.classList.toggle("hidden", paused);
  pauseIconResume.classList.toggle("hidden", !paused);
}

// Single source of truth for whether the preview should look "actively
// reading" (scanning sweep) vs. "paused" (dimmed + badge) vs. idle (neither).
function updateLiveVisual() {
  const actuallyWatching = sessionOn && !pausedManually && !pausedForPrivacy;
  previewBox.classList.toggle("scanning", actuallyWatching);
  previewBox.classList.toggle("paused-overlay", sessionOn && !actuallyWatching);
}

function escapeText(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

// ---------- dark mode ----------

function applyTheme(dark) {
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  darkModeToggle.setAttribute("aria-checked", dark ? "true" : "false");
}

darkModeToggle.addEventListener("click", () => {
  const dark = darkModeToggle.getAttribute("aria-checked") !== "true";
  applyTheme(dark);
  try {
    localStorage.setItem("bhai-dark-mode", dark ? "1" : "0");
  } catch (err) {
    // ignore (private window / blocked storage)
  }
});

try {
  const saved = localStorage.getItem("bhai-dark-mode");
  applyTheme(saved === null ? true : saved === "1");
} catch (err) {
  applyTheme(true);
}

// ---------- panel switching ----------
// A true crossfade: the outgoing panel exits while the incoming one enters
// at the same time (not a queue), direction matching the sidebar order so
// "down the list" and "up the list" read as forward/back. Re-clicking a
// different nav item mid-transition finalizes the in-flight one instantly
// instead of letting two transitions stack.

const PANEL_ORDER = ["live", "chat", "history", "settings", "about"];
let finalizeInFlightPanelTransition = null;

function switchPanel(name) {
  if (name === currentPanel) return;
  if (finalizeInFlightPanelTransition) finalizeInFlightPanelTransition();

  const outgoing = document.getElementById("panel-" + currentPanel);
  const incoming = document.getElementById("panel-" + name);
  const forward = PANEL_ORDER.indexOf(name) > PANEL_ORDER.indexOf(currentPanel);
  currentPanel = name;

  navItems.forEach((btn) => btn.classList.toggle("active", btn.dataset.panel === name));

  const finish = () => {
    panels.forEach((p) => {
      p.classList.remove("transitioning", "exit-up", "exit-down", "enter-from-bottom", "enter-from-top");
      p.classList.toggle("active", p.id === "panel-" + name);
    });
    finalizeInFlightPanelTransition = null;
  };

  if (!outgoing || !incoming || prefersReducedMotion) {
    finish();
  } else {
    incoming.classList.add("active", "transitioning", forward ? "enter-from-bottom" : "enter-from-top");
    outgoing.classList.add("transitioning", forward ? "exit-up" : "exit-down");

    let pending = 2;
    const onOneDone = () => {
      pending -= 1;
      if (pending === 0) finish();
    };
    outgoing.addEventListener("animationend", onOneDone, { once: true });
    incoming.addEventListener("animationend", onOneDone, { once: true });

    finalizeInFlightPanelTransition = finish;
  }

  if (name === "live") {
    startLivePolling();
  } else {
    stopLivePolling();
  }

  if (name === "settings") {
    startSettingsPolling();
    refreshCurrentKey();
    refreshSavedKeys();
  } else {
    stopSettingsPolling();
  }

  if (name === "history") {
    refreshHistory();
  }
}

navItems.forEach((btn) => {
  btn.addEventListener("click", () => switchPanel(btn.dataset.panel));
});

collapseBtn.addEventListener("click", () => {
  const collapsed = sidebar.classList.toggle("collapsed");
  try {
    localStorage.setItem("bhai-sidebar-collapsed", collapsed ? "1" : "0");
  } catch (err) {
    // ignore
  }
});

try {
  if (localStorage.getItem("bhai-sidebar-collapsed") === "1") {
    sidebar.classList.add("collapsed");
  }
} catch (err) {
  // ignore
}

// ---------- window controls ----------

minimizeBtn.addEventListener("click", () => window.bhai.minimizeWindow());
closeBtn.addEventListener("click", () => window.bhai.closeWindow());

// ---------- session toggle ----------

toggleBtn.addEventListener("click", async () => {
  if (sessionOn) {
    confirmModal.classList.add("open");
    return;
  }
  toggleBtn.disabled = true;
  try {
    await window.bhai.call("start_session");
    sessionOn = true;
    setToggleVisual(true);
    setStatus("watching");
  } finally {
    toggleBtn.disabled = false;
  }
});

confirmCancelBtn.addEventListener("click", () => {
  confirmModal.classList.remove("open");
});

confirmStopBtn.addEventListener("click", async () => {
  confirmModal.classList.remove("open");
  toggleBtn.disabled = true;
  try {
    await window.bhai.call("stop_session");
    sessionOn = false;
    setToggleVisual(false);
    setStatus("idle");
  } finally {
    toggleBtn.disabled = false;
  }
});

pauseBtn.addEventListener("click", async () => {
  pauseBtn.disabled = true;
  try {
    if (!pausedManually) {
      await window.bhai.call("pause_session");
      pausedManually = true;
      setPauseVisual(true);
      setStatus("paused");
    } else {
      await window.bhai.call("resume_session");
      pausedManually = false;
      setPauseVisual(false);
      setStatus("watching");
    }
    updateLiveVisual();
  } finally {
    pauseBtn.disabled = false;
  }
});

// ---------- chat ----------

function addMessage(role, text) {
  const empty = chatLog.querySelector(".chat-empty");
  if (empty) empty.remove();
  const div = document.createElement("div");
  div.className = "msg " + role;
  const textEl = document.createElement("span");
  textEl.className = "msg-text";
  textEl.textContent = text;
  div.appendChild(textEl);
  chatLog.appendChild(div);
  chatLog.scrollTop = chatLog.scrollHeight;
  return div;
}

const COPY_ICON =
  '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
  '<rect x="7" y="7" width="10" height="10" rx="1.5"/><path d="M4 13V4.5A1.5 1.5 0 0 1 5.5 3H13"/></svg>';
const CHECK_ICON =
  '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10.5 8 14l8-8"/></svg>';

async function copyText(text, btn) {
  let ok = true;
  try {
    await navigator.clipboard.writeText(text);
  } catch (err) {
    ok = false;
  }
  if (!btn || !ok) return;
  btn.innerHTML = CHECK_ICON;
  btn.classList.add("copied");
  setTimeout(() => {
    btn.innerHTML = COPY_ICON;
    btn.classList.remove("copied");
  }, 1100);
}

function addCopyButton(msgDiv, getText) {
  const btn = document.createElement("button");
  btn.className = "msg-copy";
  btn.title = "Copy";
  btn.innerHTML = COPY_ICON;
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    copyText(getText(), btn);
  });
  msgDiv.appendChild(btn);
}

function typewriterReveal(el, text) {
  if (prefersReducedMotion) {
    el.textContent = text;
    return;
  }
  el.textContent = "";
  const CHARS_PER_TICK = 3;
  let i = 0;
  const tick = () => {
    i = Math.min(text.length, i + CHARS_PER_TICK);
    el.textContent = text.slice(0, i);
    if (i < text.length) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function doAsk() {
  const query = queryInput.value.trim();
  if (!query || asking) return;
  asking = true;
  askBtn.disabled = true;
  queryInput.value = "";

  addMessage("user", query);
  const pendingEl = addMessage("assistant pending", "");
  pendingEl.querySelector(".msg-text").innerHTML =
    '<span class="typing"><span></span><span></span><span></span></span>';

  const restingStatus = sessionOn ? "watching" : "idle";
  setStatus("thinking");

  try {
    const result = await window.bhai.call("ask", { query });
    pendingEl.classList.remove("pending");
    typewriterReveal(pendingEl.querySelector(".msg-text"), result.answer);
    addCopyButton(pendingEl, () => result.answer);
    setStatus(restingStatus);
  } catch (err) {
    pendingEl.querySelector(".msg-text").textContent = "Something went wrong asking Gemini.";
    pendingEl.classList.remove("pending");
    setStatus("error");
  } finally {
    asking = false;
    askBtn.disabled = false;
  }
}

askBtn.addEventListener("click", doAsk);
queryInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") doAsk();
});

// ---------- live view ----------

function formatRelativeTime(unixSeconds) {
  const diff = Date.now() / 1000 - unixSeconds;
  if (diff < 5) return "just now";
  if (diff < 60) return Math.floor(diff) + "s ago";
  if (diff < 3600) return Math.floor(diff / 60) + "m ago";
  return Math.floor(diff / 3600) + "h ago";
}

async function refreshPreview() {
  try {
    const result = await window.bhai.call("get_preview");
    if (result.has_frame) {
      previewImg.src = result.image;
      previewImg.classList.remove("hidden");
      previewPlaceholder.classList.add("hidden");
    } else {
      previewImg.classList.add("hidden");
      previewPlaceholder.classList.remove("hidden");
      previewPlaceholder.textContent = sessionOn
        ? "Waiting for the first frame..."
        : "Start a session to see what's being watched.";
    }
  } catch (err) {
    // ignore transient errors while polling
  }
}

async function refreshContextEntries() {
  try {
    const result = await window.bhai.call("get_context_entries");
    const entries = result.entries || [];

    if (entries.length === 0) {
      currentReading.textContent = "Nothing read yet.";
      readingHistory.innerHTML = '<div class="chat-empty">No OCR history yet.</div>';
      return;
    }

    currentReading.textContent = entries[0].text;

    readingHistory.innerHTML = "";
    for (const entry of entries) {
      const div = document.createElement("div");
      div.className = "reading-entry";
      const ts = document.createElement("span");
      ts.className = "ts";
      ts.textContent = formatRelativeTime(entry.timestamp);
      div.appendChild(ts);
      div.appendChild(document.createTextNode(entry.text));
      readingHistory.appendChild(div);
    }
  } catch (err) {
    // ignore transient errors while polling
  }
}

function startLivePolling() {
  stopLivePolling();
  refreshPreview();
  refreshContextEntries();
  livePollTimer = setInterval(() => {
    if (document.hidden) return;
    refreshPreview();
    refreshContextEntries();
  }, 1500);
}

function stopLivePolling() {
  if (livePollTimer) {
    clearInterval(livePollTimer);
    livePollTimer = null;
  }
}

// ---------- API key ----------

function togglePasswordVisibility(input, btn) {
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  btn.classList.toggle("active", show);
}

apiKeyToggleBtn.addEventListener("click", () => togglePasswordVisibility(apiKeyInput, apiKeyToggleBtn));
welcomeApiKeyToggleBtn.addEventListener("click", () =>
  togglePasswordVisibility(welcomeApiKeyInput, welcomeApiKeyToggleBtn)
);
currentKeyToggleBtn.addEventListener("click", () =>
  togglePasswordVisibility(currentKeyInput, currentKeyToggleBtn)
);

async function refreshApiKeyStatus() {
  try {
    const status = await window.bhai.call("get_api_key_status");
    apiKeyStatus.textContent = status.has_key ? "A key is saved." : "No key saved yet.";
    apiKeyStatus.classList.toggle("has-key", status.has_key);
    return status.has_key;
  } catch (err) {
    return false;
  }
}

async function refreshCurrentKey() {
  try {
    const result = await window.bhai.call("get_current_key");
    currentKeyInput.value = result.key || "";
  } catch (err) {
    // ignore
  }
}

async function refreshSavedKeys() {
  try {
    const result = await window.bhai.call("list_saved_keys");
    const keys = result.keys || [];

    if (keys.length === 0) {
      savedKeysList.innerHTML = '<div class="chat-empty">No saved keys yet.</div>';
      return;
    }

    savedKeysList.innerHTML = "";
    for (const entry of keys) {
      const row = document.createElement("div");
      row.className = "saved-key-row" + (entry.active ? " active" : "");

      const check = document.createElement("input");
      check.type = "checkbox";
      check.className = "saved-key-check";
      check.checked = entry.active;
      check.title = entry.active ? "Active" : "Switch to this key";
      check.addEventListener("change", async () => {
        if (!check.checked) {
          check.checked = true; // exactly one key is always active
          return;
        }
        await window.bhai.call("set_active_key", { key: entry.key });
        await refreshApiKeyStatus();
        await refreshCurrentKey();
        await refreshSavedKeys();
      });

      const value = document.createElement("span");
      value.className = "saved-key-value";
      value.textContent = entry.masked;

      const remove = document.createElement("button");
      remove.className = "saved-key-remove";
      remove.title = "Delete this saved key";
      remove.innerHTML =
        '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h12"/><path d="M8 6V4.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V6"/><path d="M5.5 6 6 16a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1l.5-10"/></svg>';
      remove.addEventListener("click", async () => {
        await window.bhai.call("remove_saved_key", { key: entry.key });
        await refreshApiKeyStatus();
        await refreshCurrentKey();
        await refreshSavedKeys();
      });

      row.appendChild(check);
      row.appendChild(value);
      row.appendChild(remove);
      savedKeysList.appendChild(row);
    }
  } catch (err) {
    // ignore
  }
}

saveApiKeyBtn.addEventListener("click", async () => {
  const key = apiKeyInput.value.trim();
  if (!key) return;
  await window.bhai.call("set_api_key", { key });
  apiKeyInput.value = "";
  await refreshApiKeyStatus();
  await refreshCurrentKey();
  await refreshSavedKeys();
  apiKeySaved.classList.add("show");
  setTimeout(() => apiKeySaved.classList.remove("show"), 1500);
});

welcomeSaveBtn.addEventListener("click", async () => {
  const key = welcomeApiKeyInput.value.trim();
  if (!key) return;
  await window.bhai.call("set_api_key", { key });
  welcomeModal.classList.remove("open");
  refreshApiKeyStatus();
  refreshCurrentKey();
  refreshSavedKeys();
});

welcomeSkipBtn.addEventListener("click", () => {
  welcomeModal.classList.remove("open");
});

// ---------- settings ----------

intervalInput.addEventListener("input", () => {
  intervalValue.textContent = parseFloat(intervalInput.value).toFixed(1) + "s";
});
thresholdInput.addEventListener("input", () => {
  thresholdValue.textContent = parseFloat(thresholdInput.value).toFixed(1);
});

applySettingsBtn.addEventListener("click", async () => {
  const interval_s = parseFloat(intervalInput.value);
  const diff_threshold = parseFloat(thresholdInput.value);
  await window.bhai.call("update_settings", { interval_s, diff_threshold });
  settingsSaved.textContent = "Saved";
  settingsSaved.classList.add("show");
  setTimeout(() => settingsSaved.classList.remove("show"), 1500);
});

saveBlocklistBtn.addEventListener("click", async () => {
  const terms = blocklistInput.value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  await window.bhai.call("update_blocklist", { terms });
  blocklistSaved.classList.add("show");
  setTimeout(() => blocklistSaved.classList.remove("show"), 1500);
});

async function refreshDiagnostics() {
  try {
    const usage = await window.bhai.call("get_resource_usage");
    diagnosticsRow.textContent = `CPU: ${usage.cpu_percent.toFixed(1)}% · Memory: ${usage.memory_mb} MB`;
  } catch (err) {
    // ignore transient errors while polling
  }
}

function startSettingsPolling() {
  stopSettingsPolling();
  refreshDiagnostics();
  settingsPollTimer = setInterval(() => {
    if (document.hidden) return;
    refreshDiagnostics();
  }, 2000);
}

function stopSettingsPolling() {
  if (settingsPollTimer) {
    clearInterval(settingsPollTimer);
    settingsPollTimer = null;
  }
}

// ---------- background status polling (reflects the privacy pause) ----------

function startGlobalStatusPolling() {
  stopGlobalStatusPolling();
  globalStatusTimer = setInterval(async () => {
    if (!sessionOn || asking || document.hidden) return;
    try {
      const status = await window.bhai.call("get_status");
      pausedManually = status.is_paused_manual;
      pausedForPrivacy = status.is_paused_privacy;
      setPauseVisual(pausedManually);
      updateLiveVisual();
      if (status.is_paused_manual) {
        setStatus("paused");
      } else if (status.is_paused_privacy) {
        setStatus("paused-privacy");
      } else {
        setStatus("watching");
      }
    } catch (err) {
      // ignore transient errors while polling
    }
  }, 2000);
}

function stopGlobalStatusPolling() {
  if (globalStatusTimer) {
    clearInterval(globalStatusTimer);
    globalStatusTimer = null;
  }
}

startGlobalStatusPolling();

// ---------- session history ----------

function formatSessionTime(unixSeconds) {
  const d = new Date(unixSeconds * 1000);
  return d.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

async function refreshHistory() {
  try {
    const result = await window.bhai.call("get_session_history");
    const sessions = result.sessions || [];

    if (sessions.length === 0) {
      historyList.innerHTML = '<div class="chat-empty">No past sessions with chat activity yet.</div>';
      return;
    }

    historyList.innerHTML = "";
    for (const session of [...sessions].reverse()) {
      const card = document.createElement("div");
      card.className = "history-card";

      const header = document.createElement("button");
      header.className = "history-header";
      header.innerHTML =
        `<span>${formatSessionTime(session.started_at)}</span>` +
        `<span class="history-count">${session.messages.length} messages</span>`;

      const body = document.createElement("div");
      body.className = "history-body hidden";
      for (const m of session.messages) {
        const isUser = m.role === "user";
        const div = document.createElement("div");
        div.className = "msg " + (isUser ? "user" : "assistant");
        const textEl = document.createElement("span");
        textEl.className = "msg-text";
        textEl.textContent = m.text;
        div.appendChild(textEl);
        if (!isUser) addCopyButton(div, () => m.text);
        body.appendChild(div);
      }

      header.addEventListener("click", () => body.classList.toggle("hidden"));

      card.appendChild(header);
      card.appendChild(body);
      historyList.appendChild(card);
    }
  } catch (err) {
    // ignore transient errors
  }
}

// ---------- share screen picker ----------

const shareModal = document.getElementById("shareModal");
const shareModalCloseBtn = document.getElementById("shareModalCloseBtn");
const shareTabs = document.querySelectorAll(".share-tab");
const shareGrid = document.getElementById("shareGrid");
const shareActions = document.getElementById("shareActions");
const shareSelectedLabel = document.getElementById("shareSelectedLabel");
const shareFullBtn = document.getElementById("shareFullBtn");
const shareRegionBtn = document.getElementById("shareRegionBtn");
const shareBtn = document.getElementById("shareBtn");
const shareBtn2 = document.getElementById("shareBtn2");

let shareTargets = { screens: [], windows: [] };
let shareCurrentTab = "screens";
let shareSelectedRect = null;
let shareSelectedHwnd = null;

async function openShareModal() {
  shareModal.classList.add("open");
  shareActions.classList.add("hidden");
  shareSelectedRect = null;
  shareSelectedHwnd = null;
  shareGrid.innerHTML = '<div class="chat-empty">Loading targets...</div>';

  try {
    shareTargets = await window.bhai.call("list_share_targets");
  } catch (err) {
    shareGrid.innerHTML = '<div class="chat-empty">Could not list screens/windows.</div>';
    return;
  }
  renderShareGrid();
}

function renderShareGrid() {
  const items = shareTargets[shareCurrentTab] || [];
  if (items.length === 0) {
    shareGrid.innerHTML = '<div class="chat-empty">Nothing found.</div>';
    return;
  }

  shareGrid.innerHTML = "";
  items.forEach((item) => {
    const card = document.createElement("button");
    card.className = "share-card";

    const thumbBox = document.createElement("div");
    thumbBox.className = "share-thumb-box";
    if (item.thumbnail) {
      const img = document.createElement("img");
      img.className = "share-thumb";
      img.src = item.thumbnail;
      thumbBox.appendChild(img);
    } else {
      thumbBox.innerHTML = '<span class="share-thumb-placeholder">No preview</span>';
    }

    const label = document.createElement("span");
    label.className = "share-label";
    label.textContent = item.label;

    card.appendChild(thumbBox);
    card.appendChild(label);

    card.addEventListener("click", () => {
      shareGrid.querySelectorAll(".share-card").forEach((c) => c.classList.remove("selected"));
      card.classList.add("selected");
      shareSelectedRect = item.rect;
      shareSelectedHwnd = item.hwnd || null;
      shareSelectedLabel.textContent = item.label;
      shareActions.classList.remove("hidden");
    });

    shareGrid.appendChild(card);
  });
}

shareTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    shareCurrentTab = tab.dataset.tab;
    shareTabs.forEach((t) => t.classList.toggle("active", t === tab));
    shareActions.classList.add("hidden");
    shareSelectedRect = null;
    shareSelectedHwnd = null;
    renderShareGrid();
  });
});

function closeShareModal() {
  shareModal.classList.remove("open");
}

shareModalCloseBtn.addEventListener("click", closeShareModal);
shareBtn.addEventListener("click", openShareModal);
shareBtn2.addEventListener("click", openShareModal);

shareFullBtn.addEventListener("click", () => {
  if (!shareSelectedRect) return;
  window.bhai.call("apply_share_choice", {
    rect: shareSelectedRect,
    with_subregion: false,
    hwnd: shareSelectedHwnd,
  });
  closeShareModal();
});

shareRegionBtn.addEventListener("click", () => {
  if (!shareSelectedRect) return;
  window.bhai.call("apply_share_choice", {
    rect: shareSelectedRect,
    with_subregion: true,
    hwnd: shareSelectedHwnd,
  });
  closeShareModal();
});

copyReadingBtn.addEventListener("click", () => {
  copyText(currentReading.textContent, copyReadingBtn);
});

clearBtn.addEventListener("click", async () => {
  await window.bhai.call("clear_context");
  currentReading.textContent = "Nothing read yet.";
  readingHistory.innerHTML = '<div class="chat-empty">No OCR history yet.</div>';
});

// ---------- escape closes whichever modal is open ----------

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (shareModal.classList.contains("open")) {
    closeShareModal();
  } else if (confirmModal.classList.contains("open")) {
    confirmModal.classList.remove("open");
  } else if (welcomeModal.classList.contains("open")) {
    welcomeModal.classList.remove("open");
  }
});

// ---------- initial sync ----------
// window.bhai is synchronously available as soon as this script runs
// (exposed by the preload script before page scripts execute), unlike
// pywebview's old async "pywebviewready" event -- no readiness wait needed.

(async () => {
  try {
    startLivePolling(); // Live View is the default panel on launch

    const status = await window.bhai.call("get_status");
    sessionOn = status.is_running;
    if (sessionOn) {
      setToggleVisual(true);
      setStatus("watching");
    }
    const r = status.region;
    if (r) {
      regionInfo.textContent = `Watching ${r.w}×${r.h} at (${r.x}, ${r.y})`;
    }

    const blocklist = await window.bhai.call("get_blocklist");
    blocklistInput.value = (blocklist.terms || []).join(", ");

    const hasKey = await refreshApiKeyStatus();
    if (!hasKey) {
      welcomeModal.classList.add("open");
    }
  } catch (err) {
    // ignore
  }
})();

window.bhai.onNativeGlassStatus((isNative) => {
  document.documentElement.setAttribute("data-native-glass", isNative ? "true" : "false");
});
