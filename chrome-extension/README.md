# NanoClaw Browser Automation - Chrome Extension

A Chrome extension that provides human-like browser automation. Navigate, click, type, scroll, and interact with any webpage just like a human would.

## Installation

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable **Developer mode** (toggle in top-right)
3. Click **Load unpacked**
4. Select the `chrome-extension/` directory

## Features

### Human-Like Interaction
- Clicks with slight position randomness (humans don't click dead center)
- Configurable delays between actions
- Character-by-character typing simulation
- Smooth scrolling
- Proper event dispatch chain (pointerdown → mousedown → pointerup → mouseup → click)

### DOM Snapshot Engine
Creates a structured, readable snapshot of any page with interactive element references (`@e1`, `@e2`, etc.) that can be used in subsequent commands.

### Commands

**Navigation:**
- `navigate <url>` - Go to URL
- `back` / `forward` - Browser history
- `reload` - Refresh page
- `newtab [url]` - Open new tab
- `tabs` - List all tabs
- `switchtab <id>` - Switch to tab

**Interaction:**
- `click <@ref|selector>` - Click element
- `dblclick <@ref|selector>` - Double-click
- `fill <@ref|selector> "value"` - Fill input field
- `type "text"` - Type into focused element
- `press <key> [modifiers]` - Press keyboard key
- `hover <@ref|selector>` - Hover over element
- `scroll <up|down|top|bottom> [amount]` - Scroll page
- `select <@ref|selector> <value>` - Select dropdown option
- `check <@ref|selector> [true|false]` - Toggle checkbox

**Data Extraction:**
- `snapshot [-c compact] [-a all] [selector]` - DOM snapshot
- `text <@ref|selector>` - Get element text
- `value <@ref|selector>` - Get input value
- `html <@ref|selector> [-o outer]` - Get HTML
- `attr <@ref|selector> <name>` - Get attribute
- `info` - Page metadata
- `find <css|xpath|text|role> <value>` - Find elements

**Utilities:**
- `screenshot` - Capture visible tab
- `wait <ms|selector|text>` - Wait for condition
- `eval <code>` - Execute JavaScript
- `cookies [url]` - Get cookies
- `storage [local|session]` - Get web storage
- `inspect` - Toggle element inspector

### Keyboard Shortcuts

- `Ctrl+Shift+A` / `Cmd+Shift+A` - Toggle automation overlay
- `Ctrl+Shift+S` / `Cmd+Shift+S` - Take DOM snapshot

### Side Panel

Open the side panel for a full automation workspace:
- **Command tab** - Execute commands with a text interface
- **Actions tab** - Build and run multi-step action sequences
- **Snapshot tab** - View page snapshots with element references
- **Log tab** - Track all automation actions

### Workflow

1. **Take a snapshot** to see interactive elements with refs
2. **Use refs** (`@e1`, `@e2`) to interact with elements
3. **Chain actions** in the Actions tab for multi-step automation
4. **Re-snapshot** after interactions to get updated refs

## Architecture

```
chrome-extension/
├── manifest.json        # Extension manifest (MV3)
├── background.js        # Service worker - automation engine
├── content.js           # Content script - DOM interaction
├── popup.html/js        # Quick-access popup
├── sidepanel.html/js    # Full automation workspace
├── styles/
│   ├── content.css      # In-page overlay styles
│   ├── sidepanel.css    # Side panel styles
│   └── popup.css        # Popup styles
└── icons/               # Extension icons
```
