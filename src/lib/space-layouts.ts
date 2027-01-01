// What each layout of a large space asks for (1.37.0): the server reads these
// for the layout it draws, and the browser asks for the same ones by the same
// names (components/space/SpaceList). Pure.

import type { Show, TypeFilter } from "./space-filter";
import { listQuery, type ListQuery, type SortKey } from "./space-list-shared";
import type { ListSort } from "./list-params";
import type { SpaceView } from "./types";

export function listsOf(view: SpaceView, at: { show: Show; type: TypeFilter; sort: ListSort<SortKey>; by: "status" | "type" }): ListQuery[] {
  const { show, type } = at;
  if (view === "table") return [listQuery({ list: "table", show, type, sort: at.sort })];
  if (view === "tree" || view === "front") return [listQuery({ list: "index", show, type })];
  if (view === "tags") return [listQuery({ list: "tags", show, type })];
  if (view === "timeline") return [listQuery({ list: "rows", show, type }), listQuery({ list: "rows", group: "overdue", show, type })];
  if (view === "board") return (at.by === "type" ? (["sop", "technical", "policy", "knowledge"] as const) : (["draft", "published", "overdue"] as const)).map((group) => listQuery({ list: "rows", group, show, type }));
  return [listQuery({ list: "cards", show, type })];
}
