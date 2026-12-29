// The paste rule and what else decides which files a paste or a drop brings
// in (lib/incoming-files, 1.29.0, "Paste, drop, see"): text wins over a
// picture of it, a screenshot attaches under a name with the time.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/incoming-files.test.ts

import { dom } from "./support/dom";
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { carriesFiles, filesFromDrop, filesFromPaste, isPicture, pastedName, spreadProgress, type TransferLike } from "../src/lib/incoming-files";

void dom;
const png = (name = "image.png") => new File([new Uint8Array([137, 80, 78, 71])], name, { type: "image/png" });
const NOW = new Date(2026, 11, 29, 10, 42, 7);

function clip(files: File[], text: Record<string, string> = {}, folders = 0): TransferLike {
  const items = files.map((f) => ({ kind: "file", type: f.type, getAsFile: () => f, webkitGetAsEntry: () => ({ isDirectory: false }) }));
  const dirs = Array.from({ length: folders }, () => ({ kind: "file", type: "", getAsFile: () => new File([], "Folder"), webkitGetAsEntry: () => ({ isDirectory: true }) }));
  const strings = Object.keys(text).map((type) => ({ kind: "string", type, getAsFile: () => null }));
  return { types: [...Object.keys(text), ...(files.length + folders ? ["Files"] : [])], items: [...strings, ...items, ...dirs], files, getData: (t) => text[t] ?? "" };
}
const names = (files: File[]) => files.map((f) => f.name);

describe("the paste rule", () => {
  test("a screenshot attaches, named with the time", () => {
    const [f] = filesFromPaste(clip([png()]), NOW);
    assert.equal(f.name, "Screenshot 2026-12-29 at 10.42.07.png");
    assert.equal(f.type, "image/png");
    assert.equal(f.size, 4);
  });
  test("cells copied in Excel, or text in Word: the text wins", () => {
    assert.deepEqual(filesFromPaste(clip([png()], { "text/plain": "Name\tSeat\nDana\t4B", "text/html": "<table><tr><td>Dana</td></tr></table>" }), NOW), []);
    assert.deepEqual(filesFromPaste(clip([png()], { "text/html": "<html><head><style>p{color:red}</style></head><body><p>Hello</p></body></html>" }), NOW), []);
    assert.deepEqual(filesFromPaste(clip([], { "text/plain": "just text" }), NOW), []);
  });
  test("a picture copied from a web page comes with an <img> tag, which is no text", () => {
    assert.equal(filesFromPaste(clip([png()], { "text/html": '<meta charset="utf-8"><!--StartFragment--><img src="https://example.com/a.png" alt="A chart"><!--EndFragment-->' }), NOW).length, 1);
  });
  test("files copied in the file manager come with their names as text", () => {
    const files = [new File(["a"], "plan.pdf", { type: "application/pdf" }), new File(["b"], "Room 4B.txt", { type: "text/plain" })];
    assert.deepEqual(names(filesFromPaste(clip(files, { "text/plain": "plan.pdf\nRoom 4B.txt" }), NOW)), ["plan.pdf", "Room 4B.txt"]);
    assert.deepEqual(names(filesFromPaste(clip(files, { "text/plain": "/Users/dana/plan.pdf\n/Users/dana/Room 4B.txt" }), NOW)), ["plan.pdf", "Room 4B.txt"]);
    assert.deepEqual(filesFromPaste(clip(files, { "text/plain": "see plan.pdf" }), NOW), []);
  });
  test("several nameless pictures get names of their own; a real name stays", () => {
    assert.deepEqual(names(filesFromPaste(clip([png(), png("site.png"), png("")]), NOW)), [
      "Screenshot 2026-12-29 at 10.42.07.png",
      "site.png",
      "Screenshot 2026-12-29 at 10.42.07 (2).png",
    ]);
    assert.equal(pastedName(new File(["x"], "image.jpeg", { type: "image/jpeg" }), NOW), "Screenshot 2026-12-29 at 10.42.07.jpg");
  });
});

test("a drop: the files, and a count of folders, which can't be attached", () => {
  const f = new File(["a"], "a.txt", { type: "text/plain" });
  const r = filesFromDrop(clip([f], {}, 2));
  assert.deepEqual([names(r.files), r.folders], [["a.txt"], 2]);
  assert.equal(carriesFiles({ types: ["Files"] }), true);
  assert.equal(carriesFiles({ types: ["text/plain", "text/uri-list"] }), false);
});

test("a thumbnail for pictures a browser shows, never svg", () => {
  assert.deepEqual(["image/png", "image/JPEG", "image/webp", "image/svg+xml", "application/pdf", ""].map(isPicture), [true, true, true, false, false, false]);
});

test("progress of one request is spread over its files in order", () => {
  assert.deepEqual(spreadProgress([100, 300], 0, 450), [0, 0]);
  assert.deepEqual(spreadProgress([100, 300], 100, 450), [50, 0]);
  assert.deepEqual(spreadProgress([100, 300], 300, 450), [100, 50]);
  assert.deepEqual(spreadProgress([100, 300], 450, 450), [100, 100]);
});
