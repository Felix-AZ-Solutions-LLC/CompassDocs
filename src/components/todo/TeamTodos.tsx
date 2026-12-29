"use client";

// My team (1.29.10): where the groups this person leads stand on their
// policies and their training, as one table per group. Each half comes from
// its own route (/api/compliance/team, /api/training/team), which decides
// what this viewer sees and whom they may remind; a half they may not open
// isn't asked for. A policy the viewer can't read is a count on the
// member's row, never a title.

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BellRing, CircleAlert, UsersRound } from "lucide-react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { chipClass, type ChipTone } from "@/components/Chip";
import { EmptyState, SectionEmpty } from "@/components/form";
import { Segmented, type SegmentedOption } from "@/components/Segmented";
import { LoadingRow } from "@/components/Spinner";
import { Table, TABLE_HEAD_ROW, TR, Td, Th } from "@/components/Table";
import { useFormatDate } from "@/components/SettingsProvider";
import { Tooltip } from "@/components/Tooltip";
import { ThroughHandbookTag } from "@/components/handbooks/ThroughHandbookTag";
import { useAction } from "@/lib/use-action";
import { oneOf, useListParam } from "@/lib/use-list-state";
import type { TeamViewRow } from "@/lib/team-access";
import type { TrainingTeamRow } from "@/lib/training-team";
import { KIND_ICON, KindSwitch, useKind } from "./kinds";
import { RemindOverdue } from "./RemindOverdue";

type Kind = "policy" | "training";
type Standing = "done" | "open" | "overdue" | "left_out";
type Show = "all" | "open" | "overdue";

interface Row {
  key: string;
  kind: Kind;
  group_id: number;
  user_id: number;
  user_name: string;
  username: string;
  assignment_id: number;
  title: string;
  href: string | null;
  standing: Standing;
  status: string;
  due_at: string | null;
  reminded_at: string | null;
  may_remind: boolean;
  through: { title: string | null; asked: boolean } | null;
}

interface Member {
  user_id: number;
  name: string;
  username: string;
  /** Policies this viewer can't read. */
  hidden: number;
}

const SHOW: SegmentedOption<Show>[] = [
  { value: "all", label: "Everyone" },
  { value: "open", label: "Not done" },
  { value: "overdue", label: "Overdue" },
];
const TONE: Record<Standing, ChipTone> = { done: "ok", open: "warn", overdue: "error", left_out: "neutral" };
const CANNOT_REMIND_TIP = "Only the group's lead or a program manager can remind";
const LOAD_FAILED = "Couldn't load your team.";
const URL_OF: Record<Kind, string> = { policy: "/api/compliance/team", training: "/api/training/team" };

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function policyRow(r: TeamViewRow): Row | null {
  if (r.assignment_id == null || !r.title) return null;
  const standing: Standing = r.status === "confirmed" ? "done" : r.status === "overdue" ? "overdue" : r.status === "exempt" ? "left_out" : "open";
  return {
    key: `p${r.assignment_id}`,
    kind: "policy",
    group_id: r.group_id,
    user_id: r.user_id,
    user_name: r.user_name,
    username: r.username,
    assignment_id: r.assignment_id,
    title: r.title,
    href: `/doc/${r.document_id}`,
    standing,
    status: { done: "Confirmed", overdue: "Overdue", left_out: "Exempt", open: "To confirm" }[standing],
    due_at: standing === "left_out" ? null : r.due_at,
    reminded_at: r.reminded_at,
    may_remind: r.may_remind,
    through: { title: r.via_handbook_title, asked: r.asked_through_handbook },
  };
}

function trainingRow(r: TrainingTeamRow): Row | null {
  if (r.assignment_id == null || !r.deck) return null;
  const late = !r.completed_at && r.due_at !== null && new Date(r.due_at).getTime() < Date.now();
  const standing: Standing = r.completed_at ? (r.source === "waived" ? "left_out" : "done") : late ? "overdue" : "open";
  return {
    key: `t${r.assignment_id}`,
    kind: "training",
    group_id: r.group_id,
    user_id: r.user_id,
    user_name: r.name,
    username: r.username,
    assignment_id: r.assignment_id,
    title: r.deck,
    // A deck opens for the person it is assigned to, not for their lead.
    href: null,
    standing,
    status: standing === "open" ? (r.last_slide > 0 ? "Started" : "Not started") : { done: "Completed", overdue: "Overdue", left_out: "Waived" }[standing],
    due_at: r.due_at,
    reminded_at: r.reminded_at,
    may_remind: r.may_remind,
    through: null,
  };
}

interface Loaded {
  groups: { id: number; name: string }[];
  rows: Row[];
  members: Map<number, Map<number, Member>>;
}

function merge(policy: { groups: { id: number; name: string }[]; rows: TeamViewRow[] } | null, training: { groups: { id: number; name: string }[]; rows: TrainingTeamRow[] } | null): Loaded {
  const groups = new Map<number, string>();
  const members: Loaded["members"] = new Map();
  const see = (group: number, m: Member) => {
    const of = members.get(group) ?? new Map<number, Member>();
    const had = of.get(m.user_id);
    of.set(m.user_id, { ...m, hidden: Math.max(m.hidden, had?.hidden ?? 0) });
    members.set(group, of);
  };
  for (const g of [...(policy?.groups ?? []), ...(training?.groups ?? [])]) groups.set(g.id, g.name);
  for (const r of policy?.rows ?? []) see(r.group_id, { user_id: r.user_id, name: r.user_name, username: r.username, hidden: r.hidden_count });
  for (const r of training?.rows ?? []) see(r.group_id, { user_id: r.user_id, name: r.name, username: r.username, hidden: 0 });
  const rows = [...(policy?.rows ?? []).map(policyRow), ...(training?.rows ?? []).map(trainingRow)].filter((r): r is Row => r !== null);
  return { groups: [...groups].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)), rows, members };
}

export function TeamTodos({ policy, training, leads }: { policy: boolean; training: boolean; leads: { policy: boolean; training: boolean } }) {
  const { run, isBusy } = useAction();
  const kinds: Kind[] = [...(policy ? (["policy"] as const) : []), ...(training ? (["training"] as const) : [])];
  const { kind, choice, choose } = useKind(kinds);
  const [show, setShow] = useListParam("show", oneOf<Show>(["all", "open", "overdue"], "all"));
  const [data, setData] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    const get = async (on: boolean, k: Kind) => {
      if (!on) return null;
      const res = await fetch(URL_OF[k]);
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d?.error || LOAD_FAILED);
      return d;
    };
    try {
      const [p, t] = await Promise.all([get(policy, "policy"), get(training, "training")]);
      setData(merge(p, t));
      setLoadError("");
    } catch (e) {
      setLoadError(e instanceof Error && e.message ? e.message : LOAD_FAILED);
    }
  }, [policy, training]);
  useEffect(() => {
    void load();
  }, [load]);

  const byGroup = useMemo(() => {
    const m = new Map<number, Row[]>();
    for (const r of data?.rows ?? []) if (!kind || r.kind === kind) m.set(r.group_id, [...(m.get(r.group_id) ?? []), r]);
    return m;
  }, [data, kind]);

  async function remind(r: Row) {
    const ok = await run(
      `remind-${r.key}`,
      () => fetch(URL_OF[r.kind], { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assignment_id: r.assignment_id }) }),
      { fallback: "Couldn't send the reminder.", ok: `${r.user_name} gets a reminder about "${r.title}".`, refresh: false }
    );
    if (ok) await load();
  }

  if (!data) {
    if (!loadError) return <LoadingRow className="py-10" />;
    return <EmptyState icon={<CircleAlert />} title="Couldn't load your team" body={loadError} action={{ onClick: () => void load(), label: "Try again" }} />;
  }
  if (data.groups.length === 0) {
    return (
      <EmptyState
        icon={<UsersRound />}
        title="You don't lead any groups yet."
        body="Group leads see where their people stand on policies and training, and get a weekly summary by email."
      />
    );
  }
  const remindKinds = kinds.filter((k) => leads[k] && (!kind || k === kind));
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        <KindSwitch kinds={kinds} choice={choice} choose={choose} />
        <Segmented label="Whose" size="sm" options={SHOW} value={show} onChange={setShow} />
        <div className="sm:ml-auto">
          <RemindOverdue kinds={remindKinds} scope="team" size="sm" onSent={() => void load()} />
        </div>
      </div>
      <div className="space-y-5">
        {data.groups.map((g) => (
          <GroupCard
            key={g.id}
            name={g.name}
            rows={byGroup.get(g.id) ?? []}
            members={data.members.get(g.id) ?? new Map()}
            show={show}
            hidden={kind !== "training"}
            records={policy}
            busy={(r) => isBusy(`remind-${r.key}`)}
            onRemind={(r) => void remind(r)}
          />
        ))}
      </div>
    </>
  );
}

function GroupCard({
  name,
  rows,
  members,
  show,
  hidden,
  records,
  busy,
  onRemind,
}: {
  name: string;
  rows: Row[];
  members: Map<number, Member>;
  show: Show;
  /** Say how many policies the viewer can't read (not while only training shows). */
  hidden: boolean;
  /** The person's compliance record opens for this viewer. */
  records: boolean;
  busy: (r: Row) => boolean;
  onRemind: (r: Row) => void;
}) {
  const fmt = useFormatDate();
  const waiting = rows.filter((r) => r.standing === "open" || r.standing === "overdue");
  const late = rows.filter((r) => r.standing === "overdue").length;
  const people = [...members.values()]
    .sort((a, b) => a.name.localeCompare(b.name) || a.user_id - b.user_id)
    .map((m) => ({ m, rows: (show === "all" ? rows : show === "open" ? waiting : rows.filter((r) => r.standing === "overdue")).filter((r) => r.user_id === m.user_id) }))
    // Someone with nothing assigned still stands in the full list.
    .filter((p) => show === "all" || p.rows.length > 0);

  return (
    <Card
      padding="none"
      title={name}
      description={`${count(members.size, "member", "members")} · ${rows.filter((r) => r.standing === "done").length} done · ${waiting.length} not done`}
      actions={
        late > 0 ? (
          <span className={chipClass("error")}>
            <CircleAlert className="h-3 w-3" aria-hidden /> {late} overdue
          </span>
        ) : undefined
      }
    >
      {people.length === 0 ? (
        <SectionEmpty className="px-4 py-4">{members.size === 0 ? "No members in this group yet." : show === "overdue" ? "Nobody is overdue." : "Everyone is up to date."}</SectionEmpty>
      ) : (
        <Table scroll minWidth="40rem">
          <thead className={TABLE_HEAD_ROW}>
            <tr>
              <Th>Person</Th>
              <Th>What</Th>
              <Th fit>Status</Th>
              <Th fit>Due</Th>
              <Th fit className="print:hidden">
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {people.map(({ m, rows: mine }) => {
              const unseen = hidden && m.hidden > 0 ? `${count(m.hidden, "policy", "policies")} you can't view` : "";
              const person = (
                <>
                  {records ? (
                    <Link href={`/compliance/person/${m.user_id}`} className="font-medium text-slate-800 hover:text-compass-700">
                      {m.name}
                    </Link>
                  ) : (
                    <span className="font-medium text-slate-800">{m.name}</span>
                  )}
                  <span className="block text-xs text-slate-500">@{m.username}</span>
                </>
              );
              if (!mine.length) {
                return (
                  <tr key={m.user_id} className={TR}>
                    <Td>{person}</Td>
                    <Td colSpan={4}>
                      <SectionEmpty>{unseen || "Nothing assigned"}</SectionEmpty>
                    </Td>
                  </tr>
                );
              }
              return mine.map((r, i) => {
                const Icon = KIND_ICON[r.kind];
                const waits = r.standing === "open" || r.standing === "overdue";
                return (
                  <tr key={r.key} className={TR}>
                    <Td>
                      {person}
                      {r.through && <ThroughHandbookTag title={r.through.title} asked={r.through.asked} />}
                      {i === 0 && unseen && <span className="block text-xs text-slate-500">and {unseen}</span>}
                    </Td>
                    <Td>
                      <span className="flex items-start gap-1.5">
                        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                        <span className="min-w-0">
                          <span className="sr-only">{r.kind === "policy" ? "Policy: " : "Training: "}</span>
                          {r.href ? (
                            <Link href={r.href} className="font-medium text-slate-800 hover:text-compass-700">
                              {r.title}
                            </Link>
                          ) : (
                            <span className="font-medium text-slate-800">{r.title}</span>
                          )}
                          {waits && r.reminded_at && <span className="block text-xs text-slate-500">last reminded {fmt.date(r.reminded_at)}</span>}
                        </span>
                      </span>
                    </Td>
                    <Td fit>
                      <span className={chipClass(TONE[r.standing])}>{r.status}</span>
                    </Td>
                    <Td fit className="text-slate-500">
                      {r.due_at ? fmt.due(r.due_at) : ""}
                    </Td>
                    <Td fit align="right" className="print:hidden">
                      {waits &&
                        (r.may_remind ? (
                          <Button size="sm" variant="secondary" icon={<BellRing />} busy={busy(r)} onClick={() => onRemind(r)} aria-label={`Remind ${r.user_name} about ${r.title}`} data-tt="Send a reminder now">
                            Remind
                          </Button>
                        ) : (
                          // Disabled, with the reason as the wrapper's tooltip and name (a disabled button takes no focus of its own).
                          <Tooltip label={CANNOT_REMIND_TIP}>
                            <Button size="sm" variant="secondary" icon={<BellRing />} disabled>
                              Remind
                            </Button>
                          </Tooltip>
                        ))}
                    </Td>
                  </tr>
                );
              });
            })}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
