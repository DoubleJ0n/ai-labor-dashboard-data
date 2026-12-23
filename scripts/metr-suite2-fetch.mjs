// Designed with Claude (Anthropic)
//
// metr-suite2-fetch: METR's Q4 2026 time horizons, on the TH1.1 + TH2 task suites.
//
// WHY A SECOND FILE. METR stopped updating the TH1.1 feed that metr-fetch reads; its last
// new model was added in May 2026 and the page has said "no longer actively updated"
// since 2026-09-08. The 2026-11-20 report measures newer models on a harder combined
// suite and re-estimates the older ones, so its numbers are a DIFFERENT RULER. They are
// kept in their own file and must never be appended to time_horizons.json.
//
// SOURCE. The report attaches each chart's data as JSON. File names are content hashes,
// so a revised chart gets a new name and this job then fails loud on a 404 rather than
// reading something else. FREE, no key. A new report means registering new URLs here.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { fetchWithRetry, parseJsonOrThrow } from "./lib.mjs";

const REPORT_URL = "https://metr.org/blog/2026-11-20-q4-2026-capability-update/";
const PUBLISHED = "2026-11-20";
const BASE = "https://metr.org/assets/images/q4-2026-capability-update/";

// `chart` is METR's own id inside each file: proof the hash still names what we think.
const FEEDS = [
  {
    key: "combined_p50", file: "cad6b5d98261f80c.json", chart: "headline/panel2",
    series: "TH1.1 and TH2", label: "TH1.1 and TH2 combined", reliabilityPct: 50, minRecords: 12,
  },
  {
    key: "th2_p80", file: "1dfa453dcd603b2d.json", chart: "th_trends/separate_task_sets_p80",
    series: "TH2 (Verifiable)", label: "TH2, verifiable tasks", reliabilityPct: 80, minRecords: 8,
  },
];

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(root, "data", "metr", "time_horizons_suite2.json");
const fail = (m) => { console.error(`metr-suite2-fetch FATAL: ${m}`); process.exit(1); };

function labOf(model) {
  if (/^Claude/.test(model)) return "Anthropic";
  if (/^(GPT|o\d)/.test(model)) return "OpenAI";
  if (/^Gemini/.test(model)) return "Google";
  return fail(`no lab registered for model "${model}"`);
}

const round = (v) => Math.round(v * 100) / 100;

async function load(feed) {
  const url = BASE + feed.file;
  const res = await fetchWithRetry(url, { label: `METR ${feed.key}` });
  const doc = parseJsonOrThrow(await res.text(), `METR ${feed.key}`);
  if (doc.chart !== feed.chart) fail(`${feed.file} is chart "${doc.chart}", expected "${feed.chart}"`);
  const panel = doc.panels?.[0];
  if (panel?.y?.unit !== "minutes") fail(`${feed.key}: y unit is "${panel?.y?.unit}", expected minutes`);
  const table = (name) => panel.tables?.find((t) => t.name === name)?.rows ?? [];
  const rows = table("models").filter((r) => r.series === feed.series);
  if (rows.length < feed.minRecords) fail(`${feed.key}: ${rows.length} models, expected at least ${feed.minRecords}`);
  const records = rows.map((r) => {
    const nums = [r.horizon_minutes_low_95, r.horizon_minutes, r.horizon_minutes_high_95];
    if (!nums.every((n) => Number.isFinite(n) && n > 0) || nums[0] > nums[1] || nums[1] > nums[2]) {
      fail(`${feed.key}: unusable horizon for ${r.model}: ${nums.join(" / ")}`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.released)) fail(`${feed.key}: bad release date for ${r.model}`);
    return {
      model: r.model, lab: labOf(r.model), releaseDate: r.released, frontier: r.frontier === true,
      horizonMin: round(nums[1]), ciLowMin: round(nums[0]), ciHighMin: round(nums[2]),
    };
  }).sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));
  if (new Set(records.map((r) => r.model)).size !== records.length) fail(`${feed.key}: duplicate model`);
  const trend = table("frontier trends").find((t) => t.series === feed.series);
  if (!trend || !Number.isFinite(trend.doubling_months)) fail(`${feed.key}: no published trend`);
  return {
    key: feed.key, label: feed.label, reliabilityPct: feed.reliabilityPct, dataUrl: url,
    doublingMonths: round(trend.doubling_months),
    doublingLow95: round(trend.doubling_months_low_95), doublingHigh95: round(trend.doubling_months_high_95),
    records,
  };
}

const series = [];
for (const f of FEEDS) series.push(await load(f));

const body = {
  schemaVersion: 1,
  source: "METR, Q4 2026 capability update",
  sourceUrl: REPORT_URL,
  published: PUBLISHED,
  note: "A different ruler from time_horizons.json: harder tasks, and older models re-estimated. Never merge the two.",
  series,
};
const prior = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : null;
if (prior) {
  const { lastRefreshed, ...rest } = prior;
  if (JSON.stringify(rest) === JSON.stringify(body)) { console.log("metr-suite2-fetch: no change"); process.exit(0); }
}
writeFileSync(OUT, JSON.stringify({ ...body, lastRefreshed: new Date().toISOString().slice(0, 10) }, null, 2) + "\n");
console.log(`metr-suite2-fetch: ${series.map((s) => `${s.key} ${s.records.length}`).join(", ")}`);
