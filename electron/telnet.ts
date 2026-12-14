import net from "net";

// SlopBro/faultmanager-style roots expose a loginless root shell on telnet :23
// instead of dropbear on :22. Same exec surface as TvSsh.
const IAC = 0xff;

const stripIac = (buf: Buffer): Buffer => {
  const out: number[] = [];
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === IAC) { i += 2; continue; }
    out.push(buf[i]);
  }
  return Buffer.from(out);
};

export class TvTelnet {
  private sock: net.Socket | null = null;

  connect(host: string): Promise<void> {
    this.disconnect();
    return new Promise((resolve, reject) => {
      const sock = net.createConnection({ host, port: 23 });
      const timer = setTimeout(() => { sock.destroy(); reject(new Error("telnet timeout")); }, 8000);
      sock.once("data", () => {
        clearTimeout(timer);
        this.sock = sock;
        this.exec("true").then(() => resolve(), (e) => { this.disconnect(); reject(e); });
      });
      sock.once("error", (e) => { clearTimeout(timer); reject(e); });
    });
  }

  exec(cmd: string, timeoutMs = 30000): Promise<{ code: number; stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
      const sock = this.sock;
      if (!sock) return reject(new Error("telnet not connected"));
      const marker = `__FW${Date.now()}__`;
      let raw = Buffer.alloc(0);
      const timer = setTimeout(() => { cleanup(); this.disconnect(); reject(new Error("exec timeout")); }, timeoutMs);
      const onData = (d: Buffer) => {
        raw = Buffer.concat([raw, stripIac(d)]);
        const m = raw.toString("latin1").match(new RegExp(`${marker}=(\\d+)`));
        if (m) {
          cleanup();
          const lines = raw.toString("utf8").split(/\r?\n/)
            .filter((l) => !l.includes(marker) && !l.trimEnd().endsWith(cmd.trim()));
          resolve({ code: parseInt(m[1], 10), stdout: lines.join("\n").trim(), stderr: "" });
        }
      };
      const onErr = (e?: Error) => { cleanup(); reject(e ?? new Error("telnet closed")); };
      const cleanup = () => {
        clearTimeout(timer);
        sock.off("data", onData); sock.off("error", onErr); sock.off("close", onErr);
      };
      sock.on("data", onData);
      sock.once("error", onErr);
      sock.once("close", onErr);
      sock.write(`${cmd}\necho ${marker}=$?\n`);
    });
  }

  disconnect(): void {
    this.sock?.destroy();
    this.sock = null;
  }
}
