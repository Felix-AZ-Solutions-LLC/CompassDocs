import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { ADMIN, EDITOR, login, api, ensureUser } from "./helpers";

// 1.29.1, files from Claude without an upload link (add_file over POST
// /api/mcp). In a browser: the waiting file tray, in the app and the desk
// (it appears when the person comes back to the tab, without a reload; drop,
// paste, Choose a file, Dismiss; a refusal can be tried again; the notice with
// Undo; phone width);
// "Added by Claude for you" with Undo in the Attachments panel; and the file
// waiting with a reply draft, which goes into the reply box and is never
// sent. The routes' own refusals are test/mcp-files.test.ts.
//
// Licensed parts (the desk) skip on the community build, which answers 402.

const look = expect.configure({ timeout: 30_000 });
const stamp = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const PNG_1PX = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PDF = "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n";

async function mcp(request: APIRequestContext, token: string, tool: string, args: Record<string, unknown>) {
  const res = await request.post("/api/mcp", {
    headers: { authorization: `Bearer ${token}` },
    data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } },
  });
  expect(res.status()).toBe(200);
  const body = await res.json();
  const text: string = body.result?.content?.[0]?.text ?? "";
  expect(body.result?.isError === true, text).toBe(false);
  return JSON.parse(text);
}

async function connect(page: Page): Promise<{ token: string; id: number | null }> {
  const minted = await api(page, "/api/account/tokens", { method: "POST", body: { name: `e2e-files-${stamp()}`, scopes: ["read", "write"] } });
  expect(minted.status).toBe(201);
  return { token: minted.body.token, id: minted.body.record?.id ?? null };
}

const tray = (page: Page) => page.getByTestId("waiting-file");

/** The person comes back to the tab from the chat. */
async function comeBack(page: Page) {
  // The tray asks at most every 4 seconds.
  await page.waitForTimeout(4_100);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
}

/** Drop or paste a file, as the browser would. */
async function give(page: Page, how: "drop" | "paste", file: { name: string; type: string; base64: string }) {
  await page.evaluate(
    ({ how, file }) => {
      const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], file.name, { type: file.type }));
      if (how === "paste") {
        document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
        return;
      }
      const zone = document.querySelector('[data-testid="waiting-file"]')!;
      for (const type of ["dragenter", "dragover", "drop"]) zone.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
    },
    { how, file }
  );
}

test("a file Claude asks for: drop, paste, choose, dismiss; and Undo on the page", async ({ page, request, browser }) => {
  test.setTimeout(180_000);
  await login(page, ADMIN);
  const { token, id: tokenId } = await connect(page);
  const title = `E2E supplier quotes ${stamp()}`;
  const doc = await mcp(request, token, "create_doc", { title, markdown: "Quotes we got." });
  try {
    // The tab is open first; the box appears when the person comes back to it, without a reload.
    await page.goto("/");
    await expect(tray(page)).toHaveCount(0);
    const asked = await mcp(request, token, "add_file", { doc_id: doc.id, how: "ask_person", filename: "quote.pdf", in_text: "show" });
    await comeBack(page);
    await look(tray(page)).toBeVisible();
    await expect(tray(page).getByRole("heading", { name: "Claude is waiting for a file" })).toBeVisible();
    await expect(tray(page)).toContainText(`quote.pdf, for ${title}`);
    await expect(tray(page)).toContainText(/Closes by itself in (1 hour|\d+ minutes)\./);
    await expect(tray(page).getByRole("link", { name: title })).toHaveAttribute("href", `/doc/${doc.id}`);
    // It takes no focus and is announced.
    expect(await page.evaluate(() => !!document.activeElement?.closest('[data-testid="waiting-file"]'))).toBe(false);
    await expect(page.getByTestId("waiting-file-said")).toHaveText(`Claude is waiting for quote.pdf, for ${title}.`);

    // Dropped: it lands on the page, and the assistant sees it.
    await give(page, "drop", { name: "quote.pdf", type: "application/pdf", base64: Buffer.from(PDF).toString("base64") });
    // The box goes, and a notice says where it is, with Undo.
    const notice = page.getByRole("region", { name: "Notices" });
    await look(notice).toContainText(`quote.pdf is on “${title}”.`);
    await expect(notice.getByRole("button", { name: /^Undo/ })).toBeVisible();
    await expect(tray(page)).toHaveCount(0);
    const status = await mcp(request, token, "file_status", { request_id: asked.request_id });
    expect(status.state).toBe("arrived");
    await page.goto(`/doc/${doc.id}`);

    // The Attachments panel says who added it, and Undo takes the file and its link out.
    const row = page.locator("li").filter({ hasText: "Added by Claude for you" });
    await look(row).toContainText("quote.pdf");
    await expect(page.locator(`main a[href="/api/attachments/${status.attachment_id}"]`).first()).toBeVisible();
    await row.getByRole("button", { name: /^Undo/ }).click();
    await look(page.getByText("quote.pdf was taken off the page.")).toBeVisible();
    await look(page.locator(`a[href="/api/attachments/${status.attachment_id}"]`)).toHaveCount(0);

    // Two at once, the first a picture: a file only named like one is refused in place, and a pasted screenshot takes the name.
    const picture = await mcp(request, token, "add_file", { doc_id: doc.id, how: "ask_person", filename: "error-screen.png", in_text: "show", alt: "The error" });
    const notes = await mcp(request, token, "add_file", { doc_id: doc.id, how: "ask_person", filename: "notes.txt" });
    await page.reload();
    await look(tray(page)).toContainText("error-screen.png");
    await expect(tray(page)).toContainText("1 more after this one.");
    await give(page, "drop", { name: "error-screen.png", type: "image/png", base64: Buffer.from("not a picture").toString("base64") });
    await look(tray(page).getByRole("alert")).toContainText("isn't one");
    await give(page, "paste", { name: "image.png", type: "image/png", base64: PNG_1PX });
    await look.poll(async () => (await mcp(request, token, "file_status", { request_id: picture.request_id })).state).toBe("arrived");
    expect((await mcp(request, token, "file_status", { request_id: picture.request_id })).added).toBe("error-screen.png");
    await look(page.getByRole("button", { name: "Enlarge picture: The error" })).toBeVisible();

    // The next one, by Choose a file.
    await look(tray(page)).toContainText("notes.txt");
    const chooser = page.waitForEvent("filechooser");
    await tray(page).getByRole("button", { name: "Choose a file" }).click();
    await (await chooser).setFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("From the call.") });
    await look(notice).toContainText(`notes.txt is in the attachments of “${title}”.`);
    expect((await mcp(request, token, "file_status", { request_id: notes.request_id })).state).toBe("arrived");

    // Dismissed: gone here, and the assistant is told. Nobody else ever sees it.
    const no = await mcp(request, token, "add_file", { doc_id: doc.id, how: "ask_person", filename: "never.pdf" });
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await ensureUser(page, EDITOR, "editor", "E2E Editor");
    await login(otherPage, EDITOR);
    await expect(tray(otherPage)).toHaveCount(0);
    await other.close();

    // On a phone: the whole width, nothing past the edge, the buttons in reach.
    await page.setViewportSize({ width: 360, height: 740 });
    await page.reload();
    await look(tray(page)).toContainText("never.pdf");
    const box = (await tray(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    expect(box.y + box.height).toBeLessThanOrEqual(740);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await tray(page).getByRole("button", { name: /^Dismiss: never\.pdf/ }).click();
    await look(tray(page)).toHaveCount(0);
    await look.poll(async () => (await mcp(request, token, "file_status", { request_id: no.request_id })).state).toBe("dismissed");
  } finally {
    await api(page, `/api/documents/${doc.id}`, { method: "DELETE" });
    if (tokenId) await api(page, `/api/account/tokens/${tokenId}`, { method: "DELETE" });
  }
});

test("a link for any file, the last resort: the drop page says what it wants and takes it once", async ({ page, request, browser }) => {
  await login(page, ADMIN);
  const { token, id: tokenId } = await connect(page);
  const title = `E2E link target ${stamp()}`;
  const doc = await mcp(request, token, "create_doc", { title, markdown: "Body." });
  try {
    const link = await mcp(request, token, "request_upload", { doc_id: doc.id, filename: "quote.pdf" });
    const path = new URL(link.upload_url).pathname;
    // Someone not signed in, as on a phone.
    const guest = await browser.newContext();
    const phone = await guest.newPage();
    await phone.goto(path);
    await expect(phone.getByRole("heading", { name: `Add quote.pdf to ${title}` })).toBeVisible();
    await phone.locator('input[type="file"]').setInputFiles({ name: "quote.pdf", mimeType: "application/pdf", buffer: Buffer.from(PDF) });
    await look(phone.getByRole("heading", { name: "File added" })).toBeVisible();
    await phone.goto(path);
    await expect(phone.getByText(/already been used/)).toBeVisible();
    await guest.close();
    expect((await mcp(request, token, "file_status", { request_id: link.request_id })).state).toBe("arrived");
  } finally {
    await api(page, `/api/documents/${doc.id}`, { method: "DELETE" });
    if (tokenId) await api(page, `/api/account/tokens/${tokenId}`, { method: "DELETE" });
  }
});

test("in the desk: the tray adds an internal note; a file with a draft goes into the reply box, unsent", async ({ page, request }) => {
  test.setTimeout(180_000);
  await login(page, ADMIN);
  const claude = await api(page, "/api/helpdesk/admin/claude");
  test.skip(claude.status === 402, "community build: the helpdesk answers 402");
  if (claude.body.level === "read") expect((await api(page, "/api/helpdesk/admin/claude", { method: "PUT", body: { level: "notes" } })).status).toBe(200);
  const { token, id: tokenId } = await connect(page);
  const s = stamp();
  const made = await api(page, "/api/helpdesk/requests", { method: "POST", body: { subject: `Quote needed ${s}`, body: "Please send the quote." } });
  expect(made.status).toBe(201);
  const number = made.body.ticket.number as number;
  try {
    await page.goto("/desk");
    await mcp(request, token, "add_file", { ticket: number, ticket_as: "internal_note", how: "ask_person", filename: "quote.pdf", note: `From the supplier ${s}.` });
    await comeBack(page);
    await look(tray(page)).toContainText(`quote.pdf, for ticket #${number}`);
    await expect(tray(page)).toContainText("The requester doesn't see it.");
    await give(page, "drop", { name: "quote.pdf", type: "application/pdf", base64: Buffer.from(PDF).toString("base64") });
    await look(page.getByText(`quote.pdf is on ticket #${number} as an internal note.`).first()).toBeVisible();
    const seen = (await api(page, `/api/helpdesk/tickets/${number}`)).body.messages as { kind: string; body: string }[];
    expect(seen.find((m) => m.body.includes(s) && m.body.includes("supplier"))?.kind).toBe("internal");

    // A script with a reply draft: listed on the card, then in the composer. Nothing is sent.
    await mcp(request, token, "hd_draft_reply", { number, body: `Run the attached script ${s}.` });
    await mcp(request, token, "add_file", { ticket: number, ticket_as: "draft_reply", filename: "fix.sh", content: "echo fixed\n" });
    await page.goto(`/desk/tickets/${number}`);
    const card = page.getByRole("region", { name: "Draft from Claude" });
    await look(card.getByRole("list", { name: "Files with this draft" }).getByText("fix.sh.txt")).toBeVisible();
    const count = ((await api(page, `/api/helpdesk/tickets/${number}`)).body.messages as unknown[]).length;
    await card.getByRole("button", { name: "Use as reply" }).click();
    await look(page.getByRole("textbox", { name: "Reply" })).toHaveValue(`Run the attached script ${s}.`);
    await look(card).toBeHidden();
    await expect(page.getByText("fix.sh.txt").first()).toBeVisible();
    expect(((await api(page, `/api/helpdesk/tickets/${number}`)).body.messages as unknown[]).length).toBe(count);
    // The agent's own Send takes the file with it.
    await page.getByRole("button", { name: /^Send/ }).first().click();
    await look.poll(async () => JSON.stringify((await api(page, `/api/helpdesk/tickets/${number}`)).body.messages).includes("fix.sh.txt")).toBe(true);
  } finally {
    await api(page, `/api/helpdesk/tickets/${number}`, { method: "DELETE" });
    if (tokenId) await api(page, `/api/account/tokens/${tokenId}`, { method: "DELETE" });
    if (claude.body.level === "read") await api(page, "/api/helpdesk/admin/claude", { method: "PUT", body: { level: "read" } });
  }
});
