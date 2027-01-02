const path = require("path");

/** 1.20.8: the policy of an email's original ("View original"); the same string as lib/helpdesk/email-html originalHeaders. */
function originalCsp(remoteImages) {
  return [
    "default-src 'none'",
    `img-src data:${remoteImages ? " https:" : ""}`,
    "style-src 'unsafe-inline'",
    "form-action 'none'",
    "base-uri 'none'",
    "frame-ancestors 'self'",
    "sandbox allow-popups allow-popups-to-escape-sandbox",
  ].join("; ");
}

/** 1.20.9: the print view of an original (?print=1): the same, never framed, printable (lib/helpdesk/email-html-print originalPrintCsp). */
function originalPrintCsp(remoteImages) {
  return originalCsp(remoteImages)
    .split("; ")
    .map((d) => (d.startsWith("frame-ancestors ") ? "frame-ancestors 'none'" : d.startsWith("sandbox ") ? `${d} allow-modals` : d))
    .join("; ");
}

/**
 * 1.20.11: the desk conversation's in-place variant (?inline=1): the same, its sandbox adding allow-same-origin
 * (no allow-scripts) so the desk can size the frame (lib/helpdesk/email-html originalInlineCsp says why it is safe).
 */
function originalInlineCsp(remoteImages) {
  return originalCsp(remoteImages).replace("sandbox allow-popups", "sandbox allow-same-origin allow-popups");
}

/**
 * 1.29.8: a file's preview (?preview=1 its page, =pdf and =media what the page shows): the same strings as
 * lib/file-preview PREVIEW_PAGE_CSP, PREVIEW_PDF_CSP and PREVIEW_MEDIA_CSP, which says why each is what it is.
 */
const PREVIEW_CSP = {
  1: "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; media-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  pdf: "default-src 'none'; object-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
  media: "default-src 'none'; sandbox",
};

/** 1.44.6: the addresses that answer with a file or a picture somebody sent, and the policy each route states itself. */
const FILE_CSP = {
  "/api/helpdesk/attachments/:id": "default-src 'none'; sandbox",
  "/support/api/files/:id": "default-src 'none'; sandbox",
  "/support/api/help/files/:id": "default-src 'none'; sandbox",
  "/support/api/logo": "default-src 'none'; sandbox",
  "/support/api/hero": "default-src 'none'; sandbox",
  "/api/directory/:id/photo": "default-src 'none'",
  "/api/helpdesk/admin/portal/logo": "default-src 'none'; sandbox",
  "/api/helpdesk/admin/portal/hero": "default-src 'none'; sandbox",
};

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Emit a self-contained server (.next/standalone) for small Docker images and
  // easy deploys on Railway / Render / Fly. Vercel ignores this and works too.
  output: "standalone",
  // 1.29.0: the proxy sees the router's own headers. Without it a built server
  // takes Next-Router-Prefetch off before src/proxy.ts runs, and a link
  // fetched ahead of time looks like a page someone opened: the audit log
  // named every sidebar link as viewed in a support session. The proxy takes
  // the router's _rsc off the address itself (src/proxy.ts pageQuery).
  skipProxyUrlNormalize: true,
  // 1.20.6: an image build may leave the type check to a separate step
  // (COMPASSDOCS_BUILD_SKIP_TYPECHECK=1, see the Dockerfile). The check is
  // the build's memory peak, and on a 7 GB build machine it took the machine
  // down. Whoever sets this must run `npx tsc --noEmit` themselves, as the
  // enterprise image build does. Unset, the build checks types as always.
  typescript: { ignoreBuildErrors: process.env.COMPASSDOCS_BUILD_SKIP_TYPECHECK === "1" },
  // Keep the Postgres driver out of the server bundle (it has optional native
  // deps and dynamic requires); load it from node_modules at runtime. The PDF
  // renderer likewise: it carries its own font and image decoders that do not
  // survive bundling. DOMPurify (1.20.8) is required by the email sanitiser's
  // worker from node_modules, so the build's file tracing must ship it there.
  // 1.21.1: OpenTelemetry (lib/telemetry) is loaded from node_modules as well, only when it is
  // configured: its instrumentations patch modules as Node loads them (pg among them), which
  // works only for packages Node itself requires, and the SDK and exporters stay out of every chunk.
  serverExternalPackages: [
    "pg",
    "@react-pdf/renderer",
    "dompurify",
    "@opentelemetry/api",
    "@opentelemetry/core",
    "@opentelemetry/resources",
    "@opentelemetry/sdk-trace-base",
    "@opentelemetry/context-async-hooks",
    "@opentelemetry/sdk-metrics",
    "@opentelemetry/instrumentation",
    "@opentelemetry/instrumentation-http",
    "@opentelemetry/instrumentation-undici",
    "@opentelemetry/instrumentation-pg",
    "@opentelemetry/exporter-trace-otlp-proto",
    "@opentelemetry/exporter-trace-otlp-http",
    "@opentelemetry/exporter-metrics-otlp-proto",
    "@opentelemetry/exporter-metrics-otlp-http",
    "@azure/monitor-opentelemetry-exporter",
    // 1.21.2: the blob file store (lib/file-store), loaded only when COMPASSDOCS_FILE_STORE=blob, and
    // shipped in the image's node_modules for the copy command (scripts/copy-uploads-to-blob.cjs).
    "@azure/storage-blob",
    "@azure/identity",
  ],
  // 1.20.8: the "View original" sanitiser runs in a worker thread loaded by its path
  // (lib/helpdesk/email-html-sanitize workerFile), never bundled: ship the file to the
  // standalone folder. jsdom (external by default) and dompurify (above) come from its node_modules.
  outputFileTracingIncludes: {
    "/api/helpdesk/messages/**": ["./src/lib/helpdesk/email-html-worker.cjs"],
  },
  // 1.29.8: phones and tablets get the web app manifests they always had (public/*-phone.webmanifest), so an installed
  // app there looks as before: Android would draw an address bar for the "minimal-ui" that gives a computer's window
  // its Back and Reload buttons. test/desk-tabs.test.ts keeps the pairs the same otherwise.
  async rewrites() {
    return {
      beforeFiles: ["desk", "manifest"].map((name) => ({
        source: `/${name}.webmanifest`,
        has: [{ type: "header", key: "user-agent", value: ".*(?:Android|iPhone|iPad|iPod).*" }],
        destination: `/${name}-phone.webmanifest`,
      })),
    };
  },
  async headers() {
    // Baseline hardening on every response. HSTS is a no-op over plain HTTP
    // (browsers ignore it), so it's safe to send unconditionally.
    const base = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      // 1.20.27 (security review, Low): at least ASVS 14.4.5's 15724800 s (182 days); a year. No
      // includeSubDomains: the workspace cannot speak for its sibling hosts.
      { key: "Strict-Transport-Security", value: "max-age=31536000" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ];
    // Content-Security-Policy. Two disjoint rules — /addin/* must stay frameable
    // by Outlook and load Office.js, everything else is locked to 'self'. A
    // browser enforces the INTERSECTION of duplicate CSP headers, so these are
    // kept separate rather than merged.
    //
    // script-src keeps 'unsafe-inline' because the app ships a few inline
    // scripts (pre-paint theme init) and has no nonce middleware yet; the real
    // XSS fix is escaping user content at the sink. What this policy *does* add
    // over the previous frame-ancestors-only header: default-src 'self' (no
    // external script/object loads) and connect-src 'self' (blocks XHR/fetch/
    // WebSocket exfiltration to attacker hosts) — meaningful blast-radius
    // reduction. img-src/frame-src allow https: for user-embedded images and
    // video/site embeds.
    const commonCsp =
      "default-src 'self'; " +
      "style-src 'self' 'unsafe-inline'; " +
      "img-src 'self' data: blob: https:; " +
      "font-src 'self'; " +
      "object-src 'none'; " +
      "base-uri 'self'; " +
      "form-action 'self'";
    const mainCsp =
      "script-src 'self' 'unsafe-inline'; " +
      "connect-src 'self'; " +
      "frame-src 'self' https:; " +
      "frame-ancestors 'self'; " +
      commonCsp;
    // The Outlook task pane loads Office.js from Microsoft and is framed by
    // Outlook's webviews.
    const office = "https://appsforoffice.microsoft.com https://*.office.com";
    const addinCsp =
      `script-src 'self' 'unsafe-inline' ${office}; ` +
      `connect-src 'self' ${office}; ` +
      "frame-src 'self' https:; " +
      "frame-ancestors 'self' https://outlook.office.com https://outlook.office365.com " +
      "https://outlook.live.com https://*.office.com; " +
      commonCsp;
    // The OAuth consent page's Approve form POSTs to /api/oauth/approve, which
    // answers with a redirect to the client's registered redirect_uri (Claude,
    // or a loopback address for local MCP clients). Chromium enforces
    // form-action against that redirect chain, so 'self' alone silently blocks
    // the Approve click. Registration only accepts https or loopback redirect
    // URIs, so allow exactly those here — and only on this page.
    const authorizeCsp = mainCsp.replace(
      "form-action 'self'",
      "form-action 'self' https: http://localhost:* http://127.0.0.1:*"
    );
    return [
      {
        source: "/addin/:path*",
        headers: [...base, { key: "Content-Security-Policy", value: addinCsp }],
      },
      {
        source: "/((?!addin).*)",
        headers: [...base, { key: "Content-Security-Policy", value: mainCsp }],
      },
      // 1.29.8: which manifest is answered depends on the device (rewrites above).
      ...["/desk.webmanifest", "/manifest.webmanifest"].map((source) => ({ source, headers: [{ key: "Vary", value: "User-Agent" }] })),
      // 1.20.18 (the reply pop-out's security review): the desk keeps any window it opens away from other
      // sites. A desk page that opens a same-origin desk window (the reply pop-out, the print page) keeps its
      // handle on it; once such a window goes to another site, neither side can reach the other.
      {
        source: "/desk",
        headers: [{ key: "Cross-Origin-Opener-Policy", value: "same-origin" }],
      },
      {
        source: "/desk/:path*",
        headers: [{ key: "Cross-Origin-Opener-Policy", value: "same-origin" }],
      },
      // Security review (input F7): the PlantUML proxy answers with an SVG from another server. Opened as a
      // document on this origin it must be able to do nothing: no script, no loads, sandboxed. The app shows
      // it through an <img> of a blob, which this does not touch. After the general rule, so it wins; the
      // route sets the same policy (src/app/api/plantuml/route.ts PLANTUML_SVG_CSP, checked by its test).
      {
        source: "/api/plantuml",
        headers: [
          { key: "Content-Security-Policy", value: "default-src 'none'; style-src 'unsafe-inline'; sandbox" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      // 1.44.6: the general rule replaced these routes' own, stricter policy on a built server.
      ...Object.entries(FILE_CSP).map(([source, value]) => ({ source, headers: [{ key: "Content-Security-Policy", value }] })),
      // 1.29.8: a file's preview in a new tab (lib/file-preview), on every address that serves one. After the
      // general rule and the plain address's, so these win.
      ...["/api/attachments/:id", "/api/helpdesk/attachments/:id", "/support/api/files/:id", "/support/api/help/files/:id"].flatMap((source) =>
        Object.entries(PREVIEW_CSP).map(([value, csp]) => ({
          source,
          has: [{ type: "query", key: "preview", value }],
          headers: [{ key: "Content-Security-Policy", value: csp }],
        }))
      ),
      // Last so its Content-Security-Policy overrides the general rule above.
      {
        source: "/oauth/authorize",
        headers: [...base, { key: "Content-Security-Policy", value: authorizeCsp }],
      },
      // 1.20.8: an inbound email's original (lib/helpdesk/email-html originalHeaders, which the
      // route also sets and test/helpdesk-email-html checks against these): a sandboxed document
      // that loads pictures only (https ones only with ?images=1), runs nothing, sends no referrer.
      // Config headers win over a route's own, so they are stated here, after the general rule.
      {
        source: "/api/helpdesk/messages/:id/original",
        headers: [
          { key: "Content-Security-Policy", value: originalCsp(false) },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/api/helpdesk/messages/:id/original",
        has: [{ type: "query", key: "images", value: "1" }],
        headers: [{ key: "Content-Security-Policy", value: originalCsp(true) }],
      },
      // 1.20.11: the desk conversation's in-place variant (?inline=1, with or without images=1); before the
      // print rules (inline beside print is refused with 400 anyway).
      {
        source: "/api/helpdesk/messages/:id/original",
        has: [{ type: "query", key: "inline", value: "1" }],
        headers: [{ key: "Content-Security-Policy", value: originalInlineCsp(false) }],
      },
      {
        source: "/api/helpdesk/messages/:id/original",
        has: [
          { type: "query", key: "inline", value: "1" },
          { type: "query", key: "images", value: "1" },
        ],
        headers: [{ key: "Content-Security-Policy", value: originalInlineCsp(true) }],
      },
      // A requester's own email, in Get help and the customer portal (lib/helpdesk/email-html-own): the in-place variant only.
      ...["/api/helpdesk/my-messages/:id/original", "/support/api/messages/:id/original"].flatMap((source) => [
        {
          source,
          headers: [
            { key: "Content-Security-Policy", value: originalInlineCsp(false) },
            { key: "Referrer-Policy", value: "no-referrer" },
          ],
        },
        {
          source,
          has: [{ type: "query", key: "images", value: "1" }],
          headers: [{ key: "Content-Security-Policy", value: originalInlineCsp(true) }],
        },
      ]),
      // 1.20.9: the print view (?print=1, with or without images=1) has a policy of its own; last, so it wins.
      {
        source: "/api/helpdesk/messages/:id/original",
        has: [{ type: "query", key: "print", value: "1" }],
        headers: [
          { key: "Content-Security-Policy", value: originalPrintCsp(false) },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        source: "/api/helpdesk/messages/:id/original",
        has: [
          { type: "query", key: "print", value: "1" },
          { type: "query", key: "images", value: "1" },
        ],
        headers: [{ key: "Content-Security-Policy", value: originalPrintCsp(true) }],
      },
    ];
  },
  // Open-core edition switch. `@ee` resolves to the community stub by default,
  // or to an overlaid `./ee` package when COMPASSDOCS_EE=1 (the enterprise
  // build). Core imports `@ee` only through src/lib/ee.ts. Declared for both
  // bundlers: Turbopack builds (the Next 16 default) read `turbopack`, and a
  // `next build --webpack` fallback still works via the webpack hook.
  turbopack: {
    // Turbopack aliases are project-root-relative strings (absolute paths get
    // "./" prepended and break), unlike the webpack hook's absolute paths.
    resolveAlias: {
      "@ee": process.env.COMPASSDOCS_EE === "1" ? "./ee" : "./src/ee-stub",
    },
  },
  webpack(config) {
    config.resolve.alias["@ee"] =
      process.env.COMPASSDOCS_EE === "1"
        ? path.resolve(__dirname, "ee")
        : path.resolve(__dirname, "src/ee-stub");
    return config;
  },
};

module.exports = nextConfig;
