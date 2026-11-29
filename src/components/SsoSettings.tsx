"use client";

// Admin › Single sign-on. Three states, mirroring the directory Graph panel:
// community build → upsell; enterprise build without the `sso` entitlement →
// license nudge; licensed → the OIDC configuration form.
//
// 1.24.0 (Google Workspace parity R1): the card picks its identity provider,
// Microsoft · Google · Other, a `Segmented` that sets the vendor the API has
// had since 0.96 (lib/sso-config). Each shows its own way to connect
// (components/ConnectButton): Microsoft's one-click setup, Google's steps as
// a checklist ticked from the fields, or the issuer of any other OIDC
// provider. Google sets the sign-in button to "Sign in with Google" and, with
// the Workspace domain filled in, passes it to Google as `hd`. A workspace
// saved before with a custom authority under Microsoft opens on Other, which
// is what it already was (its button said "Sign in with single sign-on").

import { useState } from "react";
import { SaveRow } from "@/components/SaveRow";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { Check, ShieldAlert, UserX } from "lucide-react";
import { EntityPicker, type PickerOption } from "@/components/EntityPicker";
import { Button } from "@/components/Button";
import { confirmDialog } from "@/components/Dialog";
import { EnterpriseBadge } from "@/components/Chip";
import { buttonClass } from "@/components/Button";
import { ConnectButton, type ConnectStep } from "./ConnectButton";
import { Segmented } from "@/components/Segmented";
import { Field, TextInput, Toggle } from "@/components/form";
import { GOOGLE_OIDC_AUTHORITY } from "@/lib/sso-vendor";
import { LicenseGate } from "@/components/LicenseGate";
import { toast } from "@/components/Toasts";

export interface SsoState {
  enabled: boolean; // bundled AND licensed
  bundled: boolean;
  sso_enabled: boolean;
  tenant: string;
  client_id: string;
  has_secret: boolean;
  authority: string;
  effective_authority: string;
  auto_provision: boolean;
  default_role: string;
  allowed_domains: string;
  sso_only: boolean;
  secret_expires: string;
  /** 1.20.27 (security review H1): the accounts that may still sign in with a password while SSO only is on. */
  break_glass_user_ids?: number[];
  /** Accounts other than those that still have a password ("Remove local passwords" would clear them). */
  local_password_count?: number;
  /** Administrators with a password who are not break-glass: SSO only keeps them out (second review M5). */
  admins_outside_break_glass?: string[];
  /** The licence lapsed (second review M7): SSO keeps working, and only relaxing changes save. */
  lapsed?: boolean;
  /** 1.24.0: the saved identity vendor (absent before: "microsoft"). */
  vendor?: "microsoft" | "google" | "generic";
}

type Picker = "microsoft" | "google" | "generic";

/** The picker's first position: the saved vendor, except Microsoft with a custom authority, which signs in as "Other" already. */
export function initialPicker(s: Pick<SsoState, "vendor" | "authority">): Picker {
  const v = s.vendor ?? "microsoft";
  return v === "microsoft" && s.authority ? "generic" : v;
}

/** The login button's words for a picker position. */
export function buttonWords(p: Picker): string {
  return p === "google" ? "Sign in with Google" : p === "microsoft" ? "Sign in with Microsoft" : "Sign in with single sign-on";
}

/** A Google OAuth client ID: digits, a dash, letters and digits, then .apps.googleusercontent.com. */
export const GOOGLE_CLIENT_ID = /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/i;

export function SsoSettings({ initial, users = [], viewerId }: { initial: SsoState; users?: PickerOption[]; viewerId?: number }) {
  const [s, setSRaw] = useState(initial);
  const [secret, setSecretRaw] = useState("");
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);

  const [picker, setPickerRaw] = useState<Picker>(initialPicker(initial));
  const [savedPicker, setSavedPicker] = useState<Picker>(initialPicker(initial));
  const { dirty, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(JSON.stringify([s, secret, picker]));
  useLeaveGuard(dirty, hasUnsavedChanges);
  // User edits dirty the form; what the server hands back does not.
  const setS = (v: typeof s) => { markDirty(); setSRaw(v); };
  const setSecret = (v: string) => { markDirty(); setSecretRaw(v); };
  const setPicker = (p: Picker) => {
    markDirty();
    setPickerRaw(p);
  };

  const header = (
    <div>
      <h2 className="text-lg font-semibold text-slate-900">OpenID Connect (OIDC)</h2>
      <p className="mb-4 text-sm text-slate-500">
        Let your team sign in with Microsoft Entra ID, Google Workspace or any OIDC provider instead of a
        CompassDocs password.
      </p>
    </div>
  );

  if (!s.bundled) {
    return (
      <div>
        {header}
        {/* Community build: there is no licence to open, so no button. */}
        <LicenseGate feature="SSO">
          Sign in with Microsoft Entra ID or Google Workspace, auto-provision accounts, and enforce SSO-only
          login. See{" "}
          <a href="https://compassdocs.io/pricing" className="link font-medium">
            pricing
          </a>
          .
        </LicenseGate>
      </div>
    );
  }

  // A lapsed licence keeps the form (second review M7): SSO only can be turned off, the break-glass list changed, the secret rotated.
  const lapsed = !s.enabled && Boolean(s.lapsed);
  if (!s.enabled && !lapsed) {
    return (
      <div>
        {header}
        {/* Settings → SSO is an admin page, so the viewer can open License too. */}
        <LicenseGate feature="SSO" entitlement="sso" canManage>
          This Enterprise build supports it, but your license doesn&rsquo;t include it yet.
        </LicenseGate>
      </div>
    );
  }

  async function save() {
    setSaving(true);
    // A lapsed licence saves only what it may (second review M7): SSO only, the break-glass list and a new secret.
    const body = lapsed
      ? { sso_only: s.sso_only, break_glass_user_ids: s.break_glass_user_ids ?? [], ...(secret ? { client_secret: secret } : {}) }
      : {
          sso_enabled: s.sso_enabled,
          vendor: picker,
          // Microsoft derives the authority from the tenant and Google has its own: only Other keeps an issuer.
          tenant: picker === "microsoft" ? s.tenant : "",
          client_id: s.client_id,
          ...(secret ? { client_secret: secret } : {}),
          authority: picker === "generic" ? s.authority : "",
          auto_provision: s.auto_provision,
          default_role: s.default_role,
          allowed_domains: s.allowed_domains,
          sso_only: s.sso_only,
          break_glass_user_ids: s.break_glass_user_ids ?? [],
        };
    const res = await fetch("/api/admin/sso", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setSaving(false);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast("error", data?.error || "Could not save.");
      return;
    }
    markClean();
    if (data?.state) {
      setSRaw(data.state);
      setSavedPicker(initialPicker(data.state));
      setPickerRaw(initialPicker(data.state));
    }
    setSecretRaw("");
    toast("ok", "Single sign-on settings saved.");
  }

  async function removePasswords() {
    const n = s.local_password_count ?? 0;
    const ok = await confirmDialog({
      title: `Remove ${n} local password${n === 1 ? "" : "s"}?`,
      body: "Every account except the break-glass accounts and the administrators loses its password, and with it its API tokens and connected apps. People keep signing in with single sign-on. Administrators keep their passwords, because they are never linked to single sign-on, but only the break-glass ones can sign in while SSO only is on. It can't be undone: a password can only be set again by an administrator's reset.",
      confirmLabel: "Remove passwords",
      danger: true,
      typeToConfirm: "REMOVE",
    });
    if (ok !== true) return;
    setRemoving(true);
    const res = await fetch("/api/admin/sso/remove-passwords", { method: "POST" });
    setRemoving(false);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast("error", data?.error || "Could not remove the passwords.");
      return;
    }
    setSRaw({ ...s, local_password_count: 0 });
    toast("ok", `Removed ${data.removed ?? 0} local password${data.removed === 1 ? "" : "s"}.`);
  }

  const redirectUri =
    typeof window !== "undefined" ? `${window.location.origin}/api/ee/sso/callback` : "…/api/ee/sso/callback";
  const hasSecret = Boolean(s.has_secret || secret);
  // What the login flow needs for the provider on screen (lib/sso-config ssoConfigured).
  const configured = Boolean(s.client_id && hasSecret && (picker === "google" ? true : picker === "microsoft" ? s.tenant : s.authority));
  const domains = s.allowed_domains.split(",").map((d) => d.trim()).filter(Boolean);
  const googleSteps: ConnectStep[] = [
    {
      id: "consent",
      title: "Set up the consent screen as Internal",
      body: (
        <>
          In the Google Cloud console, in a project of your organization, open Google Auth Platform and choose <b>Internal</b> as the audience.
          Only accounts in your Google Workspace can then sign in, and Google needs no app verification.
        </>
      ),
      link: { href: "https://console.cloud.google.com/auth/overview", label: "Open Google Auth Platform" },
      done: GOOGLE_CLIENT_ID.test(s.client_id.trim()),
    },
    {
      id: "client",
      title: "Create a Web application client",
      body: <>Under Clients, create a client of type Web application, and add this as its authorized redirect URI.</>,
      copy: [{ label: "Redirect URI", value: redirectUri }],
      link: { href: "https://console.cloud.google.com/auth/clients/create", label: "Create a client" },
      done: GOOGLE_CLIENT_ID.test(s.client_id.trim()),
    },
    {
      id: "paste",
      title: "Paste its client ID and secret below",
      body: <>Google shows both once the client is made. The client ID ends in .apps.googleusercontent.com.</>,
      done: GOOGLE_CLIENT_ID.test(s.client_id.trim()) && hasSecret,
    },
    {
      id: "domain",
      title: "Enter your Google Workspace domain",
      body: (
        <>
          Google then offers only accounts at that domain (its <code className="font-mono">hd</code> hint), CompassDocs signs in only those,
          and people who type an email there on the sign-in page go straight to Google.
        </>
      ),
      done: domains.length > 0,
    },
  ];

  return (
    <div>
      {header}

      {lapsed && (
        <div className="notice-warn mb-4 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p>
            Your Enterprise license has lapsed. Single sign-on keeps working while SSO only is on, but no new accounts are created at first
            sign-in. Until it is renewed you can turn SSO only off, change the break-glass accounts or enter a new client secret, and nothing
            else.
          </p>
        </div>
      )}

      <div id="oidc" className="scroll-mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <div className="mb-1 flex items-center gap-2">
          <h3 className="font-semibold text-slate-900">OpenID Connect sign-in</h3>
          <EnterpriseBadge />
        </div>
        <p className="mb-3 text-sm text-slate-500">Choose who your people sign in with. Only one OIDC provider is used at a time; SAML below can run beside it.</p>

        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="text-xs font-medium text-slate-500" id="sso-vendor-label">
            Identity provider
          </span>
          <Segmented
            label="Identity provider"
            options={[
              { value: "microsoft", label: "Microsoft" },
              { value: "google", label: "Google" },
              { value: "generic", label: "Other" },
            ]}
            value={picker}
            onChange={(p) => {
              if (!lapsed) setPicker(p);
            }}
          />
          {picker !== savedPicker && (
            <span className="text-xs text-slate-500" data-testid="sso-vendor-pending">
              {buttonWords(savedPicker)} keeps working until you save.
            </span>
          )}
        </div>

        {picker === "microsoft" && (
          <>
            <p className="mb-3 text-sm text-slate-500" data-testid="sso-steps-microsoft">
              Register an app in Microsoft Entra (single-tenant, web platform) with redirect URI{" "}
              <code className="rounded-sm bg-slate-100 px-1 font-mono text-xs">{redirectUri}</code>, create
              a client secret, then enter the details here. No API permissions are needed — sign-in
              uses only OpenID Connect.
            </p>
            {!lapsed && (
              <ConnectButton
                vendor="microsoft"
                manualTarget="sso-fields"
                strategy={{
                  kind: "device_code",
                  startUrl: "/api/ee/sso/setup/start",
                  pollUrl: "/api/ee/sso/setup/poll",
                  refreshUrl: "/api/admin/sso",
                  blurb:
                    "Signs you in once as a tenant admin and creates the app registration, secret, and settings below — nothing to copy by hand. Since 1.20.27 the app is made from Entra's non-gallery template, so SCIM provisioning (below) can use it too.",
                  doneMessage: "Done — the Entra app was created and the settings below were filled in and enabled.",
                  onDone: (state) => {
                    markClean();
                    setSRaw(state);
                    setSavedPicker(initialPicker(state));
                    setPickerRaw(initialPicker(state));
                    setSecretRaw("");
                  },
                }}
              />
            )}
          </>
        )}

        {picker === "google" && !lapsed && (
          <ConnectButton
            vendor="google"
            manualTarget="sso-fields"
            strategy={{
              kind: "checklist",
              intro: <>Sign in with Google uses an OAuth client in your own Google Cloud project. Four steps, about five minutes:</>,
              steps: googleSteps,
            }}
          />
        )}

        {picker === "generic" && (
          <p className="mb-3 text-sm text-slate-500" data-testid="sso-steps-generic">
            Any OpenID Connect provider (Okta, Auth0, Keycloak, JumpCloud, a Microsoft national cloud…): create a web app or client with redirect URI{" "}
            <code className="rounded-sm bg-slate-100 px-1 font-mono text-xs">{redirectUri}</code> and the scopes openid, profile and email, then
            enter its issuer and client below. CompassDocs reads the issuer&rsquo;s <code className="font-mono text-xs">/.well-known/openid-configuration</code>.
          </p>
        )}

        <div id="sso-fields" className="scroll-mt-6">
          {picker === "generic" && (
            <div className="mb-3">
              <Field
                size="lg"
                label="Issuer URL"
                help={
                  s.effective_authority && savedPicker === "generic" ? (
                    <>
                      In effect: <code className="font-mono">{s.effective_authority}</code>
                    </>
                  ) : (
                    "The provider's OIDC issuer, for example https://your-org.okta.com."
                  )
                }
              >
                <TextInput
                  value={s.authority}
                  onChange={(e) => setS({ ...s, authority: e.target.value })}
                  disabled={lapsed}
                  placeholder="https://your-idp.example.com"
                  spellCheck={false}
                />
              </Field>
              {s.authority.replace(/\/+$/, "") === GOOGLE_OIDC_AUTHORITY && (
                <div className="notice-info mt-2 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm" data-testid="sso-looks-google">
                  <span className="min-w-0 flex-1 basis-64">This is Google. Choose Google for its own steps, the &ldquo;Sign in with Google&rdquo; button and the Workspace domain hint.</span>
                  {!lapsed && (
                    <Button variant="secondary" size="sm" onClick={() => setPicker("google")}>
                      Use Google
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
          <div className={`grid gap-3 ${picker === "microsoft" ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
            {picker === "microsoft" && (
              <Field label="Tenant ID">
                <TextInput
                  value={s.tenant}
                  onChange={(e) => setS({ ...s, tenant: e.target.value })}
                  disabled={lapsed}
                  placeholder="00000000-0000-…"
                  spellCheck={false}
                />
              </Field>
            )}
            <Field label="Client ID">
              <TextInput
                value={s.client_id}
                onChange={(e) => setS({ ...s, client_id: e.target.value })}
                disabled={lapsed}
                placeholder={picker === "google" ? "123456789012-abc….apps.googleusercontent.com" : "app registration id"}
                spellCheck={false}
              />
            </Field>
            <Field
              label={
                <>
                  Client secret{" "}
                  {s.has_secret && !secret ? (
                    <span className="inline-flex items-center gap-1 text-emerald-600"><Check className="h-3.5 w-3.5" aria-hidden /> (stored — paste to replace)</span>
                  ) : (
                    ""
                  )}
                </>
              }
              help={
                picker === "microsoft" && s.secret_expires && s.has_secret && !secret
                  ? `Expires ${s.secret_expires} — set a reminder to rotate it.`
                  : undefined
              }
            >
              <TextInput
                type="password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder={s.has_secret ? "••••••••" : "secret value"}
                autoComplete="off"
              />
            </Field>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-600">
          <Toggle
            label="Create accounts on first sign-in"
            checked={s.auto_provision}
            onChange={(next) => setS({ ...s, auto_provision: next })}
            disabled={lapsed}
          />
          <label className="flex items-center gap-2">
            New accounts get role
            <select
              className="rounded-lg border border-slate-200 px-2 py-1 text-sm"
              value={s.default_role}
              onChange={(e) => setS({ ...s, default_role: e.target.value })}
              disabled={lapsed}
            >
              <option value="viewer">viewer</option>
              <option value="editor">editor</option>
              <option value="approver">approver</option>
              <option value="admin">admin</option>
            </select>
          </label>
        </div>

        <div className="mt-3">
          <Field
            size="lg"
            label={
              picker === "google" ? (
                <>
                  Google Workspace domain <span className="text-slate-500">(comma-separate several)</span>
                </>
              ) : (
                <>
                  Allowed email domains{" "}
                  <span className="text-slate-500">(optional, comma-separated)</span>
                </>
              )
            }
            help={
              picker === "google"
                ? "Only accounts at these domains sign in, Google is asked to offer only them (hd), and someone who types an email at one of them goes straight to Google."
                : "Since 1.16.0 these domains also route sign-in: someone who types an email at one of them goes straight to single sign-on, new colleagues included."
            }
          >
            <TextInput
              value={s.allowed_domains}
              onChange={(e) => setS({ ...s, allowed_domains: e.target.value })}
              disabled={lapsed}
              placeholder={picker === "google" ? "district.k12.example.us" : "acme.com, acme.co.uk — blank allows any"}
              spellCheck={false}
            />
          </Field>
          {picker === "google" && domains.length === 0 && (
            <p className="mt-1 text-xs ink-warn" data-testid="sso-google-no-domain">
              Without a domain, any account your consent screen allows can sign in, and Google shows every account the person has.
            </p>
          )}
        </div>

        <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm text-slate-600">
          <Toggle
            label={`Enable “${buttonWords(picker)}” on the login page`}
            checked={s.sso_enabled}
            onChange={(next) => setS({ ...s, sso_enabled: next })}
            disabled={lapsed || (!configured && !s.sso_enabled)}
          />
          <Toggle
            label="SSO only: passwords sign in only the break-glass accounts"
            checked={s.sso_only}
            onChange={(next) => setS({ ...s, sso_only: next })}
            disabled={!s.sso_enabled || (lapsed && !s.sso_only)}
          />
          {s.sso_only && (
            <div id="break-glass" className="scroll-mt-6 border-t border-slate-100 pt-4">
              <h4 className="text-sm font-semibold text-slate-900">Break-glass accounts</h4>
              <p className="mb-2 mt-0.5 text-xs text-slate-500">
                With SSO only on, a password signs in only these accounts, at <code className="font-mono">/login?local=1</code>. Every one of
                their sign-ins is written to the audit log. Pick one or two administrators, give them long passwords and two-step sign-in,
                and keep the details somewhere safe.
              </p>
              <div className="max-w-xl">
                <EntityPicker
                  options={users}
                  value={s.break_glass_user_ids ?? []}
                  onChange={(ids) => setS({ ...s, break_glass_user_ids: ids })}
                  label="Break-glass accounts"
                  placeholder="Search people…"
                  emptyText="No account matches."
                />
              </div>
              {viewerId !== undefined && (s.break_glass_user_ids ?? []).length > 0 && !(s.break_glass_user_ids ?? []).includes(viewerId) && (
                <div className="notice-warn mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <p>
                    You aren&apos;t a break-glass account. While SSO only is on, you can&apos;t sign in again once this session ends unless your
                    account signs in with single sign-on.
                  </p>
                </div>
              )}
              {(s.admins_outside_break_glass ?? []).length > 0 && (
                <p className="mt-3 text-xs text-slate-500">
                  Administrators who can&apos;t sign in while SSO only is on (they have a password but aren&apos;t break-glass):{" "}
                  {(s.admins_outside_break_glass ?? []).join(", ")}. Add them above if they still need to get in.
                </p>
              )}
              {(s.break_glass_user_ids ?? []).length === 0 && (
                <div className="notice-warn mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <p>
                    No break-glass account. If single sign-on stops working, nobody can sign in with a password to fix it. Administrators are
                    never linked to single sign-on, so name at least one of them here.
                  </p>
                </div>
              )}
              {s.sso_only && !dirty && (s.local_password_count ?? 0) > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <Button variant="danger" size="sm" icon={<UserX />} busy={removing} onClick={() => void removePasswords()}>
                    Remove local passwords…
                  </Button>
                  <p className="min-w-0 flex-1 basis-64 text-xs text-slate-500">
                    {s.local_password_count} other account{s.local_password_count === 1 ? " still has" : "s still have"} a password
                    that can no longer sign in. Removing them also ends those accounts&apos; API tokens and app connections.
                    Administrators keep theirs.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        <SaveRow dirty={dirty} busy={saving} onSave={save} label="Save">
          {s.sso_enabled && configured && (
            <a href="/api/ee/sso/login" className={buttonClass("secondary")}>
              Test sign-in
            </a>
          )}
        </SaveRow>
      </div>
    </div>
  );
}
