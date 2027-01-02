// Opens every page there is, as one person, and says what went wrong on each
// (RELEASE-TESTING.md 2.5, 13.5).
//
//   node test/release/walk.mjs <address> <username> <password> [--fresh] [--out report.json] [--slow <ms>]
//   node test/release/walk.mjs <address> --company admin,agent [--database <url>] [--out report.json] [--layout [--at 390x844] [--dark]]
//
// The second form walks the sample company (company.sh) as its own people
// (company.mjs), who each open what the access grid says is theirs, and get a
// page that says so for the rest. --layout looks at how each is laid out
// instead (layout.mjs), at that size and in that theme.
//
// The pages come from src/app, so a new one is walked without adding it here.
// A page with an id in its address is opened through the first link to one
// that turns up on the way; `withoutLink` says which never had one. A page
// fails on: an error answer, an error in the browser, a request of its own
// answered with 5xx, no heading, or next to nothing on it. In the sample
// company also on a page that is theirs and sends them elsewhere or never
// turned up.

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
const OFF_AT_FIRST = [/^\/public/, /^\/support/, /^\/todo\/team$/, /^\/training\/team$/, /^\/compliance\/team$/];

const pattern = (route) => new RegExp("^" + route.replace(/\[[^\]]+\]/g, "[^/?#]+") + "$");

/**
 * Signs in and gives a fresh page of `context`, signed in. Not the page it was
 * done on: the app goes on from there by itself (What's new, a password to
 * change), and Firefox stops at an address asked for meanwhile.
 */
export async function signIn(context, base, username, password) {
  const page = await context.newPage();
  await page.goto(`${base}/login`);
  await page.fill('input[autocomplete="username"]', username);
  await page.fill('input[autocomplete="current-password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30_000 });
  await page.close();
  return context.newPage();
}

/**
 * One page: `wrong` is empty when it is fine. `theirs`: false for someone it
 * isn't for, who may be refused; true when it has to open, and here.
 * `inspect(page, path)` adds what it finds on the open page.
 */
export async function look(page, base, path, { slow = 0, fresh = false, theirs, inspect } = {}) {
  const wrong = [];
  const refusal = (status) => theirs === false && status < 500;
  // The page's own refusal is told by its answer; what it asked for and didn't get is told by address.
  const onConsole = (m) => {
    if (m.type() !== "error") return;
    const from = m.location().url;
    const missing = m.text().startsWith("Failed to load resource");
    if (missing && from === page.url()) return;
    if (missing && refusal(Number(m.text().match(/status of (\d+)/)?.[1] ?? 500))) return;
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
    if (answer && answer.status() >= 400 && !refusal(answer.status()) && !(fresh && answer.status() === 404 && OFF_AT_FIRST.some((o) => o.test(path)))) wrong.unshift(`answered ${answer.status()}`);
    const landed = new URL(page.url()).pathname;
    if (theirs && landed !== path.split("?")[0]) wrong.push(`sent to ${landed}`);
    if (inspect) wrong.push(...(await inspect(page, path)));
    if (slow && took > slow) wrong.push(`took ${took} ms, more than ${slow}`);
  } catch (e) {
    wrong.push(String(e.message).split("\n")[0]);
  } finally {
    page.off("console", onConsole).off("pageerror", onError).off("response", onAnswer);
  }
  return { path, landed: new URL(page.url()).pathname, ms: took, wrong: [...new Set(wrong)] };
}

/** Every page, in `tabs` tabs side by side. `named`: addresses to open besides; `only(path, route)`: asked once for each of them, which to open; `may(route)`: whether it is theirs (look's `theirs`). */
export async function walk(page, base, { skip = [], slow = 0, fresh = false, root = ".", tabs = 3, named = [], only = () => true, may = () => undefined, inspect } = {}) {
  const every = routes(root);
  const all = every.filter((r) => ![...SKIP, ...skip].some((s) => s.test(r)));
  // ("/handbooks/1/edit" is the page of that name, not the document "edit".)
  const ids = (route) => route.split("[").length;
  const routeOf = (path) => every.filter((r) => pattern(r).test(path)).sort((a, b) => ids(a) - ids(b))[0] ?? path;
  const todo = [...new Set([...all.filter((r) => !r.includes("[")), ...named])].filter((path) => only(path, routeOf(path.split("?")[0])));
  const waiting = new Set(all.filter((r) => r.includes("[")));
  for (const path of named) waiting.delete(routeOf(path.split("?")[0]));
  const report = [];
  const open = async (page, path) => {
    report.push(await look(page, base, path, { slow, fresh, inspect, theirs: may(routeOf(path.split("?")[0])) }));
    if (!waiting.size) return;
    const links = await page.$$eval("a[href^='/']", (as) => as.map((a) => a.getAttribute("href").split(/[?#]/)[0])).catch(() => []);
    for (const href of new Set(links)) {
      if (all.includes(href)) continue;
      if (waiting.delete(routeOf(href))) todo.push(href);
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
  return { pages: report, withoutLink: [...waiting] };
}

/** What a walk found, in words. */
export function tell({ pages, withoutLink }, who = "") {
  const bad = pages.filter((p) => p.wrong.length);
  for (const p of bad) console.log(`✗ ${p.path}${who && ` (${who})`}\n    ${p.wrong.join("\n    ")}`);
  const slowest = [...pages].sort((a, b) => b.ms - a.ms).slice(0, 5).map((p) => `${p.path} ${p.ms} ms`);
  console.log(`${who && `${who}: `}${pages.length} pages opened, ${bad.length} with something wrong. Slowest: ${slowest.join(", ")}.`);
  if (withoutLink.length) console.log(`No link to one of these turned up: ${withoutLink.join(", ")}`);
}

/** The sample company's people, one after the other, told as they go: { who: what walk() says }. */
export async function walkCompany(base, people, { browser: name, database, context, ...options } = {}) {
  const { WHO, launch, may, open } = await import("./company.mjs");
  const browser = await launch(name);
  const found = {};
  try {
    for (const who of people) {
      const page = await open(browser, base, who, { database, ...context });
      const theirs = may(who);
      // How a page is laid out is looked at once, as somebody whose page it is.
      const r = await walk(page, base, { named: WHO[who].pages, may: theirs, only: options.inspect ? (_, route) => theirs(route) : undefined, ...options });
      // Theirs, with data behind it in the sample, and nobody gets there: say so, don't pass over it.
      const lost = r.withoutLink.filter((route) => theirs(route) && !WHO[who].none?.includes(route));
      found[who] = { pages: [...r.pages, ...lost.map((path) => ({ path, landed: "", ms: 0, wrong: ["never opened: no link to one, and company.mjs names none"] }))], withoutLink: [] };
      tell(found[who], who);
      await page.context().close();
    }
  } finally {
    await browser.close();
  }
  return found;
}

async function main() {
  const args = process.argv.slice(2);
  const option = (name) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : undefined);
  const out = option("--out");
  const company = option("--company");
  const database = option("--database");
  const [width, height] = (option("--at") ?? "1280x800").split("x").map(Number);
  const flag = (name) => args.includes(name) && Boolean(args.splice(args.indexOf(name), 1));
  const colorScheme = flag("--dark") ? "dark" : "light";
  const inspect = flag("--layout") ? (await import("./layout.mjs")).layout : undefined;
  const fresh = flag("--fresh");
  const slow = Number(option("--slow") ?? 0);
  const [base, username, password] = args;
  let found;
  if (company) {
    found = await walkCompany(base, company.split(","), { database, slow, inspect, context: { viewport: { width, height }, colorScheme } });
  } else {
    const browser = await chromium.launch(process.env.E2E_CHROMIUM_PATH ? { executablePath: process.env.E2E_CHROMIUM_PATH } : {});
    try {
      const context = await browser.newContext({ timezoneId: "UTC" });
      found = { "": await walk(await signIn(context, base, username, password), base, { slow, fresh }) };
    } finally {
      await browser.close();
    }
  }
  if (out) writeFileSync(out, JSON.stringify(company ? found : found[""], null, 2));
  if (!company) tell(found[""]);
  process.exitCode = Object.values(found).some((r) => r.pages.some((p) => p.wrong.length)) ? 1 : 0;
}

// (Not awaited here: company.mjs imports this file, and would wait for it to finish.)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
