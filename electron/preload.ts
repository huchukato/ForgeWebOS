import { contextBridge, ipcRenderer } from "electron";
import type { Settings } from "../src/shared/types.js";

const tv = {
  discover: () => ipcRenderer.invoke("tv:discover"),
  connect: (host?: string) => ipcRenderer.invoke("tv:connect", host),
  disconnect: () => ipcRenderer.invoke("tv:disconnect"),
  getStatus: () => ipcRenderer.invoke("tv:getStatus"),
  getSettings: () => ipcRenderer.invoke("tv:getSettings"),
  saveSettings: (s: Settings) => ipcRenderer.invoke("tv:saveSettings", s),
  forgetPairing: () => ipcRenderer.invoke("tv:forgetPairing"),
  onStatus: (cb: (s: unknown) => void) => {
    const h = (_e: unknown, s: unknown) => cb(s);
    ipcRenderer.on("tv:status", h);
    return () => ipcRenderer.removeListener("tv:status", h);
  },

  systemInfo: () => ipcRenderer.invoke("tv:systemInfo"),
  launchPoints: () => ipcRenderer.invoke("tv:launchPoints"),
  launch: (id: string) => ipcRenderer.invoke("tv:launch", id),
  close: (id: string) => ipcRenderer.invoke("tv:close", id),
  getVolume: () => ipcRenderer.invoke("tv:getVolume"),
  setVolume: (v: number) => ipcRenderer.invoke("tv:setVolume", v),
  volumeUp: () => ipcRenderer.invoke("tv:volumeUp"),
  volumeDown: () => ipcRenderer.invoke("tv:volumeDown"),
  setMute: (m: boolean) => ipcRenderer.invoke("tv:setMute", m),
  inputs: () => ipcRenderer.invoke("tv:inputs"),
  switchInput: (id: string) => ipcRenderer.invoke("tv:switchInput", id),
  turnOff: () => ipcRenderer.invoke("tv:turnOff"),
  toast: (msg: string) => ipcRenderer.invoke("tv:toast", msg),
  foregroundApp: () => ipcRenderer.invoke("tv:foregroundApp"),
  button: (name: string) => ipcRenderer.invoke("tv:button", name),
  media: (op: "play" | "pause" | "stop") => ipcRenderer.invoke("tv:media", op),
  channelUp: () => ipcRenderer.invoke("tv:channelUp"),
  channelDown: () => ipcRenderer.invoke("tv:channelDown"),

  root: () => ipcRenderer.invoke("tv:root"),
  onRootLog: (cb: (line: string) => void) => {
    const h = (_e: unknown, line: string) => cb(line);
    ipcRenderer.on("tv:rootLog", h);
    return () => ipcRenderer.removeListener("tv:rootLog", h);
  },

  checkForUpdates: () => ipcRenderer.invoke("update:check"),
  downloadUpdate: (zipUrl?: string) => ipcRenderer.invoke("update:download", { zipUrl }),
  installUpdate: (newApp?: string) => ipcRenderer.invoke("update:install", { newApp }),
  onUpdateEvent: (cb: (e: { type: string; percent?: number; error?: string }) => void) => {
    const h = (_e: unknown, e: { type: string; percent?: number; error?: string }) => cb(e);
    ipcRenderer.on("update:event", h);
    return () => ipcRenderer.removeListener("update:event", h);
  },
  openExternal: (url: string) => ipcRenderer.send("update:open", url),

  sshConnect: (user: string, pass: string) => ipcRenderer.invoke("ssh:connect", user, pass),
  probeRoot: () => ipcRenderer.invoke("ssh:probe"),
  ghStatus: () => ipcRenderer.invoke("gh:status"),
  ghInstall: () => ipcRenderer.invoke("gh:install"),
  ghOpen: () => ipcRenderer.invoke("gh:open"),
  ghLatest: () => ipcRenderer.invoke("gh:latest"),
  ghUninstall: () => ipcRenderer.invoke("gh:uninstall"),
  onGhLog: (h: (line: string) => void) => {
    const l = (_e: unknown, line: string) => h(line);
    ipcRenderer.on("tv:ghLog", l);
    return () => ipcRenderer.removeListener("tv:ghLog", l);
  },
  opsApplied: () => ipcRenderer.invoke("ops:applied"),
  opsMark: (id: string, on: boolean) => ipcRenderer.invoke("ops:mark", id, on),
  sshExec: (cmd: string) => ipcRenderer.invoke("ssh:exec", cmd),
};

contextBridge.exposeInMainWorld("forgewebos", tv);
export type ForgeWebOsApi = typeof tv;
