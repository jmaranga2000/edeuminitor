import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import https, { type RequestOptions } from "node:https";
import ipaddr from "ipaddr.js";

export async function publicHttpsEndpoint(value: string): Promise<{ url: URL; address: string; family: number }> {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.hash || url.search || (url.port && url.port !== "443")) {
    throw new Error("Webhook endpoints must be HTTPS URLs on port 443 without credentials, query, or fragment.");
  }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!hostname || isIP(hostname) !== 0 || hostname === "localhost" || !hostname.includes(".")) {
    throw new Error("Webhook endpoints must use a public DNS hostname.");
  }
  const resolved = await dnsLookup(hostname, { all: true, verbatim: true });
  if (!resolved.length) throw new Error("Webhook hostname did not resolve.");
  const addresses = resolved.map((entry) => {
    const parsed = ipaddr.process(entry.address);
    if (parsed.range() !== "unicast") throw new Error("Webhook hostname resolves to a non-public address.");
    return { address: entry.address, family: entry.family };
  });
  return { url, ...addresses[0]! };
}

export async function requestPinnedChallenge(endpoint: { url: URL; address: string; family: number }, challenge: string): Promise<boolean> {
  const url = new URL(endpoint.url);
  url.searchParams.set("edumonitor_challenge", challenge);
  const pinnedLookup = ((_hostname: string, _options: unknown, callback: (error: NodeJS.ErrnoException | null, address: string, family: number) => void) => {
    callback(null, endpoint.address, endpoint.family);
  }) as unknown as NonNullable<RequestOptions["lookup"]>;
  return await new Promise<boolean>((resolve) => {
    let complete = false;
    const finish = (value: boolean) => { if (!complete) { complete = true; resolve(value); } };
    const request = https.request(url, {
      method: "GET",
      servername: url.hostname,
      lookup: pinnedLookup,
      rejectUnauthorized: true,
      timeout: 5000,
      headers: { accept: "text/plain", "user-agent": "EduMonitor-Webhook-Verification/1.0" },
    }, (response) => {
      if (response.statusCode !== 200) { response.resume(); finish(false); return; }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > 4096) { request.destroy(); finish(false); return; }
        chunks.push(chunk);
      });
      response.on("end", () => finish(Buffer.concat(chunks).toString("utf8") === challenge));
      response.on("error", () => finish(false));
    });
    request.on("timeout", () => request.destroy(new Error("Webhook challenge timed out.")));
    request.on("error", () => finish(false));
    request.end();
  });
}

