import { recordPerfDebugEvent } from "./consoleDebugBuffer.js";
import { isPerfDiagnosticsEnabled } from "./perfDiagnostics.js";

// The screen spans time our own synchronous code. They cannot see two things:
//
//   1. The style, layout and paint the browser performs AFTER a DOM write. An
//      `innerHTML` assignment returns once the markup is parsed; laying out and
//      painting hundreds of cards happens later, in the next rendering step, so
//      a span that reports 765ms may have cost far more on screen.
//   2. Anything blocking outside an instrumented region - a timer, a promise
//      continuation, image decoding, GC. That time falls in the gaps between
//      spans and is currently invisible.
//
// These observers close both gaps. `longtask` reports any main-thread task over
// 50ms wherever it came from; `event` reports how long a remote press waited
// before its handler could even start, which is what "the UI ignored my button"
// actually is.
const LONG_TASK_SCOPE = "blocking-perf";
// Below roughly four frames a press still feels immediate on a TV, so quieter
// events are not worth a span.
const EVENT_DURATION_THRESHOLD_MS = 64;

let observers = [];

function canObserve(type) {
  return Boolean(
    typeof PerformanceObserver === "function" &&
    Array.isArray(PerformanceObserver.supportedEntryTypes) &&
    PerformanceObserver.supportedEntryTypes.includes(type)
  );
}

function emit(stage, data) {
  try {
    console.info(`[${LONG_TASK_SCOPE}] ${stage}`, data);
  } catch (_) {}
  try {
    recordPerfDebugEvent(LONG_TASK_SCOPE, stage, data);
  } catch (_) {}
}

function round(value) {
  return Number(Number(value || 0).toFixed(1));
}

function observeLongTasks() {
  if (!canObserve("longtask")) {
    return null;
  }
  const observer = new PerformanceObserver((list) => {
    if (!isPerfDiagnosticsEnabled()) {
      return;
    }
    list.getEntries().forEach((entry) => {
      emit("longTask", {
        ms: round(entry.duration),
        startTime: round(entry.startTime),
        // "self" means this frame's own script; an iframe/container name points
        // elsewhere.
        source: String(entry.attribution?.[0]?.name || entry.name || "")
      });
    });
  });
  observer.observe({ type: "longtask", buffered: true });
  return observer;
}

function observeEvents() {
  if (!canObserve("event")) {
    return null;
  }
  const observer = new PerformanceObserver((list) => {
    if (!isPerfDiagnosticsEnabled()) {
      return;
    }
    list.getEntries().forEach((entry) => {
      const processingStart = Number(entry.processingStart || 0);
      const processingEnd = Number(entry.processingEnd || 0);
      const start = Number(entry.startTime || 0);
      emit("inputLatency", {
        name: String(entry.name || ""),
        ms: round(entry.duration),
        // Time the press sat in the queue because the main thread was busy.
        // This is the blocked time the screen spans cannot report.
        inputDelay: round(processingStart - start),
        // Time inside our own handler.
        processing: round(processingEnd - processingStart),
        // Time from handler end to the frame the viewer actually saw.
        presentation: round(start + Number(entry.duration || 0) - processingEnd)
      });
    });
  });
  observer.observe({
    type: "event",
    buffered: true,
    durationThreshold: EVENT_DURATION_THRESHOLD_MS
  });
  return observer;
}

export function startMainThreadMonitor() {
  if (observers.length || !isPerfDiagnosticsEnabled()) {
    return false;
  }
  try {
    observers = [observeLongTasks(), observeEvents()].filter(Boolean);
  } catch (_) {
    observers = [];
  }
  return observers.length > 0;
}

export function stopMainThreadMonitor() {
  observers.forEach((observer) => {
    try {
      observer.disconnect();
    } catch (_) {}
  });
  observers = [];
}

// Self-start so a launch with diagnostics already on is covered from the first
// frame; the Console debug toggle starts it for a mid-session enable.
startMainThreadMonitor();
