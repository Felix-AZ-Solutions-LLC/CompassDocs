// SSRF-guarded fetch for server-side requests to URLs an admin typed in
// (link icons, workspace logos, webhooks) or that AI/embeddings endpoints use.
// Secure by default: it refuses cloud-metadata endpoints, link-local and
// loopback addresses, AND RFC1918/CGNAT/ULA private ranges. Deployments that
// intentionally point quick links or webhooks at internal tools can opt back
// in with COMPASSDOCS_FETCH_ALLOW_PRIVATE=1. Redirects are followed manually so
// every hop is re-validated.
//
// Locked-down networks: when HTTPS_PROXY/HTTP_PROXY is set, outbound requests
// go through that proxy (NO_PROXY exclusions honored). Proxied requests skip
// the local DNS/IP resolution check — the server often *can't* resolve
// external names on such networks, and the proxy is the egress policy —
// while hostname-level blocks (localhost, metadata endpoints, literal
// private IPs) still apply. Server-only.

import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Agent, EnvHttpProxyAgent, fetch as undiciFetch } from "undici";

const MAX_REDIRECTS = 4;

// --- Outbound proxy (HTTPS_PROXY / HTTP_PROXY / NO_PROXY) ------------------------

// The proxies as undici's EnvHttpProxyAgent reads them when it is made (the
// lower-case name first, and an empty one counts as set): which proxy, if
// any, each scheme goes through. An https request falls back to the http
// proxy; an http request never uses the https one.
let envAgent: EnvHttpProxyAgent | null | undefined;
let envProxies = { http: "", https: "" };
function proxyAgent(): EnvHttpProxyAgent | null {
  if (envAgent === undefined) {
    const http = process.env.http_proxy ?? process.env.HTTP_PROXY ?? "";
    const https = (process.env.https_proxy ?? process.env.HTTPS_PROXY ?? "") || http;
    envProxies = { http, https };
    envAgent = http || https ? new EnvHttpProxyAgent() : null;
  }
  return envAgent;
}

/** Tests: forget the proxy agent, so the next request reads the proxy variables again. */
export function resetSafeFetchProxyForTests(): void {
  envAgent = undefined;
  envProxies = { http: "", https: "" };
}

/**
 * True only when this request will really leave through the configured
 * proxy, decided exactly as EnvHttpProxyAgent decides it (security review,
 * input F9). The SSRF check of the resolved address is skipped for a proxied
 * request, so every difference from undici's own rule used to be a request
 * that went out directly and unchecked: a NO_PROXY entry written
 * `*.corp.example` (read here as a host named "*.corp.example", so its
 * subdomains counted as proxied), an entry with a port, entries separated by
 * spaces, a `*` among other entries, and an http URL when only HTTPS_PROXY
 * is set. When in doubt the answer is false: the checks run.
 */
export function willProxy(url: URL): boolean {
  if (!proxyAgent()) return false;
  const https = url.protocol === "https:";
  if (!(https ? envProxies.https : envProxies.http)) return false;
  let hostname = url.host.replace(/:\d*$/, "").replace(/^\[(.+)\]$/, "$1").toLowerCase();
  if (hostname.length > 1 && hostname.endsWith(".")) hostname = hostname.slice(0, -1);
  const port = Number.parseInt(url.port, 10) || (https ? 443 : 80);
  const noProxy = process.env.no_proxy ?? process.env.NO_PROXY ?? "";
  for (const entry of noProxy.split(/[,\s]/)) {
    if (!entry) continue;
    let host: string;
    let entryPort = 0;
    const v6 = /^\[(.+)\]:(\d+)$/.exec(entry);
    if (v6) {
      host = v6[1];
      entryPort = Number.parseInt(v6[2], 10);
    } else {
      const bare = entry.replace(/^\[(.+)\]$/, "$1");
      const parsed = (bare.match(/:/g) || []).length === 1 ? /^(.+):(\d+)$/.exec(bare) : null;
      host = parsed ? parsed[1] : bare;
      entryPort = parsed ? Number.parseInt(parsed[2], 10) : 0;
    }
    const wildcard = entry.startsWith("*");
    host = host.replace(/^\*?\./, "").replace(/^(.+)\.$/, "$1").toLowerCase();
    if (entryPort && entryPort !== port) continue;
    if (host === "*") return false; // a bare wildcard: nothing is proxied
    if (!wildcard && hostname === host) return false;
    if (hostname.endsWith(`.${host}`)) return false;
  }
  return true;
}

const BLOCKED_HOSTNAMES = new Set([
  "metadata.google.internal",
  "metadata.goog",
  "instance-data", // legacy AWS alias
]);

// Cloud metadata and platform endpoints that sit outside link-local: refused
// whatever COMPASSDOCS_FETCH_ALLOW_PRIVATE says (the opt-in is for a
// workspace's own internal tools, never for the host's credentials).
// 169.254.169.254 and 169.254.170.2 are link-local, refused below.
const METADATA_V4 = new Set([
  "100.100.100.200", // Alibaba Cloud
  "168.63.129.16", // Azure's platform endpoint (wire server)
  "192.0.0.192", // Oracle Cloud
]);
/** fd00:ec2::254, the AWS metadata service over IPv6. */
const isMetadataV6 = (w: number[]) => w[0] === 0xfd00 && w[1] === 0x0ec2 && w.slice(2, 7).every((x) => x === 0) && w[7] === 0x254;

function ipBlocked(ip: string, blockPrivate: boolean): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b, c] = ip.split(".").map(Number);
    if (a === 127) return true; // loopback
    if (a === 169 && b === 254) return true; // link-local incl. cloud metadata
    if (a === 0) return true;
    if (METADATA_V4.has(ip)) return true;
    if (a >= 224) return true; // multicast 224/4, reserved 240/4, broadcast: never a server
    if (blockPrivate) {
      if (a === 10) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
      if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24, IETF protocol assignments
      if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15, benchmarking
    }
    return false;
  }
  if (v === 6) {
    // Judged on the address's eight words, never its spelling: the URL
    // parser writes [::ffff:127.0.0.1] as ::ffff:7f00:1, so a text prefix
    // can't find the IPv4 inside.
    const words = expandV6(ip.toLowerCase());
    if (!words) return true; // unparseable: refuse
    const zero = (from: number, to: number) => words.slice(from, to).every((w) => w === 0);
    const v4 = () => v4FromWords(words[6], words[7]);
    if (isMetadataV6(words)) return true; // before the opt-in can allow the ULA range it sits in
    if ((words[0] & 0xff00) === 0xff00) return true; // multicast ff00::/8: never a server
    // ::ffff:0:0/96, IPv4-mapped: the IPv4 address it carries.
    if (zero(0, 5) && words[5] === 0xffff) return ipBlocked(v4(), blockPrivate);
    // ::ffff:0:0:0/96, IPv4-translated (SIIT): likewise.
    if (zero(0, 4) && words[4] === 0xffff && words[5] === 0) return ipBlocked(v4(), blockPrivate);
    if (zero(0, 6)) {
      if (words[6] === 0 && words[7] <= 1) return true; // :: unspecified, ::1 loopback
      // ::/96, the deprecated IPv4-compatible form: never a public route,
      // and refused outright when what it carries is loopback/link-local.
      return blockPrivate || ipBlocked(v4(), blockPrivate);
    }
    if ((words[0] & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
    if (blockPrivate && (words[0] & 0xffc0) === 0xfec0) return true; // site-local fec0::/10 (deprecated)
    if (blockPrivate && (words[0] & 0xfe00) === 0xfc00) return true; // ULA fc00::/7
    // 1.20.29: IPv4 carried inside IPv6. NAT64 (64:ff9b::/96, the IPv4 in
    // the last 32 bits) and 6to4 (2002::/16, the IPv4 in bits 16-47) reach
    // the IPv4 address they carry, so they are judged as that address.
    if (words[0] === 0x64 && words[1] === 0xff9b && zero(2, 6)) return ipBlocked(v4(), blockPrivate);
    // 64:ff9b:1::/48, the local-use NAT64 prefix (RFC 8215): a translator
    // inside this network, so private, and never to an address refused as IPv4.
    if (words[0] === 0x64 && words[1] === 0xff9b && words[2] === 1) return blockPrivate || ipBlocked(v4(), blockPrivate);
    if (words[0] === 0x2002) return ipBlocked(v4FromWords(words[1], words[2]), blockPrivate);
    // Teredo (2001::/32) tunnels to an IPv4 host hidden in the address: refused.
    if (words[0] === 0x2001 && words[1] === 0) return true;
    return false;
  }
  return true; // not an IP at all — refuse
}

/** An IPv6 address as its eight 16-bit words, or null. Handles "::" and a dotted IPv4 tail. */
function expandV6(ip: string): number[] | null {
  let s = ip.split("%")[0];
  const dotted = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (dotted) {
    const [a, b, c, d] = dotted[2].split(".").map(Number);
    s = `${dotted[1]}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0) return null;
  const parts = [...head, ...Array(fill).fill("0"), ...tail];
  if (parts.length !== 8 || parts.some((p) => !/^[0-9a-f]{1,4}$/.test(p))) return null;
  return parts.map((p) => parseInt(p, 16));
}

function v4FromWords(hi: number, lo: number): string {
  return `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
}

/**
 * The address rules above, for the one caller that classifies an address
 * without fetching through this module: the custom-domain check (1.20.29,
 * lib/domain-check), which must tell loopback/link-local (never fetched)
 * from private (fetched only for that check, see there) from public. A
 * non-IP string counts as blocked.
 */
export function addressBlocked(ip: string, blockPrivate: boolean): boolean {
  return ipBlocked(ip, blockPrivate);
}

function blockPrivateRanges(): boolean {
  // Secure by default. Opt out on trusted networks that fetch internal hosts.
  if (process.env.COMPASSDOCS_FETCH_ALLOW_PRIVATE === "1") return false;
  if (process.env.COMPASSDOCS_FETCH_BLOCK_PRIVATE === "0") return false; // legacy opt-out
  return true;
}

type Resolver = (host: string) => Promise<{ address: string; family: number }[]>;
let resolverForTests: Resolver | null = null;

/** Tests: answer DNS lookups of the checks with `r` (null restores node:dns). */
export function setSafeFetchResolverForTests(r: Resolver | null): void {
  resolverForTests = r;
}

/** Throws when the URL points somewhere server-side fetches must not go. */
export async function assertPublicTarget(rawUrl: string): Promise<URL> {
  return (await checkTarget(rawUrl)).url;
}

/**
 * The checks behind assertPublicTarget, also returning the address the name
 * resolved to (null for a literal IP or a proxied request), so a caller can
 * connect to exactly that address (safeFetchOnce).
 */
async function checkTarget(rawUrl: string): Promise<{ url: URL; resolved: { address: string; family: number } | null }> {
  const url = new URL(rawUrl);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`Blocked URL scheme: ${url.protocol}`);
  }
  // An IPv6 literal's hostname keeps its brackets ("[::1]"), which isIP()
  // does not take: unbracketed, it is judged as the address it is, so a
  // proxied request to [::1] or [fd00::1] can't skip the literal-IP check.
  const host = url.hostname.toLowerCase().replace(/^\[(.*)\]$/, "$1").replace(/\.$/, "");
  if (BLOCKED_HOSTNAMES.has(host) || host === "localhost" || host.endsWith(".localhost")) {
    throw new Error(`Blocked host: ${host}`);
  }
  const blockPrivate = blockPrivateRanges();
  if (isIP(host)) {
    if (ipBlocked(host, blockPrivate)) throw new SafeFetchBlocked(`Blocked address: ${host}`);
    return { url, resolved: null };
  }
  // A proxied request never touches an address this server resolves — the
  // proxy resolves and connects. Skip local resolution (which may not even
  // work on egress-locked networks); the hostname checks above still apply.
  if (willProxy(url)) return { url, resolved: null };
  let addrs;
  try {
    addrs = resolverForTests ? await resolverForTests(host) : await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error(`Could not resolve host: ${host}`);
  }
  for (const a of addrs) {
    if (ipBlocked(a.address, blockPrivate)) {
      // 1.20.27 (security review app L1): the address the name resolved to
      // is never in the message. It would map internal names to internal
      // addresses for whoever supplied the URL (an MCP caller, an editor).
      throw new SafeFetchBlocked(`Blocked address for ${host}`);
    }
  }
  if (!addrs.length) throw new Error(`Could not resolve host: ${host}`);
  return { url, resolved: { address: addrs[0].address, family: addrs[0].family } };
}

/** The target is not one server-side fetches may reach (private, loopback, link-local, metadata). */
export class SafeFetchBlocked extends Error {}

/**
 * A net/tls `lookup` that always answers with one address: the connection
 * goes to the address that was checked, never to whatever a second DNS
 * answer says (DNS rebinding). TLS still verifies the certificate against
 * the URL's host name.
 */
export function pinnedLookup(address: string, family: number) {
  return (_host: string, opts: unknown, cb?: (...args: unknown[]) => void): void => {
    const done = (typeof opts === "function" ? opts : cb) as (...args: unknown[]) => void;
    if (opts && typeof opts === "object" && (opts as { all?: boolean }).all) done(null, [{ address, family }]);
    else done(null, address, family);
  };
}

/**
 * One hop with the same SSRF validation and proxy routing as safeFetch, but
 * a redirect comes back as it is (status 3xx with its Location) for the
 * caller to judge: an integration that must never follow a redirect to
 * another host (1.19.3 Snipe-IT, lib/helpdesk/assets/http) checks the hop
 * itself and calls this again for the next one. A direct (unproxied)
 * request connects to the address the check resolved (pinnedLookup), so a
 * name that resolves somewhere else a moment later can't steer it.
 */
export async function safeFetchOnce(rawUrl: string, init: RequestInit = {}): Promise<Response> {
  const { url, resolved } = await checkTarget(rawUrl);
  if (resolved) {
    const pinned = new Agent({ connect: { lookup: pinnedLookup(resolved.address, resolved.family) as never }, keepAliveTimeout: 1_000, keepAliveMaxTimeout: 1_000 });
    return (await undiciFetch(url.toString(), { ...(init as any), redirect: "manual", dispatcher: pinned })) as unknown as Response;
  }
  const agent = proxyAgent();
  return agent
    ? ((await undiciFetch(url.toString(), { ...(init as any), redirect: "manual", dispatcher: agent })) as unknown as Response)
    : await fetch(url, { ...init, redirect: "manual" });
}

/**
 * fetch() with SSRF validation on the initial URL and on every redirect hop.
 * Pass init as usual; `redirect` is managed internally. With HTTPS_PROXY set,
 * requests route through the proxy (undici's fetch + EnvHttpProxyAgent — the
 * dispatcher must come from the same undici build as the fetch that uses it).
 */
export async function safeFetch(rawUrl: string, init: RequestInit = {}): Promise<Response> {
  // 1.20.27 (security review app L1): every hop goes through safeFetchOnce,
  // which connects to the address its check resolved (pinnedLookup). Before,
  // fetch() resolved the name a second time, so a name that answered with a
  // public address for the check and a private one a moment later (DNS
  // rebinding) reached the private one.
  //
  // Security review (input F9): a redirect to another origin gets neither
  // the body nor the caller's headers (an API key, a bearer token, a signed
  // payload). A request that carries a body is not followed there at all:
  // the 3xx comes back for the caller to report. One without a body is
  // followed with the few headers that say nothing about the caller.
  let url = rawUrl;
  let hopInit = init;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await safeFetchOnce(url, hopInit);
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) return res;
      if (hop === MAX_REDIRECTS) throw new Error("Too many redirects");
      const next = new URL(loc, url);
      if (!sameDestination(new URL(url), next)) {
        if (hopInit.body !== undefined && hopInit.body !== null) return res;
        hopInit = { ...hopInit, headers: neutralHeaders(hopInit.headers) };
      }
      await res.body?.cancel().catch(() => {});
      url = next.toString();
      continue;
    }
    return res;
  }
  throw new Error("Too many redirects");
}

/**
 * Whether a redirect stays with the server the request was meant for: the
 * same origin, or the same host's move from http to https on the default
 * ports (the one redirect a webhook address typed without the "s" makes).
 */
function sameDestination(from: URL, to: URL): boolean {
  if (from.origin === to.origin) return true;
  return from.protocol === "http:" && to.protocol === "https:" && from.hostname === to.hostname && from.port === "" && to.port === "";
}

/** The request headers that may follow a redirect to another origin: none that name or authenticate the caller. */
const NEUTRAL_HEADERS = new Set(["accept", "accept-language", "user-agent"]);

function neutralHeaders(headers: RequestInit["headers"]): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  new Headers(headers as HeadersInit).forEach((value, name) => {
    if (NEUTRAL_HEADERS.has(name.toLowerCase())) out[name] = value;
  });
  return out;
}

/**
 * A response body read up to `maxBytes` and no further (1.20.27, security
 * review app L1): a lying or missing Content-Length cannot make the server
 * buffer more. Null when the body is larger.
 */
export async function readResponseCapped(res: Response, maxBytes: number): Promise<Buffer | null> {
  const declared = Number(res.headers.get("content-length") || 0);
  if (declared > maxBytes) {
    await res.body?.cancel().catch(() => {});
    return null;
  }
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
  }
  return Buffer.concat(chunks);
}
