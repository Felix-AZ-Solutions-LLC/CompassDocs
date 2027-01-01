import { test, expect } from "@playwright/test";
import { ADMIN, api, login } from "./helpers";

// 1.39.2: with "reduce motion" on, Mermaid measured its labels before the
// styles it had just set were in, and drew small boxes out of place.
test("a diagram is drawn the same with reduced motion", async ({ browser }) => {
  const sizes: number[][] = [];
  let id: number | undefined;
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    const ctx = await browser.newContext({ reducedMotion });
    const page = await ctx.newPage();
    try {
      await login(page, ADMIN);
      id ??= (
        await api(page, "/api/documents", {
          method: "POST",
          body: { space_id: 1, title: `E2E diagram ${Date.now()}`, type: "knowledge", status: "draft", content: "```mermaid\nflowchart LR\n  A[Alert or report] --> B{Customers affected?}\n  B -- Yes --> C[Page everyone on the rota]\n```" },
        })
      ).body.doc.id;
      await page.goto(`/doc/${id}`);
      const svg = page.locator(".md-diagram svg").first();
      await expect(svg).toBeVisible({ timeout: 45_000 });
      sizes.push(await svg.evaluate((s) => (s.getAttribute("viewBox") ?? "").split(" ").slice(2).map((n) => Math.round(Number(n)))));
      if (reducedMotion === "reduce") await api(page, `/api/documents/${id}`, { method: "DELETE" });
    } finally {
      await ctx.close();
    }
  }
  expect(sizes[0][0]).toBeGreaterThan(200);
  expect(sizes[1]).toEqual(sizes[0]);
});
