// Use the largest stated minimum: "1 year of Python" should not outrank
// "5 years of engineering experience" on the same posting.
export function experienceFrom(text = "") {
  const clean = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const pattern =
    /\b(\d{1,2}(?:\.\d+)?)\s*(?:(?:[-–—]|to)\s*\d+(?:\.\d+)?)?\+?\s*(?:years?|yrs?)['’]?\s+(?:of\s+)?(?:[\w/-]+\s+){0,5}experience\b/gi;
  let evidence = null;
  if (
    /\bno (?:prior |professional |work )?experience (?:is )?(?:required|necessary)\b/i.test(
      clean,
    )
  )
    evidence = { minimum: 0, text: "No experience required" };
  for (const match of clean.matchAll(pattern)) {
    const minimum = Number(match[1]);
    if (!evidence || minimum > evidence.minimum)
      evidence = { minimum, text: match[0] };
  }
  return evidence;
}

const entryLevels = new Set(["Internship", "Entry-level", "Apprenticeship"]);
const seniorLevels = new Set(["Senior", "Staff / principal", "Management"]);
function priority(job) {
  if (seniorLevels.has(job.level)) return 3;
  if (job.experience && job.experience.minimum < 2) return 0;
  if (!job.experience && entryLevels.has(job.level)) return 1;
  if (job.experience && job.experience.minimum >= 2) return 3;
  return 2;
}

// Within each experience tier, show one opening from each employer before
// showing a second. Within one employer keep the newest posting first.
export function discoveryOrder(jobs) {
  const sorted = [...jobs].sort(
    (a, b) =>
      (b.posted || b.added).localeCompare(a.posted || a.added) ||
      a.id.localeCompare(b.id),
  );
  const seen = new Map();
  return sorted
    .map((job) => {
      const tier = priority(job),
        key = tier + ":" + job.company.trim().toLowerCase();
      const round = seen.get(key) || 0;
      seen.set(key, round + 1);
      return { job, tier, round };
    })
    .sort((a, b) => a.tier - b.tier || a.round - b.round)
    .map(({ job, tier }) => ({ ...job, earlyCareerPick: tier <= 1 }));
}
