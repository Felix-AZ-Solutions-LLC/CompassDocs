import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canAccessSection } from "@/lib/section-access";
import { settingsMetadata } from "@/lib/settings-sections";

export const metadata = settingsMetadata("/admin/compliance");
// Compliance moved to the main navigation (0.50): old links keep working.
// Whoever runs the program lands on it, anyone else on their own list.
export default async function MovedCompliance() {
  redirect((await canAccessSection(await requireUser(), "compliance")) ? "/compliance/overview" : "/compliance");
}
