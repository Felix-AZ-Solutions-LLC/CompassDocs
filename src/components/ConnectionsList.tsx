// Settings → Connections (1.24.0; STYLEGUIDE §Settings pages, "Connections").
// Server component: two groups, Microsoft 365 and Google Workspace, each a
// `padding="none"` Card holding a divide-y list, one row per connection: the
// name and its status chip, an expiry chip for the secret, key or
// certificate it signs in with, one line of purpose, one of facts, the
// reason it needs a look, and on the right the page that manages it ("Renew"
// when the credential expires within 30 days or has expired) and, where
// known, the vendor's own page for the credential. A notice-warn above the
// groups names whatever is expiring. Read-only.

import { Building2, Cable, ExternalLink, KeyRound, RotateCw, Settings2, TriangleAlert } from "lucide-react";
import { Card } from "@/components/Card";
import { Chip } from "@/components/Chip";
import { SectionHeading } from "@/components/Heading";
import { EmptyState } from "@/components/form";
import { buttonClass, iconButtonClass } from "@/components/Button";
import {
  EXPIRY_WARN_DAYS,
  expiryChip,
  expiryState,
  type ConnectionRow,
  type ConnectionsView,
} from "@/lib/connections-shared";

/** "Expired 24 Nov 2026" → "expired 24 Nov 2026" (the month keeps its capital). */
const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

const STATUS: Record<ConnectionRow["status"], { tone: "ok" | "warn" | "neutral"; text: string }> = {
  connected: { tone: "ok", text: "Connected" },
  attention: { tone: "warn", text: "Needs attention" },
  not_set_up: { tone: "neutral", text: "Not connected" },
};

function Row({ r, now }: { r: ConnectionRow; now: Date }) {
  const status = STATUS[r.status];
  const set = r.status !== "not_set_up";
  const chip = set ? expiryChip(r.expiry, now) : null;
  const state = set ? expiryState(r.expiry, now) : "none";
  const renew = state === "expired" || state === "soon";
  const help = r.expiry?.kind === "unknown" ? r.expiry.help : undefined;
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3" data-connection={r.key} data-status={r.status} data-expiry={state}>
      <div className="min-w-0 flex-1 basis-72">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-slate-900">{r.name}</span>
          <Chip tone={status.tone} size="sm">
            <span className="sr-only">, </span>
            {status.text}
          </Chip>
          {chip && (
            <Chip tone={chip.tone} size="sm" data-tt={help} data-tt-wrap={help ? "" : undefined} tabIndex={help ? 0 : undefined} data-testid="expiry-chip">
              <span className="sr-only">, {r.expiry?.what}: </span>
              {chip.tone === "error" || chip.tone === "warn" ? <TriangleAlert className="h-3 w-3" aria-hidden /> : <KeyRound className="h-3 w-3" aria-hidden />}
              {chip.text}
            </Chip>
          )}
        </div>
        <p className="mt-0.5 text-xs text-slate-500">{r.purpose}</p>
        {r.facts && <p className="mt-0.5 text-xs text-slate-600 [overflow-wrap:anywhere]">{r.facts}</p>}
        {r.note && <p className="mt-0.5 text-xs ink-warn">{r.note}</p>}
        {set && help && <p className="mt-0.5 text-xs text-slate-500 print:block sm:hidden">{help}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2 print:hidden">
        <a href={r.href} className={buttonClass(renew ? "primary" : "secondary", "sm")} data-testid="connection-open">
          {renew ? <RotateCw className="h-3.5 w-3.5" aria-hidden /> : <Settings2 className="h-3.5 w-3.5" aria-hidden />}
          {renew ? "Renew" : set ? "Open" : "Set up"}
          <span className="sr-only"> {r.name}</span>
        </a>
        {set && r.vendorHref && (
          <a
            href={r.vendorHref}
            target="_blank"
            rel="noreferrer"
            className={iconButtonClass("bordered", "sm")}
            data-tt={r.vendor === "microsoft" ? "Entra" : "Google"}
            aria-label={`${r.name}: ${r.vendor === "microsoft" ? "its app's Certificates & secrets in Entra" : "its page in Google's console"} (opens in a new tab)`}
          >
            <ExternalLink aria-hidden />
          </a>
        )}
      </div>
    </li>
  );
}

function Group({ id, title, icon, description, rows, now }: { id: string; title: string; icon: React.ReactNode; description: string; rows: ConnectionRow[]; now: Date }) {
  if (!rows.length) return null;
  const on = rows.filter((r) => r.status !== "not_set_up").length;
  return (
    <section id={id} className="scroll-mt-6" aria-labelledby={`${id}-h`}>
      <SectionHeading icon={icon} id={`${id}-h`}>
        {title}
      </SectionHeading>
      <p className="-mt-2 mb-3 text-sm text-slate-500" data-testid={`connections-${id}-summary`}>
        {on} of {rows.length} connected. {description}
      </p>
      <Card padding="none">
        <ul role="list" className="divide-y divide-slate-100" data-testid={`connections-${id}`}>
          {rows.map((r) => (
            <Row key={r.key} r={r} now={now} />
          ))}
        </ul>
      </Card>
    </section>
  );
}

export function ConnectionsList({ view, now }: { view: ConnectionsView; now: Date }) {
  const all = [...view.microsoft, ...view.google];
  if (!all.length) {
    return (
      <EmptyState
        icon={<Cable />}
        title="No connections you can see"
        body="Connections to Microsoft and Google are listed here for whoever can open the page that manages each one."
      />
    );
  }
  const expiring = view.expiring.map((k) => all.find((r) => r.key === k)!).filter(Boolean);
  return (
    <div className="flex flex-col gap-6">
      {expiring.length > 0 && (
        <div role="note" className="notice-warn flex items-start gap-2 rounded-lg border px-3 py-2 text-sm" data-testid="connections-expiring">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div className="min-w-0">
            <p>
              <b className="font-semibold">
                {expiring.length === 1 ? "One secret expires" : `${expiring.length} secrets expire`} within {EXPIRY_WARN_DAYS} days or {expiring.length === 1 ? "has" : "have"} expired.
              </b>{" "}
              Once a secret expires, that connection stops working. Renew it: run the page&rsquo;s setup with Microsoft again, or make a new secret in Entra and enter it there.
            </p>
            <ul className="mt-1 list-disc pl-4">
              {expiring.map((r) => (
                <li key={r.key}>
                  <a href={r.href} className="link font-medium">
                    {r.vendor === "microsoft" ? "Microsoft" : "Google"}: {r.name}
                  </a>{" "}
                  ({lowerFirst(expiryChip(r.expiry, now)?.text ?? "")})
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <Group
        id="microsoft"
        title="Microsoft 365"
        icon={<Building2 />}
        description="Each is an app registration in your Entra tenant with a client secret that lasts 24 months at most."
        rows={view.microsoft}
        now={now}
      />
      <Group
        id="google"
        title="Google Workspace"
        icon={<Cable />}
        description="Sign-in, the directory, notices, email and backups through Google."
        rows={view.google}
        now={now}
      />
      <p className="text-xs text-slate-500">
        Read-only: each connection is changed on its own page. A secret entered by hand has no expiry on record; Entra shows it on the app&rsquo;s
        Certificates &amp; secrets page.
      </p>
    </div>
  );
}
