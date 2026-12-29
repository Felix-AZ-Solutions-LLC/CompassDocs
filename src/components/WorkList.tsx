"use client";

// The table of /my-drafts and /due-for-review (1.29.2). The filter and the
// page are in the address and the server answers them (STYLEGUIDE §Lists
// keep their place).

import { useCallback, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SectionEmpty } from "./form";
import { ListFilter } from "./ListFilter";
import { Pager } from "./Pager";
import { Table, TABLE_HEAD_ROW, Td, Th, TR } from "./Table";
import { text, useListParam, whole } from "@/lib/use-list-state";

export interface WorkRow {
  id: number;
  title: string;
  href: string;
  space: string;
  when: string;
}

export function WorkList({ rows, total, page, pageSize, filterLabel, whenLabel }: { rows: WorkRow[]; /** Rows that match, across all pages. */ total: number; page: number; pageSize: number; filterLabel: string; whenLabel: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const go = useCallback((href: string) => start(() => router.replace(href, { scroll: false })), [router]);
  const [q, setQ] = useListParam("q", text(), { go, clears: ["page"] });
  const [, setPage] = useListParam("page", whole(), { go });
  const pager = total > pageSize && <Pager page={page} limit={pageSize} total={total} onPage={setPage} busy={busy} />;
  return (
    <div className="space-y-3">
      <ListFilter value={q} onChange={setQ} label={filterLabel} noun="documents" shown={total} total={total} placeholder="Filter by title or space…" />
      {pager}
      {rows.length === 0 ? (
        <SectionEmpty className="px-4 py-6">No documents match your filter.</SectionEmpty>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs">
          <Table scroll aria-busy={busy}>
            <thead className={TABLE_HEAD_ROW}>
              <tr>
                <Th>Document</Th>
                <Th>Space</Th>
                <Th fit>{whenLabel}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={TR}>
                  <Td>
                    <Link href={r.href} prefetch={false} className="font-medium text-slate-900 hover:text-compass-700">
                      {r.title}
                    </Link>
                  </Td>
                  <Td>{r.space}</Td>
                  <Td fit>{r.when}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
      {pager}
    </div>
  );
}
