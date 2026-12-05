const statusDot = document.getElementById("statusDot");
const statusLabel = document.getElementById("statusLabel");
const statusText = document.getElementById("statusText");
const brandEl = document.getElementById("brand");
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
const confirmActionBtn = document.getElementById("confirmActionBtn");
const confirmModalCloseBtn = document.getElementById("confirmModalCloseBtn");
const confirmModalTitle = document.getElementById("confirmModalTitle");
const confirmModalBody = document.getElementById("confirmModalBody");

const historyList = document.getElementById("historyList");

const minimizeBtn = document.getElementById("minimizeBtn");
const maximizeBtn = document.getElementById("maximizeBtn");
const maximizeIconMax = maximizeBtn.querySelector(".maximize-icon-max");
const maximizeIconRestore = maximizeBtn.querySelector(".maximize-icon-restore");
const closeBtn = document.getElementById("closeBtn");

const tabPill = document.getElementById("tabPill");
const tabSlider = document.getElementById("tabSlider");
const panels = document.querySelectorAll(".panel");

// ---------- tabs (dynamic: add a tab by adding one entry here + one
// <section class="panel" id="panel-<id>"> in index.html -- nothing else
// needs to change) ----------

const TABS = [
  {
    id: "home",
    label: "Home",
    icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9.5 10 3l7 6.5"/><path d="M5 8v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V8"/></svg>',
  },
  {
    id: "live",
    label: "Live View",
    icon: '<svg viewBox="0 0 20 20" fill="none"><path d="M1.5 10S4.5 4 10 4s8.5 6 8.5 6-3 6-8.5 6S1.5 10 1.5 10Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="10" cy="10" r="2.3" stroke="currentColor" stroke-width="1.6"/></svg>',
  },
  {
    id: "chat",
    label: "Chat",
    icon: '<svg viewBox="0 0 20 20" fill="none"><path d="M3 4.5h14a1 1 0 0 1 1 1V13a1 1 0 0 1-1 1H8l-3.8 3V14H3a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  },
  {
    id: "history",
    label: "History",
    icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.5"/><path d="M10 5.5V10l3 2"/></svg>',
  },
  {
    id: "settings",
    label: "Settings",
    icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><line x1="3" y1="6" x2="17" y2="6"/><circle cx="12" cy="6" r="1.8" fill="currentColor" stroke="none"/><line x1="3" y1="14" x2="17" y2="14"/><circle cx="8" cy="14" r="1.8" fill="currentColor" stroke="none"/></svg>',
  },
  {
    id: "about",
    label: "About",
    icon: '<svg viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="7.5" stroke="currentColor" stroke-width="1.6"/><line x1="10" y1="9" x2="10" y2="14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="10" cy="6.3" r="1" fill="currentColor"/></svg>',
  },
];

function renderTabs() {
  TABS.forEach((tab, i) => {
    const btn = document.createElement("button");
    btn.className = "tab-item";
    btn.dataset.panel = tab.id;
    btn.title = `${tab.label} (Ctrl+${i + 1})`;
    btn.innerHTML = `<span class="nav-icon">${tab.icon}</span><span class="nav-label">${tab.label}</span>`;
    btn.addEventListener("click", () => switchPanel(tab.id));
    tabPill.appendChild(btn);
  });
}

renderTabs();
const navItems = tabPill.querySelectorAll(".tab-item[data-panel]");

// Measured once, right after the tabs render with full labels and before
// anything has had a chance to compact them -- scrollWidth always
// reflects the true content size regardless of later clipping, so this
// stays the correct "would it fit at full size" reference even once
// compact mode is active. Stays correct for however many tabs TABS ends
// up with, since nothing here is a hardcoded width.
const naturalTabPillWidth = tabPill.scrollWidth;
const titlebarRightEl = document.querySelector(".titlebar-right");

function updateTabCompactState() {
  const titlebarEl = document.querySelector(".titlebar");
  const cs = getComputedStyle(titlebarEl);
  const available =
    titlebarEl.clientWidth -
    parseFloat(cs.paddingLeft) -
    parseFloat(cs.paddingRight) -
    brandEl.offsetWidth -
    titlebarRightEl.offsetWidth -
    16; // safety margin for grid gaps/rounding
  tabPill.classList.toggle("compact", naturalTabPillWidth > available);
}

updateTabCompactState();

const chatLog = document.getElementById("chatLog");
const queryInput = document.getElementById("queryInput");
const askBtn = document.getElementById("askBtn");
const askIconSend = askBtn.querySelector(".ask-icon-send");
const askIconStop = askBtn.querySelector(".ask-icon-stop");
const askBtnLabel = document.getElementById("askBtnLabel");

const regionInfo = document.getElementById("regionInfo");
const previewBox = document.getElementById("previewBox");
const previewImg = document.getElementById("previewImg");
const previewPlaceholder = document.getElementById("previewPlaceholder");
const pausedBadge = document.getElementById("pausedBadge");
const recTimecode = document.getElementById("recTimecode");
const currentReading = document.getElementById("currentReading");
const copyReadingBtn = document.getElementById("copyReadingBtn");
const readingHistory = document.getElementById("readingHistory");
let lastReadingTimestamp = null;
const readingTsNodes = new Map();

// ---------- live view: Preview / Info local switch ----------
// A switcher inside the panel itself (not the top tab bar) -- Preview and
// Info are two separate pages, not one cluttered scroll of both.

const liveViewSwitch = document.getElementById("liveViewSwitch");
const liveViewTabs = liveViewSwitch.querySelectorAll(".segmented-tab");
const liveViewPreview = document.getElementById("liveViewPreview");
const liveViewInfo = document.getElementById("liveViewInfo");
let currentLiveView = "preview";
try {
  const saved = localStorage.getItem("bhai-live-view");
  if (saved === "info") currentLiveView = "info";
} catch (err) {
  // ignore
}

function syncLiveViewDom(view) {
  liveViewTabs.forEach((btn) => btn.classList.toggle("active", btn.dataset.liveView === view));
  liveViewPreview.classList.toggle("active", view === "preview");
  liveViewInfo.classList.toggle("active", view === "info");
}

// Sync the DOM to whatever was restored from localStorage above -- the
// markup itself always starts hardcoded to "preview" (readable HTML),
// this corrects it before first paint if the saved preference was "info".
syncLiveViewDom(currentLiveView);

function setLiveView(view) {
  currentLiveView = view;
  syncLiveViewDom(view);
  try {
    localStorage.setItem("bhai-live-view", view);
  } catch (err) {
    // ignore (private window / blocked storage)
  }
  pollActiveLiveView(); // instant freshness on switch, not a 1.5s wait
}

liveViewTabs.forEach((btn) => {
  btn.addEventListener("click", () => setLiveView(btn.dataset.liveView));
});

const intervalInput = document.getElementById("intervalInput");
const thresholdInput = document.getElementById("thresholdInput");
const applySettingsBtn = document.getElementById("applySettingsBtn");
const settingsSaved = document.getElementById("settingsSaved");

const clearBtn = document.getElementById("clearBtn");

const blocklistInput = document.getElementById("blocklistInput");
const saveBlocklistBtn = document.getElementById("saveBlocklistBtn");
const blocklistSaved = document.getElementById("blocklistSaved");
const cpuMeterBlocks = document.getElementById("cpuMeterBlocks");
const cpuMeterValue = document.getElementById("cpuMeterValue");
const memMeterBlocks = document.getElementById("memMeterBlocks");
const memMeterValue = document.getElementById("memMeterValue");
const cpuMeter = document.getElementById("cpuMeter");
const memMeter = document.getElementById("memMeter");

const METER_BLOCK_COUNT = 10;
for (const blocks of [cpuMeterBlocks, memMeterBlocks]) {
  for (let i = 0; i < METER_BLOCK_COUNT; i++) {
    blocks.appendChild(document.createElement("span"));
  }
}

function renderMeter(blocksEl, meterEl, fraction, warn) {
  const filled = Math.round(Math.max(0, Math.min(1, fraction)) * METER_BLOCK_COUNT);
  Array.from(blocksEl.children).forEach((span, i) => {
    span.classList.toggle("filled", i < filled);
  });
  meterEl.classList.toggle("warn", warn);
}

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
const welcomeModalCloseBtn = document.getElementById("welcomeModalCloseBtn");

const currentKeyInput = document.getElementById("currentKeyInput");
const currentKeyToggleBtn = document.getElementById("currentKeyToggleBtn");
const savedKeysList = document.getElementById("savedKeysList");

const darkModeToggle = document.getElementById("darkModeToggle");
const reduceMotionToggle = document.getElementById("reduceMotionToggle");
const intervalValue = document.getElementById("intervalValue");
const thresholdValue = document.getElementById("thresholdValue");

const osReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let userReducedMotion = false;
try {
  userReducedMotion = localStorage.getItem("bhai-reduce-motion") === "1";
} catch (err) {
  // ignore
}
let prefersReducedMotion = osReducedMotion || userReducedMotion;

function applyReduceMotion(on) {
  prefersReducedMotion = osReducedMotion || on;
  document.documentElement.setAttribute("data-reduce-motion", on ? "true" : "false");
  reduceMotionToggle.setAttribute("aria-checked", on ? "true" : "false");
}

reduceMotionToggle.addEventListener("click", () => {
  userReducedMotion = reduceMotionToggle.getAttribute("aria-checked") !== "true";
  applyReduceMotion(userReducedMotion);
  try {
    localStorage.setItem("bhai-reduce-motion", userReducedMotion ? "1" : "0");
  } catch (err) {
    // ignore (private window / blocked storage)
  }
});

applyReduceMotion(userReducedMotion);

let sessionOn = false;
let pausedManually = false;
let pausedForPrivacy = false;
let asking = false;
let currentPanel = "home";
let livePollTimer = null;
let settingsPollTimer = null;
let globalStatusTimer = null;

const STATUS_LABELS = {
  idle: "IDLE",
  watching: "WATCHING",
  paused: "PAUSED",
  "paused-privacy": "PAUSED · PRIVACY",
  thinking: "THINKING",
  error: "ERROR",
};

function setStatus(state) {
  statusDot.className = "status-dot " + state;
  statusLabel.className = "status-label " + state;
  statusText.textContent = STATUS_LABELS[state] || state.toUpperCase();
}

function setToggleVisual(running) {
  const label = running ? "Stop Session" : "Start Session";
  toggleLabel.textContent = label;
  toggleBtn.title = label;
  toggleBtn.setAttribute("aria-label", label);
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
  const label = paused ? "Resume" : "Pause";
  pauseLabel.textContent = label;
  pauseBtn.title = label + " (Ctrl+P)";
  pauseBtn.setAttribute("aria-label", label);
  pauseIconPause.classList.toggle("hidden", paused);
  pauseIconResume.classList.toggle("hidden", !paused);
  pauseBtn.classList.toggle("paused", paused);
}

// Single source of truth for whether the preview should look "actively
// reading" (REC tag shown) vs. "paused" (dimmed + badge) vs. idle (neither).
let recStartedAt = null;
let recTimecodeTimer = null;
let lastTrayState = null;

function updateLiveVisual() {
  const actuallyWatching = sessionOn && !pausedManually && !pausedForPrivacy;
  previewBox.classList.toggle("scanning", actuallyWatching);
  previewBox.classList.toggle("paused-overlay", sessionOn && !actuallyWatching);
  previewBox.classList.toggle("privacy", pausedForPrivacy);
  pausedBadge.textContent = pausedForPrivacy ? "PAUSED · PRIVACY" : "‖ PAUSED";
  brandEl.classList.toggle("live", actuallyWatching);

  const trayState = !sessionOn ? "idle" : actuallyWatching ? "rec" : "paused";
  if (trayState !== lastTrayState) {
    lastTrayState = trayState;
    window.bhai.setTrayState(trayState);
  }

  if (actuallyWatching && !recTimecodeTimer) {
    recStartedAt = recStartedAt || Date.now();
    tickRecTimecode();
    recTimecodeTimer = setInterval(tickRecTimecode, 1000);
  } else if (!actuallyWatching && recTimecodeTimer) {
    clearInterval(recTimecodeTimer);
    recTimecodeTimer = null;
  }
  if (!sessionOn) recStartedAt = null;
}

function tickRecTimecode() {
  if (!recStartedAt || !recTimecode) return;
  const elapsed = Math.floor((Date.now() - recStartedAt) / 1000);
  const h = String(Math.floor(elapsed / 3600)).padStart(2, "0");
  const m = String(Math.floor((elapsed % 3600) / 60)).padStart(2, "0");
  const s = String(elapsed % 60).padStart(2, "0");
  recTimecode.textContent = `${h}:${m}:${s}`;
}

// ---------- 9.3 capture heartbeat: ping + scan sweep (event-driven) ----------
// Trigger: last_reading_ts (polled every 2s as part of the global status
// poll) changed, meaning a genuinely new OCR reading arrived. Both cues
// fire together via a shared .tick class, and are strictly one-shot --
// never an idle loop.

let lastKnownReadingTs = null;

function pulseReading() {
  if (prefersReducedMotion) return;
  previewBox.style.setProperty("--scan-h", previewBox.clientHeight + "px");
  for (const el of [statusDot, previewBox]) {
    el.classList.remove("tick");
    void el.offsetWidth; // restart the animation even if one is mid-flight
    el.classList.add("tick");
    // Fallback cleanup: previewBox can legitimately be hidden right now
    // (the Info sub-view showing instead of Preview), and a display:none
    // element never runs its animation or fires animationend, which
    // would otherwise leave .tick stuck -- then replay unexpectedly the
    // moment the user switches back to Preview. 1000ms covers both
    // statusPing (600ms) and scanOnce (900ms) with margin.
    setTimeout(() => el.classList.remove("tick"), 1000);
  }
}

statusDot.addEventListener("animationend", () => statusDot.classList.remove("tick"));
previewBox.addEventListener("animationend", (e) => {
  if (e.animationName === "scanOnce") previewBox.classList.remove("tick");
});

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
// A true horizontal slide (push transition): the outgoing panel slides
// fully off one side while the incoming one slides in from the other, at
// the same time (not a queue), direction matching the tab bar's left-to-
// right order so moving right/left through the tabs reads as paging
// forward/back. Re-clicking a different tab mid-transition finalizes the
// in-flight one instantly instead of letting two transitions stack.
//
// animationend is the primary completion signal, but it is NOT trusted
// alone: a backgrounded/occluded window (or any other reason the browser
// defers firing it) must not leave a panel stuck off-screen forever, so a
// plain setTimeout -- which still fires regardless -- always finishes the
// transition as a fallback. This is the fix for panels that used to get
// visibly stuck mid-slide.

const PANEL_ORDER = TABS.map((t) => t.id);
const GRID_PANEL_IDS = new Set(["panel-about", "panel-settings", "panel-history"]);
const PANEL_SLIDE_MS = 320; // must match --dur-slow in style.css
let finalizeInFlightPanelTransition = null;

function moveTabSliderTo(name) {
  const tab = Array.from(navItems).find((btn) => btn.dataset.panel === name);
  if (!tab) return;
  tabSlider.style.transform = `translateX(${tab.offsetLeft - 4}px)`;
  tabSlider.style.width = tab.offsetWidth + "px";
}

function replayEntrance(panel) {
  if (prefersReducedMotion || !GRID_PANEL_IDS.has(panel.id)) return;
  panel.classList.remove("entrance");
  void panel.offsetWidth;
  panel.classList.add("entrance");
}

function switchPanel(name) {
  if (name === currentPanel) return;
  if (finalizeInFlightPanelTransition) finalizeInFlightPanelTransition();

  const outgoing = document.getElementById("panel-" + currentPanel);
  const incoming = document.getElementById("panel-" + name);
  const forward = PANEL_ORDER.indexOf(name) > PANEL_ORDER.indexOf(currentPanel);
  currentPanel = name;

  navItems.forEach((btn) => btn.classList.toggle("active", btn.dataset.panel === name));
  moveTabSliderTo(name);

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    panels.forEach((p) => {
      p.classList.remove(
        "transitioning",
        "slide-exit-left",
        "slide-exit-right",
        "slide-enter-from-left",
        "slide-enter-from-right"
      );
      p.classList.toggle("active", p.id === "panel-" + name);
    });
    if (finalizeInFlightPanelTransition === finish) finalizeInFlightPanelTransition = null;
  };

  if (!outgoing || !incoming || prefersReducedMotion) {
    finish();
    replayEntrance(incoming);
  } else {
    // Exit fully, then enter -- the two slides used to run at once, which
    // meant both panels overlapped the same space mid-transition and could
    // flash/glitch, especially with the translucent glass background.
    const startEnter = () => {
      if (finished) return;
      outgoing.classList.remove("transitioning", "slide-exit-left", "slide-exit-right", "active");
      incoming.classList.add("active", "transitioning", forward ? "slide-enter-from-right" : "slide-enter-from-left");
      // Fire the staggered child fade-in together with the panel's own
      // slide-in, not after finish() -- replaying it later meant the
      // content was already fully visible (slid in) for a beat, then
      // suddenly reset to invisible and faded back in, which read as a
      // flicker rather than one continuous motion.
      replayEntrance(incoming);
      incoming.addEventListener("animationend", finish, { once: true });
      setTimeout(finish, PANEL_SLIDE_MS + 120);
    };

    outgoing.classList.add("transitioning", forward ? "slide-exit-left" : "slide-exit-right");
    outgoing.addEventListener("animationend", startEnter, { once: true });
    setTimeout(startEnter, PANEL_SLIDE_MS + 120);

    finalizeInFlightPanelTransition = finish;
  }

  if (name === "live") {
    startLivePolling();
  } else {
    stopLivePolling();
  }

  if (name === "settings") {
    setSettingsSection(currentSettingsSection);
    refreshCurrentKey();
    refreshSavedKeys();
  } else {
    stopSettingsPolling();
  }

  if (name === "history") {
    refreshHistory();
  }
}

moveTabSliderTo(currentPanel);

// The active tab's own geometry changes on resize (compact mode toggling
// hides labels, and the pill itself can grow/shrink), so both the
// compact-mode decision and the slider's position/width -- only ever set
// at switch/compact-change time -- would otherwise go stale until the
// next tab click.
//
// ResizeObserver, not a "resize" event listener: window.resizeTo() (and,
// it turns out, this Electron window's native resize in general) does
// not reliably fire a DOM "resize" event, so that listener silently
// never ran. ResizeObserver watches the titlebar's own rendered box
// directly and fires whenever it actually changes size, regardless of
// cause -- the correct tool for "did this element's size change",
// independent of whichever event Electron does or doesn't dispatch.
// Its callbacks already coalesce to animation-frame timing on their own.
// Compact state is resolved first since it changes tab widths, which the
// slider position/width depend on.
new ResizeObserver(() => {
  updateTabCompactState();
  moveTabSliderTo(currentPanel);
}).observe(document.querySelector(".titlebar"));

// ---------- window controls ----------

minimizeBtn.addEventListener("click", () => window.bhai.minimizeWindow());
maximizeBtn.addEventListener("click", () => window.bhai.maximizeWindow());
closeBtn.addEventListener("click", () => window.bhai.closeWindow());

window.bhai.onWindowMaximizedStatus((isMaximized) => {
  maximizeIconMax.classList.toggle("hidden", isMaximized);
  maximizeIconRestore.classList.toggle("hidden", !isMaximized);
  maximizeBtn.title = isMaximized ? "Restore" : "Maximize";
  maximizeBtn.setAttribute("aria-label", isMaximized ? "Restore" : "Maximize");
});

// ---------- session toggle ----------

let confirmModalAction = null;

function openConfirmModal({ title, body, confirmLabel, action }) {
  confirmModalTitle.textContent = title;
  confirmModalBody.textContent = body;
  confirmActionBtn.textContent = confirmLabel;
  confirmModalAction = action;
  confirmModal.classList.add("open");
}

toggleBtn.addEventListener("click", async () => {
  if (sessionOn) {
    openConfirmModal({
      title: "Stop session?",
      body: "This stops watching your screen. Any chat from this session is saved to History.",
      confirmLabel: "Stop Session",
      action: async () => {
        toggleBtn.disabled = true;
        try {
          await window.bhai.call("stop_session");
          sessionOn = false;
          lastKnownReadingTs = null;
          setToggleVisual(false);
          setStatus("idle");
        } finally {
          toggleBtn.disabled = false;
        }
      },
    });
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

function closeConfirmModal() {
  confirmModal.classList.remove("open");
  confirmModalAction = null;
}

confirmCancelBtn.addEventListener("click", closeConfirmModal);
confirmModalCloseBtn.addEventListener("click", closeConfirmModal);

confirmActionBtn.addEventListener("click", async () => {
  confirmModal.classList.remove("open");
  const action = confirmModalAction;
  confirmModalAction = null;
  if (action) await action();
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
  btn.className = "icon-btn icon-btn--sm msg-copy";
  btn.title = "Copy";
  btn.innerHTML = COPY_ICON;
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    copyText(getText(), btn);
  });
  msgDiv.appendChild(btn);
}

// 7.9: adaptive (any answer finishes in ~45 frames) and skippable (a
// click on the message, or Esc, finishes it instantly). A block caret
// follows the reveal and is removed when it's done.
let activeTypewriterSkip = null;

function typewriterReveal(el, text) {
  if (prefersReducedMotion) {
    el.textContent = text;
    return;
  }
  el.textContent = "";
  const caret = document.createElement("span");
  caret.className = "msg-caret";
  el.appendChild(caret);

  const charsPerTick = Math.max(3, Math.ceil(text.length / 45));
  let i = 0;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    el.textContent = text;
    el.removeEventListener("click", finish);
    if (activeTypewriterSkip === finish) activeTypewriterSkip = null;
  };
  const tick = () => {
    if (done) return;
    i = Math.min(text.length, i + charsPerTick);
    el.textContent = text.slice(0, i);
    if (i < text.length) {
      el.appendChild(caret);
      requestAnimationFrame(tick);
    } else {
      done = true;
      if (activeTypewriterSkip === finish) activeTypewriterSkip = null;
    }
  };
  el.addEventListener("click", finish);
  activeTypewriterSkip = finish;
  requestAnimationFrame(tick);
}

// A new token per request: if the user hits Stop, bumping this makes the
// in-flight request's eventual result a no-op when it resolves, instead
// of surprising them with an answer they already asked to stop. This
// can't truly cancel the backend's Gemini call (ask() is a single
// blocking IPC round-trip, not something main.js can abort mid-flight),
// but it does immediately stop waiting for and showing the reply, which
// is what "stop the reply" actually means from the user's side.
let askAbortToken = 0;
let askPendingEl = null;

function setAskBusyVisual(busy) {
  askBtn.classList.toggle("busy", busy);
  askIconSend.classList.toggle("hidden", busy);
  askIconStop.classList.toggle("hidden", !busy);
  askBtnLabel.textContent = busy ? "Stop" : "Send";
  askBtn.title = busy ? "Stop" : "Ask (Ctrl+Enter)";
  askBtn.setAttribute("aria-label", busy ? "Stop" : "Ask");
}

async function doAsk() {
  const query = queryInput.value.trim();
  if (!query || asking) return;
  asking = true;
  queryInput.value = "";

  addMessage("user", query);
  const pendingEl = addMessage("assistant pending", "");
  askPendingEl = pendingEl;
  pendingEl.querySelector(".msg-text").innerHTML =
    '<span class="typing-block"><span></span><span></span><span></span></span>';

  const restingStatus = sessionOn ? "watching" : "idle";
  setStatus("thinking");
  setAskBusyVisual(true);

  const myToken = ++askAbortToken;

  try {
    const result = await window.bhai.call("ask", { query });
    if (myToken !== askAbortToken) return; // stopped -- discard the late result
    pendingEl.classList.remove("pending");
    typewriterReveal(pendingEl.querySelector(".msg-text"), result.answer);
    addCopyButton(pendingEl, () => result.answer);
    setStatus(restingStatus);
  } catch (err) {
    if (myToken !== askAbortToken) return;
    pendingEl.querySelector(".msg-text").textContent =
      "Gemini didn't respond. Your screen context is still here. Try again.";
    pendingEl.classList.remove("pending");
    setStatus("error");
  } finally {
    if (myToken === askAbortToken) {
      asking = false;
      askPendingEl = null;
      setAskBusyVisual(false);
    }
  }
}

function stopAsk() {
  if (!asking) return;
  askAbortToken++;
  asking = false;
  setAskBusyVisual(false);
  setStatus(sessionOn ? "watching" : "idle");
  // Clear every still-pending bubble, not just the one reference we were
  // tracking -- belt and suspenders against anything that could leave an
  // orphaned, still-animating typing indicator behind.
  chatLog.querySelectorAll(".msg.assistant.pending").forEach((el) => {
    el.classList.remove("pending");
    el.querySelector(".msg-text").textContent = "Stopped.";
  });
  askPendingEl = null;
}

function toggleAsk() {
  if (asking) stopAsk();
  else doAsk();
}

askBtn.addEventListener("click", toggleAsk);
queryInput.addEventListener("keydown", (e) => {
  // Ctrl+Enter is handled once, globally, below -- without excluding it
  // here, this keydown bubbling up to that same document-level listener
  // meant Ctrl+Enter while focused in the input called toggleAsk() twice
  // in one keypress (start, then immediately stop the request it just
  // started).
  if (e.key === "Enter" && !e.ctrlKey) toggleAsk();
});

// ---------- live view ----------

function formatRelativeTime(unixSeconds) {
  const diff = Date.now() / 1000 - unixSeconds;
  if (diff < 5) return "just now";
  if (diff < 60) return Math.floor(diff) + "s ago";
  if (diff < 3600) return Math.floor(diff / 60) + "m ago";
  return Math.floor(diff / 3600) + "h ago";
}

let lastFrameId = null;

async function refreshPreview() {
  try {
    const result = await window.bhai.call("get_preview", { since: lastFrameId });
    if (!result.has_frame) {
      previewImg.classList.add("hidden");
      previewPlaceholder.classList.remove("hidden");
      previewPlaceholder.textContent = sessionOn ? "ACQUIRING FIRST FRAME…" : "NO SIGNAL — START A SESSION";
      lastFrameId = null;
      return;
    }

    if (result.unchanged) {
      return; // nothing to repaint -- same frame as last time
    }

    lastFrameId = result.frame_id;
    previewImg.src = result.image;
    previewImg.classList.remove("hidden");
    previewPlaceholder.classList.add("hidden");
  } catch (err) {
    // ignore transient errors while polling
  }
}

function buildReadingRow(entry) {
  const div = document.createElement("div");
  div.className = "reading-entry";
  const ts = document.createElement("span");
  ts.className = "ts";
  ts.textContent = formatRelativeTime(entry.timestamp);
  const text = document.createElement("span");
  text.className = "text";
  text.textContent = entry.text;
  div.appendChild(ts);
  div.appendChild(text);
  readingTsNodes.set(entry.timestamp, ts);
  return div;
}

// Incremental: only touch the DOM for rows that are actually new (12.2,
// 7.11) -- prepend just the new row(s) instead of rebuilding the whole
// list with innerHTML on every 1.5s poll.
async function refreshContextEntries() {
  try {
    const result = await window.bhai.call("get_context_entries");
    const entries = result.entries || [];

    if (entries.length === 0) {
      currentReading.textContent = "No text read yet. Change something in the shared area.";
      readingHistory.innerHTML = '<div class="chat-empty">Readings will appear here as the screen changes.</div>';
      readingTsNodes.clear();
      lastReadingTimestamp = null;
      return;
    }

    currentReading.textContent = entries[0].text;
    const newTopTs = entries[0].timestamp;

    if (newTopTs === lastReadingTimestamp) {
      // nothing new -- just refresh the relative-time labels in place
      for (const entry of entries) {
        const ts = readingTsNodes.get(entry.timestamp);
        if (ts) ts.textContent = formatRelativeTime(entry.timestamp);
      }
      return;
    }

    if (lastReadingTimestamp === null) {
      // first render (or right after Clear Context) -- build the full
      // list once, no entrance animation since nothing is "new" yet
      readingHistory.innerHTML = "";
      readingTsNodes.clear();
      entries.forEach((entry, i) => {
        const row = buildReadingRow(entry);
        if (i === 0) row.classList.add("latest");
        readingHistory.appendChild(row);
      });
    } else {
      const idx = entries.findIndex((e) => e.timestamp === lastReadingTimestamp);
      const newEntries = idx === -1 ? entries : entries.slice(0, idx);
      const prevLatest = readingHistory.querySelector(".reading-entry.latest");
      if (prevLatest) prevLatest.classList.remove("latest");
      for (const entry of newEntries.slice().reverse()) {
        const row = buildReadingRow(entry);
        row.classList.add("entering");
        readingHistory.insertBefore(row, readingHistory.firstChild);
      }
      const newest = readingHistory.firstChild;
      if (newest) newest.classList.add("latest");
    }
    lastReadingTimestamp = newTopTs;
  } catch (err) {
    // ignore transient errors while polling
  }
}

// Only the sub-view actually on screen gets polled -- no reason to decode
// and repaint preview frames while Info is showing, or churn the reading
// list while Preview is showing.
function pollActiveLiveView() {
  if (document.hidden) return;
  if (currentLiveView === "preview") refreshPreview();
  else refreshContextEntries();
}

function startLivePolling() {
  stopLivePolling();
  pollActiveLiveView();
  livePollTimer = setInterval(pollActiveLiveView, 1500);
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
    apiKeyStatus.textContent = status.has_key ? "KEY ACTIVE" : "NO KEY — add one to start asking.";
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
      remove.className = "icon-btn icon-btn--sm saved-key-remove";
      remove.title = "Delete this saved key";
      remove.setAttribute("aria-label", "Delete this saved key");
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

welcomeModalCloseBtn.addEventListener("click", () => {
  welcomeModal.classList.remove("open");
});

// ---------- settings ----------

function updateSliderFill(input) {
  const min = parseFloat(input.min);
  const max = parseFloat(input.max);
  const step = parseFloat(input.step) || 1;
  const pct = ((parseFloat(input.value) - min) / (max - min)) * 100;
  input.style.setProperty("--fill", pct + "%");
  // Tick marks should land exactly on each real snap point, not just be a
  // generic decorative repeat -- scale the tooth spacing to this specific
  // slider's step-to-range ratio instead of a fixed pixel gap.
  input.style.setProperty("--tick-size", (step / (max - min)) * 100 + "%");
}

// Two-way binding between a <input type="range"> and its value field:
// dragging the slider updates the field, and typing a precise number into
// the field (committed on blur or Enter) updates the slider -- clamped
// and rounded to the slider's own min/max/step either way.
function wireSliderValueInput(rangeInput, valueInput) {
  function commit() {
    const min = parseFloat(rangeInput.min);
    const max = parseFloat(rangeInput.max);
    const step = parseFloat(rangeInput.step) || 1;
    let parsed = parseFloat(valueInput.value);
    if (Number.isNaN(parsed)) parsed = parseFloat(rangeInput.value);
    parsed = Math.min(max, Math.max(min, parsed));
    parsed = Math.round(parsed / step) * step;
    rangeInput.value = parsed;
    valueInput.value = parsed.toFixed(1);
    updateSliderFill(rangeInput);
  }
  valueInput.addEventListener("change", commit);
  valueInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    }
  });
  valueInput.addEventListener("focus", () => valueInput.select());
}

intervalInput.addEventListener("input", () => {
  intervalValue.value = parseFloat(intervalInput.value).toFixed(1);
  updateSliderFill(intervalInput);
});
thresholdInput.addEventListener("input", () => {
  thresholdValue.value = parseFloat(thresholdInput.value).toFixed(1);
  updateSliderFill(thresholdInput);
});
wireSliderValueInput(intervalInput, intervalValue);
wireSliderValueInput(thresholdInput, thresholdValue);
updateSliderFill(intervalInput);
updateSliderFill(thresholdInput);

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
    renderMeter(cpuMeterBlocks, cpuMeter, usage.cpu_percent / 100, usage.cpu_percent > 50);
    cpuMeterValue.textContent = usage.cpu_percent.toFixed(1) + " %";
    renderMeter(memMeterBlocks, memMeter, usage.memory_mb / 800, usage.memory_mb > 400);
    memMeterValue.textContent = usage.memory_mb + " MB";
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

// ---------- settings category nav ----------

const settingsNavItems = document.querySelectorAll(".settings-nav-item");
const settingsGroups = document.querySelectorAll("#panel-settings .settings-group");
let currentSettingsSection = "appearance";

function setSettingsSection(section) {
  currentSettingsSection = section;
  settingsNavItems.forEach((btn) => btn.classList.toggle("active", btn.dataset.settingsSection === section));
  settingsGroups.forEach((group) => {
    group.classList.toggle("active", group.id === "settingsSection-" + section);
  });
  // Diagnostics is the only section that polls -- only run it while it's
  // actually the one on screen, not for the whole time Settings is open.
  if (section === "diagnostics") startSettingsPolling();
  else stopSettingsPolling();
}

settingsNavItems.forEach((btn) => {
  btn.addEventListener("click", () => setSettingsSection(btn.dataset.settingsSection));
});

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

      if (status.last_reading_ts != null && status.last_reading_ts !== lastKnownReadingTs) {
        const isFirstObservation = lastKnownReadingTs === null;
        lastKnownReadingTs = status.last_reading_ts;
        if (!isFirstObservation) pulseReading();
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

const historyDetail = document.getElementById("historyDetail");
const historyDetailEmpty = document.getElementById("historyDetailEmpty");
const historyDetailBody = document.getElementById("historyDetailBody");

let historySessions = [];
let openSessionStartedAt = null;
let lastRenderedHistorySignature = null;

function historySessionsSignature(sessions) {
  return sessions.map((s) => s.started_at + ":" + s.messages.length).join("|");
}

function formatSessionTime(unixSeconds) {
  const d = new Date(unixSeconds * 1000);
  return d.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function renderHistoryDetail(session) {
  historyDetailBody.innerHTML = "";
  for (const m of session.messages) {
    const isUser = m.role === "user";
    const div = document.createElement("div");
    div.className = "msg " + (isUser ? "user" : "assistant");
    const textEl = document.createElement("span");
    textEl.className = "msg-text";
    textEl.textContent = m.text;
    div.appendChild(textEl);
    if (!isUser) addCopyButton(div, () => m.text);
    historyDetailBody.appendChild(div);
  }
  historyDetailEmpty.classList.add("hidden");
  historyDetailBody.classList.remove("hidden");
}

function clearHistoryDetail() {
  openSessionStartedAt = null;
  historyDetailBody.classList.add("hidden");
  historyDetailBody.innerHTML = "";
  historyDetailEmpty.classList.remove("hidden");
}

function openHistorySession(session, itemEl) {
  openSessionStartedAt = session.started_at;
  historyList.querySelectorAll(".history-item.active").forEach((el) => el.classList.remove("active"));
  itemEl.classList.add("active");
  renderHistoryDetail(session);
}

async function deleteHistorySession(session) {
  openConfirmModal({
    title: "Delete this session?",
    body: "This permanently removes this conversation from your history. This can't be undone.",
    confirmLabel: "Delete",
    action: async () => {
      await window.bhai.call("delete_session_history", { started_at: session.started_at });
      historySessions = historySessions.filter((s) => s.started_at !== session.started_at);
      if (openSessionStartedAt === session.started_at) clearHistoryDetail();
      renderHistoryList();
    },
  });
}

function renderHistoryList() {
  lastRenderedHistorySignature = historySessionsSignature(historySessions);

  if (historySessions.length === 0) {
    historyList.innerHTML = '<div class="chat-empty">No saved sessions. Only sessions where you asked something are kept.</div>';
    clearHistoryDetail();
    return;
  }

  historyList.innerHTML = "";
  for (const session of [...historySessions].reverse()) {
    const item = document.createElement("div");
    item.className = "history-item nav-item-btn";
    if (session.started_at === openSessionStartedAt) item.classList.add("active");

    const time = document.createElement("span");
    time.className = "history-item-time";
    time.textContent = formatSessionTime(session.started_at);

    const right = document.createElement("span");
    right.className = "history-item-right";

    const count = document.createElement("span");
    count.className = "history-count";
    count.textContent = `${session.messages.length} MSGS`;

    const deleteBtn = document.createElement("button");
    deleteBtn.className = "icon-btn icon-btn--sm history-delete-btn";
    deleteBtn.title = "Delete this session";
    deleteBtn.setAttribute("aria-label", "Delete this session");
    deleteBtn.innerHTML =
      '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h12"/><path d="M8 6V4.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V6"/><path d="M5.5 6 6 16a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1l.5-10"/></svg>';
    deleteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteHistorySession(session);
    });

    right.appendChild(count);
    right.appendChild(deleteBtn);
    item.appendChild(time);
    item.appendChild(right);

    item.addEventListener("click", () => openHistorySession(session, item));

    historyList.appendChild(item);
  }
}

async function refreshHistory() {
  try {
    const result = await window.bhai.call("get_session_history");
    const sessions = result.sessions || [];
    // Opening History re-fetches every time, but the list is almost always
    // unchanged since the last visit -- rebuilding the DOM anyway wiped an
    // already-visible list and redrew it a beat later, which is what read
    // as a flicker. Skip the rebuild (and its entrance replay) when
    // nothing actually changed.
    if (historySessionsSignature(sessions) === lastRenderedHistorySignature) {
      historySessions = sessions;
      return;
    }
    historySessions = sessions;
    renderHistoryList();
  } catch (err) {
    // ignore transient errors
  }
}

// ---------- share screen picker ----------

const shareModal = document.getElementById("shareModal");
const shareModalCloseBtn = document.getElementById("shareModalCloseBtn");
const shareTabs = document.querySelectorAll("#shareModal .segmented-tab");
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

const SHARE_SKELETON_COUNT = 6;

function renderShareSkeleton() {
  shareGrid.innerHTML =
    '<div class="share-loading-label"><span class="typing-block"><span></span><span></span><span></span></span>SCANNING WINDOWS…</div>';
  for (let i = 0; i < SHARE_SKELETON_COUNT; i++) {
    const card = document.createElement("div");
    card.className = "share-card";
    card.innerHTML =
      '<div class="share-thumb-box"><div class="share-thumb-skeleton"></div></div><span class="share-thumb-skeleton share-label-skeleton"></span>';
    shareGrid.appendChild(card);
  }
}

async function openShareModal() {
  shareModal.classList.add("open");
  shareActions.classList.add("hidden");
  shareSelectedRect = null;
  shareSelectedHwnd = null;
  renderShareSkeleton();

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
    } else if (item.minimized) {
      thumbBox.innerHTML = '<span class="share-thumb-placeholder">Minimized</span>';
    } else {
      thumbBox.innerHTML = '<span class="share-thumb-placeholder">No preview</span>';
    }
    for (const corner of ["tl", "tr", "bl", "br"]) {
      const mark = document.createElement("span");
      mark.className = "corner " + corner;
      thumbBox.appendChild(mark);
    }

    const label = document.createElement("span");
    label.className = "share-label";
    label.textContent = item.label;
    card.title = item.label;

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
  currentReading.textContent = "No text read yet. Change something in the shared area.";
  readingHistory.innerHTML = '<div class="chat-empty">Readings will appear here as the screen changes.</div>';
  readingTsNodes.clear();
  lastReadingTimestamp = null;
});

// ---------- keyboard shortcuts ----------

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (shareModal.classList.contains("open")) {
      closeShareModal();
    } else if (confirmModal.classList.contains("open")) {
      confirmModal.classList.remove("open");
      confirmModalAction = null;
    } else if (welcomeModal.classList.contains("open")) {
      welcomeModal.classList.remove("open");
    } else if (activeTypewriterSkip) {
      activeTypewriterSkip();
    } else if (document.activeElement === queryInput) {
      queryInput.blur();
    }
    return;
  }

  if (e.ctrlKey && e.key >= "1" && e.key <= String(PANEL_ORDER.length)) {
    const idx = parseInt(e.key, 10) - 1;
    if (PANEL_ORDER[idx]) {
      e.preventDefault();
      switchPanel(PANEL_ORDER[idx]);
    }
    return;
  }

  if (e.ctrlKey && e.key === "Enter") {
    e.preventDefault();
    if (currentPanel !== "chat") switchPanel("chat");
    toggleAsk();
    return;
  }

  if (e.ctrlKey && (e.key === "p" || e.key === "P")) {
    if (!pauseBtn.disabled) {
      e.preventDefault();
      pauseBtn.click();
    }
    return;
  }

  const isTypingTarget = e.target === queryInput || e.target.tagName === "INPUT";
  if (!isTypingTarget && ((e.ctrlKey && (e.key === "k" || e.key === "K")) || e.key === "/")) {
    e.preventDefault();
    if (currentPanel !== "chat") switchPanel("chat");
    queryInput.focus();
  }
});

// ---------- home panel ----------

const GITHUB_URL = "https://github.com/SirMagnum/Project_BH-AI";

document.getElementById("homeGetStartedBtn").addEventListener("click", () => switchPanel("live"));
document.getElementById("homeGithubBtn").addEventListener("click", () => window.bhai.openExternal(GITHUB_URL));
// homeSignInBtn is intentionally dormant (disabled, no handler) -- wire it
// up to a real auth flow here once one exists.

// ---------- initial sync ----------
// window.bhai is synchronously available as soon as this script runs
// (exposed by the preload script before page scripts execute), unlike
// pywebview's old async "pywebviewready" event -- no readiness wait needed.

(async () => {
  try {
    // Home is the default panel on launch now, so live polling starts
    // only once the user actually switches to Live View (switchPanel
    // already starts/stops it per panel).

    const status = await window.bhai.call("get_status");
    sessionOn = status.is_running;
    lastKnownReadingTs = status.last_reading_ts != null ? status.last_reading_ts : null;
    if (sessionOn) {
      setToggleVisual(true);
      setStatus("watching");
    }
    const r = status.region;
    if (r) {
      regionInfo.textContent = `WATCHING ${r.w}×${r.h} AT (${r.x}, ${r.y})`;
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
