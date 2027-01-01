// Lists drawn from their address (1.29.0, STYLEGUIDE §Lists keep their place): the customer's requests, the org
// chart, a space's layouts and the desk department filter, first as the server draws them and then in the browser.
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/list-state-screens.test.ts

import { dom } from "./support/dom";
import { Address, address, visit } from "./support/next-address";
import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import React, { act, type ReactElement } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { PortalRequestList, type PortalRequestCard } from "../src/components/helpdesk/portal/PortalRequestList";
import { SpaceScreen } from "../src/components/space/SpaceScreen";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { OrgChart } from "../src/components/directory/OrgChart";
import { useDeskDepartmentFilter } from "../src/components/helpdesk/desk/settings/DeskDepartmentField";

const g = globalThis as unknown as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.self = globalThis; // next/link asks for it

let root: Root | null = null;
const box = () => document.body.firstElementChild as HTMLElement;
const words = () => box().textContent ?? "";
const click = (name: string) => {
  const b = [...box().querySelectorAll("button")].find((x) => (x.getAttribute("aria-label") ?? x.textContent)?.includes(name));
  assert.ok(b, `no button "${name}"`);
  act(() => (b as HTMLButtonElement).click());
};
/** The server's page, then the browser's first render of the same address: a mismatch is an error. */
function arrive(url: string, el: ReactElement) {
  leave();
  act(() => visit(url));
  const page = React.createElement(Address, null, el);
  document.body.innerHTML = `<div>${renderToString(page)}</div>`;
  const mismatches: unknown[] = [];
  act(() => void (root = hydrateRoot(box(), page, { onRecoverableError: (e) => mismatches.push(e) })));
  assert.deepEqual(mismatches, [], "hydrates as the server drew it");
}
function leave() {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
}
afterEach(leave);

const request = (number: number, subject: string, status: string): PortalRequestCard =>
  ({ number, subject, status, status_label: status, tone: "neutral", request_type_title: null, updated_at: "2026-12-29T10:00:00Z", scheduled: null, stage: status === "solved" ? 3 : 2, joined_into: null, notice: null }) as PortalRequestCard;
const ROWS = [request(1, "Laptop is slow", "open"), request(2, "New badge", "solved"), request(3, "Old laptop back", "solved")];

describe("lists drawn from their address", () => {
  test("a customer's requests: the filter and the search, and a word nobody knows", () => {
    const list = React.createElement(PortalRequestList, { rows: ROWS });
    arrive("/support/requests", list);
    assert.match(words(), /Laptop is slow/);
    assert.doesNotMatch(words(), /New badge/);
    click("Solved");
    assert.equal(address(), "/support/requests?show=solved");
    arrive("/support/requests?show=solved&q=laptop", list);
    assert.match(words(), /Old laptop back/);
    assert.doesNotMatch(words(), /New badge|slow/);
    arrive("/support/requests?show=archived", list);
    assert.match(words(), /Laptop is slow/);
  });

  test("the org chart opens as it was left", () => {
    const person = (id: number, name: string, boss?: number) => ({ id, name, title: "", photo: "", hidden: 0, custom: {}, links: boss ? { manager: [{ id: boss, name: `P${boss}` }] } : {}, linked_by: {} });
    const people = [person(1, "Ada"), person(2, "Ben", 1), person(3, "Cy", 2), person(4, "Dee", 3)];
    const fields = [{ key: "manager", label: "Reports to", kind: "people", builtin: 1, options: [] }];
    const chart = React.createElement(OrgChart as never, { people, fields, matches: null } as never);
    arrive("/directory?view=org", chart);
    assert.match(words(), /Ada/);
    click("Collapse all");
    assert.equal(address(), "/directory?view=org&tree=folded");
    assert.doesNotMatch(words(), /Cy/);
    click("Expand all");
    assert.equal(address(), "/directory?view=org&tree=all");
    assert.match(words(), /Dee/);
    arrive("/directory?view=org&tree=all&turned=3", chart);
    assert.match(words(), /Cy/);
    assert.doesNotMatch(words(), /Dee/);
  });

  test("a space's tree and table, from a link", () => {
    const doc = (id: number, title: string, parent_id: number | null = null) =>
      ({ id, title, parent_id, position: id, type: "article", status: "published", category_id: null, tags: "", author_name: "Ada", excerpt: "", updated_at: `2026-12-0${id}T10:00:00Z`, created_at: "2026-12-01T10:00:00Z" });
    const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
    const views = React.createElement(
      AppRouterContext.Provider,
      { value: router as never },
      React.createElement(SpaceScreen as never, {
        space: { id: 5, slug: "x", name: "Ops", description: "", icon: "📦", color: "#2e75bd" },
        docs: [doc(1, "Banana"), doc(2, "Under banana", 1), doc(3, "Apple")],
        categories: [],
        defaultView: "cards",
        nestedPages: true,
        front: { pins: [], popular: [], changed: [], people: [], contacts: "auto", canManage: false, canStyle: false },
        style: "blue",
        rights: { bulk: false, canMove: false, canPublish: false, moveTargets: [] },
      } as never)
    );
    arrive("/spaces/x?view=tree", views);
    assert.match(words(), /Under banana/);
    click("Collapse Banana");
    assert.equal(address(), "/spaces/x?view=tree&folded=1");
    arrive("/spaces/x?view=tree&folded=1", views);
    assert.doesNotMatch(words(), /Under banana/);
    arrive("/spaces/x?view=table&sort=title", views);
    assert.match(words(), /Apple.*Banana.*Under banana/s);
    click("Title");
    assert.equal(address(), "/spaces/x?view=table&sort=-title");
    assert.match(words(), /Under banana.*Banana.*Apple/s);
    click("View: Table");
    const tree = [...document.querySelectorAll('[role="menuitemradio"]')].find((x) => x.textContent === "Tree");
    assert.ok(tree, "every layout is in the one menu");
    act(() => (tree as HTMLElement).click());
    assert.equal(address(), "/spaces/x?view=tree", "a layout starts its own over");
  });

  test("a department from an old link filters nothing", () => {
    let picked = "";
    const Probe = ({ filter = true }: { filter?: boolean }) => {
      [picked] = useDeskDepartmentFilter({ filter, departments: [{ id: 4, name: "IT" }] } as never);
      return null;
    };
    const at = (url: string, filter = true) => (arrive(url, React.createElement(Probe, { filter })), picked);
    assert.equal(at("/desk/settings/macros?dept=4"), "4");
    assert.equal(at("/desk/settings/macros?dept=all"), "all");
    assert.equal(at("/desk/settings/macros?dept=9"), "");
    assert.equal(at("/desk/settings/macros?dept=4", false), "", "no filter to see, so none to apply");
  });
});
