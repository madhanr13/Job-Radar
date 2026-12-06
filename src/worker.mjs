import assets from "./assets.mjs";
import { getFeed } from "./feed.mjs";
import registry from "./registry.mjs";
import { requestJSON } from "./providers.mjs";
import { jobDetails } from "./details.mjs";
import { skillsIn } from "./catalog.mjs";

// Greenhouse's board summary omits the description. Fetch only the selected
// catalog job, coalescing concurrent opens and caching short excerpts.
const detailCache = new Map();
async function detailsFor(job) {
  const source = registry.find((s) => s.id === job.employerId);
  const base = {
    sections: job.details,
    skills: job.skills,
    careers: source?.provider === "remotive" ? null : source?.careers,
  };
  if (job.details || job.provider !== "greenhouse") return base;
  const cached = detailCache.get(job.id);
  if (cached?.until > Date.now() && cached.verified === job.verified)
    return cached.result;
  const item = { until: Date.now() + 86400000, verified: job.verified };
  item.result = (async () => {
    try {
      const raw = await requestJSON(
        `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(source.board)}/jobs/${encodeURIComponent(job.postingId)}`,
        "greenhouse",
      );
      if (String(raw.id) !== job.postingId || !raw.content)
        throw Error("No posting details");
      return {
        ...base,
        sections: jobDetails(raw.content, job.company),
        skills: skillsIn(job.title + " " + raw.content),
      };
    } catch {
      item.until = Date.now() + 15 * 60000;
      return { ...base, unavailable: true };
    }
  })();
  if (detailCache.size >= 500)
    detailCache.delete(detailCache.keys().next().value);
  detailCache.set(job.id, item);
  return item.result;
}
const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
};
function response(body, type = "application/json", status = 200) {
  return new Response(
    type === "application/json" ? JSON.stringify(body) : body,
    { status, headers: { ...headers, "Content-Type": type } },
  );
}
// This module deliberately has no import, storage key or route for private data.
export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname;
    if (req.method !== "GET")
      return response({ error: "Read-only catalog" }, "application/json", 405);
    const types = {
      "/": "text/html",
      "/app.js": "application/javascript",
      "/style.css": "text/css",
    };
    if (Object.hasOwn(assets, path))
      return response(assets[path], types[path] + "; charset=utf-8");
    if (path.startsWith("/logos/")) {
      const employer = registry.find(
        (s) => s.id === path.slice(7) && s.enabled,
      );
      const image = employer && (await env.logo?.(employer));
      return image
        ? new Response(image, {
            headers: {
              ...headers,
              "Content-Type": "image/png",
              "Cache-Control": "public,max-age=86400",
            },
          })
        : response({}, "application/json", 404);
    }
    if (!["/api/jobs", "/api/health", "/api/job-details"].includes(path))
      return response({ error: "Not found" }, "application/json", 404);
    try {
      const { jobs, ...health } = await getFeed(env);
      if (path === "/api/job-details") {
        const id = new URL(req.url).searchParams.get("id"),
          job = jobs.find((j) => j.id === id);
        return job
          ? response(await detailsFor(job))
          : response(
              { error: "Listing not in catalog" },
              "application/json",
              404,
            );
      }
      if (path === "/api/health") return response(health);
      return response({
        ...health,
        jobs: jobs.map(({ details, ...summary }) => summary),
        logos: registry.filter((s) => s.logo?.url).map((s) => s.id),
      });
    } catch {
      return response(
        { error: "Catalog unavailable" },
        "application/json",
        503,
      );
    }
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(getFeed(env));
  },
};
