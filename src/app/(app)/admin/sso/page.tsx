import { cookies, headers } from "next/headers";
import { requireSettingsSection, SESSION_COOKIE } from "@/lib/auth";
import { getSsoConfig, ssoAuthority } from "@/lib/sso-config";
import { getSamlConfig, samlConfigured, samlSpUrls } from "@/lib/saml-config";
import { adminsOutsideBreakGlass, countLocalPasswords, getSetting, listUsers, sessionSid, ssoLinkedAccounts } from "@/lib/db";
import { ADMIN_KEYS, breakGlassIds } from "@/lib/sign-in-security";
import { duoView } from "@/lib/duo-view";
import { eePresent, featureEnabled, featureEnforced } from "@/lib/ee";
import { SsoSettings } from "@/components/SsoSettings";
import { SamlPanel } from "@/components/SamlPanel";
import { SsoRelink } from "@/components/SsoRelink";
import { ScimPanel } from "@/components/ScimPanel";
import { scimAdminStatus } from "@/lib/scim";
import { DuoSettings } from "@/components/DuoSettings";
import { SettingsPage } from "@/components/SettingsPage";

import { settingsMetadata } from "@/lib/settings-sections";
import { workspaceOrigin } from "@/lib/workspace-origin";
export const dynamic = "force-dynamic";
export const metadata = settingsMetadata("/admin/sso");

export default async function SsoAdminPage() {
  const user = await requireSettingsSection("/admin/sso");
  // The Duo sign-in check (1.20.5): its saved settings, whether THIS session has passed its test, and the accounts the bypass list can name.
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
  const [duo, people] = await Promise.all([duoView(user.id, token ? sessionSid(token) : ""), listUsers()]);
  const duoUsers = people
    .filter((u) => u.status === "active" || duo.bypass_user_ids.includes(u.id))
    .map((u) => ({ id: u.id, label: u.name || u.username, sublabel: `${u.username} · ${u.role}${u.status === "active" ? "" : " · disabled"}` }));
  const h = await headers();
  const proto = h.get("x-forwarded-proto") || "http";
  const host = h.get("x-forwarded-host") || h.get("host") || "localhost";
  const [cfg, samlCfg, samlOrigin, bundled, enabled, secretExpires, scim] =
    await Promise.all([
      getSsoConfig(),
      getSamlConfig(),
      // SAML's URLs come from the configured address only (null: none set, and the panel says so).
      workspaceOrigin(),
      Promise.resolve(eePresent()),
      featureEnabled("sso"),
      getSetting("sso_secret_expires"),
      // The SCIM card's state, as GET /api/admin/scim answers it (1.20.27: with the setup with Microsoft).
      scimAdminStatus(`${proto}://${host}/api/scim/v2`),
    ]);

  // 1.20.27 (security review H1): the break-glass accounts SSO only still lets in with a password.
  const breakGlass = await breakGlassIds();
  const localPasswords = await countLocalPasswords(breakGlass);
  // 1.20.27 (second review M5, M7): the administrators SSO only keeps out, and a lapsed licence's limits.
  const outside = await adminsOutsideBreakGlass(breakGlass);
  const lapsed = !enabled && (await featureEnforced("sso"));
  const breakGlassUsers = people
    .filter((u) => u.status === "active" || breakGlass.includes(u.id))
    .map((u) => ({ id: u.id, label: u.name || u.username, sublabel: `${u.username} · ${u.role}${u.status === "active" ? "" : " · disabled"}` }));
  const sp = samlOrigin ? samlSpUrls(samlOrigin) : { entityId: "", acs: "", metadata: "" };
  // "Let everyone link again": the accounts a move to another identity provider would leave linked to the old one.
  const linked = bundled ? (await ssoLinkedAccounts(ADMIN_KEYS)).length : 0;

  return (
    <SettingsPage href="/admin/sso">
    <>
      <SsoSettings
        initial={{
          enabled,
          secret_expires: secretExpires || "",
          bundled,
          sso_enabled: cfg.enabled,
          tenant: cfg.tenant,
          client_id: cfg.clientId,
          has_secret: Boolean(cfg.clientSecret),
          authority: cfg.authority,
          effective_authority: ssoAuthority(cfg),
          auto_provision: cfg.autoProvision,
          default_role: cfg.defaultRole,
          allowed_domains: cfg.allowedDomains.join(", "),
          sso_only: cfg.ssoOnly,
          // 1.24.0: the card's identity provider picker.
          vendor: cfg.vendor,
          break_glass_user_ids: breakGlass,
          local_password_count: localPasswords,
          admins_outside_break_glass: outside.map((a) => a.name || a.username),
          lapsed,
        }}
        users={breakGlassUsers}
        viewerId={user.id}
      />
      <SamlPanel
        initial={{
          enabled,
          bundled,
          saml_enabled: samlCfg.enabled,
          idp_sso_url: samlCfg.idpSsoUrl,
          idp_issuer: samlCfg.idpIssuer,
          idp_cert: samlCfg.idpCert,
          auto_provision: samlCfg.autoProvision,
          default_role: samlCfg.defaultRole,
          allowed_domains: samlCfg.allowedDomains.join(", "),
          button_label: samlCfg.buttonLabel,
          configured: samlConfigured(samlCfg),
          has_address: Boolean(samlOrigin),
          sp_entity_id: sp.entityId,
          sp_acs_url: sp.acs,
          sp_metadata_url: sp.metadata,
        }}
      />
      {linked > 0 && <SsoRelink count={linked} />}
      {bundled && <ScimPanel initial={scim} />}
      <DuoSettings initial={duo} users={duoUsers} />
    </>
    </SettingsPage>
  );
}
