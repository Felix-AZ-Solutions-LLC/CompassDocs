import { test, expect, type Browser, type Page } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { Client } from "pg";
import { ADMIN, api, login } from "./helpers";
import { startFakeAnthropic, type FakeAnthropic } from "../test/support/fake-anthropic";

// The Help Center's front door (1.23.0, design sheet Direction C), in light,
// in each dark style (Slate, Graphite, Black) and at phone width:
//   - the home: the hero (eyebrow, heading, the search with Ask, the status
//     line in words), a maintenance notice (info, the megaphone), Start here
//     with its reading time, Topics as one-line tiles (rows on a phone), Talk
//     to us (the assistant, a request with the email, the phone), no request
//     tiles while there are articles, no sideways scroll at 390 or 360;
//   - search with an answer (the fake Messages API stands in for the model):
//     a crafted ?q= link only offers Ask (the model is never asked); a search
//     submitted on the page asks: the answer card above the results, its
//     citations linking to public articles, Yes / No;
//   - "Raise a request with this answer" signed out: the sign-in keeps
//     ?from=answer, and the draft is there in the new tab the link opens;
//   - an article: the fuller breadcrumb, the side nav, "On this page",
//     "Was this helpful?", related articles, Talk to us in the rail, and the
//     article alone on paper;
//   - New request from free text: the type suggested as one row with Change,
//     the subject filled in, the picker one click away;
//   - notices: added in Desk settings → Customer portal → Notices, shown on
//     the home, ended, gone.
//
// Licensed rig only (the helpdesk is Enterprise), and the assistant's part
// only with the fake Messages API: E2E_FAKE_ANTHROPIC=1 with the server on
// COMPASSDOCS_ANTHROPIC_BASE_URL=http://127.0.0.1:4917 (as the Claude-in-
// the-desk spec). Skipped elsewhere. The portal keys are written under the
// portal's advisory lock (728661) and restored; every document, space,
// type, notice and contact is this spec's own. With E2E_SHOTS set, the
// screens are saved to E2E_SHOTS_DIR (name, width, theme).

const stamp = `${Date.now()}`;
const W = `fd${stamp.replace(/\d/g, (d) => "abcdefghij"[Number(d)])}`;
const LOCK = 728661;
const FAKE = process.env.E2E_FAKE_ANTHROPIC === "1";
const FAKE_PORT = Number(process.env.E2E_FAKE_ANTHROPIC_PORT || 4917);
const SHOTS = process.env.E2E_SHOTS ? process.env.E2E_SHOTS_DIR || process.env.E2E_SHOTS : "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

type Theme = { name: string; scheme: "light" | "dark"; style?: "slate" | "graphite" | "black" };
const THEMES: Theme[] = [
  { name: "light", scheme: "light" },
  { name: "slate", scheme: "dark", style: "slate" },
  { name: "graphite", scheme: "dark", style: "graphite" },
  { name: "black", scheme: "dark", style: "black" },
];

async function licensed(page: Page): Promise<boolean> {
  const r = await api(page, "/api/helpdesk/admin/settings");
  return r.status !== 402;
}

let visitor = 0;
async function customer(browser: Browser, base: string, theme: Theme, width = 1280, portalToken?: string) {
  // Each visitor its own address: the assistant is rate-limited per address, and these passes are quick.
  visitor++;
  const ctx = await browser.newContext({
    colorScheme: theme.scheme,
    viewport: { width, height: width < 600 ? 844 : 900 },
    deviceScaleFactor: 1,
    baseURL: base,
    extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${(Number(stamp.slice(-2)) + visitor) % 250 + 1}` },
  });
  // Light or dark follows the browser (no saved preference: "system"); the portal wears the workspace's dark style.
  if (portalToken) await ctx.addCookies([{ name: "compass_portal", value: portalToken, domain: new URL(base).hostname, path: "/support" }]);
  return { ctx, page: await ctx.newPage() };
}

async function noSidewaysScroll(page: Page) {
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `no sideways scroll on ${page.url()}`).toBe(true);
}

async function shot(page: Page, name: string, theme: Theme) {
  if (!SHOTS) return;
  const w = page.viewportSize()?.width ?? 0;
  await page.screenshot({ path: `${SHOTS}/${name}-${w}-${theme.name}.png`, fullPage: true });
}

test.describe("Help Center front door (licensed)", () => {
  test.describe.configure({ mode: "serial" });
  let db: Client;
  let fake: FakeAnthropic | null = null;
  const saved = new Map<string, string | null>();
  const ids = { space: 0, catA: 0, catB: 0, a1: 0, a2: 0, a3: 0, b1: 0, draft: 0, typeA: 0, typeB: 0, contact: 0 };
  // Every signed-in pass its own contact: the assistant is rate-limited per contact (10 a minute), and the passes are quick.
  const contacts: number[] = [];
  async function signedIn(): Promise<string> {
    const id = (await db.query("INSERT INTO hd_portal_contacts (email, name) VALUES ($1, 'Dana Ruiz') RETURNING id", [`dana-${stamp}-${contacts.length}@customer.example`])).rows[0].id as number;
    contacts.push(id);
    const token = randomBytes(32).toString("hex");
    await db.query("INSERT INTO hd_portal_sessions (contact_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 day')", [id, createHash("sha256").update(token).digest("hex")]);
    return token;
  }

  test.beforeAll(async () => {
    db = new Client({ connectionString: process.env.DATABASE_URL || "postgresql://postgres@127.0.0.1:5599/compass_e2e" });
    await db.connect();
    await db.query("SELECT pg_advisory_lock($1)", [LOCK]);
    if (FAKE) fake = await startFakeAnthropic({ port: FAKE_PORT });
  });

  test.afterAll(async () => {
    for (const [k, v] of saved) {
      if (v === null) await db.query("DELETE FROM settings WHERE key = $1", [k]);
      else await db.query("INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [k, v]);
    }
    await db.query("DELETE FROM hd_portal_notices WHERE title LIKE $1", [`%${W}%`]).catch(() => {});
    for (const id of [ids.contact, ...contacts].filter(Boolean)) {
      await db.query("DELETE FROM hd_portal_links WHERE contact_id = $1", [id]).catch(() => {});
      await db.query("DELETE FROM hd_portal_sessions WHERE contact_id = $1", [id]);
      await db.query("DELETE FROM hd_tickets WHERE portal_contact_id = $1", [id]);
      await db.query("DELETE FROM hd_portal_contacts WHERE id = $1", [id]);
    }
    if (ids.typeA || ids.typeB) await db.query("DELETE FROM hd_request_types WHERE id = ANY($1)", [[ids.typeA, ids.typeB]]);
    if (ids.space) {
      await db.query("DELETE FROM documents WHERE space_id = $1", [ids.space]);
      await db.query("DELETE FROM spaces WHERE id = $1", [ids.space]);
    }
    await db.query("SELECT pg_advisory_unlock($1)", [LOCK]);
    await db.end();
    await fake?.close();
  });

  async function setSetting(key: string, value: unknown) {
    if (!saved.has(key)) {
      const r = await db.query("SELECT value FROM settings WHERE key = $1", [key]);
      saved.set(key, r.rows[0]?.value ?? null);
    }
    await db.query("INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [key, typeof value === "string" ? value : JSON.stringify(value)]);
  }

  async function seed() {
    ids.space = (await db.query("INSERT INTO spaces (slug, name, visibility, description) VALUES ($1, $2, 'internal', 'Guides.') RETURNING id", [`fd-e2e-${stamp}`, `Guides ${W}`])).rows[0].id;
    ids.catA = (await db.query("INSERT INTO space_categories (space_id, name, position) VALUES ($1, $2, 0) RETURNING id", [ids.space, `Install ${W}`])).rows[0].id;
    ids.catB = (await db.query("INSERT INTO space_categories (space_id, name, position) VALUES ($1, $2, 1) RETURNING id", [ids.space, `Email ${W}`])).rows[0].id;
    const doc = async (cat: number, title: string, status = "published") =>
      (
        await db.query("INSERT INTO documents (space_id, category_id, title, slug, status, summary, content) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id", [
          ids.space,
          cat,
          title,
          `fd-${stamp}-${Math.random().toString(36).slice(2, 7)}`,
          status,
          `About ${title}.`,
          `# ${title}\n\nIntro for ${W}.\n\n## Before you start\n\nBack up first.\n\n## Do it\n\nChange the record for the domain ${W}.\n\n## Check it\n\nOpen the site.`,
        ])
      ).rows[0].id as number;
    ids.a1 = await doc(ids.catA, `Move your site to a new domain ${W}`);
    ids.a2 = await doc(ids.catA, `Point your domain at hosting ${W}`);
    ids.a3 = await doc(ids.catA, `Upgrade to a new release ${W}`);
    ids.b1 = await doc(ids.catB, `Add SPF records for your domain ${W}`);
    ids.draft = await doc(ids.catA, `Secret domain draft ${W}`, "draft");
    await db.query("INSERT INTO doc_relations (doc_id, target_id, kind) VALUES ($1, $2, 'related') ON CONFLICT DO NOTHING", [ids.a1, ids.b1]).catch(() => {});
    const type = async (title: string, position: number, icon: string) =>
      (await db.query("INSERT INTO hd_request_types (slug, title, description, icon, form, position) VALUES ($1, $2, $3, $4, '[]', $5) RETURNING id", [`fd-e2e-${stamp}-${position}`, title, `${title}, in a few words.`, icon, position])).rows[0].id as number;
    ids.typeA = await type(`Website change ${W}`, 990, "laptop");
    ids.typeB = await type(`Hosting problem ${W}`, 991, "monitor");
    await setSetting("helpdesk_portal", { enabled: true, types: [{ id: ids.typeA, team_id: null }, { id: ids.typeB, team_id: null }], access: "anyone", domains: [], brand_name: `Front door ${W}`, brand_logo: "", limits: {}, blocked_words: [], blocked_domains: [] });
    await setSetting("helpdesk_portal_hc", {
      enabled: true,
      from_spaces: true,
      spaces: [ids.space],
      tagged: false,
      order: [],
      hidden: [],
      greeting: `Answers for your sites ${W}`,
      eyebrow: `Support ${W}`,
      featured: [ids.a2, ids.draft],
      topics: [
        { key: `c${ids.catA}`, icon: "download", description: "Install, upgrade and move." },
        { key: `c${ids.catB}`, icon: "mail", description: "Mailboxes and DNS." },
      ],
    });
    await setSetting("helpdesk_portal_front", {
      contact: { email: "support@example.com", phone: "(602) 555-0148", hours: "Mon–Fri, 8 AM–5 PM", calendar_id: null, urgent: "Sites down: 24/7", reply_time: "First reply within 1 business day." },
      status: { mode: "manual", page_url: "https://status.example.com", state: "degraded", api_url: "" },
    });
    await setSetting("helpdesk_portal_ai", { enabled: FAKE, cap_usd: 50, disclaimer: "", triage: true });
    if (FAKE) {
      await setSetting("ai_provider", "anthropic");
      await setSetting("anthropic_api_key", `sk-ant-e2e-fake-${stamp}`);
      await setSetting("ai_model", "claude-haiku-5-5");
    }
    // The contact "Raise a request with this answer" signs in as (through a link this spec writes, as the portal does).
    ids.contact = (await db.query("INSERT INTO hd_portal_contacts (email, name) VALUES ($1, 'Dana Ruiz') RETURNING id", [`dana-${stamp}@customer.example`])).rows[0].id;
  }

  /**
   * "Raise a request with this answer", signed out: New request sends them to sign in with ?from=answer kept,
   * and the sign-in link (opened in a new tab, as from an email) lands on the form with the answer as its draft.
   */
  async function raiseSignedOut(cust: Page) {
    await cust.getByTestId("hc-answer").getByRole("button", { name: "Raise a request with this answer" }).click();
    await cust.waitForURL(/\/support\?next=/, { timeout: 60_000 });
    expect(new URL(cust.url()).searchParams.get("next")).toBe("/support/new?from=answer");
    // The link the email would carry (this spec writes it, as the portal does, for its own contact).
    const token = randomBytes(24).toString("hex");
    await db.query("INSERT INTO hd_portal_links (token_hash, contact_id, next_path, expires_at) VALUES ($1, $2, $3, now() + interval '15 minutes')", [
      createHash("sha256").update(token, "utf8").digest("hex"),
      ids.contact,
      "/support/new?from=answer",
    ]);
    const tab = await cust.context().newPage();
    await tab.goto(`/support/signin?token=${token}`);
    await tab.getByRole("button", { name: "Continue" }).click();
    await tab.waitForURL(/\/support\/new\?from=answer/, { timeout: 60_000 });
    // Two types are offered: the picker first, saying the answer was kept; the description waits under it.
    await expect(tab.getByTestId("draft-kept")).toBeVisible({ timeout: 30_000 });
    await tab.getByRole("radio", { name: new RegExp(`Website change ${W}`) }).check();
    await expect(tab.locator('[data-field="body"] textarea')).toHaveValue(/The Help Center's assistant suggested/, { timeout: 30_000 });
    await expect(tab.locator('[data-field="body"] textarea')).toHaveValue(/\[1\] .+: \/support\/articles\//);
    await tab.close();
  }

  test("home, search with an answer, an article, triage and notices, in every theme and at phone width", async ({ page, browser, baseURL }) => {
    test.setTimeout(1_800_000);
    await login(page, ADMIN);
    test.skip(!(await licensed(page)), "helpdesk is not licensed in this build; the EE rig runs the flow");
    await seed();
    const base = baseURL!;
    for (const p of ["/support", `/support/search?q=domain`, "/support/new", "/support/requests"]) await page.request.get(p, { timeout: 180_000, maxRedirects: 0 }).catch(() => null);

    // Notices: added in Desk settings, on the home at once.
    await page.goto("/desk/settings/portal/notices");
    await page.getByRole("button", { name: "New notice" }).click();
    await page.getByRole("radio", { name: "Maintenance" }).or(page.getByRole("button", { name: "Maintenance" })).first().click();
    await page.getByLabel("Title").fill(`Scheduled maintenance ${W}`);
    await page.getByLabel("Text (optional)").fill("Servers restart for updates.");
    await page.getByRole("button", { name: "Add notice" }).click();
    const row = page.locator("[data-notice-row]").filter({ hasText: W });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await expect(row.getByText("Showing", { exact: true })).toBeVisible();

    for (const theme of THEMES) {
      // The portal takes the workspace's default dark style, whoever looks (lib/dark-style).
      await setSetting("dark_style", theme.style ?? "slate");
      for (const width of [1280, 390, 360]) {
        const { ctx, page: cust } = await customer(browser, base, theme, width);
        await cust.goto("/support");
        const hero = cust.locator('[data-help-section="band"]');
        await expect(hero.getByRole("heading", { level: 1, name: `Answers for your sites ${W}` })).toBeVisible({ timeout: 60_000 });
        await expect(hero.getByTestId("hc-eyebrow")).toHaveText(`Support ${W}`);
        // The status line in words, never a color alone.
        await expect(hero.getByTestId("hc-status")).toContainText("Some systems are running slowly");
        if (FAKE) await expect(hero.getByRole("button", { name: "Ask" })).toBeVisible();
        // The placeholder is short on a phone.
        await expect(hero.getByRole("combobox", { name: "Search the Help Center" })).toHaveAttribute("placeholder", width < 640 ? (FAKE ? "Ask or search" : "Search") : FAKE ? "Ask a question or search the Help Center" : "Search the Help Center");
        // The heading is white on the accent in every theme.
        expect(await hero.getByRole("heading", { level: 1 }).evaluate((h) => getComputedStyle(h).color)).toBe("rgb(255, 255, 255)");
        const notice = cust.locator('[data-help-section="notices"] [data-kind="maintenance"]');
        await expect(notice).toContainText(`Scheduled maintenance ${W}`);
        await expect(notice).toHaveClass(/notice-info/, { timeout: 5_000 });
        // A small library: one Start here list, featured first, never the draft.
        const start = cust.locator('[data-help-section="start"]');
        await expect(start).toHaveAttribute("data-mode", "list");
        await expect(start.getByRole("link").first()).toContainText(`Point your domain at hosting ${W}`);
        await expect(start.getByText(`Secret domain draft ${W}`)).toHaveCount(0);
        await expect(start).toContainText("min read");
        // Topics: one line each (no description, no count); rows on a phone.
        const topics = cust.locator('[data-help-section="topics"]');
        await expect(topics.getByRole("link", { name: `Install ${W}` }).filter({ visible: true })).toHaveCount(1);
        await expect(topics.getByText("Install, upgrade and move.")).toHaveCount(0);
        await expect(topics.getByTestId("hc-topic-rows")).toBeVisible({ visible: width < 640 });
        // With articles to read, the request tiles stay off the home (Talk to us raises one).
        await expect(cust.locator('[data-help-section="tiles"]')).toHaveCount(0);
        const talk = cust.locator('[data-help-section="talk"]');
        // Cards from sm, rows on a phone: whichever shows.
        await expect(talk.getByText("support@example.com").filter({ visible: true }).first()).toBeVisible();
        await expect(talk.getByRole("link", { name: "(602) 555-0148" }).filter({ visible: true }).first()).toHaveAttribute("href", "tel:6025550148");
        if (theme.style) expect(await cust.evaluate(() => document.documentElement.getAttribute("data-theme"))).toBe("dark");
        await noSidewaysScroll(cust);
        await shot(cust, "home", theme);

        // An article: breadcrumb, side nav (wide), On this page, feedback, related.
        await cust.goto("/support");
        await start.getByRole("link", { name: new RegExp(`Move your site to a new domain ${W}`) }).click();
        await expect(cust.getByRole("heading", { level: 1, name: `Move your site to a new domain ${W}` })).toBeVisible({ timeout: 60_000 });
        const crumbs = cust.getByRole("navigation", { name: "Breadcrumb" });
        await expect(crumbs.getByRole("link", { name: `Install ${W}` })).toBeVisible();
        await expect(crumbs.locator('[aria-current="page"]')).toContainText(`Move your site to a new domain ${W}`);
        if (width > 1000) await expect(cust.getByTestId("hc-sidenav")).toContainText(`Upgrade to a new release ${W}`);
        await expect(cust.getByRole("navigation", { name: "Table of contents" }).filter({ visible: true }).first()).toBeVisible();
        await expect(cust.locator('[data-help-section="related"]')).toContainText(`Add SPF records for your domain ${W}`);
        const feedback = cust.getByTestId("hc-feedback");
        await feedback.getByRole("button", { name: "No" }).click();
        await expect(feedback.getByRole("status")).toContainText("Thanks");
        await expect(feedback.getByRole("button", { name: "No" })).toHaveAttribute("aria-pressed", "true");
        await expect(feedback.getByRole("link", { name: "Raise a request about this article" })).toHaveAttribute("href", `/support/new?about=${ids.a1}`);
        await noSidewaysScroll(cust);
        await shot(cust, "article", theme);
        // On paper: the article alone.
        await cust.emulateMedia({ media: "print" });
        await expect(cust.getByTestId("hc-feedback")).toBeHidden();
        await expect(cust.locator('[data-help-section="related"]')).toBeHidden();
        await cust.emulateMedia({ media: "screen" });

        // Category: the banner with its icon and line.
        await crumbs.getByRole("link", { name: `Install ${W}` }).click();
        const banner = cust.locator('[data-help-section="topic-banner"]');
        await expect(banner).toContainText("Install, upgrade and move.", { timeout: 60_000 });
        await expect(cust.getByTestId("hc-featured")).toContainText(`Point your domain at hosting ${W}`);
        await noSidewaysScroll(cust);
        await shot(cust, "category", theme);

        // Search. A crafted link's q only pre-fills the box and runs plain search: the card offers Ask, the model is never asked.
        const q = `move my domain ${W}`;
        const asked = fake?.requests.length ?? 0;
        await cust.goto(`/support/search?q=${encodeURIComponent(q)}`);
        await expect(cust.getByRole("list", { name: "Search results" })).toContainText(W, { timeout: 60_000 });
        if (FAKE) {
          await expect(cust.getByTestId("hc-answer-offer")).toBeVisible();
          await cust.waitForTimeout(800);
          expect(fake!.requests.length, "a link alone never asks the model").toBe(asked);
          await expect(cust.getByTestId("hc-answer")).toHaveCount(0);
          // Submitted on the page: it asks, and the answer sits above the results.
          const box = cust.getByRole("combobox", { name: "Search the Help Center" });
          await box.fill(q);
          await box.press("Enter");
          const answer = cust.getByTestId("hc-answer");
          await expect(answer).toBeVisible({ timeout: 60_000 });
          await expect(answer.getByRole("heading", { level: 2 })).toContainText("Answer from");
          await expect(answer.locator("sup a").first()).toHaveAttribute("href", /\/support\/articles\/\d+-/);
          await expect(answer).not.toContainText(`Secret domain draft ${W}`);
          await expect(answer).toContainText("Written by AI from public articles only");
          await answer.getByRole("button", { name: "Yes" }).click();
          await expect(answer.getByRole("status")).toContainText("Thanks");
        } else {
          await expect(cust.getByTestId("hc-answer")).toHaveCount(0);
          await expect(cust.getByTestId("hc-answer-offer")).toHaveCount(0);
        }
        await expect(cust.getByRole("list", { name: "Search results" })).toContainText(W);
        await noSidewaysScroll(cust);
        await shot(cust, "search", theme);
        if (FAKE && theme.name === "light" && width === 1280) await raiseSignedOut(cust);
        await ctx.close();

        // Signed in: triage on New request, and Your requests.
        const signed = await customer(browser, base, theme, width, await signedIn());
        await signed.page.goto("/support/new");
        if (FAKE) {
          await expect(signed.page.getByRole("heading", { level: 1, name: "Tell us what's going on" })).toBeVisible({ timeout: 60_000 });
          await signed.page.getByLabel("What's going on?").fill("Our hosting problem: the site is down after the domain move");
          await shot(signed.page, "new-request-start", theme);
          await signed.page.getByRole("button", { name: "Continue" }).click();
          const row = signed.page.getByTestId("request-type-row");
          await expect(row).toContainText(`Hosting problem ${W}`, { timeout: 60_000 });
          await expect(signed.page.getByLabel("Subject (optional)")).not.toHaveValue("");
          await expect(signed.page.getByTestId("triage-article")).toBeVisible();
          // The person's words lead the form; on a narrow screen "This might fix it" comes before it.
          await expect(signed.page.locator('form [data-field="body"] textarea').first()).toHaveValue(/site is down after the domain move/);
          if (width < 1024) {
            const [art, form] = await Promise.all([signed.page.getByTestId("triage-article").boundingBox(), signed.page.getByTestId("request-type-row").boundingBox()]);
            expect(art!.y, "the article above the form").toBeLessThan(form!.y);
          }
          await expect(signed.page.getByTestId("request-suggestions")).toHaveCount(0);
          await noSidewaysScroll(signed.page);
          await shot(signed.page, "new-request", theme);
          await row.getByRole("button", { name: /Change/ }).click();
          await expect(signed.page.getByRole("radio", { name: new RegExp(`Website change ${W}`) })).toBeVisible();
        } else {
          await expect(signed.page.getByRole("heading", { level: 1, name: "New request" })).toBeVisible({ timeout: 60_000 });
        }
        // "Choose the type yourself" keeps what was typed.
        if (FAKE && width === 1280 && theme.name === "light") {
          await signed.page.goto("/support/new");
          await signed.page.getByLabel("What's going on?").fill("Kept words for the picker");
          await signed.page.getByRole("button", { name: "Choose the type yourself" }).click();
          await signed.page.getByRole("radio", { name: new RegExp(`Website change ${W}`) }).check();
          await expect(signed.page.locator('[data-field="body"] textarea')).toHaveValue("Kept words for the picker");
          // "No" on an article: the description starts with the article, at the address this page is on.
          await signed.page.goto(`/support/new?about=${ids.a1}`);
          await signed.page.getByRole("radio", { name: new RegExp(`Website change ${W}`) }).check();
          const about = signed.page.locator('[data-field="body"] textarea');
          await expect(about).toHaveValue(/About the article/);
          expect(await about.inputValue()).toContain(`About the article “Move your site to a new domain ${W}” (${base}/support/articles/${ids.a1}-`);
        }
        await signed.page.goto("/support/requests");
        await expect(signed.page.getByRole("heading", { level: 1, name: "Your requests" })).toBeVisible({ timeout: 60_000 });
        await noSidewaysScroll(signed.page);
        await signed.ctx.close();
      }
    }

    // The notice ends: gone from the home.
    await page.goto("/desk/settings/portal/notices");
    await page.locator("[data-notice-row]").filter({ hasText: W }).getByRole("button", { name: "End now" }).click();
    await expect(page.locator("[data-notice-row]").filter({ hasText: W }).getByText("Ended", { exact: true })).toBeVisible({ timeout: 30_000 });
    const after = await customer(browser, base, THEMES[0]);
    await after.page.goto("/support");
    await expect(after.page.locator('[data-help-section="band"]')).toBeVisible({ timeout: 60_000 });
    await expect(after.page.getByText(`Scheduled maintenance ${W}`)).toHaveCount(0);
    await after.ctx.close();
  });
});
