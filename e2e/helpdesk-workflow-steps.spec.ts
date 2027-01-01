import { test, expect, type Page } from "@playwright/test";
import { ADMIN, login, api } from "./helpers";

// 1.40.0, workflow steps people can work. In the builder (an outline since
// 1.42.0): who does a step, number boxes that keep the stored amount and
// take any, a named group, Undo on Remove, the rule on the line, and a new
// task that asks for its team. On the desk: a step's ticket opens on a note,
// names its requester and its place, and solving the request with steps
// open asks first, then closes them.
//
// Licensed builds only (the helpdesk API answers 402 on the community
// build). Everything it creates carries a stamp and is deleted at the end.

const stamp = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const idOf = (b: any, key: string) => Number(b?.[key]?.id ?? b?.id);

interface Made {
  teams: number[];
  type?: number;
  workflow?: number;
  slug: string;
  tickets: number[];
  me: number;
  myName: string;
}

async function setUp(page: Page, s: string, steps: (team: number, me: number) => unknown[]): Promise<Made | null> {
  await login(page, ADMIN);
  const probe = await api(page, "/api/helpdesk/request-types");
  if (probe.status === 402) return null;
  const people = await api(page, "/api/users/mentionable");
  const me = (people.body?.users ?? people.body ?? []).find((u: { username: string }) => u.username === ADMIN.username);
  const made: Made = { teams: [], tickets: [], slug: "", me: me.id, myName: me.name || me.username };
  const t = await api(page, "/api/helpdesk/admin/teams", { method: "POST", body: { name: `IT ${s}`, members: [{ user_id: me.id, role: "agent" }] } });
  expect([200, 201]).toContain(t.status);
  made.teams.push(idOf(t.body, "team"));
  const rt = await api(page, "/api/helpdesk/admin/request-types", {
    method: "POST",
    body: { title: `New starter ${s}`, team_id: made.teams[0], form: [{ key: "start", label: "Start date", type: "date" }, { key: "laptop", label: "Needs a laptop", type: "checkbox" }] },
  });
  expect([200, 201]).toContain(rt.status);
  made.type = idOf(rt.body, "request_type");
  const wf = await api(page, "/api/helpdesk/admin/workflows", {
    method: "POST",
    body: { title: `New starter flow ${s}`, definition: { trigger: { request_type_id: made.type }, steps: steps(made.teams[0], me.id) } },
  });
  expect([200, 201], JSON.stringify(wf.body)).toContain(wf.status);
  made.workflow = idOf(wf.body, "workflow");
  made.slug = wf.body?.workflow?.slug ?? wf.body?.slug ?? String(made.workflow);
  return made;
}

async function cleanUp(page: Page, made: Made | null) {
  if (!made) return;
  const del = (path: string) => api(page, path, { method: "DELETE" }).catch(() => null);
  for (const n of made.tickets.reverse()) await del(`/api/helpdesk/tickets/${n}`);
  if (made.type) await del(`/api/helpdesk/admin/request-types/${made.type}`);
  if (made.workflow) await del(`/api/helpdesk/admin/workflows/${made.workflow}`);
  for (const t of made.teams) await del(`/api/helpdesk/admin/teams/${t}`);
}

test("the builder: who does it, any amount, a named group, Undo and what the cards say", async ({ page }) => {
  test.setTimeout(180_000);
  const s = stamp();
  const made = await setUp(page, s, (team) => [
    { key: "t1", kind: "task", title: "Order the laptop", team_id: team, due: { field: "start", offset_days: -30 }, when: { match: "all", rules: [{ source: "answer", field: "laptop", op: "is_true" }] } },
    { key: "g1", kind: "parallel", steps: [{ key: "t2", kind: "task", title: "Set up accounts", team_id: team }, { key: "t3", kind: "task", title: "Get a badge", team_id: team }] },
    { key: "w1", kind: "wait", title: "Wait two weeks", until: { after_hours: 336 } },
    { key: "f1", kind: "finish", title: "Solve the request", csat: false },
  ]);
  test.skip(!made, "community build: the helpdesk answers 402");
  try {
    await page.goto(`/desk/workflows/${made!.slug}`);
    const line = (name: string) => page.locator("[data-line]").filter({ has: page.locator("textarea", { hasText: name }) });
    const when = (name: string) => line(name).locator('[data-cell="when"]');
    const who = (name: string) => line(name).locator('[data-cell="who"]');
    const number = page.getByLabel("How many");
    const unit = page.getByLabel("Before or after what");

    // The boxes show what is stored, whatever it is.
    await expect(when("Order the laptop")).toContainText("30 days before");
    await when("Order the laptop").click();
    await expect(number).toHaveValue("30");
    await expect(unit).toHaveValue("before:start");
    await number.fill("");
    await expect(page.getByText("Enter a number.")).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(number, "an impossible number is not taken").toBeVisible();
    await number.fill("45");
    await page.keyboard.press("Enter");
    await expect(when("Order the laptop")).toContainText("45 days before");
    await expect(when("Order the laptop"), "the cursor is back on the line").toBeFocused();
    await when("Wait two weeks").click();
    await expect(number).toHaveValue("14");
    await expect(unit).toHaveValue("days");
    await number.fill("60");
    await page.getByRole("button", { name: "Set", exact: true }).click();
    await expect(when("Wait two weeks")).toContainText("60 days");

    // Who does it: a named person by typing, then whoever did an earlier step.
    await expect(who("Order the laptop"), "a new team shares nothing out").toHaveAttribute("aria-label", /waits until someone takes it$/);
    await who("Order the laptop").focus();
    await page.keyboard.type(made!.myName.slice(0, 1));
    const search = page.getByRole("combobox", { name: "Search teams and people" });
    await expect(search).toHaveValue(made!.myName.slice(0, 1));
    await search.fill(made!.myName);
    await page.getByRole("option", { name: new RegExp(`${made!.myName}.*IT ${s}`) }).first().click();
    await expect(who("Order the laptop")).toContainText(`${made!.myName}, IT ${s}`);
    await who("Set up accounts").click();
    await search.fill("same");
    await page.keyboard.press("Enter");
    await expect(who("Set up accounts")).toContainText("Same as Order the laptop");
    await expect(page.getByRole("list", { name: "Set on Order the laptop" })).toContainText("Only if: Needs a laptop is Yes");

    // Steps that start together have a name.
    await line("Set up accounts").getByRole("button", { name: "Settings of Set up accounts" }).click();
    await line("Set up accounts").getByLabel("What they are called together (optional)").fill("Before day one");
    await expect(page.getByRole("list", { name: "Set on Set up accounts" })).toContainText("Before day one: 2 at the same time");

    // Remove, and Undo on the notice.
    await page.getByRole("button", { name: "More actions for Wait two weeks" }).click();
    await page.getByRole("menuitem", { name: "Remove" }).click();
    await expect(line("Wait two weeks")).toHaveCount(0);
    await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
    await expect(line("Wait two weeks")).toHaveCount(1);

    // With no task before it, a new one asks for its team; after one, it takes that team.
    await page.getByRole("button", { name: "More actions for Order the laptop" }).click();
    await page.getByRole("menuitem", { name: "Add a step above" }).click();
    await page.keyboard.type("Read the request");
    await expect(who("Read the request")).toContainText("Who does it");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(line("Read the request").getByText("Choose who does it.")).toBeVisible();
    await expect(who("Read the request")).toBeFocused();
    await page.getByRole("button", { name: "More actions for Read the request" }).click();
    await page.getByRole("menuitem", { name: "Remove" }).click();
    await page.getByRole("button", { name: "Add a step", exact: true }).click();
    await page.keyboard.type("Say hello");
    await expect(who("Say hello")).toContainText(`IT ${s}`);
    await page.getByRole("button", { name: "More actions for Say hello" }).click();
    await page.getByRole("menuitem", { name: "Remove" }).click();

    // The test run says who, and each warning once.
    await page.getByRole("button", { name: "Test run" }).click();
    const trial = page.getByRole("dialog", { name: "Test run" });
    await trial.getByLabel("Needs a laptop (sample)").selectOption({ label: "Yes" });
    await trial.getByRole("button", { name: "Run test" }).click();
    await expect(trial.getByText(new RegExp(`done by ${made!.myName}`))).toBeVisible({ timeout: 30_000 });
    await expect(trial.getByText(/so the task has no due date/)).toHaveCount(1);
    await trial.getByRole("button", { name: "Close" }).click();

    // Published: it says what starts it, and what was chosen is stored.
    await page.getByRole("button", { name: /^Publish/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Publish changes" }).click();
    await expect(page.getByText(/^Published/)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(`Started now by New starter ${s}.`)).toBeVisible();
    const saved = (await api(page, `/api/helpdesk/admin/workflows/${made!.workflow}`)).body;
    const steps = (saved.workflow ?? saved).definition.steps;
    expect(steps[0].assign).toEqual({ kind: "user", user_id: made!.me });
    expect(steps[0].due).toEqual({ field: "start", offset_days: -45 });
    expect(steps[1].title).toBe("Before day one");
    expect(steps[1].steps[0].assign).toEqual({ kind: "step", step_key: "t1" });
    expect(steps[2].until).toEqual({ after_hours: 1440 });
  } finally {
    await cleanUp(page, made);
  }
});

test("the desk: a step's ticket, and solving the request with steps open", async ({ page }) => {
  test.setTimeout(180_000);
  const s = stamp();
  const made = await setUp(page, s, (team, me) => [
    { key: "t1", kind: "task", title: `Order the laptop ${s}`, team_id: team, assign: { kind: "user", user_id: me } },
    { key: "t2", kind: "task", title: "Get a badge", team_id: team },
    { key: "f1", kind: "finish", title: "Solve the request", csat: false },
  ]);
  test.skip(!made, "community build: the helpdesk answers 402");
  try {
    const pub = await api(page, `/api/helpdesk/admin/workflows/${made!.workflow}/publish`, { method: "POST", body: {} });
    expect(pub.status, JSON.stringify(pub.body)).toBe(200);
    const sent = await api(page, "/api/helpdesk/requests", { method: "POST", body: { request_type_id: made!.type, subject: `New starter: Sam Lee ${s}`, body: "Starts Monday.", answers: { laptop: true } } });
    expect([200, 201], JSON.stringify(sent.body)).toContain(sent.status);
    const parentNo = Number(sent.body?.ticket?.number ?? sent.body?.number);
    made!.tickets.push(parentNo);
    let taskNo = 0;
    await expect
      .poll(async () => (taskNo = (await api(page, `/api/helpdesk/tickets/${parentNo}`)).body?.children?.[0]?.number ?? 0))
      .toBeGreaterThan(0);
    made!.tickets.push(taskNo);
    const task = (await api(page, `/api/helpdesk/tickets/${taskNo}`)).body;
    expect(task.ticket.assignee_id, "the step's own person has it").toBe(made!.me);

    // The request's number finds its card, and the step on it says which one it is.
    await page.goto(`/desk?view=open&q=${parentNo}`);
    const queue = page.locator(`li[data-number="${parentNo}"]`);
    await queue.getByRole("button", { name: /^1 step for / }).click();
    await expect(queue.getByTestId("card-step")).toContainText(`#${parentNo}-1`);

    // Its page: a note to write on, who asked, and the way to ask them.
    await page.goto(`/desk/tickets/${taskNo}`);
    await expect(page.getByRole("textbox", { name: "Internal note" })).toBeVisible();
    await expect(page.getByRole("radio", { name: /^Reply/ })).toHaveCount(0);
    await expect(page.getByTestId("no-address")).toHaveCount(0);
    await expect(page.getByTestId("requester-strip-empty")).toHaveCount(0);
    await expect(page.getByTestId("task-requester")).toContainText(`Asked for this in #${parentNo}`);
    await expect(page.getByText(`Step 1 of 3 of #${parentNo}`).first()).toBeVisible();
    await page.getByRole("link", { name: "Ask the requester" }).click();
    await expect(page).toHaveURL(new RegExp(`/desk/tickets/${parentNo}$`));
    await expect(page.getByRole("textbox", { name: "Reply" })).toBeFocused();

    // Solve asks, and keeping it open changes nothing.
    await page.getByRole("button", { name: "Solve", exact: true }).click();
    const ask = page.getByRole("dialog", { name: "Solve with 2 steps still open?" });
    await expect(ask).toContainText("Get a badge");
    await expect(ask).toContainText("The step under way is closed");
    await ask.getByRole("button", { name: "Keep it open" }).click();
    expect((await api(page, `/api/helpdesk/tickets/${taskNo}`)).body.ticket.status).toBe("new");

    await page.getByRole("button", { name: "Solve", exact: true }).click();
    await ask.getByRole("button", { name: "Solve anyway" }).click();
    await expect.poll(async () => (await api(page, `/api/helpdesk/tickets/${taskNo}`)).body.ticket.status, { timeout: 40_000 }).toBe("closed");

    // Its page says why, and offers no Mark done.
    await page.goto(`/desk/tickets/${taskNo}`);
    await expect(page.getByTestId("task-ended")).toContainText("Not needed any more");
    await expect(page.getByRole("button", { name: "Mark done" })).toHaveCount(0);
    await expect(page.getByText(`Closed: request #${parentNo} was solved before this step was done`)).toBeVisible();
  } finally {
    await cleanUp(page, made);
  }
});
