import { test, expect, type Page } from "@playwright/test";
import { ADMIN, login, api } from "./helpers";

// 1.29.10: policies and training work one way. My to-dos (/todo) holds what
// waits on a person, Done what they finished; the old addresses lead there.
// Compliance's rows keep Remind and put the rest in a More menu that explains
// each choice; the Overview's numbers open their list; Remind everyone
// overdue shows who before it sends. Training's decks come first, New deck
// is a button, a program's "new members" is a switch, assigning takes a due
// date and a note, and a quiz keeps its answers.
//
// CI runs the community build, where read confirmation and training are not
// licensed: the first test checks what that build shows, the others skip
// themselves and run on the EE rig.

const stamp = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const main = (page: Page) => page.locator("#main");

async function makeDoc(page: Page, title: string, content: string): Promise<number> {
  const made = await api(page, "/api/documents", { method: "POST", body: { space_id: 1, title, type: "policy", status: "published", content, tags: [] } });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  return made.body.doc.id;
}

const SLIDES = [
  "## Leaving the building",
  "",
  "Take the stairs.",
  "",
  ":::quiz",
  "Q: Which way out",
  "- [x] The stairs",
  "- [ ] The elevator",
  ":::",
  "",
  "---",
  "",
  "## Meeting point",
  "",
  "Meet at the gate.",
  "",
  ":::quiz",
  "Q: Where do you meet",
  "- [x] The gate",
  "- [ ] The kitchen",
  ":::",
].join("\n");

test("the old addresses lead to the list, and a reminder for everyone needs its license and a kind it knows", async ({ page }) => {
  await login(page, ADMIN);
  const licensed = { policy: (await api(page, "/api/admin/compliance")).status !== 402, training: (await api(page, "/api/training/my")).status !== 402 };

  for (const [kind, on] of Object.entries(licensed)) {
    const preview = await api(page, `/api/todo/remind-overdue?kind=${kind}&scope=all`);
    expect(preview.status, kind).toBe(on ? 200 : 402);
  }
  expect((await api(page, "/api/todo/remind-overdue?kind=other&scope=all")).status).toBe(400);
  expect((await api(page, "/api/todo?kind=policy&id=0")).status).toBe(400);

  await page.goto("/training");
  if (licensed.training) await page.waitForURL((u) => u.pathname === "/todo" && u.searchParams.get("kind") === "training");
  else await expect(page.locator("h1")).toContainText("Training");
  await page.goto("/compliance");
  if (licensed.policy) await page.waitForURL((u) => u.pathname === "/todo" && u.searchParams.get("kind") === "policies");
  else await expect(page.locator("h1")).toContainText("Compliance");
});

test("a policy's More menu explains its choices, and the Overview's numbers open their list", async ({ page }) => {
  await login(page, ADMIN);
  test.skip((await api(page, "/api/admin/compliance")).status === 402, "policy_ack is not licensed in this build; the EE rig runs the flow");
  const title = `E2E calmer row ${stamp()}`;
  let docId: number | undefined;
  try {
    docId = await makeDoc(page, title, "## Policy\n\nShort text.");
    expect((await api(page, "/api/admin/compliance", { method: "POST", body: { docId, action: "request", notify: false } })).status).toBe(200);

    await page.goto("/compliance/overview");
    await page.getByRole("definition").first().waitFor();
    await main(page).getByRole("link", { name: /^Pending/ }).click();
    await page.waitForURL((u) => u.pathname === "/compliance/policies" && u.searchParams.get("only") === "pending");

    const row = main(page).locator("li", { hasText: title });
    await expect(row.getByRole("button", { name: "Remind", exact: true })).toBeVisible();
    await row.getByRole("button", { name: `More actions for ${title}` }).click();
    const menu = page.getByRole("menu", { name: `More actions for ${title}` });
    for (const name of ["Ask everyone to re-confirm…", "Read confirmation settings", "Download the record", "Stop requiring", "Retire policy…"]) {
      const item = menu.getByRole("menuitem", { name });
      await expect(item).toBeVisible();
      expect(await item.getAttribute("aria-describedby"), `${name} says what it does`).toBeTruthy();
    }
    await page.keyboard.press("Escape");

    await page.goto("/compliance/overview");
    await page.getByRole("button", { name: "Remind everyone overdue" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(/Nobody is overdue|get a reminder|gets a reminder|reminded lately/);
    await dialog.getByRole("button", { name: /^(Cancel|Close)$/ }).last().click();
    await expect(dialog).toHaveCount(0);
  } finally {
    if (docId) await api(page, `/api/documents/${docId}`, { method: "DELETE" });
  }
});

test("training: a deck from the button, assigned with a date and a note, its quiz answers kept, and Done", async ({ page }) => {
  test.setTimeout(120_000);
  await login(page, ADMIN);
  test.skip((await api(page, "/api/training/decks")).status === 402, "training is not licensed in this build; the EE rig runs the flow");
  const title = `E2E fire drill ${stamp()}`;
  let docId: number | undefined;
  let deckId: number | undefined;
  try {
    docId = await makeDoc(page, title, SLIDES);

    // Decks first; the form is behind New deck.
    await page.goto("/training/decks");
    await page.getByRole("button", { name: "New deck" }).click();
    await expect(page.getByRole("dialog")).toContainText("New training deck");
    await page.keyboard.press("Escape");
    const made = await api(page, "/api/training/decks", { method: "POST", body: { document_id: docId } });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    deckId = made.body.id;

    // Assigned to the admin with a day and a note.
    const people: { id: number; sublabel: string }[] = (await api(page, "/api/training/decks")).body?.users ?? [];
    const me = people.find((u) => u.sublabel.startsWith(`${ADMIN.username} `))?.id;
    expect(me).toBeTruthy();
    const past = await api(page, `/api/training/decks/${deckId}`, { method: "POST", body: { user_ids: [me], due_date: "2001-01-01" } });
    expect(past.status, "a day that has passed is refused").toBe(400);
    const due = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
    const sent = await api(page, `/api/training/decks/${deckId}`, { method: "POST", body: { user_ids: [me], due_date: due, note: "Before the <b>audit</b>" } });
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);

    // The list: how long is left and the note, as text.
    await page.goto("/todo?kind=training");
    const row = main(page).locator("li", { hasText: title });
    await expect(row).toBeVisible();
    await expect(row).toContainText("Before the <b>audit</b>");
    await expect(row.locator('[data-tt^="Due "]')).toContainText(/\d+ days/);
    await row.getByRole("link", { name: new RegExp(title) }).last().click();
    await page.waitForURL(/\/training\/take\/\d+/);

    // One answer, then out and in again: it is still there.
    await page.getByRole("radio", { name: "The elevator" }).check();
    await page.getByRole("button", { name: /Save & exit/ }).click();
    await page.waitForURL((u) => u.pathname === "/todo");
    await page.goto("/todo?kind=training");
    await main(page).locator("li", { hasText: title }).getByRole("link").last().click();
    await page.waitForURL(/\/training\/take\/\d+/);
    await expect(page.getByRole("radio", { name: "The elevator" })).toBeChecked();

    // The blank is named before handing in; the wrong one links to its slide.
    await page.getByRole("button", { name: "Confirmation" }).click();
    await expect(page.getByText(/1 not answered yet/)).toBeVisible();
    await page.getByRole("button", { name: "Question 2, slide 2" }).click();
    await page.getByRole("radio", { name: "The gate" }).check();
    await page.getByRole("button", { name: "Confirmation" }).click();
    await page.getByRole("button", { name: "Submit answers" }).click();
    await page.getByRole("button", { name: "Question 1, slide 1" }).click();
    await page.getByRole("radio", { name: "The stairs" }).check();
    await page.getByRole("button", { name: "Confirmation" }).click();
    await page.getByRole("button", { name: "Submit answers" }).click();
    await page.getByRole("button", { name: /mark complete/ }).click();
    await expect(page.getByText(/left\. Next: |That was the last one/)).toBeVisible();

    await page.goto("/todo/done");
    const done = page.getByRole("list", { name: "Done" }).locator("li", { hasText: title });
    await expect(done).toContainText("Completed");
    await expect(done.getByRole("link", { name: `Certificate for ${title}` })).toBeVisible();
  } finally {
    if (deckId) await api(page, `/api/training/decks/${deckId}`, { method: "DELETE" });
    if (docId) await api(page, `/api/documents/${docId}`, { method: "DELETE" });
  }
});
