import { createServer } from "node:http";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import worker from "./dist/server/index.js";

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("Set PORT to an integer from 1 to 65535.");
const origin = "http://127.0.0.1:" + port;
const directory = new URL("./.local/", import.meta.url);
const env = {
  LOCAL: true,
  BUCKET: {
    async get(key) {
      const filename =
        key === "radar-live-feed-v2.json" ? "live-jobs-v2.json" : key;
      const feed = new URL(filename, directory);
      try {
        const content = await readFile(feed, "utf8");
        return { json: async () => JSON.parse(content) };
      } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
      }
    },
    async put(key, value) {
      await mkdir(directory, { recursive: true });
      const temp = new URL(key + ".tmp", directory);
      await writeFile(temp, value, "utf8");
      await rename(temp, new URL(key, directory));
    },
  },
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
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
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
setInterval(refresh, 60 * 60 * 1000).unref();
