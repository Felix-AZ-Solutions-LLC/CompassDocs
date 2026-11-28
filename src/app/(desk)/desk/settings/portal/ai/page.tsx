// /desk/settings/portal/ai: Customer portal → AI answers (1.23.0, the Help
// Center's front door): the assistant for requesters, off by default, with
// its monthly cap. The layout checks settings.manage; so does
// /api/helpdesk/admin/portal/ai.

import { PortalAi } from "@/components/helpdesk/desk/settings/PortalAi";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI answers · Customer portal" };

export default function Page() {
  return <PortalAi />;
}
