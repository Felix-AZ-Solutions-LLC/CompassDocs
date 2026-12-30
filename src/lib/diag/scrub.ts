// What a diagnostics report may say (1.31.0). Everything that goes into the
// record of errors or a report passes through here: lib/log redact takes out
// secrets, and this takes out people: the name before the @ of an email
// address, public IP addresses, what follows the ? of a web address, and the
// values Postgres quotes back ("Key (email)=(…) already exists").
// Server-only.

import "server-only";
import { redact } from "../log";

const PRIVATE_IP = /^(?:10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/;

export function scrub(text: string, max = 2000): string {
  // Cut first: every pattern below then works on a bounded text.
  let out = redact(text.slice(0, max * 2));
  out = out.replace(/[A-Za-z0-9._%+'-]{1,64}@([A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){1,5})/g, "[someone]@$1");
  out = out.replace(/(https?:\/\/[^\s?#"'<>]{1,500})\?[^\s"'<>]{1,1000}/g, "$1?[removed]");
  out = out.replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, (ip) => (PRIVATE_IP.test(ip) ? ip : "[address]"));
  out = out.replace(/(\bKey \([^)]{1,200}\))=\([^)]{0,500}\)/g, "$1=([removed])");
  return out.slice(0, max);
}

/** The same for everything inside a value (a report is plain JSON). */
export function scrubDeep<T>(value: T, depth = 0): T {
  if (typeof value === "string") return scrub(value) as T;
  if (depth > 8 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => scrubDeep(v, depth + 1)) as T;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrubDeep(v, depth + 1)])) as T;
}
