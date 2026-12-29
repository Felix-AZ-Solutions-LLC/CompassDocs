"use client";

// SAML 2.0 IdP settings — sibling of the Entra/OIDC panel on Settings → SSO.
// The IdP certificate is public-key material (not write-only like the OIDC
// client secret). Shares the "sso" license entitlement with OIDC.
//
// 1.24.0: "Set up with Google Workspace", a closed <details> (open once the
// imported issuer is Google's) holding Google's custom SAML app steps as a
// ConnectButton checklist, each ticked from the fields.

import { useState } from "react";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { SaveRow } from "@/components/SaveRow";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { EnterpriseBadge } from "@/components/Chip";
import { buttonClass } from "@/components/Button";
import type { Role } from "@/lib/types";
import { Field, Select, TextInput, Textarea, Toggle } from "@/components/form";
import { toast } from "@/components/Toasts";
import { Button } from "@/components/Button";
import { ConnectButton, type ConnectStep } from "./ConnectButton";

/** Google's SAML issuer ("https://accounts.google.com/o/saml2?idpid=…"). */
export function isGoogleSamlIssuer(issuer: string): boolean {
  return /^https:\/\/accounts\.google\.com\/o\/saml2(\?|$)/.test(issuer.trim());
}

export interface SamlState {
  enabled: boolean; // bundled AND licensed
  bundled: boolean;
  saml_enabled: boolean;
  idp_sso_url: string;
  idp_issuer: string;
  idp_cert: string;
  auto_provision: boolean;
  default_role: Role;
  allowed_domains: string;
  button_label: string;
  configured: boolean;
  /** The workspace has an address of its own; SAML is refused without one. */
  has_address: boolean;
  sp_entity_id: string;
  sp_acs_url: string;
  sp_metadata_url: string;
}

const urlCls = "block select-all rounded-md bg-slate-100 px-2 py-1 font-mono text-xs text-slate-700";

export function SamlPanel({ initial }: { initial: SamlState }) {
  const [s, setSRaw] = useState<SamlState>(initial);
  const [metaXml, setMetaXml] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);

  const { dirty, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(JSON.stringify(s));
  useLeaveGuard(dirty, hasUnsavedChanges);
  const setS = (v: SamlState) => { markDirty(); setSRaw(v); };

  const configured = Boolean(s.idp_sso_url && s.idp_issuer && s.idp_cert);

  async function save(patch: Record<string, unknown>) {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/saml", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) toast("error", data?.error || "Could not save.");
      else {
        markClean();
        setSRaw(data.state as SamlState);
        setMetaXml("");
        toast("ok", "SAML settings saved.");
      }
    } catch {
      toast("error", "Could not save.");
    }
    setSaving(false);
  }

  function saveAll() {
    void save({
      idp_sso_url: s.idp_sso_url.trim(),
      idp_issuer: s.idp_issuer.trim(),
      idp_cert: s.idp_cert.trim(),
      auto_provision: s.auto_provision,
      default_role: s.default_role,
      allowed_domains: s.allowed_domains,
      button_label: s.button_label,
    });
  }

  if (!s.bundled || !s.enabled) return null; // the Entra panel already shows the upsell/license notice

  return (
    <div id="saml" className="scroll-mt-6 mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
      <div className="mb-1 flex items-center gap-2">
        <h3 className="font-semibold text-slate-900">SAML 2.0</h3>
        <EnterpriseBadge />
      </div>
      <p className="mb-4 text-sm text-slate-500">
        Connect any SAML identity provider — Okta, OneLogin, Google Workspace, ADFS, and friends.
        Works alongside (or instead of) Microsoft sign-in above; both share the{" "}
        <code className="font-mono text-xs">sso</code> entitlement.
      </p>

      {/* SP values the IdP admin needs */}
      {!s.has_address ? (
        <div className="notice-warn mb-4 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm" role="note" data-testid="saml-no-address">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p>
            SAML sign-in stays off until your workspace has an address: its entity ID and ACS URL are built from it. Set it
            under{" "}
            <Link href="/admin/domain" className="link font-medium">
              Settings → Domain &amp; HTTPS
            </Link>
            , or with <code className="font-mono text-xs">COMPASSDOCS_BASE_URL</code> on the server.
          </p>
        </div>
      ) : (
        <div className="mb-4 grid gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600 sm:grid-cols-2">
          <div>
            <span className="mb-1 block font-medium text-slate-500">Entity ID / metadata URL</span>
            <span className={urlCls}>{s.sp_metadata_url}</span>
          </div>
          <div>
            <span className="mb-1 block font-medium text-slate-500">ACS URL (POST)</span>
            <span className={urlCls}>{s.sp_acs_url}</span>
          </div>
        </div>
      )}

      {s.has_address && <GoogleSamlSteps s={s} onLabel={() => { setS({ ...s, button_label: "Sign in with Google" }); setShowAdvanced(true); }} />}

      {/* Quick fill from IdP metadata */}
      <div className="mb-4">
        <Field label="Paste your IdP’s metadata XML to fill the fields below">
          <div className="flex gap-2">
            <Textarea
              value={metaXml}
              onChange={(e) => setMetaXml(e.target.value)}
              rows={2}
              placeholder="<EntityDescriptor …>"
              className="font-mono text-xs"
              spellCheck={false}
            />
            <button
              onClick={() => save({ idp_metadata_xml: metaXml })}
              disabled={saving || !metaXml.trim()}
              className="shrink-0 self-start rounded-lg bg-slate-700 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Import
            </button>
          </div>
        </Field>
      </div>

      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="IdP sign-on URL">
            <TextInput
              type="url"
              value={s.idp_sso_url}
              onChange={(e) => setS({ ...s, idp_sso_url: e.target.value })}
              placeholder="https://idp.example.com/app/…/sso/saml"
              className="font-mono"
              spellCheck={false}
            />
          </Field>
          <Field label="IdP issuer (entity ID)">
            <TextInput
              type="text"
              value={s.idp_issuer}
              onChange={(e) => setS({ ...s, idp_issuer: e.target.value })}
              placeholder="http://www.okta.com/exk…"
              className="font-mono"
              spellCheck={false}
            />
          </Field>
        </div>
        <Field label="IdP signing certificate (PEM or base64)">
          <Textarea
            value={s.idp_cert}
            onChange={(e) => setS({ ...s, idp_cert: e.target.value })}
            rows={3}
            placeholder="-----BEGIN CERTIFICATE-----"
            className="font-mono text-xs"
            spellCheck={false}
          />
        </Field>

        <button
          onClick={() => setShowAdvanced(!showAdvanced)}
          className="text-xs font-medium text-slate-500 hover:text-slate-700"
        >
          {showAdvanced ? "▾" : "▸"} Provisioning &amp; appearance
        </button>
        {showAdvanced && (
          <div className="space-y-3 rounded-lg border border-slate-200 p-3">
            <Toggle
              label="Create an account on first sign-in (JIT provisioning)"
              checked={s.auto_provision}
              onChange={(next) => setS({ ...s, auto_provision: next })}
            />
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Default role">
                <Select
                  value={s.default_role}
                  onChange={(e) => setS({ ...s, default_role: e.target.value as Role })}
                >
                  <option value="viewer">Viewer</option>
                  <option value="editor">Editor</option>
                  <option value="approver">Approver</option>
                </Select>
              </Field>
              <div className="sm:col-span-2">
                <Field label="Allowed email domains (comma-separated, empty = any)">
                  <TextInput
                    type="text"
                    value={s.allowed_domains}
                    onChange={(e) => setS({ ...s, allowed_domains: e.target.value })}
                    placeholder="example.com, example.org"
                  />
                </Field>
              </div>
            </div>
            <div>
              <Field label="Login button label" size="sm">
                <TextInput
                  type="text"
                  value={s.button_label}
                  onChange={(e) => setS({ ...s, button_label: e.target.value })}
                  maxLength={40}
                />
              </Field>
            </div>
          </div>
        )}
      </div>

      <SaveRow dirty={dirty} busy={saving} onSave={saveAll} label="Save" className="border-t border-slate-200 pt-3">
        <Toggle
          label="Enabled on the login page"
          checked={s.saml_enabled}
          disabled={saving || (!configured && !s.saml_enabled)}
          onChange={(next) => void save({ saml_enabled: next })}
        />
        {s.saml_enabled && configured && (
          <a
            href="/api/ee/saml/login"
            className="text-sm font-medium text-compass-600 underline underline-offset-2 hover:text-compass-700"
          >
            Test sign-in
          </a>
        )}
      </SaveRow>
    </div>
  );
}

/** Google Workspace's custom SAML app, step by step (1.24.0). */
function GoogleSamlSteps({ s, onLabel }: { s: SamlState; onLabel: () => void }) {
  const google = isGoogleSamlIssuer(s.idp_issuer);
  const steps: ConnectStep[] = [
    {
      id: "app",
      title: "Add a custom SAML app in the Google Admin console",
      body: <>Apps, then Web and mobile apps, then Add app, then Add custom SAML app. Name it CompassDocs.</>,
      link: { href: "https://admin.google.com/ac/apps/unified", label: "Open Web and mobile apps" },
      done: google,
    },
    {
      id: "metadata",
      title: "Download the IdP metadata and import it here",
      body: <>On Google Identity Provider details, choose Download metadata, then paste the file into the box below and press Import.</>,
      done: google && Boolean(s.idp_cert && s.idp_sso_url),
    },
    {
      id: "sp",
      title: "Enter CompassDocs as the service provider",
      body: (
        <>
          Paste these two, set Name ID format to EMAIL and Name ID to Basic Information, Primary email. Leave Signed response off.
        </>
      ),
      copy: [
        { label: "ACS URL", value: s.sp_acs_url },
        { label: "Entity ID", value: s.sp_metadata_url },
      ],
      // Set in Google's console: nothing here can see it.
    },
    {
      id: "attributes",
      title: "Map the names (optional)",
      body: (
        <>
          Under Attribute mapping, map First name to <code className="font-mono">givenName</code> and Last name to{" "}
          <code className="font-mono">surname</code>, so new accounts carry people&rsquo;s names.
        </>
      ),
    },
    {
      id: "access",
      title: "Turn user access on",
      body: <>In the app&rsquo;s User access, turn it on for everyone, or for the organizational units that should sign in. It can take a few minutes to apply.</>,
    },
    {
      id: "label",
      title: "Name the button and save",
      body: (
        <div className="flex flex-wrap items-center gap-2">
          <span>Set the login button to say Sign in with Google, save, turn it on and use Test sign-in.</span>
          {s.button_label !== "Sign in with Google" && (
            <Button variant="secondary" size="sm" onClick={onLabel}>
              Use &ldquo;Sign in with Google&rdquo;
            </Button>
          )}
        </div>
      ),
      done: s.button_label === "Sign in with Google",
    },
  ];
  return (
    <details className="mb-4 rounded-lg border border-slate-200 bg-surface text-left" open={google} data-testid="saml-google">
      <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-slate-800">Set up with Google Workspace</summary>
      <div className="px-3 pb-1">
        <ConnectButton vendor="google" manualTarget="saml" strategy={{ kind: "checklist", steps }} />
      </div>
    </details>
  );
}
