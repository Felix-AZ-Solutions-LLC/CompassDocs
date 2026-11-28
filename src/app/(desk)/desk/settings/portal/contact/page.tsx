// /desk/settings/portal/contact: Customer portal → Contact & status (1.23.0,
// the Help Center's front door): Talk to us (email, phone, hours, Open now
// from a business calendar) and the status line. The layout checks
// settings.manage; so does /api/helpdesk/admin/portal/front.

import { PortalFrontDoor } from "@/components/helpdesk/desk/settings/PortalFrontDoor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Contact & status · Customer portal" };

export default function Page() {
  return <PortalFrontDoor />;
}
