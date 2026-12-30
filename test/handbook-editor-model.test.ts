// The handbook editor's working copy (1.18.0,
// components/handbooks/editor/model): the moves its buttons make must be the
// ones lib/handbooks makes on the server — up and down across a section
// edge, a removed section's policies kept in the previous one, ticking onto
// the end — and Save must send only what changed. Pure; no DATABASE_URL.

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  addItem,
  addSection,
  candidatesEmptyText,
  canMove,
  contentsPayload,
  detailsErrors,
  detailsPayload,
  findModeChanges,
  itemFromCandidate,
  itemsLabel,
  itemsNoun,
  itemFromHandbook,
  moveItem,
  detailsLine,
  moveToSection,
  placeItems,
  placeSection,
  removeItem,
  removeSection,
  setFindMode,
  type DraftItem,
  type DraftSection,
} from "../src/components/handbooks/editor/model";
import { HANDBOOK_RESTRICTED_ITEM } from "../src/lib/handbook-shared";

const item = (doc_id: number): DraftItem => ({
  doc_id,
  title: `Doc ${doc_id}`,
  type: "policy",
  doc_status: "published",
  space_name: "People Ops",
  space_icon: "",
  version: 1,
  version_at: null,
  find_mode: "space",
  restricted: false,
});

const two = (): DraftSection[] => [
  { key: "s1", id: 1, title: "Working here", items: [item(10), item(11)] },
  { key: "s2", id: 2, title: "Security", items: [item(20)] },
];

const order = (s: DraftSection[]) => s.map((x) => x.items.map((i) => i.doc_id));

describe("handbook editor model", () => {
  test("ticking appends to the last section, once; the first tick makes a section", () => {
    assert.deepEqual(order(addItem(two(), item(30))), [[10, 11], [20, 30]]);
    assert.deepEqual(order(addItem(two(), item(10))), [[10, 11], [20]]);
    const first = addItem([], item(5));
    assert.equal(first.length, 1);
    assert.equal(first[0].title, "Policies");
    assert.deepEqual(order(first), [[5]]);
  });

  test("moves cross section edges and stop at the handbook's ends", () => {
    assert.deepEqual(order(moveItem(two(), 11, "down")), [[10], [11, 20]]);
    assert.deepEqual(order(moveItem(two(), 20, "up")), [[10, 11, 20], []]);
    assert.deepEqual(order(moveItem(two(), 10, "down")), [[11, 10], [20]]);
    assert.deepEqual(order(moveItem(two(), 10, "up")), [[10, 11], [20]]);
    assert.deepEqual(order(moveItem(two(), 20, "down")), [[10, 11], [20]]);
    assert.equal(canMove(two(), 10, "up"), false);
    assert.equal(canMove(two(), 20, "down"), false);
    assert.equal(canMove(two(), 11, "down"), true);
    // An empty section still takes an item across its edge.
    const withEmpty = addSection(two(), "Money");
    assert.equal(canMove(withEmpty, 20, "down"), true);
    assert.deepEqual(order(moveItem(withEmpty, 20, "down")), [[10, 11], [], [20]]);
  });

  test("removing a section keeps its policies in the previous one (the next for the first); the last stays", () => {
    assert.deepEqual(order(removeSection(two(), "s2")), [[10, 11, 20]]);
    assert.deepEqual(order(removeSection(two(), "s1")), [[10, 11, 20]]);
    const one = removeSection(two(), "s2");
    assert.equal(removeSection(one, "s1"), one);
  });

  test("the contents payload keeps saved ids and leaves them off new sections", () => {
    const s = addSection(removeItem(two(), 11), "Money");
    assert.deepEqual(contentsPayload(s), {
      sections: [
        { id: 1, title: "Working here", doc_ids: [10] },
        { id: 2, title: "Security", doc_ids: [20] },
        { title: "Money", doc_ids: [] },
      ],
    });
  });

  test("only changed find modes are sent; a new policy counts from 'space'", () => {
    const saved = {
      sections: [{ items: [{ doc_id: 10, find_mode: "space" }, { doc_id: 11, find_mode: "handbook_only" }] }],
    } as unknown as Parameters<typeof findModeChanges>[0];
    let s = setFindMode(two(), 10, "handbook_only");
    s = setFindMode(s, 11, "handbook_only");
    s = setFindMode(s, 20, "handbook_only");
    assert.deepEqual(findModeChanges(saved, s), [
      { doc_id: 10, mode: "handbook_only" },
      { doc_id: 20, mode: "handbook_only" },
    ]);
  });

  test("details: title and groups are required; the signature needs whole-handbook confirmation", () => {
    const d = {
      title: "  ",
      owner: "4",
      introduction: "",
      audience: "groups" as const,
      group_ids: [],
      confirm_whole: false,
      require_signature: true,
    };
    const e = detailsErrors(d);
    assert.ok(e.title);
    assert.ok(e.groups);
    const p = detailsPayload({ ...d, title: " Handbook ", group_ids: [3] });
    assert.equal(p.title, "Handbook");
    assert.equal(p.space_id, 4);
    assert.equal(p.require_signature, false);
    assert.deepEqual(detailsPayload({ ...d, audience: "all", group_ids: [3] }).group_ids, []);
    assert.equal(detailsPayload({ ...d, owner: "" }).space_id, null);
  });

  test("a locked placeholder stays locked in the working copy, moves and is removed like any item; a ticked candidate never is one", () => {
    const placeholder = itemFromHandbook({
      doc_id: 40,
      title: HANDBOOK_RESTRICTED_ITEM,
      type: "policy",
      doc_status: "published",
      space_name: "",
      space_icon: "",
      version: null,
      version_at: null,
      find_mode: "handbook_only",
      restricted: true,
    } as unknown as Parameters<typeof itemFromHandbook>[0]);
    assert.equal(placeholder.restricted, true);
    assert.equal(placeholder.title, HANDBOOK_RESTRICTED_ITEM);
    const s: DraftSection[] = [{ key: "s1", id: 1, title: "Working here", items: [item(10), placeholder] }];
    const moved = moveItem(s, 40, "up");
    assert.deepEqual(order(moved), [[40, 10]]);
    assert.equal(moved[0].items[0].restricted, true, "a move keeps it locked");
    assert.deepEqual(contentsPayload(moved).sections[0].doc_ids, [40, 10], "Save sends it back by id");
    assert.deepEqual(order(removeItem(s, 40)), [[10]]);
    assert.equal(
      itemFromCandidate({ id: 9, title: "T", type: "policy", space_name: "S", space_icon: "", version: 1, updated_at: "" } as unknown as Parameters<
        typeof itemFromCandidate
      >[0]).restricted,
      false
    );
  });
});

describe("handbook editor model: naming what it holds (1.18.2)", () => {
  const typed = (doc_id: number, type: DraftItem["type"], restricted = false): DraftItem => ({ ...item(doc_id), type, restricted });

  test("the Contents count and the editor's noun follow the kinds; policies only keeps the 1.18.0 words", () => {
    const one = (items: DraftItem[]): DraftSection[] => [{ key: "s1", id: 1, title: "Policies", items }];
    assert.equal(itemsLabel([]), "0 policies");
    assert.equal(itemsNoun([]), "policies");
    assert.equal(itemsLabel(one([typed(1, "policy"), typed(2, "policy")])), "2 policies");
    assert.equal(itemsNoun(one([typed(1, "policy")])), "policies");
    assert.equal(itemsLabel(one([typed(1, "sop")])), "1 SOP");
    assert.equal(itemsNoun(one([typed(1, "sop"), typed(2, "sop")])), "SOPs");
    assert.equal(itemsLabel(one([typed(1, "policy"), typed(2, "sop"), typed(3, "sop")])), "1 policy and 2 SOPs");
    assert.equal(itemsNoun(one([typed(1, "policy"), typed(2, "sop")])), "documents");
    // A locked placeholder never gives its type away: it counts as a document.
    assert.equal(itemsLabel(one([typed(1, "policy"), typed(2, "policy", true)])), "1 policy and 1 other document");
  });

  test("the Add documents panel's empty result is per filter", () => {
    assert.equal(candidatesEmptyText("policy", false), "No published policies here. Try SOPs or All types.");
    assert.equal(candidatesEmptyText("sop", false), "No published SOPs here. Try Policies or All types.");
    assert.equal(candidatesEmptyText("all", false), "No published documents here.");
    assert.equal(candidatesEmptyText("sop", true), "No published SOPs match your search.");
    assert.equal(candidatesEmptyText("all", true), "No published documents match your search.");
  });

  test("a dragged item lands where the line was, in its own section or another", () => {
    // Counted with the moving one still in it: "after 11" is index 2.
    assert.deepEqual(order(placeItems(two(), [item(10)], { key: "s1", index: 2 })), [[11, 10], [20]]);
    assert.deepEqual(order(placeItems(two(), [item(11)], { key: "s2", index: 0 })), [[10], [11, 20]]);
    assert.deepEqual(order(placeItems(two(), [item(11)], { key: "s1", index: 0 })), [[11, 10], [20]]);
    // Before or after itself is no move: the very same list, so nothing turns dirty.
    const s = two();
    assert.equal(placeItems(s, [item(10)], { key: "s1", index: 0 }), s);
    assert.equal(placeItems(s, [item(10)], { key: "s1", index: 1 }), s);
    assert.equal(placeItems(s, [], { key: "s1", index: 1 }), s);
  });

  test("documents from the library go in together, in the order ticked, where they were dropped", () => {
    assert.deepEqual(order(placeItems(two(), [item(31), item(30)], { key: "s1", index: 1 })), [[10, 31, 30, 11], [20]]);
    assert.deepEqual(order(placeItems(two(), [item(30)])), [[10, 11], [20, 30]]);
    assert.deepEqual(order(placeItems(two(), [item(30)], { key: "gone", index: 0 })), [[10, 11], [20, 30]]);
    const first = placeItems([], [item(5), item(5)]);
    assert.deepEqual([first[0].title, order(first)], ["Policies", [[5]]]);
    // One already here keeps what was chosen for it on this page.
    const only = setFindMode(two(), 10, "handbook_only");
    assert.equal(placeItems(only, [item(10)], { key: "s2", index: 1 })[1].items[1].find_mode, "handbook_only");
  });

  test("a full handbook takes no more, but what is in it still moves", () => {
    const full: DraftSection[] = [
      { key: "s1", id: 1, title: "A", items: Array.from({ length: 199 }, (_, i) => item(i + 1)) },
      { key: "s2", id: 2, title: "B", items: [] },
    ];
    const next = placeItems(full, [item(500), item(501)], { key: "s2", index: 0 });
    assert.deepEqual(order(next)[1], [500]);
    assert.equal(placeItems(next, [item(501)]), next);
    assert.deepEqual(order(placeItems(next, [item(1)], { key: "s2", index: 0 }))[1], [1, 500]);
  });

  test("move to a section goes to its end; a section moves whole", () => {
    assert.deepEqual(order(moveToSection(two(), 10, "s2")), [[11], [20, 10]]);
    const s = two();
    assert.equal(moveToSection(s, 99, "s2"), s);
    assert.equal(moveToSection(s, 10, "nope"), s);
    const three = [...two(), { key: "s3", id: 3, title: "Pay", items: [item(30)] }];
    const keys = (x: DraftSection[]) => x.map((y) => y.key).join();
    assert.equal(keys(placeSection(three, "s1", 2)), "s2,s1,s3");
    assert.equal(keys(placeSection(three, "s1", 3)), "s2,s3,s1");
    assert.equal(keys(placeSection(three, "s3", 0)), "s3,s1,s2");
    assert.equal(placeSection(three, "s2", 1), three);
    assert.equal(placeSection(three, "s2", 2), three);
  });

  test("the folded Details line says who reads it and whether they confirm", () => {
    const options = { spaces: [{ id: 3, name: "People Ops" }], groups: [{ id: 7, name: "Berlin" }, { id: 8, name: "Paris" }], policy_ack: true };
    const d = { title: "x", owner: "", introduction: "", audience: "all" as const, group_ids: [], confirm_whole: false, require_signature: false };
    assert.equal(detailsLine(d, options), "Everyone · no confirmation asked");
    assert.equal(detailsLine({ ...d, owner: "3", confirm_whole: true }, options), "Members of People Ops · confirmed as a whole");
    assert.equal(detailsLine({ ...d, audience: "groups", group_ids: [7], confirm_whole: true, require_signature: true }, options), "Berlin · confirmed as a whole, with a signature");
    assert.equal(detailsLine({ ...d, audience: "groups", group_ids: [7, 8] }, { ...options, policy_ack: false }), "2 groups");
  });
});
