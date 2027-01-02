// The ten pages people open most (company.mjs), used the way people use them.
//
//   node test/release/ten.mjs <address> --database <url> [--browser webkit]   RELEASE-TESTING.md 13.2
//   node test/release/ten.mjs <address> --database <url> --keyboard           13.3
//   node test/release/ten.mjs <address> --database <url> --time               14.1
//
// The first opens each on a laptop and a phone in that browser, looks for
// errors and a broken layout, and uses what the page is for. The second does
// the same things with the keyboard alone: every stop shows where it is, none
// keeps you, what opened closes on Escape. Then it asks axe-core; what axe
// calls serious or critical fails, in light and dark. The third times each.

import { pathToFileURL } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { TEN, launch, open } from "./company.mjs";
import { layout } from "./layout.mjs";
import { look } from "./walk.mjs";

/**
 * What each page is for. `on`: the control; `keys`: what is typed into it;
 * then `opens` something that Escape closes, or the address becomes `goes`,
 * or the control `holds` the words.
 */
const USES = {
  Dashboard: [{ on: (p) => p.getByRole("banner").getByRole("button", { name: /^Search/ }), opens: (p) => p.getByRole("dialog") }],
  "A document": [{ on: (p) => p.getByRole("button", { name: /^More actions for/ }), opens: (p) => p.getByRole("menu") }],
  "The editor": [{ on: (p) => p.locator(".tiptap[contenteditable=true]").first(), keys: "Written by hand. ", holds: "Written by hand." }],
  Search: [{ on: (p) => p.getByRole("main").getByRole("textbox").or(p.getByRole("main").getByRole("searchbox")).first(), keys: " gauge", goes: /gauge/ }],
  "A space": [{ on: (p) => p.getByRole("button", { name: /^View: / }), opens: (p) => p.getByRole("menu") }],
  "My work": [{ on: (p) => p.getByRole("link", { name: /^Read Code of conduct/ }), goes: /\/doc\/1101/ }],
  "The queue": [
    { on: (p) => p.getByRole("button", { name: "Filter tickets" }), opens: (p) => p.getByRole("dialog") },
    { on: (p) => p.getByRole("link", { name: /^#\d+/ }).first(), goes: /\/desk\/tickets\/\d+/ },
  ],
  "A ticket": [
    { on: (p) => p.getByRole("textbox", { name: /reply/i }).first(), keys: "We are on it.", holds: "We are on it." },
    { on: (p) => p.getByRole("button", { name: /^Macro/ }), opens: (p) => p.getByRole("dialog") },
  ],
  Settings: [{ on: (p) => p.getByRole("main").getByRole("link", { name: "Users" }).first(), goes: /\/admin\/users/ }],
  "The customer portal": [{ on: (p) => p.getByRole("combobox", { name: "Search the Help Center" }), keys: "sensor\n", goes: /\/support\/search/ }],
};

/**
 * How long each may take, in milliseconds, from going there until what the
 * page is for can be used: the middle of five, after one that doesn't count.
 * About four times what two cores took when this was written (in brackets), so
 * a slower machine passes and a page that became several times slower doesn't.
 */
const MAY_TAKE = {
  Dashboard: 1000, // (211)
  "A document": 1400, // (310), one of every block
  "The editor": 1800, // (386), the same document
  Search: 600, // (113)
  "A space": 800, // (156)
  "My work": 700, // (134)
  "The queue": 1100, // (225)
  "A ticket": 4000, // (1046), a long conversation, until the reply box is there
  Settings: 1200, // (265)
  "The customer portal": 600, // (112)
};

async function time(page, base, ten) {
  const ready = USES[ten.name][0].on(page);
  const took = [];
  for (let i = 0; i < 6; i++) {
    await page.goto("about:blank");
    const from = performance.now();
    await page.goto(base + ten.path, { waitUntil: "commit" });
    await ready.waitFor({ timeout: 30_000 });
    took.push(Math.round(performance.now() - from));
  }
  const middle = took.slice(1).sort((a, b) => a - b)[2];
  console.log(`${ten.name}: ${middle} ms of ${MAY_TAKE[ten.name]} (${took.slice(1).join(", ")}; the first ${took[0]})`);
  return middle > MAY_TAKE[ten.name] ? [`took ${middle} ms, more than ${MAY_TAKE[ten.name]}`] : [];
}

/** In the page: what is focused now, whether it can be seen, and how the one before looks without the focus. */
function stop() {
  const w = (window.__stops ??= { all: [], last: null });
  // It shows on the control, beside it or on the frame around it. (What has the focus now looks different for its own reason.)
  const around = (el) => [el, el.nextElementSibling, el.parentElement, el.parentElement?.parentElement, el.parentElement?.parentElement?.parentElement].filter(Boolean);
  const look = (e) =>
    ["", "::before", "::after"]
      .map((part) => getComputedStyle(e, part || null))
      .map((s) => [s.outlineStyle === "none" ? "" : `${s.outlineWidth} ${s.outlineColor}`, s.boxShadow, s.borderColor, s.backgroundColor, s.color, s.textDecorationLine, s.opacity].join())
      .join("|");
  const name = (el) => `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.innerText || el.placeholder || el.title || "").trim().replace(/\s+/g, " ").slice(0, 40)}"`;
  const el = document.activeElement;
  // Text has its caret, and a frame or a player shows the focus on what is inside it.
  const before = w.last && { name: w.last.name, shown: w.last.looks.some(([e, l]) => !e.contains(el) && look(e) !== l) || w.last.el.isContentEditable || /^(IFRAME|VIDEO)$/.test(w.last.el.tagName) };
  if (!el || el === document.body) return (w.last = null), { end: true, before };
  const r = el.getBoundingClientRect();
  const seen = r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  w.last = { el, name: name(el), looks: around(el).map((e) => [e, look(e)]) };
  let n = w.all.indexOf(el);
  if (n < 0) n = w.all.push(el) - 1;
  return { n, name: w.last.name, seen: seen || el.tagName === "IFRAME", before, frame: el.tagName === "IFRAME" };
}

/** Tab through the page once. */
export async function everyStop(page) {
  const wrong = [];
  const trail = [];
  for (let i = 0; i < 400; i++) {
    await page.keyboard.press("Tab");
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    const s = await page.evaluate(stop);
    if (s.before && !s.before.shown) wrong.push(`the focus can't be seen on ${s.before.name}`);
    if (s.end || (s.n === 0 && i > 0)) return wrong;
    if (!s.seen) wrong.push(`the focus goes to ${s.name}, which is not on the screen`);
    trail.push(s.n);
    // The last eight stops were only these two or fewer: there is no way on from here.
    if (trail.length > 8 && new Set(trail.slice(-8)).size <= 2 && !s.frame) return [...wrong, `Tab doesn't get past ${s.name}`];
  }
  return wrong;
}

export async function use(page, use, keyboard) {
  const control = use.on(page);
  await control.waitFor({ timeout: 15_000 });
  const what = `"${((await control.getAttribute("aria-label")) ?? (await control.innerText())).trim().split("\n")[0].slice(0, 40)}"`;
  if (keyboard) {
    const here = () => control.evaluate((el) => el === document.activeElement);
    // Past the menus, as the page offers.
    for (let i = 0; !(await here()); i++) {
      if (i === 400) return [`the keyboard doesn't reach ${what}`];
      await page.keyboard.press("Tab");
      if (await page.evaluate(() => /^Skip to/.test(document.activeElement?.textContent ?? "")) && (await control.evaluate((el) => Boolean(el.closest("main, #main"))))) await page.keyboard.press("Enter");
    }
  } else {
    await control.click();
  }
  if (use.keys) await page.keyboard.type(use.keys);
  else if (keyboard) await page.keyboard.press("Enter");
  const wait = { timeout: 10_000 };
  if (use.goes) return page.waitForURL((u) => use.goes.test(u.href), wait).then(() => [], () => [`${what} doesn't lead to ${use.goes}`]);
  if (use.holds) {
    const text = await control.evaluate((el) => el.value ?? el.innerText);
    if (!text.includes(use.holds)) return [`${what} doesn't take what is typed`];
    if (!keyboard) return [];
    // Out of it again: a text box that uses Tab itself lets go after Escape.
    await page.keyboard.press("Escape");
    await page.keyboard.press("Tab");
    return (await control.evaluate((el) => el === document.activeElement)) ? [`the keyboard doesn't get out of ${what}`] : [];
  }
  const opened = use.opens(page).first();
  if (!(await opened.waitFor(wait).then(() => true, () => false))) return [`${what} opens nothing`];
  await page.keyboard.press("Escape");
  if (!(await opened.waitFor({ state: "hidden", ...wait }).then(() => true, () => false))) return [`Escape doesn't close what ${what} opened`];
  return keyboard && !(await control.evaluate((el) => el === document.activeElement)) ? [`after Escape the focus isn't back on ${what}`] : [];
}

export async function axe(page) {
  // Initials on an avatar and the keys of a shortcut are pictures here (aria-hidden), and axe reads them as part
  // of the label. They are no letters to it while it looks at that one rule; a word that is really missing still fails.
  const { violations } = await new AxeBuilder({ page }).disableRules("label-content-name-mismatch").analyze();
  const hidden = await page.addStyleTag({ content: ":is(button, a) [aria-hidden=true] { display: none !important; }" });
  violations.push(...(await new AxeBuilder({ page }).withRules("label-content-name-mismatch").analyze()).violations);
  await hidden.evaluate((el) => el.remove());
  return violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => `axe, ${v.impact}: ${v.help} (${v.id}), ${v.nodes.length} times, first at ${v.nodes[0].target.join(" ")}${v.nodes[0].any[0]?.message ? `: ${v.nodes[0].any[0].message}` : ""}`);
}

async function main() {
  const args = process.argv.slice(2);
  const option = (name) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : undefined);
  const database = option("--database");
  const name = option("--browser") ?? "chromium";
  const only = option("--only");
  const keyboard = args.includes("--keyboard");
  const timed = args.includes("--time");
  const base = args[0];
  const browser = await launch(name);
  let bad = 0;
  try {
    for (const ten of TEN.filter((t) => !only || t.name === only)) {
      const wrong = [];
      for (const round of keyboard ? ["light", "dark"] : timed ? ["laptop"] : ["laptop", "phone"]) {
        const phone = round === "phone";
        const page = await open(browser, base, ten.who, { database, colorScheme: round === "dark" ? "dark" : "light", viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 800 }, hasTouch: phone });
        const note = (found) => wrong.push(...found.map((w) => `${round}: ${w}`));
        const fresh = async (inspect) => note((await look(page, base, ten.path, { theirs: true, inspect })).wrong);
        if (timed) {
          note(await time(page, base, ten));
          await page.context().close();
          continue;
        }
        await fresh(keyboard ? axe : layout);
        if (keyboard && round === "light") {
          await page.addStyleTag({ content: "*, ::before, ::after { transition: none !important; animation: none !important; scroll-behavior: auto !important; }" });
          note(await everyStop(page));
        }
        // On a phone some of these sit in another menu; that they work there is for the browser tests.
        if (!phone && round !== "dark")
          for (const u of USES[ten.name]) {
            await fresh();
            note(await use(page, u, keyboard).catch((e) => [String(e.message).split("\n")[0]]));
          }
        await page.context().close();
      }
      const all = [...new Set(wrong)];
      bad += all.length ? 1 : 0;
      console.log(all.length ? `✗ ${ten.name} (${ten.path})\n    ${all.join("\n    ")}` : `✓ ${ten.name}`);
    }
  } finally {
    await browser.close();
  }
  console.log(`${bad} of the ${TEN.length} pages have something wrong in ${name}${keyboard ? ", with the keyboard or for axe" : timed ? ", or took too long" : ""}.`);
  process.exitCode = bad ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
