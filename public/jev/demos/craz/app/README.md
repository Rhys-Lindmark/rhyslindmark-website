# Jev Focus

Wiki Odds asks "what would you ask the web if every question came back with
odds?" This asks it about your own computer: **am I procrastinating?**

A macOS menu-bar app. You tell it what you're working on. Every 5 seconds from
8 AM to 6 PM it takes a screenshot of the front window, reads its app, title
and, in a browser, the tab's URL, and asks Jev six yes/no questions about it.
The menu bar shows the odds the window isn't for your goal:

| Menu bar | Means |
|---|---|
| 🟢 9% | Under 33%: working |
| ⚪️ 44% | 33% to 66%: can't tell |
| 🔴 97% | 66% and up: procrastinating |
| 💤 | Away: no keyboard or mouse for 5 minutes, so nothing is asked |
| Jev 🌙 | Outside work hours, so nothing is asked |

Click it for the window, each judgment's odds, whether Jev saw the screen or
only the title, how long you've been red, and the share of the last hour you
were on task.

## Why Jev and not a blocklist

A blocklist says YouTube is bad. Jev reads what's on the screen. With the
same window title, "YouTube", and the goal "learning how neural networks
work", a screenshot of a 3Blue1Brown lecture comes back 9% off task and a
Rick Astley video 97% (title only: 44%, can't tell). Searching X for "typesafe
jev" is work for a DevRel goal; the X home feed isn't.

## How it decides

Jev makes the judgments; code decides. The questions are in
[`questions.json`](questions.json):

- `on_task`: is the window part of working on your goal?
- `social_feed`, `video`, `game`, `news`, `shopping`: is it one of these?

The color is `verdict` in [`JevFocus.swift`](JevFocus.swift), and it uses
only `on_task`: under 33% odds off task is 🟢, 33% to 66% is ⚪️, 66% and up
is 🔴. The distraction questions say why, in the menu.

A failed API call shows ⚠︎. It is never read as a "no".

## Run it

```bash
./focus/build.sh
```

It needs `swiftc` (Xcode command-line tools). On first run it asks for your
TypeSafe API key and saves it to `~/.config/jev-focus/.env` (mode 600). It
never reads the key from this repo: the repo is under `~/Documents`, and the
prompt macOS shows for that would freeze a menu-bar app. Or copy the repo's key
over yourself:

```bash
mkdir -p ~/.config/jev-focus && grep '^TYPESAFE_API_KEY=' feedback/config/.env > ~/.config/jev-focus/.env && chmod 600 ~/.config/jev-focus/.env
```

macOS also asks for:

- **Screen Recording**, to read the window. "Read the screen" in the menu turns it off.
- **Accessibility**, to read window titles. Without it Jev only sees the app's name.
- **Automation** for your browser, to read the tab's URL.

`build.sh` signs with a "Jev Focus Dev" certificate if your keychain has one,
so macOS keeps these permissions across rebuilds. Make one in Keychain Access
(Certificate Assistant > Create a Certificate, type Code Signing). Without it
the app is signed ad hoc, and after each rebuild you remove Jev Focus from
those lists and allow it again.

Work hours are 8 to 18 by default:

```bash
defaults write com.rhyslindmark.jevfocus workStart -int 9
defaults write com.rhyslindmark.jevfocus workEnd -int 17
```

Run with `JEVFOCUS_DEBUG=1` to print each window and answer:

```bash
JEVFOCUS_DEBUG=1 "focus/build/Jev Focus.app/Contents/MacOS/JevFocus"
```

## Privacy and cost

Your goal and the front window go to TypeSafe's API: a screenshot (longest
side 1,280 pixels), the app name, title and URL. Images are a beta
("dreamer-ready") TypeSafe feature, sent with the
`TypeSafe-Danger-Zone-Images: true` header. A call with a screenshot reads
about 3,500 tokens; without, about 765. At $0.042 per million input tokens,
every 5 seconds for a 10-hour day:

| | Per day | Per month (22 workdays) |
|---|---|---|
| With screenshots | about $1.05 | about $23 |
| Title and URL only | about $0.23 | about $5 |

Nothing is asked outside work hours or after 5 minutes away. Each check is
logged locally to `~/Library/Application Support/JevFocus/log.jsonl`.

## Probe

```bash
node focus/probe.mjs                          # titles and URLs, 14 made-up windows
node focus/probe-screen.mjs edu.jpg fun.jpg   # screenshots, with a title that gives nothing away
```

Runs the same questions and truth table on 14 made-up windows. On 2026-12-05:
12 of 14 matched; the two misses (a Gmail inbox and a DSPy talk on YouTube)
came back can't-tell, which a person reading only the title would say too.
(That run used the earlier truth table; the colors are now by `on_task` alone.)

## Next

- Pull the goal from the calendar event you're in.
- A nudge after 10 minutes of red.
