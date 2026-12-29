// A page drawn on the server can show a component from a "use client" file, but
// calling a plain function out of one throws when somebody opens the page:
// "Attempted to call x() from the server". Neither tsc nor the build says so.
// Two got through that way (a document with a button in it until 1.29.3, and
// the customer portal's request page while 1.29.7 was being built), so this
// reads the imports: from every server page, layout and route, through every
// file they load on the server, no call of a function a client file exports.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const SRC = path.join(process.cwd(), "src");
const files = new Map<string, string>();
(function read(dir: string) {
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) read(p);
    else if (/\.tsx?$/.test(f)) files.set(p, readFileSync(p, "utf8"));
  }
})(SRC);

/** Comments out: they may name a call that isn't one. */
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/[^\n]*/g, "$1");
const isClient = (s: string) => /^\s*["']use client["']/.test(code(s));

function resolve(from: string, spec: string): string | undefined {
  const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith(".") ? path.join(path.dirname(from), spec) : null;
  if (!base) return undefined;
  return [".tsx", ".ts", "/index.ts", "/index.tsx"].map((e) => base + e).find((p) => files.has(p));
}

interface Import { names: string[]; from: string }
function imports(s: string): Import[] {
  const out: Import[] = [];
  for (const m of s.matchAll(/import\s+(?!type\b)([^;"']*?)\s*from\s*["']([^"']+)["']/g)) {
    const names = m[1]
      .replace(/[{}]/g, ",")
      .split(",")
      .map((n) => n.trim())
      .filter((n) => n && !n.startsWith("type "))
      .map((n) => n.split(/\s+as\s+/).pop()!);
    out.push({ names, from: m[2] });
  }
  return out;
}

/** Calls of a client file's functions, in one server file's text. */
function calls(file: string, text: string): string[] {
  const s = code(text);
  return imports(s).flatMap(({ names, from }) => {
    const target = resolve(file, from);
    if (!target || !isClient(files.get(target)!)) return [];
    return names.filter((n) => new RegExp(`(?<![\\w.$])${n}\\(`).test(s)).map((n) => `${path.relative(SRC, file)} calls ${n}() from ${path.relative(SRC, target)}`);
  });
}

test("no server file calls a function out of a client file", () => {
  const seen = new Set<string>();
  const queue = [...files].filter(([p, s]) => p.startsWith(path.join(SRC, "app")) && /\/(page|layout|route|template|default|not-found)\.tsx?$/.test(p) && !isClient(s)).map(([p]) => p);
  assert.ok(queue.length > 200, "the pages were found");
  const found: string[] = [];
  while (queue.length) {
    const p = queue.pop()!;
    if (seen.has(p)) continue;
    seen.add(p);
    const s = files.get(p)!;
    found.push(...calls(p, s));
    for (const i of imports(code(s))) {
      const t = resolve(p, i.from);
      if (t && !seen.has(t) && !isClient(files.get(t)!)) queue.push(t);
    }
  }
  assert.ok(seen.has(path.join(SRC, "components/MarkdownView.tsx")), "what a page loads was followed");
  assert.deepEqual(found, [], "move the function to a file without \"use client\"");
});

test("and it sees one: a component is fine, a call isn't", () => {
  const at = path.join(SRC, "components/MarkdownView.tsx");
  assert.deepEqual(calls(at, 'import { DocLink } from "./DocLink";\nexport const A = () => <DocLink href="x" />;'), []);
  assert.deepEqual(calls(at, 'import { DocLink } from "./DocLink";\n// DocLink() in words\nexport const a = DocLink({});'), ["components/MarkdownView.tsx calls DocLink() from components/DocLink.tsx"]);
});
