import { notFound } from "next/navigation";

import { PageContainer } from "@/components/PageWidth";
import { GraduationCap } from "lucide-react";
import { BackLink } from "@/components/BackLink";
import { requireUser } from "@/lib/auth";
import { canAccessSection } from "@/lib/section-access";
import { featureEnabled } from "@/lib/ee";
import { TrainingUnlicensedPage } from "@/components/training/TrainingUnlicensed";
import { getTrainingAssignment } from "@/lib/db";
import { getAppSettings } from "@/lib/settings-store";
import { formatDate, settingsForUser } from "@/lib/format";
import { PrintButton } from "@/components/PrintButton";

export const dynamic = "force-dynamic";
export const metadata = { title: "Certificate" };

// Printable certificate for a real completion (waived records don't earn
// one). Visible to the person who completed it and to training managers.

export default async function TrainingCertificatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  if (!(await featureEnabled("training"))) return <TrainingUnlicensedPage />;
  const { id } = await params;
  const a = await getTrainingAssignment(Number(id));
  if (!a || !a.completed_at || a.source === "waived") notFound();
  if (a.user_id !== user.id && !(await canAccessSection(user, "training"))) notFound();
  const settings = await getAppSettings();

  return (
    <PageContainer>
      <div className="mb-6 flex items-center justify-between print:hidden">
        {a.user_id === user.id ? <BackLink href="/todo/done" label="My to-dos" className="" /> : <BackLink href="/training/decks" label="Decks" className="" />}
        <PrintButton compact />
      </div>

      <div className="mx-auto max-w-3xl rounded-2xl border-2 border-compass-200 bg-surface p-10 text-center shadow-xs print:border print:shadow-none">
        <div className="flex items-center justify-center gap-2 text-sm font-semibold uppercase tracking-widest text-compass-600">
          <GraduationCap className="h-5 w-5" /> Certificate of completion
        </div>
        <div className="mt-2 text-xs text-slate-500">{settings.company_name}</div>

        <p className="mt-8 text-sm text-slate-500">This certifies that</p>
        <div className="mt-1 text-3xl font-bold tracking-tight text-slate-900">{a.user_name}</div>
        <p className="mt-6 text-sm text-slate-500">completed the training</p>
        <div className="mt-1 text-xl font-semibold text-slate-800">{a.title}</div>

        <div className="mx-auto mt-8 grid max-w-md grid-cols-2 gap-x-8 gap-y-2 border-t border-slate-100 pt-6 text-sm">
          <div className="text-right text-slate-500">Completed</div>
          <div className="text-left font-medium text-slate-700">
            {formatDate(a.completed_at, settingsForUser(settings, user))}
          </div>
          {a.quiz_total ? (
            <>
              <div className="text-right text-slate-500">Quiz score</div>
              <div className="text-left font-medium text-slate-700">
                {a.quiz_score}/{a.quiz_total} (
                {Math.round(((a.quiz_score ?? 0) / a.quiz_total) * 100)}%)
              </div>
            </>
          ) : null}
          {a.signed_name ? (
            <>
              <div className="text-right text-slate-500">Signed</div>
              <div className="text-left font-medium text-slate-700">{a.signed_name}</div>
            </>
          ) : null}
          <div className="text-right text-slate-500">Record</div>
          <div className="text-left font-medium text-slate-700">
            Assignment #{a.assignment_id}
            {typeof a.confirmed_version === "number" ? ` · doc version ${a.confirmed_version}` : ""}
          </div>
          {a.content_sha256 ? (
            <>
              <div className="text-right text-slate-500">Content SHA-256</div>
              <div className="break-all text-left font-mono text-2xs text-slate-500">
                {a.content_sha256}
              </div>
            </>
          ) : null}
        </div>

        <p className="mt-8 text-xs text-slate-500">
          Issued by CompassDocs training records · {settings.company_name}
        </p>
      </div>
    </PageContainer>
  );
}
