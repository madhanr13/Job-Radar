import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";
import catalogWorker from "../dist/catalog/index.js";
import { readBoard } from "../src/providers.mjs";
import { normalize, deduplicate, coverage } from "../src/catalog.mjs";
import { refreshSource, summarize, nextNoon } from "../src/feed.mjs";
import { jobDetails } from "../src/details.mjs";
import { discoveryOrder, experienceFrom } from "../src/discovery.mjs";
import { indianLocations } from "../src/locations.mjs";
import { validPNG, logoResolver } from "../scripts/logos.mjs";
import registry from "../src/registry.mjs";
const s = {
  id: "example",
  name: "Example",
  domain: "example.com",
  board: "example",
  provider: "greenhouse",
};
const stamp = "2026-01-12T00:00:00Z",
  now = Date.parse(stamp),
  day = 86400000;
const row = {
  key: "1",
  title: "Senior Software Engineer",
  url: "https://example.com/jobs/1?utm_source=test",
  raw: ["Bangalore, India; London"],
};
test("Noon IST is due even after a late catch-up on the preceding day", async () => {
  const noon = Date.parse("2026-12-07T06:30:00Z");
  assert.equal(nextNoon(noon - 1), noon);
  assert.equal(nextNoon(noon), noon + day);
  const old = {
    ok: true,
    checkedAt: "2026-12-06T14:00:00Z",
    nextCheck: noon + 10000,
    jobs: [],
  };
  assert.equal(
    await refreshSource(s, old, () => assert.fail("early refresh"), noon - 1),
    old,
  );
  assert.equal(
    (await refreshSource(s, old, async () => [], noon)).nextCheck,
    noon + day,
  );
});
test("Detail excerpts separate employer sections and retain unknowns", () => {
  const d = jobDetails(
    "<h2>About Example</h2><p>We build accounting software.</p><h2>Requirements</h2><li>Experience developing SQL queries.</li>",
    "Example",
    [
      {
        text: "Preferred qualifications",
        content: "<li>Experience with AWS services.</li>",
      },
    ],
  );
  assert.deepEqual(d.company, ["We build accounting software."]);
  assert.deepEqual(d.requirements, ["Experience developing SQL queries."]);
  assert.deepEqual(d.qualifications, ["Experience with AWS services."]);
  assert.deepEqual(d.responsibilities, []);
});
test("Greenhouse completeness, posting dates and category normalization", async () => {
  const raw = {
    id: 1,
    title: row.title,
    location: { name: row.raw[0] },
    absolute_url: row.url,
    updated_at: stamp,
  };
  const [mapped] = await readBoard(s, async () => ({
    jobs: [raw],
    meta: { total: 1 },
  }));
  const j = normalize(mapped, s, stamp);
  assert.equal(j.posted, "");
  assert.equal(j.url, "https://example.com/jobs/1");
  assert.equal(j.level, "Senior");
  assert.deepEqual(
    j.places.map((p) => p.city),
    ["Bengaluru"],
  );
  await assert.rejects(
    readBoard(s, async () => ({ jobs: [raw], meta: { total: 2 } })),
    /Incomplete/,
  );
  assert.equal(
    normalize(
      { ...row, title: "Product Design Expression of Interest Form" },
      s,
      stamp,
    ),
    null,
  );
});
test("Lever pages complete before publication; repeated pages are rejected", async () => {
  const page = Array.from({ length: 100 }, (_, id) => ({
    id: String(id),
    text: row.title,
    hostedUrl: `https://jobs.lever.co/example/${id}`,
    categories: { location: "Pune" },
    workplaceType: "hybrid",
  }));
  const source = { ...s, provider: "lever" };
  const rows = await readBoard(source, async (url) =>
    url.includes("skip=100") ? [] : page,
  );
  assert.equal(rows.length, 100);
  assert.equal(normalize(rows[0], source, stamp).mode, "Hybrid");
  await assert.rejects(
    readBoard(source, async () => page),
    /Overlapping/,
  );
});
test("Ashby listed and secondary locations; Remotive never becomes an employer record", async () => {
  const [j] = await readBoard({ ...s, provider: "ashby" }, async () => ({
    jobs: [
      { isListed: false },
      {
        title: "Product Designer",
        jobUrl: "https://jobs.ashbyhq.com/example/id",
        location: "Nairobi",
        secondaryLocations: [{ location: "Chennai" }],
        workplaceType: "Remote",
        publishedAt: stamp,
      },
    ],
  }));
  const job = normalize(j, { ...s, provider: "ashby" }, stamp);
  assert.equal(job.remote, "India listed");
  assert.equal(job.location, "Chennai, India");
  assert.equal(job.posted, new Date(stamp).toISOString());
  const rem = registry.find((e) => e.provider === "remotive");
  const [r] = await readBoard(rem, async () => ({
    jobs: [
      {
        id: 2,
        title: "Backend Engineer",
        company_name: "Example",
        url: "https://remotive.com/example",
        candidate_required_location: "India",
      },
    ],
  }));
  assert.equal(coverage([normalize(r, rem, stamp)]).activeEmployers, 0);
});
test("Normalization discards unsupported locations before writing a snapshot", () => {
  for (const place of [
    "Home based - Worldwide",
    "Unspecified",
    "Remote",
    "APAC",
    "UTC+2 only",
    "Worldwide except India",
    "Hyderabad, Pakistan",
  ]) {
    assert.equal(
      normalize({ ...row, mode: "Remote", raw: [place] }, s, stamp),
      null,
    );
  }
  assert.deepEqual(indianLocations(["Delhi"], "US"), []);
  assert.equal(
    indianLocations(["Remote"], "IN", "Gurgaon")[0].city,
    "Gurugram",
  );
  assert.deepEqual(
    indianLocations(["London", "Mysore"], "GB").map((p) => p.city),
    ["Mysuru"],
  );
});
test("Explicit early-career roles lead the feed; recency breaks ties within each group", () => {
  const titles = [
    "Senior Software Engineer",
    "SDE I",
    "Software Engineering Intern",
    "Associate Software Engineer",
    "Software Engineer II",
  ];
  const jobs = titles.map((title, index) =>
    normalize(
      {
        ...row,
        title,
        key: index + 1,
        url: `https://example.com/jobs/${index}`,
        posted: `2026-01-0${5 - index}`,
      },
      s,
      stamp,
    ),
  );
  assert.equal(jobs[1].level, "Entry-level");
  assert.equal(jobs[3].level, "Entry-level");
  assert.equal(jobs[4].level, "Mid-level");
  const feed = summarize([{ id: s.id, ok: true, checkedAt: stamp, jobs }], now);
  assert.deepEqual(
    feed.jobs.map((j) => j.title),
    [titles[1], titles[2], titles[3], titles[4], titles[0]],
  );
});
test("Experience evidence and employer rotation determine discovery order", () => {
  assert.equal(experienceFrom("We have 20 years in business"), null);
  assert.equal(
    experienceFrom("0–2 years of professional experience").minimum,
    0,
  );
  assert.equal(
    experienceFrom(
      "1 year of Python experience; 5+ years of industry experience",
    ).minimum,
    5,
  );
  const make = (id, company, level, description) => ({
    id,
    company,
    level,
    posted: stamp,
    experience: experienceFrom(description),
  });
  const ordered = discoveryOrder([
    make("1", "A", "Not stated", "1+ year of professional experience"),
    make("2", "A", "Not stated", "0–2 years of work experience"),
    make("3", "B", "Not stated", "No experience required"),
    make("4", "C", "Internship", ""),
    make("5", "D", "Entry-level", "2+ years of industry experience"),
  ]);
  assert.deepEqual(
    ordered.map((j) => j.id),
    ["1", "3", "2", "4", "5"],
  );
  assert.deepEqual(
    ordered.map((j) => j.earlyCareerPick),
    [true, true, true, true, false],
  );
});
test("Last good snapshot survives malformed source, backoff and deadline; first-seen survives refresh", async () => {
  const first = await refreshSource(s, null, async () => [row], now);
  const bad = await refreshSource(
    s,
    first,
    async () => [{ key: 2 }],
    now + day,
  );
  assert.equal(bad.ok, false);
  assert.equal(bad.checkedAt, first.checkedAt);
  assert.deepEqual(bad.jobs, first.jobs);
  const cached = await refreshSource(
    s,
    bad,
    () => assert.fail("unexpected retry"),
    now + day + 1,
  );
  assert.equal(cached, bad);
  const changed = await refreshSource(
    s,
    bad,
    async () => [{ ...row, url: "https://example.com/jobs/new" }],
    now + day * 2,
  );
  assert.equal(changed.jobs[0].id, first.jobs[0].id);
  assert.equal(changed.jobs[0].added, first.jobs[0].added);
  const expired = summarize(
    [{ ...first, jobs: [{ ...first.jobs[0], deadline: stamp }] }],
    now + 1,
  );
  assert.equal(expired.jobs.length, 0);
  const empty = await refreshSource(s, first, async () => [], now + day);
  assert.equal(empty.jobs.length, 0);
  assert.equal(summarize([bad]).coverage.activeEmployers, 0);
});
test("Duplicate URLs/IDs collapse, separate requisitions remain distinct", () => {
  const job = normalize(row, s, stamp),
    distinct = { ...job, id: "example:2", url: "https://example.com/jobs/2" };
  assert.equal(
    deduplicate([job, { ...job, id: "different" }, distinct]).length,
    2,
  );
  assert.equal(coverage([job]).regions["Asia-Pacific"].jobs, 1);
  const requisition = { ...job, requisitionId: "ENG-42" };
  assert.equal(
    deduplicate([requisition, { ...distinct, requisitionId: "ENG-42" }]).length,
    1,
  );
  assert.equal(
    deduplicate([
      requisition,
      { ...distinct, url: job.url, requisitionId: "ENG-43" },
    ]).length,
    2,
  );
});
test("India scope applies to cached boards before grouping, counts and original links", () => {
  const posting = (key, raw, country = "") =>
    normalize(
      {
        ...row,
        key,
        raw,
        country,
        mode: "Remote",
        requisition: "REQ-44",
        url: `https://example.com/jobs/${key}`,
      },
      s,
      stamp,
    );
  const board = {
    id: s.id,
    ok: true,
    checkedAt: stamp,
    jobs: [
      // A real pre-India snapshot could still contain normalized foreign rows.
      {
        ...posting(1, ["India"]),
        places: [{ code: "US", original: "Seattle", city: "Seattle" }],
      },
      posting(5, ["Remote - India"]),
      posting(6, ["Bangalore", "London"]),
      posting(7, ["Remote"], "IN"),
    ],
  };
  const { jobs, sources, coverage } = summarize([board], now);
  assert.equal(sources[0].count, 3);
  assert.equal(coverage.activeEmployers, 1);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].url, "https://example.com/jobs/5");
  assert.deepEqual(
    jobs[0].alternates.map((a) => a.url),
    ["https://example.com/jobs/6", "https://example.com/jobs/7"],
  );
  assert.ok(jobs[0].places.every((p) => p.code === "IN"));
  assert.ok(!jobs[0].location.includes("London"));
  assert.equal(summarize([{ ...board, ok: false }], now).jobs.length, 1);
});
test("Catalog routes cannot read curator storage or accept writes", async () => {
  const allowed = new Set(registry.map((e) => `global-v2-${e.id}.json`));
  const env = {
    BUCKET: {
      get: async (k) => {
        assert.ok(allowed.has(k));
        return {
          json: async () => ({
            id: k,
            ok: true,
            nextCheck: Date.now() + day,
            checkedAt: new Date().toISOString(),
            jobs: [],
          }),
        };
      },
    },
  };
  const request = (p, method = "GET") =>
    catalogWorker.fetch(
      new Request("https://example.test" + p, { method }),
      env,
    );
  assert.equal((await request("/api/jobs/refresh", "POST")).status, 405);
  assert.equal((await request("/api/jobs/refresh")).status, 404);
  for (const p of ["/", "/app.js", "/api/jobs", "/api/health"]) {
    const r = await request(p);
    assert.equal(r.status, 200);
    assert.doesNotMatch(
      await r.text(),
      /SnapSolve|curatedCheckedAt|class of 2027|radar-feed-v1|India-eligible/i,
    );
  }
});
test("Logo fallbacks cache failures and never accept SVG or tiny tracking images", async () => {
  await mkdir(".local", { recursive: true });
  const dir = await mkdtemp(".local/logo-test-");
  try {
    let calls = 0;
    const resolve = logoResolver(
      pathToFileURL(path.resolve(dir) + "/"),
      async () => {
        calls++;
        throw Error("unavailable");
      },
    );
    assert.equal(await resolve(s), null);
    assert.equal(calls, 0);
    const e = { ...s, logo: { url: "https://example.com/brand.png" } };
    assert.equal(await resolve(e), null);
    assert.equal(await resolve(e), null);
    assert.equal(calls, 1);
    assert.equal(validPNG(Buffer.from("<svg/>")), false);
    const tiny = Buffer.alloc(64);
    Buffer.from("89504e470d0a1a0a", "hex").copy(tiny);
    tiny.write("IHDR", 12);
    tiny.writeUInt32BE(1, 16);
    tiny.writeUInt32BE(1, 20);
    assert.equal(validPNG(tiny), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
