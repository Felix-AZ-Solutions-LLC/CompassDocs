"use client";

import { useEffect, useRef, useState } from "react";
import { PASSWORD_HELP, passwordProblem } from "@/lib/password-policy";
import { buttonClass } from "@/components/Button";
import { Chip, labelCase } from "@/components/Chip";
import { Table, Th, Td, TABLE_HEAD_ROW, TR } from "@/components/Table";
import { Download, FileCheck, Mail, Plus, ShieldOff, Trash2, Unlink, UserCheck, UserCog, UserX, UsersRound, VenetianMask } from "lucide-react";
import { BulkBar, BulkButton } from "@/components/BulkBar";
import { MoreMenu } from "@/components/MoreMenu";
import { useRouter } from "next/navigation";
import { ROLE_ORDER, ROLE_LABEL, ROLE_BLURB } from "@/lib/types";
import type { User, Role } from "@/lib/types";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import { confirmDialog, formDialog, promptDialog } from "@/components/Dialog";
import { Field, SectionEmpty, Select, TextInput } from "@/components/form";
import { ListFilter } from "@/components/ListFilter";
import { useAction } from "@/lib/use-action";
import { USERS_BULK_MAX, skippedInWords, type UsersBulkResult } from "@/lib/users-bulk-shared";
import { text, useListParam } from "@/lib/use-list-state";

export function UsersClient({
  users,
  currentUserId,
  extraRoles,
  attestations,
  canAnonymise = false,
  recordLinks = false,
  canExportPersonalData = false,
  bulk = { change: false, groups: [] },
}: {
  users: User[];
  currentUserId: number;
  /**
   * Roles each user holds beyond their ladder rung, by user id (0.97). The
   * dropdown below shows only `users.role`, which since 0.93 is one source of
   * someone's access rather than all of it — a Viewer can hold a custom role
   * that opens an admin section, and this page would have said "Viewer".
   */
  extraRoles?: Record<number, string[]>;
  /** Attestation records per user id (1.10.0): the erasure action shows only where there is one. */
  attestations?: Record<number, number>;
  /** Whether the viewer may anonymise compliance records (licence + user.delete + compliance.program_manage). */
  canAnonymise?: boolean;
  /** Each row links to the person's compliance record (F3, 1.14.0): policy_ack licensed and the viewer opens the Compliance section. */
  recordLinks?: boolean;
  /** "Download personal data" on each row (1.19.1): the viewer holds user.delete, as the export route requires. */
  canExportPersonalData?: boolean;
  /** 1.29.14: what this person may do to several at once: set a role or disable (user.update_role), add to one of these groups (group.update). */
  bulk?: { change: boolean; groups: { id: number; name: string }[] };
}) {
  // The filter state sits here so the ListFilter's count and the table rows
  // always agree.
  const [query, setQuery] = useListParam("q", text());
  const [creating, setCreating] = useState(false);
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? users.filter((u) =>
        `${u.name} ${u.username} ${u.email} ${u.role}`.toLowerCase().includes(needle)
      )
    : users;

  // One primary create action, top-right of the intro row (STYLEGUIDE
  // §Vocabulary); the form it opens sits above the list it adds to.
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-900">Users</h2>
        <div className="flex flex-wrap items-center gap-2">
          <AutoLinkButton />
          {!creating && (
            <button onClick={() => setCreating(true)} className={buttonClass("primary")}>
              <Plus className="h-4 w-4" aria-hidden /> Add user
            </button>
          )}
        </div>
      </div>
      {creating && <CreateUser onClose={() => setCreating(false)} />}
      <ListFilter
        value={query}
        onChange={setQuery}
        label="Filter users"
        placeholder="Filter by name, username, email, or role…"
        shown={visible.length}
        total={users.length}
        noun="users"
        className="mb-3"
      />
      <UserTable
        extraRoles={extraRoles}
        attestations={attestations}
        canAnonymise={canAnonymise}
        recordLinks={recordLinks}
        canExportPersonalData={canExportPersonalData}
        bulk={bulk}
        users={visible}
        currentUserId={currentUserId}
        filtered={needle.length > 0}
      />
    </div>
  );
}

function UserTable({
  extraRoles,
  attestations,
  canAnonymise,
  recordLinks,
  canExportPersonalData,
  bulk,
  users,
  currentUserId,
  filtered,
}: {
  extraRoles?: Record<number, string[]>;
  attestations?: Record<number, number>;
  canAnonymise: boolean;
  recordLinks: boolean;
  canExportPersonalData: boolean;
  bulk: { change: boolean; groups: { id: number; name: string }[] };
  users: User[];
  currentUserId: number;
  filtered: boolean;
}) {
  // One action per row at a time; the row stays dimmed until the refreshed
  // page commits, so a changed role or status never flickers back.
  const { run, isBusy, busy } = useAction();

  // Several at once (1.29.14): the checked rows the filter shows.
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const checks = bulk.change || bulk.groups.length > 0;
  const chosen = users.filter((u) => picked.has(u.id));
  const allChosen = users.length > 0 && chosen.length === users.length;
  const head = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (head.current) head.current.indeterminate = chosen.length > 0 && !allChosen;
  }, [chosen.length, allChosen]);
  const over = chosen.length > USERS_BULK_MAX ? `Up to ${USERS_BULK_MAX} people at a time.` : undefined;
  const count = chosen.length === 1 ? "1 person" : `${chosen.length} people`;
  const includesMe = chosen.some((u) => u.id === currentUserId);
  // Said before a role or an account changes: the caller is left out, and an identity provider may have its own say.
  const caveats = [
    includesMe ? "Your own account is left as it is." : "",
    chosen.some((u) => u.auth_provider !== "local") ? "Some of them sign in through your identity provider. If it also manages accounts here, its next update can change this again." : "",
  ].filter(Boolean);

  const sendBulk = (body: Record<string, unknown>) =>
    fetch("/api/admin/users/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  async function runBulk(key: string, body: Record<string, unknown>, say: (n: string) => string, done: string, fallback: string) {
    let r: UsersBulkResult | null = null;
    const ok = await run(
      key,
      async () => {
        const res = await sendBulk({ ...body, ids: chosen.map((u) => u.id) });
        if (res.ok) r = await res.clone().json().catch(() => null);
        return res;
      },
      { fallback }
    );
    const got = r as UsersBulkResult | null;
    if (!ok || !got) return;
    setPicked(new Set());
    const left = skippedInWords(got.skipped);
    if (got.changed === 0) {
      toast(left ? "error" : "ok", left ? `Nothing changed. ${left}` : "Nothing to change: it was already so for everyone chosen.");
      return;
    }
    const n = got.changed === 1 ? "1 person" : `${got.changed} people`;
    const text = [say(n), left].filter(Boolean).join(" ");
    const { undo } = got;
    if (!undo) toast("ok", text);
    else
      toastUndo(
        text,
        async () => {
          const res = await sendBulk({ undo });
          const back = res.ok ? ((await res.clone().json().catch(() => null)) as UsersBulkResult | null) : null;
          if (back?.skipped.length) toast("error", skippedInWords(back.skipped));
          return res;
        },
        { done, fallback: "Couldn't undo that." }
      );
  }

  async function bulkRole() {
    const v = await formDialog({
      title: `Change the role of ${count}`,
      body: ["Everyone chosen gets the same role, now. Roles they hold beyond it stay.", ...caveats].join(" "),
      fields: [{ key: "role", label: "Role", options: ROLE_ORDER.map((r) => ({ value: r, label: `${ROLE_LABEL[r]}: ${ROLE_BLURB[r]}` })) }],
      confirmLabel: `Change ${count}`,
    });
    const role = v?.role as Role | undefined;
    if (!role) return;
    // The one role that opens everything asks once more.
    if (role === "admin" && !(await confirmDialog({ title: `Make ${count} administrators?`, body: "Each of them can change every setting, and every account.", confirmLabel: "Make administrators", danger: true }))) return;
    await runBulk("bulk-role", { action: "role", role }, (n) => `${n} ${n === "1 person" ? "has" : "have"} the role ${ROLE_LABEL[role]} now.`, "Their roles are back as they were.", "Couldn't change the roles.");
  }

  async function bulkDisable() {
    const ok = await confirmDialog({
      title: `Disable ${count}?`,
      body: [`They're signed out now and can't sign in until they're enabled again. What they wrote stays.`, ...caveats].join(" "),
      confirmLabel: `Disable ${count}`,
      danger: true,
    });
    if (!ok) return;
    await runBulk("bulk-disable", { action: "disable" }, (n) => `${n} ${n === "1 person" ? "is" : "are"} disabled and signed out.`, "They're active again and can sign in.", "Couldn't disable them.");
  }

  async function bulkGroup() {
    const v = await formDialog({
      title: `Add ${count} to a group`,
      body: "They get what the group gives: its spaces, its roles, and the policies it has to confirm. Groups synced from your directory are filled there, so they aren't listed.",
      fields: [{ key: "group", label: "Group", options: bulk.groups.map((g) => ({ value: String(g.id), label: g.name })) }],
      confirmLabel: `Add ${count}`,
    });
    const group = bulk.groups.find((g) => String(g.id) === v?.group);
    if (!group) return;
    await runBulk("bulk-group", { action: "group", group_id: group.id }, (n) => `${n} added to ${group.name}.`, `Out of ${group.name} again.`, "Couldn't add them to the group.");
  }

  function send(id: number, body: Record<string, unknown>) {
    return fetch(`/api/admin/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }
  function patch(id: number, body: Record<string, unknown>, opts: { fallback: string; ok?: string }) {
    return run(id, () => send(id, body), opts);
  }

  // The select is controlled from server state (`value={u.role}`), so on
  // cancel React snaps it back to the old role on its own — nothing to reset.
  async function changeRole(u: User, role: Role) {
    if (role === u.role) return;
    const name = u.name || u.username;
    const demotingSelf = u.id === currentUserId && u.role === "admin" && role !== "admin";
    const ok = await confirmDialog({
      title: `Change ${name}'s role to ${ROLE_LABEL[role]}?`,
      body: demotingSelf ? "You will lose access to the settings console." : ROLE_BLURB[role],
      confirmLabel: "Change role",
      danger: demotingSelf,
    });
    if (!ok) return;
    await patch(u.id, { role }, {
      fallback: "Couldn't change the role.",
      ok: `Role changed to ${ROLE_LABEL[role]}.`,
    });
  }

  async function toggleStatus(u: User) {
    if (u.status !== "active") {
      await patch(u.id, { status: "active" }, { fallback: "Couldn't enable the user.", ok: "User enabled." });
      return;
    }
    // 1.29.14: signing somebody out in the middle of their work asks first; the Undo stays for second thoughts.
    if (
      !(await confirmDialog({
        title: `Disable ${u.name || u.username}?`,
        body: "They're signed out now and can't sign in until the account is enabled again. What they wrote stays.",
        confirmLabel: "Disable",
        danger: true,
      }))
    )
      return;
    let token: string | undefined;
    const ok = await run(
      u.id,
      async () => {
        const res = await send(u.id, { status: "disabled" });
        if (res.ok) token = (await res.clone().json().catch(() => ({})))?.undo;
        return res;
      },
      { fallback: "Couldn't disable the user." }
    );
    if (!ok) return;
    // Undo sends the server's token back, not a plain Enable: that would ask
    // the person to confirm every policy afresh.
    const name = u.name || u.username;
    if (token) {
      toastUndo(`${name} is disabled and signed out.`, () => send(u.id, { undo: token }), {
        done: `${name} is active again and can sign in.`,
        fallback: "Couldn't enable the user again.",
      });
    } else toast("ok", "User disabled.");
  }

  async function resetPassword(u: User) {
    const pw = await promptDialog({
      title: `Set a temporary password for ${u.username}`,
      body: "They'll be asked to change it on their next sign-in.",
      label: "Temporary password",
      type: "password",
      confirmLabel: "Set password",
      validate: (v) => (passwordProblem(v) ? PASSWORD_HELP : undefined),
    });
    if (!pw) return;
    await patch(u.id, { resetPassword: pw }, {
      fallback: "Couldn't set the temporary password.",
      ok: "Temporary password set.",
    });
  }

  // An administrator's save confirms the address (1.16.0): an email its
  // owner typed links to single sign-on and matches synced groups only
  // after this, so saving it unchanged is how one is confirmed. The
  // dialog asks for the ownership check that confirming stands for.
  async function editEmail(u: User) {
    const email = await promptDialog({
      title: `Email for ${u.username}`,
      body:
        u.email_self_set === 1
          ? `Confirm only if this address belongs to ${u.name || u.username}. Whoever signs in through single sign-on with it will get this account. If it is someone else's, change or clear it.`
          : "Single sign-on, synced groups and the directory match this account by this address.",
      label: "Email",
      type: "email",
      initial: u.email,
      // Empty clears the address (a planted or shared one).
      required: false,
      confirmLabel: u.email_self_set === 1 ? "Confirm email" : "Save email",
      validate: (v) =>
        v.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? "That doesn't look like an email address." : undefined,
    });
    if (email === null) return;
    if (!email.trim() && !u.email) return; // nothing to clear
    await patch(u.id, { email: email.trim() }, {
      fallback: "Couldn't save the email.",
      ok: email.trim() ? "Email saved." : "Email cleared.",
    });
  }

  async function remove(u: User) {
    if (
      !(await confirmDialog({
        title: `Delete user "${u.username}"?`,
        body: "This cannot be undone.",
        confirmLabel: "Delete user",
        danger: true,
      }))
    )
      return;
    await run(u.id, () => fetch(`/api/admin/users/${u.id}`, { method: "DELETE" }), {
      fallback: "Couldn't delete the user.",
      ok: `User "${u.username}" deleted.`,
    });
  }

  // A person's data export (1.19.1, GET /api/admin/users/[id]/personal-data):
  // a JSON file of what CompassDocs holds that is theirs to receive (their
  // helpdesk requests and the public conversation). Fetched rather than
  // linked so a refusal shows as a toast, not as a downloaded error file.
  const [exporting, setExporting] = useState<number | null>(null);
  async function downloadPersonalData(u: User) {
    setExporting(u.id);
    try {
      const res = await fetch(`/api/admin/users/${u.id}/personal-data`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        toast("error", body?.error || "Couldn't export this person's data.");
        return;
      }
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? `personal-data-${u.username}.json`;
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast("ok", `Personal data for ${u.name || u.username} downloaded.`);
    } catch {
      toast("error", "Couldn't export this person's data.");
    } finally {
      setExporting(null);
    }
  }

  // The erasure path for attestation records (C5): irreversible, so it asks
  // with the username typed. The records themselves stay (counts, dates,
  // versions, hashes); only who they name is replaced. The copy names
  // exactly what anonymiseComplianceRecord rewrites (confirmation and
  // decision rows); the audit log is not rewritten, and says so.
  async function anonymise(u: User) {
    const ok = await confirmDialog({
      title: `Anonymize ${u.name || u.username}'s compliance record?`,
      body: `Replaces this person's name, email and IP address on every confirmation and decision record with "Former staff #${u.id}". Counts, dates, versions and hashes stay. Audit log entries are kept as recorded. This cannot be undone.`,
      confirmLabel: "Anonymize record",
      danger: true,
      typeToConfirm: u.username,
    });
    if (ok !== true) return;
    await run(u.id, () => fetch(`/api/admin/users/${u.id}/anonymise-compliance`, { method: "POST" }), {
      fallback: "Couldn't anonymize the compliance record.",
      ok: "Compliance record anonymized.",
    });
  }

  return (
    /* Scrolls rather than clips on a narrow screen (below ~45rem). From
       1.29.0 a row keeps one action inline and the rest in its More menu, so at 1440 the table fits its column and names never clip. */
    <>
    {chosen.length > 0 && (
      <BulkBar label="Selected users" count={chosen.length} busy={busy} onClear={() => setPicked(new Set())}>
        {bulk.change && (
          <BulkButton icon={<UserCog />} busy={isBusy("bulk-role")} disabled={busy} over={over} onClick={() => void bulkRole()}>
            Change role…
          </BulkButton>
        )}
        {bulk.groups.length > 0 && (
          <BulkButton icon={<UsersRound />} busy={isBusy("bulk-group")} disabled={busy} over={over} onClick={() => void bulkGroup()}>
            Add to group…
          </BulkButton>
        )}
        {bulk.change && (
          <BulkButton icon={<UserX />} danger busy={isBusy("bulk-disable")} disabled={busy} over={over} onClick={() => void bulkDisable()}>
            Disable…
          </BulkButton>
        )}
      </BulkBar>
    )}
    <div className="rounded-xl border border-slate-200 bg-surface shadow-xs">
      <Table scroll minWidth="42rem" aria-busy={busy}>
        <thead className={TABLE_HEAD_ROW}>
          <tr>
            {checks && (
              <Th fit>
                <input
                  ref={head}
                  type="checkbox"
                  aria-label={filtered ? "Select all users shown" : "Select all users"}
                  checked={allChosen}
                  disabled={users.length === 0}
                  onChange={() => setPicked(allChosen ? new Set() : new Set(users.map((u) => u.id)))}
                />
              </Th>
            )}
            <Th>User</Th>
            <Th>Role</Th>
            <Th fit>Status</Th>
            <Th fit align="right">Actions</Th>
          </tr>
        </thead>
        <tbody>
          {users.length === 0 && (
            <tr>
              <td colSpan={checks ? 5 : 4} className="px-4 py-10 text-center">
                <SectionEmpty>{filtered ? "No users match your filter." : "No users yet."}</SectionEmpty>
              </td>
            </tr>
          )}
          {users.map((u) => (
            <tr key={u.id} className={`${TR} ${isBusy(u.id) ? "opacity-50" : ""} ${picked.has(u.id) ? "bg-compass-50/60" : ""}`.trim()}>
              {checks && (
                <Td fit>
                  <input
                    type="checkbox"
                    aria-label={`Select ${u.name || u.username}`}
                    checked={picked.has(u.id)}
                    onChange={(e) => setPicked((was) => new Set(e.target.checked ? [...was, u.id] : [...was].filter((id) => id !== u.id)))}
                  />
                </Td>
              )}
              {/* w-full max-w-0: the column takes the spare width and its
                  lines truncate inside it, so one long email never pushes
                  the actions off the table; min-w-48 keeps it readable when
                  a row carries every action (the table scrolls instead). */}
              <Td className="w-full min-w-48 max-w-0">
                <div className="truncate font-medium text-slate-800">
                  {u.name || u.username}
                  {u.id === currentUserId && (
                    <span className="ml-2 text-xs font-normal text-slate-500">(you)</span>
                  )}
                </div>
                <div className="truncate text-xs text-slate-500">@{u.username}</div>
                {u.email && (
                  <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500">
                    <span className="min-w-0 truncate" title={u.email}>
                      {u.email}
                    </span>
                    {u.email_self_set === 1 && (
                      <Chip
                        tone="warn"
                        size="sm"
                        className="shrink-0"
                        tabIndex={0}
                        data-tt="Typed by this person on their profile. Before confirming it (Email…), check it is theirs: single sign-on gives this account to whoever signs in with the address."
                        data-tt-wrap=""
                      >
                        Unconfirmed
                      </Chip>
                    )}
                  </div>
                )}
              </Td>
              <Td>
                <Select
                  value={u.role}
                  onChange={(e) => changeRole(u, e.target.value as Role)}
                  disabled={isBusy(u.id)}
                  aria-label={`Role for ${u.name || u.username}`}
                  dense
                  className="w-auto rounded-md px-2 py-1"
                >
                  {ROLE_ORDER.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </option>
                  ))}
                </Select>
                {(extraRoles?.[u.id] ?? []).length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {extraRoles![u.id].map((label) => (
                      <span
                        key={label}
                        className="rounded bg-compass-50 px-1.5 py-0.5 text-2xs font-medium text-compass-700"
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                )}
              </Td>
              <Td fit>
                <Chip tone={u.status === "active" ? "ok" : "neutral"}>{labelCase(u.status)}</Chip>
              </Td>
              <Td fit>
                <div className="flex items-center justify-end gap-1.5 text-xs">
                  <button
                    onClick={() => resetPassword(u)}
                    disabled={isBusy(u.id)}
                    className={buttonClass("secondary", "sm")}
                  >
                    Reset password
                  </button>
                  <MoreMenu
                    name={u.name || u.username}
                    width="w-64"
                    disabled={isBusy(u.id)}
                    items={[
                      { key: "email", label: "Email…", icon: <Mail />, onClick: () => editEmail(u) },
                      // Their own account they can't disable: someone else would have to let them back in.
                      u.id !== currentUserId && {
                        key: "status",
                        label: u.status === "active" ? "Disable…" : "Enable",
                        icon: u.status === "active" ? <UserX /> : <UserCheck />,
                        tt: u.status === "active" ? "They're signed out and can't sign in until the account is enabled again" : undefined,
                        onClick: () => toggleStatus(u),
                      },
                      u.totp_enabled === 1 && {
                        key: "2fa",
                        label: "Reset 2FA…",
                        icon: <ShieldOff />,
                        tt: "Clear this user's authenticator (lost-device recovery)",
                        onClick: async () => {
                          if (
                            !(await confirmDialog({
                              title: `Reset two-factor auth for ${u.username}?`,
                              body: "They'll sign in with just their password and can re-enroll.",
                              confirmLabel: "Reset two-factor",
                              danger: true,
                            }))
                          )
                            return;
                          await patch(u.id, { reset2fa: true }, {
                            fallback: "Couldn't reset two-factor auth.",
                            ok: "Two-factor auth cleared.",
                          });
                        },
                      },
                      (u.auth_provider === "oidc" || u.auth_provider === "saml") && {
                        key: "unlink-sso",
                        label: "Unlink from single sign-on…",
                        icon: <Unlink />,
                        tt: "For someone whose sign-in at your identity provider was replaced: their next sign-in links this account again, by email",
                        onClick: async () => {
                          if (
                            !(await confirmDialog({
                              title: `Unlink ${u.username} from single sign-on?`,
                              body: u.email
                                ? `They're signed out everywhere. The next person to sign in through your identity provider with ${u.email} gets this account.`
                                : "They're signed out everywhere. This account has no email address, so add one before they sign in again.",
                              confirmLabel: "Unlink",
                              danger: true,
                            }))
                          )
                            return;
                          await patch(u.id, { unlinkSso: true }, {
                            fallback: "Couldn't unlink the account.",
                            ok: "Unlinked. Their next sign-in links it again.",
                          });
                        },
                      },
                      recordLinks && { key: "record", label: "Compliance record", icon: <FileCheck />, href: `/compliance/person/${u.id}` },
                      canAnonymise &&
                        u.id !== currentUserId &&
                        (attestations?.[u.id] ?? 0) > 0 && {
                          key: "anon",
                          label: "Anonymize compliance record…",
                          icon: <VenetianMask />,
                          danger: true,
                          tt: "Replace their name, email and IP on every attestation record; counts, dates, versions and hashes stay",
                          onClick: () => anonymise(u),
                        },
                      canExportPersonalData && {
                        key: "export",
                        label: exporting === u.id ? "Downloading personal data…" : "Download personal data",
                        icon: <Download />,
                        tt: "A JSON file of what CompassDocs holds about this person: their helpdesk requests with the public conversation, and their own messages on requests they were copied on",
                        disabled: exporting === u.id,
                        onClick: () => void downloadPersonalData(u),
                      },
                      u.id !== currentUserId && { key: "delete", label: "Delete…", icon: <Trash2 />, danger: true, onClick: () => remove(u) },
                    ]}
                  />
                </div>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
    </>
  );
}

const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;

/** The inline "Add a user" form; the Add user button that opens it lives in
 *  the page's intro row. */
function CreateUser({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("viewer");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);

  // Once the errors have rendered, focus the first invalid control.
  useEffect(() => {
    if (attempt > 0) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempt]);

  // The same rules the API enforces, shown inline once a submit has been
  // attempted — before, the server clamped and the toast said "created".
  const errors = {
    username: !username.trim()
      ? "A username is required."
      : !USERNAME_RE.test(username.trim().toLowerCase())
        ? "3–32 characters: letters, numbers, dot, dash, underscore."
        : undefined,
    email: email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "That doesn't look like an email address." : undefined,
    password: passwordProblem(password) ? PASSWORD_HELP : undefined,
  };
  const invalid = Boolean(errors.username || errors.email || errors.password);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (invalid) {
      setAttempt((n) => n + 1);
      return;
    }
    setSaving(true);
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, name, email, role, password }),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) {
      toast("error", data?.error || "Could not create user.");
      return;
    }
    toast("ok", `User "${username}" created.`);
    setUsername("");
    setName("");
    setEmail("");
    setPassword("");
    setRole("viewer");
    setTried(false);
    onClose();
    router.refresh();
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="mb-4 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
      <h3 className="mb-3 font-semibold text-slate-900">Add a user</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Username" error={tried ? errors.username : undefined}>
          <TextInput
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="jdoe"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
          />
        </Field>
        <Field label="Full name">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Doe" autoComplete="off" />
        </Field>
        <Field label="Email" error={tried ? errors.email : undefined}>
          <TextInput
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="jane@company.com"
            autoComplete="off"
          />
        </Field>
        <Field label="Role">
          <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLE_ORDER.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]} — {ROLE_BLURB[r]}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Temporary password"
          className="sm:col-span-2"
          error={tried ? errors.password : undefined}
          help={`${PASSWORD_HELP} The user changes it on first login.`}
        >
          <TextInput
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
        </Field>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className={buttonClass("primary")}
        >
          {saving ? "Creating…" : "Create user"}
        </button>
        <button
          type="button"
          onClick={onClose}
          className={buttonClass("ghost")}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}


function AutoLinkButton() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      onClick={async () => {
        setBusy(true);
        const res = await fetch("/api/admin/users/link-directory", { method: "POST" });
        setBusy(false);
        if (res.ok) {
          const d = await res.json();
          toast("ok", d.linked === 0 ? "All accounts already linked." : `Linked ${d.linked} account${d.linked === 1 ? "" : "s"}.`);
        } else {
          toast("error", "Auto-link failed.");
        }
      }}
      disabled={busy}
      data-tt="Match accounts to people-directory entries by SSO identity or email — powers profile links and article bylines."
      data-tt-wrap=""
      className={buttonClass("secondary")}
    >
      {busy ? "Linking…" : "Auto-link directory"}
    </button>
  );
}
