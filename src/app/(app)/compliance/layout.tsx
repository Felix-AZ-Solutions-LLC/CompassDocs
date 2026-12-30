import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { canAccessSection } from "@/lib/section-access";
import { userHolds } from "@/lib/access";
import { PageContainer } from "@/components/PageWidth";
import { PageHeader } from "@/components/PageHeader";
import { EnterpriseBadge } from "@/components/Chip";
import { ComplianceSubNav } from "./ComplianceSubNav";

export const dynamic = "force-dynamic";

// Running read confirmations (B4, 1.12.0): one header and one row of pages
// (compliance.program_read, each page answering notFound() without it, as
// /training/person does; Evidence and Settings by their own keys). What a
// person has to confirm themselves is in My to-dos, and a lead's people are
// under My team there (1.29.10); their old addresses pass through here on
// the way, so someone without the section sees the header without the row.

export default async function ComplianceLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const section = await canAccessSection(user, "compliance");
  const settings = section && (await userHolds(user, "compliance.program_manage", { legacyMin: "admin" }));
  // Evidence (F2, 1.14.0): compliance.export opens the snapshots and the audit package.
  const evidence = section && (await userHolds(user, "compliance.export", { legacyMin: "admin" }));
  return (
    <PageContainer>
      <PageHeader
        icon={<ShieldCheck />}
        title={
          <>
            Compliance <EnterpriseBadge />
          </>
        }
        subtitle={
          section
            ? "Read-confirmation progress across every policy: who has confirmed what, and who still owes a confirmation."
            : "The policies you are asked to read and confirm, and where you stand on each."
        }
        className="mb-5"
      />
      {section && <ComplianceSubNav evidence={evidence} settings={settings} />}
      {children}
    </PageContainer>
  );
}
