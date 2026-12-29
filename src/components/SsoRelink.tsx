"use client";

// Settings → Single sign-on, "Changed identity provider?" (1.28.1): single
// sign-on never moves an account from the identity it is linked to to
// another one, so after a move to a new provider or tenant this lets every
// account but the administrators' link again by email.

import { useRouter } from "next/navigation";
import { useState } from "react";
import { buttonClass } from "@/components/Button";
import { confirmDialog } from "@/components/Dialog";
import { toast } from "@/components/Toasts";

export function SsoRelink({ count }: { count: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const accounts = `${count} account${count === 1 ? "" : "s"}`;

  async function relink() {
    if (
      !(await confirmDialog({
        title: `Unlink ${accounts} from single sign-on?`,
        body: "They're signed out, and each links again by email the next time its owner signs in. Administrators stay as they are.",
        confirmLabel: "Unlink accounts",
        danger: true,
      }))
    )
      return;
    setBusy(true);
    const res = await fetch("/api/admin/sso/unlink", { method: "POST" }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      toast("error", data?.error || "Couldn't unlink the accounts.");
      return;
    }
    toast("ok", `Unlinked ${data.unlinked} account${data.unlinked === 1 ? "" : "s"}. The next sign-in links each one again.`);
    router.refresh();
  }

  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs" data-testid="sso-relink">
      <div className="min-w-0 flex-1 basis-72">
        <h3 className="font-semibold text-slate-900">Changed identity provider?</h3>
        <p className="mt-0.5 text-sm text-slate-500">
          {accounts} {count === 1 ? "is" : "are"} linked to the sign-in you use now. After moving to another provider or
          tenant, unlink them so people can sign in with the new one.
        </p>
      </div>
      <button type="button" onClick={() => void relink()} disabled={busy} className={buttonClass("secondary")}>
        {busy ? "Unlinking…" : "Let everyone link again…"}
      </button>
    </div>
  );
}
