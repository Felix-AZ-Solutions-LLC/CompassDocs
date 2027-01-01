import { test, expect } from "@playwright/test";
import { ADMIN, login, api } from "./helpers";

// The reading measure caps the TEXT, not the column (1.0.1).
//
// Until 1.0.1 the 60ch measure was on `.doc-prose` itself, so it capped
// everything inside: a ten-column table or a long command line was squeezed
// into 60ch and left to scroll sideways while the content column beside it sat
// empty. It also made Wide and Full render the document body identically —
// both hit the same ceiling — so choosing Full moved nothing the reader was
// looking at.
//
// Both directions have to hold, and a one-sided fix is how this comes back:
// text must stay BOUNDED (uncapped, this column is ~190 characters at 2000px)
// and panels must NOT be (or the width control is decorative again).
//
// Since 1.37.0 a document lies on a sheet of its own width ("Aa" on the page,
// `read_width` on the account): about 650px of text at Normal, 780px at Wide
// and Full, and a sheet that grows around it. The assertions are about
// ordering and boundedness, with the two widths the owner chose beside them.

const WIDE_TABLE = `Body text long enough to reach the measure. ${"Lorem ipsum dolor sit amet consectetur. ".repeat(10)}

| Region | Owner | Q1 | Q2 | Q3 | Q4 | Target | Variance | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| EMEA North | A. Rahman | 1,240 | 1,380 | 1,410 | 1,502 | 5,400 | +132 | On track | Renewal cycle shifted |
| APAC South | J. Okafor | 980 | 1,020 | 1,190 | 1,240 | 4,600 | -170 | At risk | Two churns in Q3 |
`;

test("the reading measure caps prose, and wide blocks use the full column", async ({ browser }) => {
  // Wide enough that Full is meaningfully wider than the 60ch measure —
  // at a narrow viewport every setting collapses to the same column and the
  // test would pass without proving anything.
  const ctx = await browser.newContext({ viewport: { width: 1680, height: 1000 } });
  const page = await ctx.newPage();
  await login(page, ADMIN);

  const stamp = Date.now();
  let docId: number | undefined;

  try {
    const made = await api(page, "/api/documents", {
      method: "POST",
      body: {
        space_id: 1,
        title: `E2E reading width ${stamp}`,
        type: "technical",
        status: "published",
        content: WIDE_TABLE,
        tags: [],
      },
    });
    expect(made.status, "probe document created").toBe(201);
    docId = made.body?.doc?.id;
    expect(docId).toBeTruthy();

    const measure = async (width: "normal" | "wide" | "full") => {
      await api(page, "/api/account/preferences", {
        method: "PATCH",
        body: { read_width: width, read_size: "normal" },
      });
      await page.goto(`/doc/${docId}`);
      await page.waitForLoadState("networkidle");
      return page.evaluate(() => {
        const para = document.querySelector(".doc-read .doc-prose > p");
        const table = document.querySelector(".doc-read .doc-prose > .md-filter-table");
        const scroller = document.querySelector(".doc-read .md-filter-table .md-table-box");
        const sheet = document.querySelector(".doc-sheet")!.getBoundingClientRect();
        const text = para!.getBoundingClientRect();
        return {
          // How far the text is from the middle of its sheet, and its title from its left edge.
          aside: Math.abs(text.left - sheet.left - (sheet.right - text.right)),
          title: Math.abs(document.querySelector(".doc-sheet h1")!.getBoundingClientRect().left - text.left),
          para: Math.round(para!.getBoundingClientRect().width),
          table: Math.round(table!.getBoundingClientRect().width),
          // How much of the table is parked behind a horizontal scroll.
          hidden: scroller ? scroller.scrollWidth - scroller.clientWidth : -1,
        };
      });
    };

    const normal = await measure("normal");
    const wide = await measure("wide");
    const full = await measure("full");

    for (const [name, at] of Object.entries({ normal, wide, full })) {
      expect(at.aside, `${name}: the text is in the middle of the sheet`).toBeLessThanOrEqual(2);
      expect(at.title, `${name}: the title starts where the text does`).toBeLessThanOrEqual(1);
    }
    expect(wide.para, "text widens from Normal to Wide").toBeGreaterThan(normal.para);
    expect(Math.abs(full.para - wide.para), "Full is the same text on a wider sheet").toBeLessThanOrEqual(1);
    // In units of the interface's own scale: 40rem and 48rem.
    const rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    expect(normal.para / rem).toBeCloseTo(40, 0);
    expect(wide.para / rem).toBeCloseTo(48, 0);

    // But it stays BOUNDED. Uncapped, this column is ~190 characters at this
    // viewport — the failure the measure exists to prevent, and the reason
    // "make text full width like the tables" is not the fix.
    expect(full.para, "text never fills the column outright").toBeLessThan(full.table);

    // The column grows, and the table grows with it — this is what 1.0.1
    // fixed: the table used to be pinned to the prose measure.
    expect(full.table, "the table uses the wider column at Full").toBeGreaterThan(wide.table);
    expect(full.table, "the table is wider than the text").toBeGreaterThan(full.para);

    // And at Full this table fits outright, rather than hiding columns behind
    // a scrollbar with empty page sitting next to it.
    expect(full.hidden, "no columns are parked off-screen at Full").toBe(0);
  } finally {
    if (docId) await api(page, `/api/documents/${docId}`, { method: "DELETE" });
    await ctx.close();
  }
});

// Which blocks have the text's width and which the sheet's (1.37.0): a callout,
// an accordion, tabs and code are read as part of the text; a table has a
// shape of its own. Before that every one of them spanned the column.
// Asserting on the whole set rather than a sample, because "some fixed, others
// not" is how the page gets ragged.

const ALL_BLOCKS = `Prose that must stay at the reading measure.

:::danger[A callout]
Callouts are panels, not paragraphs.
:::

| A | B | C |
| - | - | - |
| 1 | 2 | 3 |

\`\`\`bash
echo "fenced code"
\`\`\`

:::details[An accordion]
| D | E |
| - | - |
| 4 | 5 |
:::

::::tabs
:::tab[One]
| F | G |
| - | - |
| 6 | 7 |
:::
:::tab[Two]
Second panel.
:::
::::
`;

test("callouts, accordions, tabs and code have the text's width, and tables the sheet's", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1680, height: 1200 } });
  const page = await ctx.newPage();
  await login(page, ADMIN);

  let docId: number | undefined;
  try {
    const made = await api(page, "/api/documents", {
      method: "POST",
      body: {
        space_id: 1,
        title: `E2E all blocks ${Date.now()}`,
        type: "technical",
        status: "published",
        content: ALL_BLOCKS,
        tags: [],
      },
    });
    expect(made.status).toBe(201);
    docId = made.body?.doc?.id;

    await api(page, "/api/account/preferences", {
      method: "PATCH",
      body: { read_width: "full" },
    });
    await page.goto(`/doc/${docId}`);
    await page.waitForLoadState("networkidle");

    const m = await page.evaluate(() => {
      const prose = document.querySelector(".doc-read .doc-prose")!;
      const column = Math.round(prose.parentElement!.getBoundingClientRect().width);
      const width = (sel: string) => {
        const el = prose.querySelector(sel);
        return el ? Math.round(el.getBoundingClientRect().width) : null;
      };
      return {
        column,
        para: width(":scope > p"),
        callout: width(".md-callout-box"),
        table: width(":scope > .md-filter-table"),
        code: width(".code-block"),
        accordion: width("details"),
        tabs: width(":scope > div:has(.md-tab)"),
      };
    });

    expect(m.para, "text does not fill the sheet").toBeLessThan(m.column!);
    expect(m.table, "the table has the sheet's width").toBe(m.column);
    for (const [name, w] of [
      ["callout", m.callout],
      ["code block", m.code],
      ["accordion", m.accordion],
      ["tabs", m.tabs],
    ] as const) {
      expect(w, `${name} has the text's width`).toBe(m.para);
    }
  } finally {
    if (docId) await api(page, `/api/documents/${docId}`, { method: "DELETE" });
    await ctx.close();
  }
});

test("Aa: the text size and the width are for documents, kept on the account", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1680, height: 1000 } });
  const page = await ctx.newPage();
  await login(page, ADMIN);
  let docId: number | undefined;
  try {
    await api(page, "/api/account/preferences", { method: "PATCH", body: { read_width: "normal", read_size: "normal", page_width: "wide" } });
    const made = await api(page, "/api/documents", {
      method: "POST",
      body: { space_id: 1, title: `E2E Aa ${Date.now()}`, type: "technical", status: "published", content: ALL_BLOCKS, tags: [] },
    });
    docId = made.body?.doc?.id;
    await page.goto(`/doc/${docId}`);
    const look = () =>
      page.evaluate(() => {
        const at = (sel: string) => document.querySelector<HTMLElement>(sel)!;
        const size = (sel: string) => parseFloat(getComputedStyle(at(sel)).fontSize);
        return { text: size(".doc-read .doc-prose > p"), callout: size(".doc-read .md-callout-box p"), title: size("h1"), sheet: at(".doc-sheet").getBoundingClientRect().width };
      });
    const before = await look();
    await page.getByRole("button", { name: "Text size and width" }).first().click();
    const box = page.getByRole("dialog", { name: "Text size and width" });
    const saved = () => page.waitForResponse((r) => r.url().includes("/api/account/preferences") && r.ok());
    await Promise.all([saved(), box.getByRole("radio", { name: "Large" }).click()]);
    await Promise.all([saved(), box.getByRole("radio", { name: "Wide" }).click()]);
    await page.keyboard.press("Escape");
    await expect(box).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Text size and width" }).first()).toBeFocused();
    const after = await look();
    expect(after.text / before.text, "the text grows").toBeCloseTo(1.125, 2);
    expect(after.callout / before.callout, "and a callout's with it").toBeCloseTo(1.125, 2);
    expect(after.title, "the page's own words keep their size").toBe(before.title);
    expect(after.sheet).toBeGreaterThan(before.sheet);

    await page.reload();
    expect(await look(), "the same after a reload").toEqual(after);
    const me = await page.evaluate(() => document.querySelector(".doc-desk")!.getAttribute("data-read-width"));
    expect(me).toBe("wide");
    // A list isn't any wider for it.
    await page.goto("/links");
    expect(await page.locator("[data-page-width]").first().getAttribute("data-page-width")).toBe("wide");
  } finally {
    await api(page, "/api/account/preferences", { method: "PATCH", body: { read_width: "normal", read_size: "normal" } });
    if (docId) await api(page, `/api/documents/${docId}`, { method: "DELETE" });
    await ctx.close();
  }
});

test("beside the side panel on a tablet the text keeps a readable width", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  const page = await ctx.newPage();
  await login(page, ADMIN);
  let docId: number | undefined;
  try {
    const made = await api(page, "/api/documents", {
      method: "POST",
      body: { space_id: 1, title: `E2E tablet ${Date.now()}`, type: "technical", status: "published", content: WIDE_TABLE, tags: [] },
    });
    docId = made.body?.doc?.id;
    for (const width of ["normal", "wide", "full"]) {
      await api(page, "/api/account/preferences", { method: "PATCH", body: { read_width: width } });
      await page.goto(`/doc/${docId}`);
      await expect(page.locator("aside[data-app-sidebar][data-panel='spaces']")).toBeVisible();
      const para = (await page.locator(".doc-read .doc-prose > p").first().boundingBox())!.width;
      expect(para, `${width}: it was 320px beside the old rail`).toBeGreaterThan(520);
      expect(await page.locator("#main").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    }
  } finally {
    await api(page, "/api/account/preferences", { method: "PATCH", body: { read_width: "normal" } });
    if (docId) await api(page, `/api/documents/${docId}`, { method: "DELETE" });
    await ctx.close();
  }
});
