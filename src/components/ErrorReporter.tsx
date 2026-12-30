"use client";

// Errors in someone's browser (1.31.0), told to the server for Settings →
// System → Diagnostics: the message, the scripts it came through and the
// kind of page, never who or what was on it (lib/diag/journal). Five
// different ones per page load at most; what a browser extension or an
// interrupted request throws is nobody's bug here. Mounted once in the (app)
// layout; the two error pages call reportError themselves.

import { useEffect } from "react";

const IGNORED = /ResizeObserver loop|^Script error|AbortError|The operation was aborted|signal is aborted|NEXT_(?:REDIRECT|NOT_FOUND|HTTP_ERROR)|Failed to fetch|NetworkError when attempting|Load failed|Minified React error #(?:418|423|425)/;
const EXTENSION = /(?:chrome|moz|safari-web)-extension:\/\//;
const told = new Set<string>();

export function reportError(e: unknown): void {
  try {
    const err = e as { name?: unknown; message?: unknown; stack?: unknown } | null;
    const message = typeof err?.message === "string" ? err.message : String(e);
    const stack = typeof err?.stack === "string" ? err.stack : "";
    const said = typeof err?.name === "string" && err.name !== "Error" ? `${err.name}: ${message}` : message;
    if (!message || IGNORED.test(said) || EXTENSION.test(stack) || told.has(message) || told.size >= 5) return;
    told.add(message);
    void fetch("/api/client-errors", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: said.slice(0, 1000), stack: stack.slice(0, 6000), path: location.pathname }),
    }).catch(() => undefined);
  } catch {
    /* reporting an error never makes another */
  }
}

export function ErrorReporter() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => reportError(e.error ?? e.message);
    const onRejection = (e: PromiseRejectionEvent) => reportError(e.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
