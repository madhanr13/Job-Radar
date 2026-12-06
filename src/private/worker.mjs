import assets from "./assets.mjs";
import { getFeed } from "./feed.mjs";
import { readCurated, updateCurated, combineFeeds } from "./curated.mjs";

const respond = (body, type = "application/json", status = 200) =>
  new Response(type === "application/json" ? JSON.stringify(body) : body, {
    status,
    headers: {
      "Content-Type": type,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy":
        "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self' https://chatgpt.com https://*.chatgpt.com",
    },
  });
export default {
  async fetch(req, env = {}) {
    const { pathname } = new URL(req.url);
    if (
      req.method === "POST" &&
      pathname === "/api/jobs/refresh" &&
      !env.LOCAL
    ) {
      if (!env.BUCKET)
        return respond(
          { error: "Storage unavailable" },
          "application/json",
          503,
        );
      if (!req.headers.get("content-type")?.startsWith("application/json"))
        return respond({ error: "JSON required" }, "application/json", 415);
      const body = await req.text();
      if (body.length > 300000)
        return respond({ error: "Payload too large" }, "application/json", 413);
      try {
        return respond(await updateCurated(env.BUCKET, JSON.parse(body)));
      } catch {
        return respond(
          { error: "Could not accept shortlist update" },
          "application/json",
          400,
        );
      }
    }
    if (req.method !== "GET")
      return respond({ error: "Method not allowed" }, "application/json", 405);
    const types = {
      "/": "text/html",
      "/style.css": "text/css",
      "/app.js": "application/javascript",
    };
    if (Object.hasOwn(assets, pathname))
      return respond(assets[pathname], types[pathname] + "; charset=utf-8");
    if (pathname === "/api/jobs") {
      try {
        const curated = env.LOCAL ? null : await readCurated(env.BUCKET);
        let live;
        try {
          live = await getFeed(env);
        } catch (e) {
          if (!curated) throw e;
        }
        return respond(combineFeeds(live, curated));
      } catch {
        return respond(
          { error: "Job sources are unavailable. Please try again shortly." },
          "application/json",
          503,
        );
      }
    }
    return respond({ error: "Not found" }, "application/json", 404);
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(getFeed(env));
  },
};
