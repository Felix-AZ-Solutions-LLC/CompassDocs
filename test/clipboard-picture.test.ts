// Pasting into the rich editor (documents, templates and newsletters share
// it): cells copied from Excel and text copied from Word carry a rendered
// picture beside the text, and the editor used to paste the picture. Real
// text wins now; a screenshot, a picture copied in a browser (whose HTML is
// only an <img>) and a copied picture file still paste as the picture.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/clipboard-picture.test.ts

import "./support/dom";
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { Editor } from "@tiptap/core";
import { richTextExtensions } from "../src/components/RichTextEditor";
import { dropLocalPictures, firstPicture, pastedPicture } from "../src/lib/clipboard-picture";

const PNG = new File([new Uint8Array([137, 80, 78, 71])], "image.png", { type: "image/png" });

function clipboard(data: Record<string, string>, file: File | null = PNG): Parameters<typeof pastedPicture>[0] {
  const items: unknown[] = Object.entries(data).map(([type]) => ({ kind: "string", type, getAsFile: () => null }));
  if (file) items.push({ kind: "file", type: file.type, getAsFile: () => file });
  return { items: items as unknown as DataTransferItemList, getData: (type: string) => data[type] ?? "" };
}

const EXCEL = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta name=Generator content="Microsoft Excel 15"><style><!--table {mso-displayed-decimal-separator:"\\.";} .xl65 {color:black;}--></style></head>
<body link="#0563C1"><table border=0 cellpadding=0 cellspacing=0 width=128><!--StartFragment--><col width=64 span=2>
<tr height=20><td height=20 class=xl65 width=64>Region</td><td width=64>Total</td></tr>
<tr height=20><td height=20>North</td><td align=right>1200</td></tr><!--EndFragment--></table></body></html>`;
const WORD = `<html xmlns:w="urn:schemas-microsoft-com:office:word"><head><style>p.MsoNormal {margin:0in;}</style></head><body lang=EN-US><!--StartFragment--><p class=MsoNormal>Please <b>read</b> this.<o:p></o:p></p><img width=10 height=10 src="file:///C:/Users/sam/AppData/Local/Temp/msohtmlclip1/01/clip_image002.png"><!--EndFragment--></body></html>`;

describe("pastedPicture", () => {
  const cases: [string, Record<string, string>, File | null, boolean][] = [
    ["cells from Excel", { "text/html": EXCEL, "text/plain": "Region\tTotal\r\nNorth\t1200\r\n" }, PNG, false],
    ["text from Word", { "text/html": WORD, "text/plain": "Please read this." }, PNG, false],
    ["plain text with a picture of it", { "text/plain": "Region\tTotal" }, PNG, false],
    ["a screenshot", {}, PNG, true],
    ["a screenshot with an empty text entry", { "text/plain": " \r\n" }, PNG, true],
    ["a picture copied in a browser", { "text/html": `<meta charset='utf-8'><img src="https://example.com/a.png" alt="A chart of sales"/>`, "text/plain": "" }, PNG, true],
    ["a linked picture copied in a browser", { "text/html": `<a href="https://example.com"><img src="a.png"></a>`, "text/plain": "https://example.com" }, PNG, true],
    ["one picture copied in Word", { "text/html": `<html><head><style>p {margin:0}</style></head><body><!--StartFragment--><p>&nbsp;<img src="file:///C:/a.png"></p><!--EndFragment--></body></html>` }, PNG, true],
    ["a picture file copied in the Finder", { "text/plain": "Team photo.png" }, new File(["x"], "Team photo.png", { type: "image/png" }), true],
    ["a picture file copied on Linux", { "text/plain": "file:///home/sam/Team%20photo.png" }, new File(["x"], "Team photo.png", { type: "image/png" }), true],
    ["text and no picture", { "text/plain": "Hello" }, null, false],
  ];
  for (const [name, data, file, picture] of cases) {
    test(`${name}: ${picture ? "the picture" : "the text"}`, () => {
      assert.equal(pastedPicture(clipboard(data, file)), picture ? file : null);
    });
  }
  test("a drop still takes its first picture", () => assert.equal(firstPicture(clipboard({ "text/plain": "x" })!.items), PNG));
});

describe("the text that is pasted instead", () => {
  test("Excel's cells become a table and Word's words keep their bold, with no picture from the writer's disk", () => {
    const editor = new Editor({ extensions: richTextExtensions(), content: "", editorProps: { transformPastedHTML: dropLocalPictures } });
    try {
      editor.view.pasteHTML(EXCEL, new Event("paste") as ClipboardEvent);
      const table = editor.getHTML();
      assert.match(table, /<table/);
      for (const cell of ["Region", "Total", "North", "1200"]) assert.match(table, new RegExp(cell));
      editor.commands.setContent("");
      editor.view.pasteHTML(WORD, new Event("paste") as ClipboardEvent);
      assert.equal(editor.storage.markdown.getMarkdown().trim(), "Please **read** this.");
    } finally {
      editor.destroy();
    }
  });
});
