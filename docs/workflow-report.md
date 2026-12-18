# Dailymotion ad blocker – workflow report

December 2026 · Daviesblaze123

## Summary

After 7 iterations in about 30 minutes, a working ad blocker for Dailymotion runs in Safari on iPhone, with no paid app and no computer. The final version (v1.6/v1.7) blocks the ad loader before it starts, keeps a sped-up playback as a backup, and hides banner ads along with the empty space they leave.

| Item | Value |
| --- | --- |
| Platform | iPhone, Safari, free *Userscripts* app |
| Deliverable | One JavaScript file: `dailymotion-adblock.user.js` |
| Iterations | 7 versions (v1.0 to v1.7) |
| Testing method | Screenshots from the user + an on-screen status badge |
| Result | Banners removed; video ads blocked or skipped |

## Problem definition and requirements

The goal was to watch Dailymotion videos on an iPhone without banner ads and without 15-second video ads. The user’s request (“make an ad blocker, iPhone compatible”) was turned into measurable requirements before any code was written.

| ID | Requirement | Type | Acceptance check |
| --- | --- | --- | --- |
| R1 | Runs on iPhone | Must | Works in iOS Safari without a computer |
| R2 | Free | Must | Only free apps used |
| R3 | Banner ads hidden | Must | No ad images on the video page |
| R4 | Video ads removed or shortened | Must | Main episode starts within a few seconds |
| R5 | Main video untouched | Must | The 1:52 h episode plays from the start, not skipped |
| R6 | No empty gaps | Should | No grey boxes where ads were |
| R7 | Easy to maintain | Should | One file, replaced by copy-paste |

R5 was not stated at the start. It only became clear after v1.3 broke it, which is typical for implicit requirements: users name what they want, not what must stay the same.

## System analysis

The video ad does not sit on the page the user sees. It plays inside a separate embedded page, the player frame, and is supplied by Google’s ad loader. A script that only runs on the top page can hide banners but never reaches the ad.

![The ad lives two levels deep, inside the player frame](system-analysis.png)

Dashed outlines are separate pages with their own address; the script needs its own copy in each one.

**Constraints that shaped the solution:**

- iPhone browsers all run on Apple’s WebKit engine, and only Safari loads the Userscripts extension.
- A userscript cannot block network traffic for the whole phone; it can only change code inside pages it runs in.
- The ad player is controlled by Google, not Dailymotion, and reacts to tampering (seeking, speed changes).
- No direct test access: every test ran on the user’s phone and was reported by screenshot.

## Method: iterative PDCA with built-in measurement

The work followed a Plan-Do-Check-Act cycle, repeated once per version. The cycle was needed because the developer could not run the code on the target system: Dailymotion and iPhone Safari were only observable through the user’s screenshots.

1. **Plan:** form one hypothesis about why the last version failed.
2. **Do:** change only what that hypothesis needs, then run a syntax check (`node --check`).
3. **Check:** the user installs the file, reloads the page and sends a screenshot.
4. **Act:** keep the change if the screenshot confirms it, otherwise form a new hypothesis.

**Measurement system.** From v1.2 on, the script drew a small status badge on the page. It reported, per page and per frame:

| Indicator | Meaning | Why it mattered |
| --- | --- | --- |
| `top` / `frame` + host | Where the script is running | Showed whether it reached the video player |
| `ad:YES/no` | Whether an ad label was detected | Separated detection failures from action failures |
| `videos:n` | Video elements found | Showed whether the player was visible to the script |
| `ffwd:n` | Videos sped up | Showed whether the action ran |
| `blocked:n` | Ad requests stopped | Measured the final blocking method |

Before the badge, a failed test only said “still shows ads”. With it, each failure pointed at one stage: running, detecting, or acting. This is the software version of adding sensors to a production line before trying to fix it.

## Iteration log

Ten test cycles across seven versions were needed; four of them failed for reasons outside the code itself (wrong browser, duplicate file, frame access, ad player behaviour). The table runs in order, so each row’s result explains the next row’s change.

| Version | Hypothesis / change | Observed result | Conclusion |
| --- | --- | --- | --- |
| v1.0 | Hide ad containers with CSS, click “Skip” buttons | Banners and video ad still visible | Script not running at all |
| v1.0 (retest) | Open the page in Safari instead of an in-app browser | Banners gone, grey box left, video ad plays | CSS works; empty space and video ad remain |
| v1.1 | Collapse empty boxes; detect “Ad 1 Of 2” label and jump the ad to its end | Video ad still plays with sound | Script cannot see the ad video |
| v1.2 | Search inside hidden player elements (shadow DOM); add status badge | No badge, banners back | Script not running again |
| v1.3 | Remove duplicate file; remove the setting that blocked frames; move badge | Badge in page and in player frame; script reaches player | Frame access was the blocker |
| v1.3 (test) | Same version, observed during playback | Ads skipped, but the main episode also jumps to its end | False positive: main video treated as an ad |
| v1.4 | Only touch videos shorter than 3 minutes | Ad loops: jumps to end, restarts | Ad player rejects seeking |
| v1.5 | Speed the ad up to 16x instead of jumping | Works sometimes, loops other times | Speed-up is detected intermittently |
| v1.6 | Block the ad loader’s network requests; 8x speed as backup | `blocked:9` / `blocked:19`, ads gone | Root cause removed at the source |
| v1.7 | Same as v1.6 with the badge switched off | Final release | Done |

## Root cause analyses

Four failures had causes that were not obvious from the symptom. Each was traced with a short why-chain until a cause was found that one change could remove.

**1. “It still shows ads” (v1.0)**

- Why? The CSS did not hide even the simplest banners.
- Why? The script was not running.
- Why? The page was open in an app’s built-in browser (close button top left, “Ask” bar at the bottom), not in Safari.
- Root cause: Userscripts only runs inside Safari. **Fix:** open the page in Safari.

**2. Script could not see the video ad (v1.1 to v1.2)**

- Why? The ad was never muted, so no video element was found.
- Why? The video player runs in a separate embedded page (an iframe from `geo.dailymotion.com`).
- Why? The script header contained `@noframes`, which Userscripts reads as “never run inside frames”, even with the value `false`.
- Root cause: one header line excluded the only place where the ad lives. **Fix:** delete the line (v1.3).

**3. Main episode skipped to the end (v1.3)**

- Why? The fast-forward hit the 1:52 h episode as well as the ad.
- Why? The rule was “speed up every video while an ad label is detected”, and the label was most likely still detected for a moment after the ad ended.
- Root cause: the selection rule had no safety limit. **Fix:** only touch videos under 180 seconds (v1.4). Ads last 15 to 60 seconds, the episodes almost 2 hours, so the limit separates them reliably.

**4. Ad loop (v1.4 to v1.5)**

- Why? The ad restarted every time the script jumped it to its end.
- Why? Google’s ad player treats a jump as a forbidden seek and snaps back. The script repeated the jump every 0.4 s, so the cycle never ended.
- Why did 16x speed-up only work sometimes? The player also checks playback progress and occasionally restarts an ad that runs implausibly fast.
- Root cause: any action on the ad while it plays is visible to the ad player. **Fix:** stop the ad loader before it starts (v1.6).

## Final solution architecture

The final script uses three layers. Each one catches what the layer before it missed, so no single failure brings the ads back.

![Most ads are stopped before they load; the rest are sped through](solution-architecture.png)

| Layer | What it does | Technique | Handles |
| --- | --- | --- | --- |
| 1 | Stops ad requests before the ad loader starts | Intercepts script loading, `fetch` and `XMLHttpRequest` calls to a list of ad server addresses and makes them fail | Most video ads; badge counted 9 to 19 blocked requests per page |
| 2 | Plays any ad that gets through muted at 8× speed | Detects the “Ad 1 Of 2” label, touches only videos under 180 s, never seeks | Ads from servers not on the block list |
| 3 | Removes banner ads and the gaps they leave | CSS rules on ad containers, then hides empty parent boxes | Display banners below the player |

A status badge (switched off in v1.7) can be turned back on with `DEBUG = true` for the next round of fault finding.

## Lessons learned

The biggest time savings came from measuring before fixing, not from better code. Six principles carry over to engineering and operations work:

| Principle | What happened here | Where it applies in industrial engineering |
| --- | --- | --- |
| Verify the system boundary first | v1.0 failed because it ran in the wrong browser | Check that the process you optimise is the one actually running |
| Instrument before you fix | The status badge turned “doesn’t work” into a located fault | Sensors and KPIs before process changes |
| Change one variable per cycle | Each version tested one hypothesis | Design of experiments, PDCA |
| Fix the cause, not the symptom | Speeding up ads treated the symptom; blocking the loader removed the cause | Root cause analysis, 5 Whys, Ishikawa |
| Add guard limits to automated rules | The 180 s limit stopped the script hitting the main video | Poka-yoke, interlocks, plausibility checks |
| Watch for implicit requirements | “Don’t skip the episode” only surfaced when it broke | Requirements engineering, FMEA |

A further lesson concerns the counter-party: the ad player reacted to the script’s actions, so a fix that worked once could fail later. In process terms this is a system with feedback, and stable solutions act before the feedback loop starts.

## Limits and outlook

The solution is robust for now but depends on Dailymotion’s current page structure. Any redesign of the player can break it, and the fix is a new iteration of the same PDCA cycle, starting with the status badge (set `DEBUG = true`).

- **Detection risk:** Dailymotion may detect the blocked ad loader and show an “ad blocker detected” message. Not observed so far.
- **Platform limit:** iPhone browsers all use Apple’s WebKit engine. A userscript cannot block network traffic at system level or read video pixels and audio from other servers.
- **More robust alternative:** a DNS-level blocker (e.g. AdGuard with DNS protection) works in every browser and app, at the cost of less control per site.
- **Next level:** a custom iOS app built with Xcode on a Mac could add native content blocking, screen capture and on-device text recognition. That would make translating burned-in subtitles possible.
