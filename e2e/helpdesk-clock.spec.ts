import { test, expect } from "@playwright/test";
import { ADMIN, login, api } from "./helpers";

// 1.39.3: a workspace on the 12-hour clock sees it in office hours, holidays
// and contact cards too. The setting and the day added are put back. Licensed
// rig only.

const slow = expect.configure({ timeout: 60_000 });

test("office hours and a half-day holiday follow the 12-hour setting", async ({ page }) => {
  await login(page, ADMIN);
  test.skip((await api(page, "/api/helpdesk/admin/settings")).status === 402, "helpdesk is not licensed in this build");
  await page.setViewportSize({ width: 1440, height: 900 });
  const was = (await api(page, "/api/admin/settings")).body.time_format as string;
  const made = await api(page, "/api/helpdesk/admin/holiday-sets", { method: "POST", body: { name: `Clock ${Date.now().toString(36)}` } });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  const set = made.body.holiday_set.id as number;
  const put = async (time_format: string) => expect((await api(page, "/api/admin/settings", { method: "PATCH", body: { time_format } })).status).toBeLessThan(300);
  try {
    const day = await api(page, `/api/helpdesk/admin/holiday-sets/${set}/holidays`, { method: "POST", body: { holidays: [{ date: `${new Date().getFullYear()}-12-24`, name: "Short day", closed_from: "13:00", closed_to: null, recurring_yearly: false }] } });
    expect(day.status, JSON.stringify(day.body)).toBeLessThan(300);
    await put("12h");
    await page.goto("/desk/settings/calendars/holidays");
    await page.getByRole("button", { name: new RegExp(made.body.holiday_set.name) }).first().click();
    await slow(page.getByText("From 1:00 PM")).toBeVisible();
    await page.goto("/desk/settings/calendars");
    await slow(page.getByText(/Now: .*\d:\d\d [AP]M to/)).toBeVisible();
  } finally {
    await put(was);
    await api(page, `/api/helpdesk/admin/holiday-sets/${set}`, { method: "DELETE" });
  }
});
