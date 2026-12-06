# Technical Codebase Documentation

This document serves as an onboarding guide for developers contributing to the Flumen macOS app.

## 1. System Architecture
The app uses a **Hybrid Architecture** combining a native Swift wrapper with a React + TypeScript frontend. This provides full control over native macOS behaviors (tray icons, non-activating panels) while allowing for rapid UI development with modern web tools.

### High-Level Flow
```mermaid
graph LR
    Agent[Agent client] -->|"MCP stdio"| Helper[flumen-mcp]
    Helper -->|"Unix socket IPC"| Coordinator[AgentAccessCoordinator]
    Swift[Swift Native Wrapper] <--> Bridge[WKScriptMessageHandler]
    Bridge <--> React[React Frontend]
    Coordinator --> Bridge
    Coordinator --> Repo[AppRepository / GRDB]
    Swift --> Repo
    Swift --> NS[NSStatusItem / NSPanel]
```

## 2. Directory Structure
```text
.
├── macos/Pomodoro/         # Native Swift Project (Swift Package Manager)
│   ├── Sources/            # App UI, Bridge, AgentAccessCoordinator
│   ├── AppCore/            # DatabaseManager + AppRepository
│   ├── IPC/                # Versioned Unix-socket protocol
│   ├── MCP/                # flumen-mcp stdio helper (MCP SDK 0.12.1)
│   └── Tests/              # Native unit tests
├── src/                    # React Frontend
│   ├── core/               # Pure logic (Timer, Session logic)
│   ├── state/              # Global state (Zustand stores)
│   ├── services/           # Bridge, persistence, agentCommandAdapter
│   └── ui/                 # React components (incl. Agent Access)
├── docs/                   # PRD, architecture, setup, testing
├── build_app.sh            # Universal build & bundle script
└── index.html              # Entry point with SVG grain filter
```

## 3. The Native Bridge
Communication between JavaScript and Swift happens through a custom bridge.

### JS to Swift (`src/services/nativeBridge.ts`)
The `NativeBridge` object wraps `window.webkit.messageHandlers.native.postMessage`.
- `saveState(json)`: Writes app state to native `UserDefaults` (settings, tasks).
- `db_logActivity(...)`: Logs focus sessions to the native SQLite database.
- `db_getReports()`: Requests aggregated report data from the database.
- `db_exportCSV()`: Triggers a native file save dialog for CSV export.
- `updateMenuBar(text)`: Changes the status item title in the macOS menu bar.
- `playClickSound()`: Triggers native `NSSound` playback.

### Swift to JS (`macos/Pomodoro/Sources/Bridge.swift`)
Messages are sent back to React using `webView.evaluateJavaScript("window.receiveNativeMessage(...)")`.
- **Action**: `loadedState` - Hydrates the frontend on launch.
- **Action**: `menuAction` - Responds to right-click tray menu clicks (Skip, Reset, etc.).

## 4. State Management & Persistence
The app uses **Zustand** for state, split into three focused stores:
1. `sessionStore.ts`: Handles the timer, session cycles, and logic triggers.
2. `taskStore.ts`: Manages the focus task list and project tags.
3. `statsStore.ts`: Handles real-time logging and historical data aggregation.

**Persistence**: The `PersistenceService` subscribes to all three stores and debounces saves by 1 second. It bundles the state into a single JSON object which is then passed to the Swift layer for permanent storage.

## 5. Agent Access (MCP)
- Off by default. Enabling starts a private Unix socket under Application Support.
- `flumen-mcp` (bundled in `Contents/Helpers`) speaks MCP over stdio and proxies tools to the app via IPC. It never opens SQLite directly.
- Timer reads/writes reuse Zustand through `agentCommand` / `agentCommandResult`.
- Writes create Flumen-side proposals; confirmation is mandatory.
- Setup UX: Copy configuration, Install in Cursor deeplink, Setup Guide — no client picker. Advanced reveals helper path only.
- Docs: [MCP-SETUP.md](MCP-SETUP.md), [MCP-ARCHITECTURE.md](MCP-ARCHITECTURE.md), [TESTING.md](TESTING.md) §8.

## 6. Build & Distribution
The project is built using a custom `build_app.sh` script which automates:
1. Building the React frontend via Vite.
2. Compiling the Swift executable **and** `flumen-mcp` helper.
3. Creating the `.app` bundle structure with `Contents/Helpers/flumen-mcp`.
4. Bundling `AppIcon.icns` and the template menu bar icons (`FlumenMenu18Template*.png`).
5. Signing nested helper code before the app bundle (`codesign`) for release.

**Developer Mode**: In `WindowController.swift`, the app detects if it's running in Xcode or a debug build and automatically loads `localhost:5173` instead of the bundled files for Hot Module Replacement.

## 7. Design System
- **Grid**: Base-8 grid system for all spacing and dimensions.
- **Typography**:
    - **DM Sans**: Used for branding, headers, and reports.
    - **Inter**: Used for utility, timer digits (tabular), and small text.
- **Visuals**: Styled with inline CSS objects for maximum portability and dynamic interaction (like the breath-sync blob animation).
