import WebSocket from "ws";

// SSAP manifest — the standard full-permission manifest used by open clients
// (lgtv2, LGWebOSRemote). PROMPT pairing shows an accept dialog on the TV once,
// then the returned client-key is reused silently.
const MANIFEST = {
  manifestVersion: 1,
  permissions: [
    "LAUNCH", "LAUNCH_WEBAPP", "APP_TO_APP", "CLOSE", "TEST_OPEN", "TEST_PROTECTED",
    "CONTROL_AUDIO", "CONTROL_DISPLAY", "CONTROL_INPUT_JOYSTICK", "CONTROL_INPUT_MEDIA",
    "CONTROL_INPUT_MEDIA_RECORDING", "CONTROL_INPUT_TEXT", "CONTROL_INPUT_TV",
    "CONTROL_MOUSE_AND_KEYBOARD", "CONTROL_POWER", "READ_APP_INSTALLED_LIST",
    "READ_DISPLAY_STATUS", "READ_INSTALLED_APPS", "READ_LGE_SDX", "READ_NOTIFICATIONS",
    "READ_RUNNING_APPS", "READ_TV_CHANNEL_LIST", "READ_TV_CHANNEL_LIST_DIGITAL",
    "WRITE_NOTIFICATION_TOAST", "READ_POWER_STATE", "READ_COUNTRY_INFO",
    "READ_SETTINGS", "CONTROL_TV_SCREEN", "CONTROL_TV_STANBY", "CONTROL_FAVORITE_GROUP",
    "CONTROL_USER_INFO", "CHECK_BLUETOOTH_DEVICE", "CONTROL_BLUETOOTH",
    "CONTROL_TIMER_INFO", "STB_INTERNAL_CONNECTION", "CONTROL_RECORDING",
    "CONTROL_TV_SOFTWARE", "DISABLE_TV_SCREEN", "SECURE_MODE", "INVOKE_NATIVE_APP",
    "CONTROL_TV_CHANNEL", "CONTROL_TV_GROUP", "READ_UPDATE_AVAILABLE",
    "UPDATE_FROM_REMOTE_APP", "READ_LGE_TV_INPUT_EVENTS", "READ_TV_CURRENT_TIME",
    "READ_CHANNEL_INFO", "READ_EXTERNAL_INPUT_STATUS", "CONTROL_INPUT_DEVICE",
    "CONTROL_INPUT_DEVICE_LIST", "CONTROL_USER_SETTINGS", "CONTROL_EPG",
    "CONTROL_CHANNEL_LOCK", "CONTROL_PARENTAL_LOCK", "CONTROL_SCREEN_OFF",
    "CONTROL_SCREEN_ON", "CONTROL_TV_MASTER_VOLUME", "CONTROL_TV_VOLUME",
    "CONTROL_TV_MUTE", "CONTROL_SOURCE_LIST", "CONTROL_INTERNET_SEARCH",
    "CONTROL_INPUT_DEVICES", "CONTROL_AUDIO_DEVICE_LIST",
  ],
};

interface Pending {
  resolve: (v: Record<string, unknown>) => void;
  reject: (e: Error) => void;
  timer?: NodeJS.Timeout;
}

export type LunaEvent =
  | { kind: "state"; state: "connecting" | "pairing" | "connected" | "disconnected" | "error"; error?: string }
  | { kind: "paired"; clientKey: string }
  | { kind: "foreground"; appId: string };

export class LunaClient {
  private ws: WebSocket | null = null;
  private pending = new Map<string, Pending>();
  private seq = 0;
  private onEvent: (e: LunaEvent) => void;
  private inputWs: WebSocket | null = null;
  private subscriptions = new Set<string>();

  clientKey = "";

  constructor(onEvent: (e: LunaEvent) => void) {
    this.onEvent = onEvent;
  }

  connect(host: string, clientKey = ""): void {
    this.disconnect();
    this.clientKey = clientKey;
    this.onEvent({ kind: "state", state: "connecting" });
    const ws = new WebSocket(`ws://${host}:3000`, { handshakeTimeout: 8000 });
    this.ws = ws;

    ws.on("open", () => {
      this.send("register", "register", {
        pairingType: "PROMPT",
        manifest: MANIFEST,
        ...(this.clientKey ? { "client-key": this.clientKey } : {}),
      });
    });

    ws.on("message", (raw) => {
      let msg: { id?: string; type?: string; payload?: Record<string, unknown>; error?: string };
      try { msg = JSON.parse(raw.toString()); } catch { return; }
      const { id, type } = msg;
      const payload = msg.payload ?? {};

      if (type === "response" && id?.startsWith("register") && payload.pairingType) {
        this.onEvent({ kind: "state", state: "pairing" });
        return;
      }

      if (type === "response" || type === "registered" || type === "error") {
        if (type === "registered" && payload["client-key"]) {
          this.clientKey = String(payload["client-key"]);
          this.onEvent({ kind: "paired", clientKey: this.clientKey });
          this.onEvent({ kind: "state", state: "connected" });
          this.subscribe("ssap://com.webos.applicationManager/getForegroundAppInfo");
        }
        const p = id ? this.pending.get(id) : undefined;
        if (p) {
          this.pending.delete(id!);
          if (p.timer) clearTimeout(p.timer);
          if (type === "error" || payload.returnValue === false && payload.errorText) {
            p.reject(new Error(String(msg.error ?? payload.errorText ?? "request failed")));
          } else {
            p.resolve(payload);
          }
        } else if (type === "error" && id?.startsWith("register")) {
          this.onEvent({ kind: "state", state: "error", error: String(msg.error) });
        }
        return;
      }
    });

    ws.on("error", (e) => this.onEvent({ kind: "state", state: "error", error: e.message }));
    ws.on("close", () => {
      this.onEvent({ kind: "state", state: "disconnected" });
      for (const p of this.pending.values()) p.reject(new Error("socket closed"));
      this.pending.clear();
      this.inputWs?.close();
      this.inputWs = null;
    });
  }

  disconnect(): void {
    this.ws?.removeAllListeners();
    this.ws?.close();
    this.ws = null;
  }

  private nextId(prefix: string): string {
    return `${prefix}_${++this.seq}_${Date.now()}`;
  }

  private send(id: string, type: string, payload: Record<string, unknown>, uri?: string): void {
    const msg: Record<string, unknown> = { id, type, payload };
    if (uri) msg.uri = uri;
    this.ws?.send(JSON.stringify(msg));
  }

  request<T extends Record<string, unknown> = Record<string, unknown>>(
    uri: string,
    payload: Record<string, unknown> = {},
    timeoutMs = 15000,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return reject(new Error("not connected"));
      const id = this.nextId("req");
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("request timeout"));
      }, timeoutMs);
      this.pending.set(id, { resolve: resolve as Pending["resolve"], reject, timer });
      this.send(id, "request", payload, uri);
    });
  }

  private subscribe(uri: string, payload: Record<string, unknown> = {}): void {
    const id = this.nextId("sub");
    this.subscriptions.add(id);
    this.send(id, "subscribe", payload, uri);
  }

  // --- Semantic ops ---------------------------------------------------------

  getSystemInfo() {
    return this.request("ssap://system/getSystemInfo");
  }
  getSwInfo() {
    return this.request("ssap://com.webos.service.update/getCurrentSWInformation");
  }
  getLaunchPoints() {
    return this.request<{ launchPoints: Array<Record<string, unknown>> }>(
      "ssap://com.webos.applicationManager/listLaunchPoints",
    );
  }
  launch(appId: string, params: Record<string, unknown> = {}) {
    return this.request("ssap://com.webos.applicationManager/launch", { id: appId, params });
  }
  close(appId: string) {
    return this.request("ssap://launcher/close", { id: appId });
  }
  getVolume() {
    return this.request<{ volumeStatus: Record<string, unknown> }>("ssap://audio/getVolume");
  }
  setVolume(volume: number) {
    return this.request("ssap://audio/setVolume", { volume });
  }
  volumeUp() {
    return this.request("ssap://audio/volumeUp");
  }
  volumeDown() {
    return this.request("ssap://audio/volumeDown");
  }
  setMute(mute: boolean) {
    return this.request("ssap://audio/setMute", { mute });
  }
  getExternalInputList() {
    return this.request<{ devices: Array<Record<string, unknown>> }>("ssap://tv/getExternalInputList");
  }
  switchInput(inputId: string) {
    return this.request("ssap://tv/switchInput", { inputId });
  }
  turnOff() {
    return this.request("ssap://system/turnOff");
  }
  toast(message: string) {
    return this.request("ssap://system.notifications/createToast", { message });
  }
  getForegroundApp() {
    return this.request("ssap://com.webos.applicationManager/getForegroundAppInfo");
  }
  mediaPlay() {
    return this.request("ssap://media.controls/play");
  }
  mediaPause() {
    return this.request("ssap://media.controls/pause");
  }
  mediaStop() {
    return this.request("ssap://media.controls/stop");
  }
  channelUp() {
    return this.request("ssap://tv/channelUp");
  }
  channelDown() {
    return this.request("ssap://tv/channelDown");
  }

  // Remote-button input goes over a dedicated pointer socket.
  private async ensureInput(): Promise<WebSocket> {
    if (!this.inputWs || this.inputWs.readyState !== WebSocket.OPEN) {
      const res = await this.request<{ socketPath: string }>(
        "ssap://com.webos.service.networkinput/getPointerInputSocket",
      );
      this.inputWs = new WebSocket(res.socketPath);
      await new Promise<void>((res, rej) => {
        this.inputWs!.once("open", () => res());
        this.inputWs!.once("error", rej);
      });
    }
    return this.inputWs;
  }

  async sendButton(name: string): Promise<void> {
    (await this.ensureInput()).send(`type:button\nname:${name}\n\n`);
  }

  async mouseMove(dx: number, dy: number): Promise<void> {
    (await this.ensureInput()).send(`type:move\n${dx}\n${dy}\n\n`);
  }

  async mouseClick(): Promise<void> {
    (await this.ensureInput()).send("type:click\n\n");
  }

  async mouseScroll(dx: number, dy: number): Promise<void> {
    (await this.ensureInput()).send(`type:scroll\n${dx}\n${dy}\n\n`);
  }
}
