// /support/requests: Your requests (Helpdesk 1.19.1, mock #13). The
// signed-in contact's own requests, the ones waiting for an answer first, each a link with
// its status chip. Not signed in: the sign-in page, coming back here.
//
// 1.23.0 (the front door): cards with a short timeline, a filter (Open,
// Solved, All) and a search (PortalRequestList), and "Part of …" for a
// request a Help Center notice is linked to.

import { notFound, redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/Button";
import { listContactRequests, offeredTypes } from "@/lib/helpdesk/portal";
import { portalView, viewContact } from "@/lib/helpdesk/portal-preview";
import { PortalRequestList } from "@/components/helpdesk/portal/PortalRequestList";
import { noticesForRequests, requestStage } from "@/lib/helpdesk/help-front";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your requests" };

export default async function PortalRequests() {
  const view = await portalView();
  if (!view.open) notFound();
  const contact = await viewContact(view);
  if (!contact && !view.preview) redirect("/support?next=/support/requests");
  const [rows, types] = await Promise.all([contact ? listContactRequests(contact.id) : [], offeredTypes(view.settings)]);
  const canRaise = types.length > 0;
  const notices = await noticesForRequests(rows.map((r) => r.number));
  return (
    <div className="mx-auto mt-6 w-full max-w-3xl sm:mt-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Your requests</h1>
        {canRaise && (
          <Button href="/support/new" icon={<Plus />} className="ml-auto">
            New request
          </Button>
        )}
      </div>
      {rows.length === 0 ? (
        <div className="mt-4 rounded-xl border border-slate-200 bg-surface px-5 py-8 text-center shadow-xs">
          <p className="text-sm font-medium text-slate-800">No requests yet</p>
          <p className="mt-1 text-sm text-slate-500">
            {canRaise ? "When you raise a request, you can follow it here." : "There's nothing you can raise here at the moment."}
          </p>
          {canRaise && (
            <Button href="/support/new" variant="secondary" className="mt-4">
              Raise a request
            </Button>
          )}
        </div>
      ) : (
        <PortalRequestList
          rows={rows.map((r) => ({
            number: r.number,
            subject: r.subject,
            status: r.status,
            status_label: r.status_label,
            tone: r.tone,
            request_type_title: r.request_type_title,
            updated_at: r.updated_at,
            scheduled: r.scheduled ?? null,
            stage: requestStage(r.status, r.status_label === "In progress", r.joined_into),
            joined_into: r.joined_into,
            waiting: r.waiting === true,
            notice: notices.get(r.number) ?? null,
          }))}
        />
      )}
    </div>
  );
}
