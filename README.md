# Job Radar

For a plain-text architecture overview, a worked example and interview talking points, see [PROJECT_WALKTHROUGH.txt](PROJECT_WALKTHROUGH.txt).

Job Radar helps people find **tech and tech-adjacent jobs in India**. Browse by Indian city, employer, role or experience level without creating a profile. **For you** optionally saves preferences in the browser. India is the scope of the catalog, not a country filter.

## Start locally

Requires Node.js 20+ and npm. From the repository root:

```sh
npm ci
npm run dev
```

Open **http://127.0.0.1:3000**. `npm start` builds and runs without Nodemon. On Windows, `npm.cmd` works if PowerShell blocks `npm.ps1`. To change the port in PowerShell: `$env:PORT=3108`. The launcher binds only to loopback. A cold catalog needs internet access and takes longer than a cached start.

## Measured coverage

The December 6, 2026 snapshot contains **214 distinct India listings from 28 hiring employers** across 77 registered boards plus Remotive. Newly verified sources include Wayground, Hevo Data, Interview Kickstart and AiPrise, alongside Acceldata, Amplitude, Glance and Weave. These are full-catalog counts, not counts of junior vacancies.

The server requires an Indian posting location (country code, country name or identified Indian city). Remote roles qualify only when India is explicitly listed. Employer headquarters, “Worldwide”, “APAC” and unspecified remote eligibility do not qualify on their own. For multi-location requisitions, only India-qualified posting records are grouped and offered as Apply links.

| Source     | Hiring employers | Listings |
| ---------- | ---------------: | -------: |
| Greenhouse |               11 |       56 |
| Ashby      |               10 |       42 |
| Lever      |                7 |      116 |
| Remotive   |      Not counted |        0 |

Boards without matching Indian postings are not counted as hiring employers. This does not imply they have no vacancies elsewhere.

## Refresh and source health

```sh
npm run feed:refresh
```

This command fetches **due** sources and prints counts, failures and empty boards. The project automation **Refresh Job Radar India catalog** starts it daily at **12:00 p.m. Asia/Kolkata** (`0 12 * * *`, 06:30 UTC). The scheduler and machine must be available, but the website need not be open. Noon is the start time, not the time every source finishes. On a fresh installation, configure one scheduler to run `node scripts/measure.mjs` at that time; the automation is external to the repo. Startup and reads catch up after missed runs. A late refresh does not push tomorrow's refresh later. Source-specific failure backoff still applies.

- `GET /api/jobs` returns the India-only catalog, source status and coverage. The same scope applies to CSV and Saved/Applied views.
- `GET /api/health` omits job rows. Check each source's `ok`, `checkedAt` (last success), `attemptedAt`, `nextCheck`, `count` and optional `error`.
- The server uses four concurrent board workers, provider-specific request spacing, request timeouts, Lever pagination, exponential failure backoff and `Retry-After`. Greenhouse and Ashby use their complete-board endpoints.
- Per-board snapshots are stored separately under `.local/global-v2-*.json`. A failed or incomplete refresh retains the last complete board. Cached listings remain visible and labeled; **hiring coverage excludes failed sources**. Successful complete snapshots may retire disappeared listings. Known expired deadlines are excluded.
- Posted, added and verified are different timestamps. ATS update dates are never presented as posting dates. Original location text is retained alongside normalized places. Listing India does not imply sponsorship or work authorization.

## Browsing

The default discovery mix favors source-stated experience minimums below two years, then internships, apprenticeships and junior titles without a higher stated minimum. Within each tier, employers take turns; the newest roles for each employer appear first. The default list includes up to three roles per company and, when early-career picks exist, fewer supplementary roles than early-career picks. Unknown experience is not treated as zero. Use **Experience** to filter for explicit evidence, search a company to see its openings, or choose **Most recent** for the full catalog. Complete source snapshots are still checked to reliably detect closed roles.

Search role, company or skill; combine role, seniority, employment type, work mode, remote eligibility, location, posted and added filters. Shortcuts cover internships, entry-level and remote roles. Filters, collection, order and page are reflected in the URL. Compensation filtering is available when enough listings supply it; there is no sponsorship filter without reliable structured data.

**View details** opens an accessible dialog without leaving the results. It shows available role, requirements, qualifications, skills and company excerpts, with explicit missing-data labels. Greenhouse descriptions are queried on demand for the selected verified job; Lever/Ashby excerpts are prepared on refresh. `/api/job-details?id=...` accepts catalog IDs, not arbitrary source URLs. Chennai is always available under **City**, not among the work/level shortcuts.

Official Apply opens the employer or ATS posting. Remotive entries say **View at source** and retain their source links. Saved and Applied remain browser-local and retain compatibility with existing URL markers; stable IDs are also stored. CSV exports the full filtered result, not just the visible page. No application submission, account sign-in or recruiter messaging occurs.

## Adding an employer

1. Start at the employer's official careers page. Find its actual ATS board link, or verify identity against the existing official board record. Do not derive a board slug from the brand name. Review applicable usage and branding terms; a working endpoint alone does not establish redistribution rights.
2. Add a record in `src/registry.mjs`: stable `id`, `name`, official `domain`, `careers`, `provider`, verified `board`, `evidence`, `enabled`, `attribution`, and `logo`. Existing provider adapters require no new application code. Lever EU boards use `eu: true`. Additional custom posting domains require explicit review.
3. `scripts/discover.mjs` is an optional maintainer aid: it extracts board links from a curated list of official careers pages into `.local/` for review. Its output never automatically enables employers. Neither product-reference site is used for listings, contacts or assets.
4. Run the deterministic tests and a live source check. Inspect original posting links, source health, geographic mappings and counts before release.

Provider documentation: [Greenhouse Job Board API](https://developers.greenhouse.io/job-board.html), [Lever Postings API](https://github.com/lever/postings-api), [Ashby public job postings](https://developers.ashbyhq.com/docs/public-job-posting-api), [Remotive public API](https://github.com/remotive-com/remote-jobs-api). Only metadata and extracted tags are retained; the catalog does not republish full job descriptions.

### Company marks

Cards show a reviewed company icon when available and initials otherwise. Set `logo.url` to the exact PNG and `logo.provenance` to the official page that publishes it. If that page uses a different asset host, pin its hostname in the employer's `logo.assetHost` entry. The Node launcher pins a public DNS result, rejects redirects, enforces format/size/dimension limits, and caches success for 30 days or failure for two days. The browser lazy-loads only the same-origin `/logos/<registered-id>` route.

## Code and tests

| Path                                            | Responsibility                                                    |
| ----------------------------------------------- | ----------------------------------------------------------------- |
| `src/registry.mjs`, `src/providers.mjs`         | Verified directory and read-only adapters                         |
| `src/catalog.mjs`, `src/locations.mjs`          | Posting identity, categories, location normalization and coverage |
| `src/feed.mjs`                                  | Refresh orchestration, per-source snapshots and failures          |
| `src/worker.mjs`                                | Read-only India catalog routes                                    |
| `src/index.html`, `src/app.js`, `src/style.css` | Catalog, filters, personal preferences and responsive UI          |
| `local-server.mjs`, `scripts/logos.mjs`         | Local HTTP service, persistent storage and safe company marks     |
| `src/private/`                                  | Separate legacy owner experience and existing curated contract    |

```sh
npm run build       # Build catalog and private artifacts separately
npm test            # Build, legacy regression checks and catalog offline fixtures
npm run test:live   # Three official boards, one per ATS, including posting-link HTTP checks
npm run test:ui     # With local server running; Edge via playwright-core
```

For UI checks set `TEST_ORIGIN` if using a non-default local port and `BROWSER_CHANNEL=chrome` to use installed Chrome instead of Edge. Tests use temporary browser state in `.local/`, check 320/390/768/1440px widths, and exercise filters, preferences, pagination, Saved/Applied persistence and CSV download. No fixtures are shipped as live jobs.

## Private host and release boundary

`dist/catalog/` contains the India catalog entry point and assets. It has **no curator route, private profile, or access to legacy shortlist keys**. `dist/server/` is the separate legacy private artifact. Its curated read/upsert/removal contract, storage keys and separate `curatedCheckedAt` timestamp remain in place. Do not serve the repository or the whole `dist/` directory as public static files.

The Windows checkout does not contain the hosted access-control configuration or external scheduled producer. The legacy writer relies on that private deployment boundary; never expose it as a standalone public service. Its existing scheduled producer is not duplicated here. Before any release, reconcile the actual hosted writer authentication, verify owner-only access and scheduled updates there, review redistribution permissions, and verify data isolation in a separate authorized preview. No deployment, audience change or automatic release is configured by this upgrade.
