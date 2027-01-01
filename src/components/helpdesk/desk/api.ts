// Client-side fetch helpers for the desk (1.19.0). Every desk screen loads
// its data from the helpdesk REST API (src/app/api/helpdesk/**), so the
// pages stay thin and the same routes the specs call are the ones the UI
// uses. Errors carry the server's own sentence (STYLEGUIDE §Feedback:
// never fail silently, prefer the server's `error`).

/** Fired on `window` when a desk request is refused for want of a Duo approval (1.20.5). */
export const DUO_REQUIRED_EVENT = "compass:duo-required";

/**
 * 1.20.5: a desk request was refused because the Duo approval ran out
 * (lib/api-auth MFA_REQUIRED). Tell the desk's prompt (DuoDeskPrompt), which
 * offers Duo in a second tab so this page, and whatever is typed on it,
 * stays as it is. Called by parse() below and by the composer's guarded
 * send (presence/presence.ts postGuarded), which reads its response itself.
 */
export function noteDuoRequired(status: number, code: unknown): void {
  if (status === 401 && code === "mfa_required" && typeof window !== "undefined") {
    window.dispatchEvent(new Event(DUO_REQUIRED_EVENT));
  }
}

export class ApiError extends Error {
  status: number;
  /** The server's machine-readable `code`, when it sends one (e.g. "agent_limit"). */
  code?: string;
  /** 1.23.0: per-field sentences, when the server names the fields it refused ({ fields: { name: sentence } }). */
  fields?: Record<string, string>;
  constructor(message: string, status: number, code?: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

async function parse(res: Response, fallback: string): Promise<unknown> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const { error: msg, code, fields } = (data ?? {}) as { error?: string; code?: unknown; fields?: unknown };
    noteDuoRequired(res.status, code);
    const named =
      fields && typeof fields === "object" && !Array.isArray(fields)
        ? Object.fromEntries(Object.entries(fields as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string"))
        : undefined;
    throw new ApiError(msg || fallback, res.status, typeof code === "string" ? code : undefined, named);
  }
  return data;
}

/** GET a JSON document; throws ApiError with the server's sentence. */
export async function getJson<T = unknown>(url: string, fallback = "Couldn't load that.", signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal, headers: { accept: "application/json" } });
  return (await parse(res, fallback)) as T;
}

/** POST/PATCH/PUT/DELETE a JSON body; throws ApiError with the server's sentence. */
export async function sendJson<T = unknown>(
  url: string,
  method: "POST" | "PATCH" | "PUT" | "DELETE",
  body?: unknown,
  fallback = "Couldn't save that.",
  /** `keepalive`: still sent when the window closes straight after. */
  opts: { keepalive?: boolean } = {}
): Promise<T> {
  const res = await fetch(url, {
    ...opts,
    method,
    headers: { "content-type": "application/json", accept: "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return (await parse(res, fallback)) as T;
}

/**
 * A list out of a response that may be the array itself or an object
 * holding it under one of a few keys ({ tickets: [...] }, { items: [...] }).
 * The desk reads several routes built concurrently with it, so it accepts
 * either shape rather than breaking on a key name.
 */
export function listOf<T>(data: unknown, ...keys: string[]): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object") {
    const o = data as Record<string, unknown>;
    for (const k of [...keys, "items", "rows", "data"]) {
      if (Array.isArray(o[k])) return o[k] as T[];
    }
  }
  return [];
}

/** One object out of a response that may wrap it ({ ticket: {...} }). */
export function itemOf<T>(data: unknown, ...keys: string[]): T {
  if (data && typeof data === "object") {
    const o = data as Record<string, unknown>;
    for (const k of keys) {
      if (o[k] && typeof o[k] === "object" && !Array.isArray(o[k])) return o[k] as T;
    }
  }
  return data as T;
}

export const isLicenceError = (e: unknown) => e instanceof ApiError && e.status === 402;
export const isForbidden = (e: unknown) => e instanceof ApiError && e.status === 403;
