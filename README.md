# ForgeWebOS

![ForgeWebOS](img/banner.png)

[![Release](https://img.shields.io/github/v/release/huchukato/ForgeWebOS)](https://github.com/huchukato/ForgeWebOS/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/huchukato/ForgeWebOS/total)](https://github.com/huchukato/ForgeWebOS/releases)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-blue)](#platform-support)
[![Stack](https://img.shields.io/badge/stack-React%20%2B%20Electron-009688)](#dev)
[![License](https://img.shields.io/badge/license-GPL--3.0-orange)](#license--credits)
[![Discord](https://img.shields.io/discord/1578889783093231737?style=for-the-badge&logo=discord&logoColor=white&label=Discord&color=7c5cff)](https://discord.gg/kFJ26Hvazm) [![Ko-fi](https://img.shields.io/badge/Ko--fi-Support%20me-7c5cff?style=for-the-badge&logo=ko-fi&logoColor=white)](https://ko-fi.com/S6S21U9QDE)

Desktop manager for LG webOS TVs — remote control, app management, privacy
hardening and a **one-click root toolkit** in a single Electron app.

## Why

LG smart TVs phone home constantly: ACR (Live Plus) fingerprints what you
watch, `uploadd`/`remotelogger` stream usage telemetry, and sponsored tiles
litter the home screen. If your model is also vulnerable to a webOS exploit,
it should be *your* TV again — ad-free YouTube, no telemetry, no forced
firmware updates that would patch the exploit.

ForgeWebOS does all of that from one window, starting from a stock TV with
no Developer Mode and no USB stick.

## Screenshots

| Dashboard | Apps |
|---|---|
| ![Dashboard](img/screen/0001.png) | ![Apps](img/screen/0002.png) |
| ![Remote](img/screen/0003.png) | ![Privacy & Root](img/screen/0004.png) |
| ![Glasshouse](img/screen/0005.png) | ![Glasshouse dashboard](img/screen/0006.png) |

## Features

### Any webOS TV — no root needed (SSAP protocol)

- **LAN discovery** — SSDP scan finds LG TVs on your network, or connect by IP
- **Pairing** — full-permission manifest; accept the prompt on the TV once
- **Remote pad** — arrows, OK, back/home/exit, volume, channels, media keys
- **Apps panel** — launch/close installed apps (14+ detected), volume slider,
  input switcher, on-TV toasts, power off

### One-click root (SlopBro)

- **"Root my TV"** button runs the
  [SlopBro](https://github.com/throwaway96/slopbro) exploit entirely from
  the app — local HTTP server + WAM app launch + `jsserver` payload
- No Developer Mode app, no SSH, no USB drive — just the same SSAP channel
  the app already uses
- Targets webOS 3.x–4.x (verified live on webOS 4.10.2, fw 05.40.97);
  check your set at [cani.rootmy.tv](https://cani.rootmy.tv) first
- Installs **Homebrew Channel** → YouTube AdFree, Twitch AdFree, inputhook
  (remote remapper), Jellyfin clients, RetroArch, Moonlight…

### Rooted TVs — Privacy & Root panel

Auto-detects the root channel (SSH :22 or telnet :23, whichever the exploit
opened) and shows a **ROOTED** badge. All ops verified live on webOS 4.10:

| Op | What it does |
|---|---|
| Kill telemetry daemons | bind-mount `/bin/true` over `uploadd`/`remotelogger`, killall |
| Disable Live Plus | turns ACR off via the official setting |
| Block firmware updates | LG OTA domains → `/etc/hosts` bind-mount; the root survives reboots/OTA |
| Block HbbTV ads only | smartclip/redbutton domains — kills the L-shaped broadcast ads, keeps channel apps |
| Kill all HbbTV overlays | plus Mediaset/tivùon/La7 overlay domains — everything dead |
| Block LG ad domains | `ad.lgappstv.com`, `ib.lgappstv.com`, `lgsmartad`… |

The rootfs is signature-verified (read-only), so every op uses bind-mounts
over copies in `/media/internal` — zero writes to system partitions, fully
reversible. Ops show their **live state** (applied/inactive) with one-click
revert, and applied ops are re-applied on every boot via Homebrew `init.d`
hooks. Plus an **interactive root shell console** for anything the buttons
don't cover.

### Glasshouse — the full TV suite, one click away

[Glasshouse](https://github.com/rorygallagher2024/glasshouse) (MIT) is a
server that runs on the rooted TV itself: a live web dashboard with privacy
controls, debloating, a replacement home screen, screensavers, IPTV and Home
Assistant. ForgeWebOS installs it from the upstream release with one button —
the IPK is pushed over the root shell as a base64 bundle, no network setup —
and embeds its dashboard right in the app (or opens it in a browser at
`http://<tv-ip>:8080`). ForgeWebOS roots the TV; Glasshouse runs it.

### Other niceties

- Encrypted pairing key storage (`safeStorage`), settings persist across launches
- In-app updater: checks GitHub releases, downloads and installs (macOS zip flow for unsigned builds, electron-updater on win/linux)
- Ember/dark UI matching the ForgeWebOS icon

## Platform support

- macOS (Apple Silicon) — primary dev target
- Windows / Linux — CI builds via the release workflow
- Root path tested on webOS 4.10.2 (43UM7100, fw 05.40.97); SSAP features
  should work on webOS 2.x–6.x

## Dev

```bash
npm install
npm run dev            # vite on :5175
npm run electron:dev   # build electron + open app (dev binary, generic icon)
npm run electron:build # packaged installers (electron-builder, real icon)
```

Requires Node 20+. Packaged builds land in `release/` (`.dmg` + `-mac.zip`
on macOS). Launch the packaged `.app` directly — on macOS the first run may
need *right-click → Open* (unsigned build).

## Release

`.github/workflows/release.yml` builds installers for macOS/Windows/Linux
and publishes a GitHub release when a `v*` tag is pushed:

1. Bump `version` in `package.json`
2. Prepend a `## X.Y.Z` entry in `CHANGELOG.md`
3. Commit, tag `vX.Y.Z`, push — CI does the rest; older builds see the
   in-app update banner automatically

## License & credits

- ForgeWebOS: GPL-3.0
- [SlopBro](https://github.com/throwaway96/slopbro) payload files under
  `payload/slopbro/` are AGPL-3.0 — © throwaway96, see `payload/slopbro/COPYING`
- [Glasshouse](https://github.com/rorygallagher2024/glasshouse) (MIT) — © rorygallagher2024 —
  installed from its upstream release IPK; the telnet bundle install follows upstream's
  `deploy.sh`. Domain and service lists for the privacy ops draw on its research
- Thanks to [webosbrew](https://rootmy.tv) (RootMy.TV crew) for the exploit
  research, Homebrew Channel, and the ecosystem that makes this possible
