import { test, expect } from "@playwright/test";
import { ADMIN, login, api } from "./helpers";

// 1.9.2 (item D5): the share page and the public document page render the
// same standalone document, and a body that opens with "# Title" does not
// show the title twice. Attachment links on the share page carry the token.

const stamp = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;

test("public and shared documents drop the duplicate title and share one layout", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await login(page, ADMIN);
  const s = stamp();
  const title = `E2E Standalone ${s}`;
  let spaceId: number | undefined;
  let docId: number | undefined;
  let insideSpaceId: number | undefined;
  let insideId: number | undefined;
  let priorShare: unknown;
  try {
    const space = await api(page, "/api/admin/spaces", {
      method: "POST",
      body: { name: `E2E Public ${s}`, slug: `e2e-public-${s}`, description: "", visibility: "public" },
    });
    spaceId = space.body?.space?.id ?? space.body?.id;
    expect(spaceId, "public space created").toBeTruthy();
    const made = await api(page, "/api/documents", {
      method: "POST",
      body: {
        space_id: spaceId,
        title,
        type: "knowledge",
        status: "published",
        content: `# ${title}\n\nFirst paragraph of the body.\n\n## A real section\n\nMore.\n`,
        summary: "A one-line summary.",
        tags: ["alpha"],
      },
    });
    expect(made.status).toBe(201);
    docId = made.body?.doc?.id;
    const slug = made.body?.doc?.slug;
    expect(slug, "the document has a slug").toBeTruthy();

    // A page only people who sign in may read, and links to both.
    const inside = await api(page, "/api/admin/spaces", { method: "POST", body: { name: `E2E Inside ${s}`, slug: `e2e-inside-${s}`, description: "", visibility: "internal" } });
    insideSpaceId = inside.body?.space?.id ?? inside.body?.id;
    const secret = await api(page, "/api/documents", { method: "POST", body: { space_id: insideSpaceId, title: `Secret ${s}`, type: "knowledge", status: "published", content: "Text.", summary: "", tags: [] } });
    insideId = secret.body?.doc?.id;
    expect(insideId).toBeTruthy();
    const linked = await api(page, `/api/documents/${docId}`, {
      method: "PUT",
      body: { type: "policy", cover: true, applies_to: "Everybody at the desk", summary_points: ["Ask **first**"], content: `# ${title}\n\nFirst paragraph of the body.\n\n## A real section\n\nSee [the public page](/doc/${docId}#a-real-section) and [the inside page](/doc/${insideId}).\n\n### A part of it\n\nMore.\n\n::page-break[The second part]\n\nOn a sheet of its own.\n` },
    });
    expect(linked.status, JSON.stringify(linked.body)).toBe(200);

    // An attachment, so the share page has a link to carry the token on.
    const up = await page.request.post(`/api/documents/${docId}/attachments`, {
      multipart: { file: { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") } },
    });
    expect(up.ok(), "attachment uploaded").toBeTruthy();

    // The public site and share links may be off by default; turn both on.
    const site = await api(page, "/api/admin/public-site");
    priorShare = { enabled: site.body?.config?.enabled, shareLinks: site.body?.config?.shareLinks };
    const on = await api(page, "/api/admin/public-site", { method: "PATCH", body: { enabled: true, shareLinks: true } });
    expect(on.status, "public site and share links enabled").toBeLessThan(300);
    const share = await api(page, `/api/documents/${docId}/share`, { method: "POST", body: {} });
    expect(share.status, "share created").toBeLessThan(300);
    const shareUrl: string = share.body?.share?.url ?? `/share/${share.body?.share?.token}`;

    const anon = await browser.newContext();
    const apage = await anon.newPage();
    for (const url of [`/public/e2e-public-${s}/${slug}`, shareUrl]) {
      await apage.goto(url);
      await expect(apage.locator("h1"), `${url}: one masthead`).toHaveCount(1);
      await expect(apage.locator("h1")).toHaveText(title);
      await expect(apage.locator("article h1"), `${url}: no duplicated title in the body`).toHaveCount(0);
      await expect(apage.locator("article h2")).toHaveText(["A real section", "The second part"]);
      await expect(apage.getByText("First paragraph of the body.")).toBeVisible();
      await expect(apage.getByText("A one-line summary.")).toBeVisible();
      await expect(apage.getByRole("heading", { name: "Attachments" })).toBeVisible();
      await expect(apage.getByRole("link", { name: /^notes\.txt/ })).toBeVisible();
      await expect(apage.getByRole("button", { name: /print/i })).toBeVisible();
    }
    const href = await apage.getByRole("link", { name: "Download notes.txt" }).getAttribute("href");
    expect(href, "the share page's attachment link carries the share token").toMatch(/\?share=/);

    // 1.39.0: the document page's own sheet and bar, and nothing that leads to sign-in.
    for (const url of [`/public/e2e-public-${s}/${slug}`, shareUrl]) {
      await apage.goto(url);
      // A page break is a new sheet, the cover has the title and the summary,
      // and the policy's facts box names nobody.
      await expect(apage.locator(".doc-sheet")).toHaveCount(2);
      await expect(apage.locator(".doc-sheet").first().locator(".doc-cover")).toContainText("A one-line summary.");
      await expect(apage.locator("[data-doc-facts]")).toContainText("Everybody at the desk");
      await expect(apage.locator("[data-doc-facts]")).toContainText("Ask first");
      await expect(apage.locator("[data-doc-facts]")).not.toContainText("Owner");
      await expect(apage.locator(".doc-sheet").last().getByRole("heading", { name: "Attachments" })).toBeVisible();
      await apage.getByRole("button", { name: /^Contents/ }).click();
      await expect(apage.getByRole("link", { name: "A real section" })).toBeVisible();
      await expect(apage.getByRole("link", { name: "the public page" })).toHaveAttribute("href", `/public/e2e-public-${s}/${slug}#a-real-section`);
      await expect(apage.getByText("the inside page")).toBeVisible();
      await expect(apage.getByRole("link", { name: "the inside page" })).toHaveCount(0);
      const html = await (await anon.request.get(url)).text();
      expect(html, `${url}: nothing about the private one`).not.toContain(`/doc/${insideId}`);
      expect(html).not.toContain(`Secret ${s}`);
    }
    // How they read is this browser's: kept on the next page, before anything runs.
    await apage.getByRole("button", { name: "Text size and width" }).first().click();
    await apage.getByRole("radio", { name: "Large" }).click();
    await apage.goto(`/public/e2e-public-${s}/${slug}`);
    expect((await anon.cookies()).find((c) => c.name === "compass-reading")?.value).toMatch(/\.large$/);
    expect(await (await anon.request.get(shareUrl)).text()).toContain('data-read-size="large"');
    for (const width of [390, 1024]) {
      await apage.setViewportSize({ width, height: 800 });
      expect(await apage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `no sideways scroll at ${width}`).toBe(true);
    }
    await anon.close();
  } finally {
    const prior = priorShare as { enabled?: boolean; shareLinks?: boolean } | undefined;
    if (prior && typeof prior.enabled === "boolean") {
      await api(page, "/api/admin/public-site", {
        method: "PATCH",
        body: { enabled: prior.enabled, ...(typeof prior.shareLinks === "boolean" ? { shareLinks: prior.shareLinks } : {}) },
      });
    }
    for (const id of [docId, insideId]) if (id) await api(page, `/api/documents/${id}`, { method: "DELETE" });
    if (insideSpaceId) await api(page, `/api/admin/spaces/${insideSpaceId}`, { method: "DELETE" });
    if (spaceId) await api(page, `/api/admin/spaces/${spaceId}`, { method: "DELETE" });
    await ctx.close();
  }
});
