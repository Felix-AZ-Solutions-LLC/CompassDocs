// "Take it back" (1.29.0): the shared Undo of a notice (components/toast-undo).
// The reverse call's answer becomes one plain sentence, whatever shape it has;
// a second press does nothing; the page is refreshed; and nothing in the app
// builds its own Undo button any more.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/toast-undo.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { settleUndo, toastUndo, UNDO_FALLBACK, UNDO_TTL_MS } from "../src/components/toast-undo";
import type { Toast } from "../src/components/Toasts";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** toast() dispatches on window: a stand-in that keeps what was shown. */
function listen(): Toast[] {
  const shown: Toast[] = [];
  const target = new EventTarget();
  target.addEventListener("cdc:toast", (e) => shown.push((e as CustomEvent<Toast>).detail));
  (globalThis as unknown as { window: unknown }).window = target;
  return shown;
}

test("the answer of the reverse call becomes one sentence", async () => {
  assert.deepEqual(await settleUndo(async () => json(200, {}), { done: "Restored." }), { ok: true, text: "Restored." });
  assert.deepEqual(await settleUndo(async () => json(200, {})), { ok: true, text: "Undone." });
  // The server's own reason wins over the fallback.
  assert.deepEqual(await settleUndo(async () => json(403, { error: "You don't have edit access to this space." }), { fallback: "No." }), {
    ok: false,
    text: "You don't have edit access to this space.",
  });
  assert.deepEqual(await settleUndo(async () => new Response("<html>", { status: 502 }), { fallback: "Couldn't restore it." }), { ok: false, text: "Couldn't restore it." });
  assert.deepEqual(await settleUndo(async () => ({ ok: false, text: "2 of 3 restored." })), { ok: false, text: "2 of 3 restored." });
  assert.deepEqual(await settleUndo(async () => ({ ok: false })), { ok: false, text: UNDO_FALLBACK });
});

test("a dropped connection is a failure with the fallback, never an unhandled error", async () => {
  const outcome = await settleUndo(async () => {
    throw new TypeError("Failed to fetch");
  });
  assert.deepEqual(outcome, { ok: false, text: UNDO_FALLBACK });
});

test("a reverse call that told the person itself adds no second notice", async () => {
  assert.deepEqual(await settleUndo(() => undefined), { ok: true });
  assert.deepEqual(await settleUndo(async () => false), { ok: false });
});

test("the notice: Undo, long enough, runs once, tells, runs after(), refreshes", async () => {
  const shown = listen();
  let calls = 0;
  let refreshed = 0;
  const order: string[] = [];
  toastUndo(
    "Moved to the Trash.",
    async () => {
      calls++;
      return json(200, {});
    },
    { done: "Restored.", after: (ok) => void order.push(`after ${ok}`) }
  );
  assert.equal(shown.length, 1);
  assert.equal(shown[0].action?.label, "Undo");
  assert.equal(shown[0].ttl, UNDO_TTL_MS);
  assert.ok(UNDO_TTL_MS >= 20_000, "WCAG 2.2.1: at least 20 seconds");
  const ctx = { refresh: () => { refreshed++; order.push("refresh"); } };
  await Promise.all([shown[0].action!.onClick(ctx), shown[0].action!.onClick(ctx)]);
  await shown[0].action!.onClick(ctx);
  assert.equal(calls, 1, "a second press does nothing");
  assert.equal(refreshed, 1);
  assert.deepEqual(order, ["after true", "refresh"]);
  assert.deepEqual([shown[1].kind, shown[1].text], ["ok", "Restored."]);
});

test("a refused undo is an error notice, and the page is still refreshed so it shows the truth", async () => {
  const shown = listen();
  let refreshed = 0;
  toastUndo("User disabled.", async () => json(409, { error: "This account was changed since." }));
  await shown[0].action!.onClick({ refresh: () => void refreshed++ });
  assert.deepEqual([shown[1].kind, shown[1].text], ["error", "This account was changed since."]);
  assert.equal(refreshed, 1);
});

test("Undo is offered through toastUndo everywhere", () => {
  let hits = "";
  try {
    hits = execFileSync("grep", ["-rnE", "label: ['\"]Undo['\"]", "src"], { cwd: path.join(__dirname, ".."), encoding: "utf8" });
  } catch {
    // grep exits 1 when nothing matches
  }
  const own = hits.split("\n").filter((l) => l && !l.startsWith("src/components/toast-undo.ts:"));
  assert.deepEqual(own, [], "use toastUndo() from components/toast-undo");
});
