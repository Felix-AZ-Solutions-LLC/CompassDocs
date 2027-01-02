import { House, ShieldOff } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { isPermissionKey, permission } from "@/lib/permissions";
import { PageContainer } from "@/components/PageWidth";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/form";

export const dynamic = "force-dynamic";
export const metadata = { title: "No access" };

// 1.44.6: where the page guards (lib/auth noAccess) send someone a page is not for. ?needs= is the permission it asks
// for; only a name from the product's own list is ever shown.
export default async function NoAccessPage({ searchParams }: { searchParams: Promise<{ needs?: string | string[] }> }) {
  await requireUser();
  const { needs } = await searchParams;
  const missing = typeof needs === "string" && isPermissionKey(needs) ? permission(needs).label : null;
  return (
    <PageContainer>
      <PageHeader icon={<ShieldOff />} title="No access" subtitle="The page you opened isn't for your account." />
      <EmptyState
        icon={<ShieldOff />}
        title="You don't have permission to open that page"
        body={`${missing ? `It needs the permission “${missing}”. ` : ""}Ask an administrator if you need it.`}
        action={{ href: "/", label: "Back to dashboard", icon: <House /> }}
      />
    </PageContainer>
  );
}
