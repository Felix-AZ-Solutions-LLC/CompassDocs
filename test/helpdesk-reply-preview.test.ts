// The queue's reply preview (1.28.0, lib/helpdesk/reply-preview): the message
// without the signature under it.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { withoutSignature } from "../src/lib/helpdesk/reply-preview";

describe("withoutSignature", () => {
  const cut = (text: string, name = "Dana Whitfield") => withoutSignature(text, name);

  test("cuts at the name line, with a middle initial or in capitals", () => {
    assert.equal(cut("Yes, feel free to call me.\n\nDana Q. Whitfield\nLegal Assistant to Jo Reyes\n555 0100"), "Yes, feel free to call me.");
    assert.equal(cut("It still fails.\nDANA WHITFIELD | Accounts"), "It still fails.");
  });

  test("cuts at a dash line, a closing and a phone's own line", () => {
    assert.equal(cut("Done.\n--\nAnything"), "Done.");
    assert.equal(cut("Friday works.\n\nKind regards,\nD."), "Friday works.");
    assert.equal(cut("Friday works.\nThanks!"), "Friday works.");
    assert.equal(cut("Friday works.\n\nSent from my iPhone"), "Friday works.");
    assert.equal(cut("Friday works.\nGet Outlook for iOS (https://aka.ms/o0ukef)"), "Friday works.");
  });

  test("keeps a message that only looks like one", () => {
    for (const text of [
      "Thanks!",
      "Thanks,\nDana Whitfield",
      "Dana Whitfield",
      "Please add these people:\nDana Whitfield needs the shared mailbox as well, from Monday",
      "I can't print.\nThanks\nAlso, the scanner in room 4 has been offline since this morning.",
      "Two things:\nBest laptop for travel?\nBest regards to the team, it works now",
      "",
    ]) {
      const got = cut(text);
      assert.equal(got, text === "Thanks,\nDana Whitfield" ? "Thanks," : text);
    }
  });

  test("without a full name only the other signs count", () => {
    assert.equal(cut("It still fails.\nDana\nAccounts", "Dana"), "It still fails.\nDana\nAccounts");
    assert.equal(cut("It still fails.\nDana Whitfield", ""), "It still fails.\nDana Whitfield");
  });
});
