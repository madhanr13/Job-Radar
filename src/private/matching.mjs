// Profile signals are used locally to rank jobs. None are sent to employers.
const skillSignals = {
  Python: /\bpython\b/i,
  Java: /\bjava\b/i,
  DSA: /\bDSA\b|data structures/i,
  OOP: /\bOOP\b|object.oriented/i,
  "scikit-learn": /scikit.learn/i,
  FastAPI: /\bfastapi\b/i,
  "REST APIs": /\bREST(?:ful)?\b/i,
  React: /\breact(?:js)?\b/i,
  SQL: /\bsql\b/i,
  "Multimodal AI": /multimodal/i,
  LLMs: /\bLLMs?\b|large language models?/i,
  RAG: /\bRAG\b|retrieval.augmented/i,
  Agents: /\bagents?\b|agentic/i,
  Evaluation: /model eval|evaluation harness|eval rubrics/i,
};
const india =
  /\bindia\b|chennai|bangalore|bengaluru|hyderabad|pune|gurugram|mumbai|noida|delhi/i;
const senior =
  /\bsenior\b|\bsr[.\s]|\bstaff\b|principal|director|manager|\blead\b/i;
const target =
  /machine learning|\bML\b|\bAI\b|artificial intelligence|data scien|data engineer|applied (?:data|scientist)|software|backend|back.end|full.stack|research engineer|\bSDE\b/i;

function locationPriority(city) {
  if (/chennai/i.test(city)) return 18;
  if (/bengaluru|bangalore/i.test(city)) return 15;
  if (/hyderabad/i.test(city)) return 12;
  if (india.test(city)) return 9;
  if (/worldwide|anywhere in the world/i.test(city)) return 5;
  return 0;
}

export function matchProfile(job, requirements, now = Date.now()) {
  const text = job.title + " " + requirements;
  const skills = Object.entries(skillSignals)
    .filter(([, pattern]) => pattern.test(text))
    .map(([name]) => name);
  const cohortPhrases =
    requirements.match(
      /(?:class|batch|graduating class)\s+of\s+20\d{2}(?:\s*(?:[\/,&–-]|or|and|to)\s*20\d{2})*|(?:graduat(?:ing|ion|e)|pass(?:ing)? out)\s+(?:in\s+)?(?:[a-z]{3,9}\s+)?20\d{2}(?:\s*(?:[\/,&–-]|or|and|to)\s*20\d{2})*|20\d{2}\s+(?:graduates|graduating batch|passouts)\b/gi,
    ) || [];
  // Some employers describe a hiring intake rather than a "class of" year.
  const intake = requirements.match(
    /(?:hiring|seeking|recruiting)\s+(20\d{2}(?:\s*(?:and|or|\/|,)\s*20\d{2})*)\s+graduate\b/i,
  );
  if (intake) cohortPhrases.push(intake[1]);
  const explicit =
    cohortPhrases.some((s) => s.includes("2027")) || job.elig === "explicit";
  const foreignCohort = cohortPhrases.length > 0 && !explicit;
  const years = [
    ...requirements.matchAll(
      /(\d+)(?:\s*[-–to]+\s*\d+)?\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:[\w-]+\s+){0,4}experience/gi,
    ),
  ].map((m) => Number(m[1]));
  const minimum = Math.max(0, ...years);
  const locationScore = locationPriority(job.city);
  const restricted =
    /\b(?:US|USA|EU|UK|United States|European Union)[ -]only\b|must (?:be (?:located|based|resident)|reside) in (?:the )?(?:US\b|USA\b|UK\b|EU\b|United States|European Union)/i.test(
      requirements,
    );
  const entry = ["Internship", "Junior / graduate"].includes(job.level);
  const priorInternshipRequired =
    /(?:at least one|must have (?:a|one)|require[sd]? (?:a|one))\s+prior (?:relevant )?internship|prior (?:relevant )?internship (?:is )?required/i.test(
      requirements,
    );
  const stretch =
    minimum >= 1 ||
    priorInternshipRequired ||
    /tier\s*1 college/i.test(requirements);
  const shortlist =
    job.sourceId !== "remotive" &&
    entry &&
    target.test(job.title) &&
    !senior.test(job.title) &&
    locationScore > 0 &&
    !restricted &&
    minimum <= 2 &&
    !foreignCohort &&
    !/campus.only|only for students of|only open to students (?:at|of)/i.test(
      requirements,
    );
  const reasons = [
    job.level,
    job.city,
    ...(skills.length
      ? ["Skills in listing: " + skills.slice(0, 5).join(", ")]
      : []),
    explicit ? "2027 cohort listed" : "Confirm graduation eligibility",
  ];
  if (minimum)
    reasons.push(
      `${minimum}+ year${minimum === 1 ? "" : "s"} of experience listed`,
    );
  if (/tier\s*1 college/i.test(requirements))
    reasons.push("Tier 1 college requirement");
  if (priorInternshipRequired) reasons.push("Prior internship required");
  if (/full.time onsite/i.test(requirements))
    reasons.push("Full-time on-site availability required");
  if (restricted) reasons.push("Location restriction in source listing");
  if (
    skills.includes("Multimodal AI") ||
    skills.includes("FastAPI") ||
    skills.includes("LLMs")
  )
    reasons.push("Project overlap: SnapSolve");
  else if (/mobilenet|computer vision|image classification/i.test(requirements))
    reasons.push("Project overlap: MobileNet research");
  const age = (now - Date.parse(job.posted)) / 86400000;
  const fit =
    (shortlist ? 100 : 0) +
    (explicit ? 35 : 0) +
    locationScore +
    Math.min(skills.length * 4, 24) +
    (entry ? 12 : 0) +
    (age >= 0 && age < 8 ? 5 : 0) -
    (stretch ? 16 : 0);
  return {
    skills: [...new Set([...skills, ...(job.skills || [])])],
    elig: explicit ? "explicit" : "check",
    shortlist,
    stretch,
    fit,
    reason: reasons.join(". ") + ".",
  };
}
