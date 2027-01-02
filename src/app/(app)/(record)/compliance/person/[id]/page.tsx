import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ClipboardCheck, Download } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { featureEnabled } from "@/lib/ee";
import { userHolds } from "@/lib/access";
import { userPolicyTranscript } from "@/lib/db";
import type { PolicyTranscript } from "@/lib/db";
import type { SessionUser } from "@/lib/types";
import { currentVersion } from "@/lib/version";
import { buttonClass } from "@/components/Button";
import { chipClass } from "@/components/Chip";
import { LicenseGate } from "@/components/LicenseGate";
import { PageContainer } from "@/components/PageWidth";
import { PageHeader } from "@/components/PageHeader";
import { PrintButton } from "@/components/PrintButton";
import { PersonRecord, type RecordAbilities } from "@/components/compliance/PersonRecord";

export const dynamic = "force-dynamic";

// The per-person compliance record (F3, 1.14.0): /compliance/person/{id},
// and /compliance/person/me for the viewer's own. One page for the auditor
// ("show me everything Ana Ruiz has confirmed, when, which version, why she
// is exempt from X and whether she was told"), the manager printing a
// leaver's record, the lead checking a member, and the reader looking at
// their own receipt.
//
// It sits in its own route group, (record), so it keeps the app shell but
// not the Compliance section's header and tab row: the record is a sub-page
// with its own title, back link and actions, as /training/person is.
//
// Who may open it is the four-way rule in lib/db userPolicyTranscript (the
// person, the Compliance section, a lead within their readable spaces, a
// space roster reader within theirs), and everyone else, like an unknown
// id, gets the shell's not-found page. The filter runs in SQL, so a lead's
// page never carries a private-space title or IP, only a count.

//
// Without the license every id gets the section's own gate, before anything
// is looked up: it says nothing about who is there.

const loadRecord = cache(async (idParam: string): Promise<{ user: SessionUser; licensed: boolean; transcript: PolicyTranscript | null }> => {
  const user = await requireUser();
  const licensed = await featureEnabled("policy_ack");
  const userId = idParam === "me" ? user.id : Number(idParam);
  if (!licensed || !Number.isInteger(userId) || userId <= 0) return { user, licensed, transcript: null };
  return { user, licensed, transcript: await userPolicyTranscript(userId, user) };
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const { transcript } = await loadRecord(id);
  return { title: transcript ? `Compliance record · ${transcript.person.name || transcript.person.username}` : "Compliance record" };
}

/**
 * What the Actions section may do: the programme right for the section
 * itself, Remind included (it goes through the bulk route, whose guard is
 * the same right); the erasure right (user.delete, with the programme
 * right) on someone else's record, as the Users page gates it.
 */
async function abilities(user: SessionUser, personId: number): Promise<RecordAbilities> {
  const manage = await userHolds(user, "compliance.program_manage", { legacyMin: "admin" });
  if (!manage) return { manage: false, anonymise: false };
  const { grantsFor, admits, legacyAuthzEnforcement } = await import("@/lib/authz");
  const grants = await grantsFor(user.id);
  const anonymise = personId !== user.id && (legacyAuthzEnforcement() || admits(grants, "user.delete"));
  return { manage, anonymise };
}

/** The back link: where this viewer came from, by the kind of viewer the rule admitted. */
function backFor(kind: PolicyTranscript["viewer_kind"]): { href: string; label: string } {
  switch (kind) {
    case "self":
      return { href: "/todo", label: "My to-dos" };
    case "program":
      return { href: "/compliance/people", label: "People" };
    case "lead":
      return { href: "/todo/team?kind=policies", label: "My team" };
    default:
      return { href: "/todo", label: "My to-dos" };
  }
}

export default async function CompliancePersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, licensed, transcript } = await loadRecord(id);
  if (!licensed) {
    return (
      <PageContainer>
        <PageHeader icon={<ClipboardCheck />} title="Compliance record" subtitle="What a person was asked to confirm, and the evidence that they did." className="mb-5" />
        <LicenseGate feature="Read confirmation" entitlement="policy_ack" canManage={await userHolds(user, "workspace.settings_read", { legacyMin: "admin" })} />
      </PageContainer>
    );
  }
  if (!transcript) notFound();
  const { person } = transcript;
  const can = await abilities(user, person.id);
  const name = person.name || person.username;

  return (
    <PageContainer>
      <PageHeader
        icon={<ClipboardCheck />}
        title={
          <>
            Compliance record - {name}
            {person.status === "disabled" && <span className={chipClass("neutral", "sm", "ml-2 align-middle")}>Disabled</span>}
          </>
        }
        subtitle={<>@{person.username} · every policy this person must confirm, with the evidence and prior cycles.</>}
        back={backFor(transcript.viewer_kind)}
        actions={
          <div className="flex items-center gap-2 print:hidden">
            <a href={`/api/admin/compliance/people/${person.id}?format=csv`} className={buttonClass("secondary")}>
              <Download className="h-4 w-4" aria-hidden /> CSV
            </a>
            <PrintButton compact />
          </div>
        }
        className="mb-5"
      />
      <PersonRecord
        transcript={transcript}
        can={can}
        viewerName={user.name || user.username}
        version={currentVersion()}
        generatedAt={new Date().toISOString()}
      />
    </PageContainer>
  );
}
