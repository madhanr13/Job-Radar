import { matchProfile } from "./matching.mjs";

// Contract used by the existing private hosted shortlist scheduler.
const KEY = "radar-feed-v1.json";
export async function readCurated(bucket) {
  const stored = await bucket?.get(KEY);
  return stored ? stored.json() : null;
}
function canonicalUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password)
    throw Error("Expected HTTPS listing URL");
  url.hash = "";
  for (const key of [...url.searchParams.keys()])
    if (/^utm_|^source$/i.test(key)) url.searchParams.delete(key);
  return url.href;
}
function normalize(row) {
  const fields = [
    "title",
    "company",
    "city",
    "role",
    "level",
    "note",
    "mode",
    "elig",
  ];
  const job = Object.fromEntries(
    fields.map((k) => [
      k,
      typeof row[k] === "string" ? row[k].trim().slice(0, 800) : "",
    ]),
  );
  if (!job.title || !job.company || !job.city)
    throw Error("Missing job details");
  job.url = canonicalUrl(row.url);
  job.skills = Array.isArray(row.skills)
    ? row.skills.filter((s) => typeof s === "string").slice(0, 20)
    : [];
  for (const k of ["posted", "deadline"])
    job[k] =
      /^\d{4}-\d{2}-\d{2}$/.test(row[k]) && Number.isFinite(Date.parse(row[k]))
        ? row[k]
        : "";
  job.source = job.company;
  job.sourceId = "curated";
  return {
    ...job,
    ...matchProfile(job, job.note + " " + job.skills.join(", ")),
  };
}
export async function updateCurated(bucket, input) {
  if (!Array.isArray(input.jobs) || input.jobs.length > 250)
    throw Error("Invalid jobs");
  const fresh = input.jobs.map(normalize);
  const remove = new Set((input.remove || []).map(canonicalUrl));
  const previous = await readCurated(bucket);
  const jobs = new Map();
  for (const j of [...(previous?.jobs || []), ...fresh]) {
    const url = canonicalUrl(j.url);
    if (!remove.has(url)) jobs.set(url, j);
  }
  const result = {
    jobs: [...jobs.values()],
    checkedAt: new Date().toISOString(),
  };
  await bucket.put(KEY, JSON.stringify(result), {
    httpMetadata: { contentType: "application/json" },
  });
  return { count: result.jobs.length, checkedAt: result.checkedAt };
}
export function combineFeeds(live, curated) {
  const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  const jobs = new Map((live?.jobs || []).map((j) => [canonicalUrl(j.url), j]));
  for (const row of curated?.jobs || []) {
    const job = normalize(row);
    if (job.deadline && job.deadline < today) {
      jobs.delete(job.url);
      continue;
    }
    jobs.set(job.url, job);
  }
  return {
    ...live,
    jobs: [...jobs.values()],
    checkedAt: live?.checkedAt || curated.checkedAt,
    curatedCheckedAt: curated?.checkedAt || null,
    stale: !live || live.stale,
    sources: live?.sources || [],
  };
}
