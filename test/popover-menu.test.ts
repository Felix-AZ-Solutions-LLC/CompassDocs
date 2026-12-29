// A menu that is open while its page refreshes (1.29.2, components/Popover):
// the focus stays where the arrows put it, and closing still calls the newest
// onClose. Callers pass a new onClose on every render.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/popover-menu.test.ts

import { dom } from "./support/dom";
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MenuItem, Popover } from "../src/components/Popover";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 40))));
const key = (k: string) => act(() => void document.activeElement!.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })));
const focused = () => document.activeElement?.textContent;

test("a refresh behind an open menu leaves the focus where it was, and Escape closes with the newest handler", async () => {
  const box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  const closed: number[] = [];
  const draw = (n: number) =>
    act(() =>
      root!.render(
        React.createElement(Popover, { open: true, onClose: () => void closed.push(n), role: "menu", label: "Actions" } as never, ...["One", "Two", "Three"].map((t) => React.createElement(MenuItem, { key: t, onClick() {} } as never, t)))
      )
    );
  draw(1);
  await settle();
  assert.equal(focused(), "One");
  key("End");
  assert.equal(focused(), "Three");
  draw(2);
  await settle();
  assert.equal(focused(), "Three");
  key("Escape");
  assert.deepEqual(closed, [2]);
});
