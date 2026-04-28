(() => {
  if (window.__wisprFlowPrototypeLoaded) return;
  window.__wisprFlowPrototypeLoaded = true;

  const DEMO_TEXT = "[demo transcript would land here]";
  const PILL_WIDTH = 120;
  const PILL_HEIGHT = 40;
  const DEFAULT_INSET = 24;
  const SNAP_DISTANCE = 20;
  const CLICK_THRESHOLD = 5;
  const HOLD_THRESHOLD_MS = 300;
  const IDLE_DELAY_MS = 3000;

  const host = window.location.hostname || "local";
  const storageKeys = {
    position: `wf:position:${host}`,
    magnetic: "wf:magneticEnabled",
    hiddenUntil: "wf:hiddenUntil",
    mirror: "wf:mirrorAcrossDisplays"
  };

  const state = {
    x: Math.max(DEFAULT_INSET, window.innerWidth - PILL_WIDTH - DEFAULT_INSET),
    y: Math.max(DEFAULT_INSET, window.innerHeight - PILL_HEIGHT - DEFAULT_INSET),
    magneticEnabled: true,
    mirrorAcrossDisplays: false,
    hiddenUntil: 0,
    focusedField: null,
    lockedField: null,
    recording: false,
    pushToTalk: false,
    lastTranscript: "",
    idleTimer: null,
    holdTimer: null,
    holdStartedRecording: false,
    lastLocalShortcutAt: 0,
    menuOpen: false,
    screenDetails: null,
    currentScreenInfo: null,
    screenPermissionRequested: false,
    mirrorSuggestionDismissed: false,
    toastQueue: [],
    toastVisible: false
  };

  const els = buildUi();
  document.documentElement.appendChild(els.root);

  init();

  async function init() {
    await loadStoredState();
    setPosition(state.x, state.y, false);
    applyHiddenState();
    bindEvents();
    refreshFocusedField();
    updateMagneticPosition();
    updateRecordingUi();
    resetIdleTimer();
    requestActivePillSnapshot();
    publishActivePill();
  }

  function buildUi() {
    const root = document.createElement("div");
    root.id = "wf-prototype-root";
    root.innerHTML = `
      <div class="wf-pill wf-entering" role="button" aria-label="Wispr Flow demo pill" title="Wispr Flow prototype">
        <span class="wf-grip" aria-hidden="true"><span></span><span></span><span></span><span></span></span>
        <span class="wf-mic" aria-hidden="true">
          <svg viewBox="0 0 24 24" focusable="false">
            <path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3Zm5-3a1 1 0 1 0-2 0 3 3 0 1 1-6 0 1 1 0 1 0-2 0 5 5 0 0 0 4 4.9V18H9a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2h-2v-2.1a5 5 0 0 0 4-4.9Z"></path>
          </svg>
        </span>
        <span class="wf-label">Flow</span>
        <button class="wf-menu-button" type="button" aria-label="Open Wispr Flow demo menu" aria-expanded="false">⌄</button>
      </div>
      <div class="wf-menu" role="menu" aria-hidden="true">
        <div class="wf-shortcut">Press <strong>Alt+Space</strong> to start</div>
        <button class="wf-row" type="button" data-action="toggle-magnetic">
          <span>Magnetic to caret</span><span class="wf-state" data-role="magnetic-state"></span>
        </button>
        <button class="wf-row" type="button" data-action="toggle-mirror">
          <span>Mirror across displays</span><span class="wf-state" data-role="mirror-state"></span>
        </button>
        <button class="wf-row wf-mirror-suggestion" type="button" data-action="accept-mirror">
          <span>Mirror to primary?</span><span class="wf-state">Try it</span>
        </button>
        <button class="wf-row" type="button" data-action="hide">Hide for 1 hour</button>
        <button class="wf-row" type="button" data-action="reset">Reset position</button>
        <button class="wf-row" type="button" data-action="paste-last">Paste last transcript</button>
      </div>
      <div class="wf-cursor-dot" aria-hidden="true"></div>
      <button class="wf-ghost-pill" type="button" aria-label="Focus active Wispr Flow pill">→ Display 2</button>
      <div class="wf-toast-layer" aria-live="polite"></div>
    `;

    return {
      root,
      pill: root.querySelector(".wf-pill"),
      menuButton: root.querySelector(".wf-menu-button"),
      menu: root.querySelector(".wf-menu"),
      magneticState: root.querySelector('[data-role="magnetic-state"]'),
      mirrorState: root.querySelector('[data-role="mirror-state"]'),
      mirrorSuggestion: root.querySelector(".wf-mirror-suggestion"),
      cursorDot: root.querySelector(".wf-cursor-dot"),
      ghost: root.querySelector(".wf-ghost-pill"),
      toastLayer: root.querySelector(".wf-toast-layer")
    };
  }

  async function loadStoredState() {
    const stored = await storageGet([storageKeys.position, storageKeys.magnetic, storageKeys.hiddenUntil, storageKeys.mirror]);
    const position = stored[storageKeys.position];
    if (position && Number.isFinite(position.x) && Number.isFinite(position.y)) {
      state.x = clamp(position.x, 8, window.innerWidth - 48);
      state.y = clamp(position.y, 8, window.innerHeight - 24);
    }
    if (typeof stored[storageKeys.magnetic] === "boolean") state.magneticEnabled = stored[storageKeys.magnetic];
    if (typeof stored[storageKeys.hiddenUntil] === "number") state.hiddenUntil = stored[storageKeys.hiddenUntil];
    if (typeof stored[storageKeys.mirror] === "boolean") state.mirrorAcrossDisplays = stored[storageKeys.mirror];
    updateMenuState();
  }

  function bindEvents() {
    let pointer = null;

    els.pill.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.target.closest(".wf-menu-button")) return;
      pointer = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        baseX: state.x,
        baseY: state.y,
        moved: false
      };
      els.pill.setPointerCapture(event.pointerId);
      els.pill.classList.add("wf-dragging");
      setMenuOpen(false);
      wakeFromIdle();
      event.preventDefault();
    });

    els.pill.addEventListener("pointermove", (event) => {
      if (!pointer || event.pointerId !== pointer.id) return;
      const dx = event.clientX - pointer.startX;
      const dy = event.clientY - pointer.startY;
      if (Math.hypot(dx, dy) >= CLICK_THRESHOLD) pointer.moved = true;
      setPosition(pointer.baseX + dx, pointer.baseY + dy, false);
      event.preventDefault();
    });

    els.pill.addEventListener("pointerup", async (event) => {
      if (!pointer || event.pointerId !== pointer.id) return;
      els.pill.releasePointerCapture(event.pointerId);
      els.pill.classList.remove("wf-dragging");
      const wasDrag = pointer.moved;
      pointer = null;

      if (wasDrag) {
        snapToEdges();
        state.magneticEnabled = false;
        await storageSet({
          [storageKeys.position]: { x: state.x, y: state.y },
          [storageKeys.magnetic]: state.magneticEnabled
        });
        updateMenuState();
      } else {
        toggleRecording();
      }
      resetIdleTimer();
      event.preventDefault();
    });

    els.menuButton.addEventListener("click", (event) => {
      event.stopPropagation();
      setMenuOpen(!state.menuOpen);
      if (state.menuOpen) requestScreenDetailsForMenu();
    });

    els.menu.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-action]");
      if (!button) return;
      handleMenuAction(button.dataset.action);
    });

    els.ghost.addEventListener("click", () => {
      safeSendMessage({ type: "WF_FOCUS_ACTIVE_WINDOW" });
    });

    document.addEventListener("click", (event) => {
      if (!els.root.contains(event.target)) setMenuOpen(false);
    }, true);

    document.addEventListener("focusin", (event) => {
      const field = getEditableField(event.target);
      if (!field) return;
      state.focusedField = field;
      wakeFromIdle();
      updateMagneticPosition();
      updateCursorDot();
      updateLockOutline();
    }, true);

    document.addEventListener("focusout", () => {
      setTimeout(() => {
        refreshFocusedField();
        updateCursorDot();
        updateLockOutline();
      }, 0);
    }, true);

    document.addEventListener("keydown", handleShortcutDown, true);
    document.addEventListener("keyup", handleShortcutUp, true);
    window.addEventListener("resize", handleResize);
    window.addEventListener("scroll", () => {
      updateMagneticPosition();
      updateCursorDot();
      updateLockOutline();
    }, true);

    chrome.runtime.onMessage.addListener((message) => {
      if (message?.type === "WF_COMMAND_TOGGLE_RECORDING") {
        if (Date.now() - state.lastLocalShortcutAt < 800) return;
        toggleRecording();
      }
      if (message?.type === "WF_GHOST_PILL_UPDATE") {
        handleGhostUpdate(message.payload);
      }
    });
  }

  function handleShortcutDown(event) {
    if (!isAltSpace(event) || event.repeat) return;
    event.preventDefault();
    event.stopPropagation();
    clearTimeout(state.holdTimer);
    state.lastLocalShortcutAt = Date.now();
    state.holdStartedRecording = false;
    state.holdTimer = window.setTimeout(() => {
      state.holdStartedRecording = true;
      startRecording(true);
    }, HOLD_THRESHOLD_MS);
  }

  function handleShortcutUp(event) {
    if (!isAltSpace(event)) return;
    event.preventDefault();
    event.stopPropagation();
    clearTimeout(state.holdTimer);
    state.lastLocalShortcutAt = Date.now();
    if (state.holdStartedRecording) {
      stopRecording(true);
    } else {
      toggleRecording();
    }
    state.holdStartedRecording = false;
  }

  function isAltSpace(event) {
    return event.altKey && !event.ctrlKey && !event.metaKey && event.code === "Space";
  }

  async function handleMenuAction(action) {
    if (action === "toggle-magnetic") {
      state.magneticEnabled = !state.magneticEnabled;
      await storageSet({ [storageKeys.magnetic]: state.magneticEnabled });
      updateMenuState();
      updateMagneticPosition();
    }

    if (action === "toggle-mirror" || action === "accept-mirror") {
      state.mirrorAcrossDisplays = action === "accept-mirror" ? true : !state.mirrorAcrossDisplays;
      state.mirrorSuggestionDismissed = true;
      await storageSet({ [storageKeys.mirror]: state.mirrorAcrossDisplays });
      updateMenuState();
      requestScreenDetailsForMenu();
      publishActivePill();
    }

    if (action === "hide") {
      state.hiddenUntil = Date.now() + 60 * 60 * 1000;
      await storageSet({ [storageKeys.hiddenUntil]: state.hiddenUntil });
      applyHiddenState();
      setMenuOpen(false);
    }

    if (action === "reset") {
      state.x = Math.max(DEFAULT_INSET, window.innerWidth - PILL_WIDTH - DEFAULT_INSET);
      state.y = Math.max(DEFAULT_INSET, window.innerHeight - PILL_HEIGHT - DEFAULT_INSET);
      state.magneticEnabled = false;
      setPosition(state.x, state.y, true);
      await storageSet({
        [storageKeys.position]: { x: state.x, y: state.y },
        [storageKeys.magnetic]: state.magneticEnabled
      });
      updateMenuState();
    }

    if (action === "paste-last") {
      const target = state.focusedField || getEditableField(document.activeElement);
      if (target && state.lastTranscript) {
        insertTranscript(target, state.lastTranscript);
        queueToast(`✓ Pasted to ${resolveFieldLabel(target)}`);
      } else {
        queueToast("No transcript to paste yet");
      }
    }
  }

  function startRecording(pushToTalk = false) {
    if (state.recording) return;
    refreshFocusedField();
    state.recording = true;
    state.pushToTalk = pushToTalk;
    state.lockedField = state.focusedField || getEditableField(document.activeElement);
    updateRecordingUi();
    updateCursorDot();
    updateLockOutline();
    publishActivePill();
  }

  function stopRecording(shouldInsert) {
    if (!state.recording) return;
    const target = state.lockedField;
    state.recording = false;
    state.pushToTalk = false;

    if (shouldInsert && target && document.documentElement.contains(target)) {
      insertTranscript(target, DEMO_TEXT);
      state.lastTranscript = DEMO_TEXT;
      queueToast(`✓ Pasted to ${resolveFieldLabel(target)}`);
    }

    clearLockOutline();
    state.lockedField = null;
    updateRecordingUi();
    updateCursorDot();
    publishActivePill();
  }

  function toggleRecording() {
    if (state.recording) stopRecording(true);
    else startRecording(false);
  }

  function updateRecordingUi() {
    els.pill.classList.toggle("wf-recording", state.recording);
    els.pill.classList.toggle("wf-push-to-talk", state.pushToTalk);
  }

  function refreshFocusedField() {
    state.focusedField = getEditableField(document.activeElement);
  }

  function getEditableField(node) {
    if (!node || node === document.body || node === document.documentElement) return null;
    if (node.nodeType !== Node.ELEMENT_NODE) node = node.parentElement;
    const element = node.closest?.("input, textarea, [contenteditable='true'], [contenteditable='']");
    if (!element) return null;
    if (element.matches("input")) {
      const type = (element.getAttribute("type") || "text").toLowerCase();
      const textTypes = new Set(["text", "search", "email", "url", "tel", "password", "number"]);
      if (!textTypes.has(type)) return null;
    }
    return element;
  }

  function updateMagneticPosition() {
    if (!state.magneticEnabled || !state.focusedField || state.recording) return;
    const rect = state.focusedField.getBoundingClientRect();
    if (!isVisibleRect(rect)) return;

    const pillRect = els.pill.getBoundingClientRect();
    const width = pillRect.width || PILL_WIDTH;
    const height = pillRect.height || PILL_HEIGHT;
    let nextX = rect.right + 12;
    let nextY = rect.top - 12;

    if (nextX + width > window.innerWidth - 8) nextX = rect.right - width;
    if (nextY < 8) nextY = rect.top + 8;
    nextX = clamp(nextX, 8, window.innerWidth - width - 8);
    nextY = clamp(nextY, 8, window.innerHeight - height - 8);
    setPosition(nextX, nextY, true, true);
  }

  function setPosition(x, y, animate = true, spring = false) {
    const rect = els.pill.getBoundingClientRect();
    const width = rect.width || PILL_WIDTH;
    const height = rect.height || PILL_HEIGHT;
    state.x = clamp(x, 8, window.innerWidth - Math.min(width, window.innerWidth - 16) - 8);
    state.y = clamp(y, 8, window.innerHeight - Math.min(height, window.innerHeight - 16) - 8);
    els.root.style.setProperty("--wf-x", `${Math.round(state.x)}px`);
    els.root.style.setProperty("--wf-y", `${Math.round(state.y)}px`);
    els.pill.classList.toggle("wf-no-transition", !animate);
    els.pill.classList.toggle("wf-spring", spring);
    positionMenu();
    positionToastLayer();
  }

  async function snapToEdges() {
    const rect = els.pill.getBoundingClientRect();
    let nextX = state.x;
    let nextY = state.y;
    if (rect.left <= SNAP_DISTANCE) nextX = 8;
    if (window.innerWidth - rect.right <= SNAP_DISTANCE) nextX = window.innerWidth - rect.width - 8;
    if (rect.top <= SNAP_DISTANCE) nextY = 8;
    if (window.innerHeight - rect.bottom <= SNAP_DISTANCE) nextY = window.innerHeight - rect.height - 8;
    setPosition(nextX, nextY, true, true);
  }

  function handleResize() {
    setPosition(state.x, state.y, false);
    updateMagneticPosition();
    updateCursorDot();
    publishActivePill();
  }

  function positionMenu() {
    const pillRect = els.pill.getBoundingClientRect();
    const menuWidth = 230;
    const opensUp = pillRect.top > window.innerHeight / 2;
    const x = clamp(pillRect.right - menuWidth, 8, window.innerWidth - menuWidth - 8);
    const y = opensUp ? pillRect.top - 12 : pillRect.bottom + 12;
    els.root.style.setProperty("--wf-menu-x", `${Math.round(x)}px`);
    els.root.style.setProperty("--wf-menu-y", `${Math.round(y)}px`);
    els.menu.classList.toggle("wf-menu-up", opensUp);
  }

  function positionToastLayer() {
    const pillRect = els.pill.getBoundingClientRect();
    const below = pillRect.top < window.innerHeight / 2;
    els.toastLayer.style.left = `${Math.round(pillRect.left + pillRect.width / 2)}px`;
    els.toastLayer.style.top = below ? `${Math.round(pillRect.bottom + 8)}px` : "auto";
    els.toastLayer.style.bottom = below ? "auto" : `${Math.round(window.innerHeight - pillRect.top + 8)}px`;
    els.toastLayer.classList.toggle("wf-toast-below", below);
  }

  function setMenuOpen(open) {
    state.menuOpen = open;
    els.menu.classList.toggle("wf-open", open);
    els.menu.setAttribute("aria-hidden", String(!open));
    els.menuButton.setAttribute("aria-expanded", String(open));
    positionMenu();
    wakeFromIdle();
  }

  function updateMenuState() {
    els.magneticState.textContent = state.magneticEnabled ? "On" : "Off";
    els.mirrorState.textContent = state.mirrorAcrossDisplays ? "On" : "Off";
    els.mirrorSuggestion.classList.toggle("wf-visible", shouldShowMirrorSuggestion());
  }

  function applyHiddenState() {
    const hidden = Date.now() < state.hiddenUntil;
    els.pill.classList.toggle("wf-hidden", hidden);
    els.menu.classList.remove("wf-open");
    state.menuOpen = false;
  }

  function resetIdleTimer() {
    clearTimeout(state.idleTimer);
    els.pill.classList.remove("wf-idle");
    if (state.recording || state.menuOpen) return;
    state.idleTimer = window.setTimeout(() => {
      els.pill.classList.add("wf-idle");
    }, IDLE_DELAY_MS);
  }

  function wakeFromIdle() {
    els.pill.classList.remove("wf-idle");
    resetIdleTimer();
  }

  function updateCursorDot() {
    if (!state.recording || !state.lockedField || !document.documentElement.contains(state.lockedField)) {
      els.cursorDot.classList.remove("wf-visible");
      return;
    }

    const rect = state.lockedField.getBoundingClientRect();
    if (!isVisibleRect(rect)) {
      els.cursorDot.classList.remove("wf-visible");
      return;
    }
    els.cursorDot.style.left = `${Math.round(rect.right + 6)}px`;
    els.cursorDot.style.top = `${Math.round(rect.top + rect.height / 2)}px`;
    els.cursorDot.classList.add("wf-visible");
  }

  function updateLockOutline() {
    clearLockOutline(false);
    if (!state.recording || !state.lockedField || !document.documentElement.contains(state.lockedField)) return;
    const focusDrifted = state.focusedField && state.focusedField !== state.lockedField;
    if (focusDrifted) state.lockedField.classList.add("wf-field-lock-outline");
  }

  function clearLockOutline(clearTarget = true) {
    document.querySelectorAll(".wf-field-lock-outline").forEach((element) => {
      element.classList.remove("wf-field-lock-outline");
    });
    if (clearTarget) state.lockedField = null;
  }

  function insertTranscript(target, text) {
    target.focus({ preventScroll: true });
    if (target.matches("textarea, input")) {
      const start = target.selectionStart ?? target.value.length;
      const end = target.selectionEnd ?? target.value.length;
      target.value = `${target.value.slice(0, start)}${text}${target.value.slice(end)}`;
      const cursor = start + text.length;
      target.setSelectionRange(cursor, cursor);
      target.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
      target.dispatchEvent(new Event("change", { bubbles: true }));
      return;
    }

    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(target);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
    document.execCommand("insertText", false, text);
    target.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
  }

  function resolveFieldLabel(field) {
    const ariaLabel = field.getAttribute("aria-label")?.trim();
    if (ariaLabel) return truncate(ariaLabel, 30);

    const placeholder = field.getAttribute("placeholder")?.trim();
    if (placeholder) return truncate(placeholder, 30);

    const id = field.getAttribute("id");
    const explicitLabel = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
    const nestedLabel = field.closest("label");
    const labelText = (explicitLabel?.textContent || nestedLabel?.textContent || "").trim().replace(/\s+/g, " ");
    if (labelText) return truncate(labelText, 30);

    return "active field";
  }

  function queueToast(text) {
    state.toastQueue.push(text);
    if (state.toastQueue.length > 3) state.toastQueue.shift();
    showNextToast();
  }

  function showNextToast() {
    if (state.toastVisible || !state.toastQueue.length) return;
    state.toastVisible = true;
    positionToastLayer();
    const toast = document.createElement("button");
    toast.type = "button";
    toast.className = "wf-toast";
    toast.textContent = state.toastQueue.shift();
    toast.addEventListener("click", () => dismissToast(toast));
    els.toastLayer.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add("wf-visible"));
    window.setTimeout(() => dismissToast(toast), 2250);
  }

  function dismissToast(toast) {
    if (!toast.isConnected) return;
    toast.classList.remove("wf-visible");
    window.setTimeout(() => {
      toast.remove();
      state.toastVisible = false;
      showNextToast();
    }, 220);
  }

  async function requestScreenDetailsForMenu() {
    if (state.screenPermissionRequested) return;
    state.screenPermissionRequested = true;

    try {
      if ("getScreenDetails" in window) {
        state.screenDetails = await window.getScreenDetails();
        state.screenDetails.addEventListener?.("currentscreenchange", publishActivePill);
        state.currentScreenInfo = toScreenInfo(state.screenDetails.currentScreen);
      } else {
        state.currentScreenInfo = fallbackScreenInfo();
        if (state.currentScreenInfo.isSecondary) queueToast("Pill detected on a secondary display.");
      }
    } catch {
      state.currentScreenInfo = fallbackScreenInfo();
    }

    if (state.currentScreenInfo?.isSecondary && !state.mirrorSuggestionDismissed) {
      updateMenuState();
    }
    publishActivePill();
  }

  function shouldShowMirrorSuggestion() {
    return Boolean(state.currentScreenInfo?.isSecondary && !state.mirrorAcrossDisplays && !state.mirrorSuggestionDismissed);
  }

  async function publishActivePill() {
    const screenInfo = state.currentScreenInfo || fallbackScreenInfo();
    safeSendMessage({
      type: "WF_ACTIVE_PILL_UPDATE",
      payload: {
        host,
        x: state.x,
        y: state.y,
        recording: state.recording,
        mirrorAcrossDisplays: state.mirrorAcrossDisplays,
        screenId: screenInfo.id,
        screenLabel: screenInfo.label,
        isPrimary: !screenInfo.isSecondary,
        isSecondary: screenInfo.isSecondary
      }
    });
  }

  function requestActivePillSnapshot() {
    safeSendMessage({ type: "WF_REQUEST_ACTIVE_PILL" }, (response) => {
      if (response?.payload) handleGhostUpdate(response.payload);
    });
  }

  function handleGhostUpdate(active) {
    if (!active || !active.mirrorAcrossDisplays || !active.isSecondary) {
      els.ghost.classList.remove("wf-visible");
      return;
    }

    const local = state.currentScreenInfo || fallbackScreenInfo();
    const shouldShow = !local.isSecondary;
    if (!shouldShow) {
      els.ghost.classList.remove("wf-visible");
      return;
    }

    els.ghost.textContent = `→ ${active.screenLabel || "Display 2"}`;
    els.ghost.classList.add("wf-visible");
  }

  function toScreenInfo(screen) {
    if (!screen) return fallbackScreenInfo();
    return {
      id: `${screen.left}:${screen.top}:${screen.width}:${screen.height}`,
      label: screen.label || (screen.isPrimary ? "Primary" : "Display 2"),
      isSecondary: screen.isPrimary === false
    };
  }

  function fallbackScreenInfo() {
    const outsidePrimary = window.screenX < 0 || window.screenY < 0 || window.screenX > window.screen.availWidth;
    return {
      id: outsidePrimary ? "secondary-heuristic" : "primary-heuristic",
      label: outsidePrimary ? "Display 2" : "Primary",
      isSecondary: outsidePrimary
    };
  }

  function storageGet(keys) {
    return new Promise((resolve) => {
      chrome.storage.local.get(keys, resolve);
    });
  }

  function storageSet(values) {
    return new Promise((resolve) => {
      chrome.storage.local.set(values, resolve);
    });
  }

  function safeSendMessage(message, callback) {
    try {
      const result = chrome.runtime.sendMessage(message, callback);
      if (result?.catch) result.catch(() => {});
    } catch {
      // Some restricted pages unload extension contexts aggressively; ignore demo telemetry failures.
    }
  }

  function isVisibleRect(rect) {
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), Math.max(min, max));
  }

  function truncate(value, max) {
    return value.length > max ? `${value.slice(0, max - 1)}…` : value;
  }
})();
