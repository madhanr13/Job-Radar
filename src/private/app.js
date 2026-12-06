const $ = (id) => document.getElementById(id);
const filterIds = [
  "search",
  "city",
  "role",
  "level",
  "fresh",
  "elig",
  "mode",
  "skill",
];
const cityButtons = [...document.querySelectorAll("[data-city]")];
const titles = {
  matches: "Matched to your profile",
  all: "All openings",
  saved: "Saved jobs",
  applied: "Applied jobs",
};
const zone = "Asia/Kolkata";
const dateOnly = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: zone,
});
const timeOnly = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: zone,
});
const dayParts = new Intl.DateTimeFormat("en-GB", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: zone,
});
let data = [],
  tab = "matches",
  error = false,
  loading = true,
  checkedAt = null,
  inflight = null,
  stale = false,
  sources = [],
  curatedCheckedAt = null;
const readSet = (k) => {
  try {
    return new Set(JSON.parse(localStorage.getItem(k) || "[]"));
  } catch {
    return new Set();
  }
};
const saved = readSet("radar-saved"),
  applied = readSet("radar-applied");
const esc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const day = (value) => dateOnly.format(new Date(value + "T12:00:00Z"));
function indiaDate(value) {
  const parts = Object.fromEntries(
    dayParts.formatToParts(value).map((x) => [x.type, x.value]),
  );
  return parts.year + "-" + parts.month + "-" + parts.day;
}
function dateMatches(posted, days, today) {
  if (!days) return true;
  if (!posted) return false;
  const offset = (Date.parse(today) - Date.parse(posted)) / 86400000;
  return offset >= 0 && offset < Number(days);
}
function matchesCity(j, city) {
  if (!city) return true;
  if (city === "other")
    return (
      !/chennai|bengaluru|bangalore|hyderabad|remote/i.test(j.city) &&
      j.mode !== "Remote"
    );
  if (city === "Remote") return j.mode === "Remote" || /remote/i.test(j.city);
  if (city === "Bengaluru") return /bengaluru|bangalore/i.test(j.city);
  return j.city.toLowerCase().includes(city.toLowerCase());
}
function shortlisted(today = indiaDate(new Date())) {
  const q = $("search").value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const city = $("city").value,
    role = $("role").value,
    level = $("level").value;
  const elig = $("elig").value,
    mode = $("mode").value,
    skill = $("skill").value,
    fresh = $("fresh").value;
  return data
    .filter(
      (j) =>
        (tab === "all" ||
          (tab === "matches"
            ? j.shortlist
            : (tab === "saved" ? saved : applied).has(j.url))) &&
        matchesCity(j, city) &&
        q.every((w) =>
          [j.title, j.company, j.city, j.note, ...j.skills]
            .join(" ")
            .toLowerCase()
            .includes(w),
        ) &&
        (!role || j.role === role) &&
        (!level || j.level === level) &&
        (!elig || j.elig === elig) &&
        (!mode || (j.mode || "unknown") === mode) &&
        (!skill || j.skills.includes(skill)) &&
        dateMatches(j.posted, fresh, today),
    )
    .sort((a, b) => {
      if (tab === "matches" && applied.has(a.url) !== applied.has(b.url))
        return Number(applied.has(a.url)) - Number(applied.has(b.url));
      const byDate = (b.posted || "").localeCompare(a.posted || "");
      return $("order").value === "new"
        ? byDate || b.fit - a.fit
        : $("order").value === "company"
          ? a.company.localeCompare(b.company)
          : b.fit - a.fit || byDate;
    });
}
function emptyMessage() {
  if (error) return "The job feed couldn’t load. Try reloading the page.";
  if (loading) return "Loading openings…";
  if (tab === "matches" && !data.some((j) => j.shortlist))
    return "No matching openings in the latest feeds. Browse All jobs or check back after the next refresh.";
  if (tab === "saved" && !saved.size)
    return "Save a role from Explore to see it here.";
  if (tab === "applied" && !applied.size)
    return "Mark a role as applied after submitting it.";
  return "No roles match these filters. Try widening your search.";
}
function card(j) {
  const idx = data.indexOf(j),
    s = saved.has(j.url),
    a = applied.has(j.url);
  const badge = a
    ? "Already applied"
    : j.stretch
      ? "Stretch role"
      : j.elig === "explicit"
        ? "2027 cohort"
        : j.shortlist
          ? "Profile match"
          : "";
  const match = badge ? `<span class="match">${badge}</span>` : "";
  const tags = [j.role, ...j.skills.slice(0, 4)];
  const details = [j.city, j.level, j.mode]
    .filter(Boolean)
    .map((t) => "<span>" + esc(t) + "</span>")
    .join("");
  const dates = j.posted
    ? "Posted " + day(j.posted)
    : "Posting date not provided";
  return `<article class="card">
    <div class="job-main">
      <div class="org"><span class="monogram" aria-hidden="true">${esc(j.company.slice(0, 2))}</span>${esc(j.company)} ${match}</div>
      <h3>${esc(j.title)}</h3><p class="job-details">${details}</p>
      <p class="fit-note">${esc(j.reason || j.note)}</p>
      ${j.sourceId === "curated" ? `<p>${esc(j.note)}</p>` : ""}
      <div class="tags">${tags.map((t) => `<span>${esc(t)}</span>`).join("")}</div>
      <p class="when">${dates}${j.deadline ? " • Apply by " + day(j.deadline) : ""}<span class="source">Source: ${esc(j.source)}</span></p>
    </div>
    <div class="actions">
      <a class="apply" href="${esc(j.url)}" target="_blank" rel="noopener noreferrer" aria-label="View ${esc(j.title)} at ${esc(j.company)} (opens in a new tab)">${j.sourceId === "remotive" ? "View on Remotive" : "View employer listing"}</a>
      <div class="actions-secondary">
        <button data-row="${idx}" data-kind="saved" aria-pressed="${s}">${s ? "Saved" : "Save job"}</button>
        <button data-row="${idx}" data-kind="applied" aria-pressed="${a}">${a ? "Applied" : "Mark applied"}</button>
      </div>
    </div>
  </article>`;
}
function render() {
  const rows = shortlisted();
  const n = filterIds.slice(1).filter((id) => $(id).value).length;
  $("filterCount").textContent = n;
  $("filterCount").hidden = !n;
  $("dateHint").hidden = !$("fresh").value;
  $("reset").disabled = !n && !$("search").value;
  cityButtons.forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.city === $("city").value)),
  );
  $("allN").textContent = data.length;
  $("matchN").textContent = data.filter((j) => j.shortlist).length;
  document
    .querySelectorAll("[data-filter]")
    .forEach((b) =>
      b.setAttribute(
        "aria-pressed",
        String($(b.dataset.filter).value === b.dataset.value),
      ),
    );
  $("activeFilters").innerHTML = filterIds
    .filter((id) => $(id).value)
    .map((id) => {
      const el = $(id),
        value = el.selectedOptions?.[0]?.textContent || el.value;
      return `<button data-clear="${id}" aria-label="Remove ${esc(value)} filter">${esc(value)} ×</button>`;
    })
    .join("");
  $("savedN").textContent = data.filter((j) => saved.has(j.url)).length;
  $("appliedN").textContent = data.filter((j) => applied.has(j.url)).length;
  $("viewTitle").textContent = titles[tab];
  $("resultCount").textContent = loading
    ? "Checking the feed…"
    : error && !data.length
      ? "Feed unavailable"
      : "Showing " + rows.length + " of " + data.length + " roles";
  $("export").disabled = !rows.length;
  $("jobs").innerHTML = rows.length
    ? rows.map(card).join("")
    : '<div class="empty">' + emptyMessage() + "</div>";
}
function renderFeed() {
  const state = $("feedState"),
    stamp = $("stamp");
  const today = checkedAt && indiaDate(checkedAt) === indiaDate(new Date());
  const kind = loading
    ? "loading"
    : error
      ? "error"
      : stale
        ? "partial"
        : today
          ? "today"
          : "previous";
  state.dataset.state = kind;
  state.textContent = {
    loading: "Checking",
    error: "Feed unavailable",
    partial: "Partial update",
    today: "Updated today",
    previous: "Daily feed",
  }[kind];
  $("total").textContent = checkedAt ? data.length : "–";
  stamp.textContent = checkedAt
    ? (error ? "Last successful check: " : "Last fetched: ") +
      dateOnly.format(checkedAt) +
      " at " +
      timeOnly.format(checkedAt) +
      " IST"
    : error
      ? "Reload the page to retry."
      : "Loading job feed…";
  if (stale)
    stamp.textContent +=
      " Some sources could not refresh; their last available listings are retained.";
  $("sourceNote").textContent =
    (curatedCheckedAt
      ? "Private shortlist checked " +
        dateOnly.format(curatedCheckedAt) +
        " at " +
        timeOnly.format(curatedCheckedAt) +
        " IST. "
      : "") +
    "Public feeds: " +
    sources
      .map((s) => {
        if (s.ok) return s.name;
        if (!s.checkedAt) return s.name + " (unavailable)";
        const last = new Date(s.checkedAt);
        return `${s.name} (cached ${dateOnly.format(last)}, ${timeOnly.format(last)} IST)`;
      })
      .join(", ") +
    ". Check requirements on the source listing.";
  $("retry").disabled = loading;
}
filterIds.forEach((id) =>
  $(id).addEventListener(id === "search" ? "input" : "change", render),
);
document.querySelectorAll("[data-filter]").forEach(
  (button) =>
    (button.onclick = () => {
      const control = $(button.dataset.filter);
      control.value =
        control.value === button.dataset.value ? "" : button.dataset.value;
      render();
    }),
);
$("activeFilters").onclick = (e) => {
  const button = e.target.closest("[data-clear]");
  if (button) {
    $(button.dataset.clear).value = "";
    render();
    $(button.dataset.clear).focus();
  }
};
$("order").addEventListener("change", render);
$("reset").onclick = () => {
  filterIds.forEach((id) => ($(id).value = ""));
  render();
};
cityButtons.forEach(
  (b) =>
    (b.onclick = () => {
      $("city").value =
        $("city").value === b.dataset.city ? "" : b.dataset.city;
      render();
    }),
);
const mobile = matchMedia("(max-width: 660px)");
const togglePanel = () => {
  $("filterPanel").open = !mobile.matches;
};
togglePanel();
mobile.addEventListener("change", togglePanel);
$("tabs").onclick = (e) => {
  const b = e.target.closest("button[data-tab]");
  if (!b) return;
  tab = b.dataset.tab;
  document
    .querySelectorAll("#tabs button")
    .forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  render();
};
$("jobs").onclick = (e) => {
  const b = e.target.closest("button[data-row]");
  if (!b) return;
  const url = data[+b.dataset.row]?.url;
  if (!url) return;
  const kind = b.dataset.kind,
    set = kind === "saved" ? saved : applied;
  set.has(url) ? set.delete(url) : set.add(url);
  try {
    localStorage.setItem("radar-" + kind, JSON.stringify([...set]));
  } catch {}
  render();
  (
    document.querySelector(
      'button[data-row="' + b.dataset.row + '"][data-kind="' + kind + '"]',
    ) || document.querySelector('#tabs [aria-pressed="true"]')
  )?.focus();
};
$("export").onclick = () => {
  const cells = (row) =>
    row
      .map((x) => {
        const s = String(x ?? "");
        return (
          '"' +
          (/^\s*[=+@-]|^[\t\r\n]/.test(s) ? "'" : "") +
          s.replaceAll('"', '""') +
          '"'
        );
      })
      .join(",");
  const csv = [
    cells([
      "Company",
      "Role",
      "Location",
      "Level",
      "Posted",
      "Deadline",
      "Apply URL",
    ]),
    ...shortlisted().map((j) =>
      cells([j.company, j.title, j.city, j.level, j.posted, j.deadline, j.url]),
    ),
  ].join("\r\n");
  const url = URL.createObjectURL(
      new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
    ),
    a = document.createElement("a");
  a.href = url;
  a.download = "job-radar.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
function loadFeed() {
  if (inflight) return inflight;
  loading = true;
  renderFeed();
  inflight = (async () => {
    try {
      const r = await fetch("/api/jobs", { cache: "no-store" });
      if (!r.ok) throw Error("Feed request failed");
      const result = await r.json(),
        stamp = new Date(result.checkedAt);
      if (
        !Array.isArray(result.jobs) ||
        !result.checkedAt ||
        !Number.isFinite(stamp.getTime())
      )
        throw Error("Invalid feed");
      {
        data = result.jobs;
        const filter = $("skill"),
          selected = filter.value;
        filter.length = 1;
        for (const s of [...new Set(data.flatMap((j) => j.skills))].sort())
          filter.add(new Option(s, s));
        filter.value = [...filter.options].some((o) => o.value === selected)
          ? selected
          : "";
      }
      checkedAt = stamp;
      curatedCheckedAt = result.curatedCheckedAt
        ? new Date(result.curatedCheckedAt)
        : null;
      stale = Boolean(result.stale);
      sources = result.sources || [];
      error = false;
    } catch {
      error = true;
    } finally {
      loading = false;
      inflight = null;
      renderFeed();
      render();
    }
  })();
  return inflight;
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) loadFeed();
});
$("retry").onclick = loadFeed;
window.addEventListener("pageshow", (e) => {
  if (e.persisted) loadFeed();
});
render();
loadFeed();
