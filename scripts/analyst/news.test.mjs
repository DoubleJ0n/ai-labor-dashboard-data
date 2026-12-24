// Designed with Claude (Anthropic)
import { test } from "node:test";
import assert from "node:assert/strict";
import { beigeBookText, fomcText } from "./news.mjs";

const long = "Activity rose slightly on balance, while contacts pointed to energy costs as a drag on hiring plans.";

test("the FOMC statement is found with the vote before it or after it", () => {
  const act = "<p>Economic activity is expanding at a pace that members describe in words long enough to count here.</p>";
  const old = fomcText(`<p>For release at 2:00 p.m.</p>${act}<p>${long}</p><p>Voting for the monetary policy action were several members whose names are listed at length here.</p>`);
  const now = fomcText(`<p>The Federal Open Market Committee approved the following statement for release by a vote of 12-0 at its meeting:</p><p>${long}</p>${act}<p>${long} Last.</p><p>For media inquiries, please email the press office or call the number that is listed on this page.</p>`);
  for (const t of [old, now]) {
    assert.match(t, /Economic activity is expanding/);
    assert.ok(!/vote|Voting|media inquiries/.test(t));
  }
  assert.match(now, /Last\./);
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
