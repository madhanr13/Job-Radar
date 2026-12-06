import assert from "node:assert/strict";
import worker from "./dist/server/index.js";
import { SOURCES, normalizeJob, collectFeed, getFeed } from "./src/private/feed.mjs";
import { matchProfile } from "./src/private/matching.mjs";
const now = Date.parse("2026-12-04T08:00:00Z");
const row = {
  title: "Graduate Software Engineer",
  absolute_url: "https://example.com/job",
  location: { name: "Bengaluru" },
  content: "<p>Python &amp; SQL</p>",
  updated_at: "2026-12-04",
};
const normalized = normalizeJob(row, SOURCES[0]);
assert.equal(normalized.level, "Junior / graduate");
assert.equal(normalized.posted, "");
assert.deepEqual(normalized.skills, ["Python", "SQL"]);
assert.equal(
  normalizeJob({ ...row, absolute_url: "javascript:alert(1)" }, SOURCES[0]),
  null,
);
assert.equal(normalizeJob({ ...row, title: "Accountant" }, SOURCES[0]), null);
assert.equal(
  normalizeJob({ ...row, location: { name: "New York" } }, SOURCES[0]),
  null,
);
let calls = 0;
const fetcher = async () => {
  calls++;
  return Response.json({ jobs: [row] });
};
const feed = await collectFeed(null, fetcher, now);
assert.equal(feed.jobs.length, 1, "Duplicate application URLs collapse");
assert.equal(feed.stale, false);
let stored;
const env = {
  BUCKET: {
    get: async () => (stored ? { json: async () => JSON.parse(stored) } : null),
    put: async (_, v) => (stored = v),
  },
};
await getFeed(env, fetcher, now);
const count = calls;
await getFeed(env, fetcher, now + 1000);
assert.equal(calls, count, "Fresh cache avoids upstream calls");
await Promise.all([
  getFeed(env, fetcher, now + 86400001),
  getFeed(env, fetcher, now + 86400001),
]);
assert.equal(calls, count + SOURCES.length, "Daily refresh is coalesced");
const failed = async () => {
  throw Error("offline");
};
const stale = await collectFeed(feed, failed, now + 86400000);
assert.equal(stale.stale, true);
assert.equal(stale.checkedAt, feed.checkedAt);
assert.deepEqual(stale.jobs, feed.jobs);
await assert.rejects(collectFeed(null, failed, now));
const empty = await collectFeed(
  feed,
  async () => Response.json({ jobs: [] }),
  now,
);
assert.equal(
  empty.jobs.length,
  0,
  "Expired listings disappear from successful source snapshots",
);
const retainedSource = SOURCES.find((s) => s.id === feed.jobs[0].sourceId);
const partial = await collectFeed(
  feed,
  async (url) =>
    url === retainedSource.url ? failed() : Response.json({ jobs: [] }),
  now,
);
assert.equal(
  partial.jobs.length,
  1,
  "Failed sources retain their previous listings",
);
assert.equal(partial.stale, true);
const get = (path) =>
  worker.fetch(new Request("https://example.test" + path), env);
assert.match(await (await get("/")).text(), /Job Radar/);
assert.match(await (await get("/app.js")).text(), /shortlisted/);
assert.equal(
  (
    await worker.fetch(
      new Request("https://example.test/api/jobs/refresh", { method: "POST" }),
      { LOCAL: true },
    )
  ).status,
  405,
);
assert.equal((await get("/not-found")).status, 404);
console.log(
  "Passed: source normalization, URL validation, deduplication, daily cache, concurrent refresh, stale fallback, source replacement, routes.",
);

const base = {
  ...normalized,
  title: "Machine Learning Intern",
  city: "Chennai",
  level: "Internship",
};
assert.equal(
  matchProfile(base, "Coursework, research or prior internships welcome")
    .stretch,
  false,
);
assert.equal(
  matchProfile(base, "At least one prior internship in engineering").stretch,
  true,
);
assert.equal(
  matchProfile(base, "We are hiring 2026 and 2027 Graduate Software Engineers")
    .elig,
  "explicit",
);
assert.equal(matchProfile(base, "Budget for 2027. Python").elig, "check");
assert.equal(
  matchProfile(base, "Students graduating in 2027. Python").elig,
  "explicit",
);
assert.equal(matchProfile(base, "Only class of 2026").shortlist, false);
assert.equal(
  matchProfile(base, "3+ years of relevant experience").shortlist,
  false,
);
assert.equal(
  matchProfile(base, "2 years of industry experience").stretch,
  true,
);
assert.equal(
  matchProfile({ ...base, city: "Remote - US" }, "Python").shortlist,
  false,
);
assert.ok(
  matchProfile(base, "Python and FastAPI").fit >
    matchProfile({ ...base, city: "Hyderabad" }, "Python").fit,
);
const records = new Map();
const hosted = {
  BUCKET: {
    get: async (k) =>
      records.has(k) ? { json: async () => JSON.parse(records.get(k)) } : null,
    put: async (k, v) => records.set(k, v),
  },
};
const realFetch = globalThis.fetch;
try {
  globalThis.fetch = fetcher;
  const post = (body) =>
    worker.fetch(
      new Request("https://example.test/api/jobs/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
      hosted,
    );
  const curated = {
    ...base,
    url: "https://example.com/curated",
    company: "Example",
    note: "For the class of 2027. Python.",
  };
  assert.equal((await post({ jobs: [curated] })).status, 200);
  let scheduled;
  await worker.scheduled(null, hosted, { waitUntil: (p) => (scheduled = p) });
  await scheduled;
  const combined = async () =>
    (
      await worker.fetch(new Request("https://example.test/api/jobs"), hosted)
    ).json();
  assert.ok(
    (await combined()).jobs.find((j) => j.url === curated.url && j.shortlist),
  );
  assert.equal((await post({ jobs: [] })).status, 200);
  assert.ok((await combined()).jobs.some((j) => j.url === curated.url));
  await post({ jobs: [], remove: [curated.url] });
  assert.ok(!(await combined()).jobs.some((j) => j.url === curated.url));
} finally {
  globalThis.fetch = realFetch;
}
console.log(
  "Passed: personalized ranking, restriction handling, curated updates, combined hosted reads and scheduled refresh.",
);
