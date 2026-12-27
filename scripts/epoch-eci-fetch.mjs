// Designed with Claude (Anthropic)
//
// epoch-eci-fetch: the Epoch Capabilities Index, reduced to each major lab's record setters.
//
// SOURCE. https://epoch.ai/data/eci_scores.csv, CC BY 4.0, FREE, no key. Credit Epoch AI.
//
// THE SCALE HAS TWO FIXED POINTS: Claude 3.5 Sonnet is 130 and GPT-5 is 150. Everything
// else is estimated between and beyond them and is RE-ESTIMATED as results arrive, so old
// scores move a little from day to day. The whole file is therefore replaced each time,
// never appended to. If either fixed point is not where it should be, the scale has
// changed and this job fails rather than publishing numbers on a different ruler.
//
// WHAT IS KEPT. A model is kept when it beat everything its own lab had released before it.
// That is the "major models" rule: it needs no hand-picked list and drops mini versions.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { fetchWithRetry } from "./lib.mjs";

const URL_CSV = "https://epoch.ai/data/eci_scores.csv";
export const ANCHORS = { "Claude 3.5 Sonnet": 130, "GPT-5": 150 };
const MIN_ROWS = 200;

/** RFC 4180 parse: quoted fields may hold commas, quotes and line breaks. */
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter((r) => r.length === head.length)
    .map((r) => Object.fromEntries(head.map((h, i) => [h.replace(/^\uFEFF/, ""), r[i]])));
}

/** The labs drawn. Chinese labs share one line: individually they are too close to read. */
export function labOf(row) {
  const org = row["Organization"];
  if (org === "OpenAI" || org === "Anthropic" || org === "xAI") return org;
  if (/^Google/.test(org)) return "Google";
  if (org === "Meta AI") return "Meta";
  if (row["Country (of organization)"] === "China") return "Chinese labs";
  return null;
}

const round1 = (v) => Math.round(v * 10) / 10;

export function buildRecords(rows) {
  const need = ["Display name", "eci", "eci_ci_low", "eci_ci_high", "date", "Organization", "Country (of organization)", "Model accessibility"];
  const missing = need.filter((k) => !(k in (rows[0] ?? {})));
  if (missing.length) throw new Error(`missing columns: ${missing.join(", ")}`);
  for (const [model, value] of Object.entries(ANCHORS)) {
    const got = Number(rows.find((r) => r["Display name"] === model)?.eci);
    if (Math.abs(got - value) > 0.05) throw new Error(`${model} is ${got}, expected ${value}: the scale has changed`);
  }
  const dated = rows
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && Number.isFinite(parseFloat(r.eci)))
    .sort((a, b) => a.date.localeCompare(b.date) || Number(b.eci) - Number(a.eci));
  let frontier = -Infinity;
  const best = {};
  const records = [];
  for (const r of dated) {
    const eci = Number(r.eci);
    const setsFrontier = eci > frontier;
    if (setsFrontier) frontier = eci;
    const lab = labOf(r) ?? (setsFrontier ? r["Organization"] : null);
    if (!lab || eci <= (best[lab] ?? -Infinity)) continue;
    best[lab] = eci;
    // The two fixed points have no range: they are fixed by definition.
    const low = parseFloat(r.eci_ci_low), high = parseFloat(r.eci_ci_high);
    records.push({
      model: r["Display name"], lab, organization: r["Organization"], releaseDate: r.date,
      score: round1(eci),
      ciLow: Number.isFinite(low) ? round1(low) : null, ciHigh: Number.isFinite(high) ? round1(high) : null,
      frontier: setsFrontier,
      limitedAccess: /limited|unreleased/i.test(r["Model accessibility"]),
    });
  }
  return records;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const out = path.join(root, "data", "epoch", "eci.json");
  try {
    const res = await fetchWithRetry(URL_CSV, { label: "Epoch ECI" });
    const rows = parseCsv(await res.text());
    if (rows.length < MIN_ROWS) throw new Error(`${rows.length} models, expected at least ${MIN_ROWS}`);
    const records = buildRecords(rows);
    for (const lab of ["OpenAI", "Anthropic", "Google"]) {
      if (!records.some((r) => r.lab === lab)) throw new Error(`no ${lab} models: the organization names have changed`);
    }
    const body = {
      schemaVersion: 1,
      source: "Epoch AI, Epoch Capabilities Index (CC BY 4.0)",
      sourceUrl: "https://epoch.ai/benchmarks/eci",
      dataUrl: URL_CSV,
      fixedPoints: ANCHORS,
      modelsInIndex: rows.length,
      records,
    };
    const { lastRefreshed, ...prior } = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : {};
    if (JSON.stringify(prior) === JSON.stringify(body)) {
      console.log("epoch-eci-fetch: no change");
    } else {
      mkdirSync(path.dirname(out), { recursive: true });
      writeFileSync(out, JSON.stringify({ ...body, lastRefreshed: new Date().toISOString().slice(0, 10) }, null, 2) + "\n");
      const top = records.filter((r) => r.frontier).at(-1);
      console.log(`epoch-eci-fetch: ${records.length} of ${rows.length} models kept; top is ${top.model} at ${top.score}`);
    }
  } catch (err) {
    console.error(`epoch-eci-fetch FATAL: ${err.message ?? err}`);
    process.exit(1);
  }
}
