// Designed with Claude (Anthropic)
import { test } from "node:test";
import assert from "node:assert/strict";
import { beigeBookText, fomcText } from "./news.mjs";

const long = "Activity rose slightly on balance, while contacts pointed to energy costs as a drag on hiring plans.";

test("the FOMC statement stops before the vote", () => {
  const t = fomcText(`<p>For release at 2:00 p.m.</p><p>${long}</p><p>${long} Second.</p><p>Voting for the monetary policy action were several members whose names are listed at length here.</p>`);
  assert.match(t, /Second\./);
  assert.ok(!/Voting/.test(t));
  assert.equal(fomcText(`<p>${long}</p>`), null, "an unrecognised page is a failure, not a guess");
});

test("the Beige Book gives activity and labor markets, in either heading layout", () => {
  for (const h of [
    `<h4>Overall Economic Activity</h4><p>${long}</p><h4>Labor Markets</h4><p>${long} Labor.</p><h4>Prices</h4><p>${long} Prices.</p>`,
    `<p><strong>Overall Economic Activity</strong><br/>${long}</p><p><strong>Labor Markets</strong><br/>${long} Labor.</p><p><strong>Prices</strong><br/>${long} Prices.</p>`,
  ]) {
    const t = beigeBookText(h);
    assert.match(t, /Labor\./);
    assert.ok(!/Prices\./.test(t));
  }
  assert.equal(beigeBookText("<p>Nothing here</p>"), null);
});
