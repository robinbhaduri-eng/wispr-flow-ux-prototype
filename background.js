const activePillByScreen = new Map();

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-recording") return;

  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  for (const tab of tabs) {
    if (tab.id) {
      chrome.tabs.sendMessage(tab.id, { type: "WF_COMMAND_TOGGLE_RECORDING" }).catch(() => {});
    }
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === "WF_ACTIVE_PILL_UPDATE") {
    const tabId = sender.tab?.id;
    const windowId = sender.tab?.windowId;
    const payload = {
      ...message.payload,
      tabId,
      windowId,
      updatedAt: Date.now()
    };

    activePillByScreen.set(payload.screenId || "unknown", payload);
    broadcast({ type: "WF_GHOST_PILL_UPDATE", payload });
    sendResponse({ ok: true });
    return true;
  }

  if (message.type === "WF_FOCUS_ACTIVE_WINDOW") {
    const active = newestActivePill();
    if (!active?.windowId || !active?.tabId) {
      sendResponse({ ok: false, reason: "No active pill window is known." });
      return true;
    }

    chrome.windows.update(active.windowId, { focused: true }).catch(() => {});
    chrome.tabs.update(active.tabId, { active: true }).catch(() => {});
    sendResponse({ ok: true });
    return true;
  }

  if (message.type === "WF_REQUEST_ACTIVE_PILL") {
    sendResponse({ ok: true, payload: newestActivePill() });
    return true;
  }

  return false;
});

function newestActivePill() {
  return Array.from(activePillByScreen.values()).sort((a, b) => b.updatedAt - a.updatedAt)[0] || null;
}

async function broadcast(message) {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (tab.id) {
      chrome.tabs.sendMessage(tab.id, message).catch(() => {});
    }
  }
}
