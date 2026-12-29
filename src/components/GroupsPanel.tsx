"use client";

// Admin → Groups. Groups bundle users so private spaces can be shared with a
// team at a time: create them by hand, or (enterprise + Microsoft 365 sync)
// import them from Microsoft Entra and keep membership in sync.

import { useState } from "react";
import { openRow, useListParam } from "@/lib/use-list-state";
import { chipClass, EnterpriseBadge } from "@/components/Chip";
import { buttonClass } from "@/components/Button";
import { SettingsLink } from "@/components/SettingsLink";
import { confirmDialog } from "@/components/Dialog";
import { useRouter } from "next/navigation";
import { UsersRound, RefreshCw, CloudDownload, Trash2, Pencil, Plus, X } from "lucide-react";
import { MoreMenu } from "@/components/MoreMenu";
import { EntityPicker } from "@/components/EntityPicker";
import { controlClass, SectionEmpty, TextInput } from "@/components/form";
import { toast } from "@/components/Toasts";
import { toastUndo } from "@/components/toast-undo";
import { useFormatDate } from "./SettingsProvider";
import { useAction } from "@/lib/use-action";

type GroupRow = {
  id: number;
  name: string;
  source: string;
  external_id: string | null;
  last_synced_at: string | null;
  member_count: number;
  space_count: number;
};
type Member = { id: number; username: string; name: string; email: string; role: string };
type UserOption = Member;
type EntraGroup = { id: string; name: string; imported: boolean };

export function GroupsPanel({
  initial,
  users,
  entra,
}: {
  initial: GroupRow[];
  users: UserOption[];
  entra: { bundled: boolean; licensed: boolean; configured: boolean };
}) {
  const router = useRouter();
  const [groups, setGroups] = useState<GroupRow[]>(initial);
  const [open, setOpen] = useListParam("group", openRow());
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { run, isBusy } = useAction();

  async function refresh() {
    const res = await fetch("/api/admin/groups");
    if (res.ok) setGroups((await res.json()).groups);
    router.refresh();
  }

  async function create() {
    const name = newName.trim();
    if (name.length < 2) {
      setError("Give the group a name (at least 2 characters).");
      return;
    }
    setBusy(true);
    setError("");
    const res = await fetch("/api/admin/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    setBusy(false);
    if (!res.ok) {
      toast("error", (await res.json().catch(() => ({}))).error || "Could not create the group.");
      return;
    }
    setNewName("");
    setCreating(false);
    toast("ok", `Group “${name}” created.`);
    await refresh();
  }

  function cancelCreate() {
    setCreating(false);
    setNewName("");
    setError("");
  }

  async function remove(g: GroupRow) {
    setError("");
    const warn =
      g.space_count > 0
        ? `It is granted on ${g.space_count} private space${g.space_count === 1 ? "" : "s"} — members will lose access.`
        : undefined;
    if (
      !(await confirmDialog({
        title: `Delete the group “${g.name}”?`,
        body: warn,
        confirmLabel: "Delete",
        danger: true,
      }))
    )
      return;
    // refresh() below reloads the list and the route itself.
    const ok = await run(g.id, () => fetch(`/api/admin/groups/${g.id}`, { method: "DELETE" }), {
      fallback: "Couldn't delete the group.",
      ok: `Group “${g.name}” deleted.`,
      refresh: false,
    });
    if (!ok) return;
    if (open === g.id) setOpen(null);
    await refresh();
  }

  return (
    <div className="space-y-6">
      {/* One primary create action, top-right of the intro row; the inline
          form it reveals sits above the list it adds to. */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <p className="mt-1 max-w-2xl text-sm text-slate-500">
          Groups control who can see private spaces (<SettingsLink href="/admin/spaces" />). Add users by hand, or
          import groups from Microsoft Entra to keep membership synced with your directory.
        </p>
        {!creating && (
          <button onClick={() => setCreating(true)} className={buttonClass("primary")}>
            <Plus className="h-4 w-4" aria-hidden /> New group
          </button>
        )}
      </div>

      {error && (
        <div className="notice-error rounded-lg border px-3 py-2 text-sm">
          {error}
        </div>
      )}
      {creating && (
        <div className="flex flex-wrap gap-2 rounded-xl border border-compass-200 bg-compass-50/40 p-4">
          <TextInput
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") create();
              if (e.key === "Escape") cancelCreate();
            }}
            className="min-w-56 flex-1"
            placeholder="New group name — e.g. Engineering, HR, Leadership"
            aria-label="New group name"
            maxLength={80}
            autoFocus
          />
          <button
            onClick={create}
            disabled={busy}
            className={buttonClass("primary")}
          >
            Create group
          </button>
          <button type="button" onClick={cancelCreate} className={buttonClass("ghost")}>
            Cancel
          </button>
        </div>
      )}

      <div className="space-y-2">
        {groups.map((g) => (
          <GroupCard
            key={g.id}
            group={g}
            users={users}
            expanded={open === g.id}
            onToggle={() => setOpen(open === g.id ? null : g.id)}
            onChanged={refresh}
            onDelete={() => remove(g)}
            deleting={isBusy(g.id)}
          />
        ))}
        {groups.length === 0 && !creating && (
          <SectionEmpty
            className="py-6"
            action={{ label: "Create your first group", onClick: () => setCreating(true) }}
          >
            No groups yet — create one, then grant it on a private space.
          </SectionEmpty>
        )}
      </div>

      <EntraSection entra={entra} onImported={refresh} />
    </div>
  );
}

function GroupCard({
  group,
  users,
  expanded,
  onToggle,
  onChanged,
  onDelete,
  deleting = false,
}: {
  group: GroupRow;
  users: UserOption[];
  expanded: boolean;
  onToggle: () => void;
  onChanged: () => Promise<void>;
  onDelete: () => void;
  /** True while this group's delete is in flight. */
  deleting?: boolean;
}) {
  const fmt = useFormatDate();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(group.name);

  async function load() {
    const res = await fetch(`/api/admin/groups/${group.id}`);
    if (res.ok) setMembers((await res.json()).members);
  }

  const send = (body: Record<string, unknown>) =>
    fetch(`/api/admin/groups/${group.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  async function patch(body: Record<string, unknown>) {
    const res = await send(body);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast("error", data.error || "Could not update the group.");
      return false;
    }
    setMembers(data.members);
    const token: string | undefined = data.undo;
    if (token) {
      // The server's token, not a plain "add": that would date the person's
      // read confirmations afresh.
      const gone = (members ?? []).find((m) => m.id === body.removeUserId);
      const who = gone ? gone.name || gone.username : "The member";
      toastUndo(`${who} removed from ${group.name}.`, () => send({ undo: token }), {
        done: `${who} is back in ${group.name}.`,
        fallback: "Couldn't add them back.",
        refresh: false,
        after: async (ok) => {
          if (ok) await Promise.all([load(), onChanged()]);
        },
      });
    } else {
      toast("ok", "name" in body ? "Group renamed." : "addUserId" in body ? "Member added." : "Member removed.");
    }
    await onChanged();
    return true;
  }

  const synced = group.source === "entra";
  const available = users.filter((u) => !(members ?? []).some((m) => m.id === u.id));

  return (
    <div className="rounded-xl border border-slate-200 bg-surface shadow-xs">
      <div className="flex items-center gap-3 p-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-compass-50 text-compass-600">
          <UsersRound className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {renaming ? (
              <span className="flex items-center gap-1">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={controlClass(false, "py-1")}
                  maxLength={80}
                  autoFocus
                  onKeyDown={async (e) => {
                    if (e.key === "Enter" && (await patch({ name: name.trim() }))) setRenaming(false);
                    if (e.key === "Escape") setRenaming(false);
                  }}
                />
                <button
                  onClick={async () => {
                    if (await patch({ name: name.trim() })) setRenaming(false);
                  }}
                  className="rounded-md bg-compass-600 px-2 py-1 text-xs font-semibold text-white"
                >
                  Save
                </button>
                <button onClick={() => setRenaming(false)} data-tt="Cancel" aria-label="Cancel renaming" className="p-1 text-slate-400 hover:text-slate-600">
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ) : (
              <span className="truncate font-medium text-slate-900">{group.name}</span>
            )}
            <span
              className={`rounded-full px-1.5 py-0.5 text-xs font-medium ${
                synced ? "bg-sky-50 text-sky-700" : "bg-slate-100 text-slate-500"
              }`}
            >
              {synced ? "Entra · synced" : "Manual"}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            {group.member_count} member{group.member_count === 1 ? "" : "s"}
            {group.space_count > 0 &&
              ` · grants access to ${group.space_count} space${group.space_count === 1 ? "" : "s"}`}
            {synced && group.last_synced_at &&
              ` · synced ${fmt.dateTime(group.last_synced_at)}`}
          </p>
        </div>
        <button
          onClick={() => {
            onToggle();
            if (!expanded && members === null) void load();
          }}
          className={buttonClass("secondary")}
        >
          {expanded ? "Close" : "Members"}
        </button>
        <MoreMenu
          name={group.name}
          size="md"
          disabled={deleting}
          items={[
            !synced && {
              key: "rename",
              label: "Rename",
              icon: <Pencil />,
              disabled: renaming,
              onClick: () => {
                setName(group.name);
                setRenaming(true);
              },
            },
            { key: "delete", label: "Delete…", icon: <Trash2 />, danger: true, onClick: onDelete },
          ]}
        />
      </div>

      {expanded && (
        <div className="border-t border-slate-100 p-3">
          {synced && (
            <p className="mb-2 rounded-md bg-sky-50 px-2.5 py-1.5 text-xs text-sky-700">
              This group syncs from Microsoft Entra — manual changes here are overwritten on the
              next sync.
            </p>
          )}
          {members === null ? (
            <p className="text-sm text-slate-500">Loading members…</p>
          ) : (
            <>
              <ul className="divide-y divide-slate-100">
                {members.map((m) => (
                  <li key={m.id} className="flex items-center gap-2 py-1.5 text-sm">
                    <span className="font-medium text-slate-800">{m.name || m.username}</span>
                    <span className="text-xs text-slate-500">{m.email || m.username}</span>
                    <span className={chipClass("neutral", "md", "ml-auto")}>
                      {m.role}
                    </span>
                    <button
                      onClick={() => patch({ removeUserId: m.id })}
                      className="rounded-md p-1 text-slate-400 hover-danger"
                      data-tt="Remove from group" aria-label="Remove from group"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
                {members.length === 0 && (
                  <li>
                    <SectionEmpty className="py-2">No members yet.</SectionEmpty>
                  </li>
                )}
              </ul>
              <div className="mt-2">
                <EntityPicker
                  options={available.map((u) => ({
                    id: u.id,
                    label: u.name || u.username,
                    sublabel: u.email || u.username,
                  }))}
                  onPick={(id) => void patch({ addUserId: id })}
                  placeholder="Add a user — search by name or email…"
                />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function EntraSection({
  entra,
  onImported,
}: {
  entra: { bundled: boolean; licensed: boolean; configured: boolean };
  onImported: () => Promise<void>;
}) {
  const [browsing, setBrowsing] = useState(false);
  const [available, setAvailable] = useState<EntraGroup[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function browse() {
    setBrowsing(true);
    setBusy(true);
    const res = await fetch("/api/ee/directory/groups");
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      toast("error", data.error || "Could not load groups from Microsoft Entra.");
      setAvailable([]);
      return;
    }
    setAvailable(data.groups ?? []);
    setPicked([]);
  }

  async function importPicked() {
    setBusy(true);
    const res = await fetch("/api/ee/directory/groups/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: picked }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      toast("error", data.error || "Import failed.");
      return;
    }
    setBrowsing(false);
    setAvailable(null);
    toast(
      "ok",
      `Imported ${data.imported} group${data.imported === 1 ? "" : "s"} from Microsoft Entra (${data.matched} member${data.matched === 1 ? "" : "s"} matched to CompassDocs users).`
    );
    await onImported();
  }

  async function syncAll() {
    setBusy(true);
    const res = await fetch("/api/ee/directory/groups/sync", { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      toast("error", data.error || "Sync failed.");
      return;
    }
    toast(
      "ok",
      `Synced ${data.groups} group${data.groups === 1 ? "" : "s"} (${data.matched} member${data.matched === 1 ? "" : "s"} matched).`
    );
    await onImported();
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <CloudDownload className="h-4 w-4 text-compass-600" />
            Microsoft Entra groups
            <EnterpriseBadge />
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Import security groups from your Microsoft 365 tenant and keep their membership in
            sync. Members are matched to CompassDocs accounts by SSO identity or email.
          </p>
        </div>
        {entra.bundled && entra.licensed && entra.configured && (
          <div className="flex shrink-0 gap-2">
            <button
              onClick={syncAll}
              disabled={busy}
              className={buttonClass("secondary")}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
              Sync now
            </button>
            <button
              onClick={browse}
              disabled={busy}
              className={buttonClass("primary")}
            >
              Browse groups
            </button>
          </div>
        )}
      </div>

      {!entra.bundled ? (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500">
          This is the community edition — Entra group sync ships in the enterprise image
          (compassdocs-ee).
        </p>
      ) : !entra.licensed ? (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500">
          Your license doesn't include Microsoft 365 directory sync — contact support to add it.
        </p>
      ) : !entra.configured ? (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500">
          Connect Microsoft 365 first under <SettingsLink href="/admin/directory" /> — group sync reuses the same app registration (it also needs the GroupMember.Read.All
          application permission, which the one-click setup grants).
        </p>
      ) : null}

      {browsing && available !== null && (
        <div className="mt-3 rounded-lg border border-slate-200 p-3">
          {available.length === 0 ? (
            <SectionEmpty>No groups found in the tenant.</SectionEmpty>
          ) : (
            <div className="max-h-64 space-y-1 overflow-y-auto">
              {available.map((g) => (
                <label
                  key={g.id}
                  className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm ${
                    g.imported ? "text-slate-500" : "cursor-pointer text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={g.imported}
                    checked={g.imported || picked.includes(g.id)}
                    onChange={() =>
                      setPicked((prev) =>
                        prev.includes(g.id) ? prev.filter((x) => x !== g.id) : [...prev, g.id]
                      )
                    }
                    className="h-3.5 w-3.5 accent-compass-600"
                  />
                  {g.name}
                  {g.imported && <span className="text-xs">already imported</span>}
                </label>
              ))}
            </div>
          )}
          <div className="mt-3 flex gap-2">
            <button
              onClick={importPicked}
              disabled={busy || picked.length === 0}
              className={buttonClass("primary")}
            >
              {busy ? "Importing…" : `Import ${picked.length || ""} selected`}
            </button>
            <button
              onClick={() => {
                setBrowsing(false);
                setAvailable(null);
              }}
              className={buttonClass("secondary")}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
