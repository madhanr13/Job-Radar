// API fields are translated here; the catalog never retains full descriptions.
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const nextRequest = new Map();
export async function requestJSON(url, provider) {
  const now = Date.now(),
    start = Math.max(now, nextRequest.get(provider) || 0);
  nextRequest.set(provider, start + (provider === "lever" ? 550 : 350));
  await wait(start - now);
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) {
    const error = Error(`HTTP ${response.status}`);
    const retry = response.headers.get("retry-after");
    error.retryAfter = Math.max(
      0,
      (Number(retry) || 0) * 1000 || Date.parse(retry) - Date.now() || 0,
    );
    throw error;
  }
  return response.json();
}
const date = (v) =>
  v && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : "";
export async function readBoard(s, request = requestJSON) {
  const slug = encodeURIComponent(s.board);
  const get = (url) => request(url, s.provider);
  if (s.provider === "lever") {
    const rows = [],
      seen = new Set();
    for (let skip = 0; skip < 20000; skip += 100) {
      const page = await get(
        `https://api${s.eu ? ".eu" : ""}.lever.co/v0/postings/${slug}?mode=json&limit=100&skip=${skip}`,
      );
      if (!Array.isArray(page) || page.length > 100)
        throw Error("Invalid Lever page");
      for (const j of page) {
        if (seen.has(j.id)) throw Error("Overlapping Lever pages");
        seen.add(j.id);
        rows.push({
          key: j.id,
          title: j.text,
          url: j.hostedUrl,
          raw: j.categories?.allLocations || [j.categories?.location],
          country: j.country,
          type: j.categories?.commitment,
          mode: j.workplaceType,
          team: j.categories?.team,
          description: j.descriptionPlain,
          detailText: j.description,
          lists: j.lists,
          salary: j.salaryRange,
        });
      }
      if (page.length < 100) return rows;
    }
    throw Error("Lever pagination incomplete");
  }
  let body;
  if (s.provider === "greenhouse") {
    body = await get(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`);
    if (
      !Array.isArray(body.jobs) ||
      (body.meta?.total != null && body.meta.total !== body.jobs.length) ||
      (!body.jobs.length && body.meta?.total !== 0)
    )
      throw Error("Incomplete Greenhouse board");
    return body.jobs.map((j) => ({
      key: j.id,
      requisition: j.requisition_id,
      title: j.title,
      url: j.absolute_url,
      raw: [j.location?.name],
      posted: date(j.first_published),
      deadline: date(j.application_deadline),
      language: j.language,
    }));
  }
  if (s.provider === "ashby") {
    body = await get(
      `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`,
    );
    if (!Array.isArray(body.jobs) || (!body.jobs.length && !body.apiVersion))
      throw Error("Invalid Ashby board");
    return body.jobs
      .filter((j) => j.isListed !== false)
      .map((j) => ({
        key: j.id || j.jobUrl?.split("/").pop(),
        title: j.title,
        url: j.jobUrl,
        raw: [j.location],
        country: j.address?.postalAddress?.addressCountry,
        city: j.address?.postalAddress?.addressLocality,
        more: j.secondaryLocations,
        team: j.department,
        type: j.employmentType,
        mode: j.workplaceType,
        posted: date(j.publishedAt),
        description: j.descriptionPlain,
        detailText: j.descriptionHtml || j.descriptionPlain,
        salary: j.compensation?.compensationTierSummary,
      }));
  }
  if (s.provider !== "remotive") throw Error("Unsupported provider");
  body = await get(
    "https://remotive.com/api/remote-jobs?category=software-dev",
  );
  if (
    !Array.isArray(body.jobs) ||
    (body["job-count"] != null && body["job-count"] !== body.jobs.length)
  )
    throw Error("Incomplete Remotive feed");
  return body.jobs.map((j) => ({
    key: j.id,
    title: j.title,
    company: j.company_name,
    url: j.url,
    raw: [j.candidate_required_location],
    mode: "Remote",
    posted: date(j.publication_date),
    type: j.job_type,
    description: j.tags?.join(" "),
    salary: j.salary,
  }));
}
