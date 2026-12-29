import { createHash } from "node:crypto";
import { deflateRawSync } from "node:zlib";
import { NextResponse } from "next/server";
import { ipFrom } from "@/lib/audit";
import { plantumlRateLimited } from "@/lib/rate-limit";
import { PLANTUML_SVG_CSP, plantumlRefusal } from "@/lib/plantuml";

export const dynamic = "force-dynamic";

// Renders ```plantuml fences by proxying to a PlantUML server and caching the
// SVG in memory. Defaults to the public plantuml.com server; self-hosters who
// don't want diagram text leaving their network can run the official
// plantuml/plantuml-server image and point COMPASSDOCS_PLANTUML_SERVER at it
// (set it to "off" to disable rendering entirely).
//
// Anonymous access is intentional (public-site documents render diagrams too):
// the route only ever talks to the configured server, and input is capped.
//
// Security review (input F7), three things on top of that:
//   - the body must be sent as application/json. A form on another site can
//     post text that parses as JSON, but it cannot set that type, so the
//     route can no longer be driven by a cross-site form (and its answer
//     opened as a page).
//   - diagram text that would make the diagram server fetch or read
//     something is refused before it is sent (lib/plantuml plantumlRefusal).
//   - the SVG is served with a policy that lets it do nothing: opened as a
//     document on this origin it is sandboxed, loads nothing and runs no
//     script. The app shows it through an <img> of a blob, which a response
//     policy does not touch. next.config.js states the same policy for the
//     path (a config header wins over a route's own on a real server).

const MAX_CODE = 20_000;

const SVG_HEADERS = {
  "Content-Type": "image/svg+xml",
  "Cache-Control": "private, max-age=3600",
  "Content-Security-Policy": PLANTUML_SVG_CSP,
  "X-Content-Type-Options": "nosniff",
};
const CACHE_MAX = 200;
const cache = new Map<string, Buffer>(); // sha256(code|dark) -> svg

function serverBase(): string {
  return (process.env.COMPASSDOCS_PLANTUML_SERVER || "https://www.plantuml.com/plantuml").replace(
    /\/+$/,
    ""
  );
}

// PlantUML's URL encoding: raw DEFLATE, then base64 with its own alphabet.
const PU_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";
function plantumlEncode(text: string): string {
  const data = deflateRawSync(Buffer.from(text, "utf8"), { level: 9 });
  let out = "";
  for (let i = 0; i < data.length; i += 3) {
    const b1 = data[i];
    const b2 = i + 1 < data.length ? data[i + 1] : 0;
    const b3 = i + 2 < data.length ? data[i + 2] : 0;
    out += PU_ALPHABET[b1 >> 2];
    out += PU_ALPHABET[((b1 & 0x3) << 4) | (b2 >> 4)];
    if (i + 1 < data.length) out += PU_ALPHABET[((b2 & 0xf) << 2) | (b3 >> 6)];
    if (i + 2 < data.length) out += PU_ALPHABET[b3 & 0x3f];
  }
  return out;
}

export async function POST(req: Request) {
  const base = serverBase();
  if (base === "off") {
    return NextResponse.json(
      { error: "PlantUML rendering is disabled on this workspace." },
      { status: 503 }
    );
  }
  // Anonymous + does an outbound render per uncached diagram — rate-limit per
  // client IP so a cache-busting flood can't amplify into the upstream server.
  if (plantumlRateLimited(ipFrom(req) || "anon")) {
    return NextResponse.json({ error: "Too many diagram renders — try again shortly." }, { status: 429 });
  }

  if (!/^application\/json\b/i.test((req.headers.get("content-type") || "").trim())) {
    return NextResponse.json({ error: "Send the diagram as application/json." }, { status: 415 });
  }
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const code = String(body?.code ?? "").trim();
  const dark = Boolean(body?.dark);
  if (!code) return NextResponse.json({ error: "Empty diagram." }, { status: 400 });
  if (code.length > MAX_CODE) {
    return NextResponse.json({ error: "Diagram is too large (20 KB max)." }, { status: 413 });
  }

  const refused = plantumlRefusal(code);
  if (refused) {
    return NextResponse.json(
      { error: `This diagram uses ${refused}, which isn't rendered here. Put the content in the diagram itself (the standard library, !include <...>, still works).` },
      { status: 400 }
    );
  }

  // Wrap bare diagrams so authors can skip @startuml/@enduml; add dark theme
  // when the app is in dark mode and the author didn't pick one.
  let source = code;
  if (!/^@start/m.test(source)) source = `@startuml\n${source}\n@enduml`;
  if (dark && !/!theme\s/.test(source)) {
    source = source.replace(/^(@start\w+.*)$/m, "$1\n!theme cyborg");
  }

  const key = createHash("sha256").update(source).digest("hex");
  const hit = cache.get(key);
  if (hit) {
    return new Response(new Uint8Array(hit), { headers: SVG_HEADERS });
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${base}/svg/${plantumlEncode(source)}`, {
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return NextResponse.json(
      { error: "Couldn't reach the PlantUML server. Check the network or COMPASSDOCS_PLANTUML_SERVER." },
      { status: 502 }
    );
  }
  // PlantUML returns 400 WITH a rendered error image for syntax errors — pass
  // those through so authors see what's wrong, but fail on anything non-SVG.
  const type = upstream.headers.get("content-type") || "";
  if (!type.includes("svg")) {
    return NextResponse.json(
      { error: `PlantUML server returned ${upstream.status}.` },
      { status: 502 }
    );
  }
  const svg = Buffer.from(await upstream.arrayBuffer());
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, svg);
  return new Response(new Uint8Array(svg), { headers: SVG_HEADERS });
}
