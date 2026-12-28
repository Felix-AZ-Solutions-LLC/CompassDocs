// Above the dashboard's loading skeleton (loading.tsx) on purpose: on a page
// load, What's new (lib/whats-new) is decided before anything is sent, so
// the first visit after an update goes straight to it with no flash of the
// dashboard. The page asks for itself when the router brings someone here.

import { requireUser } from "@/lib/auth";
import { openWhatsNew } from "@/lib/whats-new";

export default async function HomeLayout({ children }: { children: React.ReactNode }) {
  await openWhatsNew(await requireUser(), "app", "load");
  return children;
}
