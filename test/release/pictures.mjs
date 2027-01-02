// Pictures of every page at two sizes, and what changed since the last
// release (RELEASE-TESTING.md 13.4). Both builds hold the same company.
//
//   node test/release/pictures.mjs take <address> <folder> --database <url> [--part 1/3]
//   node test/release/pictures.mjs compare <before> <after> <folder>
//
// A difference is not a fault: a person looks. What fails is a page no picture
// could be made of. The report is index.html in the folder (before, after and
// where they differ, side by side), and the list goes to the run's summary.
//
// For two pictures to be the same when nothing changed, everything that moves
// by itself is held still: the browser's clock, animations, the caret, words
// that count the minutes. And pages are opened one by one, always in the same
// order, because the app shows where you have been.

import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { WHO, launch, may, open } from "./company.mjs";
import { walk } from "./walk.mjs";

const SIZES = { wide: { width: 1280, height: 1600 }, phone: { width: 390, height: 1600 } };
/** Between them they have every page: the site, settings and the desk; and the portal signed in. */
const LOOKERS = ["admin", "customer"];
/** Not the same twice, whatever the build. Kept in place, so a move still shows. */
const STILL = "time, iframe, video { visibility: hidden !important; } * { scrollbar-width: none !important; }";

const fileOf = (who, path, size) => `${who}${path.replace(/[^a-z0-9]+/gi, "_").replace(/_$/, "")}.${size}.png`;

async function take(base, folder, { database, part = "1/1" }) {
  mkdirSync(folder, { recursive: true });
  const [n, of] = part.split("/").map(Number);
  const now = new Date();
  const browser = await launch();
  const failed = [];
  let made = 0;
  try {
    for (const who of LOOKERS) {
      const page = await open(browser, base, who, { database, viewport: SIZES.wide, reducedMotion: "reduce" });
      await page.context().clock.setFixedTime(now);
      let turn = 0;
      const mine = may(who);
      const r = await walk(page, base, {
        tabs: 1,
        named: WHO[who].pages,
        // (The customer's pictures are of the portal; the rest looks the same to everyone signed out.)
        only: (path) => (who === "admin" ? !path.startsWith("/support") : path.startsWith("/support")) && turn++ % of === n - 1,
        may: mine,
        inspect: async (page, path) => {
          for (const [size, viewport] of Object.entries(SIZES)) {
            await page.setViewportSize(viewport);
            await page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
            await page.screenshot({ path: join(folder, fileOf(who, path, size)), animations: "disabled", caret: "hide", style: STILL });
            made++;
          }
          await page.setViewportSize(SIZES.wide);
          return [];
        },
      });
      // What is wrong on a page is for "Every page" to say. Here: was there a picture?
      failed.push(...r.pages.filter((p) => !existsSync(join(folder, fileOf(who, p.path, "phone")))).map((p) => `${p.path} (${who}): ${p.wrong.join("; ")}`));
      await page.context().close();
    }
  } finally {
    await browser.close();
  }
  console.log(`${made} pictures in ${folder}.`);
  for (const f of failed) console.log(`✗ no picture of ${f}`);
  if (failed.length || !made) process.exitCode = 1;
}

/** In the page: how many points differ, and a picture of where (null when none do). */
async function differ([a, b]) {
  const [x, y] = await Promise.all([a, b].map(async (src) => createImageBitmap(await (await fetch(src)).blob())));
  const [w, h] = [Math.max(x.width, y.width), Math.max(x.height, y.height)];
  const points = (image) => {
    const c = new OffscreenCanvas(w, h).getContext("2d");
    c.drawImage(image, 0, 0);
    return c.getImageData(0, 0, w, h);
  };
  const [p, q] = [points(x), points(y)];
  let count = 0;
  for (let i = 0; i < p.data.length; i += 4) {
    // A letter's edge is drawn a shade differently now and then.
    const far = Math.max(...[0, 1, 2, 3].map((k) => Math.abs(p.data[i + k] - q.data[i + k]))) > 24;
    if (far) count++;
    const pale = 255 - (255 - (q.data[i] + q.data[i + 1] + q.data[i + 2]) / 3) * 0.2;
    q.data.set(far ? [220, 0, 60, 255] : [pale, pale, pale, 255], i);
  }
  if (!count) return { count, picture: null };
  const c = new OffscreenCanvas(w, h);
  c.getContext("2d").putImageData(q, 0, 0);
  const bytes = new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
  return { count, picture: btoa(Array.from(bytes, (v) => String.fromCharCode(v)).join("")) };
}

async function compare(before, after, folder) {
  for (const d of ["before", "after", "difference"]) mkdirSync(join(folder, d), { recursive: true });
  const [old, now] = [before, after].map((d) => readdirSync(d).filter((f) => f.endsWith(".png")));
  if (!old.length || !now.length) throw new Error(`No pictures to compare: ${old.length} before, ${now.length} after.`);
  const changed = [];
  const browser = await launch();
  const page = await browser.newPage();
  for (const f of now.filter((f) => old.includes(f))) {
    const files = [before, after].map((d) => readFileSync(join(d, f)));
    if (files[0].equals(files[1])) continue;
    const { count, picture } = await page.evaluate(differ, files.map((b) => `data:image/png;base64,${b.toString("base64")}`));
    if (!count) continue;
    changed.push({ f, count });
    copyFileSync(join(before, f), join(folder, "before", f));
    copyFileSync(join(after, f), join(folder, "after", f));
    writeFileSync(join(folder, "difference", f), Buffer.from(picture, "base64"));
  }
  await browser.close();
  changed.sort((a, b) => b.count - a.count);
  const added = now.filter((f) => !old.includes(f));
  const gone = old.filter((f) => !now.includes(f));
  const text = [
    `# ${changed.length} of ${now.length} pictures look different from the last release`,
    "",
    changed.length ? "Open index.html of the pictures this run keeps to see each before, after and where it differs. Most changed first:" : "",
    "",
    ...changed.map(({ f, count }) => `- ${f.replace(".png", "")}: ${count} points`),
    ...(added.length ? ["", `New: ${added.join(", ")}`] : []),
    ...(gone.length ? ["", `No longer there: ${gone.join(", ")}`] : []),
  ].join("\n");
  const row = ({ f, count }) => `<h2 id="${f}">${f.replace(".png", "")} <small>${count} points</small></h2><div>${["before", "after", "difference"].map((d) => `<figure><figcaption>${d}</figcaption><a href="${d}/${f}"><img loading="lazy" src="${d}/${f}" alt=""></a></figure>`).join("")}</div>`;
  writeFileSync(
    join(folder, "index.html"),
    `<!doctype html><meta charset="utf-8"><title>What looks different</title><style>body{font:14px system-ui;margin:2rem}div{display:flex;gap:1rem}figure{flex:1;margin:0}img{width:100%;border:1px solid #bbb}small{font-weight:400}</style><h1>${changed.length} of ${now.length} pictures look different</h1>${changed.map(row).join("\n")}`
  );
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + "\n");
}

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : undefined);
const [database, part] = [option("--database"), option("--part")];
if (args[0] === "take") await take(args[1], args[2], { database, part });
else if (args[0] === "compare") await compare(args[1], args[2], args[3]);
else throw new Error("Use: pictures.mjs take <address> <folder> --database <url> | compare <before> <after> <folder>");
