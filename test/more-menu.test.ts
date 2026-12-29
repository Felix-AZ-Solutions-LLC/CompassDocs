// The More menu (1.29.0, STYLEGUIDE §Row actions): the order of its items,
// how it renders its trigger, and that nobody grows a private copy again.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/more-menu.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { arrangeMenu } from "../src/components/more-menu-items";
import { MoreMenu } from "../src/components/MoreMenu";

const show = (entries: Parameters<typeof arrangeMenu>[0]) => arrangeMenu(entries).map((i) => `${i.rule ? "| " : ""}${i.key}`);

test("what doesn't apply drops out", () => {
  assert.deepEqual(show([false, null, undefined, { key: "a", label: "A" }]), ["a"]);
  assert.deepEqual(show([false]), []);
});

test("danger comes last, behind a hairline, wherever the caller wrote it", () => {
  assert.deepEqual(
    show([{ key: "del", label: "Delete…", danger: true }, { key: "a", label: "A" }, { key: "b", label: "B" }]),
    ["a", "b", "| del"]
  );
  assert.deepEqual(
    show([{ key: "x", label: "X", danger: true }, { key: "a", label: "A" }, { key: "del", label: "Delete…", danger: true, separated: true }]),
    ["a", "| x", "| del"]
  );
});

test("groups keep their hairline, and the first item never has one", () => {
  assert.deepEqual(show([{ key: "a", label: "A", separated: true }, { key: "b", label: "B", separated: true }]), ["a", "| b"]);
  assert.deepEqual(show([{ key: "del", label: "Delete…", danger: true }]), ["del"]);
});

test("the trigger is named after its thing; a menu with nothing in it renders nothing", () => {
  const html = renderToStaticMarkup(createElement(MoreMenu, { name: "Runbooks", items: [{ key: "a", label: "A" }] }));
  assert.match(html, /aria-label="More actions for Runbooks"/);
  assert.match(html, /aria-haspopup="menu"/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /data-tt="More"/);
  assert.equal(renderToStaticMarkup(createElement(MoreMenu, { name: "Runbooks", items: [false] })), "");
});

test("one ⋯ menu: no private copies", () => {
  const root = path.join(__dirname, "..", "src");
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx$/.test(e.name) ? [path.join(dir, e.name)] : []
    );
  // The sidebar's fold is not a menu; the requester strip's ⋯ is one segment
  // of a joined group (Call, Email, more ways to reach them).
  const allowed = ["components/MoreMenu.tsx", "components/SidebarClient.tsx", "components/helpdesk/desk/ticket/RequesterStrip.tsx"];
  const found = files(root)
    .filter((f) => /\bMoreHorizontal\b|\bEllipsis\b/.test(readFileSync(f, "utf8")))
    .map((f) => path.relative(root, f).split(path.sep).join("/"));
  assert.deepEqual(found.sort(), allowed.sort());
});
