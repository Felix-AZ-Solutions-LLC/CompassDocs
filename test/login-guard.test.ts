// The sign-in throttle's reservation (lib/login-guard beginLoginAttempt and
// refundLoginAttempt, 1.16.0): an attempt is checked and counted in one
// synchronous step, before its outcome is known, so a burst sent at once
// can't all pass the check; an attempt that did not fail gives its count
// back, and a lock that counting it engaged is lifted.
//
// No database: the throttle is in memory. Every test uses its own address.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/login-guard.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  beginLoginAttempt,
  refundLoginAttempt,
  loginRetryAfter,
  recordLoginFailure,
  recordPairFailure,
  pairRetryAfter,
  NO_ADDRESS,
  clearIdentifierThrottle,
} from "../src/lib/login-guard";

test("ten attempts begun at once for one name: five are let through, and the fifth engages the lock", () => {
  const ip = "198.18.0.1";
  const attempts = Array.from({ length: 10 }, () => beginLoginAttempt("burst", ip));
  assert.equal(attempts.filter((a) => a.wait === 0).length, 5);
  assert.deepEqual(
    attempts.map((a) => a.lockEngaged),
    [false, false, false, false, true, false, false, false, false, false],
    "engaged once, by the fifth"
  );
  for (const a of attempts.slice(5)) assert.ok(a.wait > 0);
  assert.ok(loginRetryAfter("burst", ip) > 0);
  assert.ok(loginRetryAfter("BURST", ip) > 0, "the key folds case");
});

test("forty names begun at once from one address: thirty are let through", () => {
  const ip = "198.18.0.2";
  const attempts = Array.from({ length: 40 }, (_, i) => beginLoginAttempt(`spray-${i}`, ip));
  assert.equal(attempts.filter((a) => a.wait === 0).length, 30);
  assert.equal(attempts.filter((a) => a.lockEngaged).length, 1);
  assert.ok(loginRetryAfter("anyone-else", ip) > 0);
});

test("an attempt that did not fail gives its count back, and lifts the lock it engaged", () => {
  const ip = "198.18.0.3";
  for (let i = 0; i < 4; i++) assert.equal(beginLoginAttempt("ann", ip).wait, 0);
  const fifth = beginLoginAttempt("ann", ip);
  assert.equal(fifth.lockEngaged, true);
  assert.ok(loginRetryAfter("ann", ip) > 0, "locked while it is in flight");
  refundLoginAttempt(fifth, false); // the right password, the code still to come
  assert.equal(loginRetryAfter("ann", ip), 0);
  refundLoginAttempt(fifth, false);
  const again = beginLoginAttempt("ann", ip);
  assert.equal(again.wait, 0);
  assert.equal(again.lockEngaged, true, "four failures stand, so the next attempt is the fifth (a second refund changed nothing)");
});

test("a sign-in clears the pair and gives the address its count back", () => {
  const ip = "198.18.0.4";
  for (let i = 0; i < 25; i++) beginLoginAttempt(`miss-${i}`, ip);
  for (let i = 0; i < 4; i++) beginLoginAttempt("bea", ip);
  const ok = beginLoginAttempt("bea", ip);
  assert.equal(ok.lockEngaged, true, "the fifth for the name and the thirtieth from the address");
  refundLoginAttempt(ok, true);
  assert.equal(loginRetryAfter("bea", ip), 0, "both locks lifted");
  for (let i = 0; i < 4; i++) assert.equal(recordPairFailure("bea", ip), false, "the pair starts again from nothing");
  const next = beginLoginAttempt("someone", ip);
  assert.equal(next.wait, 0);
  assert.equal(next.lockEngaged, true, "the address is back at 29, so this is its thirtieth");
});

test("a refund does not lift a lock another attempt engaged", () => {
  const ip = "198.18.0.6";
  for (let i = 0; i < 3; i++) beginLoginAttempt("dee", ip);
  const fourth = beginLoginAttempt("dee", ip);
  const fifth = beginLoginAttempt("dee", ip);
  assert.equal(fifth.lockEngaged, true);
  refundLoginAttempt(fourth, false);
  assert.ok(loginRetryAfter("dee", ip) > 0, "the fifth's lock holds");
});

test("a refund after the window rolled over leaves the new window alone", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const ip = "198.18.0.7";
  const old = beginLoginAttempt("eve", ip);
  t.mock.timers.tick(16 * 60 * 1000);
  for (let i = 0; i < 4; i++) beginLoginAttempt("eve", ip);
  refundLoginAttempt(old, false);
  assert.equal(beginLoginAttempt("eve", ip).lockEngaged, true, "four in the new window, so this is the fifth");
});

test("the older helpers still count and read the same maps", () => {
  const ip = "198.18.0.8";
  for (let i = 0; i < 4; i++) assert.equal(recordPairFailure("fay", ip), false);
  assert.equal(recordPairFailure("fay", ip), true);
  assert.ok(pairRetryAfter("fay", ip) > 0);
  assert.ok(beginLoginAttempt("fay", ip).wait > 0, "a pair lock from the typed signature holds for sign-in");
  const ip2 = "198.18.0.9";
  for (let i = 0; i < 29; i++) recordLoginFailure(`gus-${i}`, ip2);
  assert.equal(beginLoginAttempt("gus", ip2).lockEngaged, true, "the thirtieth on the address");
});

// Sign-in review F1 (December 2026): a request with no address the app may
// believe (COMPASSDOCS_TRUSTED_PROXY_HOPS=0 without the server entry that
// reads the socket). Everyone used to share the address "unknown".
test("with no address nothing is keyed on the address: no pair lock, no address lock, and the account's budget still holds", () => {
  // Thirty-five failures for thirty-five names: no address lock for the whole workspace.
  for (let i = 0; i < 35; i++) assert.equal(beginLoginAttempt(`nobody-${i}`, NO_ADDRESS).wait, 0, `name ${i}`);
  assert.equal(loginRetryAfter("someone-new", NO_ADDRESS), 0, "sign-in is not locked for everyone (it was, after thirty)");
  // Five failures for one name: no pair lock on it for everyone who has no address.
  const account = 8_100_001;
  const ctx = { account, known: false };
  const first = Array.from({ length: 6 }, () => beginLoginAttempt("hal", NO_ADDRESS, ctx));
  assert.deepEqual(first.map((a) => a.wait), [0, 0, 0, 0, 0, 0], "the sixth is not refused (it was, for 15 minutes)");
  assert.ok(first.every((a) => !a.pair && !a.ip), "nothing was counted against an address");
  // The account's own budget is what holds: free for ten failures an hour, then each waits longer.
  for (let i = 0; i < 4; i++) beginLoginAttempt("hal", NO_ADDRESS, ctx);
  assert.ok(beginLoginAttempt("hal", NO_ADDRESS, ctx).wait > 0, "the eleventh waits");
  assert.ok(loginRetryAfter("hal", NO_ADDRESS, ctx) > 0);
  assert.ok(loginRetryAfter("hal", "198.18.0.40", ctx) > 0, "and so does an address of its own: one budget");
});

test("with no address a sign-in makes nothing 'known', and the pair helpers count nothing", () => {
  const account = 8_100_002;
  const ok = beginLoginAttempt("ida", NO_ADDRESS, { account, known: true });
  assert.equal(ok.slowMs, undefined, "never the known address's queue, whatever the caller says");
  refundLoginAttempt(ok, true);
  for (let i = 0; i < 10; i++) beginLoginAttempt("ida", `198.18.1.${i + 1}`, { account, known: false });
  assert.ok(beginLoginAttempt("ida", NO_ADDRESS, { account, known: false }).wait > 0, "it is held by the budget like any other");
  for (let i = 0; i < 8; i++) assert.equal(recordPairFailure("joy", NO_ADDRESS), false);
  assert.equal(pairRetryAfter("joy", NO_ADDRESS), 0);
  for (let i = 0; i < 40; i++) assert.equal(recordLoginFailure(`kit-${i}`, NO_ADDRESS), false);
  assert.equal(beginLoginAttempt("kit", NO_ADDRESS).wait, 0);
});

// Sign-in review F8 (December 2026): what a request is told depends only on
// the typed name and the address; the account's shared budget decides only
// whether the password is really checked.
test("an account's budget spent through one name makes an attempt under its other name a decoy, not a refusal", () => {
  const account = 8_200_001;
  const ctx = { account, known: false };
  for (let i = 0; i < 10; i++) assert.equal(beginLoginAttempt("lee", `198.18.2.${i + 1}`, ctx).wait, 0);
  assert.ok(beginLoginAttempt("lee", "198.18.2.50", ctx).wait > 0, "the name that was guessed at waits, as an unknown name would after ten failures");
  const other = beginLoginAttempt("lee@example.test", "198.18.2.51", ctx);
  assert.equal(other.wait, 0, "the account's other name is not refused (that told the two names are one account)");
  assert.equal(other.decoy, true, "but it must not be checked against the account");
  assert.equal(other.ident, undefined, "and it does not count against the account's budget");
  const stranger = beginLoginAttempt("nobody@example.test", "198.18.2.52");
  assert.deepEqual([stranger.wait, stranger.decoy], [0, undefined], "a name nobody has is told the same and checked as ever");
  assert.ok(loginRetryAfter("lee@example.test", "198.18.2.53", ctx) > 0, "the server's own view still says the account is delayed");
  clearIdentifierThrottle(account);
  const after = beginLoginAttempt("lee", "198.18.2.54", ctx);
  assert.deepEqual([after.wait, after.decoy], [0, undefined], "a reset by the account's id clears the names' budgets too");
});

