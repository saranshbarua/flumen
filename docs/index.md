---
title: Flumen, a focus timer for Mac
description: One task, one block of time, one bell. A focus timer for the Mac menu bar. Free for personal use.
image: https://useflumen.com/assets/og-image-1200x630.png
---

# Flumen

Flumen is a focus timer for the macOS menu bar. Give one task an uninterrupted block of time, rest when the bell rings, and see where the week went. Free for personal use. No account.

- Site: https://useflumen.com/
- Download: https://github.com/saranshbarua/flumen/releases/latest/download/Flumen_macOS_Universal.zip
- Source: https://github.com/saranshbarua/flumen
- Requires: macOS 13 or later, Apple silicon or Intel
- License: Non-Commercial Share-Alike, https://github.com/saranshbarua/flumen/blob/main/LICENSE
- Price: free for personal use

## One hour with Flumen

1. Choose one task. Press Option-Shift-P to open Flumen from any app. Blocks start at 25 minutes and can be set to the minute.
2. Park the stray thought. Put it on the Task Shelf. It will still be there when the block ends.
3. Stay with it. The time left sits in your menu bar. Everything else can wait.
4. Stop when it rings. Flumen lines up a short break, or a long one after every fourth block.
5. The hour is logged. Reports add the time to the project you were working on.

Tasks can have a project and an estimate. Reports show hours by project and by day, and your streak. Tasks and focus logs live in a SQLite database on your disk, and export to CSV.

## Agent Access

Cursor, Claude Code and Codex can connect to Flumen on your Mac over MCP. Access is off until you turn it on, and by default every change waits for your approval.

- Start a block or add a task without leaving the editor.
- Ask how many hours a project got, or how long similar tasks took. The agent reads the log on your Mac.
- When an agent wants to add a task, log time or start the timer, Flumen shows the change and waits for your answer.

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

### Which Macs does it run on?

Any Mac on macOS 13 or later, with Apple silicon or Intel.

### Where is my data stored?

Tasks and focus logs stay in a SQLite database on your Mac. Flumen has no account and does not sync to the cloud.

### Can I export my data?

Yes. Export your tasks and focus logs to a CSV file whenever you want.

### Why does macOS say it can't verify the app?

Flumen is shared without a paid Apple notarization certificate. Move Flumen.app into Applications and open it once. Then open System Settings, choose Privacy & Security, and click Open Anyway. You only do this once.

### Is it free?

Yes, for personal use. There is no account and no paywall.

### Can I inspect or build the code myself?

Yes. The source is on GitHub under a Non-Commercial Share-Alike license.

## Elsewhere

- GitHub: https://github.com/saranshbarua/flumen
- Releases: https://github.com/saranshbarua/flumen/releases
- Sponsor: https://github.com/sponsors/saranshbarua
- Built by Saransh Barua, https://github.com/saranshbarua

```json
{"@context":"https://schema.org","@type":"SoftwareApplication","name":"Flumen","url":"https://useflumen.com/","image":"https://useflumen.com/assets/og-image-1200x630.png","applicationCategory":"ProductivityApplication","operatingSystem":"macOS 13 or later","author":{"@type":"Person","name":"Saransh Barua"},"description":"A macOS menu bar focus timer that keeps its data on your Mac. Free for personal use.","featureList":["Focus blocks","Automatic breaks","Task Shelf","Project tagging","Reports and streaks","Local SQLite storage","CSV export","Agent Access via MCP"],"downloadUrl":"https://github.com/saranshbarua/flumen/releases/latest/download/Flumen_macOS_Universal.zip","license":"https://github.com/saranshbarua/flumen/blob/main/LICENSE","offers":{"@type":"Offer","price":"0","priceCurrency":"USD","description":"Free for personal use"}}
{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":"What is Flumen?","acceptedAnswer":{"@type":"Answer","text":"Flumen is a focus timer in the macOS menu bar. Your tasks and focus logs stay on your Mac. It is free for personal use."}},{"@type":"Question","name":"Which Macs does it run on?","acceptedAnswer":{"@type":"Answer","text":"Any Mac on macOS 13 or later, with Apple silicon or Intel."}},{"@type":"Question","name":"Where is my data stored?","acceptedAnswer":{"@type":"Answer","text":"Tasks and focus logs stay in a SQLite database on your Mac. Flumen has no account and does not sync to the cloud."}},{"@type":"Question","name":"Can I export my data?","acceptedAnswer":{"@type":"Answer","text":"Yes. Export your tasks and focus logs to a CSV file whenever you want."}},{"@type":"Question","name":"Why does macOS say it can't verify the app?","acceptedAnswer":{"@type":"Answer","text":"Flumen is shared without a paid Apple notarization certificate. Move Flumen.app into Applications and open it once. Then open System Settings, choose Privacy & Security, and click Open Anyway. You only do this once."}},{"@type":"Question","name":"Is it free?","acceptedAnswer":{"@type":"Answer","text":"Yes, for personal use. There is no account and no paywall."}},{"@type":"Question","name":"Can I inspect or build the code myself?","acceptedAnswer":{"@type":"Answer","text":"Yes. The source is on GitHub under a Non-Commercial Share-Alike license."}}]}
```
