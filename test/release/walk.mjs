// Opens every page there is, as one person, and says what went wrong on each
// (RELEASE-TESTING.md 2.5, 13.5).
//
//   node test/release/walk.mjs <address> <username> <password> [--fresh] [--out report.json] [--slow <ms>]
//
// The pages come from src/app, so a new one is walked without adding it here.
// A page with an id in its address is opened through the first link to one
// that turns up on the way; `withoutLink` says which never had one. A page
// fails on: an error answer, an error in the browser, a request of its own
// answered with 5xx, no heading, or next to nothing on it.

import { globSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

/** Not pages to sit on: they sign out, print, or are sent to by something else with a token. */
const SKIP = [
  /^\/addin\//, // opens inside Outlook only
  /^\/oauth\//,
  /^\/login/,
  /^\/setup$/,
  /^\/upload\//,
  /^\/share\//,
  /^\/directory\/download\//,
  /^\/desk\/calendar\/print$/,
  /\/print$/,
  /^\/support\/(signin|not-allowed)/,
  /^\/support\/requests\/\[number\]\/rate/,
  /^\/admin\/(plan|support-access)/, // CompassDocs Cloud only
];

export function routes(root = ".") {
  return globSync("src/app/**/page.tsx", { cwd: root })
    .map((f) => "/" + f.replace(/^src\/app\/?/, "").replace(/\/?page\.tsx$/, "").split("/").filter((p) => p && !/^\(.*\)$/.test(p)).join("/"))
    .sort();
}

/** Answer "not found" until someone turns them on, or has people to manage: right for a new install, wrong for the sample company. */
const OFF_AT_FIRST = [/^\/public/, /^\/support/, /^\/todo\/team$/, /^\/training\/(team|archived)$/, /^\/compliance\/team$/];

const pattern = (route) => new RegExp("^" + route.replace(/\[[^\]]+\]/g, "[^/?#]+") + "$");

/** Signs in on a fresh page of `context`; past the change-password and What's new stops. */
export async function signIn(context, base, username, password) {
  const page = await context.newPage();
  await page.goto(`${base}/login`);
  await page.fill('input[autocomplete="username"]', username);
  await page.fill('input[autocomplete="current-password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30_000 });
  return page;
}

/** One page: [] when it is fine. */
export async function look(page, base, path, { slow = 0, fresh = false } = {}) {
  const wrong = [];
  // The page's own refusal is told by its answer; what it asked for and didn't get is told by address.
  const onConsole = (m) => {
    if (m.type() !== "error") return;
    const from = m.location().url;
    const missing = m.text().startsWith("Failed to load resource");
    if (missing && from === page.url()) return;
    // Walking is faster than people are: past 30 live connections a minute the desk polls instead (api/helpdesk/live).
    if (missing && m.text().includes("429") && new URL(from).pathname === "/api/helpdesk/live") return;
    wrong.push(`browser error: ${m.text().slice(0, 300)}${missing ? ` ${from.replace(base, "")}` : ""}`);
  };
  const onError = (e) => wrong.push(`script error: ${String(e.message).slice(0, 300)}`);
  const onAnswer = (r) => r.status() >= 500 && wrong.push(`${r.status()} from ${new URL(r.url()).pathname}`);
  page.on("console", onConsole).on("pageerror", onError).on("response", onAnswer);
  const from = Date.now();
  let took = 0;
  try {
    const answer = await page.goto(base + path, { waitUntil: "load", timeout: 30_000 });
    await page.waitForFunction(() => document.querySelector("h1, h2, [role=heading]") && document.body.innerText.trim().length > 40, null, { timeout: 15_000 }).catch(() => wrong.push("no heading, or nothing on the page"));
    took = Date.now() - from;
    // What the page asks for after it opens belongs to it too. Live pages never fall silent, so this is not a failure.
    await page.waitForLoadState("networkidle", { timeout: 2_500 }).catch(() => undefined);
    if (answer && answer.status() >= 400 && !(fresh && answer.status() === 404 && OFF_AT_FIRST.some((o) => o.test(path)))) wrong.unshift(`answered ${answer.status()}`);
    if (slow && took > slow) wrong.push(`took ${took} ms, more than ${slow}`);
  } catch (e) {
    wrong.push(String(e.message).split("\n")[0]);
  } finally {
    page.off("console", onConsole).off("pageerror", onError).off("response", onAnswer);
  }
  return { path, landed: new URL(page.url()).pathname, ms: took, wrong: [...new Set(wrong)] };
}

/** Every page, in `tabs` tabs side by side. */
export async function walk(page, base, { skip = [], slow = 0, fresh = false, root = ".", tabs = 3 } = {}) {
  const all = routes(root).filter((r) => ![...SKIP, ...skip].some((s) => s.test(r)));
  const todo = all.filter((r) => !r.includes("["));
  const waiting = new Map(all.filter((r) => r.includes("[")).map((r) => [r, pattern(r)]));
  const report = [];
  const open = async (page, path) => {
    report.push(await look(page, base, path, { slow, fresh }));
    if (!waiting.size) return;
    const links = await page.$$eval("a[href^='/']", (as) => as.map((a) => a.getAttribute("href").split(/[?#]/)[0])).catch(() => []);
    for (const href of new Set(links)) {
      if (all.includes(href)) continue;
      for (const [route, re] of waiting) {
        if (!re.test(href)) continue;
        waiting.delete(route);
        todo.push(href);
        break;
      }
    }
  };
  let busy = 0;
  const tab = async (page) => {
    // An idle tab waits for the busy ones: they may still turn up a link.
    while (todo.length || busy) {
      if (!todo.length) {
        await new Promise((r) => setTimeout(r, 100));
        continue;
      }
      busy++;
      await open(page, todo.shift()).finally(() => busy--);
    }
  };
  await Promise.all([page, ...(await Promise.all(Array.from({ length: tabs - 1 }, () => page.context().newPage())))].map(tab));
  return { pages: report, withoutLink: [...waiting.keys()] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const option = (name) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : undefined);
  const out = option("--out");
  const fresh = args.includes("--fresh") && Boolean(args.splice(args.indexOf("--fresh"), 1));
  const slow = Number(option("--slow") ?? 0);
  const [base, username, password] = args;
  const browser = await chromium.launch(process.env.E2E_CHROMIUM_PATH ? { executablePath: process.env.E2E_CHROMIUM_PATH } : {});
  try {
    const context = await browser.newContext({ timezoneId: "UTC" });
    const page = await signIn(context, base, username, password);
    const r = await walk(page, base, { slow, fresh });
    if (out) writeFileSync(out, JSON.stringify(r, null, 2));
    const bad = r.pages.filter((p) => p.wrong.length);
    for (const p of bad) console.log(`✗ ${p.path}\n    ${p.wrong.join("\n    ")}`);
    const slowest = [...r.pages].sort((a, b) => b.ms - a.ms).slice(0, 5).map((p) => `${p.path} ${p.ms} ms`);
    console.log(`${r.pages.length} pages opened, ${bad.length} with something wrong. Slowest: ${slowest.join(", ")}.`);
    if (r.withoutLink.length) console.log(`No link to one of these turned up: ${r.withoutLink.join(", ")}`);
    process.exitCode = bad.length ? 1 : 0;
  } finally {
    await browser.close();
  }
}
