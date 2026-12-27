// Designed with Claude (Anthropic)
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRecords, parseCsv } from "./epoch-eci-fetch.mjs";

const HEAD = 'Model,Display name,eci,eci_ci_low,eci_ci_high,date,Organization,Country (of organization),Model accessibility\n';
const csv = (gpt5 = "150.0") => HEAD +
  "a,Claude 3.5 Sonnet,130.0,,,2024-06-20,Anthropic,United States of America,API access\n" +
  `b,GPT-5,${gpt5},,,2025-08-07,OpenAI,United States of America,API access\n` +
  "c,GPT-5 mini,140.0,138,142,2025-08-08,OpenAI,United States of America,API access\n" +
  '"d","Big, One",151.26,149,153,2025-10-01,"Google DeepMind,Google",United States of America,Limited access\n' +
  "e,Qwen,141.0,139,143,2025-11-01,Alibaba,China,Open weights\n";

test("keeps each lab's record setters and marks the frontier", () => {
  const r = buildRecords(parseCsv(csv()));
  assert.deepEqual(r.map((x) => [x.model, x.lab, x.frontier]), [
    ["Claude 3.5 Sonnet", "Anthropic", true], ["GPT-5", "OpenAI", true],
    ["Big, One", "Google", true], ["Qwen", "Chinese labs", false],
  ]);
  assert.equal(r[0].ciLow, null, "a fixed point has no range");
  assert.equal(r[2].score, 151.3);
  assert.equal(r[2].limitedAccess, true);
});

test("a moved fixed point or a renamed column stops the job", () => {
  assert.throws(() => buildRecords(parseCsv(csv("148.0"))), /scale has changed/);
  assert.throws(() => buildRecords(parseCsv(csv().replace("eci_ci_low", "low"))), /missing columns/);
});
