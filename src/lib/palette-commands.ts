// Actions the command palette can run. Isomorphic; the server decides which
// ids a given user may see (lib/nav-capabilities → commandIds) so a gated
// command can't be rendered, hotkeyed, or activated on the client at all.
//
// Every target re-checks permission server-side — this list is a UX filter,
// never the enforcement boundary.

import type { LucideIcon } from "lucide-react";
import {
  DatabaseBackup,
  FilePlus2,
  FolderPlus,
  Gift,
  Headset,
  LifeBuoy,
  Stamp,
  KeyRound,
  LayoutTemplate,
  Mail,
  Megaphone,
  Moon,
  PanelLeft,
  Package,
  ScrollText,
  Users,
  UsersRound,
  Keyboard,
  Workflow,
} from "lucide-react";
import type { CapKey } from "./nav-items";

export interface PaletteCommand {
  id: string;
  label: string;
  icon: LucideIcon;
  keywords: string;
  cap: CapKey | null;
  /** Where it goes. Commands without an href are handled by the client. */
  href?: string;
  /**
   * Set when the destination is a page the user still has to act on — shown
   * as a muted suffix so the palette doesn't promise more than it does.
   */
  hint?: string;
  /** Keyboard hint shown on the row. */
  keyHint?: string;
  /** Opens in its own tab (the desk). */
  external?: boolean;
}

export const PALETTE_COMMANDS: PaletteCommand[] = [
  { id: "doc.new", label: "New document", icon: FilePlus2, keywords: "create write page add draft", cap: "canAuthor", href: "/doc/new", keyHint: "c" },
  { id: "help.request", label: "Send a request", icon: LifeBuoy, keywords: "get help helpdesk ticket support problem it hr facilities new request", cap: "showHelp", href: "/help/new" },
  { id: "help.approvals", label: "Approvals", icon: Stamp, keywords: "approve decline decide helpdesk requests waiting manager", cap: "showHelp", href: "/help/approvals" },
  { id: "desk.open", label: "Open the desk", icon: Headset, keywords: "helpdesk agent tickets queue support new tab", cap: "showDesk", href: "/desk", hint: "opens in a new tab", external: true },
  { id: "desk.start-workflow", label: "Start a workflow", icon: Workflow, keywords: "helpdesk desk run request steps new starter leaver approval", cap: "startWorkflows", href: "/desk?start=workflow", hint: "opens in a new tab", external: true },
  { id: "space.new", label: "New space", icon: FolderPlus, keywords: "create team area section", cap: "isAdmin", href: "/admin/spaces", hint: "opens Spaces" },
  { id: "template.new", label: "New template", icon: LayoutTemplate, keywords: "create document template sop starter", cap: "isAdmin", href: "/admin/templates", hint: "opens Templates" },
  { id: "announcement.new", label: "New announcement", icon: Megaphone, keywords: "post broadcast news publish", cap: "showAnnouncements", href: "/announcements?new=1" },
  { id: "announcement.list", label: "Announcements", icon: Megaphone, keywords: "news posts broadcast live scheduled past edit take down", cap: "showAnnouncements", href: "/announcements" },
  { id: "newsletter.new", label: "New newsletter issue", icon: Mail, keywords: "email campaign digest draft", cap: "showNewsletter", href: "/newsletter", hint: "opens Newsletters" },
  { id: "newsletter.list", label: "Newsletters", icon: Mail, keywords: "email campaign digest issue drafts review approve send", cap: "showNewsletter", href: "/newsletter" },
  { id: "user.invite", label: "Add a user", icon: Users, keywords: "invite account people onboard new", cap: "isAdmin", href: "/admin/users", hint: "opens Users" },
  { id: "group.new", label: "New group", icon: UsersRound, keywords: "team membership access create", cap: "isAdmin", href: "/admin/groups", hint: "opens Groups" },
  { id: "backup.open", label: "Backups", icon: DatabaseBackup, keywords: "restore snapshot schedule destination", cap: "isAdmin", href: "/admin/backups" },
  { id: "audit.open", label: "Audit log", icon: ScrollText, keywords: "security history who did what events", cap: "isAdmin", href: "/admin/audit" },
  { id: "license.open", label: "License", icon: KeyRound, keywords: "enterprise entitlements activate key", cap: "isAdmin", href: "/admin/license" },
  { id: "data.open", label: "Import & export", icon: Package, keywords: "markdown zip migrate confluence notion", cap: "isAdmin", href: "/admin/data" },
  { id: "whatsnew.open", label: "What's new", icon: Gift, keywords: "release notes changes update version latest features changelog", cap: null, href: "/whats-new" },
  { id: "theme.toggle", label: "Toggle dark mode", icon: Moon, keywords: "theme light night appearance", cap: null },
  { id: "panel.toggle", label: "Open or close the side panel", icon: PanelLeft, keywords: "sidebar collapse expand hide show menu wider", cap: null, keyHint: "[" },
  { id: "help.shortcuts", label: "Keyboard shortcuts", icon: Keyboard, keywords: "hotkeys keys bindings help cheatsheet", cap: null, keyHint: "?" },
];
