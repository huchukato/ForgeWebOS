import dgram from "dgram";
import http from "http";
import net from "net";
import type { DiscoveredTv } from "../src/shared/types.js";

const SSDP_ADDR = "239.255.255.250";
const SSDP_PORT = 1900;

// LG TVs answer M-SEARCH as MediaRenderer; the description XML carries the
// friendly name and model. LG exposes its webOS second-screen WS on :3000.
export function discoverTvs(timeoutMs = 4000): Promise<DiscoveredTv[]> {
  return new Promise((resolve) => {
    const found = new Map<string, DiscoveredTv>();
    const sock = dgram.createSocket({ type: "udp4", reuseAddr: true });
    const query = Buffer.from(
      "M-SEARCH * HTTP/1.1\r\n" +
        `HOST: ${SSDP_ADDR}:${SSDP_PORT}\r\n` +
        'MAN: "ssdp:discover"\r\n' +
        "MX: 3\r\n" +
        "ST: urn:schemas-upnp-org:device:MediaRenderer:1\r\n" +
        "USER-AGENT: ForgeWebOS/0.1 UPnP/1.0\r\n\r\n",
    );

    const done = () => {
      try { sock.close(); } catch {}
      resolve([...found.values()]);
    };

    sock.on("message", (msg, rinfo) => {
      const text = msg.toString();
      const loc = /LOCATION:\s*(\S+)/i.exec(text)?.[1];
      if (!loc) return;
      if (!found.has(rinfo.address)) found.set(rinfo.address, { host: rinfo.address });
      fetchDescription(loc, found.get(rinfo.address)!).catch(() => {});
    });

    sock.on("error", done);
    sock.bind(() => {
      sock.setBroadcast(true);
      sock.send(query, 0, query.length, SSDP_PORT, SSDP_ADDR, (e) => { if (e) done(); });
      setTimeout(() => {
        try { sock.send(query, 0, query.length, SSDP_PORT, SSDP_ADDR, () => {}); } catch {}
      }, 800);
      setTimeout(done, timeoutMs);
    });
  });
}

function fetchDescription(url: string, tv: DiscoveredTv): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: 3000 }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => {
        tv.friendlyName = /<friendlyName>([^<]+)/.exec(body)?.[1];
        tv.modelName = /<modelName>([^<]+)/.exec(body)?.[1];
        resolve();
      });
    });
    req.on("error", reject);
    req.on("timeout", () => { req.destroy(); reject(new Error("timeout")); });
  });
}

export function probePort(host: string, port: number, timeoutMs = 1500): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.connect({ host, port, timeout: timeoutMs });
    s.once("connect", () => { s.destroy(); resolve(true); });
    s.once("timeout", () => { s.destroy(); resolve(false); });
    s.once("error", () => resolve(false));
  });
}
