// Back puts a pane's scroll position back (lib/scroll-memory, 1.29.0), also when the rows arrive late, and lets go
// as soon as the person does something. A link to a new page is left where Next puts it.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/scroll-memory.test.ts

import { dom } from "./support/dom";
import { Address, back, visit } from "./support/next-address";
import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ScrollPane } from "../src/components/ScrollPane";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no layout: a pane 100 tall whose content is as tall as `tall` says, and a scrollTop that clamps.
let tall = 1000;
const tops = new WeakMap<Element, number>();
const clamp = (v: number) => Math.max(0, Math.min(v, Math.max(0, tall - 100)));
Object.defineProperties(dom.window.HTMLElement.prototype, {
  scrollHeight: { configurable: true, get: () => tall },
  scrollTop: {
    configurable: true,
    get(this: Element) {
      return clamp(tops.get(this) ?? 0);
    },
    set(this: Element, v: number) {
      tops.set(this, clamp(v));
    },
  },
});

let root: Root | null = null;
const pane = () => document.querySelector("main") as HTMLElement;
const show = () => {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  act(() => root!.render(React.createElement(Address, null, React.createElement(ScrollPane, { as: "main", children: "rows" }))));
};
const scrollTo = (y: number) => {
  pane().scrollTop = y;
  pane().dispatchEvent(new dom.window.Event("scroll"));
};
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));
const press = () => dom.window.dispatchEvent(new dom.window.Event("pointerdown"));

afterEach(async () => {
  await wait(20);
  act(() => root?.unmount());
  root = null;
  tall = 1000;
  document.body.replaceChildren();
});

describe("useScrollMemory", () => {
  test("Back returns to the same place, and a new page is left at its top", async () => {
    visit("/spaces/it");
    show();
    scrollTo(640);
    press();
    act(() => {
      visit("/doc/1");
      pane().scrollTop = 0; // what Next does
    });
    assert.equal(pane().scrollTop, 0);
    scrollTo(90);
    await act(() => back());
    assert.equal(pane().scrollTop, 640);
  });

  test("the same page opened again by a link starts where Next puts it", async () => {
    visit("/links");
    show();
    scrollTo(500);
    act(() => {
      visit("/doc/2");
      pane().scrollTop = 0;
    });
    press();
    act(() => visit("/links"));
    await wait(30);
    assert.equal(pane().scrollTop, 0);
  });

  test("rows that arrive late: held until the page is tall enough", async () => {
    visit("/review");
    show();
    scrollTo(700);
    press();
    act(() => {
      visit("/doc/3");
      pane().scrollTop = 0;
    });
    tall = 200;
    await act(() => back());
    assert.equal(pane().scrollTop, 100, "as far as there is");
    pane().dispatchEvent(new dom.window.Event("scroll"));
    tall = 1000;
    await wait(60);
    assert.equal(pane().scrollTop, 700);
  });

  test("a scroll of their own ends the hold", async () => {
    visit("/trash");
    show();
    scrollTo(700);
    press();
    act(() => {
      visit("/doc/4");
      pane().scrollTop = 0;
    });
    tall = 300;
    await act(() => back());
    dom.window.dispatchEvent(new dom.window.WheelEvent("wheel", { deltaY: -40 }));
    pane().scrollTop = 50;
    tall = 1000;
    await wait(60);
    assert.equal(pane().scrollTop, 50);
  });

  test("that first scroll is remembered too, though the hold was still on", async () => {
    visit("/admin/users");
    show();
    scrollTo(700);
    press();
    act(() => {
      visit("/doc/5");
      pane().scrollTop = 0;
    });
    await act(() => back());
    dom.window.dispatchEvent(new dom.window.WheelEvent("wheel", { deltaY: -400 }));
    scrollTo(300); // one jump, no more scroll events after it
    await wait(30);
    press();
    act(() => {
      visit("/doc/6");
      pane().scrollTop = 0;
    });
    await act(() => back());
    assert.equal(pane().scrollTop, 300);
  });

  test("a pane that wasn't on screen when Back was pressed", async () => {
    visit("/desk/assets");
    show();
    scrollTo(333);
    press();
    act(() => root!.unmount());
    document.body.replaceChildren();
    visit("/desk/calendar");
    await back();
    show();
    assert.equal(pane().scrollTop, 333);
  });
});
