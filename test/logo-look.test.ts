// How the logo sits in the bar across the top (1.33.0, lib/logo-look): what
// each look draws, what stands behind it, and when a logo can't be seen.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/logo-look.test.ts

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BarBrand } from "../src/components/Brand";
import { behindLogo, canBeSeen, isLogoLook, LOGO_LOOKS, shownLook } from "../src/lib/logo-look";
import { normalizeSettings } from "../src/lib/settings";
import { accentCss, barColor, DEFAULT_ACCENT } from "../src/lib/theme";

const hex = (triplet: string) => "#" + triplet.trim().split(/\s+/).map((n) => Number(n).toString(16).padStart(2, "0")).join("");
/** `n` pixels of one color. */
const px = (r: number, g: number, b: number, a = 255, n = 10) => Array.from({ length: n }, () => [r, g, b, a]).flat();

test("the bar's color is compass-800, stock and re-tinted", () => {
  const stock = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8").match(/--compass-800: ([\d ]+);/)![1];
  assert.equal(barColor(DEFAULT_ACCENT), hex(stock));
  assert.equal(barColor("nonsense"), hex(stock));
  for (const accent of ["#667a68", "#f5b73b", "#dc2626"]) assert.equal(barColor(accent), hex(accentCss(accent).match(/--compass-800:([\d ]+);/)![1]), accent);
});

test("a word look with no word logo is the white box", () => {
  assert.equal(shownLook("word", undefined), "white");
  assert.equal(shownLook("wordbox", ""), "white");
  assert.equal(shownLook("word", "/w"), "word");
  assert.equal(shownLook("soft", "/w"), "soft");
});

describe("can it be seen", () => {
  const NAVY = px(24, 48, 110);
  const WHITE = px(255, 255, 255);
  test("a dark logo needs the white box; a white one can't have it", () => {
    const seen = (p: number[]) => LOGO_LOOKS.filter((l) => canBeSeen(p, behindLogo(l, DEFAULT_ACCENT)));
    assert.deepEqual(seen(NAVY), ["white", "wordbox"]);
    assert.deepEqual(seen(WHITE), ["soft", "none", "word"]);
  });
  test("by most of what it draws; what is clear doesn't count", () => {
    assert.equal(canBeSeen([...px(24, 48, 110, 255, 3), ...px(255, 255, 255, 255, 7)], "#234f7c"), true);
    assert.equal(canBeSeen([...px(24, 48, 110, 255, 7), ...px(255, 255, 255, 255, 3)], "#234f7c"), false);
    assert.equal(canBeSeen([...px(24, 48, 110, 255, 1), ...px(255, 255, 255, 0, 99)], "#234f7c"), false);
    assert.equal(canBeSeen(px(0, 0, 0, 0), "#234f7c"), true, "an empty picture has nothing to hide");
  });
});

test("what is stored is one of the five, else the white box", () => {
  assert.equal(normalizeSettings({}).logo_look, "white");
  assert.equal(normalizeSettings({ logo_look: "neon" }).logo_look, "white");
  for (const l of LOGO_LOOKS) assert.equal(normalizeSettings({ logo_look: l }).logo_look, l);
  assert.equal(isLogoLook("toString"), false);
});

test("the word logo stands in for the name and says it", () => {
  const draw = (look: (typeof LOGO_LOOKS)[number], wordUrl?: string) => renderToStaticMarkup(React.createElement("a", null, React.createElement(BarBrand, { name: "Acme", logoUrl: "/l.png", wordUrl, look })));
  for (const look of ["word", "wordbox"] as const) {
    assert.match(draw(look, "/w.png"), /<img src="\/w.png" alt="Acme"/);
    assert.doesNotMatch(draw(look, "/w.png"), />Acme</);
    assert.equal(draw(look), draw("white"));
  }
  for (const look of ["white", "soft", "none"] as const) assert.match(draw(look, "/w.png"), /src="\/l.png" alt="".*>Acme</, look);
  assert.equal(draw("white").includes("bg-white "), true);
  assert.equal(draw("none").includes("bg-white"), false);
});
