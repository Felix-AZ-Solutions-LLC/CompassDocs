// News (1.29.11): an announcement for a group is written with its preview,
// shows on its readers' dashboards and in their News and nowhere else, is
// changed and scheduled; a newsletter saves by itself and goes from the
// author to an approver, with one next step for each. No email is set up on
// this rig, so nothing is mailed (test/news.test.ts has the sending).

import { expect, test, type Page } from "@playwright/test";
import { ADMIN, api, login } from "./helpers";

const s = Date.now();
const INSIDE = { username: `e2e_news_in_${s}`, password: "E2eNews!12345" };
const OUTSIDE = { username: `e2e_news_out_${s}`, password: "E2eNews!12345" };
const GROUP = `E2E Phoenix ${s}`;
const TITLE = `E2E fire drill ${s}`;
const LETTER = `E2E December ${s}`;

const notice = (page: Page, text: string | RegExp) => page.locator("[data-toast]").filter({ hasText: text });
const feed = (page: Page) => page.getByTestId("news-feed");

let groupId = 0;
const userIds: number[] = [];
async function person(page: Page, user: { username: string; password: string }, name: string): Promise<number> {
  const r = await api(page, "/api/admin/users", { method: "POST", body: { ...user, name, role: "viewer" } });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  userIds.push(r.body.user.id);
  return r.body.user.id;
}

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await login(page, ADMIN);
  for (const a of (await api(page, "/api/admin/announcements")).body?.announcements ?? []) {
    if (String(a.title).includes(String(s))) await api(page, `/api/admin/announcements/${a.id}`, { method: "DELETE" });
  }
  for (const n of (await api(page, "/api/newsletter")).body?.newsletters ?? []) {
    if (String(n.subject).includes(String(s))) await api(page, `/api/newsletter/${n.id}`, { method: "DELETE" });
  }
  if (groupId) await api(page, `/api/admin/groups/${groupId}`, { method: "DELETE" });
  for (const id of userIds) await api(page, `/api/admin/users/${id}`, { method: "DELETE" });
  await page.close();
});

test("an announcement for a group: written, read, dismissed, changed, scheduled", async ({ browser, page }) => {
  test.setTimeout(240_000);
  await login(page, ADMIN);
  const reader = await person(page, INSIDE, "E2E News In");
  await person(page, OUTSIDE, "E2E News Out");
  const made = await api(page, "/api/admin/groups", { method: "POST", body: { name: GROUP } });
  groupId = made.body.group.id;
  expect((await api(page, `/api/admin/groups/${groupId}`, { method: "PATCH", body: { addUserId: reader } })).status).toBe(200);

  // Written from News.
  await page.goto("/news");
  await page.getByRole("button", { name: "Write" }).click();
  await page.getByRole("menuitem", { name: "Announcement" }).click();
  await page.waitForURL("**/announcements?new=1");
  const form = page.getByTestId("announcement-form");
  await expect(form.getByLabel("Title", { exact: true })).toBeFocused();
  await form.getByLabel("Title", { exact: true }).fill(TITLE);
  await form.getByLabel("Message").fill("At **noon**, see [the plan](/links).");
  await expect(form.getByTestId("notice").locator("strong")).toHaveText("noon");
  await form.getByRole("radio", { name: "Warning" }).click();
  await form.getByRole("radio", { name: "Chosen groups" }).click();
  await form.getByLabel("Groups").fill(GROUP);
  await form.getByText(GROUP).first().click();
  await expect(form.getByTestId("announcement-reach")).toHaveText("Shows to 1 person.");
  await form.getByRole("button", { name: "Post announcement" }).click();
  await expect(notice(page, "Posted to the dashboards.")).toBeVisible();
  await expect(page.getByTestId("announcement-list").getByText(TITLE)).toBeVisible();

  // Its reader: the dashboard, then News when it is dismissed.
  const inside = await (await browser.newContext()).newPage();
  await login(inside, INSIDE);
  await expect(inside.getByText(TITLE)).toBeVisible();
  await expect(inside.getByRole("link", { name: "the plan" })).toHaveAttribute("href", "/links");
  await inside.getByTestId("notice").filter({ hasText: TITLE }).getByRole("button", { name: "Dismiss announcement" }).click();
  await expect(notice(inside, "It stays in News.")).toBeVisible();
  await inside.goto("/news?kind=notices");
  await expect(feed(inside).getByText(TITLE)).toBeVisible();
  await feed(inside).getByRole("link", { name: TITLE }).click();
  await expect(inside.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
  const address = new URL(inside.url()).pathname;
  // No writers' tabs for a reader.
  await expect(inside.getByRole("navigation", { name: "News" })).toHaveCount(0);

  // Somebody else: nowhere, and its address leads to News.
  const outside = await (await browser.newContext()).newPage();
  await login(outside, OUTSIDE);
  await expect(outside.getByText(TITLE)).toHaveCount(0);
  await outside.goto(address);
  await outside.waitForURL("**/news");
  await expect(outside.getByText(TITLE)).toHaveCount(0);

  // A typo: changed for everyone, and it says so.
  await page.getByRole("button", { name: `Edit ${TITLE}` }).click();
  await expect(form.getByText("Nobody is emailed about a change.")).toBeVisible();
  await form.getByLabel("Message").fill("At **one**.");
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(notice(page, "Saved. Nobody was emailed.")).toBeVisible();
  await inside.reload();
  await expect(inside.getByTestId("notice")).toContainText("At one.");
  await expect(inside.getByTestId("notice")).toContainText("edited");

  // One for later: under Scheduled, nobody's yet, and canceled with Undo.
  const later = `E2E later ${s}`;
  await page.goto("/announcements?new=1");
  await form.getByLabel("Title", { exact: true }).fill(later);
  await form.getByLabel("Message").fill("Soon.");
  await form.getByRole("radio", { name: "At a time" }).click();
  const at = new Date(Date.now() + 26 * 3_600_000).toISOString().slice(0, 16);
  await form.getByLabel(/^Date and time/).fill(at);
  await form.getByRole("button", { name: "Schedule" }).click();
  await expect(notice(page, /^Scheduled for /)).toBeVisible();
  await page.getByRole("radio", { name: /^Scheduled/ }).click();
  await expect(page.getByTestId("announcement-list").getByText(later)).toBeVisible();
  await inside.goto("/news");
  await expect(inside.getByText(later)).toHaveCount(0);
  await page.getByRole("button", { name: `More actions for ${later}` }).click();
  await page.getByRole("menuitem", { name: "Cancel it" }).click();
  await notice(page, "won't be posted").getByRole("button", { name: "Undo" }).click();
  await expect(notice(page, "Scheduled again.")).toBeVisible();
  await inside.context().close();
  await outside.context().close();
});

test("a newsletter: saves by itself, one next step at a time", async ({ page }) => {
  test.setTimeout(180_000);
  await login(page, ADMIN);
  await page.goto("/newsletter");
  await expect(page.getByRole("heading", { level: 1, name: "Newsletters" })).toBeVisible();
  await page.getByRole("button", { name: "New newsletter" }).click();
  await page.waitForURL(/\/newsletter\/\d+$/);
  const id = Number(new URL(page.url()).pathname.split("/").pop());
  const bar = page.getByTestId("newsletter-bar");
  await page.getByLabel("Subject").first().fill(LETTER);
  await page.locator(".ProseMirror").first().click();
  await page.keyboard.type("What happened in December.");
  await expect(page.getByTestId("newsletter-saved")).toHaveText("Saved", { timeout: 15_000 });
  expect((await api(page, `/api/newsletter/${id}`)).body.newsletter.subject).toBe(LETTER);

  await bar.getByRole("button", { name: "Submit for review" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Submit" }).click();
  await expect(bar.getByText("In review")).toBeVisible();
  await expect(bar.getByRole("button", { name: "Submit for review" })).toHaveCount(0);
  await expect(bar.getByRole("button", { name: "Ask for changes" })).toBeVisible();
  await bar.getByRole("button", { name: "Approve" }).click();
  await expect(bar.getByText("Approved", { exact: true })).toBeVisible();
  // No email here, so it can't go; the one step left says what it is.
  await expect(bar.getByRole("button", { name: "Send…" })).toBeDisabled();
});

test("News on a phone doesn't run off the side", async ({ page }) => {
  await login(page, ADMIN);
  await page.setViewportSize({ width: 375, height: 740 });
  for (const url of ["/news", "/announcements?new=1", "/newsletter"]) {
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), url).toBeLessThanOrEqual(0);
  }
});
