// The PlantUML proxy's rules (src/app/api/plantuml/route.ts), on their own
// so the route file exports only its handlers. Pure.

/** The policy the proxy's SVG is served with (next.config.js carries the same string for /api/plantuml). */
export const PLANTUML_SVG_CSP = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

// What makes the diagram server reach for something outside the diagram: a
// file or an address it would read (an anonymous caller's way to make a
// self-hosted server fetch inside the network, or to pull a remote file into
// the picture). The bundled standard library, written `!include <C4/C4_Container>`,
// is part of the server and stays; so does a built-in `!theme name`.
const STDLIB = "<[\\w+-]+(?:\\.[\\w+-]+)*(?:\\/[\\w+-]+(?:\\.[\\w+-]+)*)*>";
const PLANTUML_FETCHES: [RegExp, string][] = [
  [new RegExp(`^[ \\t]*!\\s*include(?:url|sub|_many|_once)?\\b(?![ \\t]+${STDLIB}[ \\t\\r]*$)`, "im"), "!include of a file or an address"],
  [/^[ \t]*!\s*import\b/im, "!import"],
  [/^[ \t]*!\s*theme\b[^\n]*\bfrom\b/im, "!theme … from"],
  [/load_json|getenv/i, "%load_json or %getenv"],
  [/<img\b(?![: ]\s*(?:src\s*=\s*)?["']?data:)/i, "an <img> that is not embedded data"],
];

/** Why this diagram text is not sent to the diagram server, or null. */
export function plantumlRefusal(code: string): string | null {
  for (const [re, what] of PLANTUML_FETCHES) if (re.test(code)) return what;
  return null;
}
