import { GraduationCap } from "lucide-react";
import { PageContainer } from "@/components/PageWidth";
import { PageHeader } from "@/components/PageHeader";

/** Where Training would be, in a workspace whose license doesn't have it. */
export function TrainingUnlicensed() {
  return (
    <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
      Training requires a license with the <code className="text-xs">training</code> entitlement.
    </p>
  );
}

/**
 * The same as a page of its own: /training, and every page inside it that
 * isn't under the program's header. It is the answer to every address, before
 * anything is looked up, so it never says whether a record is there.
 */
export function TrainingUnlicensedPage() {
  return (
    <PageContainer>
      <PageHeader icon={<GraduationCap />} title="Training" subtitle="Decks people work through, with a confirmation recorded at the end." className="mb-5" />
      <TrainingUnlicensed />
    </PageContainer>
  );
}
