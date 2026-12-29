// What this browser forgets as someone signs out of the app (the sidebar,
// the desk's user menu, the forced password and two-step pages, a support
// session, the Outlook pane): the reply pop-outs close, every desk key goes
// (1.20.18) and so does every kept draft (1.29.0, lib/drafts). Call it
// before the session ends.

import { forgetDrafts } from "@/lib/drafts";
import { forgetDeskOnSignOut } from "@/components/helpdesk/desk/popout/reply-popout";

export function forgetOnSignOut(): void {
  forgetDeskOnSignOut();
  forgetDrafts("u");
}
