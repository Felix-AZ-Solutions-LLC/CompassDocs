import { test, expect, type Locator, type Page } from "@playwright/test";
import { ADMIN, api, login } from "./helpers";

// "Nothing gets lost" and "Paste, drop, see" (1.29.0) in a real browser:
//   document editor     typed text comes back after a reload, with Restore and
//                       Discard; saving ends it; text older than what was
//                       saved since says so; signing out removes it
//   attachments panel   several files at once, one refused, the rest go in; a
//                       drop attaches, a drop beside the panel does nothing
//   newsletter          a save over someone else's newer one is stopped
//   get help (licensed) a screenshot pasted in the reply box attaches and is
//                       sent; cells copied from Excel paste as text; an unsent
//                       reply comes back after a reload
//   desk (licensed)     the same paste in the composer; New ticket closed and
//                       opened again is as it was left
// The licensed ones skip themselves on a community build (402).

const see = expect.configure({ timeout: 45_000 });
const stamp = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
/** A 2×2 PNG. */
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGM4YWNjU3GCAUIBACWiBXm4fctXAAAAAElFTkSuQmCC";

async function newDoc(page: Page, content = "First text."): Promise<number> {
  const made = await api(page, "/api/documents", { method: "POST", body: { space_id: 1, title: `Kept drafts ${stamp()}`, type: "article", status: "published", content } });
  expect([200, 201], JSON.stringify(made.body)).toContain(made.status);
  return made.body.doc.id as number;
}

async function openEditor(page: Page, id: number): Promise<Locator> {
  await page.goto(`/doc/${id}/edit`);
  const editor = page.locator(".tiptap").first();
  await editor.waitFor({ state: "visible" });
  await page.waitForTimeout(1_500); // the Markdown round trip settles
  return editor;
}

/** Paste as a browser does: a file and, for Excel, the text beside it. */
async function paste(box: Locator, clip: { png?: boolean; text?: string; html?: string }) {
  await box.focus();
  await box.evaluate(
    (el, { clip, PNG }) => {
      const dt = new DataTransfer();
      if (clip.text) dt.setData("text/plain", clip.text);
      if (clip.html) dt.setData("text/html", clip.html);
      if (clip.png) dt.items.add(new File([Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0))], "image.png", { type: "image/png" }));
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    },
    { clip, PNG }
  );
}

async function drop(target: Locator, name: string) {
  await target.evaluate((el, name) => {
    const dt = new DataTransfer();
    dt.items.add(new File(["dropped"], name, { type: "text/plain" }));
    for (const type of ["dragenter", "dragover", "drop"]) el.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, name);
}

test("the document editor gives back what was typed after a reload", async ({ page }) => {
  await login(page, ADMIN);
  const id = await newDoc(page);
  page.on("dialog", (d) => void d.accept());
  const words = `Kept words ${stamp()}`;
  try {
    let editor = await openEditor(page, id);
    await editor.click();
    await page.keyboard.type(words);
    await see(page.getByTestId("draft-kept-at")).toContainText("Kept on this device");
    await page.reload();

    editor = page.locator(".tiptap").first();
    const offer = page.getByTestId("draft-offer");
    await see(offer).toContainText(/We kept what you wrote at \d/);
    await expect(editor).not.toContainText(words);
    await offer.getByRole("button", { name: "Restore" }).click();
    await see(editor).toContainText(words);
    await expect(offer).toHaveCount(0);

    // Saved: nothing is offered any more.
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL(`**/doc/${id}`);
    await expect(page.locator("body")).toContainText(words);
    await openEditor(page, id);
    await expect(offer).toHaveCount(0);

    // Typed, left, and someone saved in between: it says so before anything is replaced.
    await page.locator(".tiptap").first().click();
    await page.keyboard.type("Late words");
    await see(page.getByTestId("draft-kept-at")).toBeVisible();
    await page.goto(`/doc/${id}`);
    const put = await api(page, `/api/documents/${id}`, { method: "PUT", body: { title: "Someone else's title", content: "Someone else's text." } });
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    await openEditor(page, id);
    await see(offer).toContainText("a newer version has been saved since");
    await expect(offer.getByRole("link", { name: /See the newer version/ })).toBeVisible();
    await offer.getByRole("button", { name: "Discard" }).click();
    await expect(offer).toHaveCount(0);
    await page.reload();
    await page.waitForTimeout(1_500);
    await expect(offer).toHaveCount(0);
  } finally {
    await page.goto("/");
    await api(page, `/api/documents/${id}`, { method: "DELETE" });
  }
});

test("signing out removes what was kept", async ({ page }) => {
  await login(page, ADMIN);
  const id = await newDoc(page);
  page.on("dialog", (d) => void d.accept());
  const kept = () => page.evaluate(() => Object.entries({ ...localStorage }).filter(([k]) => k.startsWith("compass-draft")).map(([, v]) => v).join("\n"));
  try {
    const editor = await openEditor(page, id);
    await editor.click();
    await page.keyboard.type("Private words");
    await see(page.getByTestId("draft-kept-at")).toBeVisible();
    await page.goto("/");
    expect(await kept()).toContain("Private words");
    await page.getByRole("button", { name: /, account menu$/ }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await page.waitForURL(/\/login/);
    expect(await kept()).toBe("");
  } finally {
    await login(page, ADMIN);
    await api(page, `/api/documents/${id}`, { method: "DELETE" });
  }
});

test("attachments: several at once, one refused, the rest go in; dropped files too", async ({ page }) => {
  await login(page, ADMIN);
  const id = await newDoc(page);
  try {
    await page.goto(`/doc/${id}`);
    const panel = page.getByRole("region", { name: "Attachments" });
    await see(panel).toBeVisible();
    await panel.locator('input[type="file"][multiple]').setInputFiles([
      { name: "one.txt", mimeType: "text/plain", buffer: Buffer.from("1") },
      { name: "empty.txt", mimeType: "text/plain", buffer: Buffer.alloc(0) },
      { name: "two.txt", mimeType: "text/plain", buffer: Buffer.from("2") },
    ]);
    await see(panel.getByRole("link", { name: /^one\.txt/ })).toBeVisible();
    await see(panel.getByRole("link", { name: /^two\.txt/ })).toBeVisible();
    const chips = panel.getByTestId("file-chip");
    await see(chips).toHaveCount(1);
    await expect(chips).toContainText("“empty.txt” is empty.");

    await drop(panel, "dropped.txt");
    await see(panel.getByRole("link", { name: /^dropped\.txt/ })).toBeVisible();
    await drop(page.locator("h1").first(), "beside.txt");
    await page.waitForTimeout(500);
    expect(page.url()).toContain(`/doc/${id}`);
    await expect(panel.getByText("beside.txt")).toHaveCount(0);
  } finally {
    await api(page, `/api/documents/${id}`, { method: "DELETE" });
  }
});

test("a newsletter saved by someone else meanwhile is not overwritten, and the text is still here", async ({ page }) => {
  await login(page, ADMIN);
  const made = await api(page, "/api/newsletter", { method: "POST", body: { subject: `Kept ${stamp()}`, body: "First text.", mode: "newsletter", group_ids: [] } });
  expect([200, 201], JSON.stringify(made.body)).toContain(made.status);
  const id = (made.body.newsletter ?? made.body).id as number;
  page.on("dialog", (d) => void d.accept());
  try {
    await page.goto(`/newsletter/${id}`);
    const subject = page.getByLabel("Subject").first();
    await see(subject).toBeVisible();
    await page.waitForTimeout(1_500);
    // Theirs first: since 1.29.11 a draft here saves by itself two seconds after the typing stops.
    const other = await api(page, `/api/newsletter/${id}`, { method: "PATCH", body: { subject: "Their subject" } });
    expect(other.status, JSON.stringify(other.body)).toBe(200);
    await subject.fill("My subject");
    await page.keyboard.press("Control+s");
    await see(page.getByText(/Someone else saved this newsletter/)).toBeVisible();
    await expect(subject).toHaveValue("My subject");
    expect((await api(page, `/api/newsletter/${id}`)).body.newsletter.subject).toBe("Their subject");
    await page.getByRole("button", { name: "Load it here and keep mine as a draft" }).click();
    await see(subject).toHaveValue("Their subject");
    await page.getByTestId("draft-offer").getByRole("button", { name: "Restore" }).click();
    await see(subject).toHaveValue("My subject");
  } finally {
    await page.goto("/");
    await api(page, `/api/newsletter/${id}`, { method: "DELETE" });
  }
});

const licensed = async (page: Page) => (await api(page, "/api/helpdesk/counts")).status !== 402;

test("Get help: a pasted screenshot attaches and is sent; Excel cells paste as text; an unsent reply comes back", async ({ page }) => {
  test.setTimeout(240_000);
  await login(page, ADMIN);
  test.skip(!(await licensed(page)), "helpdesk is not licensed in this build");
  expect([200, 201, 409]).toContain((await api(page, "/api/helpdesk/admin/setup/starter", { method: "POST", body: {} })).status);
  await page.goto("/help/new/report-a-problem");
  await page.getByLabel("What do you need?").fill(`Screen flickers ${stamp()}`);
  await page.getByLabel("Tell us more").fill("Since this morning.");
  await page.getByLabel("How much does it stop you working?").selectOption("slowed");
  await paste(page.getByLabel("Tell us more"), { png: true });
  await see(page.getByTestId("file-chip")).toHaveAttribute("data-state", "done");
  await page.getByRole("button", { name: "Send request" }).click();
  await page.waitForURL(/\/help\/requests\/\d+$/);
  await see(page.getByRole("link", { name: /^Screenshot \d{4}-/ }).first()).toBeVisible();

  const box = page.getByLabel("Add a message");
  await paste(box, { png: true, text: "Name\tSeat\nDana\t4B", html: "<table><tr><td>Dana</td></tr></table>" });
  await page.waitForTimeout(300);
  await expect(page.getByTestId("file-chip")).toHaveCount(0);

  const words = `Here is the screen ${stamp()}`;
  await box.fill(words);
  await page.waitForTimeout(2_500);
  await page.reload();
  const offer = page.getByTestId("draft-offer");
  await see(offer).toContainText("We kept what you wrote at");
  await offer.getByRole("button", { name: "Restore" }).click();
  await expect(box).toHaveValue(words);
  await expect(box).toBeFocused();

  await paste(box, { png: true });
  const chip = page.getByTestId("file-chip");
  await see(chip).toHaveAttribute("data-state", "done");
  await expect(chip).toContainText(/Screenshot \d{4}-\d\d-\d\d at \d\d\.\d\d\.\d\d\.png/);
  await expect(chip.locator("img")).toBeVisible();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await see(page.getByText(words)).toBeVisible();
  await expect(chip).toHaveCount(0);
  await expect(box).toHaveValue("");
  await page.reload();
  await see(box).toBeVisible();
  await page.waitForTimeout(500);
  await expect(offer).toHaveCount(0);
});

test("the desk: a pasted screenshot in the composer; New ticket closed and opened again is as it was", async ({ page }) => {
  test.setTimeout(240_000);
  await login(page, ADMIN);
  test.skip(!(await licensed(page)), "helpdesk is not licensed in this build");
  const users = (await api(page, "/api/users/mentionable")).body.users as { id: number; username: string }[];
  const me = users.find((u) => u.username === ADMIN.username)!.id;
  const team = await api(page, "/api/helpdesk/admin/teams", { method: "POST", body: { name: `E2E Paste ${stamp()}`, icon: "monitor", members: [{ user_id: me, role: "lead" }] } });
  expect(team.status, JSON.stringify(team.body)).toBe(201);
  const teamId = team.body.team.id as number;
  const made = await api(page, "/api/helpdesk/tickets", { method: "POST", body: { subject: "Screen flickers", body: "Since this morning.", team_id: teamId, priority: "normal", requester_id: me } });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  const n = made.body.ticket.number as number;
  try {
    await page.goto(`/desk/tickets/${n}?team=${teamId}`);
    const box = page.getByRole("textbox", { name: "Reply", exact: true });
    await see(box).toBeVisible();
    await page.waitForTimeout(1_000);
    await paste(box, { png: true });
    const files = page.locator('section[aria-label="Reply"]').getByRole("list", { name: "Attachments" });
    await see(files.getByTestId("file-chip")).toHaveAttribute("data-state", "done");
    await box.fill("Please try the other cable.");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await see(page.getByText("Please try the other cable.").first()).toBeVisible();
    await expect(files).toHaveCount(0);

    await page.goto(`/desk?team=${teamId}`);
    await see(page.getByRole("button", { name: "New ticket" })).toBeVisible();
    await page.getByRole("button", { name: "New ticket" }).click();
    const dialog = page.getByRole("dialog", { name: "New ticket" });
    const text = `Walk-in ${stamp()}`;
    await dialog.getByLabel("Subject").fill(text);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await page.getByRole("button", { name: "New ticket" }).click();
    await expect(dialog.getByLabel("Subject")).toHaveValue(text);
    await expect(dialog.getByTestId("new-ticket-again")).toBeVisible();
    await page.keyboard.press("Escape");
    // After a reload too.
    await page.reload();
    await see(page.getByRole("button", { name: "New ticket" })).toBeVisible();
    await page.waitForTimeout(1_000);
    await page.getByRole("button", { name: "New ticket" }).click();
    await see(dialog.getByLabel("Subject")).toHaveValue(text);
    await dialog.getByRole("button", { name: "Start over" }).click();
    await expect(dialog.getByLabel("Subject")).toHaveValue("");
  } finally {
    await page.goto("/desk");
    await api(page, `/api/helpdesk/tickets/${n}`, { method: "DELETE" });
    await api(page, `/api/helpdesk/admin/teams/${teamId}`, { method: "DELETE" });
  }
});
