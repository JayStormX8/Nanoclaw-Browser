// NanoClaw Browser Automation - Background Service Worker
// Coordinates all automation actions across tabs

// ─── State ───────────────────────────────────────────────────────────────────

const state = {
  automationActive: false,
  currentTabId: null,
  taskQueue: [],
  isProcessing: false,
  actionLog: [],
  settings: {
    humanDelay: true,
    minDelay: 50,
    maxDelay: 200,
    screenshotOnAction: false,
    highlightElements: true,
  },
};

// ─── Initialization ──────────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });

  chrome.contextMenus.create({
    id: "nanoclaw-inspect",
    title: "NanoClaw: Inspect Element",
    contexts: ["all"],
  });

  chrome.contextMenus.create({
    id: "nanoclaw-snapshot",
    title: "NanoClaw: Take Page Snapshot",
    contexts: ["page"],
  });

  chrome.contextMenus.create({
    id: "nanoclaw-automate",
    title: "NanoClaw: Start Automation",
    contexts: ["page"],
  });

  chrome.storage.local.get("settings", (result) => {
    if (result.settings) {
      Object.assign(state.settings, result.settings);
    }
  });
});

// ─── Command Handlers ────────────────────────────────────────────────────────

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "toggle-automation") {
    toggleAutomation(tab.id);
  } else if (command === "take-snapshot") {
    executeAction(tab.id, { type: "snapshot" });
  }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "nanoclaw-inspect") {
    sendToContent(tab.id, { type: "toggle-inspect-mode" });
  } else if (info.menuItemId === "nanoclaw-snapshot") {
    executeAction(tab.id, { type: "snapshot" });
  } else if (info.menuItemId === "nanoclaw-automate") {
    toggleAutomation(tab.id);
  }
});

// ─── Message Router ──────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const handler = messageHandlers[message.type];
  if (handler) {
    const result = handler(message, sender);
    if (result instanceof Promise) {
      result.then(sendResponse).catch((err) =>
        sendResponse({ error: err.message })
      );
      return true; // async response
    }
    sendResponse(result);
  } else {
    sendResponse({ error: `Unknown message type: ${message.type}` });
  }
  return false;
});

const messageHandlers = {
  // ── Navigation ──
  "navigate": async (msg) => {
    const tab = await chrome.tabs.update(state.currentTabId || msg.tabId, {
      url: msg.url,
    });
    await waitForNavigation(tab.id);
    logAction("navigate", { url: msg.url });
    return { success: true, tabId: tab.id };
  },

  "navigate-back": async (msg) => {
    await chrome.tabs.goBack(msg.tabId);
    await waitForNavigation(msg.tabId);
    logAction("back", {});
    return { success: true };
  },

  "navigate-forward": async (msg) => {
    await chrome.tabs.goForward(msg.tabId);
    await waitForNavigation(msg.tabId);
    logAction("forward", {});
    return { success: true };
  },

  "reload": async (msg) => {
    await chrome.tabs.reload(msg.tabId);
    await waitForNavigation(msg.tabId);
    logAction("reload", {});
    return { success: true };
  },

  "new-tab": async (msg) => {
    const tab = await chrome.tabs.create({ url: msg.url || "about:blank" });
    state.currentTabId = tab.id;
    logAction("new-tab", { url: msg.url });
    return { success: true, tabId: tab.id };
  },

  "close-tab": async (msg) => {
    await chrome.tabs.remove(msg.tabId);
    logAction("close-tab", { tabId: msg.tabId });
    return { success: true };
  },

  "get-tabs": async () => {
    const tabs = await chrome.tabs.query({});
    return {
      tabs: tabs.map((t) => ({
        id: t.id,
        url: t.url,
        title: t.title,
        active: t.active,
      })),
    };
  },

  "switch-tab": async (msg) => {
    await chrome.tabs.update(msg.tabId, { active: true });
    state.currentTabId = msg.tabId;
    logAction("switch-tab", { tabId: msg.tabId });
    return { success: true };
  },

  // ── DOM Interaction (forwarded to content script) ──
  "click": async (msg) => {
    await humanDelay();
    const result = await sendToContent(msg.tabId, {
      type: "click",
      selector: msg.selector,
      ref: msg.ref,
      options: msg.options,
    });
    logAction("click", { selector: msg.selector, ref: msg.ref });
    return result;
  },

  "dblclick": async (msg) => {
    await humanDelay();
    const result = await sendToContent(msg.tabId, {
      type: "dblclick",
      selector: msg.selector,
      ref: msg.ref,
    });
    logAction("dblclick", { selector: msg.selector, ref: msg.ref });
    return result;
  },

  "fill": async (msg) => {
    await humanDelay();
    const result = await sendToContent(msg.tabId, {
      type: "fill",
      selector: msg.selector,
      ref: msg.ref,
      value: msg.value,
      humanTyping: state.settings.humanDelay,
    });
    logAction("fill", {
      selector: msg.selector,
      ref: msg.ref,
      value: msg.value,
    });
    return result;
  },

  "type": async (msg) => {
    await humanDelay();
    const result = await sendToContent(msg.tabId, {
      type: "type-text",
      text: msg.text,
      selector: msg.selector,
      ref: msg.ref,
    });
    logAction("type", { text: msg.text });
    return result;
  },

  "press": async (msg) => {
    await humanDelay();
    const result = await sendToContent(msg.tabId, {
      type: "press-key",
      key: msg.key,
      modifiers: msg.modifiers,
    });
    logAction("press", { key: msg.key });
    return result;
  },

  "hover": async (msg) => {
    await humanDelay();
    const result = await sendToContent(msg.tabId, {
      type: "hover",
      selector: msg.selector,
      ref: msg.ref,
    });
    logAction("hover", { selector: msg.selector, ref: msg.ref });
    return result;
  },

  "scroll": async (msg) => {
    const result = await sendToContent(msg.tabId, {
      type: "scroll",
      direction: msg.direction,
      amount: msg.amount,
      selector: msg.selector,
    });
    logAction("scroll", { direction: msg.direction, amount: msg.amount });
    return result;
  },

  "select": async (msg) => {
    await humanDelay();
    const result = await sendToContent(msg.tabId, {
      type: "select-option",
      selector: msg.selector,
      ref: msg.ref,
      value: msg.value,
    });
    logAction("select", { selector: msg.selector, value: msg.value });
    return result;
  },

  "check": async (msg) => {
    await humanDelay();
    const result = await sendToContent(msg.tabId, {
      type: "check",
      selector: msg.selector,
      ref: msg.ref,
      checked: msg.checked,
    });
    logAction("check", { selector: msg.selector, checked: msg.checked });
    return result;
  },

  "focus": async (msg) => {
    const result = await sendToContent(msg.tabId, {
      type: "focus",
      selector: msg.selector,
      ref: msg.ref,
    });
    logAction("focus", { selector: msg.selector });
    return result;
  },

  "drag-drop": async (msg) => {
    await humanDelay();
    const result = await sendToContent(msg.tabId, {
      type: "drag-drop",
      source: msg.source,
      target: msg.target,
    });
    logAction("drag-drop", { source: msg.source, target: msg.target });
    return result;
  },

  "upload": async (msg) => {
    const result = await sendToContent(msg.tabId, {
      type: "upload-file",
      selector: msg.selector,
      ref: msg.ref,
      dataUrl: msg.dataUrl,
      filename: msg.filename,
    });
    logAction("upload", { selector: msg.selector, filename: msg.filename });
    return result;
  },

  // ── Data Extraction ──
  "snapshot": async (msg) => {
    const result = await sendToContent(msg.tabId, {
      type: "snapshot",
      options: msg.options || {},
    });
    logAction("snapshot", {});
    return result;
  },

  "get-text": async (msg) => {
    return await sendToContent(msg.tabId, {
      type: "get-text",
      selector: msg.selector,
      ref: msg.ref,
    });
  },

  "get-html": async (msg) => {
    return await sendToContent(msg.tabId, {
      type: "get-html",
      selector: msg.selector,
      ref: msg.ref,
      outer: msg.outer,
    });
  },

  "get-value": async (msg) => {
    return await sendToContent(msg.tabId, {
      type: "get-value",
      selector: msg.selector,
      ref: msg.ref,
    });
  },

  "get-attribute": async (msg) => {
    return await sendToContent(msg.tabId, {
      type: "get-attribute",
      selector: msg.selector,
      ref: msg.ref,
      attribute: msg.attribute,
    });
  },

  "get-page-info": async (msg) => {
    const tab = await chrome.tabs.get(msg.tabId);
    const contentInfo = await sendToContent(msg.tabId, {
      type: "get-page-info",
    });
    return {
      url: tab.url,
      title: tab.title,
      ...contentInfo,
    };
  },

  "eval": async (msg) => {
    const results = await chrome.scripting.executeScript({
      target: { tabId: msg.tabId },
      func: (code) => {
        try {
          return { result: eval(code), error: null };
        } catch (e) {
          return { result: null, error: e.message };
        }
      },
      args: [msg.code],
      world: "MAIN",
    });
    logAction("eval", { code: msg.code.substring(0, 100) });
    return results[0]?.result || { error: "No result" };
  },

  // ── Screenshots ──
  "screenshot": async (msg) => {
    const dataUrl = await chrome.tabs.captureVisibleTab(null, {
      format: msg.format || "png",
      quality: msg.quality || 90,
    });
    logAction("screenshot", {});
    return { dataUrl };
  },

  "screenshot-element": async (msg) => {
    const result = await sendToContent(msg.tabId, {
      type: "screenshot-element",
      selector: msg.selector,
      ref: msg.ref,
    });
    return result;
  },

  // ── Wait ──
  "wait": async (msg) => {
    if (msg.ms) {
      await sleep(msg.ms);
      return { success: true };
    }
    if (msg.selector || msg.ref) {
      return await sendToContent(msg.tabId, {
        type: "wait-for",
        selector: msg.selector,
        ref: msg.ref,
        timeout: msg.timeout || 10000,
      });
    }
    if (msg.text) {
      return await sendToContent(msg.tabId, {
        type: "wait-for-text",
        text: msg.text,
        timeout: msg.timeout || 10000,
      });
    }
    if (msg.navigation) {
      await waitForNavigation(msg.tabId, msg.timeout);
      return { success: true };
    }
    return { error: "No wait condition specified" };
  },

  // ── Cookies & Storage ──
  "get-cookies": async (msg) => {
    const cookies = await chrome.cookies.getAll({ url: msg.url });
    return { cookies };
  },

  "set-cookie": async (msg) => {
    await chrome.cookies.set(msg.cookie);
    return { success: true };
  },

  "clear-cookies": async (msg) => {
    const cookies = await chrome.cookies.getAll({ url: msg.url });
    for (const cookie of cookies) {
      await chrome.cookies.remove({
        url: msg.url,
        name: cookie.name,
      });
    }
    return { success: true, removed: cookies.length };
  },

  "get-storage": async (msg) => {
    return await sendToContent(msg.tabId, {
      type: "get-storage",
      storageType: msg.storageType || "local",
    });
  },

  // ── Automation Control ──
  "execute-task": async (msg) => {
    return await executeTask(msg.tabId, msg.actions);
  },

  "get-action-log": () => {
    return { log: state.actionLog.slice(-100) };
  },

  "clear-action-log": () => {
    state.actionLog = [];
    return { success: true };
  },

  "get-state": () => {
    return { ...state, taskQueue: state.taskQueue.length };
  },

  "update-settings": (msg) => {
    Object.assign(state.settings, msg.settings);
    chrome.storage.local.set({ settings: state.settings });
    return { success: true, settings: state.settings };
  },

  "set-current-tab": (msg) => {
    state.currentTabId = msg.tabId;
    return { success: true };
  },

  // ── Element finding ──
  "find-elements": async (msg) => {
    return await sendToContent(msg.tabId, {
      type: "find-elements",
      strategy: msg.strategy,
      value: msg.value,
      role: msg.role,
      name: msg.name,
    });
  },

  // ── Content script status ──
  "content-ready": (msg, sender) => {
    return { acknowledged: true };
  },

  "inspect-result": (msg) => {
    broadcastToSidePanel({ type: "inspect-result", data: msg.data });
    return { success: true };
  },
};

// ─── Task Execution Engine ───────────────────────────────────────────────────

async function executeTask(tabId, actions) {
  const results = [];
  for (const action of actions) {
    try {
      const handler = messageHandlers[action.type];
      if (!handler) {
        results.push({ action: action.type, error: `Unknown action: ${action.type}` });
        continue;
      }
      const result = await handler({ ...action, tabId });
      results.push({ action: action.type, success: true, result });

      // Small pause between actions for human-like behavior
      if (state.settings.humanDelay) {
        await sleep(randomBetween(state.settings.minDelay, state.settings.maxDelay));
      }
    } catch (err) {
      results.push({ action: action.type, error: err.message });
      break; // Stop on error
    }
  }
  return { results };
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function toggleAutomation(tabId) {
  state.automationActive = !state.automationActive;
  state.currentTabId = tabId;
  sendToContent(tabId, {
    type: "toggle-overlay",
    active: state.automationActive,
  });
  broadcastToSidePanel({
    type: "automation-state",
    active: state.automationActive,
  });
}

async function sendToContent(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch (err) {
    // Content script might not be loaded yet, inject it
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["content.js"],
      });
      await chrome.scripting.insertCSS({
        target: { tabId },
        files: ["styles/content.css"],
      });
      await sleep(100);
      return await chrome.tabs.sendMessage(tabId, message);
    } catch (retryErr) {
      throw new Error(`Cannot communicate with tab ${tabId}: ${retryErr.message}`);
    }
  }
}

function broadcastToSidePanel(message) {
  chrome.runtime.sendMessage({ ...message, target: "sidepanel" }).catch(() => {});
}

function waitForNavigation(tabId, timeout = 30000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      chrome.webNavigation.onCompleted.removeListener(listener);
      reject(new Error("Navigation timeout"));
    }, timeout);

    const listener = (details) => {
      if (details.tabId === tabId && details.frameId === 0) {
        clearTimeout(timer);
        chrome.webNavigation.onCompleted.removeListener(listener);
        resolve();
      }
    };
    chrome.webNavigation.onCompleted.addListener(listener);
  });
}

function logAction(type, details) {
  state.actionLog.push({
    type,
    details,
    timestamp: Date.now(),
  });
  broadcastToSidePanel({
    type: "action-logged",
    action: { type, details, timestamp: Date.now() },
  });
}

async function humanDelay() {
  if (state.settings.humanDelay) {
    await sleep(randomBetween(state.settings.minDelay, state.settings.maxDelay));
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomBetween(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
