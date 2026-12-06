const $ = (id) => document.getElementById(id);
const fields = {
  city: "City",
  role: "Role",
  level: "Career level",
  mode: "Workplace",
  company: "Company",
  experience: "Experience",
  type: "Employment type",
  remote: "Remote eligibility",
  skill: "Skill",
  posted: "Posted within",
  added: "Added within",
  salary: "Compensation",
};
const personalKeys = ["role", "level", "skill", "city", "remote"];
const titles = {
  all: "All openings",
  personal: "For you",
  saved: "Saved jobs",
  applied: "Applied jobs",
};
const params = new URLSearchParams(location.search),
  size = 24;
let tab = Object.hasOwn(titles, params.get("view"))
    ? params.get("view")
    : "all",
  page = Math.max(1, Number(params.get("page")) || 1),
  jobs = [],
  rows = [],
  sources = [],
  logos = [],
  loaded = false,
  failed = false;
function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function store(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
let profile = Object.fromEntries(
  Object.entries(read("radar-global-preferences", {})).filter(([key]) =>
    personalKeys.includes(key),
  ),
);
const saved = new Set(read("radar-saved", [])),
  applied = new Set(read("radar-applied", []));
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const displayDate = (v) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
    new Date(v),
  );
function values(j, key) {
  if (key === "experience")
    return j.experience
      ? [
          j.experience.minimum < 2
            ? "Minimum below 2 years"
            : "Minimum 2+ years",
        ]
      : [];
  if (key === "city") return j.places.map((p) => p.city);
  if (key === "skill") return j.skills;
  if (key === "salary") return j.salary ? ["Published"] : [];
  return [j[key]];
}
function flags(set, j) {
  return (
    set.has(j.url) ||
    set.has(j.id) ||
    j.alternates?.some((a) => set.has(a.url) || set.has(a.id)) ||
    false
  );
}
function chosen() {
  return Object.fromEntries(
    Object.keys(fields)
      .map((k) => [k, $(k)?.value || ""])
      .filter(([, v]) => v),
  );
}
function buildFilters() {
  const previous = chosen();
  $("filters").replaceChildren();
  const more = document.createElement("details");
  more.className = "more-filters";
  const summary = document.createElement("summary");
  summary.textContent = "More filters";
  more.append(summary);
  const extra = document.createElement("div");
  extra.className = "filters";
  more.append(extra);
  for (const [key, label] of Object.entries(fields)) {
    const options = ["posted", "added"].includes(key)
      ? ["1", "7", "30"]
      : [
          ...new Set(jobs.flatMap((j) => values(j, key)).filter(Boolean)),
        ].sort();
    // Only advertise entry-level when the feed actually has matching jobs.
    for (const button of document.querySelectorAll(`[data-key="${key}"]`)) {
      if (
        button.dataset.value !== "Entry-level" &&
        !options.includes(button.dataset.value)
      )
        options.push(button.dataset.value);
    }
    if (key === "salary" && jobs.filter((j) => j.salary).length < 5) continue;
    if (key === "city" && !options.includes("Chennai")) {
      options.push("Chennai");
      options.sort();
    }
    if (key === "company") {
      const wrapper = document.createElement("label");
      const input = document.createElement("input");
      input.type = "search";
      input.id = key;
      input.placeholder = "Search companies";
      input.setAttribute("list", "companyNames");
      input.value = previous[key] || params.get(key) || "";
      input.oninput = changed;
      const names = document.createElement("datalist");
      names.id = "companyNames";
      for (const name of options) names.append(new Option(name, name));
      wrapper.append(label, input, names);
      $("filters").append(wrapper);
      continue;
    }
    const el = document.createElement("select");
    el.id = key;
    el.add(new Option(key === "city" ? "All Indian cities" : "Any", ""));
    for (const v of options)
      el.add(
        new Option(
          ["posted", "added"].includes(key)
            ? `${v} day${v === "1" ? "" : "s"}`
            : v,
          v,
        ),
      );
    el.value = previous[key] || params.get(key) || "";
    if (el.selectedIndex < 0) el.selectedIndex = 0;
    const wrapper = document.createElement("label");
    wrapper.append(label, el);
    if (["city", "role", "level", "mode", "company"].includes(key))
      $("filters").append(wrapper);
    else {
      extra.append(wrapper);
      if (el.value) more.open = true;
    }
  }
  $("filters").append(more);
}
function updateURL(filters) {
  const out = new URLSearchParams(filters);
  if ($("q").value.trim()) out.set("q", $("q").value.trim());
  if (tab !== "all") out.set("view", tab);
  if (page > 1) out.set("page", page);
  if ($("sort").value !== "early") out.set("sort", $("sort").value);
  history.replaceState(
    null,
    "",
    location.pathname + (out.size ? "?" + out : "") + location.hash,
  );
}
function matches(j, filters) {
  return Object.entries(filters).every(([key, v]) => {
    if (key === "company")
      return j.company.toLowerCase().includes(v.trim().toLowerCase());
    if (key === "added" || key === "posted") {
      const age = Date.now() - Date.parse(j[key]);
      return age >= 0 && age < Number(v) * 86400000;
    }
    return values(j, key).includes(v);
  });
}
function card(j, index) {
  const initials = j.company
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  const stale = sources.some((s) => s.id === j.employerId && !s.ok);
  const salary =
    typeof j.salary === "string"
      ? j.salary
      : j.salary?.currency && j.salary.min != null
        ? `${j.salary.currency} ${j.salary.min}–${j.salary.max ?? j.salary.min} (${j.salary.interval || "period not stated"})`
        : "";
  const mark = logos.includes(j.employerId)
    ? `<img loading="lazy" width="38" height="38" alt="" src="/logos/${esc(j.employerId)}">`
    : "";
  return `<article class="card"><div><div class="org"><span class="monogram" aria-hidden="true">${esc(initials)}${mark}</span>${esc(j.company)}${stale ? '<span class="match">Cached listing</span>' : ""}</div>
 <h3>${esc(j.title)}</h3><p>${esc(j.location)}${j.mode !== "Not stated" ? " · " + esc(j.mode) : ""}${j.remote ? " · " + esc(j.remote) : ""}</p>
 ${j.alternates?.length ? `<details><summary>Other posting locations (${j.alternates.length})</summary>${j.alternates.map((a) => `<p><a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${esc(a.location)}</a></p>`).join("")}</details>` : ""}
  <div class="tags">${[
    j.role,
    j.level,
    j.type,
    j.experience?.text,
    ...j.skills.slice(0, 3),
  ]
    .filter((v, i, a) => v && v !== "Not stated" && a.indexOf(v) === i)
    .map((v) => `<span>${esc(v)}</span>`)
    .join("")}</div>
 ${salary ? `<p>${esc(salary)}</p>` : ""}<p class="when">${j.posted ? "Posted " + displayDate(j.posted) : "Posting date not stated"} · Added ${displayDate(j.added)}${j.deadline ? " · Apply by " + displayDate(j.deadline) : ""}<span class="source">Source: ${esc(j.provider)}</span></p></div>
 <div class="actions"><button class="view-details" data-detail="${index}">View details</button><a class="apply" href="${esc(j.url)}" target="_blank" rel="noopener noreferrer">${j.provider === "remotive" ? "View at source" : "Official Apply"}</a><div class="actions-secondary">${[
   ["saved", saved],
   ["applied", applied],
 ]
   .map(
     ([kind, set]) =>
       `<button data-index="${index}" data-kind="${kind}" aria-pressed="${flags(set, j)}">${kind === "saved" ? (flags(set, j) ? "Saved" : "Save") : flags(set, j) ? "Applied" : "Mark applied"}</button>`,
   )
   .join("")}</div></div></article>`;
}
function render() {
  const filters = chosen(),
    words = $("q").value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const { level, ...otherFilters } = filters;
  const candidates = jobs.filter((j) => {
    if (
      (tab === "saved" && !flags(saved, j)) ||
      (tab === "applied" && !flags(applied, j))
    )
      return false;
    if (
      tab === "personal" &&
      (!Object.keys(profile).length || !matches(j, profile))
    )
      return false;
    return (
      matches(j, otherFilters) &&
      words.every((w) =>
        (j.title + " " + j.company + " " + j.skills.join(" ") + " " + j.role)
          .toLowerCase()
          .includes(w),
      )
    );
  });
  // Ignore the level selection itself so switching between levels stays possible.
  const hasEntry = candidates.some((j) => j.level === "Entry-level");
  const entryShortcut = document.querySelector(
    '[data-key="level"][data-value="Entry-level"]',
  );
  entryShortcut.hidden = !hasEntry && level !== "Entry-level";
  const levelSelect = $("level");
  if (levelSelect) {
    const option = [...levelSelect.options].find(
      (o) => o.value === "Entry-level",
    );
    if (!hasEntry && level !== "Entry-level") option?.remove();
    else if (!option && hasEntry)
      levelSelect.add(new Option("Entry-level", "Entry-level"));
  }
  rows = level ? candidates.filter((j) => j.level === level) : candidates;
  const mix =
    tab === "all" &&
    $("sort").value === "early" &&
    !filters.company &&
    !words.length;
  if (mix) {
    const seen = new Map();
    rows = rows.filter((j) => {
      const company = j.company.toLowerCase(),
        count = seen.get(company) || 0;
      seen.set(company, count + 1);
      return count < 3;
    });
    if (!Object.keys(filters).length) {
      // Keep the default selection mostly early-career without inventing
      // experience requirements. Other sorts still expose the full catalog.
      const earlyCount = rows.filter((j) => j.earlyCareerPick).length;
      if (earlyCount)
        rows = rows.slice(0, earlyCount + Math.max(0, earlyCount - 1));
    }
  }
  if ($("sort").value === "company")
    rows.sort((a, b) => a.company.localeCompare(b.company));
  else if ($("sort").value === "recent")
    rows.sort(
      (a, b) =>
        (b.posted || b.added).localeCompare(a.posted || a.added) ||
        a.id.localeCompare(b.id),
    );
  const pages = Math.max(1, Math.ceil(rows.length / size));
  page = Math.min(pages, page);
  $("title").textContent = titles[tab];
  $("personal").hidden = tab !== "personal";
  $("profileInfo").textContent = Object.keys(profile).length
    ? Object.values(profile).join(" · ")
    : "Choose role, level, skill or location filters, then save them here.";
  $("clearProfile").disabled = !Object.keys(profile).length;
  $("setProfile").disabled = !personalKeys.some((k) => filters[k]);
  $("count").textContent = loaded
    ? `${rows.length.toLocaleString()} matching openings`
    : failed
      ? "Catalog unavailable"
      : "Loading listings…";
  $("showResults").textContent = loaded
    ? `See results (${rows.length.toLocaleString()})`
    : "See openings";
  $("notice").textContent = [
    mix
      ? "Early-career mix: internships, junior titles and openings listing a minimum below 2 years come first. Up to 3 roles per employer. Choose Most recent for the full catalog."
      : "",
    filters.posted
      ? "Only listings with a published posting date are included."
      : "",
  ]
    .filter(Boolean)
    .join(" ");
  $("jobs").innerHTML =
    rows
      .slice((page - 1) * size, page * size)
      .map((j, i) => card(j, (page - 1) * size + i))
      .join("") ||
    `<div class="empty">${failed ? "Could not load listings. Reload to retry." : !loaded ? "Checking employer feeds…" : tab === "personal" && !Object.keys(profile).length ? "Set preferences to start your collection." : filters.city ? `No matching openings in ${esc(filters.city)} in this view.` : tab === "saved" ? "Save a listing to see it here." : tab === "applied" ? "Mark a listing as applied to see it here." : "No openings match these filters."}
    ${loaded && (Object.keys(filters).length || words.length) ? '<p><button class="reset" data-reset>Clear search and filters</button></p>' : ""}</div>`;
  $("prev").disabled = page <= 1;
  $("next").disabled = page >= pages;
  $("page").textContent = `Page ${page} of ${pages}`;
  $("export").disabled = !rows.length;
  $("chips").innerHTML = Object.entries(filters)
    .map(
      ([k, v]) =>
        `<button data-clear="${k}" aria-label="Remove ${fields[k]} filter">${fields[k]}: ${esc(v)} ×</button>`,
    )
    .join("");
  document
    .querySelectorAll("[data-tab]")
    .forEach((b) => b.setAttribute("aria-pressed", b.dataset.tab === tab));
  document
    .querySelectorAll("[data-key]")
    .forEach((b) =>
      b.setAttribute(
        "aria-pressed",
        filters[b.dataset.key] === b.dataset.value,
      ),
    );
  if (loaded) updateURL(filters);
}
function changed() {
  page = 1;
  render();
}
$("q").value = params.get("q") || "";
$("sort").value = ["recent", "company"].includes(params.get("sort"))
  ? params.get("sort")
  : "early";
$("q").oninput = changed;
$("filters").onchange = changed;
$("sort").onchange = changed;
$("reset").onclick = () => {
  document
    .querySelectorAll("#filters select, #filters input")
    .forEach((s) => (s.value = ""));
  $("q").value = "";
  changed();
};
$("chips").onclick = (e) => {
  const k = e.target.closest("[data-clear]")?.dataset.clear;
  if (k) {
    $(k).value = "";
    changed();
    $("reset").focus();
  }
};
document.querySelectorAll("[data-key]").forEach(
  (b) =>
    (b.onclick = () => {
      const el = $(b.dataset.key);
      if (el) {
        el.value = el.value === b.dataset.value ? "" : b.dataset.value;
        changed();
      }
    }),
);
$("tabs").onclick = (e) => {
  const b = e.target.closest("[data-tab]");
  if (b) {
    tab = b.dataset.tab;
    changed();
  }
};
$("setProfile").onclick = () => {
  profile = Object.fromEntries(
    Object.entries(chosen()).filter(([k]) => personalKeys.includes(k)),
  );
  store("radar-global-preferences", profile);
  changed();
};
$("clearProfile").onclick = () => {
  profile = {};
  store("radar-global-preferences", profile);
  changed();
};
$("jobs").addEventListener(
  "error",
  (e) => {
    if (e.target.tagName === "IMG") e.target.remove();
  },
  true,
);
$("jobs").onclick = (e) => {
  const detail = e.target.closest("[data-detail]");
  if (detail) {
    openDetails(rows[Number(detail.dataset.detail)]);
    return;
  }
  if (e.target.closest("[data-reset]")) {
    $("reset").click();
    $("title").setAttribute("tabindex", "-1");
    $("title").focus();
    return;
  }
  const b = e.target.closest("[data-kind]");
  if (!b) return;
  const j = rows[+b.dataset.index],
    set = b.dataset.kind === "saved" ? saved : applied;
  if (flags(set, j)) {
    set.delete(j.url);
    set.delete(j.id);
    for (const a of j.alternates || []) {
      set.delete(a.id);
      set.delete(a.url);
    }
  } else {
    set.add(j.url);
    set.add(j.id);
  }
  store("radar-" + b.dataset.kind, [...set]);
  render();
  (
    $("jobs").querySelector(
      `[data-index="${b.dataset.index}"][data-kind="${b.dataset.kind}"]`,
    ) || $("tabs").querySelector("[aria-pressed=true]")
  ).focus();
};
let detailRequest;
$("jobDialog").addEventListener("close", () => detailRequest?.abort());
async function openDetails(job) {
  detailRequest?.abort();
  const controller = (detailRequest = new AbortController());
  $("detailCompany").textContent = job.company;
  $("detailTitle").textContent = job.title;
  $("detailMeta").textContent = [job.location, job.mode, job.level, job.type]
    .filter((v) => v && v !== "Not stated")
    .join(" · ");
  $("detailApply").href = job.url;
  $("detailApply").textContent =
    job.provider === "remotive" ? "View at source" : "Official Apply";
  $("detailBody").textContent = "Loading details from the listing…";
  $("jobDialog").showModal();
  $("jobDialog").scrollTop = 0;
  let data = {};
  try {
    const res = await fetch(
      "/api/job-details?id=" + encodeURIComponent(job.id),
      { signal: controller.signal },
    );
    if (!res.ok) throw Error();
    data = await res.json();
  } catch {
    data.unavailable = true;
  }
  if (controller.signal.aborted || controller !== detailRequest) return;
  const body = $("detailBody");
  body.replaceChildren();
  function section(heading, items, missing) {
    const h = document.createElement("h3");
    h.textContent = heading;
    body.append(h);
    for (const text of items?.length ? items : [missing]) {
      const p = document.createElement("p");
      p.textContent = text;
      body.append(p);
    }
  }
  if (data.unavailable) {
    const p = document.createElement("p");
    p.textContent =
      "The source details could not be loaded. Available listing information is shown below.";
    body.append(p);
  }
  const s = data.sections || {};
  if (s.overview?.length) section("Role overview", s.overview);
  if (s.responsibilities?.length)
    section("Responsibilities", s.responsibilities);
  section("Requirements", s.requirements, "No separate requirements supplied.");
  section(
    "Qualifications",
    s.qualifications,
    "No separate qualifications supplied.",
  );
  const skills = data.skills || job.skills;
  section(
    "Skills mentioned",
    skills.length ? [skills.join(", ")] : [],
    "No skills specified in the available listing.",
  );
  section(
    `About ${job.company}`,
    s.company,
    "No company overview supplied in the available listing.",
  );
  if (data.careers) {
    const a = document.createElement("a");
    a.href = data.careers;
    a.textContent = "Company careers page";
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    body.append(a);
  }
}
for (const [id, step] of [
  ["prev", -1],
  ["next", 1],
])
  $(id).onclick = () => {
    page += step;
    render();
    $("workspace").scrollIntoView();
  };
$("export").onclick = () => {
  const cell = (v) => {
    const text = String(v ?? "");
    return (
      '"' +
      (/^\s*[=+@\-\t\r\n]/.test(text) ? "'" : "") +
      text.replaceAll('"', '""') +
      '"'
    );
  };
  const csv = [
    ["Company", "Role", "Location", "Level", "Posted", "Added", "URL"],
    ...rows.map((j) => [
      j.company,
      j.title,
      j.location,
      j.level,
      j.posted,
      j.added,
      j.url,
    ]),
  ]
    .map((row) => row.map(cell).join(","))
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\uFEFF" + csv], { type: "text/csv" }),
  );
  a.download = "job-radar.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
const mobile = matchMedia("(max-width:660px)");
const layout = () => ($("filterPanel").open = !mobile.matches);
layout();
mobile.addEventListener("change", layout);
async function load() {
  try {
    const r = await fetch("/api/jobs");
    if (!r.ok) throw Error();
    const d = await r.json();
    jobs = d.jobs;
    sources = d.sources;
    logos = d.logos || [];
    loaded = true;
    for (const [key, set] of [
      ["saved", saved],
      ["applied", applied],
    ]) {
      const before = set.size;
      for (const j of jobs) if (flags(set, j)) set.add(j.id);
      if (set.size !== before) store("radar-" + key, [...set]);
    }
    $("status").textContent = !d.checkedAt
      ? "Unavailable"
      : d.stale
        ? "Partial refresh"
        : "Checked";
    $("breadth").textContent = `${d.coverage.activeEmployers} hiring employers`;
    $("stamp").textContent =
      (d.checkedAt
        ? "Last successful check: " +
          new Date(d.checkedAt).toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
          }) +
          " IST"
        : "No successful checks yet.") +
      (d.stale ? " · Some sources unavailable." : "") +
      " · Scheduled daily at 12 noon IST.";
    buildFilters();
  } catch {
    failed = true;
    $("status").textContent = "Unavailable";
  }
  render();
}
load();
