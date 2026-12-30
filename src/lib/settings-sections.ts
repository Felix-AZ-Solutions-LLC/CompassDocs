// The single source of truth for the admin settings sections: label, icon,
// description, search keywords, and group. Consumed by the settings nav
// (rail + search) and by SettingsPage (per-page header), so a section's
// identity is defined exactly once. Works in server and client components —
// icons are component references, rendered by the consumer.

import type { LucideIcon } from "lucide-react";
import type { PermissionKey } from "./permissions";
import {
  Cable,
  BellRing,
  BookUser,
  Building2,
  ClipboardList,
  FileDown,
  FileText,
  ListChecks,
  MailPlus,
  MessageSquare,
  RefreshCw,
  Search,
  Share2,
  Webhook,
  DatabaseBackup,
  Fingerprint,
  FolderKanban,
  Globe,
  HeartPulse,
  KeyRound,
  LayoutList,
  LayoutTemplate,
  LockKeyhole,
  LogIn,
  Mail,
  Megaphone,
  Monitor,
  Package,
  Palette,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  SquareArrowOutUpRight,
  Users,
  UsersRound,
  LifeBuoy,
  Gauge,
  HardDrive,
} from "lucide-react";

/** A routed page inside a section (/admin/directory/fields). */
export interface SettingsPageEntry {
  href: string;
  label: string;
  icon?: LucideIcon;
  keywords?: string;
  /**
   * The permission that opens this page when it is not the section's own
   * (1.19.1). Holders of it reach the page, see its tab and find it in the
   * rail search even without the section's permission; the page enforces
   * it itself. Absent = the section's permission.
   */
  permission?: PermissionKey;
}

/** A card inside a page, reachable by anchor (/admin/workspace#trash). */
export interface SettingsTopic {
  href: string;
  label: string;
  keywords?: string;
}

export interface SettingsSection {
  href: string;
  label: string;
  icon: LucideIcon;
  description: string;
  /** What people actually search for, beyond the label. */
  keywords: string;
  /** Routed sub-pages, rendered as the section's SubNav and searchable as "Section › Page". */
  pages?: SettingsPageEntry[];
  /** In-page cards (anchors), searchable as "Section › Topic". */
  topics?: SettingsTopic[];
  /**
   * The matching page on the docs site, rendered as a "Docs" button in the
   * section header. Only set where a page exists at that URL — the docs
   * repo's src/content/docs/<path>.md is the proof.
   */
  docs?: string;
  /**
   * The permission that opens this section (0.93). Declared here rather than in
   * the page so the rail, the page guard, and the search results can never
   * disagree about who may see it — a nav entry that 404s on click is the
   * cheapest kind of authorization bug to ship and the most annoying to hit.
   */
  permission: PermissionKey;
}

export interface SettingsGroup {
  label: string;
  sections: SettingsSection[];
}

export const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    label: "Platform",
    sections: [
      // 1.29.14: System and its checks moved here from /admin, which is the front page of Settings (lib/settings-home).
      { href: "/admin/system", label: "System", icon: Monitor, description: "Version, updates, health, and diagnostics for this deployment.", keywords: "version update health status docker diagnostics metrics prometheus probes healthz readyz observability", permission: "system.diagnostics_read", docs: "https://docs.compassdocs.io/self-hosting/monitoring/", pages: [
          { href: "/admin/system", label: "Version and server", icon: Monitor, keywords: "version update upgrade release server database storage memory uptime" },
          { href: "/admin/system/diagnostics", label: "Diagnostics", icon: Stethoscope, keywords: "diagnostics checks run full check troubleshoot troubleshooting support report send download errors log problem broken slow health failing attention database uploads email ai license outbound https metrics" },
        ], topics: [
          { href: "/admin/system#version", label: "Version & updates", keywords: "update upgrade new version release notes changelog" },
          { href: "/admin/system#application", label: "Application", keywords: "version image node uptime" },
          { href: "/admin/system#database", label: "Database", keywords: "postgres size documents counts" },
          { href: "/admin/system#storage", label: "Storage", keywords: "disk space free uploads backups folder" },
          { href: "/admin/system#resources", label: "Resources", keywords: "memory cpu load" },
        ] },
      { href: "/admin/workspace", label: "Workspace", icon: Palette, description: "Name, branding, accent color, sign-in page, and workspace-wide content options.", keywords: "name logo accent color brand theme dark style black graphite icon company date format nested pages backlinks sub-pages tree comments sign-in login page artwork", permission: "workspace.branding_manage", docs: "https://docs.compassdocs.io/admin/appearance/", pages: [
          { href: "/admin/workspace", label: "Branding", icon: Palette, keywords: "name logo accent color colour date time" },
          { href: "/admin/workspace/content", label: "Content", icon: FileText, keywords: "retention attachments comments nested pages approval session" },
          { href: "/admin/workspace/sign-in", label: "Sign-in page", icon: LogIn, keywords: "login sign in page artwork background image photo headline tagline caption help example focus side quick links" },
        ], topics: [
          { href: "/admin/workspace#branding", label: "Branding", keywords: "name logo accent color colour favicon icon" },
          { href: "/admin/workspace#dark-style", label: "Default dark style", keywords: "dark mode theme appearance black graphite slate oled night portal help center centre" },
          { href: "/admin/workspace#date-time", label: "Date & time", keywords: "timezone time zone date format 24-hour clock" },
          { href: "/admin/workspace/content#trash", label: "Trash retention", keywords: "trash retention days purge delete" },
          { href: "/admin/workspace/content#attachments", label: "Attachments", keywords: "attachment file size limit mb video upload" },
          { href: "/admin/workspace/content#organization", label: "Document organization", keywords: "nested pages backlinks sub-pages tree" },
          { href: "/admin/workspace/content#comments", label: "Comments", keywords: "comments discussion" },
          { href: "/admin/workspace/content#outlook", label: "Outlook add-in", keywords: "outlook add-in manifest office" },
          { href: "/admin/workspace/content#session", label: "Session timeout", keywords: "session timeout inactivity logout minutes" },
          { href: "/admin/workspace/content#approval", label: "Approval workflow", keywords: "approval workflow review publish approvers" },
          { href: "/admin/workspace/content#search-words", label: "Words that mean the same", keywords: "search synonyms everyday words acronyms find ask" },
          { href: "/admin/workspace/sign-in#artwork", label: "Sign-in artwork", keywords: "login background image photo picture cover focus point side upload" },
          { href: "/admin/workspace/sign-in#sign-in-text", label: "Sign-in text", keywords: "login headline tagline caption photo credit" },
          { href: "/admin/workspace/sign-in#sign-in-help", label: "Sign-in help", keywords: "login help text link contact example email forgot password" },
        ] },
      { href: "/admin/domain", label: "Domain & HTTPS", icon: Globe, description: "Hostname, certificates, and TLS.", keywords: "tls ssl certificate caddy hostname url", permission: "workspace.domain_manage", docs: "https://docs.compassdocs.io/self-hosting/custom-domain/", topics: [
          { href: "/admin/domain#domain", label: "Custom domain", keywords: "hostname dns" },
          { href: "/admin/domain#tls", label: "HTTPS / TLS", keywords: "certificate let's encrypt self-signed pem key caddy" },
          { href: "/admin/domain#cookies", label: "Session cookie security", keywords: "secure cookie https http login loop" },
        ] },
      { href: "/admin/license", label: "License", icon: KeyRound, description: "Enterprise license and entitlements.", keywords: "enterprise entitlements sso scim policy audit export training", permission: "workspace.settings_read", docs: "https://docs.compassdocs.io/admin/license/", topics: [
          { href: "/admin/license#license-key", label: "License key", keywords: "activate paste key remove renew" },
          { href: "/admin/license#license-features", label: "Enterprise features", keywords: "included entitlements what my license covers" },
        ] },
      // 1.22.0: only in a CompassDocs Cloud workspace whose licence carries a plan (lib/plan; lib/cloud sectionHiddenInMode, lib/auth reachableSettingsSections).
      { href: "/admin/plan", label: "Plan & usage", icon: Gauge, description: "Your CompassDocs Cloud plan, what this workspace used this month, and what's billed beyond it.", keywords: "plan billing usage limits agents active users storage ai allowance spending cap upgrade starter shared dedicated meters", permission: "workspace.settings_manage", pages: [
          { href: "/admin/plan", label: "Overview", icon: Gauge, keywords: "plan meters renewal" },
          { href: "/admin/plan/people", label: "Active users", icon: UsersRound, keywords: "active users who counted sign-ins requesters csv" },
          { href: "/admin/plan/storage", label: "Storage", icon: HardDrive, keywords: "storage attachments documents trash helpdesk gb" },
          { href: "/admin/plan/ai", label: "AI", icon: Sparkles, keywords: "ai allowance spending cap pause cost feature" },
        ], topics: [
          { href: "/admin/plan/ai#ai-spending", label: "Monthly AI spending", keywords: "cap stop allowance keep ai on pause" },
          { href: "/admin/plan#billing-contact", label: "Billing contact", keywords: "billing contact warning emails" },
        ] },
    ],
  },
  {
    label: "Content",
    sections: [
      { href: "/admin/spaces", label: "Spaces", icon: FolderKanban, description: "Create spaces, control visibility, categories, and edit rights.", keywords: "visibility private public categories edit rights permissions subscriptions", permission: "space.manage_members", docs: "https://docs.compassdocs.io/admin/spaces-and-permissions/" },
      { href: "/admin/templates", label: "Templates", icon: LayoutTemplate, description: "Document templates and per-space defaults.", keywords: "document template sop runbook policy postmortem meeting notes decision record placeholder default blank", permission: "template.manage", docs: "https://docs.compassdocs.io/guides/templates/" },
      { href: "/admin/public-site", label: "Public site", icon: Megaphone, description: "What anonymous visitors can see, and how it's indexed.", keywords: "anonymous internet seo indexing share", permission: "workspace.public_site_manage", docs: "https://docs.compassdocs.io/admin/public-site/", topics: [
          { href: "/admin/public-site#public-site", label: "Public site on or off", keywords: "enable anonymous visitors seo indexing search engines" },
          { href: "/admin/public-site#share-links", label: "Public share links", keywords: "share link token outside anyone" },
          { href: "/admin/public-site#public-spaces", label: "Public spaces", keywords: "spaces visible to anyone" },
        ] },
      { href: "/admin/links", label: "Links", icon: SquareArrowOutUpRight, description: "The launchpad of external shortcuts on the dashboard.", keywords: "quick launchpad shortcuts tools clicks usage featured dashboard pinned sign-in login page", permission: "link.manage", docs: "https://docs.compassdocs.io/admin/quick-links/", topics: [
          { href: "/admin/links#link-categories", label: "Link categories", keywords: "categories group links order" },
          { href: "/admin/links#all-links", label: "All links", keywords: "add edit link icon featured" },
        ] },
      { href: "/admin/newsletter", label: "Newsletter", icon: Mail, description: "Contributors, approvers, scheduling, and appearance.", keywords: "email campaign digest contributors approvers schedule appearance", permission: "newsletter.configure", docs: "https://docs.compassdocs.io/admin/newsletter/", topics: [
          { href: "/admin/newsletter#newsletter-appearance", label: "Newsletter appearance", keywords: "email width header banner background texture" },
          { href: "/admin/newsletter#newsletter-senders", label: "Newsletter from addresses", keywords: "from sender address reply" },
        ] },
      { href: "/admin/health", label: "Content health", icon: HeartPulse, description: "Broken links, stale documents, orphans, and quality reports.", keywords: "broken links orphans stale duplicates unread overdue review rot quality report", permission: "system.diagnostics_read", docs: "https://docs.compassdocs.io/admin/content-health/", topics: [
          { href: "/admin/health#broken", label: "Broken internal links", keywords: "missing document dead link" },
          { href: "/admin/health#overdue", label: "Overdue reviews", keywords: "review due late" },
          { href: "/admin/health#stale", label: "Stale documents", keywords: "old not updated" },
          { href: "/admin/health#orphans", label: "Orphaned documents", keywords: "nothing links to" },
          { href: "/admin/health#dups", label: "Possible duplicates", keywords: "same similar copies" },
          { href: "/admin/health#ownerless", label: "No active owner", keywords: "author left disabled" },
        ] },
      { href: "/admin/data", label: "Import & export", icon: Package, description: "Move content in and out as Markdown.", keywords: "markdown zip migrate confluence notion download", permission: "system.export", docs: "https://docs.compassdocs.io/guides/import-export/", topics: [
          { href: "/admin/data#export", label: "Export", keywords: "download markdown zip" },
          { href: "/admin/data#import", label: "Import", keywords: "upload markdown zip restore" },
          { href: "/admin/data#migrate", label: "Migrate from Confluence or Notion", keywords: "move confluence notion html space" },
        ] },
    ],
  },
  {
    label: "People & access",
    sections: [
      { href: "/admin/users", label: "Users", icon: Users, description: "Accounts, roles, emails, and password resets.", keywords: "users roles people accounts email confirm password reset viewer editor approver admin disable", permission: "user.read", docs: "https://docs.compassdocs.io/admin/users-and-roles/" },
      { href: "/admin/roles", label: "Roles & permissions", icon: ShieldCheck, description: "Custom roles, the permission matrix, and who holds what.", keywords: "rbac permission role custom grant assign scope matrix explain access control least privilege", permission: "role.read", docs: "https://docs.compassdocs.io/admin/roles-and-permissions/", pages: [
          { href: "/admin/roles", label: "Roles", icon: ShieldCheck, keywords: "roles permission matrix custom" },
          { href: "/admin/roles/assignments", label: "Assignments", icon: ClipboardList, keywords: "assign grant holders delegate space-scoped" },
          { href: "/admin/roles/explain", label: "Explain access", icon: Search, keywords: "explain why can they access effective permissions" },
          { href: "/admin/roles/health", label: "Health", icon: HeartPulse, keywords: "health orphan unused roles findings" },
        ] },
      { href: "/admin/groups", label: "Groups", icon: UsersRound, description: "Hand-made and Entra-synced groups.", keywords: "membership teams entra sync access leads", permission: "group.read", docs: "https://docs.compassdocs.io/admin/spaces-and-permissions/#groups" },
      { href: "/admin/security", label: "Sign-in security", icon: LockKeyhole, description: "Two-step sign-in, how long a session lasts, and every API token and app connection.", keywords: "two-step 2fa mfa totp authenticator require enforce session lifetime absolute maximum days api tokens personal access token connector oauth grants claude revoke expiry", permission: "workspace.settings_manage", docs: "https://docs.compassdocs.io/admin/sign-in-security/", topics: [
          { href: "/admin/security#two-step", label: "Require two-step sign-in", keywords: "2fa mfa totp authenticator enforce admins agents everyone" },
          { href: "/admin/security#sessions", label: "Session lifetime", keywords: "absolute maximum days sign in again" },
          { href: "/admin/security#credentials", label: "API tokens and app connections", keywords: "tokens personal access connector oauth claude revoke expiry" },
        ] },
      { href: "/admin/sso", label: "Single sign-on", icon: Fingerprint, description: "OIDC and SAML sign-in, plus SCIM provisioning.", keywords: "oidc entra azure microsoft google workspace login saml identity scim provisioning", permission: "identity.sso_read", docs: "https://docs.compassdocs.io/admin/sso/", topics: [
          { href: "/admin/sso#oidc", label: "OpenID Connect sign-in", keywords: "entra azure microsoft google workspace okta oidc tenant client secret hd vendor provider" },
          { href: "/admin/sso#saml", label: "SAML 2.0", keywords: "saml idp metadata certificate okta google workspace custom saml app" },
          { href: "/admin/sso#scim", label: "SCIM provisioning", keywords: "scim provisioning token entra users groups" },
          { href: "/admin/sso#duo", label: "Duo sign-in check", keywords: "duo mfa 2fa two-factor multi-factor push universal prompt bypass break-glass desk" },
          { href: "/admin/sso#break-glass", label: "SSO only and break-glass accounts", keywords: "sso only password break-glass emergency remove local passwords" },
        ] },
      // 1.21.4: only in a CompassDocs Cloud workspace with support access configured (lib/cloud sectionHiddenInMode).
      { href: "/admin/connections", label: "Connections", icon: Cable, description: "Every connection to Microsoft and Google, and when each one's secret expires.", keywords: "connections microsoft 365 entra azure google workspace apps secret expiry expires renew certificate client secret app registration intune teams bot gmail smtp cloud storage chat webhooks", permission: "workspace.settings_manage", topics: [
          { href: "/admin/connections#microsoft", label: "Microsoft 365 apps", keywords: "entra app registration client secret expiry renew sso directory intune teams mailboxes" },
          { href: "/admin/connections#google", label: "Google Workspace connections", keywords: "google oauth client saml certificate service account chat webhooks smtp relay cloud storage" },
        ] },
      { href: "/admin/support-access", label: "Support access", icon: LifeBuoy, description: "Let CompassDocs support in for a limited time, only when you approve, with every step in the audit log.", keywords: "compassdocs support staff help access grant request approve deny revoke emergency session audit troubleshoot", permission: "user.update_role", topics: [
          { href: "/admin/support-access#waiting", label: "Requests waiting", keywords: "approve deny pending request" },
          { href: "/admin/support-access#active", label: "Active access", keywords: "revoke end session now" },
          { href: "/admin/support-access#settings", label: "Support access settings", keywords: "allow requests emergency access off read-only administrator" },
          { href: "/admin/support-access#history", label: "Past access", keywords: "history sessions pages viewed changes" },
        ] },
      { href: "/admin/directory", label: "Directory", icon: BookUser, description: "People sync from Microsoft 365, attributes, and profiles.", keywords: "people microsoft 365 sync attributes profiles photos", permission: "directory.sync_manage", docs: "https://docs.compassdocs.io/guides/directory/", pages: [
          { href: "/admin/directory", label: "People", icon: Users, keywords: "people entries import csv" },
          { href: "/admin/directory/display", label: "Display", icon: LayoutList, keywords: "list columns groups default sort names display" },
          { href: "/admin/directory/fields", label: "Fields", icon: ListChecks, keywords: "fields attributes mapping visibility options heads department head" },
          { href: "/admin/directory/offices", label: "Offices", icon: Building2, keywords: "offices locations addresses" },
          { href: "/admin/directory/export", label: "Export", icon: FileDown, keywords: "export pdf csv presets who's who" },
          { href: "/admin/directory/sync", label: "Sync", icon: RefreshCw, keywords: "sync microsoft 365 entra graph schedule google" },
        ], topics: [
          { href: "/admin/directory/display#defaults", label: "Display › Directory page defaults", keywords: "list columns groups view opens on sort names by default" },
          { href: "/admin/directory/export#markers", label: "Export › Markers", keywords: "markers symbol asterisk dagger tag notary partner first aider key footer" },
          { href: "/admin/directory/export#document", label: "Export › Document", keywords: "preset name document title subtitle footer note file name workspace logo name format first last initial" },
          { href: "/admin/directory/export#page", label: "Export › Page", keywords: "paper orientation density margins layout photo cards page layout shade rows page numbers printed date office information blocks per row" },
          { href: "/admin/directory/export#columns", label: "Export › Columns", keywords: "columns in order wrap after assistant details mark people with markers photos" },
          { href: "/admin/directory/export#order", label: "Export › Order and filter", keywords: "sections by section order section heads first sort by then by pinned people first only people where filter one file per zip" },
          { href: "/admin/directory/export#schedule", label: "Export › Schedule", keywords: "email schedule weekly monthly recipients smtp attachment" },
          { href: "/admin/directory/export#link", label: "Export › Download link", keywords: "download link copy url share email intranet sign in file" },
        ] },
    ],
  },
  {
    label: "AI",
    sections: [
      { href: "/admin/ai", label: "AI", icon: Sparkles, description: "Claude API, Ask, proofreading, and semantic search.", keywords: "anthropic claude api key model ask proofread semantic search embeddings vector voyage openai ollama", permission: "integration.ai_config_read", docs: "https://docs.compassdocs.io/configuration/ai-search/", topics: [
          { href: "/admin/ai#provider", label: "Provider", keywords: "anthropic openai ollama provider" },
          { href: "/admin/ai#key", label: "Anthropic API key", keywords: "api key sk-ant" },
          { href: "/admin/ai#model", label: "Model", keywords: "model opus sonnet haiku" },
          { href: "/admin/ai#openai", label: "OpenAI-compatible endpoint", keywords: "openai compatible endpoint url ollama lm studio vllm" },
          { href: "/admin/ai#semantic-search", label: "Semantic search", keywords: "meaning embeddings vector voyage pgvector index" },
        ] },
    ],
  },
  {
    label: "Operations",
    sections: [
      { href: "/admin/notifications", label: "Notifications", icon: BellRing, description: "Webhooks, email (SMTP or Microsoft 365), channels, email templates, and notification policies.", keywords: "webhooks slack teams webex smtp email templates alerts channels", permission: "integration.webhook_read", docs: "https://docs.compassdocs.io/admin/notifications/", pages: [
          { href: "/admin/notifications", label: "Webhooks", icon: Webhook, keywords: "webhook slack teams webex channel events" },
          { href: "/admin/notifications/email", label: "Email", icon: Share2, keywords: "smtp mail server host port from microsoft 365 office 365 exchange graph outlook send mail mailbox" },
          { href: "/admin/notifications/templates", label: "Email templates", icon: MailPlus, keywords: "email templates subject body tags" },
          { href: "/admin/notifications/policies", label: "Policies", icon: ListChecks, keywords: "notification policy defaults lock locked digest hourly daily quiet hours preferences who decides", permission: "notification.policy_read" },
          { href: "/admin/notifications/chat", label: "Ask in chat", icon: MessageSquare, keywords: "ask chat slack teams bot" },
        ], topics: [
          { href: "/admin/notifications/email#smtp", label: "Email › SMTP", keywords: "mail server host port username password from" },
          { href: "/admin/notifications/email#microsoft-365", label: "Email › Microsoft 365", keywords: "office 365 exchange graph mailbox connect send" },
        ] },
      { href: "/admin/backups", label: "Backups", icon: DatabaseBackup, description: "Schedules, destinations, and restores.", keywords: "restore s3 azure destination encrypted schedule", permission: "system.backup_read", docs: "https://docs.compassdocs.io/self-hosting/backups/", topics: [
          { href: "/admin/backups#schedule", label: "Automatic backups", keywords: "schedule frequency keep daily weekly" },
          { href: "/admin/backups#destinations", label: "Destinations", keywords: "s3 azure blob off-site mirror" },
          { href: "/admin/backups#backups", label: "Backups and restore", keywords: "restore download backup now" },
        ] },
      { href: "/admin/audit", label: "Audit log", icon: ScrollText, description: "Who did what, when.", keywords: "security events history who did what export", permission: "audit.read", docs: "https://docs.compassdocs.io/admin/audit-log/" },
    ],
  },
];

export const SETTINGS_SECTIONS: SettingsSection[] = SETTINGS_GROUPS.flatMap((g) => g.sections);

export function settingsSection(href: string): SettingsSection | undefined {
  return SETTINGS_SECTIONS.find((s) => s.href === href);
}

/** The routed pages of a section, for its SubNav (empty when it has none). */
export function settingsPages(href: string): SettingsPageEntry[] {
  return settingsSection(href)?.pages ?? [];
}

/** The permission that opens a page of a section: its own, else the section's. */
export function pagePermission(section: SettingsSection, page: SettingsPageEntry): PermissionKey {
  return page.permission ?? section.permission;
}

/** Every permission that opens some part of a section (the section's first). */
export function sectionPermissions(section: SettingsSection): PermissionKey[] {
  return [...new Set([section.permission, ...(section.pages ?? []).map((p) => pagePermission(section, p))])];
}

/**
 * Reachability as the layouts hand it to the client (`reachable`): section
 * hrefs the viewer opens with the section's permission, plus the href of
 * every page they open by its own permission. These helpers read it.
 */
export function canOpenSection(reachable: Iterable<string>, section: SettingsSection): boolean {
  const set = reachable instanceof Set ? (reachable as Set<string>) : new Set(reachable);
  return set.has(section.href) || (section.pages ?? []).some((p) => set.has(p.href));
}

/** Where a section's rail entry goes: the section itself, else its first page the viewer may open. */
export function sectionLanding(reachable: Iterable<string>, section: SettingsSection): string {
  const set = reachable instanceof Set ? (reachable as Set<string>) : new Set(reachable);
  if (set.has(section.href)) return section.href;
  return (section.pages ?? []).find((p) => set.has(p.href))?.href ?? section.href;
}

/** May the viewer open this page of the section? */
export function canOpenPage(reachable: Iterable<string>, section: SettingsSection, page: SettingsPageEntry): boolean {
  const set = reachable instanceof Set ? (reachable as Set<string>) : new Set(reachable);
  return page.permission ? set.has(page.href) : set.has(section.href);
}

/** One searchable row: a section, a page in it, or a card in it. */
export interface SettingsIndexEntry {
  kind: "section" | "page" | "topic";
  /** The section this row belongs to (what reachability is checked against). */
  section: SettingsSection;
  href: string;
  label: string;
  haystack: string;
}

/** Every searchable row, sections first. */
export const SETTINGS_INDEX: SettingsIndexEntry[] = SETTINGS_SECTIONS.flatMap((section) => [
  { kind: "section" as const, section, href: section.href, label: section.label, haystack: `${section.label} ${section.keywords}`.toLowerCase() },
  ...(section.pages ?? [])
    .filter((p) => p.href !== section.href)
    .map((p) => ({ kind: "page" as const, section, href: p.href, label: p.label, haystack: `${section.label} ${p.label} ${p.keywords ?? ""}`.toLowerCase() })),
  ...(section.topics ?? []).map((t) => ({ kind: "topic" as const, section, href: t.href, label: t.label, haystack: `${section.label} ${t.label} ${t.keywords ?? ""}`.toLowerCase() })),
]);

/**
 * The document title for a settings page — the section's label, with an
 * optional sub-page name in front ("Fields · Directory"). Every admin page
 * exports `metadata = settingsMetadata(href)` with the same href it hands
 * SettingsPage, so the tab, history and the header can never disagree
 * (STYLEGUIDE §Page skeleton, "Document title"). The root layout's template
 * appends the workspace name.
 */
export function settingsMetadata(href: string, sub?: string): { title: string } {
  const label = settingsSection(href)?.label ?? "Settings";
  return { title: sub ? `${sub} · ${label}` : label };
}

/** May the viewer open this row's page? A page with a permission of its own asks for that one. */
export function canOpenEntry(reachable: Iterable<string>, e: SettingsIndexEntry): boolean {
  if (e.kind === "section") return canOpenSection(reachable, e.section);
  const page = e.kind === "page" ? e.section.pages?.find((p) => p.href === e.href) : undefined;
  if (page) return canOpenPage(reachable, e.section, page);
  return (reachable instanceof Set ? (reachable as Set<string>) : new Set(reachable)).has(e.section.href);
}
