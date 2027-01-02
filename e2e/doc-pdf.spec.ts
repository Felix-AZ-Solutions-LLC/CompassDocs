// A page sent out as a PDF (RELEASE-TESTING.md 7.6): what "Print or save as
// PDF" gives somebody who has only the file. Read from the file itself:
// Chromium writes its parts (headings, tables, pictures) into a tagged PDF.
// The order of a handbook's pages is in handbooks-print.

import { expect, test } from "@playwright/test";
import { ADMIN, api, login } from "./helpers";

const count = (pdf: string, what: RegExp) => (pdf.match(what) ?? []).length;

test("a page as a PDF opens, and has its headings, its whole table and its picture", async ({ page }) => {
  await login(page, ADMIN);
  const stamp = Date.now();
  const made = await api(page, "/api/documents", {
    method: "POST",
    body: { space_id: 1, title: `Fire plan ${stamp}`, type: "knowledge", status: "draft", content: "Soon.", tags: [] },
  });
  expect(made.status).toBe(201);
  const id = made.body.doc.id as number;
  try {
    const picture = await page.evaluate(async (doc) => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 120, height: 80 });
      const on = canvas.getContext("2d")!;
      on.fillStyle = "#c00";
      on.fillRect(10, 10, 90, 50);
      const form = new FormData();
      form.append("file", new File([await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!)))], "plan.png", { type: "image/png" }));
      const res = await fetch(`/api/documents/${doc}/attachments`, { method: "POST", body: form });
      return (await res.json()).attachment.id as number;
    }, id);
    const rows = Array.from({ length: 60 }, (_, i) => `| Room ${i + 1} | Warden ${i + 1} |`).join("\n");
    const content = `## Before a fire\n\nKnow your way out.\n\n![The way out](/api/attachments/${picture})\n\n## Who looks after which room\n\n| Room | Warden |\n| --- | --- |\n${rows}\n\n### Afterwards\n\nMeet in the car park.\n`;
    expect((await api(page, `/api/documents/${id}`, { method: "PUT", body: { title: `Fire plan ${stamp}`, type: "knowledge", status: "published", content, tags: [] } })).status).toBe(200);

    await page.goto(`/doc/${id}`);
    await expect.poll(() => page.getByAltText("The way out").evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(120);
    const pdf = (await page.pdf({ preferCSSPageSize: true, tagged: true, outline: true })).toString("latin1");

    expect(pdf.slice(0, 5)).toBe("%PDF-");
    expect(pdf.trimEnd().slice(-5)).toBe("%%EOF");
    expect(count(pdf, /\/Type\s*\/Page[^s]/g), "sixty rooms need more than one sheet").toBeGreaterThan(1);
    expect(count(pdf, /\/S\s*\/H1\b/g), "its title").toBe(1);
    expect(count(pdf, /\/S\s*\/H2\b/g)).toBe(2);
    expect(count(pdf, /\/S\s*\/H3\b/g)).toBe(1);
    expect(count(pdf, /\/S\s*\/Table\b/g)).toBe(1);
    expect(count(pdf, /\/S\s*\/TD\b/g), "no row is lost at the foot of a sheet").toBe(120);
    // By its own size, so the workspace's logo can't stand in for it.
    expect(pdf, "the picture").toMatch(/\/Subtype\s*\/Image\s*\/Width 120\s*\/Height 80\b/);
    for (const heading of ["Before a fire", "Who looks after which room", "Afterwards"]) expect(pdf, "in the file's own contents").toContain(`/Title (${heading})`);
  } finally {
    await api(page, `/api/documents/${id}`, { method: "DELETE" });
  }
});
