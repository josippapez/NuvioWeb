// Diagnostics helpers for the screen render paths. These exist to answer a
// single question while performance diagnostics are enabled: when a render
// rewrites the DOM, what actually changed? A render that rebuilds every card
// because of a transient animation class costs the same as a genuine content
// update, and the two are indistinguishable from timings alone.
//
// Nothing here runs unless the debug flag is set, and nothing here influences
// rendering.

// Classes applied for one render to drive a route-enter animation. They are
// removed again at the end of that render, so they routinely differ between two
// otherwise identical markup strings.
export const TRANSIENT_RENDER_CLASSES = Object.freeze([
  "home-route-content-enter",
  "nuvio-route-slide-enter",
  "home-row-enter"
]);

export function stripTransientRenderClasses(markup = "", classes = TRANSIENT_RENDER_CLASSES) {
  const source = String(markup ?? "");
  const stripped = (Array.isArray(classes) ? classes : []).reduce((text, className) => {
    const token = String(className || "");
    if (!token) {
      return text;
    }
    // Take any whitespace that separated the token from its neighbour with it,
    // so `class="a b-enter"` normalizes to exactly `class="a"`.
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return text.replace(new RegExp(`\\s*${escaped}`, "g"), "");
  }, source);
  // Both sides are normalized identically, so collapsing the remaining
  // whitespace cannot hide a content difference.
  return stripped.replace(/\s+/g, " ").trim();
}

export function findFirstDifferenceIndex(previous = "", next = "") {
  const left = String(previous ?? "");
  const right = String(next ?? "");
  const shared = Math.min(left.length, right.length);
  for (let index = 0; index < shared; index += 1) {
    if (left[index] !== right[index]) {
      return index;
    }
  }
  return left.length === right.length ? -1 : shared;
}

// Reports what separates the markup already in the DOM from the markup a render
// just produced, so a `domWrite: true` span can be read as "real content
// changed" or "only a transient class changed".
export function describeMarkupDivergence(previous, next, { contextRadius = 60 } = {}) {
  const left = String(previous ?? "");
  const right = String(next ?? "");
  const firstDiffIndex = findFirstDifferenceIndex(left, right);
  const changed = firstDiffIndex !== -1;
  const radius = Math.max(0, Number(contextRadius) || 0);
  const sliceAt = (text) =>
    changed ? text.slice(Math.max(0, firstDiffIndex - radius), firstDiffIndex + radius) : "";

  return {
    changed,
    previousLength: left.length,
    nextLength: right.length,
    firstDiffIndex,
    previousContext: sliceAt(left),
    nextContext: sliceAt(right),
    // True when the DOM was rebuilt purely because of a route-enter animation
    // class - the rebuild produced no content the viewer could see change.
    transientClassesOnly:
      changed && stripTransientRenderClasses(left) === stripTransientRenderClasses(right)
  };
}
