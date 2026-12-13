# ForgeWebOS

Desktop manager for LG webOS TVs — remote control, app management, privacy
controls and root toolkit in one Electron app.

## Features

**Works on any webOS TV (no root needed)** — over the SSAP/second-screen
protocol:

- TV discovery on the LAN (SSDP) + one-time pairing
- Remote pad: arrows, OK, back/home/exit, volume, channels, media keys
- App list with launch, volume slider, input switcher, on-TV toasts
- Power off, foreground-app tracking

**Rooted TVs** (faultmanager → Homebrew Channel) unlock the vetro-style
toolkit over SSH:

- ACR (Live Plus) kill-switch, LG ad-domain blocking, firmware-update block
- Debloat + raw SSH console

## Dev

```bash
npm install
npm run dev            # vite on :5175
npm run electron:dev   # build electron + open app
npm run electron:build # packaged installers (electron-builder)
```

Requires Node 20+.
