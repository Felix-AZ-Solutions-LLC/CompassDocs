// The file list shared by every box that takes files (components/files,
// 1.29.0) in jsdom: one bad file never stops the rest, and pasting or
// dropping reaches it.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/use-file-list.test.ts

import { dom } from "./support/dom";
import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DropVeil, FileChips } from "../src/components/files/FileChips";
import { useFileIntake } from "../src/components/files/use-file-intake";
import { sentItem, useFileList, type Files, type SendResult } from "../src/components/files/use-file-list";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let files: Files<number>;
type Send = (file: File, on: (p: number) => void, signal: AbortSignal) => Promise<SendResult<number>>;

function Box({ send, max = 10, disabled }: { send?: Send; max?: number; disabled?: boolean }) {
  files = useFileList<number>({ max, send, check: (f) => (f.size > 10 ? `“${f.name}” is too big.` : null) });
  const intake = useFileIntake({ onFiles: files.add, onFolders: files.addFolders, disabled });
  return React.createElement("form", intake.zone, React.createElement(DropVeil, { over: intake.over }), React.createElement("textarea"), React.createElement(FileChips<number>, { files }));
}
function mount(p: Parameters<typeof Box>[0]) {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  act(() => root!.render(React.createElement(Box, p)));
}
const settle = () => act(() => new Promise((r) => setTimeout(r, 10)));
const file = (name: string, size = 3) => new File(["x".repeat(size)], name, { type: "text/plain" });
const chips = () => [...document.querySelectorAll('[data-testid="file-chip"]')].map((x) => `${x.getAttribute("data-state")} ${x.textContent}`);

function fire(type: string, data: object, target: Element) {
  const e = new dom.window.Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, type === "paste" ? "clipboardData" : "dataTransfer", { value: data });
  act(() => void target.dispatchEvent(e));
  return e;
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("useFileList", () => {
  test("one bad file doesn't stop the rest; Try again", async () => {
    let fail = true;
    const sent: string[] = [];
    mount({
      send: async (f) => {
        sent.push(f.name);
        if (f.name === "b.txt" && fail) return { ok: false, error: "The server is busy.", again: true };
        return { ok: true, value: sent.length };
      },
    });
    act(() => files.add([file("a.txt"), file("huge.txt", 11), file("b.txt"), file("c.txt")]));
    assert.equal(files.busy, true);
    await settle();
    assert.equal(files.busy, false);
    assert.deepEqual(files.items.map((x) => [x.name, x.state]), [["a.txt", "done"], ["huge.txt", "error"], ["b.txt", "error"], ["c.txt", "done"]]);
    assert.equal(files.done.length, 2);
    assert.match(chips()[1], /“huge\.txt” is too big\./);
    assert.deepEqual(sent, ["a.txt", "b.txt", "c.txt"]);
    fail = false;
    act(() => (document.querySelector('[aria-label="Try b.txt again"]') as HTMLButtonElement).click());
    await settle();
    assert.equal(files.done.length, 3);
  });

  test("files the server already has join the ones here, up to the limit (1.29.1)", async () => {
    mount({ send: async () => ({ ok: true, value: 1 }), max: 2 });
    act(() => files.add([file("a.txt")]));
    await settle();
    const sent = (name: string, value: number) => sentItem(value, { name, size: 3, type: "text/plain" });
    act(() => files.place([sent("draft.txt", 7), sent("more.txt", 8)]));
    assert.deepEqual([files.done, files.busy, files.full], [[1, 7], false, true]);
    assert.equal(files.notice, "Up to 2 files on one message.");
    act(() => {
      files.clear();
      files.place([sent("draft.txt", 7)]);
    });
    assert.deepEqual(files.done, [7]);
  });

  test("three at a time; a removed file is stopped and never comes back", async () => {
    const waiting: ((r: SendResult<number>) => void)[] = [];
    const signals: AbortSignal[] = [];
    mount({ send: (_f, _on, signal) => new Promise((r) => (waiting.push(r), signals.push(signal))) });
    act(() => files.add([file("1"), file("2"), file("3"), file("4")]));
    assert.equal(waiting.length, 3);
    act(() => files.remove(files.items[0].key));
    assert.equal(signals[0].aborted, true);
    assert.equal(waiting.length, 4);
    waiting.forEach((r, i) => r({ ok: true, value: i }));
    await settle();
    assert.deepEqual(files.done, [1, 2, 3]);
  });

  test("more than fit: the first ones, and a sentence", () => {
    mount({ max: 2 });
    act(() => files.add([file("1"), file("2"), file("3")]));
    assert.deepEqual(files.items.map((x) => x.name), ["1", "2"]);
    assert.match(document.querySelector('[role="alert"]')!.textContent!, /Up to 2 files/);
    assert.equal(files.full, true);
  });

  test("a pasted screenshot attaches; pasted text is left to the box", () => {
    mount({});
    const shot = new File(["png"], "image.png", { type: "image/png" });
    const clip = (text: string) => ({ types: ["Files"], items: [{ kind: "file", type: shot.type, getAsFile: () => shot }], files: [shot], getData: (t: string) => (t === "text/plain" ? text : "") });
    const box = document.querySelector("textarea")!;
    assert.equal(fire("paste", clip("Dana\t4B"), box).defaultPrevented, false);
    assert.equal(files.items.length, 0);
    assert.equal(fire("paste", clip(""), box).defaultPrevented, true);
    assert.match(files.items[0].name, /^Screenshot \d{4}-\d\d-\d\d at \d\d\.\d\d\.\d\d\.png$/);
  });

  test("dragging shows where to drop; a file dropped beside the box is ignored, not opened", () => {
    mount({});
    const f = file("a.txt");
    const data = { types: ["Files"], items: [], files: [f], getData: () => "", dropEffect: "" };
    const form = document.querySelector("form")!;
    fire("dragover", data, form);
    assert.ok(document.querySelector('[data-testid="drop-veil"]'));
    assert.equal(fire("drop", data, form).defaultPrevented, true);
    assert.equal(document.querySelector('[data-testid="drop-veil"]'), null);
    assert.deepEqual(files.items.map((x) => x.name), ["a.txt"]);
    assert.equal(fire("drop", data, document.body).defaultPrevented, true);
    assert.equal(files.items.length, 1);
  });

  test("a box that is closed to writing takes nothing", () => {
    mount({ disabled: true });
    const data = { types: ["Files"], items: [], files: [file("a.txt")], getData: () => "" };
    fire("drop", data, document.querySelector("form")!);
    assert.equal(files.items.length, 0);
  });
});
