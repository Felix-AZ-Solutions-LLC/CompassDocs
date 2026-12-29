// What a file is, from its name (1.29.1, lib/file-kinds), the code block made
// from one, the upload command, and Undo's cut out of a page's text.
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/file-kinds.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import { asText, codeLanguage, extOf, fenced, isBinaryName, isVideoName, recordedType, uploadCommand } from "../src/lib/file-kinds";
import { askedName } from "../src/lib/file-requests-shared";
import { withoutBlock } from "../src/lib/file-intake";

test("names: endings, whole names, and names that look like object keys", () => {
  assert.deepEqual(["a.SH", "a.tar.gz", "dir/x.py", ".env", "noext", "a."].map(extOf), [".sh", ".gz", ".py", "", "", ""]);
  assert.deepEqual(["a.sh", "Dockerfile", "deploy.ps1", "x.log", ".env"].map(codeLanguage), ["bash", "dockerfile", "powershell", "", "ini"]);
  for (const n of ["x.constructor", "constructor", "__proto__", "x.toString", "x.pdf", "x.unknown"]) assert.equal(codeLanguage(n), null, n);
  assert.equal(recordedType("a.sh"), "text/plain");
  assert.equal(recordedType("a.constructor"), "application/octet-stream");
  assert.equal(isBinaryName("Quote.PDF"), true);
  assert.equal(isBinaryName("logo.svg"), false);
  assert.equal(isVideoName("a.mp4"), true);
});

test("text is UTF-8 without NUL", () => {
  assert.equal(asText(Buffer.from("héllo")), "héllo");
  assert.equal(asText(Buffer.from([0x68, 0])), null);
  assert.equal(asText(Buffer.from([0xff, 0xfe, 0x41])), null);
});

test("a fence is longer than any run of backticks inside", () => {
  assert.equal(fenced("a\r\nb\n\n", "sh"), "```sh\na\nb\n```");
  assert.equal(fenced("x ```` y", ""), "`````\nx ```` y\n`````");
});

test("the upload command holds a name only when a shell can't read anything into it", () => {
  const url = "https://docs.example.test/api/file-requests/upload";
  assert.match(uploadCommand(url, "cdu_x", "My report 2.pdf"), /-T "My report 2\.pdf"/);
  for (const n of ["$(id).pdf", "`id`.pdf", 'a".pdf', "a\\.pdf", "-K.pdf", "a!b.pdf", "Müller.pdf", "a\nb.pdf"]) assert.match(uploadCommand(url, "cdu_x", n), /-T "PATH_TO_THE_FILE"/, n);
});

test("Undo cuts exactly the block, the last one that stands on its own lines", () => {
  assert.equal(withoutBlock("# A\n\nText\n\n[f](/api/attachments/1)\n", "[f](/api/attachments/1)"), "# A\n\nText\n");
  assert.equal(withoutBlock("[f](/x)\n\n# A", "[f](/x)"), "# A");
  assert.equal(withoutBlock("see [f](/x) here", "[f](/x)"), null);
  assert.equal(withoutBlock("```\na\n```\n\nmid\n\n```\na\n```\n\nend", "```\na\n```"), "```\na\n```\n\nmid\n\nend");
  assert.equal(withoutBlock("", "x"), null);
});

test("a pasted screenshot takes the name that was asked for, when it is that kind of picture", () => {
  const shot = new File(["x"], "Screenshot 2026-12-29 at 10.42.07.png", { type: "image/png" });
  assert.equal(askedName(shot, "error-screen.PNG").name, "error-screen.PNG");
  for (const wanted of ["quote.pdf", "photo.jpg", "", "noext"]) assert.equal(askedName(shot, wanted), shot, wanted);
  const own = new File(["x"], "mine.png", { type: "image/png" });
  assert.equal(askedName(own, "error-screen.png"), own, "a file with a name of its own keeps it");
});
