import { recordPerfDebugEvent } from "./consoleDebugBuffer.js";
import { isPerfDiagnosticsEnabled } from "./perfDiagnostics.js";

export function perfNow() {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

// One span emitter per screen. Every method is a no-op while diagnostics are
// off, so instrumenting a hot path costs a single boolean read.
export function createPerfLogger(scope) {
  const label = String(scope || "perf");
  return {
    enabled() {
      return isPerfDiagnosticsEnabled();
    },
    // Returns 0 when disabled so the paired `since()` yields nothing useful and
    // no timing work is done.
    start() {
      return isPerfDiagnosticsEnabled() ? perfNow() : 0;
    },
    since(startedAt) {
      return Number((perfNow() - Number(startedAt || 0)).toFixed(2));
    },
    log(stage, data = {}) {
      if (!isPerfDiagnosticsEnabled()) {
        return;
      }
      try {
        console.info(`[${label}] ${stage}`, data);
      } catch (_) {}
      try {
        // A retail TV has no attached console, so the span also goes to the
        // in-app Console debug screen where a reporter can read it back.
        recordPerfDebugEvent(label, stage, data);
      } catch (_) {}
    }
  };
}
