// /desk/settings/portal/notices: Customer portal → Notices (1.23.0, the Help
// Center's front door): announcements and maintenance notices for
// customers, scheduled, ended, linked to topics and requests. The layout
// checks settings.manage; so does /api/helpdesk/admin/portal/notices.

import { PortalNotices } from "@/components/helpdesk/desk/settings/PortalNotices";

export const dynamic = "force-dynamic";
export const metadata = { title: "Notices · Customer portal" };

export default function Page() {
  return <PortalNotices />;
}
