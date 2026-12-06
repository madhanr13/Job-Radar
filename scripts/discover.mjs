// Maintainer tool: follow links on official careers pages, never construct a
// board slug from a company name. Review output before copying into registry.
import fs from "node:fs/promises";
const candidates = (
  await fs.readFile(
    new URL(process.argv[2] || "./careers.txt", import.meta.url),
    "utf8",
  )
)
  .trim()
  .split(/\r?\n/);
const verified = [];
async function check(line) {
  const [name, site, alias] = line.split("|");
  const response = await fetch("https://" + site, {
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) return;
  const html = (response.url + " " + (await response.text()))
    .replaceAll("\\/", "/")
    .replaceAll("%2F", "/")
    .replaceAll("&amp;", "&");
  const links = [
    ...html.matchAll(
      /(?:job-boards\.greenhouse\.io|boards\.greenhouse\.io|boards-api\.greenhouse\.io\/v1\/boards|jobs(?:\.eu)?\.lever\.co|jobs\.ashbyhq\.com)\/([a-zA-Z0-9_.%-]+)/gi,
    ),
  ];
  for (const [link, board] of links) {
    const clean = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (
      ![clean(name), clean(alias || name)].some(
        (id) => clean(board).includes(id) || clean(board) === id,
      )
    )
      continue;
    const provider = link.includes("lever.co")
      ? "lever"
      : link.includes("ashbyhq")
        ? "ashby"
        : "greenhouse";
    verified.push({
      id: clean(name),
      name,
      domain: new URL("https://" + site).hostname.replace(/^www\./, ""),
      careers: "https://" + site,
      provider,
      board,
      enabled: true,
      evidence: "https://" + link,
      ...(link.includes(".eu.lever") ? { eu: true } : {}),
    });
    return;
  }
}
let i = 0;
await Promise.all(
  Array.from({ length: 5 }, async () => {
    while (i < candidates.length) {
      const line = candidates[i++];
      try {
        await check(line);
      } catch {}
    }
  }),
);
await fs.mkdir(".local", { recursive: true });
await fs.writeFile(
  process.argv[3] || ".local/discovered.json",
  JSON.stringify(
    verified.sort((a, b) => a.name.localeCompare(b.name)),
    null,
    2,
  ),
);
console.log(
  "Verified careers links:",
  verified.length,
  verified.map((x) => x.name).join(", "),
);
