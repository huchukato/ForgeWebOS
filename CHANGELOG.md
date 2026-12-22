# Changelog

## 0.2.1

- **Toolchain refresh** — Vite 8 (Rolldown) + @vitejs/plugin-react 6, Electron 45.8.2, ws 8.23.4, lucide-react 1.95; clears the open Vite 5 advisories

## 0.2.0

- **Glasshouse integration** — install the [Glasshouse](https://github.com/rorygallagher2024/glasshouse) server (MIT) on the rooted TV from its upstream release IPK, pushed over the root shell as a base64 bundle; embedded dashboard webview with reload, status (installed/running/version) and uninstall
- **Privacy ops rework** — live "applied/inactive" state per op with one-click revert; ops persist across TV reboots via Homebrew `init.d` boot hooks; hosts-level ops rebuilt on a state dir (`hostsctl`) instead of appending, so no duplicate lines ever pile up
- New op: **Stop content & diagnostics daemons** (contentminer + rdxd bind-mounts)
- HbbTV ops merged into one card with an ads-only / kill-all dropdown
- **TV info** — model, webOS version and serial now read via the root shell (nyx + SW information), shown on the dashboard and header
- **Remote** — input switching via input apps (HDMI, Live TV, AV…), INFO / GUIDE / quick-settings bar; removed the pointer touchpad that could wedge the TV's input stack
- Pairing key moved to local settings — pairing survives app reinstalls and updates
- Telnet hardening: automatic reconnect after TV reboots, warm-up handshake, heredoc-safe command framing, per-call timeouts
- Logo-matched blue-slate palette across the UI, new simplified icons readable at 16–64 px

## 0.1.0

- Initial release
- SSDP network discovery + SSAP pairing with full permission manifest
- Remote control panel: navigation pad, volume/channel, media keys, inputs
- App grid: launch/close installed apps, system info, toasts, power
- One-click rooting via the bundled SlopBro exploit — no Developer Mode needed (webOS ≤ 4.x)
- Root channel auto-detection over SSH (:22) or telnet (:23)
- Privacy & Root ops verified live on webOS 4.10: telemetry kill, Live Plus off, firmware-update and LG-ad domain blocks via bind-mounts, HbbTV ad overlays (ads-only or full kill)
- Interactive root shell console
- In-app updater (GitHub releases) and multi-platform release workflow
