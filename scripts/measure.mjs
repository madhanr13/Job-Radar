import { fileBucket } from "./file-bucket.mjs";
import { getFeed } from "../src/feed.mjs";
// Shares only catalog snapshots with the local preview; respects TTLs.
const env = { BUCKET: fileBucket(new URL("../.local/", import.meta.url)) };
const { coverage, sources, checkedAt } = await getFeed(env);
console.log(
  JSON.stringify(
    {
      checkedAt,
      ...coverage,
      boards: sources.length - 1,
      failures: sources.filter((s) => !s.ok).map((s) => [s.name, s.error]),
      zero: sources.filter((s) => s.ok && !s.count).map((s) => s.name),
    },
    null,
    2,
  ),
);
