// What the page needs to know about a rendered text, put on its elements
// after the sanitizer, so the marks are ours and never the author's (1.36.0):
//
//   table[data-rows]   how many rows it has (the filter box shows from ten)
//   th[data-col]       its column, in a table that can be sorted
//   tr[data-row]       the row's place as written, so sorting can go back to it
//   img[data-linked]   a picture inside a link: a click follows the link, and
//                      does not open the picture
//
// A borderless table (a newsletter's layout grid) and one whose heading cells
// span columns get no marks: neither is a list of rows.

const is = (node: any, tag: string) => node?.type === "element" && node.tagName === tag;
const parts = (node: any, tag: string): any[] => (node?.children ?? []).filter((c: any) => is(c, tag));

function markTable(table: any): void {
  const classes = table.properties?.className;
  if (Array.isArray(classes) && classes.includes("nl-borderless")) return;
  const heads = parts(table, "thead").flatMap((h) => parts(h, "tr"));
  const cells = heads.length === 1 ? parts(heads[0], "th") : [];
  const rows = parts(table, "tbody").flatMap((b) => parts(b, "tr"));
  const spans = (c: any) => Number(c.properties?.colSpan ?? 1) > 1 || Number(c.properties?.rowSpan ?? 1) > 1;
  table.properties = { ...table.properties, dataRows: rows.length };
  if (parts(table, "tbody").length !== 1 || rows.length < 2 || cells.some(spans) || rows.some((r) => parts(r, "td").some(spans))) return;
  cells.forEach((c, i) => (c.properties = { ...c.properties, dataCol: i }));
  rows.forEach((r, i) => (r.properties = { ...r.properties, dataRow: i }));
}

export function rehypeReadingMarks() {
  const walk = (node: any, linked: boolean) => {
    for (const child of node?.children ?? []) {
      if (child?.type !== "element") continue;
      if (child.tagName === "table") markTable(child);
      if (linked && child.tagName === "img") child.properties = { ...child.properties, dataLinked: true };
      walk(child, linked || child.tagName === "a");
    }
  };
  return (tree: any) => walk(tree, false);
}
