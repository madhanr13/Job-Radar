import { matchProfile } from "./matching.mjs";
// Public feeds only. Greenhouse updated_at is deliberately NOT used as a posting date.
export const SOURCES = [
  {
    id: "enterpret",
    name: "Enterpret",
    url: "https://boards-api.greenhouse.io/v1/boards/enterpret/jobs?content=true",
    type: "greenhouse",
  },
  {
    id: "razorpay",
    name: "Razorpay",
    url: "https://boards-api.greenhouse.io/v1/boards/razorpaysoftwareprivatelimited/jobs?content=true",
    type: "greenhouse",
  },
  {
    id: "stripe",
    name: "Stripe",
    url: "https://boards-api.greenhouse.io/v1/boards/stripe/jobs?content=true",
    type: "greenhouse",
  },
  {
    id: "canonical",
    name: "Canonical",
    url: "https://boards-api.greenhouse.io/v1/boards/canonical/jobs?content=true",
    type: "greenhouse",
  },
  {
    id: "remotive",
    name: "Remotive",
    url: "https://remotive.com/api/remote-jobs?category=software-dev",
    type: "remotive",
  },
];
const KEY = "radar-live-feed-v3.json",
  DAY = 86400000,
  RETRY = 15 * 60000;
const states = new WeakMap();
function text(value) {
  return String(value || "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
export function normalizeJob(row, source) {
  const title = text(row.title),
    description = text(row.content || row.description);
  const city = text(
    source.type === "remotive"
      ? row.candidate_required_location || "Worldwide"
      : row.location?.name,
  );
  if (
    !/software|engineer|developer|data|machine learning|artificial intelligence|devops|qa|quality assurance|\b(SDE|AI|ML)\b/i.test(
      title,
    )
  )
    return null;
  // Keep India openings and home-based roles; geographic restrictions remain visible.
  if (
    source.type === "greenhouse" &&
    !/india|bengaluru|bangalore|chennai|hyderabad|pune|mumbai|delhi|gurugram|noida|remote|home based/i.test(
      city,
    )
  )
    return null;
  let url;
  try {
    url = new URL(row.absolute_url || row.url);
    if (url.protocol !== "https:" || url.username || url.password) return null;
  } catch {
    return null;
  }
  const level = /intern\b|internship/i.test(title)
    ? "Internship"
    : /junior|graduate|entry.level|early.career|new.grad/i.test(title)
      ? "Junior / graduate"
      : /senior|staff|principal|lead|manager|director/i.test(title)
        ? "Experienced"
        : "Not specified";
  const skills = [
    "Python",
    "JavaScript",
    "TypeScript",
    "React",
    "Java",
    "SQL",
    "Go",
    "Rust",
    "C++",
    "AWS",
    "Docker",
    "Kubernetes",
    "TensorFlow",
    "PyTorch",
  ].filter((s) =>
    new RegExp(
      "(^|[^a-z])" + s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([^a-z]|$)",
      "i",
    ).test(title + " " + description),
  );
  const posted =
    source.type === "remotive" &&
    Number.isFinite(Date.parse(row.publication_date))
      ? new Date(row.publication_date).toISOString().slice(0, 10)
      : "";
  const job = {
    url: url.href,
    title: title.slice(0, 150),
    company: text(row.company_name || source.name),
    city: city || "Not specified",
    role: /machine learning|artificial intelligence|\bAI\b|\bML\b/i.test(title)
      ? "AI / ML"
      : /data|analytics/i.test(title)
        ? "Data"
        : "Software",
    level,
    mode:
      source.type === "remotive" || /remote|home based/i.test(city)
        ? "Remote"
        : /hybrid/i.test(city)
          ? "Hybrid"
          : /on.?site/i.test(city + " " + title) ||
              /full.time onsite/i.test(description)
            ? "On-site"
            : "",
    posted,
    deadline: "",
    skills,
    note: description.slice(0, 240) + (description.length > 240 ? "…" : ""),
    source: source.name,
    sourceId: source.id,
  };
  return { ...job, ...matchProfile(job, description) };
}
export async function collectFeed(previous, fetcher = fetch, now = Date.now()) {
  const outcomes = await Promise.all(
    SOURCES.map(async (source) => {
      try {
        const response = await fetcher(source.url, {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(20000),
        });
        if (!response.ok) throw Error("HTTP " + response.status);
        const body = await response.json();
        if (
          !Array.isArray(body.jobs) ||
          body.jobs.some((j) => !j || typeof j.title !== "string")
        )
          throw Error("Invalid source response");
        return {
          source,
          jobs: body.jobs.map((j) => normalizeJob(j, source)).filter(Boolean),
          ok: true,
        };
      } catch {
        return {
          source,
          jobs: (previous?.jobs || []).filter((j) => j.sourceId === source.id),
          ok: false,
        };
      }
    }),
  );
  const successful = outcomes.filter((o) => o.ok);
  if (!successful.length && !previous) throw Error("All sources failed");
  const sources = outcomes.map((o) => ({
    name: o.source.name,
    id: o.source.id,
    ok: o.ok,
    count: o.jobs.length,
    checkedAt: o.ok
      ? new Date(now).toISOString()
      : previous?.sources?.find((s) => s.id === o.source.id)?.checkedAt || null,
  }));
  const jobs = [
    ...new Map(outcomes.flatMap((o) => o.jobs).map((j) => [j.url, j])).values(),
  ];
  return {
    jobs,
    sources,
    checkedAt: successful.length
      ? new Date(now).toISOString()
      : previous.checkedAt,
    attemptedAt: new Date(now).toISOString(),
    stale: successful.length !== SOURCES.length,
  };
}
export async function getFeed(env, fetcher = fetch, now = Date.now()) {
  let state = states.get(env);
  if (!state) {
    state = { cache: null, pending: null };
    states.set(env, state);
  }
  if (state.pending) return state.pending;
  state.pending = (async () => {
    if (!state.cache && env.BUCKET) {
      const stored = await env.BUCKET.get(KEY);
      if (stored) state.cache = await stored.json();
      // Old snapshots have no full eligibility evidence. Preserve them in All
      // jobs during an outage, but only shortlist freshly classified listings.
      if (
        !state.cache ||
        state.cache.sources?.some((s) => !s.ok && !s.checkedAt)
      ) {
        const legacy = await env.BUCKET.get("radar-live-feed-v2.json");
        if (legacy) {
          const previous = await legacy.json();
          const missing = new Set(
            state.cache?.sources
              .filter((s) => !s.ok && !s.checkedAt)
              .map((s) => s.id) || previous.sources.map((s) => s.id),
          );
          const rows = previous.jobs
            .filter((j) => missing.has(j.sourceId))
            .map((j) => ({ ...j, elig: "check", fit: 0, shortlist: false }));
          if (!state.cache)
            state.cache = {
              ...previous,
              jobs: [],
              attemptedAt: "1970-01-01T00:00:00Z",
              stale: true,
            };
          state.cache.jobs.push(...rows);
          state.cache.sources = state.cache.sources.map((s) =>
            missing.has(s.id)
              ? {
                  ...s,
                  ok: false,
                  checkedAt:
                    previous.sources.find((p) => p.id === s.id)?.checkedAt ||
                    null,
                }
              : s,
          );
        }
      }
    }
    const old = state.cache;
    if (
      old &&
      now - Date.parse(old.attemptedAt || old.checkedAt) <
        (old.stale ? RETRY : DAY)
    )
      return old;
    if (state.failedAt && now - state.failedAt < RETRY)
      throw Error("Retry later");
    let next;
    try {
      next = await collectFeed(old, fetcher, now);
    } catch (e) {
      state.failedAt = now;
      throw e;
    }
    state.cache = next;
    if (env.BUCKET)
      await env.BUCKET.put(KEY, JSON.stringify(next), {
        httpMetadata: { contentType: "application/json" },
      });
    return next;
  })();
  try {
    return await state.pending;
  } finally {
    state.pending = null;
  }
}
