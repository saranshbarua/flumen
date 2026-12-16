---
title: Flumen — Focus Timer for Mac
description: A macOS menu bar focus timer with single-task focus, project analytics, and guided breaks. Free for personal use.
image: https://useflumen.com/assets/og-image-1200x630.png
---

# Flumen

Flumen is a local-first focus timer for the macOS menu bar. Give one task an uninterrupted block of time, take guided breaks, and review your work by project. Free for personal use. No account.

- Site: https://useflumen.com/
- Download: https://github.com/saranshbarua/flumen/releases/latest/download/Flumen_macOS_Universal.zip
- Source: https://github.com/saranshbarua/flumen
- Requires: macOS 13 or later
- License: Non-Commercial Share-Alike — https://github.com/saranshbarua/flumen/blob/main/LICENSE
- Price: free for personal use

## One hour with Flumen

Pick one task and start the clock. Press Option-Shift-P from any app, name what you are working on, and start a block. Flumen stays in the menu bar.

Park stray ideas on the Task Shelf. Drop a thought there with a project tag and get back to the work in front of you.

Rest when the bell rings. When a block ends, Flumen moves into a short or long break automatically.

See where the week went. Review how many hours each project actually got and which days you kept your streak.

Keep everything on your Mac. Tasks and focus logs live in a local SQLite database you can export to CSV. No cloud sync.

## Agent Access

Connect Cursor, Claude Code, or Codex locally over MCP. Agent Access is off by default, and every change asks for approval before it is applied.

- Start a focus block or park a task without leaving the editor.
- Ask how many hours a project got, or how long similar tasks usually take. The agent reads local logs.
- Writes such as adding a task, logging time, or changing the timer are proposals. Nothing changes until you approve.

The bundled helper is `flumen-mcp`. It talks to the open Flumen app on the same Mac.

## Install

Flumen is unsigned. macOS asks for a one-time approval.

1. Unzip the download and move Flumen.app to Applications.
2. Open Flumen once. macOS will say it cannot verify the app. Click Done.
3. Within about an hour, open System Settings → Privacy & Security, scroll to Security, and click Open Anyway. Enter your password. You only do this once.
4. On macOS 13 or 14, you can instead right-click the app and choose Open.

## FAQ

### What is Flumen?

Flumen is a focus timer in the macOS menu bar. Your tasks and focus logs stay on your Mac. It is free for personal use.

### Where is my data stored?

Tasks and focus logs stay in a SQLite database on your Mac. Flumen has no account and does not sync to the cloud.

### Can I export my data?

Yes. Export your tasks and focus logs to a CSV file whenever you want.

### Why does macOS say it can't verify the app?

Flumen is shared without a paid Apple notarization certificate. Move Flumen.app into Applications and open it once. Then open System Settings, choose Privacy & Security, and click Open Anyway. You only do this once.

### Is it free forever?

Yes. Flumen is free for personal use. There is no account and no paywall.

### Can I inspect or build the code myself?

Yes. The source is on GitHub under a Non-Commercial Share-Alike license.

## Elsewhere

- GitHub: https://github.com/saranshbarua/flumen
- Releases: https://github.com/saranshbarua/flumen/releases
- Sponsor: https://github.com/sponsors/saranshbarua
- Built by Saransh Barua — https://github.com/saranshbarua

```json
{"@context":"https://schema.org","@type":"SoftwareApplication","name":"Flumen","url":"https://useflumen.com/","image":"https://useflumen.com/assets/og-image-1200x630.png","applicationCategory":"ProductivityApplication","operatingSystem":"macOS 13 or later","author":{"@type":"Person","name":"Saransh Barua"},"description":"A local-first macOS focus timer for uninterrupted creative work. Free for personal use.","featureList":["Focus blocks","Automatic breaks","Task Shelf","Project tagging","Reports and streaks","Local SQLite storage","CSV export","Agent Access via MCP"],"downloadUrl":"https://github.com/saranshbarua/flumen/releases/latest/download/Flumen_macOS_Universal.zip","license":"https://github.com/saranshbarua/flumen/blob/main/LICENSE","offers":{"@type":"Offer","price":"0","priceCurrency":"USD","description":"Free for personal use"}}
{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":"What is Flumen?","acceptedAnswer":{"@type":"Answer","text":"Flumen is a focus timer in the macOS menu bar. Your tasks and focus logs stay on your Mac. It is free for personal use."}},{"@type":"Question","name":"Where is my data stored?","acceptedAnswer":{"@type":"Answer","text":"Tasks and focus logs stay in a SQLite database on your Mac. Flumen has no account and does not sync to the cloud."}},{"@type":"Question","name":"Can I export my data?","acceptedAnswer":{"@type":"Answer","text":"Yes. Export your tasks and focus logs to a CSV file whenever you want."}},{"@type":"Question","name":"Why does macOS say it can't verify the app?","acceptedAnswer":{"@type":"Answer","text":"Flumen is shared without a paid Apple notarization certificate. Move Flumen.app into Applications and open it once. Then open System Settings, choose Privacy & Security, and click Open Anyway. You only do this once."}},{"@type":"Question","name":"Is it free forever?","acceptedAnswer":{"@type":"Answer","text":"Yes. Flumen is free for personal use. There is no account and no paywall."}},{"@type":"Question","name":"Can I inspect or build the code myself?","acceptedAnswer":{"@type":"Answer","text":"Yes. The source is on GitHub under a Non-Commercial Share-Alike license."}}]}
```
