import { LocalStore } from "../storage/localStore.js";

// Performance diagnostics were previously reachable only by building the app
// with `__NUVIO_DEBUG_HOME_PERF__` pre-set, which meant the person who can
// actually reproduce a slowdown could never capture it. The persisted flag lets
// a reporter turn the spans on from the Console debug screen on a normal build.
//
// The value is held in memory and checked per call rather than frozen at module
// load, so toggling it records immediately - a diagnostic that only starts after
// an app restart is one most reporters never get working.
export const PERF_DIAGNOSTICS_STORAGE_KEY = "debug_perf_diagnostics_enabled";

function hasStorage() {
  return typeof localStorage !== "undefined";
}

function readPersistedFlag() {
  if (!hasStorage()) {
    return false;
  }
  try {
    return Boolean(LocalStore.get(PERF_DIAGNOSTICS_STORAGE_KEY, false));
  } catch (_) {
    return false;
  }
}

const forcedByBuild = Boolean(
  globalThis.__NUVIO_DEBUG_PERF__ ||
  globalThis.__NUVIO_DEBUG_HOME_PERF__ ||
  globalThis.__NUVIO_DEBUG_ROUTER_PERF__
);

let enabled = forcedByBuild || readPersistedFlag();

// Hot render paths call this, so it stays a plain in-memory read - no storage
// access per span.
export function isPerfDiagnosticsEnabled() {
  return enabled;
}

export function isPerfDiagnosticsPersisted() {
  return readPersistedFlag();
}

export function setPerfDiagnosticsPersisted(next) {
  const value = Boolean(next);
  if (hasStorage()) {
    LocalStore.set(PERF_DIAGNOSTICS_STORAGE_KEY, value);
  }
  // A build-time override cannot be switched off from the UI.
  enabled = forcedByBuild || value;
  return value;
}
