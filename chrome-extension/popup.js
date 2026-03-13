// NanoClaw Browser Automation - Popup Controller

let currentTabId = null;

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTabId = tab?.id;
  return tab;
}

async function sendCommand(msg) {
  if (!msg.tabId) msg.tabId = currentTabId;
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (response) => {
      resolve(response || { error: "No response" });
    });
  });
}

function setStatus(text, isError = false) {
  const bar = document.getElementById("status-bar");
  const span = document.getElementById("status-text");
  bar.classList.remove("hidden");
  bar.className = `status-bar ${isError ? "error" : "success"}`;
  span.textContent = text;
  setTimeout(() => bar.classList.add("hidden"), 3000);
}

// ─── Initialize ──────────────────────────────────────────────────────────────

(async () => {
  const tab = await getActiveTab();
  if (tab) {
    document.getElementById("info-title").textContent =
      tab.title?.substring(0, 40) || "Untitled";
    document.getElementById("info-url").textContent =
      tab.url?.substring(0, 50) || "—";
  }
})();

// ─── Quick Command ───────────────────────────────────────────────────────────

const quickInput = document.getElementById("quick-input");

document.getElementById("btn-quick-run").addEventListener("click", runQuickCommand);
quickInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") runQuickCommand();
});

async function runQuickCommand() {
  const input = quickInput.value.trim();
  if (!input) return;

  // Simple command parsing (delegates complex parsing to sidepanel)
  const parts = input.match(/(?:[^\s"]+|"[^"]*")+/g) || [];
  const cmd = parts[0]?.toLowerCase();
  const args = parts.slice(1).map((a) => a.replace(/^"|"$/g, ""));

  let msg;
  switch (cmd) {
    case "navigate":
    case "open":
    case "goto":
      msg = { type: "navigate", url: args[0]?.startsWith("http") ? args[0] : `https://${args[0]}` };
      break;
    case "click":
      msg = args[0]?.startsWith("@")
        ? { type: "click", ref: args[0] }
        : { type: "click", selector: args[0] };
      break;
    case "fill":
      msg = args[0]?.startsWith("@")
        ? { type: "fill", ref: args[0], value: args.slice(1).join(" ") }
        : { type: "fill", selector: args[0], value: args.slice(1).join(" ") };
      break;
    case "type":
      msg = { type: "type", text: args.join(" ") };
      break;
    case "press":
      msg = { type: "press", key: args[0] };
      break;
    case "scroll":
      msg = { type: "scroll", direction: args[0] || "down", amount: parseInt(args[1]) || 300 };
      break;
    case "snapshot":
      msg = { type: "snapshot", options: {} };
      break;
    case "wait":
      if (/^\d+$/.test(args[0])) msg = { type: "wait", ms: parseInt(args[0]) };
      else msg = { type: "wait", text: args.join(" ") };
      break;
    default:
      setStatus(`Unknown: ${cmd}`, true);
      return;
  }

  const result = await sendCommand(msg);
  if (result.error) {
    setStatus(result.error, true);
  } else {
    setStatus(`${cmd} done`);
  }
  quickInput.value = "";
}

// ─── Action Buttons ──────────────────────────────────────────────────────────

document.getElementById("btn-snapshot").addEventListener("click", async () => {
  const result = await sendCommand({ type: "snapshot", options: {} });
  if (result.formatted) {
    // Copy to clipboard
    try {
      await navigator.clipboard.writeText(result.formatted);
      setStatus("Snapshot copied to clipboard");
    } catch {
      setStatus("Snapshot taken (check side panel)");
    }
  } else {
    setStatus(result.error || "Snapshot failed", true);
  }
});

document.getElementById("btn-screenshot").addEventListener("click", async () => {
  const result = await sendCommand({ type: "screenshot" });
  if (result.dataUrl) {
    // Download the screenshot
    const link = document.createElement("a");
    link.href = result.dataUrl;
    link.download = `nanoclaw-screenshot-${Date.now()}.png`;
    link.click();
    setStatus("Screenshot saved");
  } else {
    setStatus(result.error || "Screenshot failed", true);
  }
});

document.getElementById("btn-inspect").addEventListener("click", async () => {
  await chrome.tabs.sendMessage(currentTabId, { type: "toggle-inspect-mode" });
  setStatus("Click an element to inspect");
  window.close();
});

document.getElementById("btn-sidepanel").addEventListener("click", () => {
  chrome.sidePanel.open({ windowId: chrome.windows.WINDOW_ID_CURRENT });
  window.close();
});

// ─── Navigation Buttons ─────────────────────────────────────────────────────

document.getElementById("btn-back").addEventListener("click", async () => {
  await sendCommand({ type: "navigate-back" });
  setStatus("Back");
});

document.getElementById("btn-forward").addEventListener("click", async () => {
  await sendCommand({ type: "navigate-forward" });
  setStatus("Forward");
});

document.getElementById("btn-reload").addEventListener("click", async () => {
  await sendCommand({ type: "reload" });
  setStatus("Reloaded");
});

document.getElementById("btn-scroll-top").addEventListener("click", async () => {
  await sendCommand({ type: "scroll", direction: "top" });
  setStatus("Scrolled to top");
});

document.getElementById("btn-scroll-bottom").addEventListener("click", async () => {
  await sendCommand({ type: "scroll", direction: "bottom" });
  setStatus("Scrolled to bottom");
});
