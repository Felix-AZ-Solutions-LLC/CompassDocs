import { expect, type Locator, type Page } from "@playwright/test";

// Writing a rule on its page (Desk settings → Rules, 1.44.0) as a person does:
// the menus under If and Then add a chip, whose settings open under the row.

/** A new rule's page, ready to write on. */
export async function newRule(page: Page, name: string): Promise<void> {
  await page.goto("/desk/settings/rules/new");
  const box = page.getByRole("textbox", { name: "Name", exact: true });
  await expect(box).toBeVisible({ timeout: 120_000 });
  await box.fill(name);
}

/** The open chip's settings. */
export const panel = (page: Page): Locator => page.getByTestId("rule-panel");

/** "Add a condition" or "Add an action", and the settings it opens. */
export async function add(page: Page, what: "condition" | "action", label: string): Promise<Locator> {
  await page.getByRole("button", { name: what === "condition" ? "Add a condition" : "Add an action", exact: true }).click();
  await page.getByRole("menuitemradio", { name: label, exact: true }).click();
  const p = panel(page);
  await expect(p).toBeVisible();
  return p;
}

/** A chip of the sentence, by its words. */
export const chip = (page: Page, words: string | RegExp): Locator => page.getByTestId("rule-sentence").getByRole("button", { name: words });

/** A rule's row in the list, by its own name (another row's "disagrees" note may name it too). */
export const ruleRow = (page: Page, name: string): Locator => page.locator("[data-rule]").filter({ has: page.getByRole("link", { name, exact: true }) });
