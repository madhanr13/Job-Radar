import { createServer } from "node:http";
import { fileBucket } from "./scripts/file-bucket.mjs";
import worker from "./dist/catalog/index.js";
import { gzipSync } from "node:zlib";
import { logoResolver } from "./scripts/logos.mjs";

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("Set PORT to an integer from 1 to 65535.");
const origin = "http://127.0.0.1:" + port;
const directory = new URL("./.local/", import.meta.url);
const env = {
  logo: logoResolver(directory),
  BUCKET: fileBucket(directory),
};
createServer(async (incoming, outgoing) => {
  try {
    if (
      ![new URL(origin).host, "localhost:" + port].includes(
        incoming.headers.host,
      )
    ) {
      outgoing.writeHead(421).end();
      return;
    }
    const method = incoming.method || "GET";
    const url = new URL(incoming.url, origin);
    if (url.origin !== origin) {
      outgoing.writeHead(400).end();
      return;
    }
    if (method !== "GET") {
      outgoing.writeHead(405, { Allow: "GET" }).end();
      return;
    }
    const response = await worker.fetch(new Request(url), env);
    const body = Buffer.from(await response.arrayBuffer());
    const compress =
      body.length > 5000 &&
      /\bgzip\b/.test(incoming.headers["accept-encoding"] || "");
    outgoing.writeHead(response.status, {
      ...Object.fromEntries(response.headers),
      ...(compress
        ? { "content-encoding": "gzip", vary: "Accept-Encoding" }
        : {}),
    });
    outgoing.end(compress ? gzipSync(body) : body);
  } catch {
    outgoing.writeHead(500).end("Local server error");
  }
}).listen(port, "127.0.0.1", () =>
  console.log("Job Radar is running at " + origin),
);
const refresh = () =>
  worker.scheduled(null, env, {
    waitUntil: (promise) =>
      promise.catch((error) =>
        console.error("Feed refresh failed:", error.message),
      ),
  });
refresh();
// The independent noon IST job runs scripts/measure.mjs even with this server
// closed. Startup and reads catch up missed runs; do not add another interval.
