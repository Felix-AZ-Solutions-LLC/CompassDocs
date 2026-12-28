// /desk/settings/attachments: the largest file a ticket takes (lib/helpdesk/attachments-shared).
// Opens for a desk role holding settings.manage (SETTINGS_CAP in desk-access).

import { requireUser } from "@/lib/auth";
import { DeskPageForbidden } from "@/components/helpdesk/desk/DeskGate";
import { AttachmentSettings } from "@/components/helpdesk/desk/settings/AttachmentSettings";
import { canOpenSettings } from "../../../desk-access";

export const dynamic = "force-dynamic";
export const metadata = { title: "Attachments" };

export default async function Page() {
  const user = await requireUser();
  if (!(await canOpenSettings(user, "attachments"))) return <DeskPageForbidden what="Attachments" />;
  return <AttachmentSettings />;
}
