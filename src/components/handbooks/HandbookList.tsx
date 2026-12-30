"use client";

// The handbooks list (1.18.0, mock-up 4-list): every handbook this person
// can read, and the drafts they can edit, in one table — the name with its
// count ("8 policies", "3 policies and 2 SOPs"), the owner, the status chip, the whole-handbook confirmation
// progress (with the Read confirmation licence: the share of the audience
// holding a confirmation of the current contents, and how many people that
// audience is) and the row's actions (Edit for an editor, Print, and
// Duplicate… under More). Since 1.29.9 the bar opens the names behind it for
// whoever may see them (`people`), a lead gets the bar of their own people,
// and a handbook that asks nobody says so instead of showing an empty bar. The one
// primary create action, New handbook, sits in the header for whoever may
// create one (STYLEGUIDE §Vocabulary).

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, Copy, Pencil, Plus, Printer } from "lucide-react";
import { Button, iconButtonClass } from "@/components/Button";
import { Card } from "@/components/Card";
import { Chip } from "@/components/Chip";
import { EmptyState } from "@/components/form";
import { MoreMenu } from "@/components/MoreMenu";
import { PageHeader } from "@/components/PageHeader";
import { TABLE_HEAD_ROW, TR, Table, Td, Th } from "@/components/Table";
import type { HandbookSummary } from "@/lib/handbooks";
import { handbookItemsLabel, peopleLabel } from "@/lib/handbook-shared";
import { duplicateHandbook } from "./duplicate";
import { HandbookPeopleDialog } from "./HandbookPeopleDialog";

export const HANDBOOKS_SUBTITLE = "Policies and SOPs brought together for people to read, print and confirm as one.";

/** Where a row's title goes: the reader once published, the editor for a draft its editor opens. */
function rowHref(h: HandbookSummary): string {
  return h.status === "draft" && h.can_edit ? `/handbooks/${h.id}/edit` : `/handbooks/${h.id}`;
}

export function HandbookList({
  rows,
  canCreate,
  showProgress,
}: {
  rows: HandbookSummary[];
  canCreate: boolean;
  /** policy_ack is licensed: the Confirmation column exists. */
  showProgress: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<HandbookSummary | null>(null);

  async function duplicate(h: HandbookSummary) {
    const id = await duplicateHandbook(h);
    if (id !== null) router.push(`/handbooks/${id}/edit`);
  }

  return (
    <>
      <PageHeader
        icon={<BookOpen />}
        title="Handbooks"
        subtitle={HANDBOOKS_SUBTITLE}
        actions={
          canCreate ? (
            <Button href="/handbooks/new" icon={<Plus />}>
              New handbook
            </Button>
          ) : null
        }
      />

      {rows.length === 0 ? (
        // No action of its own: New handbook in the header is the page's one
        // primary, right above this card.
        <EmptyState
          icon={<BookOpen />}
          title="No handbooks yet"
          body={
            canCreate
              ? "Bring published policies and SOPs from any space together, in order, for people to read, print and confirm as one."
              : "When a handbook is shared with you, it appears here."
          }
        />
      ) : (
        <Card padding="none">
          <Table scroll>
            <thead className={TABLE_HEAD_ROW}>
              <tr>
                <Th>Handbook</Th>
                <Th className="hidden sm:table-cell">Owner</Th>
                <Th fit className="hidden sm:table-cell">
                  Status
                </Th>
                {showProgress && <Th className="hidden w-56 md:table-cell">Confirmation</Th>}
                <Th fit align="right">
                  <span className="max-sm:sr-only">{rows.some((r) => r.can_edit) ? "Actions" : "Print"}</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((h) => (
                <tr key={h.id} className={TR}>
                  <Td>
                    <Link href={rowHref(h)} className="block font-semibold [overflow-wrap:anywhere] text-slate-900 hover:text-compass-700">
                      {h.title}
                    </Link>
                    <span className="text-xs text-slate-500">{handbookItemsLabel(h.item_types)}</span>
                    {/* On a phone the other columns fold into this line. */}
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 sm:hidden">
                      <Chip size="sm" tone={h.status === "published" ? "ok" : "neutral"}>
                        {h.status === "published" ? "Published" : "Draft"}
                      </Chip>
                      <OwnerLabel h={h} />
                      {showProgress && <PhoneProgress h={h} onOpen={() => setOpen(h)} />}
                    </span>
                  </Td>
                  <Td className="hidden text-slate-600 sm:table-cell">
                    <OwnerLabel h={h} />
                  </Td>
                  <Td fit className="hidden sm:table-cell">
                    <Chip tone={h.status === "published" ? "ok" : "neutral"}>{h.status === "published" ? "Published" : "Draft"}</Chip>
                  </Td>
                  {showProgress && (
                    <Td className="hidden md:table-cell">
                      <Progress h={h} onOpen={() => setOpen(h)} />
                    </Td>
                  )}
                  <Td fit align="right">
                    <span className="inline-flex items-center gap-1">
                      {h.can_edit && (
                        <Link href={`/handbooks/${h.id}/edit`} data-tt="Edit handbook" aria-label={`Edit ${h.title}`} className={iconButtonClass("quiet", "sm")}>
                          <Pencil aria-hidden />
                        </Link>
                      )}
                      <Link
                        href={`/handbooks/${h.id}/print?print=1`}
                        // Short: the table card clips a long bubble (§Tooltips).
                        data-tt="Print"
                        aria-label={`Print ${h.title}`}
                        className={iconButtonClass("quiet", "sm")}
                      >
                        <Printer aria-hidden />
                      </Link>
                      {h.can_edit && <MoreMenu name={h.title} items={[{ key: "duplicate", label: "Duplicate…", icon: <Copy />, onClick: () => void duplicate(h) }]} />}
                    </span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
      <HandbookPeopleDialog handbook={open} onClose={() => setOpen(null)} />
    </>
  );
}

function OwnerLabel({ h }: { h: HandbookSummary }) {
  if (h.space_id === null) return <>{h.owner_label}</>;
  return (
    <span>
      {h.space_icon && <span aria-hidden>{h.space_icon} </span>}
      {h.space_name} space
    </span>
  );
}

/** What the column says when there is no share to show; "" when there is one. */
function noShare(h: HandbookSummary): string {
  if (!h.confirm_whole) return "No confirmation asked";
  if (h.status === "draft") return "Asks once it is published";
  // Asked, but whose confirmations is not this reader's to see.
  return h.progress || h.team_progress ? "" : "Asks its readers to confirm";
}

const NAMES = "Who still has to confirm";

/** "64% confirmed · 412 people" over a bar, the button to the names for whoever may see them; words alone when it asks nobody. */
function Progress({ h, onOpen }: { h: HandbookSummary; onOpen: () => void }) {
  const none = noShare(h);
  if (none) return <span className="text-xs text-slate-500">{none}</span>;
  const p = (h.progress ?? h.team_progress)!;
  const pct = Math.max(0, Math.min(100, Math.round(p.pct)));
  const whose = h.progress ? peopleLabel(p.audience) : `${p.audience.toLocaleString("en-US")} in your groups`;
  const bar = (
    <>
      <span className="flex justify-between gap-3 text-xs text-slate-600">
        <span>{pct}% confirmed</span>
        <span>{whose}</span>
      </span>
      <span role="img" aria-label={`${p.confirmed} of ${whose}`} className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-slate-100">
        {pct > 0 && <span className={pct === 100 ? "bg-emerald-500" : "bg-compass-600"} style={{ width: `${pct}%` }} />}
      </span>
    </>
  );
  if (!h.people) return <div>{bar}</div>;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`${NAMES} ${h.title}: ${pct}% confirmed, ${p.confirmed} of ${whose}`}
      className="-mx-2 -my-1.5 block w-[calc(100%+1rem)] rounded-md px-2 py-1.5 text-left hover:bg-slate-100"
    >
      {bar}
    </button>
  );
}

function PhoneProgress({ h, onOpen }: { h: HandbookSummary; onOpen: () => void }) {
  const none = noShare(h);
  if (none) return <span>{none}</span>;
  const label = `${Math.round((h.progress ?? h.team_progress)!.pct)}% confirmed`;
  if (!h.people) return <span>{label}</span>;
  return (
    <button type="button" onClick={onOpen} aria-haspopup="dialog" className="font-medium text-compass-700 hover:underline">
      {label}
      <span className="sr-only">. {NAMES} {h.title}</span>
    </button>
  );
}
