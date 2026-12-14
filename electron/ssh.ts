import { Client } from "ssh2";

// Rooted-webOS channel. The Homebrew/dev-mode SSH server on the TV accepts
// user "root" (default password "alpine") or the devmode "prisoner" account.
export class TvSsh {
  private conn: Client | null = null;

  connect(host: string, username: string, password: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const conn = new Client();
      conn
        .once("ready", () => { this.conn = conn; resolve(); })
        .once("error", (e) => { this.conn = null; reject(e); })
        .connect({
          host,
          port: 22,
          username,
          password,
          readyTimeout: 10000,
          algorithms: {
            // Old LG dropbear builds only speak legacy kex/ciphers.
            kex: [
              "diffie-hellman-group14-sha1",
              "diffie-hellman-group14-sha256",
              "diffie-hellman-group16-sha512",
              "ecdh-sha2-nistp256",
              "curve25519-sha256",
            ],
            serverHostKey: ["ssh-rsa", "ssh-ed25519", "ecdsa-sha2-nistp256"],
          },
        } as Parameters<Client["connect"]>[0]);
    });
  }

  exec(cmd: string, _timeoutMs = 30000): Promise<{ code: number; stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
      if (!this.conn) return reject(new Error("ssh not connected"));
      this.conn.exec(cmd, (err, stream) => {
        if (err) return reject(err);
        let stdout = "", stderr = "";
        stream
          .on("data", (d: Buffer) => (stdout += d))
          .stderr.on("data", (d: Buffer) => (stderr += d));
        stream.on("close", (code: number) => resolve({ code: code ?? 0, stdout, stderr }));
      });
    });
  }

  disconnect(): void {
    this.conn?.end();
    this.conn = null;
  }
}
