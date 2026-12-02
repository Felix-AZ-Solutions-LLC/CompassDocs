"use client";

import { useEffect, useState } from "react";
import { PASSWORD_HELP, passwordProblem } from "@/lib/password-policy";
import { buttonClass } from "@/components/Button";
import { Field, FormError, Select, TextInput, Textarea } from "@/components/form";
import { useRouter } from "next/navigation";
import type { SecureCookieMode, TlsMode } from "@/lib/settings";
import { browserZone } from "@/lib/zone";

const optional = <span className="font-normal text-slate-500">(optional)</span>;

export function SetupForm({
  enterprise = false,
  proxyManaged = false,
  cloud = false,
  platformLicense = false,
  platformAiKey = false,
  initialToken = "",
}: {
  enterprise?: boolean;
  proxyManaged?: boolean;
  /** 1.21.0: cloud mode (lib/cloud): no address, HTTPS or cookie choices; the platform owns them. */
  cloud?: boolean;
  /** 1.21.0: the license key / AI key is set by the platform, so the field is left out. */
  platformLicense?: boolean;
  platformAiKey?: boolean;
  /** 1.20.27: a token passed in the address (/setup?token=…) fills the field. */
  initialToken?: string;
}) {
  const router = useRouter();
  const [setupToken, setSetupToken] = useState(initialToken);
  const [companyName, setCompanyName] = useState("");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [secureCookies, setSecureCookies] = useState<SecureCookieMode>("auto");
  const [licenseKey, setLicenseKey] = useState("");
  const [anthropicKey, setAnthropicKey] = useState("");
  const [domain, setDomain] = useState("");
  const [tlsMode, setTlsMode] = useState<TlsMode>("auto");
  const [tlsEmail, setTlsEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const [switching, setSwitching] = useState("");
  // The workspace's time zone starts as this browser's (UTC when it won't
  // say); Settings → Workspace changes it. Read after hydration.
  const [zone, setZone] = useState("");
  useEffect(() => setZone(browserZone()), []);

  /** Poll the domain's state until its HTTPS answered (true) or it went back (false); about 3 minutes at most. */
  async function waitForSwitch(name: string): Promise<boolean> {
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 5000));
      const res = await fetch("/api/admin/domain").catch(() => null);
      if (!res?.ok) continue;
      const state = await res.json().catch(() => null);
      if (!state) continue;
      if (!state.pending && state.custom_domain === name) return true;
      if (state.pending && state.pending.phase !== "verifying") return false;
    }
    return false;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const pwProblem = passwordProblem(password);
    if (pwProblem) {
      setError(pwProblem);
      return;
    }
    if (password !== confirm) {
      setError("Passwords don't match.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          setup_token: setupToken.trim(),
          username,
          name,
          email,
          password,
          company_name: companyName,
          ...(zone ? { timezone: zone } : {}),
          ...(cloud ? {} : { secure_cookies: secureCookies }),
          ...(enterprise && !platformLicense && licenseKey.trim() ? { license_key: licenseKey.trim() } : {}),
          ...(!platformAiKey && anthropicKey.trim() ? { anthropic_api_key: anthropicKey.trim() } : {}),
          ...(proxyManaged && !cloud
            ? { custom_domain: domain.trim(), tls_mode: tlsMode, tls_email: tlsEmail.trim() }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Setup failed.");
      // 1.20.29: a domain that didn't pass its check waits; Settings →
      // Domain & HTTPS says why, with Check again and Use it anyway. One
      // that passed is being switched: wait for HTTPS on it (the proxy keeps
      // this address working meanwhile), then open it (review M3).
      const d = data?.domain as { outcome?: string; domain?: string } | undefined;
      if (d?.outcome === "verifying" && d.domain) {
        setSwitching(d.domain);
        const live = await waitForSwitch(d.domain);
        if (live) {
          window.location.href = `https://${d.domain}/`;
          return;
        }
        router.push("/admin/domain");
        router.refresh();
        return;
      }
      if (d?.outcome === "applied" && d.domain) {
        window.location.href = `https://${d.domain}/`;
        return;
      }
      router.push(d?.outcome === "pending" ? "/admin/domain" : "/");
      router.refresh();
    } catch (e: any) {
      setError(e.message);
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <FormError>{error}</FormError>

      {/* 1.20.27 (security review M11): only the operator can read the server log. */}
      <Field
        label="Setup token"
        help={
          cloud ? (
            "The setup token CompassDocs Cloud gave you with your workspace's address."
          ) : (
            <>
              Printed in the server log when CompassDocs starts. Run{" "}
              <code className="font-mono">docker compose logs app</code> on the server and look for &ldquo;setup token&rdquo;.
            </>
          )
        }
      >
        <TextInput
          value={setupToken}
          onChange={(e) => setSetupToken(e.target.value)}
          autoFocus={!initialToken}
          autoComplete="off"
          spellCheck={false}
          placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
          className="font-mono"
          maxLength={200}
          required
        />
      </Field>

      <Field
        label={<>Company / workspace name {optional}</>}
        help={zone ? `Times show in ${zone.replaceAll("_", " ")}, this browser's time zone. You can change it later in Settings → Workspace.` : undefined}
      >
        <TextInput
          value={companyName}
          onChange={(e) => setCompanyName(e.target.value)}
          autoFocus={!!initialToken}
          placeholder="CompassDocs"
          maxLength={80}
        />
      </Field>

      <div className="border-t border-slate-100 pt-4">
        <p className="mb-3 text-sm font-medium text-slate-700">Your admin account</p>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name">
              <TextInput
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                placeholder="Jane Doe"
              />
            </Field>
            <Field label="Username">
              <TextInput
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                placeholder="jane"
              />
            </Field>
          </div>
          <Field label={<>Email {optional}</>}>
            <TextInput
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              placeholder="jane@company.com"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Password" error={password && passwordProblem(password) ? PASSWORD_HELP : undefined}>
              <TextInput
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                placeholder={PASSWORD_HELP}
              />
            </Field>
            <Field label="Confirm password" error={confirm && confirm !== password ? "Passwords don't match." : undefined}>
              <TextInput
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="new-password"
              />
            </Field>
          </div>
        </div>
      </div>

      {!platformAiKey && (
      <div className="border-t border-slate-100 pt-4">
        <Field
          label={<>Anthropic API key {optional}</>}
          help="Enables AI answers and proofreading. Search works without it — you can also add or change the key later under Settings → AI."
        >
          <TextInput
            type="password"
            value={anthropicKey}
            onChange={(e) => setAnthropicKey(e.target.value)}
            autoComplete="off"
            placeholder="sk-ant-…"
            spellCheck={false}
          />
        </Field>
      </div>
      )}

      {enterprise && !platformLicense && (
        <div className="border-t border-slate-100 pt-4">
          <Field label={<>Enterprise license key {optional}</>}>
            <Textarea
              value={licenseKey}
              onChange={(e) => setLicenseKey(e.target.value)}
              placeholder="Paste your license key to activate Enterprise features now — or add it later under Settings → License."
              className="h-20 font-mono text-xs"
              spellCheck={false}
            />
          </Field>
        </div>
      )}

      {proxyManaged && !cloud && (
        <div className="border-t border-slate-100 pt-4">
          <p className="mb-1 text-sm font-medium text-slate-700">Domain &amp; HTTPS (optional)</p>
          <p className="mb-3 text-xs text-slate-500">
            Point a DNS record at this server, then set it up here. You can also do this later
            under Settings → Domain &amp; HTTPS. CompassDocs checks that the name reaches this
            server before switching to it; until then this address keeps working.
          </p>
          <div className="space-y-3">
            <Field label="Domain">
              <TextInput
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="docs.example.com"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
            </Field>
            {domain.trim() && (
              <>
                <Field
                  label="HTTPS"
                  help={
                    <>
                      Automatic HTTPS needs a <strong>public</strong> domain resolving to this
                      server with ports 80/443 reachable. Use self-signed for internal/LAN domains.
                    </>
                  }
                >
                  <Select value={tlsMode} onChange={(e) => setTlsMode(e.target.value as TlsMode)}>
                    <option value="auto">Automatic HTTPS — Let&rsquo;s Encrypt (public DNS)</option>
                    <option value="internal">Self-signed — internal CA (LAN / internal DNS)</option>
                    <option value="off">Plain HTTP (TLS handled elsewhere)</option>
                  </Select>
                </Field>
                {tlsMode === "auto" && (
                  <Field label={<>Contact email {optional}</>} help="For certificate renewal notices.">
                    <TextInput
                      type="email"
                      value={tlsEmail}
                      onChange={(e) => setTlsEmail(e.target.value)}
                      placeholder="admin@example.com"
                    />
                  </Field>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {!proxyManaged && !cloud && (
        <div className="border-t border-slate-100 pt-4">
          <Field
            label="How will you reach this server?"
            help={
              <>
                Controls the login cookie&rsquo;s <code className="font-mono">Secure</code> flag.
                Leave on Automatic unless you&rsquo;re sure — you can change it later under
                Settings → Domain &amp; HTTPS.
              </>
            }
          >
            <Select
              value={secureCookies}
              onChange={(e) => setSecureCookies(e.target.value as SecureCookieMode)}
            >
              <option value="auto">Automatic — detect HTTP vs HTTPS (recommended)</option>
              <option value="always">Always over HTTPS (I have a certificate)</option>
              <option value="never">Plain HTTP only (internal / no HTTPS)</option>
            </Select>
          </Field>
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        className={buttonClass("primary", "md", "w-full")}
      >
        {switching ? `Switching to ${switching}…` : loading ? "Creating…" : "Create account & get started"}
      </button>
    </form>
  );
}
