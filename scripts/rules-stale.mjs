// Flags rulebook sources whose checked_on is older than maxDays (spec 6.4). Age never fails CI.
// Usage: node scripts/rules-stale.mjs [--json]
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

const DAY = 86_400_000;
const utc = (iso) => Date.UTC(...iso.split("-").map((n, i) => (i === 1 ? Number(n) - 1 : Number(n))));

/** rulebook: { file, sources: { [id]: { checked_on } } }[]. Returns sources older than maxDays. */
export function staleSources(rulebook, today, maxDays = 120) {
  const out = [];
  for (const { file, sources } of rulebook) {
    for (const [sourceId, s] of Object.entries(sources ?? {})) {
      if ((utc(today) - utc(s.checked_on)) / DAY > maxDays) out.push({ file, sourceId, checked_on: s.checked_on });
    }
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "content", "occasions");
  const rulebook = readdirSync(dir).filter((f) => f.endsWith(".json")).sort()
    .map((file) => ({ file, sources: JSON.parse(readFileSync(join(dir, file), "utf8")).sources }));
  const stale = staleSources(rulebook, new Date().toISOString().slice(0, 10));
  if (process.argv.includes("--json")) console.log(JSON.stringify(stale));
  else if (!stale.length) console.log("All rulebook sources were checked in the last 120 days.");
  else for (const s of stale) console.log(`${s.file} ${s.sourceId}: checked ${s.checked_on}`);
  process.exitCode = 0;
}
