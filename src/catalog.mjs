import { indianLocations, locationLabel } from "./locations.mjs";
import { jobDetails } from "./details.mjs";
import { experienceFrom } from "./discovery.mjs";
const categories = [
  ["Cybersecurity", /security|cyber|threat|penetration|cryptograph/i],
  [
    "AI, ML & research",
    /\b(ai|ml|llm|nlp|research|robotics)\b|machine learning|artificial intelligence|computer vision/i,
  ],
  ["Data & analytics", /\bdata\b|analytic|business intelligence/i],
  [
    "Cloud & infrastructure",
    /\b(sre|devops|cloud|infrastructure|platform engineer|site reliability)\b/i,
  ],
  ["QA & testing", /\bQA\b|quality assurance|test engineer|quality engineer/i],
  [
    "Hardware",
    /hardware|firmware|embedded|electrical|mechanical|silicon|avionics|electronics|manufacturing engineer/i,
  ],
  ["Product & design", /\bproduct\b|design|user experience|\bUX\b|\bUI\b/i],
  ["Mobile", /\b(android|ios|mobile)\b/i],
  ["Frontend", /front.end|frontend|web developer/i],
  ["Backend", /back.end|backend/i],
  ["Full-stack", /full.stack/i],
  [
    "Software & systems",
    /software|systems?|engineer|developer|programmer|architect|\b(?:IT|SDE|SWE)\b/i,
  ],
  [
    "Technical operations",
    /technical|solutions|implementation|developer relations|support specialist/i,
  ],
];
const skills = [
  "Python",
  "Java",
  "JavaScript",
  "TypeScript",
  "SQL",
  "React",
  "Go",
  "Rust",
  "Kubernetes",
  "AWS",
  "Azure",
  "Figma",
  "Linux",
  "C++",
  "Swift",
  "Kotlin",
  "TensorFlow",
  "PyTorch",
];
const skillTests = skills.map((s) => [
  s,
  new RegExp("(?:^|[^a-z])" + s.replaceAll("+", "\\+") + "(?:$|[^a-z])", "i"),
]);
export function canonical(value) {
  const u = new URL(value);
  if (u.protocol !== "https:" || u.username || u.password || u.port)
    throw Error("Invalid posting URL");
  u.hash = "";
  for (const k of [...u.searchParams.keys()])
    if (/^utm_|^ref$|^source$/.test(k)) u.searchParams.delete(k);
  return u.href;
}
export function skillsIn(text) {
  return skillTests
    .filter(([, pattern]) => pattern.test(text))
    .map(([name]) => name);
}
export function normalize(row, s, stamp) {
  if (
    !row.key ||
    typeof row.title !== "string" ||
    !row.title.trim() ||
    !row.url
  )
    throw Error("Malformed posting");
  const url = canonical(row.url),
    host = new URL(url).hostname;
  const allowed = [
    "job-boards.greenhouse.io",
    "boards.greenhouse.io",
    "job-boards.eu.greenhouse.io",
    "job-boards.ca.greenhouse.io",
    "jobs.lever.co",
    "jobs.eu.lever.co",
    "jobs.ashbyhq.com",
    s.domain,
    ...(s.postingDomains || []),
  ];
  if (
    !allowed.some(
      (domain) => domain && (host === domain || host.endsWith("." + domain)),
    )
  )
    return null;
  const title = row.title.trim();
  if (
    /expression of interest|talent (?:pool|community|network)|general application|prospect(?:ive)? database|future opportunities/i.test(
      title,
    )
  )
    return null;
  const role =
    categories.find(([, re]) => re.test(title))?.[0] ||
    categories.find(([, re]) => re.test(row.team || ""))?.[0];
  if (!role) return null;
  const places = [
    ...indianLocations(row.raw || [], row.country || "", row.city || ""),
    ...(row.more || []).flatMap((l) =>
      indianLocations(
        [l.location],
        l.address?.addressCountry || "",
        l.address?.addressLocality || "",
      ),
    ),
  ];
  if (!places.length) return null;
  const modeText =
    row.mode && row.mode !== "unspecified"
      ? row.mode
      : places.map((p) => p.original).join("; ");
  const mode = /hybrid/i.test(modeText)
    ? "Hybrid"
    : /remote|home.based/i.test(modeText)
      ? "Remote"
      : /on.?site|office.based/i.test(modeText)
        ? "On-site"
        : "Not stated";
  const level =
    [
      ["Apprenticeship", /apprentice/i],
      ["Internship", /\bintern(ship)?\b/i],
      ["Management", /manager|director|head of|vice president|chief /i],
      ["Staff / principal", /staff|principal|distinguished/i],
      ["Senior", /senior|\bsr\b|lead\b/i],
      [
        "Entry-level",
        /\b(?:graduates?|entry[- ]level|junior|jr|freshers?)\b|\b(?:engineer|developer|SDE|SWE)\s*[-–]?\s*(?:I|1)\b|\bassociate (?:software |data |systems? )?(?:engineer|developer)\b/i,
      ],
      ["Mid-level", /mid.level|intermediate|engineer II\b/i],
    ].find(([, re]) => re.test(title + " " + (row.type || "")))?.[0] ||
    "Not stated";
  const type =
    {
      fulltime: "Full-time",
      parttime: "Part-time",
      intern: "Internship",
      internship: "Internship",
      contract: "Contract",
      temporary: "Temporary",
    }[
      String(row.type || "")
        .toLowerCase()
        .replace(/[- _]/g, "")
    ] ||
    row.type ||
    (level === "Internship" || level === "Apprenticeship"
      ? level
      : "Not stated");
  return {
    id: `${s.id}:${row.key}`,
    employerId: s.id,
    postingId: String(row.key),
    // Ignore employer placeholders such as "See Opening ID".
    requisitionId: /^(?=[\w.-]*\d)[\w.-]+$/.test(row.requisition ?? "")
      ? String(row.requisition)
      : null,
    company: row.company || s.name,
    provider: s.provider,
    title,
    role,
    level,
    type,
    mode,
    remote: mode === "Remote" ? "India listed" : "",
    location: locationLabel(places),
    places,
    url,
    skills: skillsIn(title + " " + (row.description || "")),
    experience: experienceFrom(
      [title, row.description, ...(row.lists || []).map((list) => list.content)]
        .filter(Boolean)
        .join(" "),
    ),
    details:
      row.detailText || row.lists?.length
        ? jobDetails(row.detailText || row.description, s.name, row.lists)
        : null,
    posted: row.posted || "",
    added: stamp,
    verified: stamp,
    deadline: row.deadline || "",
    salary: row.salary || null,
    language: row.language || "",
  };
}
export function deduplicate(jobs) {
  const ids = new Set(),
    urls = new Map(),
    requisitions = new Map(),
    result = [];
  // Official postings precede discovery entries. Conflicting requisition
  // IDs take precedence over a shared URL.
  for (const j of [...jobs].sort(
    (a, b) =>
      Number(a.provider === "remotive") - Number(b.provider === "remotive"),
  )) {
    const req =
      j.postingId && j.requisitionId
        ? `${j.employerId}:${j.requisitionId}`
        : null;
    const duplicateURL =
      urls.has(j.url) && (!req || !urls.get(j.url) || urls.get(j.url) === req);
    if (ids.has(j.id)) continue;
    ids.add(j.id);
    const existing = req && requisitions.get(req);
    if (existing) {
      existing.alternates.push({ id: j.id, url: j.url, location: j.location });
      const places = new Map(
        [...existing.places, ...j.places].map((p) => [JSON.stringify(p), p]),
      );
      existing.places = [...places.values()];
      existing.location = [
        ...new Set([...existing.location.split("; "), j.location]),
      ].join("; ");
      if (j.added < existing.added) existing.added = j.added;
      continue;
    }
    if (duplicateURL) continue;
    const primary = { ...j, alternates: [...(j.alternates || [])] };
    urls.set(j.url, req);
    if (req) requisitions.set(req, primary);
    result.push(primary);
  }
  return result;
}
export function coverage(jobs) {
  const providers = {},
    regions = {},
    employers = new Set();
  function count(group, key, j) {
    const b = (group[key] ??= { jobs: 0, employers: new Set() });
    b.jobs++;
    if (j.provider !== "remotive") b.employers.add(j.employerId);
  }
  for (const j of jobs) {
    if (j.provider !== "remotive") employers.add(j.employerId);
    count(providers, j.provider, j);
    const mapped = new Set(j.places.map((p) => p.region).filter(Boolean));
    for (const r of mapped.size ? mapped : ["Unmapped / unspecified"])
      count(regions, r, j);
  }
  for (const group of [regions, providers])
    for (const b of Object.values(group)) b.employers = b.employers.size;
  return {
    listings: jobs.length,
    activeEmployers: employers.size,
    regions,
    providers,
  };
}
