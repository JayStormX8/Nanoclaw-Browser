// NanoClaw Browser Automation - Side Panel Controller

// ─── State ───────────────────────────────────────────────────────────────────

const actionSequence = [];
let currentTabId = null;

// ─── Tab Navigation ──────────────────────────────────────────────────────────

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach((c) => c.classList.remove("active"));
    tab.classList.add("active");
    document.getElementById(`tab-${tab.dataset.tab}`).classList.add("active");
  });
});

// ─── Get Active Tab ──────────────────────────────────────────────────────────

async function getActiveTabId() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) currentTabId = tab.id;
  return currentTabId;
}

async function sendCommand(msg) {
  if (!msg.tabId) {
    msg.tabId = await getActiveTabId();
  }
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (response) => {
      resolve(response || { error: "No response" });
    });
  });
}

// ─── Command Tab ─────────────────────────────────────────────────────────────

const commandInput = document.getElementById("command-input");
const commandResult = document.getElementById("command-result");
const commandResultContent = document.getElementById("command-result-content");

document.getElementById("btn-execute").addEventListener("click", executeCommand);
commandInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    executeCommand();
  }
});

async function executeCommand() {
  const raw = commandInput.value.trim();
  if (!raw) return;

  const parsed = parseCommand(raw);
  if (parsed.error) {
    showResult(commandResult, commandResultContent, { error: parsed.error });
    return;
  }

  try {
    const result = await sendCommand(parsed);
    showResult(commandResult, commandResultContent, result);
  } catch (err) {
    showResult(commandResult, commandResultContent, { error: err.message });
  }
}

function parseCommand(input) {
  const parts = input.match(/(?:[^\s"]+|"[^"]*")+/g) || [];
  if (parts.length === 0) return { error: "Empty command" };

  const cmd = parts[0].toLowerCase();
  const args = parts.slice(1).map((a) => a.replace(/^"|"$/g, ""));

  switch (cmd) {
    case "navigate":
    case "open":
    case "goto":
      if (!args[0]) return { error: "URL required" };
      return {
        type: "navigate",
        url: args[0].startsWith("http") ? args[0] : `https://${args[0]}`,
      };

    case "back":
      return { type: "navigate-back" };

    case "forward":
      return { type: "navigate-forward" };

    case "reload":
    case "refresh":
      return { type: "reload" };

    case "click":
      if (!args[0]) return { error: "Selector or ref required" };
      return args[0].startsWith("@")
        ? { type: "click", ref: args[0] }
        : { type: "click", selector: args[0] };

    case "dblclick":
    case "doubleclick":
      if (!args[0]) return { error: "Selector or ref required" };
      return args[0].startsWith("@")
        ? { type: "dblclick", ref: args[0] }
        : { type: "dblclick", selector: args[0] };

    case "fill":
    case "input":
      if (args.length < 2) return { error: "Selector/ref and value required" };
      return args[0].startsWith("@")
        ? { type: "fill", ref: args[0], value: args.slice(1).join(" ") }
        : { type: "fill", selector: args[0], value: args.slice(1).join(" ") };

    case "type":
      if (!args[0]) return { error: "Text required" };
      return { type: "type", text: args.join(" ") };

    case "press":
    case "key":
      if (!args[0]) return { error: "Key required" };
      return { type: "press", key: args[0], modifiers: args.slice(1) };

    case "hover":
      if (!args[0]) return { error: "Selector or ref required" };
      return args[0].startsWith("@")
        ? { type: "hover", ref: args[0] }
        : { type: "hover", selector: args[0] };

    case "scroll":
      return {
        type: "scroll",
        direction: args[0] || "down",
        amount: parseInt(args[1]) || 300,
      };

    case "select":
      if (args.length < 2) return { error: "Selector/ref and value required" };
      return args[0].startsWith("@")
        ? { type: "select", ref: args[0], value: args[1] }
        : { type: "select", selector: args[0], value: args[1] };

    case "check":
      if (!args[0]) return { error: "Selector or ref required" };
      return args[0].startsWith("@")
        ? { type: "check", ref: args[0], checked: args[1] !== "false" }
        : { type: "check", selector: args[0], checked: args[1] !== "false" };

    case "focus":
      if (!args[0]) return { error: "Selector or ref required" };
      return args[0].startsWith("@")
        ? { type: "focus", ref: args[0] }
        : { type: "focus", selector: args[0] };

    case "snapshot":
    case "snap":
      return {
        type: "snapshot",
        options: {
          interactive: !args.includes("-a"),
          compact: args.includes("-c"),
          selector: args.find((a) => !a.startsWith("-")) || null,
        },
      };

    case "screenshot":
    case "capture":
      return { type: "screenshot" };

    case "wait":
      if (!args[0]) return { error: "Wait condition required (ms, selector, or text)" };
      if (/^\d+$/.test(args[0])) return { type: "wait", ms: parseInt(args[0]) };
      if (args[0].startsWith("@") || args[0].startsWith(".") || args[0].startsWith("#")) {
        return args[0].startsWith("@")
          ? { type: "wait", ref: args[0] }
          : { type: "wait", selector: args[0] };
      }
      return { type: "wait", text: args.join(" ") };

    case "eval":
    case "js":
      if (!args[0]) return { error: "JavaScript code required" };
      return { type: "eval", code: args.join(" ") };

    case "find":
      if (!args[0]) return { error: "Search strategy required (css, xpath, text, role)" };
      if (args[0] === "role") {
        return { type: "find-elements", strategy: "role", role: args[1], name: args[2] };
      }
      return { type: "find-elements", strategy: args[0], value: args.slice(1).join(" ") };

    case "text":
      if (!args[0]) return { error: "Selector or ref required" };
      return args[0].startsWith("@")
        ? { type: "get-text", ref: args[0] }
        : { type: "get-text", selector: args[0] };

    case "value":
      if (!args[0]) return { error: "Selector or ref required" };
      return args[0].startsWith("@")
        ? { type: "get-value", ref: args[0] }
        : { type: "get-value", selector: args[0] };

    case "html":
      if (!args[0]) return { error: "Selector or ref required" };
      return args[0].startsWith("@")
        ? { type: "get-html", ref: args[0], outer: args.includes("-o") }
        : { type: "get-html", selector: args[0], outer: args.includes("-o") };

    case "attr":
      if (args.length < 2) return { error: "Selector/ref and attribute name required" };
      return args[0].startsWith("@")
        ? { type: "get-attribute", ref: args[0], attribute: args[1] }
        : { type: "get-attribute", selector: args[0], attribute: args[1] };

    case "cookies":
      return { type: "get-cookies", url: args[0] || undefined };

    case "storage":
      return { type: "get-storage", storageType: args[0] || "local" };

    case "info":
    case "page":
      return { type: "get-page-info" };

    case "tabs":
      return { type: "get-tabs" };

    case "newtab":
      return { type: "new-tab", url: args[0] };

    case "closetab":
      return { type: "close-tab" };

    case "switchtab":
      if (!args[0]) return { error: "Tab ID required" };
      return { type: "switch-tab", tabId: parseInt(args[0]) };

    case "inspect":
      return { type: "toggle-inspect-mode" };

    default:
      return { error: `Unknown command: ${cmd}. Try: navigate, click, fill, type, press, scroll, snapshot, screenshot, wait, eval, find, text, value, info` };
  }
}

// Quick actions
document.getElementById("btn-snapshot-quick").addEventListener("click", async () => {
  const result = await sendCommand({ type: "snapshot", options: {} });
  if (result.formatted) {
    document.querySelector('[data-tab="snapshot"]').click();
    document.getElementById("snapshot-result").textContent = result.formatted;
  } else {
    showResult(commandResult, commandResultContent, result);
  }
});

document.querySelectorAll(".quick-btn").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const cmd = btn.dataset.cmd;
    let msg;
    switch (cmd) {
      case "navigate-back": msg = { type: "navigate-back" }; break;
      case "navigate-forward": msg = { type: "navigate-forward" }; break;
      case "reload": msg = { type: "reload" }; break;
      case "scroll-up": msg = { type: "scroll", direction: "up", amount: 300 }; break;
      case "scroll-down": msg = { type: "scroll", direction: "down", amount: 300 }; break;
      case "scroll-top": msg = { type: "scroll", direction: "top" }; break;
      case "screenshot": msg = { type: "screenshot" }; break;
      case "inspect":
        const tabId = await getActiveTabId();
        chrome.tabs.sendMessage(tabId, { type: "toggle-inspect-mode" });
        return;
    }
    if (msg) {
      const result = await sendCommand(msg);
      if (msg.type === "screenshot" && result.dataUrl) {
        showScreenshot(result.dataUrl);
      } else {
        showResult(commandResult, commandResultContent, result);
      }
    }
  });
});

document.getElementById("btn-clear-result").addEventListener("click", () => {
  commandResult.classList.add("hidden");
});

// ─── Actions Tab (Sequence Builder) ──────────────────────────────────────────

const actionTypeSelect = document.getElementById("action-type");
const actionParams = document.getElementById("action-params");
const btnAddAction = document.getElementById("btn-add-action");
const btnRunSequence = document.getElementById("btn-run-sequence");
const actionList = document.getElementById("action-list");

const paramTemplates = {
  navigate: '<input type="text" id="param-url" placeholder="URL">',
  click: '<input type="text" id="param-selector" placeholder="Selector or @ref">',
  fill: '<input type="text" id="param-selector" placeholder="Selector or @ref"><input type="text" id="param-value" placeholder="Value">',
  type: '<input type="text" id="param-text" placeholder="Text to type">',
  press: '<input type="text" id="param-key" placeholder="Key (e.g. Enter, Tab, Escape)">',
  select: '<input type="text" id="param-selector" placeholder="Selector or @ref"><input type="text" id="param-value" placeholder="Option value">',
  scroll: '<select id="param-direction"><option value="down">Down</option><option value="up">Up</option><option value="top">Top</option><option value="bottom">Bottom</option></select><input type="number" id="param-amount" placeholder="Amount (px)" value="300">',
  wait: '<input type="text" id="param-wait" placeholder="ms, selector, or text to wait for">',
  snapshot: '<input type="text" id="param-selector" placeholder="CSS selector (optional)">',
  screenshot: "",
  eval: '<textarea id="param-code" placeholder="JavaScript code" rows="3"></textarea>',
};

actionTypeSelect.addEventListener("change", () => {
  const type = actionTypeSelect.value;
  if (type && paramTemplates[type] !== undefined) {
    actionParams.innerHTML = paramTemplates[type];
    actionParams.classList.remove("hidden");
    btnAddAction.disabled = false;
  } else {
    actionParams.classList.add("hidden");
    btnAddAction.disabled = true;
  }
});

btnAddAction.addEventListener("click", () => {
  const type = actionTypeSelect.value;
  if (!type) return;

  const action = { type };

  switch (type) {
    case "navigate":
      action.url = document.getElementById("param-url")?.value;
      if (!action.url) return;
      if (!action.url.startsWith("http")) action.url = `https://${action.url}`;
      break;
    case "click":
    case "hover":
    case "focus":
    case "dblclick": {
      const sel = document.getElementById("param-selector")?.value;
      if (!sel) return;
      if (sel.startsWith("@")) action.ref = sel;
      else action.selector = sel;
      break;
    }
    case "fill": {
      const sel = document.getElementById("param-selector")?.value;
      action.value = document.getElementById("param-value")?.value;
      if (!sel) return;
      if (sel.startsWith("@")) action.ref = sel;
      else action.selector = sel;
      break;
    }
    case "type":
      action.text = document.getElementById("param-text")?.value;
      break;
    case "press":
      action.key = document.getElementById("param-key")?.value;
      break;
    case "select": {
      const sel = document.getElementById("param-selector")?.value;
      action.value = document.getElementById("param-value")?.value;
      if (!sel) return;
      if (sel.startsWith("@")) action.ref = sel;
      else action.selector = sel;
      break;
    }
    case "scroll":
      action.direction = document.getElementById("param-direction")?.value;
      action.amount = parseInt(document.getElementById("param-amount")?.value) || 300;
      break;
    case "wait": {
      const waitVal = document.getElementById("param-wait")?.value;
      if (/^\d+$/.test(waitVal)) action.ms = parseInt(waitVal);
      else if (waitVal?.startsWith("@") || waitVal?.startsWith(".") || waitVal?.startsWith("#")) {
        if (waitVal.startsWith("@")) action.ref = waitVal;
        else action.selector = waitVal;
      } else action.text = waitVal;
      break;
    }
    case "snapshot":
      action.options = { selector: document.getElementById("param-selector")?.value || null };
      break;
    case "eval":
      action.code = document.getElementById("param-code")?.value;
      break;
  }

  actionSequence.push(action);
  renderActionList();
  actionTypeSelect.value = "";
  actionParams.classList.add("hidden");
  btnAddAction.disabled = true;
});

btnRunSequence.addEventListener("click", async () => {
  if (actionSequence.length === 0) return;
  const result = await sendCommand({
    type: "execute-task",
    actions: actionSequence,
  });
  const seqResult = document.getElementById("sequence-result");
  const seqContent = document.getElementById("sequence-result-content");
  showResult(seqResult, seqContent, result);
});

document.getElementById("btn-clear-actions").addEventListener("click", () => {
  actionSequence.length = 0;
  renderActionList();
});

document.getElementById("btn-clear-seq-result").addEventListener("click", () => {
  document.getElementById("sequence-result").classList.add("hidden");
});

function renderActionList() {
  btnRunSequence.disabled = actionSequence.length === 0;

  if (actionSequence.length === 0) {
    actionList.innerHTML = '<p class="hint">No actions added yet.</p>';
    return;
  }

  actionList.innerHTML = actionSequence
    .map((action, i) => {
      let desc = action.type;
      if (action.url) desc += ` → ${action.url}`;
      if (action.ref) desc += ` ${action.ref}`;
      if (action.selector) desc += ` ${action.selector}`;
      if (action.value) desc += ` = "${action.value}"`;
      if (action.text) desc += ` "${action.text}"`;
      if (action.key) desc += ` ${action.key}`;
      if (action.direction) desc += ` ${action.direction}`;
      if (action.ms) desc += ` ${action.ms}ms`;
      if (action.code) desc += ` ${action.code.substring(0, 30)}...`;

      return `<div class="action-item">
        <span class="action-num">${i + 1}</span>
        <span class="action-desc">${escapeHtml(desc)}</span>
        <button class="icon-btn small remove-action" data-index="${i}">✕</button>
      </div>`;
    })
    .join("");

  actionList.querySelectorAll(".remove-action").forEach((btn) => {
    btn.addEventListener("click", () => {
      actionSequence.splice(parseInt(btn.dataset.index), 1);
      renderActionList();
    });
  });
}

// ─── Snapshot Tab ────────────────────────────────────────────────────────────

document.getElementById("btn-take-snapshot").addEventListener("click", async () => {
  const options = {
    interactive: document.getElementById("snap-interactive").checked,
    compact: document.getElementById("snap-compact").checked,
    selector: document.getElementById("snap-selector").value || null,
  };

  const result = await sendCommand({ type: "snapshot", options });
  const snapshotResult = document.getElementById("snapshot-result");

  if (result.formatted) {
    snapshotResult.textContent = result.formatted;
  } else {
    snapshotResult.textContent = JSON.stringify(result, null, 2);
  }
});

document.getElementById("btn-close-inspect").addEventListener("click", () => {
  document.getElementById("inspect-result").classList.add("hidden");
});

// ─── Log Tab ─────────────────────────────────────────────────────────────────

const actionLog = document.getElementById("action-log");

document.getElementById("btn-clear-log").addEventListener("click", async () => {
  await sendCommand({ type: "clear-action-log" });
  actionLog.innerHTML = '<p class="hint">Actions will appear here as they execute.</p>';
});

function addLogEntry(action) {
  const firstHint = actionLog.querySelector(".hint");
  if (firstHint) firstHint.remove();

  const entry = document.createElement("div");
  entry.className = "log-entry";
  const time = new Date(action.timestamp).toLocaleTimeString();
  let detail = "";
  if (action.details) {
    detail = Object.entries(action.details)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`)
      .join(" ");
  }
  entry.innerHTML = `<span class="log-time">${time}</span> <span class="log-type">${action.type}</span> <span class="log-detail">${escapeHtml(detail)}</span>`;
  actionLog.prepend(entry);
}

// ─── Settings Modal ──────────────────────────────────────────────────────────

document.getElementById("btn-settings").addEventListener("click", () => {
  document.getElementById("settings-modal").classList.remove("hidden");
  loadSettings();
});

document.getElementById("btn-close-settings").addEventListener("click", () => {
  document.getElementById("settings-modal").classList.add("hidden");
});

document.getElementById("btn-save-settings").addEventListener("click", async () => {
  const settings = {
    humanDelay: document.getElementById("set-human-delay").checked,
    minDelay: parseInt(document.getElementById("set-min-delay").value) || 50,
    maxDelay: parseInt(document.getElementById("set-max-delay").value) || 200,
    highlightElements: document.getElementById("set-highlight").checked,
  };
  await sendCommand({ type: "update-settings", settings });
  document.getElementById("settings-modal").classList.add("hidden");
});

async function loadSettings() {
  const result = await sendCommand({ type: "get-state" });
  if (result.settings) {
    document.getElementById("set-human-delay").checked = result.settings.humanDelay;
    document.getElementById("set-min-delay").value = result.settings.minDelay;
    document.getElementById("set-max-delay").value = result.settings.maxDelay;
    document.getElementById("set-highlight").checked = result.settings.highlightElements;
  }
}

// ─── Messages from Background ────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message) => {
  if (message.target !== "sidepanel") return;

  if (message.type === "action-logged") {
    addLogEntry(message.action);
  } else if (message.type === "inspect-result") {
    const inspectPanel = document.getElementById("inspect-result");
    const inspectContent = document.getElementById("inspect-result-content");

    if (message.data.type === "snapshot") {
      document.querySelector('[data-tab="snapshot"]').click();
      document.getElementById("snapshot-result").textContent = message.data.snapshot;
    } else {
      inspectPanel.classList.remove("hidden");
      inspectContent.textContent = JSON.stringify(message.data, null, 2);
    }
  } else if (message.type === "automation-state") {
    // Update UI state if needed
  }
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

function showResult(container, content, result) {
  container.classList.remove("hidden");
  if (typeof result === "string") {
    content.textContent = result;
  } else {
    content.textContent = JSON.stringify(result, null, 2);
  }
}

function showScreenshot(dataUrl) {
  commandResult.classList.remove("hidden");
  commandResultContent.innerHTML = `<img src="${dataUrl}" style="max-width: 100%; border-radius: 4px;">`;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// Initialize
getActiveTabId();
renderActionList();

// Load initial log
sendCommand({ type: "get-action-log" }).then((result) => {
  if (result.log && result.log.length > 0) {
    actionLog.innerHTML = "";
    result.log.reverse().forEach(addLogEntry);
  }
});
