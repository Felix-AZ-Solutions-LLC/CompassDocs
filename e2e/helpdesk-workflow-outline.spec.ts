import { test, expect, type Page } from "@playwright/test";
import { ADMIN, login, api } from "./helpers";

// 1.42.0, the workflow builder as an outline: a workflow typed with the
// keyboard, a list pasted in, stages, steps moved by the grip and by
// dragging, several changed at once, Undo, what is missing said on the line,
// an older workflow left as it was until someone puts it in stages, a
// ready-made one with its form, the picture, and a phone.
//
// Licensed builds only (the helpdesk API answers 402 on the community
// build). Everything it creates carries a stamp and is deleted at the end.

const stamp = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;

interface Desk {
  s: string;
  it: number;
  hr: number;
  type: number;
}

async function desk(page: Page): Promise<Desk | null> {
  await login(page, ADMIN);
  if ((await api(page, "/api/helpdesk/request-types")).status === 402) return null;
  const s = stamp();
  const team = async (name: string) => (await api(page, "/api/helpdesk/admin/teams", { method: "POST", body: { name: `${name} ${s}` } })).body.team.id as number;
  const it = await team("IT Support");
  const hr = await team("HR");
  const rt = await api(page, "/api/helpdesk/admin/request-types", {
    method: "POST",
    body: { title: `Starter ${s}`, team_id: hr, form: [{ key: "start", label: "Start date", type: "date" }, { key: "laptop", label: "Needs a laptop", type: "checkbox" }] },
  });
  expect(rt.status, JSON.stringify(rt.body)).toBe(201);
  return { s, it, hr, type: rt.body.request_type.id };
}

async function workflow(page: Page, d: Desk, name: string, definition: object) {
  const r = await api(page, "/api/helpdesk/admin/workflows", { method: "POST", body: { title: `${name} ${d.s}`, definition } });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.workflow as { id: number; slug: string };
}

async function cleanUp(page: Page, d: Desk | null) {
  if (!d) return;
  const all = (await api(page, "/api/helpdesk/admin/workflows")).body.workflows as { id: number; title: string }[];
  for (const w of all.filter((x) => x.title.includes(d.s))) await api(page, `/api/helpdesk/admin/workflows/${w.id}`, { method: "DELETE" });
  const types = (await api(page, "/api/helpdesk/admin/request-types")).body.request_types as { id: number; title: string }[];
  for (const t of types.filter((x) => x.title.includes(d.s))) await api(page, `/api/helpdesk/admin/request-types/${t.id}`, { method: "DELETE" });
  for (const t of [d.it, d.hr]) await api(page, `/api/helpdesk/admin/teams/${t}`, { method: "DELETE" });
}

const line = (page: Page, name: string) => page.locator("[data-line]").filter({ has: page.locator("textarea", { hasText: name }) });
const names = (page: Page) => page.getByRole("textbox", { name: /^Name of step/ }).evaluateAll((all) => all.map((e) => (e as HTMLTextAreaElement).value));
const draft = async (page: Page, id: number) => {
  const w = (await api(page, `/api/helpdesk/admin/workflows/${id}`)).body.workflow;
  return (w.draft ?? w.definition) as { stages?: { key: string; title: string }[]; steps: any[] };
};
const save = async (page: Page) => {
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.").last()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Unsaved changes")).toHaveCount(0);
};

test("a workflow typed from the keyboard: names, who, when, the next step", async ({ page }) => {
  test.setTimeout(180_000);
  const d = await desk(page);
  test.skip(!d, "community build: the helpdesk answers 402");
  try {
    const w = await workflow(page, d!, "Typed", { trigger: { request_type_id: d!.type }, steps: [] });
    await page.goto(`/desk/workflows/${w.slug}`);
    await page.getByRole("button", { name: "Add a step", exact: true }).click();
    await page.keyboard.type("Order the laptop");
    await page.keyboard.press("Tab");
    await page.keyboard.type(`it support ${d!.s}`);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.type("7");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Control+Enter");
    await page.keyboard.type("Create accounts");
    await page.keyboard.press("Enter");
    // An empty line is no step: it is left out when the workflow is saved.
    await page.keyboard.press("Enter");
    await expect(line(page, "Order the laptop").locator('[data-cell="when"]')).toContainText("7 days before");
    await save(page);
    const def = await draft(page, w.id);
    expect(def.stages).toBeUndefined();
    expect(def.steps.map((x) => [x.title, x.team_id, x.where, x.due ?? null])).toEqual([
      ["Order the laptop", d!.it, "line", { field: "start", offset_days: -7 }],
      ["Create accounts", d!.it, "line", null],
    ]);

    // Up goes to the line above; Alt+Down moves it; Ctrl+Z puts it back.
    await page.getByRole("textbox", { name: "Name of step 2" }).focus();
    await page.keyboard.press("ArrowUp");
    await expect(page.getByRole("textbox", { name: "Name of step 1" })).toBeFocused();
    await page.keyboard.press("Alt+ArrowDown");
    expect((await names(page)).slice(0, 2)).toEqual(["Create accounts", "Order the laptop"]);
    await page.keyboard.press("Control+z");
    expect((await names(page)).slice(0, 2)).toEqual(["Order the laptop", "Create accounts"]);
    await page.getByRole("button", { name: "Redo" }).click();
    expect((await names(page)).slice(0, 2)).toEqual(["Create accounts", "Order the laptop"]);
  } finally {
    await cleanUp(page, d);
  }
});

test("a pasted list, stages, moving, several at once and Undo", async ({ page }) => {
  test.setTimeout(240_000);
  const d = await desk(page);
  test.skip(!d, "community build: the helpdesk answers 402");
  try {
    const w = await workflow(page, d!, "Pasted", { trigger: { request_type_id: d!.type }, steps: [] });
    await page.goto(`/desk/workflows/${w.slug}`);
    await page.getByRole("button", { name: "Add something else" }).click();
    await page.getByRole("menuitem", { name: "Paste a list" }).click();
    const dialog = page.getByRole("dialog", { name: "Paste a list" });
    const it = `IT Support ${d!.s}`;
    const hr = `HR ${d!.s}`;
    await dialog.getByRole("textbox").fill(`Before they start:\nHR approves the start | ${hr}\nOrder the laptop | ${it} | 7 days before\n+ Create accounts | ${it} | 5 days before\nThe first day:\nWelcome | ${hr} | same day\nIT induction | ${it}\nSolve the request`);
    await expect(dialog.getByRole("status")).toHaveText("6 steps in 2 stages. 5 with somebody to do them, 3 with a day.");
    await dialog.getByRole("button", { name: "Add 6 steps" }).click();
    await save(page);
    let def = await draft(page, w.id);
    expect(def.stages!.map((g) => g.title)).toEqual(["Before they start", "The first day"]);
    expect(def.steps.map((x) => x.kind)).toEqual(["approval", "parallel", "task", "task", "finish"]);

    // Folding a stage hides its steps; the numbers go on across stages.
    await page.getByRole("button", { name: "Hide the steps of Before they start" }).click();
    await expect(line(page, "Order the laptop")).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Name of step 4" })).toHaveValue("Welcome");
    await page.getByRole("button", { name: "Show the steps of Before they start" }).click();

    // By the grip's menu, into another stage.
    await page.getByRole("button", { name: "Move IT induction" }).click();
    await page.getByRole("menuitem", { name: "To Before they start" }).click();
    expect(await names(page)).toEqual(["HR approves the start", "Order the laptop", "Create accounts", "IT induction", "Welcome", "Solve the request"]);

    // By dragging: under the pointer, and Escape leaves it where it was.
    const drag = async (from: string, above: string, drop: boolean) => {
      const g = (await line(page, from).locator("[data-grip]").boundingBox())!;
      const to = (await line(page, above).boundingBox())!;
      await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
      await page.mouse.down();
      await page.mouse.move(g.x + g.width / 2, g.y - 20, { steps: 4 });
      await page.mouse.move(g.x + g.width / 2, to.y + 2, { steps: 8 });
      await page.waitForTimeout(150);
      if (!drop) await page.keyboard.press("Escape");
      await page.mouse.up();
    };
    await drag("Welcome", "HR approves the start", false);
    expect((await names(page))[4]).toBe("Welcome");
    await drag("Welcome", "HR approves the start", true);
    expect((await names(page)).slice(0, 2)).toEqual(["Welcome", "HR approves the start"]);
    await page.getByRole("button", { name: "Undo", exact: true }).first().click();
    expect((await names(page))[4]).toBe("Welcome");

    // Several at once: a range with Shift, then who, when, where and the same time.
    await page.getByRole("button", { name: "Select", exact: true }).click();
    await page.getByRole("checkbox", { name: "Select Order the laptop" }).click();
    await page.getByRole("checkbox", { name: "Select IT induction" }).click({ modifiers: ["Shift"] });
    const bar = page.getByRole("region", { name: "Selected steps" });
    await expect(bar).toContainText("3 selected");
    await bar.getByRole("button", { name: "Who" }).click();
    await page.getByRole("combobox", { name: "Search teams and people" }).fill(hr);
    await page.keyboard.press("Enter");
    await bar.getByRole("button", { name: "When" }).click();
    await page.getByLabel("How many").fill("2");
    await page.keyboard.press("Enter");
    await bar.getByRole("button", { name: "Where" }).click();
    await page.getByRole("menuitem", { name: "Its own ticket" }).click();
    await bar.getByRole("button", { name: "At the same time" }).click();
    await page.keyboard.press("Escape");
    await bar.getByRole("button", { name: "Clear selection" }).click();
    await save(page);
    def = await draft(page, w.id);
    const together = def.steps.find((x) => x.kind === "parallel");
    expect(together.steps.map((x: any) => [x.title, x.team_id, x.where, x.due])).toEqual(
      ["Order the laptop", "Create accounts", "IT induction"].map((t) => [t, d!.hr, "ticket", { field: "start", offset_days: -2 }])
    );

    // A stage copied whole, and taken away again with Undo.
    await page.getByRole("button", { name: "More actions for Before they start" }).click();
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await expect(page.getByRole("region", { name: "Before they start (copy)" })).toBeVisible();
    expect(await names(page)).toHaveLength(10);
    await page.keyboard.press("Control+z");
    expect(await names(page)).toHaveLength(6);
  } finally {
    await cleanUp(page, d);
  }
});

test("what is missing is said on its line, and a step moved above the one it reads from says so", async ({ page }) => {
  test.setTimeout(180_000);
  const d = await desk(page);
  test.skip(!d, "community build: the helpdesk answers 402");
  try {
    const w = await workflow(page, d!, "Missing", {
      trigger: { request_type_id: d!.type },
      steps: [
        { key: "a", kind: "task", title: "Build the laptop", team_id: d!.it },
        { key: "b", kind: "task", title: "Hand it over", team_id: d!.it, assign: { kind: "step", step_key: "a" } },
      ],
    });
    await page.goto(`/desk/workflows/${w.slug}`);
    await page.getByRole("button", { name: "Move Hand it over" }).click();
    await page.getByRole("menuitem", { name: "Move up" }).click();
    const why = /“Build the laptop” is no longer before this step/;
    await expect(line(page, "Hand it over").getByText(why)).toBeVisible();
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("One step needs something first. It is said on its line.")).toBeVisible();
    await expect(line(page, "Hand it over").locator('[data-cell="who"]')).toBeFocused();
    await page.keyboard.press("Control+z");
    await expect(page.getByText(why)).toHaveCount(0);
    await expect(page.getByText("Unsaved changes")).toHaveCount(0);

    await page.getByRole("textbox", { name: "Name of step 1" }).fill("");
    await page.getByRole("button", { name: /^Publish/ }).click();
    await expect(page.getByText("Give this step a name.")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Name of step 1" })).toBeFocused();
  } finally {
    await cleanUp(page, d);
  }
});

test("an older workflow stays as it was until someone changes it; stages, the picture and a phone", async ({ page }) => {
  test.setTimeout(180_000);
  const d = await desk(page);
  test.skip(!d, "community build: the helpdesk answers 402");
  try {
    const due = (n: number) => ({ due: { field: "start", offset_days: n } });
    const steps = [
      { key: "ok", kind: "approval", title: "Manager approves", approver: { kind: "manager" }, on_decline: "close" },
      { key: "g", kind: "parallel", steps: [{ key: "a", kind: "task", title: "Order the laptop", team_id: d!.it, ...due(-7) }, { key: "b", kind: "task", title: "Contract", team_id: d!.hr, ...due(-5) }] },
      { key: "c", kind: "task", title: "Welcome", team_id: d!.hr, due: { field: "start" } },
      { key: "e", kind: "task", title: "30-day check-in", team_id: d!.hr, ...due(30) },
      { key: "end", kind: "finish", title: "Solve the request" },
    ];
    const w = await workflow(page, d!, "Older", { trigger: { request_type_id: d!.type }, steps });
    await page.goto(`/desk/workflows/${w.slug}`);
    await expect(page.getByText(/^6 steps · not published yet$/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Gets a ticket of its own." })).toHaveCount(4);
    await expect(page.getByText("Unsaved changes")).toHaveCount(0);

    await page.getByRole("button", { name: "Put these in stages" }).click();
    await expect(page.getByText("6 steps in 3 stages · not published yet")).toBeVisible();
    await expect(page.getByRole("textbox", { name: /^Name of stage/ }).first()).toHaveValue("Before the start date");
    expect(await names(page)).toEqual(["Manager approves", "Order the laptop", "Contract", "Welcome", "30-day check-in", "Solve the request"]);
    await save(page);
    const def = await draft(page, w.id);
    expect(def.steps.map(({ stage: _s, ...x }) => x.key)).toEqual(["ok", "g", "c", "e", "end"]);
    expect(def.steps[1].steps[0].where, "still tickets of their own").toBeUndefined();

    await page.getByRole("radio", { name: "Picture" }).click();
    const picture = page.getByRole("list", { name: "The workflow as a picture" });
    await expect(picture).toContainText(`Someone sends the Starter ${d!.s} form`);
    await expect(picture.getByRole("heading", { name: "Before the start date" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Print" })).toBeVisible();
    await picture.getByRole("button", { name: "Welcome" }).click();
    await expect(page.getByRole("textbox", { name: "Name of step 4" })).toBeFocused();

    // A phone: nothing scrolls sideways, and who and when are under the name.
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)).toBe(false);
    const title = (await page.getByRole("textbox", { name: "Name of step 2" }).boundingBox())!;
    const who = (await line(page, "Order the laptop").locator('[data-cell="who"]').boundingBox())!;
    expect(who.y).toBeGreaterThan(title.y + title.height - 2);
    await line(page, "Order the laptop").getByRole("button", { name: "Settings of Order the laptop" }).click();
    await expect(line(page, "Order the laptop").getByRole("radio", { name: "In the request" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)).toBe(false);
  } finally {
    await cleanUp(page, d);
  }
});

test("a ready-made workflow: teams guessed, a draft and its form, published and shown", async ({ page }) => {
  test.setTimeout(180_000);
  const d = await desk(page);
  test.skip(!d, "community build: the helpdesk answers 402");
  try {
    await page.goto("/desk/workflows");
    await expect(page.getByRole("list", { name: "Ready-made workflows" }).getByRole("button")).toHaveCount(6);
    await page.getByRole("button", { name: /^Leaver/ }).click();
    const dialog = page.getByRole("dialog", { name: "Leaver" });
    await dialog.getByLabel("Name").fill(`Leaver ${d!.s}`);
    await expect(dialog.getByRole("combobox", { name: "HR", exact: true }), "a team is guessed from its name").not.toHaveValue("");
    await dialog.getByRole("combobox", { name: "HR", exact: true }).selectOption({ label: `HR ${d!.s}` });
    await dialog.getByRole("combobox", { name: "IT", exact: true }).selectOption({ label: `IT Support ${d!.s}` });
    await dialog.getByRole("combobox", { name: "Facilities", exact: true }).selectOption({ label: "Nobody: leave these steps out" });
    await dialog.getByRole("combobox", { name: "Finance", exact: true }).selectOption({ label: "Nobody: leave these steps out" });
    await expect(dialog.getByText("don't share their tickets out, so their steps wait")).toBeVisible();
    await dialog.getByRole("button", { name: "Create workflow" }).click();
    await expect(page.getByRole("heading", { level: 1, name: `Leaver ${d!.s}` })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("textbox", { name: "Name of stage 1" })).toHaveValue("Before they leave");
    await expect(line(page, "Take back the badge and keys")).toHaveCount(0);

    await page.getByRole("button", { name: /^Publish/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Publish changes" }).click();
    const show = page.getByRole("dialog", { name: `Show Leaver ${d!.s} in Get help?` });
    await show.getByRole("button", { name: "Show it" }).click({ timeout: 30_000 });
    await expect(page.getByText(`Leaver ${d!.s} is in Get help now.`)).toBeVisible();
    const types = (await api(page, "/api/helpdesk/admin/request-types")).body.request_types as { title: string; active: number }[];
    expect(types.find((t) => t.title === `Leaver ${d!.s}`)?.active).toBe(1);
  } finally {
    await cleanUp(page, d);
  }
});
