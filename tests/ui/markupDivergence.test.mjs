import assert from "node:assert/strict";
import { test } from "node:test";
import {
  describeMarkupDivergence,
  findFirstDifferenceIndex,
  stripTransientRenderClasses
} from "../../js/core/diagnostics/markupDivergence.js";

const withEnterClass = '<div class="home-route-content home-route-content-enter"><b>Row</b></div>';
const withoutEnterClass = '<div class="home-route-content"><b>Row</b></div>';

test("finds no difference between identical markup", () => {
  assert.equal(findFirstDifferenceIndex(withoutEnterClass, withoutEnterClass), -1);
  const divergence = describeMarkupDivergence(withoutEnterClass, withoutEnterClass);
  assert.equal(divergence.changed, false);
  assert.equal(divergence.transientClassesOnly, false);
  assert.equal(divergence.previousContext, "");
});

test("reports the offset where markup first diverges", () => {
  assert.equal(findFirstDifferenceIndex("abcdef", "abcXef"), 3);
  assert.equal(findFirstDifferenceIndex("abc", "abcdef"), 3);
});

test("strips route-enter classes so only content differences remain", () => {
  assert.equal(
    stripTransientRenderClasses(withEnterClass),
    stripTransientRenderClasses(withoutEnterClass)
  );
});

test("flags a rebuild caused only by the route-enter animation class", () => {
  const divergence = describeMarkupDivergence(withoutEnterClass, withEnterClass);
  assert.equal(divergence.changed, true);
  assert.equal(divergence.transientClassesOnly, true);
});

test("does not flag a genuine content change as transient", () => {
  const changedContent = withEnterClass.replace("Row", "Other");
  const divergence = describeMarkupDivergence(withoutEnterClass, changedContent);
  assert.equal(divergence.changed, true);
  assert.equal(divergence.transientClassesOnly, false);
});

test("includes bounded context around the first difference", () => {
  const divergence = describeMarkupDivergence("a".repeat(200), `${"a".repeat(150)}Z`, {
    contextRadius: 10
  });
  assert.equal(divergence.firstDiffIndex, 150);
  assert.equal(divergence.previousLength, 200);
  assert.equal(divergence.nextLength, 151);
  assert.ok(divergence.nextContext.endsWith("Z"));
  assert.ok(divergence.previousContext.length <= 20);
});
