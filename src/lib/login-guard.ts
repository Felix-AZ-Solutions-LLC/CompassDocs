import "server-only";

// In-memory login throttling. Counters are per-process (a single container in
// every supported deployment) and reset on restart — the goal is to make online
// password guessing impractically slow, not to be a distributed ban list.
//
// Policy:
//  - 5 failures for the same username+IP within the window → that pair is
//    locked for 15 minutes. The pair is keyed on the identifier as typed,
//    an email included (1.16.0), so a pair lock says nothing about which
//    account an email belongs to (the per-account budget below is
//    address-independent and answers the same for an unknown name).
//  - 30 failures from one IP across any usernames → the IP is locked for
//    15 minutes (catches sprays across many accounts).
//  - Any successful login clears the username+IP pair.
//  - The sign-in route counts an attempt as it starts (beginLoginAttempt),
//    in the same synchronous step as the check, and gives it back when it
//    did not fail (refundLoginAttempt): a burst sent at once can't all pass
//    the check before the first failure is counted.
//  - The typed signature (lib/attestation, 1.12.0) and the password change
//    (/api/auth/change-password) count against the username+IP pair only
//    (recordPairFailure / pairRetryAfter below), with no await between the
//    check and the count: a signed-in session has a fixed username, so the
//    pair already bounds the oracle to 5 guesses per address, and a
//    workforce signing a policy behind one NAT must not trip the spray
//    counter and lock sign-in for the whole office. A pair lock engaged
//    there holds for the sign-in form too when the username is typed (an
//    email is its own key); beginLoginAttempt and loginRetryAfter read the
//    same map.
//  - 1.20.27 (security review H2): a per-identifier budget that ignores the
//    address, so a spray from many addresses (or forged X-Forwarded-For
//    values on an install whose port 3000 is reachable) is slowed too.
//    Within an hour, the first ID_FREE failures for an identifier cost
//    nothing extra; after that each attempt must wait a delay that doubles
//    with every failure (1 s, 2 s, 4 s … capped at ID_MAX_DELAY_MS), and
//    ID_LIMIT failures soft-lock the identifier for the rest of the hour.
//    It can never lock the owner out for good: an address that has signed
//    in as this identifier in the last TRUSTED_MS is exempt (the owner's
//    office or home keeps working through an attack from elsewhere), the
//    lock ends with its hour, single sign-on never reads it, and an
//    administrator's password reset clears it (clearIdentifierThrottle).
//    No CAPTCHA: a soft lock answers 429 like the others.
//  - 1.20.27 (second review M1): the budget is the ACCOUNT's when the
//    identifier names one (LoginContext.account; its username and its email
//    share one budget), else the typed identifier's. "Known address" comes
//    from the database (lib/db knownSignInAddress: a session or a recorded
//    sign-in of this account from this address in the last 30 days), so a
//    restart, an update or a second instance does not forget it; the
//    in-memory map below is only a cache of it. An address known for the
//    account is never refused by any of the locks (pair, address or
//    budget): a stranger who forges it (X-Forwarded-For on an install whose
//    port 3000 is reachable) can only SLOW it. Its attempts are put in a
//    queue of their own per account: free for KNOWN_FREE failures an hour,
//    then each waits for a slot KNOWN_STEP_MS·2^n later (capped at
//    KNOWN_MAX_STEP_MS), the route holding the request until its slot
//    (LoginAttempt.slowMs); only a slot more than KNOWN_MAX_AHEAD_MS away is
//    refused, for a few seconds. A sign-in from it clears that queue.
//  - Sign-in review F2 (after 1.26.0): that queue never locked. Its step
//    stopped growing at 10 seconds, so whoever held (or forged) a known
//    address had about 360 guesses an hour at the account for ever, with
//    nothing on the audit log. Now the step grows to the same ceiling as
//    any other address's delay (ID_MAX_DELAY_MS), the queue takes at most
//    KNOWN_LIMIT failures an hour and then refuses until the hour is over,
//    and the attempt that begins the delays, or reaches the cap, is audited
//    as auth.lockout (LoginAttempt.laneLockEngaged). The queue is still the
//    known address's own: a stranger spending the account's budget from
//    elsewhere never fills it, so the owner's office or home keeps working
//    through that. And a known address no longer answers differently from
//    an unknown one while the locks or the budget are refusing: the right
//    password still signs in, but a wrong one gets the 429 an unknown
//    address would get (LoginAttempt.cover), so the answer does not say
//    whether the account signs in from this address. The way back from the
//    cap: it ends with its hour, an administrator's password reset clears
//    it, and single sign-on never reads it.

//  - Sign-in review F1 (after 1.26.0): a request can have no address the app
//    may believe (COMPASSDOCS_TRUSTED_PROXY_HOPS=0 without the server entry
//    that reads the socket, or a header that is not an address; lib/audit
//    ipFrom answers null and callers pass NO_ADDRESS). Such requests used
//    to share one "unknown" address: five wrong passwords for a name locked
//    that name for everyone, and thirty failures locked sign-in for the
//    whole workspace. With no address, nothing is keyed on the address:
//    the pair and the address counters are left alone, no address is ever
//    "known", and the attempt is held by the account's (or the typed
//    name's) budget alone. The session-bound checks keep their per-account
//    counter in the database (lib/db beginAccountCheck).

//  - Sign-in review F8 (after 1.26.0): an account's username and its email
//    share one budget, and a refusal used to show it: guess at the
//    username until the budget delays, then try an email once; a 429
//    meant "that email is this account's". Now what a request is told
//    depends only on what the typed name and the address have done: every
//    name has a budget of its own, counted like an unknown name's, and it
//    alone decides a visible refusal. The account's shared budget still
//    decides whether the password is really checked: while it is delaying
//    and the typed name's own budget is not, the attempt is a decoy
//    (LoginAttempt.decoy): the route spends the same hash and answers
//    "wrong password", as for a name nobody has, right password or not.
//    The per-account budget is not weakened (nothing is checked that was
//    not checked before); the cost is that the owner, typing the account's
//    other name from a new address while it is under attack, is told
//    "wrong password" instead of "try again in N seconds". An address the
//    account signs in from is not affected, and an administrator's
//    password reset clears the budgets.

/** What callers pass when a request has no address the app may believe (lib/audit ipFrom answered null). */
export const NO_ADDRESS = "unknown";
const noAddress = (ip: string) => !ip || ip === NO_ADDRESS;

const WINDOW_MS = 15 * 60 * 1000;
const LOCK_MS = 15 * 60 * 1000;
const PAIR_LIMIT = 5;
const IP_LIMIT = 30;
const MAX_ENTRIES = 50_000; // hard cap so a spray can't balloon memory

const ID_WINDOW_MS = 60 * 60 * 1000;
const ID_FREE = 10;
const ID_LIMIT = 50;
const ID_MAX_DELAY_MS = 5 * 60 * 1000;
const TRUSTED_MS = 30 * 24 * 60 * 60 * 1000;

const KNOWN_FREE = 5;
const KNOWN_STEP_MS = 1000;
const KNOWN_MAX_STEP_MS = ID_MAX_DELAY_MS;
const KNOWN_MAX_AHEAD_MS = 30_000;
/** Failures an hour from the addresses an account signs in from, before they are refused for the rest of it (F2). */
const KNOWN_LIMIT = 20;

/**
 * What the sign-in route knows about an attempt before it counts it
 * (1.20.27, second review M1): the account the identifier resolved to, if
 * any, and whether this address signed that account in during the last 30
 * days (from the database). Without it (older callers and tests), the
 * budget is the typed identifier's and "known" is the in-memory cache's.
 */
export interface LoginContext {
  account: number | null;
  known: boolean;
}

type Entry = { fails: number; first: number; lockedUntil: number };
const pairs = new Map<string, Entry>();
const ips = new Map<string, Entry>();
/** Per identifier, whatever the address (1.20.27): failures this hour and when the last one began. */
type IdEntry = { fails: number; first: number; last: number };
const idents = new Map<string, IdEntry>();
/** identifier|address pairs that signed in, and when (1.20.27): exempt from the identifier's budget. */
const trusted = new Map<string, number>();
/** The names an account's attempts were typed under (F8): their own budgets are cleared with the account's. */
const namesOf = new Map<string, Set<string>>();
/** A known address's queue per account (1.20.27): failures this hour, and the next free slot. */
type Lane = { fails: number; first: number; nextAt: number };
const lanes = new Map<string, Lane>();

function bump(map: Map<string, Entry>, key: string, limit: number, now: number): boolean {
  let e = map.get(key);
  if (!e || now - e.first > WINDOW_MS) {
    e = { fails: 0, first: now, lockedUntil: 0 };
    if (map.size >= MAX_ENTRIES) sweep(now);
    map.set(key, e);
  }
  e.fails++;
  if (e.fails >= limit && e.lockedUntil <= now) {
    e.lockedUntil = now + LOCK_MS;
    return true; // lock just engaged
  }
  return false;
}

function lockedFor(map: Map<string, Entry>, key: string, now: number): number {
  const e = map.get(key);
  if (!e || e.lockedUntil <= now) return 0;
  return Math.ceil((e.lockedUntil - now) / 1000);
}

function sweep(now: number): void {
  for (const map of [pairs, ips]) {
    for (const [k, e] of map) {
      if (now - e.first > WINDOW_MS && e.lockedUntil <= now) map.delete(k);
    }
  }
  for (const [k, e] of idents) if (now - e.first > ID_WINDOW_MS) idents.delete(k);
  for (const [k, at] of trusted) if (now - at > TRUSTED_MS) trusted.delete(k);
  for (const [k, l] of lanes) if (now - l.first > ID_WINDOW_MS && l.nextAt <= now) lanes.delete(k);
  for (const [k, names] of namesOf) if (![...names].some((n) => idents.has(n))) namesOf.delete(k);
}

function idKey(username: string): string {
  return username.toLowerCase().trim();
}

/** The budget's key: the account's when the identifier names one (1.20.27), else the identifier's. */
function budgetKey(username: string, ctx?: LoginContext): string {
  return ctx?.account ? `#${ctx.account}` : idKey(username);
}

/** The trusted-address cache's key: per account when known, else per identifier. */
function trustKey(username: string, ip: string, ctx?: LoginContext): string {
  return ctx?.account ? `#${ctx.account}|${ip}` : pairKey(username, ip);
}

function laneStep(fails: number): number {
  if (fails < KNOWN_FREE) return 0;
  return Math.min(KNOWN_MAX_STEP_MS, KNOWN_STEP_MS * 2 ** Math.min(20, fails - KNOWN_FREE));
}

/** Seconds a known address's queue is refused for because it reached its hourly cap, or 0 (F2). */
function laneCapWait(lane: Lane, now: number): number {
  if (lane.fails < KNOWN_LIMIT || now - lane.first > ID_WINDOW_MS) return 0;
  return Math.ceil((lane.first + ID_WINDOW_MS - now) / 1000) || 1;
}

/** The delay owed before the next attempt after `fails` failures this hour. */
function idDelayMs(fails: number): number {
  if (fails < ID_FREE) return 0;
  return Math.min(ID_MAX_DELAY_MS, 1000 * 2 ** Math.min(20, fails - ID_FREE));
}

/** Seconds this identifier must wait whatever the address, or 0 (1.20.27). */
function identifierWait(key: string, now: number): number {
  const e = idents.get(key);
  if (!e || now - e.first > ID_WINDOW_MS) return 0;
  if (e.fails >= ID_LIMIT) return Math.ceil((e.first + ID_WINDOW_MS - now) / 1000);
  const until = e.last + idDelayMs(e.fails);
  return until > now ? Math.ceil((until - now) / 1000) : 0;
}

function pairKey(username: string, ip: string): string {
  return `${username.toLowerCase().trim()}|${ip}`;
}

/** One counted attempt in one map: the entry it went into, and whether it engaged that entry's lock. */
type Slot = { key: string; entry: Entry; engaged: boolean };

/**
 * A sign-in attempt counted before its outcome is known. `wait` > 0: refused
 * and not counted. `lockEngaged`: counting it engaged the pair or IP lock, to
 * be audited once if the attempt fails.
 */
export type LoginAttempt = {
  wait: number;
  lockEngaged: boolean;
  pair?: Slot;
  ip?: Slot;
  /** The identifier's budget entry (1.20.27), absent for a trusted address; `last` before this attempt. */
  ident?: { key: string; entry: IdEntry; prevLast: number };
  /** The typed name's own budget entry (F8), when the name belongs to an account and so `ident` is the account's. */
  nameIdent?: { key: string; entry: IdEntry; prevLast: number };
  /** Counting this attempt began the identifier's delays (ID_FREE reached): audited once if it fails. */
  identLockEngaged?: boolean;
  /**
   * F8: the account behind this name is being delayed through its other
   * name. The route must not check the account's password: it answers as
   * for a name nobody has (the same hash spent, the same "wrong password"),
   * so the answer does not say the two names are one account.
   */
  decoy?: boolean;
  /** A known address's attempt (1.20.27): hold the request this long before checking the password. */
  slowMs?: number;
  /** Its queue entry, given back by refundLoginAttempt. */
  lane?: { key: string; entry: Lane };
  /** Counting this attempt began the known address's delays, or reached its hourly cap (F2): audited once if it fails. */
  laneLockEngaged?: boolean;
  /**
   * A known address's attempt (F2): the seconds an unknown address would
   * have been told to wait right now, or 0. When the attempt fails, the
   * route answers with that wait instead of "wrong password", so the two
   * kinds of address answer alike.
   */
  cover?: number;
  /** The trusted-address cache's key, set on a sign-in. */
  trustKey?: string;
};

function reserve(map: Map<string, Entry>, key: string, limit: number, now: number): Slot {
  const engaged = bump(map, key, limit, now);
  return { key, entry: map.get(key)!, engaged };
}

function release(map: Map<string, Entry>, slot: Slot): void {
  if (map.get(slot.key) !== slot.entry) return; // cleared, swept or a new window since
  slot.entry.fails = Math.max(0, slot.entry.fails - 1);
  if (slot.engaged) slot.entry.lockedUntil = 0;
}

/**
 * Check and count a sign-in attempt in one step: the caller must not await
 * between the two, or a burst sent at once all passes the check. A failed
 * attempt keeps its count; one that did not fail goes to refundLoginAttempt.
 */
export function beginLoginAttempt(username: string, ip: string, ctx?: LoginContext): LoginAttempt {
  const now = Date.now();
  const key = pairKey(username, ip);
  const tk = trustKey(username, ip, ctx);
  const addressed = !noAddress(ip);
  const known = addressed && ((ctx?.known ?? false) || isTrusted(tk, now));
  const ik = budgetKey(username, ctx);
  // The typed name's own budget (F8). With no account behind the name it is the only one (nk === ik).
  const nk = idKey(username);
  // What this request is told: decided by what this name and this address have done, never by the
  // account behind the name. With no address (F1) nothing is keyed on the address.
  const told = Math.max(addressed ? lockedFor(pairs, key, now) : 0, addressed ? lockedFor(ips, ip, now) : 0, identifierWait(nk, now));
  if (known) {
    // Never refused by the pair, address or budget locks: queued, slowed once it has failed often
    // (1.20.27, second review M1), and capped per hour (F2).
    let lane = lanes.get(ik);
    if (!lane || (now - lane.first > ID_WINDOW_MS && lane.nextAt <= now)) {
      lane = { fails: 0, first: now, nextAt: 0 };
      if (lanes.size >= MAX_ENTRIES) sweep(now);
      lanes.set(ik, lane);
    }
    const capped = laneCapWait(lane, now);
    if (capped > 0) return { wait: capped, lockEngaged: false };
    const at = Math.max(now, lane.nextAt);
    if (at - now > KNOWN_MAX_AHEAD_MS) return { wait: Math.ceil((at - now - KNOWN_MAX_AHEAD_MS) / 1000) || 1, lockEngaged: false };
    lane.nextAt = at + laneStep(lane.fails);
    lane.fails++;
    const laneLockEngaged = lane.fails === KNOWN_FREE || lane.fails === KNOWN_LIMIT;
    const pair = reserve(pairs, key, PAIR_LIMIT, now);
    // `cover`: what an unknown address would be told right now, read before this attempt was counted.
    return { wait: 0, lockEngaged: laneLockEngaged, laneLockEngaged, pair, slowMs: at - now, lane: { key: ik, entry: lane }, trustKey: tk, cover: told };
  }
  if (told > 0) return { wait: told, lockEngaged: false };
  const pair = addressed ? reserve(pairs, key, PAIR_LIMIT, now) : undefined;
  const addr = addressed ? reserve(ips, ip, IP_LIMIT, now) : undefined;
  const engaged = Boolean(pair?.engaged || addr?.engaged);
  const trust = addressed ? { trustKey: tk } : {};
  if (nk === ik) {
    const { ident, identLockEngaged } = countIdentifier(ik, now);
    return { wait: 0, lockEngaged: engaged || identLockEngaged, pair, ip: addr, ident, identLockEngaged, ...trust };
  }
  // The name belongs to an account, whose budget all its names share. The name's own budget is
  // counted beside it, exactly as an unknown name's would be.
  const name = countIdentifier(nk, now);
  let names = namesOf.get(ik);
  if (!names) {
    if (namesOf.size >= MAX_ENTRIES) sweep(now);
    namesOf.set(ik, (names = new Set()));
  }
  names.add(nk);
  if (identifierWait(ik, now) > 0) {
    // F8: the account's budget is delaying (its other name was guessed at), but this name's own
    // history would let an unknown name through. Refusing here would say the two names are one
    // account. The attempt is let through as a decoy instead: counted like any failure, never
    // checked against the account's password, and not counted against the account's budget.
    return { wait: 0, lockEngaged: engaged || name.identLockEngaged, pair, ip: addr, nameIdent: name.ident, identLockEngaged: name.identLockEngaged, decoy: true, ...trust };
  }
  const { ident, identLockEngaged } = countIdentifier(ik, now);
  const budgetEngaged = identLockEngaged || name.identLockEngaged;
  return { wait: 0, lockEngaged: engaged || budgetEngaged, pair, ip: addr, ident, nameIdent: name.ident, identLockEngaged: budgetEngaged, ...trust };
}

/** Count an attempt in the identifier's (or the account's) address-independent budget. */
function countIdentifier(ik: string, now: number): { ident: NonNullable<LoginAttempt["ident"]>; identLockEngaged: boolean } {
  let e = idents.get(ik);
  if (!e || now - e.first > ID_WINDOW_MS) {
    e = { fails: 0, first: now, last: 0 };
    if (idents.size >= MAX_ENTRIES) sweep(now);
    idents.set(ik, e);
  }
  const ident = { key: ik, entry: e, prevLast: e.last };
  e.fails++;
  e.last = now;
  return { ident, identLockEngaged: e.fails === ID_FREE };
}

function isTrusted(key: string, now: number): boolean {
  const at = trusted.get(key);
  return at !== undefined && now - at <= TRUSTED_MS;
}

/**
 * Give back an attempt that did not fail: signed in (which also clears the
 * pair, as recordLoginSuccess does), or the right password with the code
 * still to come. A lock that counting it engaged is lifted. Once only.
 */
export function refundLoginAttempt(attempt: LoginAttempt, signedIn: boolean): void {
  const { pair, ip, lane } = attempt;
  const budgets = [attempt.ident, attempt.nameIdent];
  attempt.pair = attempt.ip = attempt.ident = attempt.nameIdent = attempt.lane = undefined;
  if (pair) {
    if (signedIn) {
      pairs.delete(pair.key);
      // The owner signed in from here: this address keeps working through an attack from elsewhere.
      if (trusted.size >= MAX_ENTRIES) sweep(Date.now());
      trusted.set(attempt.trustKey ?? pair.key, Date.now());
    } else release(pairs, pair);
  }
  if (lane && lanes.get(lane.key) === lane.entry) {
    if (signedIn) lanes.delete(lane.key);
    else lane.entry.fails = Math.max(0, lane.entry.fails - 1);
  }
  if (ip) release(ips, ip);
  for (const ident of budgets) {
    if (ident && idents.get(ident.key) === ident.entry) {
      ident.entry.fails = Math.max(0, ident.entry.fails - 1);
      ident.entry.last = ident.prevLast;
    }
  }
}

/**
 * Forget an identifier's address-independent budget (1.20.27): an
 * administrator reset the account's password, so its owner can sign in at
 * once whatever an attacker did to the identifier this hour.
 */
export function clearIdentifierThrottle(identifier: string | number): void {
  // An account id (1.20.27, second review M1): its budget and its known addresses' queue.
  if (typeof identifier === "number") {
    const ik = `#${identifier}`;
    idents.delete(ik);
    lanes.delete(ik);
    // And the budgets of the names it was typed under (F8), or one of them could still be refused.
    for (const nk of namesOf.get(ik) ?? []) idents.delete(nk);
    namesOf.delete(ik);
    return;
  }
  if (identifier) idents.delete(idKey(identifier));
}

/**
 * Seconds before another attempt would really be checked, or 0. This is the
 * whole truth, the account's budget included, so it is for the server's own
 * use (and the tests'): what a request is TOLD comes from beginLoginAttempt,
 * which never lets the account's budget show through another of its names (F8).
 */
export function loginRetryAfter(username: string, ip: string, ctx?: LoginContext): number {
  const now = Date.now();
  const key = pairKey(username, ip);
  const tk = trustKey(username, ip, ctx);
  if (noAddress(ip)) return Math.max(identifierWait(budgetKey(username, ctx), now), identifierWait(idKey(username), now));
  if ((ctx?.known ?? false) || isTrusted(tk, now)) {
    const lane = lanes.get(budgetKey(username, ctx));
    const capped = lane ? laneCapWait(lane, now) : 0;
    if (capped > 0) return capped;
    const ahead = lane ? Math.max(0, lane.nextAt - now) : 0;
    return ahead > KNOWN_MAX_AHEAD_MS ? Math.ceil((ahead - KNOWN_MAX_AHEAD_MS) / 1000) : 0;
  }
  return Math.max(lockedFor(pairs, key, now), lockedFor(ips, ip, now), identifierWait(budgetKey(username, ctx), now), identifierWait(idKey(username), now));
}

/** Record a failed attempt. Returns true if this failure engaged a new lock
 * (callers audit that moment once). */
export function recordLoginFailure(username: string, ip: string): boolean {
  if (noAddress(ip)) return false;
  const now = Date.now();
  const pairLocked = bump(pairs, pairKey(username, ip), PAIR_LIMIT, now);
  const ipLocked = bump(ips, ip, IP_LIMIT, now);
  return pairLocked || ipLocked;
}

export function recordLoginSuccess(username: string, ip: string): void {
  pairs.delete(pairKey(username, ip));
}

/**
 * Seconds the username+IP pair is locked for, or 0 if allowed; the IP spray lock is not consulted.
 * With no address (F1) there is no pair: 0, and the caller's per-account counter holds the check.
 */
export function pairRetryAfter(username: string, ip: string): number {
  if (noAddress(ip)) return 0;
  return lockedFor(pairs, pairKey(username, ip), Date.now());
}

/** Record a failed attempt against the username+IP pair only. Returns true if this failure engaged the pair's lock. */
export function recordPairFailure(username: string, ip: string): boolean {
  if (noAddress(ip)) return false;
  return bump(pairs, pairKey(username, ip), PAIR_LIMIT, Date.now());
}
