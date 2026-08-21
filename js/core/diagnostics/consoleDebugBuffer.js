const MAX_EVENTS = 300;
// Perf spans are emitted far more often than warnings - a single screen change
// produces several. They get their own budget so enabling diagnostics can never
// push the warnings and errors this screen exists for out of the buffer.
const MAX_PERF_EVENTS = 400;
const MAX_ARGUMENT_LENGTH = 6000;
const MAX_MESSAGE_LENGTH = 16000;

const events = [];
const perfEvents = [];
const listeners = new Set();

let nextEventId = 1;
let installed = false;
let originalWarn = null;
let originalError = null;

function truncate(value, maxLength) {
  const text = String(value ?? "");
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, Math.max(0, maxLength - 1))}…`;
}

function formatError(value) {
  return String(value?.stack || value?.message || value);
}

function formatObject(value) {
  const seen = new Set();
  try {
    return JSON.stringify(
      value,
      (_, nestedValue) => {
        if (nestedValue instanceof Error) {
          return formatError(nestedValue);
        }
        if (typeof nestedValue === "bigint") {
          return `${nestedValue.toString()}n`;
        }
        if (typeof nestedValue === "function") {
          return `[Function ${nestedValue.name || "anonymous"}]`;
        }
        if (nestedValue && typeof nestedValue === "object") {
          if (seen.has(nestedValue)) {
            return "[Circular]";
          }
          seen.add(nestedValue);
        }
        return nestedValue;
      },
      2
    );
  } catch (_) {
    return Object.prototype.toString.call(value);
  }
}

function formatConsoleArgument(value) {
  if (value instanceof Error) {
    return truncate(formatError(value), MAX_ARGUMENT_LENGTH);
  }
  if (typeof value === "string") {
    return truncate(value, MAX_ARGUMENT_LENGTH);
  }
  if (value === undefined) {
    return "undefined";
  }
  if (value === null) {
    return "null";
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (typeof value === "bigint") {
    return `${value.toString()}n`;
  }
  if (typeof value === "symbol") {
    return String(value);
  }
  if (typeof value === "function") {
    return `[Function ${value.name || "anonymous"}]`;
  }
  return truncate(formatObject(value), MAX_ARGUMENT_LENGTH);
}

function notifyListeners() {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch (_) {}
  });
}

function buildEvent(level, args) {
  const timestamp = Date.now();
  const formattedArgs = Array.prototype.slice.call(args || []).map(formatConsoleArgument);
  return {
    id: nextEventId++,
    level,
    timestamp,
    isoTime: new Date(timestamp).toISOString(),
    args: formattedArgs,
    message: truncate(formattedArgs.join(" "), MAX_MESSAGE_LENGTH)
  };
}

function captureConsoleEvent(level, args) {
  events.push(buildEvent(level, args));
  if (events.length > MAX_EVENTS) {
    events.splice(0, events.length - MAX_EVENTS);
  }
  notifyListeners();
}

// Entry point for flag-gated performance spans. Callers already decide whether
// diagnostics are enabled, so this records unconditionally when reached.
export function recordPerfDebugEvent(scope, stage, data = null) {
  const label = `[${String(scope || "perf")}] ${String(stage || "")}`.trim();
  perfEvents.push(buildEvent("perf", data === null ? [label] : [label, data]));
  if (perfEvents.length > MAX_PERF_EVENTS) {
    perfEvents.splice(0, perfEvents.length - MAX_PERF_EVENTS);
  }
  // Deliberately does NOT notify listeners. The Console debug screen re-renders
  // its whole list on notification, that render is itself a long task, and the
  // long-task observer would record it as another perf event - a self-sustaining
  // loop that spins at roughly 1.3Hz while the screen sits idle and buries the
  // real spans. The screen reads this buffer when it mounts instead.
}

export function getPerfDebugEventCount() {
  return perfEvents.length;
}

export function installConsoleDebugBuffer() {
  if (installed) {
    return;
  }
  const consoleRef = globalThis.console;
  if (!consoleRef) {
    return;
  }
  installed = true;
  originalWarn = typeof consoleRef.warn === "function" ? consoleRef.warn : function () {};
  originalError = typeof consoleRef.error === "function" ? consoleRef.error : function () {};

  consoleRef.warn = function (...args) {
    captureConsoleEvent("warn", args);
    return originalWarn.apply(this, args);
  };

  consoleRef.error = function (...args) {
    captureConsoleEvent("error", args);
    return originalError.apply(this, args);
  };
}

// Both buffers share one id sequence, so merging by id restores the order the
// events actually happened in.
export function getConsoleDebugEvents({ includePerf = true } = {}) {
  const merged = includePerf ? [...events, ...perfEvents] : [...events];
  return merged
    .sort((left, right) => left.id - right.id)
    .map((event) => ({
      ...event,
      args: [...event.args]
    }));
}

export function subscribeToConsoleDebugEvents(listener) {
  if (typeof listener !== "function") {
    return () => {};
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

installConsoleDebugBuffer();
