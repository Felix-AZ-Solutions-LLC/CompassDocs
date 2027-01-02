// What a new customer does on the first day, in the browser.
//
//   node test/release/first-day.mjs <address> <username> <password> <setup token | still-there | full-disk> <edition>
//
// With a setup token: the wizard, then a space, a document and a file in it.
// "still-there": signs in again and finds them. "full-disk": a file too big for
// what is left is refused in words, and the document can still be written.

import { chromium } from "@playwright/test";
import { person, must } from "./client.mjs";
import { signIn } from "./walk.mjs";

const [base, username, password, mode, edition] = process.argv.slice(2);
const TITLE = "How we answer the phone";

const browser = await chromium.launch(process.env.E2E_CHROMIUM_PATH ? { executablePath: process.env.E2E_CHROMIUM_PATH } : {});
const context = await browser.newContext({ timezoneId: "America/Phoenix" });
try {
  if (mode === "still-there") {
    const page = await signIn(context, base, username, password);
    await page.goto(`${base}/search?q=${encodeURIComponent("answer the phone")}`);
    await page.getByRole("link", { name: TITLE }).first().click();
    await page.getByRole("heading", { name: TITLE }).waitFor();
    must((await page.locator("main").innerText()).includes("Say your name first"), "The document and its text are there");
    await page.getByText("numbers.csv").first().waitFor();
    must(true, "The file is still on it");
  } else if (mode === "full-disk") {
    const me = await person(base, username, password);
    const doc = await write(me);
    const before = await attach(me, doc, "small.txt", 1024);
    must(before.status === 200, "A small file fits", before);
    const big = await attach(me, doc, "big.pdf", 9 * 1024 * 1024);
    must(big.status === 507 && /disk for files is full/.test(big.body.error), "A file bigger than what is left is refused, and says why", big);
    const again = await attach(me, doc, "small-2.txt", 1024);
    must(again.status === 200, "The room it had begun to use is free again", again);
    const saved = await me.call("PUT", `/api/documents/${doc}`, { title: TITLE, content: "Say your name first, then ask how you can help. Then listen." });
    must(saved.status === 200, "The document can still be changed", saved);
    const now = await me.call("GET", `/api/documents/${doc}`);
    must(JSON.stringify(now.body).includes("Then listen."), "And the change is there", now);
    must((await fetch(`${base}/readyz`)).status === 200, "The server still says it is ready");
  } else {
    const page = await context.newPage();
    await page.goto(base);
    await page.waitForURL(/\/setup/);
    must(true, "A new server opens on its setup page");
    await page.getByLabel("Setup token").fill("AAAAA-AAAAA-AAAAA-AAAAA");
    await page.getByLabel(/Company \/ workspace name/).fill("Harbour Lane Dental");
    await page.getByLabel("Full name").fill("Jordan Blake");
    await page.getByLabel("Username").fill(username);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password").fill(password);
    const go = page.getByRole("button", { name: "Create account & get started" });
    await go.click();
    await page.getByText(/Enter the setup token from the server log/).waitFor();
    must(true, "A wrong setup token is refused");
    await page.getByLabel("Setup token").fill(mode);
    await go.click();
    await page.waitForURL((u) => u.pathname === "/" || u.pathname === "/whats-new", { timeout: 30_000 });
    must(true, "The first administrator is in");

    const me = await person(base, username, password);
    const doc = await write(me);
    const file = await attach(me, doc, "numbers.csv", 2048);
    must(file.status === 200, "A file is on the document", file);
    await page.goto(`${base}/doc/${doc}`);
    await page.getByRole("heading", { name: TITLE }).waitFor();
    must(true, "The first document opens");
    const desk = await me.call("GET", "/api/helpdesk/admin/settings");
    must(desk.status === 402, `The ${edition} edition asks for a licence for the helpdesk`, desk);
  }
} finally {
  await browser.close();
}

async function write(me) {
  const space = await me.call("POST", "/api/admin/spaces", { name: "Front desk", visibility: "internal" });
  must(space.status < 300, "The first space is made", space);
  const made = await me.call("POST", "/api/documents", { title: TITLE, content: "Say your name first, then ask how you can help.", status: "published", space_id: space.body.space?.id });
  must(made.status < 300, "The first document is made", made);
  return made.body.doc.id;
}

function attach(me, doc, name, bytes) {
  const form = new FormData();
  form.set("file", new File([name.endsWith(".pdf") ? "%PDF-1.4\n" + "0".repeat(bytes) : "a,b\n".repeat(bytes / 4)], name));
  return me.call("POST", `/api/documents/${doc}/attachments`, form);
}
