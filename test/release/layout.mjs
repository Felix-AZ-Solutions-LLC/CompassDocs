// What a rule can find wrong with how a page is laid out (RELEASE-TESTING.md
// 13.1): something wider than the screen, words cut off, words on top of other
// words, a button half behind something, words nobody can read on what is behind
// them. walk.mjs runs it on every page (--layout), at one size and in one theme
// a run.

/** In the page. Each finding says what it is and where, so a hundred rows with the same fault are one line. */
function find() {
  const W = document.documentElement.clientWidth;
  const H = innerHeight;
  const out = new Map();
  const where = (el) => {
    const name = (e) => e.tagName.toLowerCase() + (e.getAttribute("data-testid") ? `[${e.getAttribute("data-testid")}]` : "") + [...e.classList].filter((c) => !/[:[\]/]/.test(c)).slice(0, 3).map((c) => `.${c}`).join("");
    return el.parentElement ? `${name(el.parentElement)} > ${name(el)}` : name(el);
  };
  const say = (what, el, more = "") => {
    const key = `${what}: ${where(el)}`;
    if (!out.has(key)) out.set(key, `${key}${more} "${(el.innerText ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 50)}"`);
  };
  const styles = new Map();
  const css = (el) => styles.get(el) ?? (styles.set(el, getComputedStyle(el)), styles.get(el));
  const up = function* (el) {
    for (let e = el; e; e = e.parentElement) yield e;
  };
  const scrolls = (e) => ["auto", "scroll"].includes(css(e).overflowX);
  const hides = (e) => ["hidden", "clip"].includes(css(e).overflowX);
  const colorOf = (() => {
    // Any way CSS writes a color, as the browser paints it.
    const c = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
    const known = new Map();
    return (text) => {
      if (!known.has(text)) {
        c.clearRect(0, 0, 1, 1);
        c.fillStyle = text;
        c.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = c.getImageData(0, 0, 1, 1).data;
        known.set(text, [r, g, b, a / 255]);
      }
      return known.get(text);
    };
  })();
  const over = ([r, g, b, a], [R, G, B]) => [r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a)];

  if (document.documentElement.scrollWidth > W + 1) out.set("wide", `the page is ${document.documentElement.scrollWidth} wide on a screen of ${W}`);

  // Every line of words that can be seen now.
  const lines = [];
  const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = words.nextNode(); n; n = words.nextNode()) {
    const el = n.parentElement;
    if (!n.data.trim() || !el || el.closest("svg, script, style, noscript, iframe, [aria-hidden=true], .sr-only")) continue;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    range.selectNodeContents(n);
    // Where the words may show: the insides of everything around them that cuts off or scrolls.
    let box = { left: -Infinity, right: Infinity, top: -Infinity, bottom: Infinity };
    for (const e of up(el)) {
      const s = css(e);
      if (s.clip !== "auto" || s.clipPath !== "none") box.right = -Infinity; // for screen readers
      if (s.overflowX !== "visible" || s.overflowY !== "visible") {
        const r = e.getBoundingClientRect();
        box = { left: Math.max(box.left, r.left), right: Math.min(box.right, r.right), top: Math.max(box.top, r.top), bottom: Math.min(box.bottom, r.bottom) };
      }
      if (s.position === "fixed") break; // what is around it doesn't hold it
    }
    for (const r of range.getClientRects()) {
      if (r.width < 3 || r.height < 5) continue;
      const seen = { left: Math.max(r.left, box.left), right: Math.min(r.right, box.right), top: Math.max(r.top, box.top), bottom: Math.min(r.bottom, box.bottom) };
      if (seen.right - seen.left < 2 || seen.bottom - seen.top < 2) continue;
      lines.push({ el, r, seen });
    }
  }

  for (const { el, r, seen } of lines) {
    // Past the right edge, and nothing around it scrolls that way or cuts it short before that.
    if (seen.right > W + 2 && r.left < W && ![...up(el)].some((e) => scrolls(e))) say("runs off the screen", el, ` by ${Math.round(r.right - W)}`);
    // Cut off by its own box, without the dots that say so.
    for (const e of up(el)) {
      if (scrolls(e) || css(e).position === "fixed") break;
      if (!hides(e)) continue;
      const b = e.getBoundingClientRect();
      const s = css(e);
      if (r.right > b.right + 3 && r.left < b.right && s.textOverflow !== "ellipsis" && !(s.webkitLineClamp > 0)) say("cut off", el, ` by ${Math.round(r.right - b.right)}`);
      if (s.textOverflow === "ellipsis" || s.webkitLineClamp > 0) break;
    }
  }

  // Words on words: two lines share a place, and nothing solid lies between them.
  const here = lines.filter(({ seen }) => seen.top < H && seen.bottom > 0 && seen.left < W).sort((a, b) => a.seen.top - b.seen.top);
  const solid = (e) => colorOf(css(e).backgroundColor)[3] > 0.6 || css(e).backgroundImage !== "none" || /^(IMG|VIDEO|CANVAS|IFRAME|INPUT|TEXTAREA|SELECT)$/.test(e.tagName);
  for (let i = 0; i < here.length; i++) {
    for (let j = i + 1; j < here.length && here[j].seen.top < here[i].seen.bottom; j++) {
      const [a, b] = [here[i], here[j]];
      if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const left = Math.max(a.seen.left, b.seen.left);
      const right = Math.min(a.seen.right, b.seen.right);
      const top = Math.max(a.seen.top, b.seen.top);
      const bottom = Math.min(a.seen.bottom, b.seen.bottom);
      // Line boxes are taller than letters: a few points are only air.
      if (right - left < 4 || bottom - top < Math.min(a.r.height, b.r.height) * 0.45) continue;
      const stack = document.elementsFromPoint((left + right) / 2, (top + bottom) / 2);
      const [x, y] = [stack.indexOf(a.el), stack.indexOf(b.el)];
      if (x < 0 || y < 0) continue;
      const between = stack.slice(Math.min(x, y), Math.max(x, y));
      if (between.some(solid)) continue;
      say("on top of other words", stack[Math.min(x, y)], ` (over "${stack[Math.max(x, y)].innerText.trim().slice(0, 30)}")`);
    }
  }

  // A button partly behind something else, where scrolling can't bring it out (what scrolls may pass under a bar).
  for (const el of document.querySelectorAll("button, a[href]")) {
    const r = el.getBoundingClientRect();
    const y = (r.top + r.bottom) / 2;
    if (r.width < 8 || r.height < 8 || r.left < 0 || r.right > W || y < 0 || y > H || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || css(el).pointerEvents === "none") continue;
    if ([...up(el)].some((e) => e !== el && e.scrollHeight > e.clientHeight + 1 && (e === document.documentElement || ["auto", "scroll"].includes(css(e).overflowY)))) continue;
    for (const x of [r.left + r.width * 0.2, r.right - r.width * 0.2]) {
      const top = document.elementFromPoint(x, y);
      if (top && !el.contains(top) && !top.contains(el)) {
        say("partly hidden", el, ` (behind ${where(top)}) ${el.getAttribute("aria-label") ?? ""}`);
        break;
      }
    }
  }

  // Words in the color of what is behind them. (How much is enough is axe's business, on the ten pages.)
  const light = ([r, g, b]) => [r, g, b].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const { el } of lines) {
    if (el.closest(":disabled, [aria-disabled=true]")) continue;
    const behind = [];
    let picture = false;
    for (const e of up(el)) {
      if (css(e).backgroundImage !== "none" || Number(css(e).opacity) < 1 || css(e).filter !== "none") picture = true;
      const c = colorOf(css(e).backgroundColor);
      if (c[3]) behind.push(c);
      if (c[3] === 1 || picture) break;
    }
    const ink = colorOf(css(el).webkitTextFillColor || css(el).color);
    if (picture || css(el).position === "absolute" || !ink[3]) continue;
    const ground = behind.reverse().reduce((under, c) => over(c, under), document.documentElement.dataset.theme === "dark" ? [0, 0, 0] : [255, 255, 255]);
    const [a, b] = [light(over(ink, ground)), light(ground)].sort((x, y) => y - x);
    const ratio = (a + 0.05) / (b + 0.05);
    if (ratio < 2) say("can't be read", el, ` (contrast ${ratio.toFixed(1)})`);
  }
  return [...out.values()];
}

/** Looks at the first screen, then at as much of the page as fits on a very tall one: most pages scroll inside. */
export async function layout(page) {
  const size = page.viewportSize();
  const found = await page.evaluate(find);
  await page.setViewportSize({ width: size.width, height: 4000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  found.push(...(await page.evaluate(find)));
  await page.setViewportSize(size);
  return [...new Set(found)];
}
