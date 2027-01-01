// Where a notification opens: what it stored, except that a request to read a
// policy opens the policy at its start (1.39.0). Rows written before that name
// the confirmation after the text. Pure: no database, no DOM.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/notification-href.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import { notificationHref } from "../src/components/NotificationRow";
import { headingSlug } from "../src/lib/heading-slug";
import { CONFIRM_SECTION_ID } from "../src/lib/use-reached-end";

test("a request to read a policy opens it at the start, one sent before 1.39.0 too", () => {
  assert.equal(notificationHref({ kind: "ack_requested", link: "/doc/12" }), "/doc/12");
  assert.equal(notificationHref({ kind: "ack_requested", link: "/doc/12#confirm-reading" }), "/doc/12");
  assert.equal(notificationHref({ kind: "ack_due", link: "/handbooks/3/12#confirm-reading" }), "/handbooks/3/12");
});

test("nothing on a page has the old id, so a link in an old mail opens at the start; no heading has the new one", () => {
  assert.notEqual(CONFIRM_SECTION_ID, "confirm-reading");
  assert.notEqual(headingSlug(CONFIRM_SECTION_ID), CONFIRM_SECTION_ID);
});

test("every other link opens exactly what it stored", () => {
  assert.equal(notificationHref({ kind: "ack_requested", link: "/doc/12#section-4" }), "/doc/12#section-4");
  assert.equal(notificationHref({ kind: "mention", link: "/doc/12#comments" }), "/doc/12#comments");
  assert.equal(notificationHref({ kind: "ack_requested", link: "/review" }), "/review");
  assert.equal(notificationHref({ kind: "ack_requested", link: "" }), "");
});
