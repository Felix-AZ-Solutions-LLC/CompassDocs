"use client";

// The Connect button (1.24.0, Google Workspace parity R1; STYLEGUIDE
// §Settings pages, "The Connect button"): one component for connecting
// CompassDocs to a vendor, whatever the vendor allows, so every Connect in
// the product looks and reads the same. Three strategies:
//
//   device_code   Microsoft today: a tenant admin signs in once with a code
//                 and the setup creates the app in their tenant
//                 (components/MsDeviceSetup, unchanged underneath, with its
//                 Conditional Access way out).
//   checklist     Bring your own: numbered steps with copy buttons and links
//                 to the vendor's console, each ticked by an automatic check
//                 of what is filled in below (Google's OAuth client today).
//   redirect      A browser redirect to the vendor and back (Google through
//                 CompassDocs Connect, and Microsoft where device code is
//                 blocked, in later releases). An <a href>, never a <Link>:
//                 next/link could prefetch the GET that starts the flow.
//
// The fields the strategy fills in stay beside it as the way to do it by
// hand; `manualTarget` names their wrapper for the way out.

import type { ReactNode } from "react";
import { CircleCheck, ExternalLink } from "lucide-react";
import { buttonClass } from "@/components/Button";
import { CopyButton } from "@/components/CopyButton";
import { Tooltip } from "@/components/Tooltip";
import { MsDeviceSetup } from "./MsDeviceSetup";

export type ConnectVendor = "microsoft" | "google" | "other";

/**
 * One step of a checklist. `done` is the automatic check (what is filled
 * in), never a box to tick; a step CompassDocs can't see (a setting in the
 * vendor's console) leaves it undefined and keeps its number.
 */
export interface ConnectStep {
  id: string;
  title: ReactNode;
  body?: ReactNode;
  /** Values to paste into the vendor's console, each with its own copy button. */
  copy?: { label: string; value: string }[];
  /** The vendor's page for this step (opens in a new tab). */
  link?: { href: string; label: string };
  done?: boolean;
}

type DeviceCodeProps = Omit<Parameters<typeof MsDeviceSetup>[0], "manualTarget">;

export type ConnectStrategy =
  | ({ kind: "device_code" } & DeviceCodeProps)
  | { kind: "checklist"; steps: ConnectStep[]; intro?: ReactNode }
  | { kind: "redirect"; href: string; label: string; blurb?: ReactNode; unavailable?: string };

export function ConnectButton({ vendor, strategy, manualTarget }: { vendor: ConnectVendor; strategy: ConnectStrategy; manualTarget?: string }) {
  if (strategy.kind === "device_code") {
    const { kind: _kind, ...rest } = strategy;
    return <MsDeviceSetup {...rest} manualTarget={manualTarget} />;
  }
  if (strategy.kind === "redirect") return <RedirectConnect vendor={vendor} {...strategy} />;
  return <ConnectChecklist vendor={vendor} steps={strategy.steps} intro={strategy.intro} />;
}

const VENDOR_NAME: Record<ConnectVendor, string> = { microsoft: "Microsoft", google: "Google", other: "your identity provider" };

function RedirectConnect({ vendor, href, label, blurb, unavailable }: { vendor: ConnectVendor; href: string; label: string; blurb?: ReactNode; unavailable?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-compass-100 bg-compass-50/50 p-3 dark:border-compass-500/40" data-connect={vendor}>
      {unavailable ? (
        <Tooltip label={unavailable}>
          <button type="button" className={buttonClass("primary")} disabled aria-describedby={`connect-${vendor}-why`}>
            {label}
          </button>
        </Tooltip>
      ) : (
        <a href={href} className={buttonClass("primary")}>
          {label}
        </a>
      )}
      <span id={`connect-${vendor}-why`} className="min-w-0 flex-1 basis-64 text-xs text-slate-500">
        {unavailable || blurb || `Signs you in at ${VENDOR_NAME[vendor]} and brings you back here.`}
      </span>
    </div>
  );
}

/**
 * The bring-your-own checklist: a numbered `ol` of steps, each a 24px
 * circle (its number, or an emerald CircleCheck once the check below says
 * it is done, with an sr-only "Done"), a title in `text-sm font-semibold`,
 * a `text-xs` body, the values to paste as mono code with a CopyButton each,
 * and the vendor's page as an external link. One status line counts what is
 * done.
 */
function ConnectChecklist({ vendor, steps, intro }: { vendor: ConnectVendor; steps: ConnectStep[]; intro?: ReactNode }) {
  const checkable = steps.filter((s) => s.done !== undefined);
  const done = checkable.filter((s) => s.done).length;
  const manual = checkable.length < steps.length;
  return (
    <div className="mb-4 rounded-lg border border-compass-100 bg-compass-50/50 p-3 dark:border-compass-500/40" data-connect={vendor} data-testid={`connect-${vendor}`}>
      {intro && <p className="mb-3 text-sm text-slate-700">{intro}</p>}
      <ol className="space-y-3">
        {steps.map((s, i) => (
          <li key={s.id} className="flex items-start gap-3" data-step={s.id} data-done={s.done ? "true" : "false"}>
            {s.done ? (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                <CircleCheck className="h-5 w-5 ink-ok" aria-hidden />
                <span className="sr-only">Done:</span>
              </span>
            ) : (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-compass-200 bg-surface text-xs font-semibold text-compass-700 tabular-nums dark:border-compass-500/40" aria-hidden>
                {i + 1}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-800">{s.title}</p>
              {s.body && <div className="mt-0.5 text-xs text-slate-600">{s.body}</div>}
              {s.copy && s.copy.length > 0 && (
                <div className="mt-1.5 flex flex-col gap-1.5">
                  {s.copy.map((c) => (
                    <div key={c.label} className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-500">{c.label}</span>
                      <code className="min-w-0 max-w-full rounded-md border border-slate-200 bg-canvas px-2 py-1 font-mono text-xs text-slate-700 [overflow-wrap:anywhere]">{c.value}</code>
                      <CopyButton text={c.value} label="Copy" />
                    </div>
                  ))}
                </div>
              )}
              {s.link && (
                <a href={s.link.href} target="_blank" rel="noreferrer" className="link mt-1 inline-flex items-center gap-1 text-xs font-medium">
                  {s.link.label}
                  <ExternalLink className="h-3 w-3" aria-hidden />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              )}
            </div>
          </li>
        ))}
      </ol>
      <p role="status" className="mt-3 border-t border-compass-100 pt-2 text-xs text-slate-500 dark:border-compass-500/40">
        {done === checkable.length
          ? manual
            ? "Everything CompassDocs can check is done. Save, then use Test sign-in."
            : "Every step is done. Save, then use Test sign-in."
          : `${done} of ${checkable.length} steps done. Each is ticked from what you fill in below.`}
      </p>
    </div>
  );
}
