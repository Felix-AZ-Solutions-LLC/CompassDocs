import { randomInt } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import { ADMIN, login, api, ensureUser } from "./helpers";

// 1.41.0 Helpdesk, the Steps tab (STYLEGUIDE §Helpdesk: the desk, "The Steps
// tab"): a request with stages and steps that are lines in it. The tab shows
// what is next and how far it is; a line is ticked to finish, with its
// hand-off field asked right there; a step still to come is given to someone
// ahead; a step is added, skipped and taken back for this request only; "can't
// be done" stops it until it is sent on; a step with its own ticket says "You
// are here"; the phone layout has Details as a tab; and the person who asked
// sees the stages with counts, never a step.
//
// Licensed builds only, as helpdesk-workflow-multi. Everything it makes
// carries a stamp and is deleted at the end. E2E_SHOTS=<folder> keeps the
// pictures the review wants.

const stamp = () => `${Date.now()}${randomInt(1000)}`;
const idOf = (b: any, key: string) => Number(b?.[key]?.id ?? b?.id);

async function shot(page: Page, name: string) {
  if (!process.env.E2E_SHOTS) return;
  await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png` });
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}-dark.png` });
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
}

test.describe("The Steps tab", () => {
  // The dev server compiles routes on first use; fail a stuck step instead of hanging the test.
  test.use({ actionTimeout: 60_000, viewport: { width: 1440, height: 1000 }, deviceScaleFactor: process.env.E2E_SHOTS ? 2 : 1 });

  test("follow, finish, give out ahead and change one request", async ({ page, browser }) => {
    test.setTimeout(600_000);
    const slow = expect.configure({ timeout: 90_000 });
    await login(page, ADMIN);
    test.skip((await api(page, "/api/helpdesk/request-types")).status === 402, "community build: the helpdesk answers 402");

    const s = stamp();
    const made: { team?: number; type?: number; workflow?: number; ticket?: number; users: number[] } = { users: [] };
    const TOVE = { username: `e2e_tove_${s}`, password: "E2eTove!12345abc" };
    const ASKER = { username: `e2e_asker_${s}`, password: "E2eAsk!12345abc" };
    try {
      await ensureUser(page, TOVE, "viewer", "Tove Berg");
      await ensureUser(page, ASKER, "viewer", "Ravi Menon");
      const people = (await api(page, "/api/users/mentionable")).body;
      const find = (u: string) => (people?.users ?? people ?? []).find((x: { username: string }) => x.username === u)?.id as number;
      const admin = find(ADMIN.username);
      const tove = find(TOVE.username);
      made.users.push(tove, find(ASKER.username));
      const roles = await api(page, "/api/admin/rbac/roles");
      const agentRole = (roles.body?.roles ?? []).find((r: { key: string }) => r.key === "helpdesk-agent");
      expect([200, 201]).toContain((await api(page, "/api/admin/rbac/assignments", { method: "POST", body: { role_id: agentRole.id, user_id: tove } })).status);

      const team = await api(page, "/api/helpdesk/admin/teams", { method: "POST", body: { name: `IT ${s}`, members: [{ user_id: admin, role: "lead" }, { user_id: tove, role: "agent" }] } });
      expect([200, 201]).toContain(team.status);
      made.team = idOf(team.body, "team");
      const t = made.team;
      const rt = await api(page, "/api/helpdesk/admin/request-types", {
        method: "POST",
        body: { title: `New starter ${s}`, description: "Steps tab spec", icon: "user-plus", team_id: t, form: [{ key: "name", label: "Who is starting?", type: "text", required: true }] },
      });
      expect([200, 201]).toContain(rt.status);
      made.type = idOf(rt.body, "request_type");
      const line = (key: string, title: string, stage: string, more = {}) => ({ key, kind: "task", where: "line", title, team_id: t, stage, ...more });
      const wf = await api(page, "/api/helpdesk/admin/workflows", {
        method: "POST",
        body: {
          title: `New starter flow ${s}`,
          definition: {
            trigger: { request_type_id: made.type },
            stages: [{ key: "ready", title: "Getting ready" }, { key: "day", title: "First day" }, { key: "after", title: "First week" }],
            steps: [
              line("acct", "Create the account", "ready", { assign: { kind: "user", user_id: admin }, outputs: [{ key: "login", label: "Sign-in name", type: "text", required: true }] }),
              line("mail", "Set up the mailbox", "ready"),
              { key: "laptop", kind: "task", title: "Prepare the laptop", team_id: t, stage: "day" },
              line("tour", "Show them around", "day"),
              line("check", "Ask how it is going", "after"),
              { key: "end", kind: "finish", title: "Solve the request", csat: false, stage: "after" },
            ],
          },
        },
      });
      expect([200, 201], JSON.stringify(wf.body)).toContain(wf.status);
      made.workflow = idOf(wf.body, "workflow");
      expect((await api(page, `/api/helpdesk/admin/request-types/${made.type}`, { method: "PATCH", body: { workflow_id: made.workflow } })).status).toBe(200);
      const pub = await api(page, `/api/helpdesk/admin/workflows/${made.workflow}/publish`, { method: "POST", body: {} });
      expect(pub.status, JSON.stringify(pub.body)).toBe(200);

      const asker = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const ap = await asker.newPage();
      await login(ap, ASKER);
      const req = await api(ap, "/api/helpdesk/requests", { method: "POST", body: { request_type_id: made.type, subject: `New starter: Sam Lee ${s}`, body: "Sam starts on Monday.", answers: { name: "Sam Lee" } } });
      expect([200, 201]).toContain(req.status);
      const no = Number(req.body?.ticket?.number ?? req.body?.number);
      made.ticket = no;

      // --- The tab beside the conversation ---------------------------------------------------
      await page.goto(`/desk/tickets/${no}`);
      const tabs = page.getByTestId("ticket-tabs");
      await slow(tabs.getByRole("link", { name: "Steps 0/6" })).toBeVisible();
      await expect(tabs.getByRole("link", { name: "Details" })).toBeHidden();
      await tabs.getByRole("link", { name: /^Steps/ }).click();
      await expect(page).toHaveURL(/tab=steps/);
      const steps = page.getByTestId("steps");
      const row = (key: string) => steps.locator(`[data-step="${key}"]`);
      await slow(steps.getByText(/Next: Create the account/)).toBeVisible();
      await expect(row("acct")).toHaveAttribute("data-state", "active");
      await expect(row("mail")).toHaveAttribute("data-state", "pending");
      await expect(steps.getByRole("button", { name: /Getting ready 0 of 2/ })).toHaveAttribute("aria-expanded", "true");

      // --- A step still to come is given to someone ahead ----------------------------------------
      await row("mail").getByRole("button", { name: /^Who does Set up the mailbox/ }).click();
      await page.getByRole("menuitemradio", { name: /Tove Berg/ }).click();
      await slow(page.getByText('"Set up the mailbox" is with Tove Berg.')).toBeVisible();
      await expect(row("mail")).toContainText("Tove Berg");
      await shot(page, "steps-tab");

      // --- Finish a line: its hand-off field is asked for right there ------------------------------
      await row("acct").getByRole("button", { name: "Mark Create the account done" }).click();
      const form = row("acct").getByRole("form", { name: "Finish Create the account" });
      await form.getByRole("button", { name: "Mark done" }).click();
      await expect(row("acct")).toHaveAttribute("data-state", "active");
      await form.getByLabel("Sign-in name").fill("sam.lee");
      await shot(page, "steps-finish");
      await form.getByRole("button", { name: "Mark done" }).click();
      await slow(page.getByText("Done: Create the account.")).toBeVisible();
      await slow(row("acct")).toHaveAttribute("data-state", "done");
      await expect(row("acct")).toContainText("Sign-in name: sam.lee");
      await slow(row("mail")).toHaveAttribute("data-state", "active");
      await expect(row("mail"), "what was planned holds when it starts").toContainText("Tove Berg");
      await slow(tabs.getByRole("link", { name: "Steps 1/6" })).toBeVisible();

      // --- Only this request: add a step, skip one and take it back ---------------------------------
      await row("mail").getByRole("button", { name: "Set up the mailbox", exact: true }).click();
      await row("mail").getByRole("button", { name: "Add a step after" }).click();
      const add = page.getByRole("dialog");
      await add.getByLabel("What has to be done").fill("Order a badge");
      await add.getByRole("button", { name: "Add step" }).click();
      await slow(page.getByText("Added: Order a badge.")).toBeVisible();
      const badge = steps.getByTestId("step").filter({ hasText: "Order a badge" });
      await slow(badge).toContainText("Added");
      await row("tour").getByRole("button", { name: "Show them around", exact: true }).click();
      await row("tour").getByRole("button", { name: "Skip", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Skip step" }).click();
      await slow(row("tour")).toHaveAttribute("data-state", "skipped");
      await row("tour").getByRole("button", { name: "Bring it back" }).click();
      await slow(row("tour")).toHaveAttribute("data-state", "pending");

      // --- The step's own person: reads the request, ticks their step, no more -----------------------
      const tc = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const tp = await tc.newPage();
      await login(tp, TOVE);
      const mine = await api(tp, `/api/helpdesk/tickets/${no}/steps`);
      const mailStep = (mine.body?.steps ?? mine.body?.view?.steps ?? []).find((x: { key: string }) => x.key === "mail");
      expect(mailStep?.can_finish, JSON.stringify(mine.body).slice(0, 300)).toBe(true);
      expect((await api(tp, `/api/helpdesk/steps/${mailStep.id}/complete`, { method: "POST", body: { outcome: "done" } })).status).toBe(200);
      await tc.close();
      await page.reload();
      await slow(row("mail")).toHaveAttribute("data-state", "done");

      // --- Can't be done: the request waits, and the step is opened again ------------------------------
      await badge.getByRole("button", { name: /^Order a badge/ }).click();
      await badge.getByRole("button", { name: "Can't be done" }).click();
      const cant = page.getByRole("dialog", { name: /Can't do .Order a badge./ });
      await cant.getByLabel("Why can't it be done?").fill("The badge printer is broken.");
      await cant.getByRole("button", { name: /Mark can't be done|Hand back/ }).click();
      await slow(badge).toHaveAttribute("data-state", "failed");
      await expect(badge).toContainText("The badge printer is broken.");
      await badge.getByRole("button", { name: "Skip", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Skip step" }).click();
      await slow(row("laptop")).toHaveAttribute("data-state", "active");

      // --- A step with its own ticket: the same list, "You are here" --------------------------------------
      await row("laptop").getByRole("button", { name: "Prepare the laptop", exact: true }).click();
      await row("laptop").getByRole("link", { name: new RegExp(`Open #${no}-`) }).click();
      await page.waitForURL((u) => /^\/desk\/tickets\/\d+$/.test(u.pathname) && !u.pathname.endsWith(`/${no}`));
      await tabs.getByRole("link", { name: /^Steps/ }).click();
      await slow(row("laptop")).toHaveAttribute("aria-current", "step");
      await expect(row("laptop")).toContainText("You are here");
      await shot(page, "steps-own-ticket");

      // --- The conversation: the workflow's lines fold --------------------------------------------------------
      await page.goto(`/desk/tickets/${no}`);
      await slow(page.getByRole("button", { name: /more from the workflow/ }).first()).toBeVisible();
      await shot(page, "conversation-fold");

      // --- Phone: Details is a tab, later stages start folded, nothing runs off the side -------------------------
      const pc = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: process.env.E2E_SHOTS ? 2 : 1, storageState: await page.context().storageState() });
      const ph = await pc.newPage();
      await ph.goto(`/desk/tickets/${no}?tab=steps`);
      const psteps = ph.getByTestId("steps");
      await slow(psteps.getByRole("button", { name: /First day/ })).toHaveAttribute("aria-expanded", "true");
      await expect(psteps.getByRole("button", { name: /First week/ })).toHaveAttribute("aria-expanded", "false");
      await expect(ph.getByTestId("ticket-tabs").getByRole("link", { name: "Details" })).toBeVisible();
      expect(await ph.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      await shot(ph, "steps-phone");
      await pc.close();

      // --- The person who asked: stages with counts, no step ------------------------------------------------------
      await ap.goto(`/help/requests/${no}`);
      const progress = ap.getByRole("region", { name: "Progress" });
      await slow(progress).toContainText("Getting ready");
      await expect(progress).toContainText("3 of 3 done");
      await expect(progress).toContainText("First day");
      for (const secret of ["Create the account", "Set up the mailbox", "Prepare the laptop", "Order a badge"]) await expect(ap.getByText(secret)).toHaveCount(0);
      await shot(ap, "asker-stages");
      await asker.close();
    } finally {
      const del = (path: string) => api(page, path, { method: "DELETE" }).catch(() => null);
      if (made.ticket) await del(`/api/helpdesk/tickets/${made.ticket}`);
      if (made.type) await del(`/api/helpdesk/admin/request-types/${made.type}`);
      if (made.workflow) await del(`/api/helpdesk/admin/workflows/${made.workflow}`);
      if (made.team) await del(`/api/helpdesk/admin/teams/${made.team}`);
      for (const u of made.users) if (u) await del(`/api/admin/users/${u}`);
    }
  });
});
