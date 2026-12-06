import assert from "node:assert/strict";
import registry from "../src/registry.mjs";
import { readBoard } from "../src/providers.mjs";
import { normalize } from "../src/catalog.mjs";
for (const id of ["stripe", "openai", "tala"]) {
  const source = registry.find((s) => s.id === id),
    rows = await readBoard(source);
  const jobs = rows
    .map((row) => normalize(row, source, new Date().toISOString()))
    .filter(Boolean);
  assert.ok(jobs.length, source.name + " has no catalog openings");
  const j = jobs.find((j) => /engineer/i.test(j.title)) || jobs[0];
  const response = await fetch(j.url, { signal: AbortSignal.timeout(20000) });
  assert.ok(
    response.ok,
    `${source.name} original listing returned ${response.status}`,
  );
  await response.body?.cancel();
  console.log(
    `${source.name} (${source.provider}): ${jobs.length} openings; example: ${j.title} | ${j.location} | ${j.url} | HTTP ${response.status}`,
  );
}
