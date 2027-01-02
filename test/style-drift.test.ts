// Style-drift guard (STYLEGUIDE §Color and theming, §Accessibility). The
// rules below each shipped as a regression at least once; the UX review of
// 1.3.x measured 516 slate-400 text sites, five dark: slate overrides and
// eleven compass-950 no-ops. Each rule names the guide section it enforces.
//
// Run: npm run test:integration (this file needs no DATABASE_URL).

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(__dirname, "..", "src");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx|ts)$/.test(name)) out.push(p);
  }
  return out;
}

const files = walk(ROOT).filter((f) => !f.includes("/__tests__/"));

function offenders(re: RegExp, filter?: (file: string, line: string) => boolean): string[] {
  const out: string[] = [];
  for (const file of files) {
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (!re.test(line)) return;
      if (filter && !filter(file, line)) return;
      out.push(`${relative(ROOT, file)}:${i + 1}: ${line.trim().slice(0, 120)}`);
    });
  }
  return out;
}

describe("style drift guard", () => {
  test("no dark: variant on a slate token (the slate ramp already inverts; §Color and theming)", () => {
    const hits = offenders(/dark:(?:hover:|focus:|group-hover:)?(?:bg|text|border|ring|divide|placeholder|from|to)-slate-/);
    assert.deepEqual(hits, [], `dark: on slate paints a light slab in dark mode:\n${hits.join("\n")}`);
  });

  test("no compass-950 (not a token; the class generates nothing)", () => {
    const hits = offenders(/compass-950/);
    assert.deepEqual(hits, [], `compass-950 is not in @theme:\n${hits.join("\n")}`);
  });

  test("slate-400 and slate-300 never carry text (2.5:1 and 1.5:1 fail AA; §Accessibility)", () => {
    // A className that sets a text size AND slate-400 (or slate-300) ink is a run of words.
    // Icons (h-4 w-4 text-slate-400), dividers and placeholder: are fine.
    const size = /\btext-(?:xs|sm|base|lg|xl|2xl|2xs|3xs|\[[0-9.]+rem\])\b/;
    const hits = offenders(/(?<![:\w-])text-slate-[34]00\b/, (_f, line) => size.test(line));
    assert.deepEqual(hits, [], `text in slate-400 or lighter — use slate-500 or darker:\n${hits.join("\n")}`);
  });

  test("primary-button recipes live in components/Button only (§Buttons)", () => {
    // A class string that paints the accent and its hover is a button being
    // written by hand; buttonClass()/<Button> is the recipe.
    const hits = offenders(
      /bg-compass-600[^"'`\n]*hover:bg-compass-700|hover:bg-compass-700[^"'`\n]*bg-compass-600/,
      (file) => !file.endsWith("components/Button.tsx")
    );
    assert.deepEqual(hits, [], `hand-written primary button — use buttonClass()/<Button>:\n${hits.join("\n")}`);
  });

  test("page titles come from PageHeader (§Page skeleton heading ladder)", () => {
    const ALLOW = [
      "components/PageHeader.tsx",
      // Document titles (text-3xl): the document is the thing itself.
      "components/doc/DocTitle.tsx",
      // The share and public document pages render this one masthead (1.9.2).
      "components/StandaloneDoc.tsx",
      "components/NewsletterWorkspace.tsx", // the newsletter's subject in preview
      // Mastheads whose 48px icon tile or photo replaces the 24px lucide icon.
      "app/(app)/directory/[id]/page.tsx",
      // A space's page (1.37.0): the masthead of its lists, and the four looks of its front page (§A space's page).
      "components/space/SpaceScreen.tsx",
      "components/space/SpaceFront.tsx",
      // An asset's page in the desk (1.19.3, §Helpdesk: assets): the 48px device tile.
      "components/helpdesk/desk/assets/AssetPage.tsx",
      // Documented exceptions and standalone surfaces outside the shell.
      "components/DashboardGreeting.tsx",
      "components/DocEditor.tsx",
      "components/TrainingPlayer.tsx",
      "components/UploadDrop.tsx",
      "app/(public)/public/page.tsx",
      "app/(public)/public/[space]/page.tsx",
      "app/(public)/public/search/page.tsx",
      "app/(public)/public/not-found.tsx",
      "app/(public)/upload/[token]/page.tsx",
      "app/oauth/authorize/page.tsx",
      // The customer portal (1.19.1, §Helpdesk: customer portal): a standalone
      // surface for people with no account; the h1 is the thing itself.
      "app/(portal)/support/new/page.tsx",
      "app/(portal)/support/not-found.tsx",
      "app/(portal)/support/requests/[number]/page.tsx",
      "app/(portal)/support/requests/page.tsx",
      "app/(portal)/support/signin/page.tsx",
      "components/helpdesk/portal/PortalSignIn.tsx",
      // The portal's help centre (1.19.4 C3, §Helpdesk: customer portal help centre).
      "app/(portal)/support/articles/[article]/page.tsx",
      "app/(portal)/support/categories/[key]/page.tsx",
      "app/(portal)/support/spaces/[id]/page.tsx",
      "app/(portal)/support/search/page.tsx",
      "components/helpdesk/portal/help/HelpCentre.tsx",
      // 1.23.0: the Help Center front door's hero (§Helpdesk: Help Center front door).
      "components/helpdesk/portal/help/FrontDoor.tsx",
      // Sign-in surfaces (1.16.0, §Sign-in surfaces): AuthHeading is the one
      // h1 of AuthShell, for /login, its preview and the forced password
      // change, so none of those pages writes an <h1> of its own.
      "components/auth/AuthHeading.tsx",
      // The page that opens once after an update (§What's new): no app shell, and
      // the h1 is an announcement, not a navigation label.
      "components/whats-new/WhatsNewView.tsx",
      "app/setup/page.tsx",
      "app/not-found.tsx",
      "app/(app)/not-found.tsx",
      "app/(app)/error.tsx",
      "app/global-error.tsx",
    ];
    // .tsx only: email HTML templates in lib/ carry their own <h1>.
    const hits = offenders(/<h1\b/, (file) => file.endsWith(".tsx") && !ALLOW.some((a) => file.endsWith(a)));
    assert.deepEqual(hits, [], `hand-written page title — use <PageHeader>:\n${hits.join("\n")}`);
  });

  test("emerald is the single success hue (§Status chips)", () => {
    const hits = offenders(/\b(?:bg|text|border|ring|from|to|divide|decoration|fill|stroke)-green-\d+/);
    assert.deepEqual(hits, [], `green-* — use emerald:\n${hits.join("\n")}`);
  });

  test("uppercase labels are the eyebrow tiers only (§Sections and cards)", () => {
    // text-sm/text-lg uppercase is body-sized shouting; tracking-wide (not
    // -wider) and font-medium are the retired recipes.
    const re = /\buppercase\b/;
    const bad = (line: string) =>
      /\btext-(?:sm|base|lg)\b/.test(line) || /\btracking-wide\b/.test(line) || /\bfont-medium\b[^"'`\n]*\buppercase\b|\buppercase\b[^"'`\n]*\bfont-medium\b/.test(line);
    // tracking-widest is the certificate's letterpress heading, a print document.
    const hits = offenders(
      re,
      (file, line) => file.endsWith(".tsx") && !/rounded-full|tracking-widest/.test(line) && bad(line)
    );
    assert.deepEqual(hits, [], `uppercase label outside the eyebrow tiers — use Eyebrow / EYEBROW_TEXT / RAIL_GROUP_TEXT:\n${hits.join("\n")}`);
  });

  test("hue pairs on pills live in components/Chip only (§Status chips)", () => {
    const hits = offenders(
      /rounded-full[^"'`\n]*\b(?:bg-(?:emerald|amber|red|sky|violet|purple|blue|teal|rose|orange|yellow)-(?:50|100))\b/,
      (file) => !file.endsWith("components/Chip.tsx") && !file.endsWith("lib/directory-display.ts")
    );
    assert.deepEqual(hits, [], `hand-written chip — use <Chip tone> / chipClass():\n${hits.join("\n")}`);
  });

  test("no typed glyphs where an icon belongs (§Icons)", () => {
    // ＋ ✓ ✨ ⬇ 📋 ○ as control text sit off the baseline, ignore the
    // accent and vary by OS. Emoji that are content (space icons chosen by
    // people) and the keycap map are the exceptions.
    const ALLOW = ["components/SpaceIconPicker.tsx", "components/palette/Kbd.tsx"];
    // The u flag keeps the astral 📋 from matching every emoji sharing its
    // high surrogate.
    const hits = offenders(/[＋✓✨⬇📋○]/u, (file) => file.endsWith(".tsx") && !ALLOW.some((a) => file.endsWith(a)));
    assert.deepEqual(hits, [], `typed glyph — use a lucide icon (Plus, Check, Sparkles, …):\n${hits.join("\n")}`);
  });

  test("floating panels use the float tier, not an ad-hoc shadow (§Overlays)", () => {
    const hits = offenders(/\babsolute\b[^"'`\n]*\bshadow-(?:lg|xl|md)\b|\bshadow-(?:lg|xl|md)\b[^"'`\n]*\babsolute\b/, (file) =>
      file.endsWith(".tsx") && !file.endsWith("components/Popover.tsx")
    );
    assert.deepEqual(hits, [], `hand-written floating panel — use <Popover> (shadow-float):\n${hits.join("\n")}`);
  });

  test("one spinner (§Loading)", () => {
    // A rotating refresh icon on a Refresh button is the one idiom that is
    // not a spinner.
    const hits = offenders(/\banimate-spin\b/, (file, line) =>
      file.endsWith(".tsx") &&
      !file.endsWith("components/Spinner.tsx") &&
      !file.endsWith("components/PendingLink.tsx") &&
      !/RefreshCw/.test(line)
    );
    assert.deepEqual(hits, [], `hand-written spinner — use <Spinner> / <LoadingRow>:\n${hits.join("\n")}`);
  });

  test("one input recipe (§Forms)", () => {
    // focus:border-compass-400 / focus:ring-compass-100 were the signature of
    // the seven drifted copies of the input recipe; controlClass() paints
    // focus:border-compass-500 and nothing else.
    const hits = offenders(/focus:border-compass-400|focus:ring-compass-100/, (file) => file.endsWith(".tsx"));
    assert.deepEqual(hits, [], `hand-written input — use <TextInput>/<Select>/<Textarea> or controlClass():\n${hits.join("\n")}`);
  });

  test("the tooltip's own position gives way to a class that places the element (§Tooltips)", () => {
    // Unlayered and stronger than one class, the rule put the desk calendar's events (a CSS module's .block) at midnight.
    const css = readFileSync(join(ROOT, "app/globals.css"), "utf8");
    assert.match(css, /^:where\(\[data-tt\]:not\(\.absolute, \.fixed, \.sticky\)\) \{\n  position: relative;/m);
    assert.doesNotMatch(css, /^\[data-tt\][^{\n]*(?<!::after|::after,) \{\n  position: relative/m);
  });

  test("controls use data-tt, never a native title (§Tooltips)", () => {
    // Native title= on a control shows slowly, unstyled and never on keyboard
    // focus. The tag is matched across lines (attributes are usually one per
    // line), so a per-line scan reports zero and is wrong. Truncation
    // previews on plain text spans/cells, component props (<PageHeader
    // title=…>) and media elements (<iframe>/<video>) are not controls and
    // are not matched by the tag list.
    const re = /<(?:button|a|input|select|textarea|Link)\b[^>]*?\btitle=/gs;
    const hits: string[] = [];
    for (const file of files) {
      if (!file.endsWith(".tsx") || file.endsWith("components/VideoPlayer.tsx")) continue;
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(re)) {
        const line = src.slice(0, m.index).split("\n").length;
        hits.push(`${relative(ROOT, file)}:${line}: ${m[0].replace(/\s+/g, " ").trim().slice(0, 120)}`);
      }
    }
    assert.deepEqual(hits, [], `native title= on a control — use data-tt (+ aria-label when icon-only):\n${hits.join("\n")}`);
  });

  test("empty lines use SectionEmpty / EmptyState (§Empty states)", () => {
    // A muted element whose text opens "No …" / "Nothing …" / "None …" is a
    // hand-rolled "nothing here" line; components/form owns the two recipes.
    const hits = offenders(
      /<(?:p|li|td|span|div)\b[^>]*\btext-slate-500\b[^>]*>\s*(?:No |Nothing |None )/,
      (file) => file.endsWith(".tsx") && !file.endsWith("components/form.tsx")
    );
    assert.deepEqual(hits, [], `hand-written empty state — use <SectionEmpty> / <EmptyState>:\n${hits.join("\n")}`);
  });

  test("no hand-written dark surface: backgrounds and edges are tokens (§Color and theming → Dark styles)", () => {
    // 1.20.35: a literal colour on a background, ring or border (bg-[#0f172a],
    // ring-[#1e293b]/60) is the same in every dark style, so Graphite and
    // Black kept a navy slab wherever one was written. The always-dark panel
    // is bg-dark-panel / -raised / -hover; anything else themed is a slate,
    // surface, canvas or compass token. Literal *text* ink on a fixed ground
    // (a pastel heading's #0f172a) is not matched.
    const hits = offenders(/\b(?:bg|ring|border|from|to|via|divide|outline)-\[(?:#|rgb|hsl|oklch)/);
    assert.deepEqual(hits, [], `a literal colour where a token belongs — use bg-dark-panel* or a themed token:\n${hits.join("\n")}`);
  });

  test("no dark: variant paints a literal background (§Color and theming → Dark styles)", () => {
    // dark:bg-[#…] / dark:bg-zinc-900 would be one colour for Slate, Graphite
    // and Black alike. A translucent white or black wash (dark:hover:bg-white/10)
    // is neutral on all three and allowed.
    const hits = offenders(/dark:(?:hover:|focus:|group-hover:)?bg-(?:\[|(?:gray|zinc|neutral|stone)-|black\b)/);
    assert.deepEqual(hits, [], `a fixed dark background ignores the dark style — use a token:\n${hits.join("\n")}`);
  });

  test("bg-white only where white is literal (brand tiles, QR, media stages, email previews)", () => {
    const ALLOW = [
      "components/Brand.tsx",
      "components/Lightbox.tsx",
      "components/DocBlocksStatic.tsx",
      "components/VideoPlayer.tsx",
      "components/directory/ProfileActions.tsx",
      "components/form.tsx",
      "components/LinksAdmin.tsx",
      // 1.29.2: the Links page's tiles moved here from app/(app)/links/page.tsx.
      "components/LinksBoard.tsx",
      "components/dashboard/QuickLinksClient.tsx",
      "components/NewsletterPeople.tsx",
      "components/EmailTemplate.tsx",
      // 1.20.8: "View original": the email's white paper, in both themes.
      "components/helpdesk/desk/ticket/OriginalEmail.tsx",
      // 1.20.11: the email shown in the conversation, the same white paper.
      "components/helpdesk/desk/ticket/InlineEmail.tsx",
    ];
    const hits = offenders(/\bbg-white\b(?!\/)/, (file) => !ALLOW.some((a) => file.endsWith(a)));
    assert.deepEqual(hits, [], `bg-white on a themed surface half-flips in dark mode — use bg-surface:\n${hits.join("\n")}`);
  });
});
