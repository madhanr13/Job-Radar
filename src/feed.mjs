import registry from "./registry.mjs";
import { readBoard } from "./providers.mjs";
import { normalize, deduplicate, coverage } from "./catalog.mjs";
import { isIndianPlace, locationLabel } from "./locations.mjs";
import { discoveryOrder, experienceFrom } from "./discovery.mjs";

const DAY = 86400000,
  states = new WeakMap();
const key = (id) => `global-v2-${id}.json`;
// India has no daylight saving transitions. Noon IST is 06:30 UTC.
export function nextNoon(now) {
  const noon = new Date(now);
  noon.setUTCHours(6, 30, 0, 0);
  return noon.getTime() + (noon.getTime() <= now ? DAY : 0);
}
function dueAt(previous) {
  if (!previous) return 0;
  return previous.ok
    ? Math.min(previous.nextCheck, nextNoon(Date.parse(previous.checkedAt)))
    : previous.nextCheck;
}

// Apply this at the publication boundary, including previously cached boards.
// Keep the source's full wording in places.original, but only offer Indian
// locations and links in discovery, saved views, counts and exports.
function indiaPosting(job) {
  const places = job.places.filter(isIndianPlace);
  if (!places.length) return null;
  return {
    ...job,
    places,
    location: locationLabel(places),
    remote: job.mode === "Remote" ? "India listed" : "",
    alternates: [],
  };
}
export async function refreshSource(
  source,
  previous,
  read = readBoard,
  now = Date.now(),
) {
  // Accept old rolling-24-hour snapshots without letting them skip today's noon.
  if (dueAt(previous) > now) return previous;
  const stamp = new Date(now).toISOString();
  try {
    const rows = await read(source);
    const old = new Map(previous?.jobs.map((j) => [j.id, j]) || []);
    // Retain complete source metadata. Group postings into requisitions only
    // for presentation, so a change in the primary URL doesn't lose history.
    const jobs = rows
      .map((row) => normalize(row, source, stamp))
      .filter(Boolean)
      .filter((j) => !j.deadline || Date.parse(j.deadline) >= now);
    for (const j of jobs) j.added = old.get(j.id)?.added || stamp;
    return {
      id: source.id,
      provider: source.provider,
      name: source.name,
      ok: true,
      checkedAt: stamp,
      attemptedAt: stamp,
      nextCheck: nextNoon(now),
      failures: 0,
      jobs,
    };
  } catch (error) {
    const failures = (previous?.failures || 0) + 1;
    const delay = Math.max(
      error.retryAfter || 0,
      Math.min(DAY, 15 * 60000 * 2 ** Math.min(7, failures - 1)),
    );
    return {
      id: source.id,
      provider: source.provider,
      name: source.name,
      ok: false,
      checkedAt: previous?.checkedAt || null,
      attemptedAt: stamp,
      nextCheck: now + delay,
      failures,
      error: error.message,
      jobs: previous?.jobs || [],
    };
  }
}
export function summarize(snapshots, now = Date.now()) {
  const scoped = snapshots.map((s) => ({
    ...s,
    jobs: s.jobs
      .filter((j) => !j.deadline || Date.parse(j.deadline) >= now)
      .map(indiaPosting)
      .filter(Boolean),
  }));
  const jobs = discoveryOrder(
    deduplicate(scoped.flatMap((s) => s.jobs)).map((job) => ({
      ...job,
      experience:
        job.experience ??
        experienceFrom(
          [
            job.title,
            ...(job.details?.requirements || []),
            ...(job.details?.qualifications || []),
          ].join(" "),
        ),
    })),
  );
  const sources = scoped.map(({ jobs, ...s }) => ({
    ...s,
    count: jobs.length,
  }));
  const healthy = new Set(sources.filter((s) => s.ok).map((s) => s.id));
  return {
    jobs,
    sources,
    stale: healthy.size !== sources.length,
    checkedAt:
      sources
        .map((s) => s.checkedAt)
        .filter(Boolean)
        .sort()
        .at(-1) || null,
    coverage: coverage(jobs.filter((j) => healthy.has(j.employerId))),
  };
}
export async function getFeed(env) {
  let state = states.get(env);
  if (!state) {
    state = { snapshots: new Map() };
    states.set(env, state);
  }
  if (state.result && state.nextCheck > Date.now()) return state.result;
  if (state.pending) return state.pending;
  state.pending = (async () => {
    const queue = registry.filter((s) => s.enabled);
    let index = 0;
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (index < queue.length) {
          const s = queue[index++];
          const old =
            (await (await env.BUCKET?.get(key(s.id)))?.json()) ||
            state.snapshots.get(s.id);
          async function refresh(current) {
            const next = await refreshSource(s, current);
            if (current !== next && env.BUCKET)
              await env.BUCKET.put(key(s.id), JSON.stringify(next));
            return next;
          }
          const next =
            dueAt(old) > Date.now()
              ? old
              : env.BUCKET?.withLock
                ? await env.BUCKET.withLock(key(s.id), async () =>
                    refresh(
                      (await (await env.BUCKET.get(key(s.id)))?.json()) || old,
                    ),
                  )
                : await refresh(old);
          state.snapshots.set(s.id, next);
        }
      }),
    );
    state.result = summarize([...state.snapshots.values()]);
    state.nextCheck = Math.min(...[...state.snapshots.values()].map(dueAt));
    return state.result;
  })();
  try {
    return await state.pending;
  } finally {
    state.pending = null;
  }
}
