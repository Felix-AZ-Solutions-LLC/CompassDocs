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

/** The text without PlantUML's block comments (/' … '/), which may stand before a directive on its line. */
function withoutComments(code: string): string {
  let out = "";
  let at = 0;
  for (;;) {
    const open = code.indexOf("/'", at);
    const close = open === -1 ? -1 : code.indexOf("'/", open + 2);
    if (close === -1) return out + code.slice(at);
    out += code.slice(at, open);
    at = close + 2;
  }
}

/** Why this diagram text is not sent to the diagram server, or null. */
export function plantumlRefusal(code: string): string | null {
  const bare = withoutComments(code);
  for (const [re, what] of PLANTUML_FETCHES) if (re.test(code) || (bare !== code && re.test(bare))) return what;
  return null;
}
