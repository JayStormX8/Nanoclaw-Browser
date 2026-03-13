// NanoClaw Browser Automation - Content Script
// Injected into every page to enable DOM interaction

(() => {
  // Prevent double-injection
  if (window.__nanoclaw_content_loaded) return;
  window.__nanoclaw_content_loaded = true;

  // ─── Element Reference System ──────────────────────────────────────────────
  // Assigns stable references (@e1, @e2, etc.) to interactive elements

  let elementRefs = new Map(); // ref string -> element
  let reverseRefs = new WeakMap(); // element -> ref string
  let refCounter = 0;
  let inspectMode = false;
  let overlayVisible = false;

  function assignRef(element) {
    if (reverseRefs.has(element)) return reverseRefs.get(element);
    refCounter++;
    const ref = `@e${refCounter}`;
    elementRefs.set(ref, element);
    reverseRefs.set(element, ref);
    return ref;
  }

  function getElement(selectorOrRef) {
    if (!selectorOrRef) return null;
    if (selectorOrRef.startsWith("@e")) {
      return elementRefs.get(selectorOrRef) || null;
    }
    return document.querySelector(selectorOrRef);
  }

  function resolveElement(msg) {
    if (msg.ref) return getElement(msg.ref);
    if (msg.selector) return document.querySelector(msg.selector);
    return null;
  }

  // ─── DOM Snapshot Engine ───────────────────────────────────────────────────
  // Creates a structured, readable snapshot of the page similar to agent-browser

  function createSnapshot(options = {}) {
    const {
      interactive = true,
      compact = false,
      maxDepth = 15,
      selector = null,
    } = options;

    refCounter = 0;
    elementRefs.clear();
    // Note: WeakMap doesn't have clear(), create new one
    reverseRefs = new WeakMap();

    const root = selector ? document.querySelector(selector) : document.body;
    if (!root) return { error: "Root element not found" };

    const tree = snapshotNode(root, 0, maxDepth, interactive, compact);
    const meta = {
      url: window.location.href,
      title: document.title,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        scrollX: window.scrollX,
        scrollY: window.scrollY,
        scrollHeight: document.documentElement.scrollHeight,
      },
      elementCount: refCounter,
      timestamp: Date.now(),
    };

    return { meta, tree };
  }

  function snapshotNode(node, depth, maxDepth, interactive, compact) {
    if (depth > maxDepth) return null;
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent.trim();
      if (!text) return null;
      return compact && text.length > 100
        ? text.substring(0, 100) + "..."
        : text;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return null;

    const el = node;
    const tag = el.tagName.toLowerCase();

    // Skip hidden, script, style elements
    if (["script", "style", "noscript", "svg", "path"].includes(tag)) return null;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return null;
    if (el.offsetWidth === 0 && el.offsetHeight === 0 && !["area", "input"].includes(tag)) return null;

    const isInteractive = isInteractiveElement(el);
    const entry = { tag };

    // Assign ref to interactive elements
    if (isInteractive && interactive) {
      entry.ref = assignRef(el);
    }

    // Add relevant attributes
    const role = el.getAttribute("role");
    if (role) entry.role = role;

    const ariaLabel = el.getAttribute("aria-label");
    if (ariaLabel) entry.label = ariaLabel;

    if (el.id) entry.id = el.id;

    const name = el.getAttribute("name");
    if (name) entry.name = name;

    const type = el.getAttribute("type");
    if (type && tag === "input") entry.inputType = type;

    const placeholder = el.getAttribute("placeholder");
    if (placeholder) entry.placeholder = placeholder;

    const href = el.getAttribute("href");
    if (href && tag === "a") entry.href = href;

    const src = el.getAttribute("src");
    if (src && ["img", "video", "audio", "iframe"].includes(tag)) entry.src = src;

    const alt = el.getAttribute("alt");
    if (alt) entry.alt = alt;

    const value = el.value;
    if (value !== undefined && value !== "" && isInteractive) entry.value = value;

    const checked = el.checked;
    if (checked !== undefined && isInteractive) entry.checked = checked;

    const disabled = el.disabled;
    if (disabled) entry.disabled = true;

    const readonly = el.readOnly;
    if (readonly) entry.readonly = true;

    // Add visible text for interactive elements
    if (isInteractive && !["input", "textarea", "select"].includes(tag)) {
      const text = getVisibleText(el);
      if (text) entry.text = compact && text.length > 50 ? text.substring(0, 50) + "..." : text;
    }

    // Process children
    const children = [];
    for (const child of el.childNodes) {
      const snap = snapshotNode(child, depth + 1, maxDepth, interactive, compact);
      if (snap !== null) {
        children.push(snap);
      }
    }

    // Flatten: if only one text child, inline it
    if (children.length === 1 && typeof children[0] === "string") {
      entry.text = entry.text || children[0];
    } else if (children.length > 0) {
      // In compact mode, skip non-interactive subtrees with no interactive descendants
      if (compact && !isInteractive && !hasInteractiveDescendant(el)) {
        const text = getVisibleText(el);
        if (text) entry.text = text.substring(0, 100) + (text.length > 100 ? "..." : "");
        return entry;
      }
      entry.children = children;
    }

    return entry;
  }

  function isInteractiveElement(el) {
    const tag = el.tagName.toLowerCase();
    if (["a", "button", "input", "textarea", "select", "details", "summary"].includes(tag)) return true;
    if (el.getAttribute("role") && [
      "button", "link", "checkbox", "radio", "tab", "menuitem",
      "option", "switch", "slider", "textbox", "combobox", "listbox",
      "searchbox", "spinbutton",
    ].includes(el.getAttribute("role"))) return true;
    if (el.getAttribute("tabindex") && el.getAttribute("tabindex") !== "-1") return true;
    if (el.getAttribute("contenteditable") === "true") return true;
    if (el.onclick || el.getAttribute("onclick")) return true;
    // Check for click event listeners via cursor style
    const style = window.getComputedStyle(el);
    if (style.cursor === "pointer") return true;
    return false;
  }

  function hasInteractiveDescendant(el) {
    return el.querySelector(
      'a, button, input, textarea, select, [role="button"], [role="link"], [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'
    ) !== null;
  }

  function getVisibleText(el) {
    const clone = el.cloneNode(true);
    clone.querySelectorAll("script, style, noscript").forEach((s) => s.remove());
    return clone.textContent.trim().replace(/\s+/g, " ");
  }

  // ─── Snapshot Formatter ────────────────────────────────────────────────────
  // Converts snapshot tree to readable text format

  function formatSnapshot(snapshot) {
    if (snapshot.error) return `Error: ${snapshot.error}`;

    let output = "";
    output += `Page: ${snapshot.meta.title}\n`;
    output += `URL: ${snapshot.meta.url}\n`;
    output += `Viewport: ${snapshot.meta.viewport.width}x${snapshot.meta.viewport.height}`;
    output += ` (scroll: ${snapshot.meta.viewport.scrollY}/${snapshot.meta.viewport.scrollHeight})\n`;
    output += `Interactive elements: ${snapshot.meta.elementCount}\n`;
    output += `─────────────────────────────────────\n`;
    output += formatNode(snapshot.tree, 0);
    return output;
  }

  function formatNode(node, indent) {
    if (typeof node === "string") {
      return "  ".repeat(indent) + `"${node}"\n`;
    }
    if (!node || typeof node !== "object") return "";

    let line = "  ".repeat(indent);

    // Element tag and ref
    if (node.ref) {
      line += `[${node.ref}] `;
    }
    line += `<${node.tag}`;

    // Attributes
    if (node.role) line += ` role="${node.role}"`;
    if (node.id) line += ` #${node.id}`;
    if (node.name) line += ` name="${node.name}"`;
    if (node.inputType) line += ` type="${node.inputType}"`;
    if (node.placeholder) line += ` placeholder="${node.placeholder}"`;
    if (node.href) line += ` href="${node.href}"`;
    if (node.alt) line += ` alt="${node.alt}"`;
    if (node.disabled) line += ` disabled`;
    if (node.readonly) line += ` readonly`;
    if (node.checked !== undefined) line += ` checked=${node.checked}`;
    if (node.value !== undefined) line += ` value="${node.value}"`;
    line += `>`;

    // Inline text
    if (node.text && !node.children) {
      line += ` ${node.text}`;
    }
    if (node.label) {
      line += ` [label: "${node.label}"]`;
    }

    line += "\n";
    let output = line;

    // Children
    if (node.children) {
      for (const child of node.children) {
        output += formatNode(child, indent + 1);
      }
    }

    return output;
  }

  // ─── Action Handlers ───────────────────────────────────────────────────────

  const actionHandlers = {
    "click": (msg) => {
      const el = resolveElement(msg);
      if (!el) return { error: "Element not found" };
      highlightElement(el, "click");
      simulateHumanClick(el, msg.options);
      return { success: true, tag: el.tagName, text: getVisibleText(el).substring(0, 50) };
    },

    "dblclick": (msg) => {
      const el = resolveElement(msg);
      if (!el) return { error: "Element not found" };
      highlightElement(el, "click");
      const rect = el.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      el.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, clientX: x, clientY: y }));
      return { success: true };
    },

    "fill": async (msg) => {
      const el = resolveElement(msg);
      if (!el) return { error: "Element not found" };
      highlightElement(el, "fill");
      el.focus();

      if (msg.humanTyping) {
        // Clear existing value
        el.value = "";
        el.dispatchEvent(new Event("input", { bubbles: true }));

        // Type character by character
        for (const char of msg.value) {
          el.value += char;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new KeyboardEvent("keydown", { key: char, bubbles: true }));
          el.dispatchEvent(new KeyboardEvent("keyup", { key: char, bubbles: true }));
          await sleep(randomBetween(30, 100));
        }
      } else {
        // Set value directly
        const nativeSetter = Object.getOwnPropertyDescriptor(
          Object.getPrototypeOf(el),
          "value"
        )?.set || Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;

        if (nativeSetter) {
          nativeSetter.call(el, msg.value);
        } else {
          el.value = msg.value;
        }
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return { success: true };
    },

    "type-text": async (msg) => {
      const el = msg.selector || msg.ref ? resolveElement(msg) : document.activeElement;
      if (!el) return { error: "No element focused" };
      el.focus();
      for (const char of msg.text) {
        el.dispatchEvent(new KeyboardEvent("keydown", { key: char, bubbles: true }));
        el.dispatchEvent(new KeyboardEvent("keypress", { key: char, bubbles: true }));
        if (el.value !== undefined) {
          el.value += char;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        }
        el.dispatchEvent(new KeyboardEvent("keyup", { key: char, bubbles: true }));
        await sleep(randomBetween(30, 80));
      }
      return { success: true };
    },

    "press-key": (msg) => {
      const target = document.activeElement || document.body;
      const opts = {
        key: msg.key,
        bubbles: true,
        cancelable: true,
        ctrlKey: msg.modifiers?.includes("Control"),
        shiftKey: msg.modifiers?.includes("Shift"),
        altKey: msg.modifiers?.includes("Alt"),
        metaKey: msg.modifiers?.includes("Meta"),
      };
      target.dispatchEvent(new KeyboardEvent("keydown", opts));
      target.dispatchEvent(new KeyboardEvent("keypress", opts));
      target.dispatchEvent(new KeyboardEvent("keyup", opts));

      // Handle Enter on forms
      if (msg.key === "Enter" && target.form) {
        target.form.dispatchEvent(new Event("submit", { bubbles: true }));
      }
      return { success: true };
    },

    "hover": (msg) => {
      const el = resolveElement(msg);
      if (!el) return { error: "Element not found" };
      highlightElement(el, "hover");
      const rect = el.getBoundingClientRect();
      el.dispatchEvent(
        new MouseEvent("mouseenter", {
          bubbles: true,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
        })
      );
      el.dispatchEvent(
        new MouseEvent("mouseover", {
          bubbles: true,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
        })
      );
      return { success: true };
    },

    "scroll": (msg) => {
      const target = msg.selector ? document.querySelector(msg.selector) : window;
      const amount = msg.amount || 300;

      const scrollOpts = { behavior: "smooth" };
      if (msg.direction === "up") {
        scrollOpts.top = -amount;
      } else if (msg.direction === "down") {
        scrollOpts.top = amount;
      } else if (msg.direction === "left") {
        scrollOpts.left = -amount;
      } else if (msg.direction === "right") {
        scrollOpts.left = amount;
      } else if (msg.direction === "top") {
        if (target === window) window.scrollTo({ top: 0, behavior: "smooth" });
        else target.scrollTop = 0;
        return { success: true };
      } else if (msg.direction === "bottom") {
        if (target === window) {
          window.scrollTo({
            top: document.documentElement.scrollHeight,
            behavior: "smooth",
          });
        } else {
          target.scrollTop = target.scrollHeight;
        }
        return { success: true };
      }

      if (target === window) {
        window.scrollBy(scrollOpts);
      } else {
        target.scrollBy(scrollOpts);
      }
      return {
        success: true,
        scrollY: window.scrollY,
        scrollHeight: document.documentElement.scrollHeight,
      };
    },

    "select-option": (msg) => {
      const el = resolveElement(msg);
      if (!el || el.tagName !== "SELECT") return { error: "Select element not found" };
      highlightElement(el, "fill");

      const nativeSetter = Object.getOwnPropertyDescriptor(
        HTMLSelectElement.prototype,
        "value"
      )?.set;
      if (nativeSetter) {
        nativeSetter.call(el, msg.value);
      } else {
        el.value = msg.value;
      }
      el.dispatchEvent(new Event("change", { bubbles: true }));
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return { success: true, selectedValue: el.value };
    },

    "check": (msg) => {
      const el = resolveElement(msg);
      if (!el) return { error: "Element not found" };
      highlightElement(el, "click");
      const shouldCheck = msg.checked !== undefined ? msg.checked : !el.checked;
      if (el.checked !== shouldCheck) {
        el.click();
      }
      return { success: true, checked: el.checked };
    },

    "focus": (msg) => {
      const el = resolveElement(msg);
      if (!el) return { error: "Element not found" };
      el.focus();
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      return { success: true };
    },

    "drag-drop": (msg) => {
      const source = getElement(msg.source);
      const target = getElement(msg.target);
      if (!source || !target) return { error: "Source or target not found" };

      const sourceRect = source.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();

      const dataTransfer = new DataTransfer();
      source.dispatchEvent(
        new DragEvent("dragstart", { bubbles: true, dataTransfer, clientX: sourceRect.left, clientY: sourceRect.top })
      );
      target.dispatchEvent(
        new DragEvent("dragover", { bubbles: true, dataTransfer, clientX: targetRect.left, clientY: targetRect.top })
      );
      target.dispatchEvent(
        new DragEvent("drop", { bubbles: true, dataTransfer, clientX: targetRect.left, clientY: targetRect.top })
      );
      source.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer }));
      return { success: true };
    },

    "upload-file": (msg) => {
      const el = resolveElement(msg);
      if (!el || el.type !== "file") return { error: "File input not found" };

      // Convert data URL to File
      const arr = msg.dataUrl.split(",");
      const mime = arr[0].match(/:(.*?);/)[1];
      const bstr = atob(arr[1]);
      const u8arr = new Uint8Array(bstr.length);
      for (let i = 0; i < bstr.length; i++) u8arr[i] = bstr.charCodeAt(i);
      const file = new File([u8arr], msg.filename, { type: mime });

      const dt = new DataTransfer();
      dt.items.add(file);
      el.files = dt.files;
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return { success: true, filename: msg.filename };
    },

    // ── Data Extraction ──

    "snapshot": (msg) => {
      const snapshot = createSnapshot(msg.options);
      return {
        snapshot,
        formatted: formatSnapshot(snapshot),
      };
    },

    "get-text": (msg) => {
      const el = resolveElement(msg);
      if (!el) return { error: "Element not found" };
      return { text: getVisibleText(el) };
    },

    "get-html": (msg) => {
      const el = resolveElement(msg);
      if (!el) return { error: "Element not found" };
      return { html: msg.outer ? el.outerHTML : el.innerHTML };
    },

    "get-value": (msg) => {
      const el = resolveElement(msg);
      if (!el) return { error: "Element not found" };
      return { value: el.value };
    },

    "get-attribute": (msg) => {
      const el = resolveElement(msg);
      if (!el) return { error: "Element not found" };
      return { value: el.getAttribute(msg.attribute) };
    },

    "get-page-info": () => {
      return {
        scrollPosition: { x: window.scrollX, y: window.scrollY },
        scrollHeight: document.documentElement.scrollHeight,
        documentHeight: document.body.scrollHeight,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        forms: document.forms.length,
        links: document.links.length,
        images: document.images.length,
        focusedElement: document.activeElement
          ? { tag: document.activeElement.tagName, id: document.activeElement.id }
          : null,
      };
    },

    "get-storage": (msg) => {
      const storage = msg.storageType === "session" ? sessionStorage : localStorage;
      const data = {};
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        data[key] = storage.getItem(key);
      }
      return { data };
    },

    // ── Wait ──

    "wait-for": (msg) => {
      return new Promise((resolve) => {
        const start = Date.now();
        const check = () => {
          const el = resolveElement(msg);
          if (el) {
            resolve({ success: true, found: true });
            return;
          }
          if (Date.now() - start > msg.timeout) {
            resolve({ error: "Timeout waiting for element" });
            return;
          }
          setTimeout(check, 200);
        };
        check();
      });
    },

    "wait-for-text": (msg) => {
      return new Promise((resolve) => {
        const start = Date.now();
        const check = () => {
          if (document.body.textContent.includes(msg.text)) {
            resolve({ success: true, found: true });
            return;
          }
          if (Date.now() - start > msg.timeout) {
            resolve({ error: "Timeout waiting for text" });
            return;
          }
          setTimeout(check, 200);
        };
        check();
      });
    },

    // ── Element Finding ──

    "find-elements": (msg) => {
      let elements = [];

      if (msg.strategy === "css") {
        elements = Array.from(document.querySelectorAll(msg.value));
      } else if (msg.strategy === "xpath") {
        const result = document.evaluate(msg.value, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
        for (let i = 0; i < result.snapshotLength; i++) {
          elements.push(result.snapshotItem(i));
        }
      } else if (msg.strategy === "text") {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
        while (walker.nextNode()) {
          if (getVisibleText(walker.currentNode).includes(msg.value)) {
            elements.push(walker.currentNode);
          }
        }
      } else if (msg.strategy === "role") {
        const roleSelector = `[role="${msg.role}"]`;
        elements = Array.from(document.querySelectorAll(roleSelector));
        if (msg.name) {
          elements = elements.filter((el) => {
            const label = el.getAttribute("aria-label") || getVisibleText(el);
            return label.includes(msg.name);
          });
        }
      }

      return {
        count: elements.length,
        elements: elements.slice(0, 50).map((el) => ({
          ref: assignRef(el),
          tag: el.tagName.toLowerCase(),
          text: getVisibleText(el).substring(0, 100),
          id: el.id,
          className: el.className?.toString?.().substring(0, 100),
        })),
      };
    },

    "screenshot-element": (msg) => {
      const el = resolveElement(msg);
      if (!el) return { error: "Element not found" };
      // Use canvas to capture element
      const rect = el.getBoundingClientRect();
      return {
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        note: "Use background screenshot and crop to these coordinates",
      };
    },

    // ── UI Overlays ──

    "toggle-overlay": (msg) => {
      overlayVisible = msg.active;
      toggleOverlayUI(msg.active);
      return { success: true, active: msg.active };
    },

    "toggle-inspect-mode": () => {
      inspectMode = !inspectMode;
      toggleInspectMode(inspectMode);
      return { success: true, inspecting: inspectMode };
    },
  };

  // ─── Message Listener ──────────────────────────────────────────────────────

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const handler = actionHandlers[message.type];
    if (handler) {
      const result = handler(message);
      if (result instanceof Promise) {
        result.then(sendResponse).catch((err) =>
          sendResponse({ error: err.message })
        );
        return true;
      }
      sendResponse(result);
    } else {
      sendResponse({ error: `Unknown content action: ${message.type}` });
    }
    return false;
  });

  // ─── Human-like Click Simulation ───────────────────────────────────────────

  function simulateHumanClick(el, options = {}) {
    el.scrollIntoView({ behavior: "smooth", block: "center" });

    const rect = el.getBoundingClientRect();
    // Add slight randomness to click position (humans don't click dead center)
    const offsetX = rect.width * (0.3 + Math.random() * 0.4);
    const offsetY = rect.height * (0.3 + Math.random() * 0.4);
    const clientX = rect.left + offsetX;
    const clientY = rect.top + offsetY;

    const commonOpts = {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX,
      clientY,
      button: options.button || 0,
    };

    el.dispatchEvent(new PointerEvent("pointerdown", commonOpts));
    el.dispatchEvent(new MouseEvent("mousedown", commonOpts));
    el.dispatchEvent(new PointerEvent("pointerup", commonOpts));
    el.dispatchEvent(new MouseEvent("mouseup", commonOpts));
    el.dispatchEvent(new MouseEvent("click", commonOpts));

    // Also trigger focus for form elements
    if (isInteractiveElement(el)) {
      el.focus();
    }
  }

  // ─── Inspect Mode ─────────────────────────────────────────────────────────

  let inspectHighlight = null;
  let inspectClickHandler = null;
  let inspectMoveHandler = null;

  function toggleInspectMode(active) {
    if (active) {
      inspectHighlight = document.createElement("div");
      inspectHighlight.id = "nanoclaw-inspect-highlight";
      document.body.appendChild(inspectHighlight);

      inspectMoveHandler = (e) => {
        const el = e.target;
        if (el.id === "nanoclaw-inspect-highlight") return;
        const rect = el.getBoundingClientRect();
        inspectHighlight.style.cssText = `
          position: fixed; z-index: 2147483647;
          left: ${rect.left}px; top: ${rect.top}px;
          width: ${rect.width}px; height: ${rect.height}px;
          background: rgba(59, 130, 246, 0.15);
          border: 2px solid rgba(59, 130, 246, 0.8);
          pointer-events: none;
          transition: all 0.1s ease;
        `;
      };

      inspectClickHandler = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const el = e.target;
        const ref = assignRef(el);
        const info = {
          ref,
          tag: el.tagName.toLowerCase(),
          id: el.id,
          className: el.className?.toString?.(),
          text: getVisibleText(el).substring(0, 200),
          attributes: {},
          rect: el.getBoundingClientRect(),
          computedStyle: {
            display: window.getComputedStyle(el).display,
            position: window.getComputedStyle(el).position,
            fontSize: window.getComputedStyle(el).fontSize,
            color: window.getComputedStyle(el).color,
          },
          interactive: isInteractiveElement(el),
          xpath: getXPath(el),
          cssSelector: getCssSelector(el),
        };
        for (const attr of el.attributes) {
          info.attributes[attr.name] = attr.value;
        }

        chrome.runtime.sendMessage({ type: "inspect-result", data: info });
        toggleInspectMode(false);
        inspectMode = false;
      };

      document.addEventListener("mousemove", inspectMoveHandler, true);
      document.addEventListener("click", inspectClickHandler, true);
    } else {
      if (inspectHighlight) {
        inspectHighlight.remove();
        inspectHighlight = null;
      }
      if (inspectMoveHandler) {
        document.removeEventListener("mousemove", inspectMoveHandler, true);
        inspectMoveHandler = null;
      }
      if (inspectClickHandler) {
        document.removeEventListener("click", inspectClickHandler, true);
        inspectClickHandler = null;
      }
    }
  }

  // ─── Element Highlighting ──────────────────────────────────────────────────

  function highlightElement(el, action) {
    const highlight = document.createElement("div");
    highlight.className = "nanoclaw-action-highlight";
    const rect = el.getBoundingClientRect();
    const color = action === "click" ? "59, 130, 246" : "16, 185, 129";

    highlight.style.cssText = `
      position: fixed; z-index: 2147483646;
      left: ${rect.left - 2}px; top: ${rect.top - 2}px;
      width: ${rect.width + 4}px; height: ${rect.height + 4}px;
      border: 2px solid rgba(${color}, 0.8);
      background: rgba(${color}, 0.1);
      border-radius: 3px;
      pointer-events: none;
      animation: nanoclaw-highlight-fade 1s ease forwards;
    `;
    document.body.appendChild(highlight);
    setTimeout(() => highlight.remove(), 1000);
  }

  // ─── Overlay UI ────────────────────────────────────────────────────────────

  let overlayContainer = null;

  function toggleOverlayUI(active) {
    if (active && !overlayContainer) {
      overlayContainer = document.createElement("div");
      overlayContainer.id = "nanoclaw-overlay";
      overlayContainer.innerHTML = `
        <div class="nanoclaw-overlay-bar">
          <span class="nanoclaw-overlay-logo">NC</span>
          <span class="nanoclaw-overlay-status">Automation Active</span>
          <button class="nanoclaw-overlay-btn" data-action="snapshot" title="Take Snapshot">📸</button>
          <button class="nanoclaw-overlay-btn" data-action="inspect" title="Inspect Element">🔍</button>
          <button class="nanoclaw-overlay-btn nanoclaw-close" data-action="close" title="Close">✕</button>
        </div>
      `;
      document.body.appendChild(overlayContainer);

      overlayContainer.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-action]");
        if (!btn) return;
        const action = btn.dataset.action;
        if (action === "snapshot") {
          const result = createSnapshot();
          chrome.runtime.sendMessage({
            type: "inspect-result",
            data: { type: "snapshot", snapshot: formatSnapshot(result) },
          });
        } else if (action === "inspect") {
          inspectMode = !inspectMode;
          toggleInspectMode(inspectMode);
        } else if (action === "close") {
          overlayVisible = false;
          toggleOverlayUI(false);
          chrome.runtime.sendMessage({
            type: "inspect-result",
            data: { type: "overlay-closed" },
          });
        }
      });
    } else if (!active && overlayContainer) {
      overlayContainer.remove();
      overlayContainer = null;
    }
  }

  // ─── Utility Functions ─────────────────────────────────────────────────────

  function getXPath(el) {
    if (el.id) return `//*[@id="${el.id}"]`;
    const parts = [];
    let current = el;
    while (current && current.nodeType === Node.ELEMENT_NODE) {
      let index = 0;
      let sibling = current.previousSibling;
      while (sibling) {
        if (sibling.nodeType === Node.ELEMENT_NODE && sibling.tagName === current.tagName) {
          index++;
        }
        sibling = sibling.previousSibling;
      }
      const tagName = current.tagName.toLowerCase();
      const part = index > 0 ? `${tagName}[${index + 1}]` : tagName;
      parts.unshift(part);
      current = current.parentNode;
    }
    return "/" + parts.join("/");
  }

  function getCssSelector(el) {
    if (el.id) return `#${CSS.escape(el.id)}`;
    const parts = [];
    let current = el;
    while (current && current !== document.body) {
      let selector = current.tagName.toLowerCase();
      if (current.id) {
        selector = `#${CSS.escape(current.id)}`;
        parts.unshift(selector);
        break;
      }
      if (current.className && typeof current.className === "string") {
        const classes = current.className
          .trim()
          .split(/\s+/)
          .filter((c) => c)
          .slice(0, 2)
          .map((c) => `.${CSS.escape(c)}`)
          .join("");
        if (classes) selector += classes;
      }
      // Add nth-child if needed for uniqueness
      const parent = current.parentNode;
      if (parent) {
        const siblings = Array.from(parent.children).filter(
          (s) => s.tagName === current.tagName
        );
        if (siblings.length > 1) {
          const index = siblings.indexOf(current) + 1;
          selector += `:nth-child(${index})`;
        }
      }
      parts.unshift(selector);
      current = current.parentNode;
    }
    return parts.join(" > ");
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function randomBetween(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  // Notify background that content script is ready
  chrome.runtime.sendMessage({ type: "content-ready" }).catch(() => {});
})();
