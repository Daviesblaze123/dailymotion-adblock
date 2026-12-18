# Dailymotion Ad Cleaner (iPhone Safari)

A userscript that removes ads on Dailymotion in Safari on iPhone. It needs only the free **Userscripts** app, with no paid apps and no computer.

## What it does

1. **Blocks the ad loader** before it starts, so most video ads never load.
2. **Speeds up any ad that gets through**: muted, 8× speed, and only for videos under 3 minutes, so the main video is never touched.
3. **Hides banner ads** and collapses the empty space they leave.

## Install

1. Install **Userscripts** (by Justin Wasack) from the App Store and choose a folder for your scripts.
2. Download `dailymotion-adblock.user.js` and save it into that folder.
3. Go to Settings → Apps → Safari → Extensions → Userscripts. Turn it on and allow it for dailymotion.com.
4. Open Dailymotion **in Safari** (not in an app's built-in browser) and reload the page.

**Troubleshooting:** set `const DEBUG = true;` at the top of the script. A status badge then shows whether the script is running, whether it detects ads, and how many ad requests it blocked.

## How it was built

[`docs/workflow-report.md`](docs/workflow-report.md) documents the development as an engineering case study: requirements, system analysis, iterative PDCA cycles with built-in measurement, root-cause analyses of four failures, and lessons learned.

## Limits

- Dailymotion may change its player at any time, which can break the script.
- Userscripts only run in Safari.
- A DNS-level blocker such as AdGuard is more robust across apps, but gives less control per site.
