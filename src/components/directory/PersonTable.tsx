"use client";

// The Directory's Table view: the columns this person chose, sortable (1.29.12, out of DirectoryClient).

import Link from "next/link";
import type { DirectoryField, DirectoryPerson } from "@/lib/directory";
import { cellValue, columnLabel, rawValue } from "@/lib/directory-display";
import { FieldChips } from "@/components/TagBadges";
import { Table, Th, Td, TABLE_HEAD_ROW, TR } from "@/components/Table";
import type { PresenceMap } from "./Presence";
import { Avatar, Star } from "./people";

export function PersonTable({
  people,
  fields,
  columns,
  sort,
  onSort,
  openId,
  presence,
  labels,
}: {
  people: DirectoryPerson[];
  fields: DirectoryField[];
  columns: string[];
  sort: { key: string; dir: 1 | -1 };
  onSort: (key: string) => void;
  openId: number | null;
  presence: PresenceMap;
  labels: Map<number, string>;
}) {
  const cell = (p: DirectoryPerson, key: string) => {
    if (key === "name") {
      const label = labels.get(p.id);
      return (
        <Link href={`/directory/${p.id}`} prefetch={false} data-person-link="" aria-current={openId === p.id || undefined} className="flex items-center gap-2 font-medium text-slate-900 hover:text-compass-700">
          <Avatar p={p} size={10} presence={presence[p.id]} />
          <span>{p.name}{label && <span className="block text-xs font-normal text-slate-500">{label}</span>}</span>
        </Link>
      );
    }
    const f = fields.find((x) => x.key === key);
    const value = cellValue(p, key, fields);
    let body: React.ReactNode;
    if (key === "email" && p.email) {
      body = <a href={`mailto:${p.email}`} className="text-compass-600 hover:underline">{p.email}</a>;
    } else if ((key === "phone" || key === "mobile" || f?.display === "phone") && value) {
      body = <a href={`tel:${value}`} className="text-slate-600 hover:underline">{value}</a>;
    } else if (f?.kind === "people" || key === "assists" || key.endsWith(":in")) {
      const refs = key === "assists" ? p.linked_by.assistant ?? [] : key.endsWith(":in") ? p.linked_by[key.slice(0, -3)] ?? [] : p.links[key] ?? [];
      body = refs.length ? (
        <span className="text-slate-600">
          {refs.map((r, i) => (
            <span key={r.id}>
              <Link href={`/directory/${r.id}`} prefetch={false} className="hover:text-compass-700 hover:underline">{r.name}</Link>
              {i < refs.length - 1 ? ", " : ""}
            </span>
          ))}
        </span>
      ) : null;
    } else if (f?.display === "tag" && value) {
      body = <FieldChips field={f} value={rawValue(p, key)} />;
    } else {
      body = <span className="text-slate-600">{value}</span>;
    }
    // Fields that ride along under another column ("Legal group" beneath
    // Department), only when the field is not a column of its own.
    const riders = fields.filter((x) => x.show_with === key && !columns.includes(x.key) && rawValue(p, x.key));
    if (riders.length === 0) return body;
    return (
      <div className="space-y-1">
        {body}
        {riders.map((r) => <FieldChips key={r.key} field={r} value={rawValue(p, r.key)} />)}
      </div>
    );
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-surface shadow-xs">
      <Table scroll>
        <thead className={TABLE_HEAD_ROW}>
          <tr>
            <Th fit aria-label="Favorite" />
            {columns.map((c) => (
              <Th key={c} sort={{ key: c, by: sort.key, dir: sort.dir === 1 ? "asc" : "desc", onSort }}>
                {columnLabel(c, fields)}
              </Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.id} className={`${TR} ${openId === p.id ? "bg-compass-50" : p.pin_order != null ? "bg-compass-50/30" : ""}`.trim()}>
              <Td fit><Star p={p} /></Td>
              {columns.map((c) => <Td key={c} className="align-top">{cell(p, c)}</Td>)}
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
