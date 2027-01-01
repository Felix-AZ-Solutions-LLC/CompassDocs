import { test, expect, type Page } from "@playwright/test";
import { ADMIN, login, api, ensureUser } from "./helpers";

// 1.41.0: a request and its open steps are one card in the desk's list
// (lib/helpdesk/queue-cards), and a step is #1003-4 (lib/helpdesk/ticket-ref).
// Unfold, tick and Undo; a step with a ticket opens it; someone who works a
// step only sees the card with their step; "Steps as their own cards"; select,
// J and K; and an address with a step's number.
//
// Licensed builds only (the helpdesk API answers 402 on the community
// build). Everything it creates carries a stamp and is deleted at the end.

const AGENT = { username: "e2e_steps_agent", password: "E2eSteps!12345" };
const idOf = (b: any, key: string) => Number(b?.[key]?.id ?? b?.id);

interface Made {
  teams: number[];
  type?: number;
  workflow?: number;
  tickets: number[];
  request: number;
  laptop: number;
}

const PLAIN = "Printer on floor 2";

/** HR has the request; IT (with the second person) has a step with a ticket and one that is a line; HR has a third. */
async function setUp(page: Page, s: string): Promise<Made | null> {
  await login(page, ADMIN);
  if ((await api(page, "/api/helpdesk/request-types")).status === 402) return null;
  await ensureUser(page, AGENT, "viewer", "Ines Castro");
  const people = (await api(page, "/api/users/mentionable")).body;
  const id = (name: string) => (people?.users ?? people ?? []).find((u: { username: string }) => u.username === name).id as number;
  const made: Made = { teams: [], tickets: [], request: 0, laptop: 0 };
  // A desk role as well as the team: without one the desk doesn't open.
  const role = await api(page, "/api/helpdesk/admin/agents", { method: "POST", body: { user_id: id(AGENT.username), role: "agent" } });
  expect([200, 201, 409], JSON.stringify(role.body)).toContain(role.status);
  const team = async (name: string, members: number[]) => {
    const t = await api(page, "/api/helpdesk/admin/teams", { method: "POST", body: { name: `${name} ${s}`, members: members.map((user_id) => ({ user_id, role: "agent" })) } });
    expect([200, 201]).toContain(t.status);
    made.teams.push(idOf(t.body, "team"));
    return made.teams.at(-1)!;
  };
  const hr = await team("People", [id(ADMIN.username)]);
  const it = await team("IT", [id(ADMIN.username), id(AGENT.username)]);
  const rt = await api(page, "/api/helpdesk/admin/request-types", { method: "POST", body: { title: `New starter ${s}`, team_id: hr, form: [] } });
  expect([200, 201]).toContain(rt.status);
  made.type = idOf(rt.body, "request_type");
  const wf = await api(page, "/api/helpdesk/admin/workflows", {
    method: "POST",
    body: {
      title: `New starter flow ${s}`,
      definition: {
        trigger: { request_type_id: made.type },
        steps: [
          {
            key: "g1",
            kind: "parallel",
            steps: [
              { key: "laptop", kind: "task", title: "Order the laptop", team_id: it, where: "ticket" },
              { key: "mail", kind: "task", title: "Create the mailbox", team_id: it, where: "line" },
              { key: "desk", kind: "task", title: "Book a desk", team_id: hr, where: "line" },
            ],
          },
          { key: "f1", kind: "finish", title: "Solve the request", csat: false },
        ],
      },
    },
  });
  expect([200, 201], JSON.stringify(wf.body)).toContain(wf.status);
  made.workflow = idOf(wf.body, "workflow");
  const pub = await api(page, `/api/helpdesk/admin/workflows/${made.workflow}/publish`, { method: "POST", body: {} });
  expect(pub.status, JSON.stringify(pub.body)).toBe(200);
  const send = async (body: object) => {
    const r = await api(page, "/api/helpdesk/requests", { method: "POST", body });
    expect([200, 201], JSON.stringify(r.body)).toContain(r.status);
    made.tickets.push(Number(r.body?.ticket?.number ?? r.body?.number));
    return made.tickets.at(-1)!;
  };
  const plain = await send({ subject: `${PLAIN} ${s}`, body: "It jams." });
  await api(page, `/api/helpdesk/tickets/${plain}`, { method: "PATCH", body: { team_id: hr } });
  made.request = await send({ request_type_id: made.type, subject: `New starter: Sam Lee ${s}`, body: "Starts Monday.", answers: {} });
  await expect
    .poll(async () => (made.laptop = (await api(page, `/api/helpdesk/tickets/${made.request}`)).body?.children?.[0]?.number ?? 0), { timeout: 30_000 })
    .toBeGreaterThan(0);
  made.tickets.push(made.laptop);
  return made;
}

async function cleanUp(page: Page, made: Made | null) {
  if (!made) return;
  await page.goto("/");
  const del = (path: string) => api(page, path, { method: "DELETE" }).catch(() => null);
  await api(page, "/api/helpdesk/me/notification-prefs", { method: "PUT", body: { queue_steps: "folded" } }).catch(() => null);
  for (const n of [...made.tickets].reverse()) await del(`/api/helpdesk/tickets/${n}`);
  if (made.type) await del(`/api/helpdesk/admin/request-types/${made.type}`);
  if (made.workflow) await del(`/api/helpdesk/admin/workflows/${made.workflow}`);
  for (const t of made.teams) await del(`/api/helpdesk/admin/teams/${t}`);
}

const stamp = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const card = (page: Page, n: number) => page.locator(`li[data-number="${n}"]`);
const step = (page: Page, name: string) => page.getByTestId("card-step").filter({ hasText: name });

test("a request and its steps are one card: unfold, tick, Undo, open a step's ticket", async ({ page }) => {
  test.setTimeout(180_000);
  const s = stamp();
  const made = await setUp(page, s);
  test.skip(!made, "community build: the helpdesk answers 402");
  const { request, laptop } = made!;
  try {
    await page.goto(`/desk?view=open&q=${s}`);
    const c = card(page, request);
    await expect(c.getByTestId("card-progress")).toContainText("0 of 4");
    await expect(card(page, laptop)).toHaveCount(0);

    // Folded while the request itself is in the list.
    const fold = c.getByRole("button", { name: /3 open steps/ });
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await fold.click();
    await expect(c.getByTestId("card-step")).toHaveCount(3);
    await expect(step(page, "Order the laptop")).toContainText(`#${request}-1`);
    await expect(step(page, "Book a desk")).toContainText(`#${request}-3`);

    // It stays as it was left.
    await page.reload();
    await expect(c.getByTestId("card-step")).toHaveCount(3);

    // A tick counts at once; Undo opens the step again.
    await step(page, "Book a desk").getByRole("checkbox", { name: "Done: Book a desk" }).click();
    await expect(c.getByTestId("card-progress")).toContainText("1 of 4");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(c.getByTestId("card-progress")).toContainText("0 of 4");
    await expect(step(page, "Book a desk").getByRole("checkbox")).toHaveAttribute("aria-checked", "false");

    // A step with a ticket opens it, in the same list, and the card is the one it is in.
    await step(page, "Order the laptop").getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`/desk/tickets/${laptop}\\?`));
    await expect(page.getByRole("heading", { level: 1, name: new RegExp(`#${request}-1`) })).toBeAttached();
    await expect(step(page, "Order the laptop").getByRole("link")).toHaveAttribute("aria-current", "page");

    // A line opens the request on its steps.
    await step(page, "Create the mailbox").getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`/desk/tickets/${request}\\?.*tab=steps`));
  } finally {
    await cleanUp(page, made);
  }
});

test("a step's number in an address and in the search; J, K and select", async ({ page }) => {
  test.setTimeout(180_000);
  const s = stamp();
  const made = await setUp(page, s);
  test.skip(!made, "community build: the helpdesk answers 402");
  const { request, laptop } = made!;
  try {
    await page.goto(`/desk/tickets/${request}-1`);
    await expect(page).toHaveURL(new RegExp(`/desk/tickets/${laptop}$`));
    await expect(page).toHaveTitle(new RegExp(`#${request}-1`));
    await page.goto(`/desk/tickets/${request}-2?view=open`);
    await expect(page).toHaveURL(new RegExp(`/desk/tickets/${request}\\?view=open&tab=steps$`));

    // Searched for, the card is there for that step, and open on it.
    await page.goto(`/desk?view=open&q=${request}-1`);
    await expect(card(page, request)).toHaveCount(1);
    await expect(card(page, request).getByTestId("card-step")).toHaveCount(1);
    await expect(step(page, "Order the laptop")).toBeVisible();

    // J goes down the cards and the steps that are open on them.
    await page.goto(`/desk?view=open&q=${s}`);
    await card(page, request).getByRole("button", { name: /3 open steps/ }).click();
    await page.locator("body").click({ position: { x: 2, y: 2 } });
    const seen = new Set<string>();
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press("j");
      seen.add((await page.evaluate(() => document.activeElement?.textContent ?? "")).slice(0, 400));
    }
    expect([...seen].some((x) => x.includes("Create the mailbox")), [...seen].join(" | ")).toBe(true);

    // Selecting takes the request and the steps with a ticket, never a line.
    await page.getByRole("checkbox", { name: new RegExp(`^Select #${request} `) }).click();
    await expect(page.getByRole("checkbox", { name: `Select #${request}-1 Order the laptop` })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: new RegExp(`Select #${request}-2`) })).toHaveCount(0);
  } finally {
    await cleanUp(page, made);
  }
});

test("someone with a step only sees the card with their steps; steps as their own cards", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const s = stamp();
  const made = await setUp(page, s);
  test.skip(!made, "community build: the helpdesk answers 402");
  const { request, laptop } = made!;
  const other = await browser.newContext();
  try {
    const p2 = await other.newPage();
    await login(p2, AGENT);
    await p2.goto(`/desk?view=open&q=${s}`);
    const c = card(p2, request);
    // There for its steps, so open on them; HR's is not named, only counted.
    await expect(c.getByTestId("card-step")).toHaveCount(2);
    await expect(c).not.toContainText("Book a desk");
    await expect(c).toContainText("1 more open step not in this list");
    await expect(p2.getByRole("checkbox", { name: new RegExp(`^Select #${request} `) })).toHaveCount(0);
    expect((await api(p2, `/api/helpdesk/tickets/${request}`)).status, "the request itself stays HR's").toBe(404);
    await step(p2, "Create the mailbox").getByRole("checkbox").click();
    await expect(c.getByTestId("card-step")).toHaveCount(1);
    await expect(c.getByTestId("card-progress")).toContainText("1 of 4");

    // Their choice: each step a card of its own, kept with their account.
    await p2.getByRole("button", { name: /^Sort: / }).click();
    await p2.getByRole("menuitemcheckbox", { name: "Steps as their own cards" }).click();
    await expect(card(p2, laptop)).toBeVisible();
    await expect(card(p2, request)).toHaveCount(0);
    await p2.goto("/desk/settings/notifications");
    const pref = p2.getByRole("switch", { name: /Show steps as their own cards/ });
    await expect(pref).toBeChecked();
    await pref.click();
    await expect(pref).not.toBeChecked();
    await p2.goto(`/desk?view=open&q=${s}`);
    await expect(card(p2, request)).toBeVisible();
    await expect(card(p2, laptop)).toHaveCount(0);
  } finally {
    await other.close();
    await cleanUp(page, made);
  }
});

test("on a phone the card folds and ticks with a finger's width", async ({ page }) => {
  test.setTimeout(180_000);
  const s = stamp();
  const made = await setUp(page, s);
  test.skip(!made, "community build: the helpdesk answers 402");
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/desk?view=open&q=${s}`);
    const c = card(page, made!.request);
    const fold = c.getByRole("button", { name: /3 open steps/ });
    expect((await fold.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    await fold.click();
    await expect(c.getByTestId("card-step")).toHaveCount(3);
    expect((await step(page, "Book a desk").boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  } finally {
    await cleanUp(page, made);
  }
});
