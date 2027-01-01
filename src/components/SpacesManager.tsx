"use client";

import { useId, useState } from "react";
import { text, useListParam } from "@/lib/use-list-state";
import { chipClass } from "@/components/Chip";
import { buttonClass, iconButtonClass } from "@/components/Button";
import { SettingsLink } from "@/components/SettingsLink";
import { useRouter } from "next/navigation";
import { Lock, Globe, Building2, PencilRuler, ArrowDown, ArrowUp, Pencil, Plus, Trash2, X } from "lucide-react";
import { EntityPicker } from "@/components/EntityPicker";
import { Field, SectionEmpty, Select, TextInput, Toggle, rangeError } from "@/components/form";
import { ListFilter } from "@/components/ListFilter";
import { MoreMenu } from "@/components/MoreMenu";
import { toast } from "@/components/Toasts";
import { confirmDialog, promptDialog } from "@/components/Dialog";
import { SpaceIconPicker } from "./SpaceIconPicker";
import { FrontStylePicker } from "./space/FrontStylePicker";
import { frontStyle, type FrontStyle } from "@/lib/space-front-shared";
import { useAction } from "@/lib/use-action";
import { DUE_FIELDS, DUE_NUMBER_KEYS, DUE_RANGES, sanitizeLayer } from "@/lib/ack-due";
import type { DueNumberKey, PolicyDefaults } from "@/lib/ack-due";
import type { Space } from "@/lib/types";

type SpaceRow = Space & { doc_count: number };
export type GroupOption = { id: number; name: string; source: string; member_count: number };
export type EditorUserOption = { id: number; name: string; role: string };
export type CategoryOption = { id: number; name: string; position: number };
type EditorGrants = { users: Record<number, number[]>; groups: Record<number, number[]> };
export type TemplateOption = { id: number; name: string; hidden: boolean };

export function SpacesManager({
  initial,
  groups,
  users,
  templates = [],
  initialSpaceGroups,
  initialSubscriptionGroups,
  initialEditorGrants,
  initialEditorsEditAll,
  initialCategories,
  policyInherit,
  initialEditing = null,
}: {
  initial: SpaceRow[];
  groups: GroupOption[];
  users: EditorUserOption[];
  templates?: TemplateOption[];
  initialSpaceGroups: Record<number, number[]>;
  initialSubscriptionGroups: Record<number, number[]>;
  initialEditorGrants: EditorGrants;
  initialEditorsEditAll: boolean;
  initialCategories: Record<number, CategoryOption[]>;
  /** The workspace layer of the policy deadline cascade over the built-ins (E1): the "Inherit (14)" placeholders. */
  policyInherit: PolicyDefaults;
  /** 1.23.0: a space whose form opens on arrival (/admin/spaces?edit=<id>). */
  initialEditing?: number | null;
}) {
  const router = useRouter();
  const [spaces, setSpaces] = useState<SpaceRow[]>(initial);
  const [spaceGroups, setSpaceGroups] = useState<Record<number, number[]>>(initialSpaceGroups);
  const [subGroups, setSubGroups] = useState<Record<number, number[]>>(initialSubscriptionGroups);
  const [editorGrants, setEditorGrants] = useState<EditorGrants>(initialEditorGrants);
  const [editAll, setEditAll] = useState(initialEditorsEditAll);
  const [togglingEditAll, setTogglingEditAll] = useState(false);
  const [editing, setEditing] = useState<number | null>(initialEditing);
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useListParam("q", text());
  const { run, isBusy } = useAction();

  const needle = query.trim().toLowerCase();
  const visible = needle
    ? spaces.filter((s) => `${s.name} ${s.slug} ${s.description ?? ""}`.toLowerCase().includes(needle))
    : spaces;

  async function refresh() {
    const res = await fetch("/api/admin/spaces");
    if (res.ok) {
      const data = await res.json();
      setSpaces(data.spaces);
      setSpaceGroups(data.spaceGroups ?? {});
      setSubGroups(data.subscriptionGroups ?? {});
      setEditorGrants(data.editorGrants ?? { users: {}, groups: {} });
      setEditAll(Boolean(data.editorsEditAll));
    }
    router.refresh();
  }

  async function toggleEditAll(next: boolean) {
    setTogglingEditAll(true);
    const res = await fetch("/api/admin/spaces", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ editorsEditAll: next }),
    });
    setTogglingEditAll(false);
    if (res.ok) {
      setEditAll(next);
      toast("ok", "Setting saved.");
    } else {
      toast("error", (await res.json().catch(() => ({}))).error || "Could not update the setting.");
    }
  }

  async function remove(space: SpaceRow) {
    if (
      !(await confirmDialog({
        title: `Delete the space "${space.name}"?`,
        body: "Its documents move to the Trash. This cannot be undone.",
        confirmLabel: "Delete space",
        danger: true,
        // Only make them type the name when there is something to lose.
        typeToConfirm: space.doc_count > 0 ? space.name : undefined,
      }))
    )
      return;
    // refresh() below reloads the list and the route itself.
    const ok = await run(
      space.id,
      () => fetch(`/api/admin/spaces/${space.id}`, { method: "DELETE" }),
      { fallback: "Couldn't delete the space.", ok: `Space “${space.name}” deleted.`, refresh: false }
    );
    if (ok) await refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="mt-1 text-sm text-slate-500">
            Spaces group related documents — one per team, product, or topic. Public spaces are
            visible to everyone who signs in; private spaces only to admins and the groups you
            grant.
          </p>
        </div>
        {!creating && editing === null && (
          <button
            onClick={() => setCreating(true)}
            className={buttonClass("primary")}
          >
            <Plus className="h-4 w-4" aria-hidden /> New space
          </button>
        )}
      </div>

      {/* Org-level edit-rights switch */}
      <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
        <Toggle
          label="All editors can edit all spaces"
          help={
            <>
              On (default): anyone with the editor role can author in every space they can
              see, and a space&apos;s &ldquo;Who can edit&rdquo; list adds people to them. Off:
              only the people on a space&apos;s list can edit it; a space with no list stays
              open to all editors. Admins can always edit everything.
            </>
          }
          checked={editAll}
          disabled={togglingEditAll}
          onChange={toggleEditAll}
        />
      </div>

      {creating && (
        <SpaceForm
          groups={groups}
          users={users}
          templates={templates}
          grantedIds={[]}
          subscribedGroupIds={[]}
          editorUserIds={[]}
          editorGroupIds={[]}
          initialCategories={[]}
          editAllActive={editAll}
          policyInherit={policyInherit}
          onCancel={() => setCreating(false)}
          onSaved={async () => {
            setCreating(false);
            await refresh();
          }}
        />
      )}

      {spaces.length > 0 && (
        <ListFilter
          value={query}
          onChange={setQuery}
          label="Filter spaces"
          shown={visible.length}
          total={spaces.length}
          noun="spaces"
        />
      )}

      <div className="space-y-2">
        {visible.map((s) =>
          editing === s.id ? (
            <SpaceForm
              key={s.id}
              space={s}
              groups={groups}
              users={users}
              templates={templates}
              grantedIds={spaceGroups[s.id] ?? []}
              subscribedGroupIds={subGroups[s.id] ?? []}
              editorUserIds={editorGrants.users[s.id] ?? []}
              editorGroupIds={editorGrants.groups[s.id] ?? []}
              initialCategories={initialCategories[s.id] ?? []}
              editAllActive={editAll}
              policyInherit={policyInherit}
              onCancel={() => setEditing(null)}
              onSaved={async () => {
                setEditing(null);
                await refresh();
              }}
            />
          ) : (
            <div
              key={s.id}
              className="flex items-center gap-3 rounded-xl border border-slate-200 bg-surface p-3 shadow-xs"
            >
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-lg"
                style={{ backgroundColor: `${s.color}22` }}
              >
                {s.icon}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate font-medium text-slate-900">{s.name}</span>
                  <span className={chipClass("neutral")}>
                    {s.doc_count} document{s.doc_count === 1 ? "" : "s"}
                  </span>
                  {s.visibility === "private" && (
                    <span className={chipClass("warn")}>
                      <Lock className="h-3 w-3" />
                      Private
                      {(spaceGroups[s.id]?.length ?? 0) > 0 && (
                        <span className="ink-warn">
                          · {spaceGroups[s.id].length} group
                          {spaceGroups[s.id].length === 1 ? "" : "s"}
                        </span>
                      )}
                    </span>
                  )}
                  {s.visibility === "public" && (
                    <span className={chipClass("ok")}>
                      <Globe className="h-3 w-3" />
                      Public — no sign-in
                    </span>
                  )}
                  {!editAll &&
                    ((editorGrants.users[s.id]?.length ?? 0) > 0 ||
                      (editorGrants.groups[s.id]?.length ?? 0) > 0) && (
                      <span className={chipClass("label")}>
                        <PencilRuler className="h-3 w-3" />
                        Restricted editing
                      </span>
                    )}
                </div>
                {s.description && (
                  <p className="truncate text-xs text-slate-500">{s.description}</p>
                )}
              </div>
              <button
                onClick={() => setEditing(s.id)}
                disabled={isBusy(s.id)}
                className={buttonClass("secondary")}
              >
                Edit
              </button>
              <MoreMenu
                name={s.name}
                size="md"
                disabled={isBusy(s.id)}
                items={[{ key: "delete", label: "Delete…", icon: <Trash2 />, danger: true, onClick: () => remove(s) }]}
              />
            </div>
          )
        )}
        {spaces.length === 0 && !creating && (
          <SectionEmpty
            className="py-6"
            action={{ label: "Create your first space", onClick: () => setCreating(true) }}
          >
            No spaces yet — spaces are how documents get organized.
          </SectionEmpty>
        )}
        {spaces.length > 0 && visible.length === 0 && (
          <SectionEmpty className="py-6">No spaces match your filter.</SectionEmpty>
        )}
      </div>
    </div>
  );
}

function SpaceForm({
  space,
  groups,
  users,
  templates,
  grantedIds,
  subscribedGroupIds,
  editorUserIds,
  editorGroupIds,
  initialCategories,
  editAllActive,
  policyInherit,
  onCancel,
  onSaved,
}: {
  space?: SpaceRow;
  groups: GroupOption[];
  users: EditorUserOption[];
  templates: TemplateOption[];
  grantedIds: number[];
  subscribedGroupIds: number[];
  editorUserIds: number[];
  editorGroupIds: number[];
  initialCategories: CategoryOption[];
  /** True while the org-wide "all editors edit all spaces" switch is on. */
  editAllActive: boolean;
  policyInherit: PolicyDefaults;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(space?.name ?? "");
  const [description, setDescription] = useState(space?.description ?? "");
  const [icon, setIcon] = useState(space?.icon ?? "📁");
  const [color, setColor] = useState(space?.color ?? "#2e75bd");
  const [visibility, setVisibility] = useState<"public" | "internal" | "private">(
    space?.visibility ?? "internal"
  );
  const [groupIds, setGroupIds] = useState<number[]>(grantedIds);
  const [subGroupIds, setSubGroupIds] = useState<number[]>(subscribedGroupIds);
  const [edUserIds, setEdUserIds] = useState<number[]>(editorUserIds);
  const [edGroupIds, setEdGroupIds] = useState<number[]>(editorGroupIds);
  const [restrictEditing, setRestrictEditing] = useState(
    editorUserIds.length > 0 || editorGroupIds.length > 0
  );
  const [defaultTemplateId, setDefaultTemplateId] = useState<number | null>(
    space?.default_template_id ?? null
  );
  const [defaultView, setDefaultView] = useState<string>(space?.default_view ?? "front");
  const [style, setStyle] = useState<FrontStyle>(frontStyle(space?.front_style));
  const styleLabel = useId();
  // Policy defaults (E1, 1.13.0): the space layer of the deadline cascade,
  // seven numbers as typed ('' = inherit from the workspace) and the owner.
  // Saved through PATCH policy_defaults on an existing space only (POST
  // does not take them: set them after creating the space).
  const storedDefaults = sanitizeLayer(space?.policy_defaults);
  const [policyDefaults, setPolicyDefaults] = useState<Record<DueNumberKey, string>>(
    () =>
      Object.fromEntries(
        DUE_NUMBER_KEYS.map((k) => [k, storedDefaults[k] == null ? "" : String(storedDefaults[k])])
      ) as Record<DueNumberKey, string>
  );
  const [policyOwnerId, setPolicyOwnerId] = useState<number | null>(storedDefaults.owner_user_id ?? null);
  const defaultsErrors = Object.fromEntries(
    DUE_NUMBER_KEYS.map((k) => [
      k,
      policyDefaults[k] === "" ? undefined : rangeError(policyDefaults[k], DUE_RANGES[k].min, DUE_RANGES[k].max),
    ])
  ) as Record<DueNumberKey, string | undefined>;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");


  async function save() {
    if (name.trim().length < 2) {
      setError("Give the space a name (at least 2 characters).");
      return;
    }
    if (space && Object.values(defaultsErrors).some(Boolean)) {
      toast("error", "Fix the highlighted policy defaults first.");
      return;
    }
    if (visibility === "public" && space?.visibility !== "public") {
      const ok = await confirmDialog({
        title: "Make this space public?",
        body:
          "Its published documents will be readable by anyone on the internet, without " +
          "signing in, once the public site is enabled in Settings \u2192 Public site.",
        confirmLabel: "Make public",
        typeToConfirm: "PUBLIC",
      });
      if (!ok) return;
    }
    setSaving(true);
    setError("");
    const res = await fetch(space ? `/api/admin/spaces/${space.id}` : "/api/admin/spaces", {
      method: space ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: name.trim(),
        description,
        icon,
        color,
        visibility,
        groupIds: visibility === "private" ? groupIds : [],
        subscriptionGroupIds: subGroupIds,
        editorUserIds: restrictEditing ? edUserIds : [],
        editorGroupIds: restrictEditing ? edGroupIds : [],
        default_template_id: defaultTemplateId,
        default_view: defaultView,
        front_style: style,
        // Blank = null = inherit; the route refuses anything out of range.
        ...(space
          ? {
              policy_defaults: {
                ...Object.fromEntries(DUE_NUMBER_KEYS.map((k) => [k, policyDefaults[k] === "" ? null : Number(policyDefaults[k])])),
                owner_user_id: policyOwnerId,
              },
            }
          : {}),
      }),
    });
    setSaving(false);
    if (!res.ok) {
      toast("error", (await res.json().catch(() => ({}))).error || "Could not save the space.");
      return;
    }
    toast("ok", space ? "Space saved." : `Space “${name.trim()}” created.`);
    onSaved();
  }

  return (
    <div className="rounded-xl border border-compass-200 bg-compass-50/40 p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" error={error || undefined}>
          <TextInput
            value={name}
            onChange={(e) => setName(e.target.value)}
            hasError={Boolean(error)}
            placeholder="Engineering"
            maxLength={60}
            autoFocus
          />
        </Field>
        <Field
          label={
            <>
              Description <span className="text-slate-500">(optional)</span>
            </>
          }
        >
          <TextInput
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Runbooks, architecture, and on-call documents"
            maxLength={280}
          />
        </Field>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto]">
        <div>
          <span className="mb-1 block text-xs font-medium text-slate-500">Icon</span>
          <SpaceIconPicker value={icon} onChange={setIcon} />
        </div>
        <Field label="Color">
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-9 w-16 cursor-pointer rounded-md border border-slate-200"
          />
        </Field>
      </div>

      <div className="mt-4">
        <span id={styleLabel} className="mb-1 block text-xs font-medium text-slate-500">
          Front page style
        </span>
        <div className="max-w-3xl">
          <FrontStylePicker value={style} onChange={setStyle} labelledBy={styleLabel} />
        </div>
      </div>

      <div className="mt-4">
        <span className="mb-1 block text-xs font-medium text-slate-500">Who can see it</span>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setVisibility("internal")}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium ${
              visibility === "internal"
                ? "border-compass-400 bg-compass-50 text-compass-700"
                : "border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            Internal — everyone signed in
          </button>
          <button
            type="button"
            onClick={() => setVisibility("private")}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium ${
              visibility === "private"
                ? "border-amber-400 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                : "border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Lock className="h-3.5 w-3.5" />
            Private — selected groups only
          </button>
          <button
            type="button"
            onClick={() => setVisibility("public")}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium ${
              visibility === "public"
                ? "border-emerald-400 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                : "border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            Public — anyone, no sign-in
          </button>
        </div>

        {visibility === "public" && (
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-800/60 dark:bg-emerald-950/40">
            <p className="text-xs text-emerald-800 dark:text-emerald-200">
              Published documents in this space will be readable by <strong>anyone on the
              internet</strong> — no account needed — at{" "}
              <code className="rounded-sm bg-surface/70 px-1">/public</code>. Drafts stay hidden.
              The public site itself is switched on under{" "}
              <SettingsLink href="/admin/public-site" />.
            </p>
          </div>
        )}

        {visibility === "private" && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-800/60 dark:bg-amber-950/40">
            <p className="mb-2 text-xs text-amber-800 dark:text-amber-200">
              Admins always have access. Grant one or more groups to give their members access:
            </p>
            {groups.length === 0 ? (
              <p className="text-sm text-slate-500">
                No groups yet — create one under <SettingsLink href="/admin/groups" />. Until a
                group is granted, only admins can see this space.
              </p>
            ) : (
              <EntityPicker
                options={groups.map((g) => ({
                  id: g.id,
                  label: g.name,
                  sublabel: `${g.member_count} member${g.member_count === 1 ? "" : "s"}${g.source === "entra" ? " · synced" : ""}`,
                }))}
                value={groupIds}
                onChange={setGroupIds}
                placeholder="Search groups…"
              />
            )}
          </div>
        )}
      </div>

      <div className="mt-4">
        <span className="mb-1 block text-xs font-medium text-slate-500">Who can edit</span>
        {editAllActive && (
          <p className="mb-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
            The org-wide <strong>&ldquo;All editors can edit all spaces&rdquo;</strong> switch
            (top of this page) is on, so every editor can edit here too. Turn that switch off
            to keep it to the people on this list.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setRestrictEditing(false)}
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${
              !restrictEditing
                ? "border-compass-400 bg-compass-50 text-compass-700"
                : "border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            All editors
          </button>
          <button
            type="button"
            onClick={() => setRestrictEditing(true)}
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${
              restrictEditing
                ? "border-violet-400 bg-violet-50 text-violet-700"
                : "border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            Only selected people or groups
          </button>
        </div>
        {restrictEditing && (
          <div className="mt-3 space-y-3 rounded-lg border border-violet-200 bg-violet-50/40 p-3">
            <p className="text-xs text-violet-900/80">
              Only the people and group members below can create, edit, move, or trash
              documents in this space, whatever their role. Everyone with view access can
              still read and suggest. Admins always have edit access.
            </p>
            <div>
              <span className="mb-1 block text-xs font-medium text-slate-500">People</span>
              {users.length === 0 ? (
                <SectionEmpty>No active accounts yet.</SectionEmpty>
              ) : (
                <EntityPicker
                  options={users.map((u) => ({ id: u.id, label: u.name, sublabel: u.role }))}
                  value={edUserIds}
                  onChange={setEdUserIds}
                  placeholder="Search people…"
                  accent="violet"
                />
              )}
            </div>
            <div>
              <span className="mb-1 block text-xs font-medium text-slate-500">Groups</span>
              {groups.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No groups yet — create one under <SettingsLink href="/admin/groups" />.
                </p>
              ) : (
                <EntityPicker
                  options={groups.map((g) => ({
                  id: g.id,
                  label: g.name,
                  sublabel: `${g.member_count} member${g.member_count === 1 ? "" : "s"}${g.source === "entra" ? " · synced" : ""}`,
                }))}
                  value={edGroupIds}
                  onChange={setEdGroupIds}
                  placeholder="Search groups…"
                  accent="violet"
                />
              )}
            </div>
            {edUserIds.length === 0 && edGroupIds.length === 0 && (
              <p className="text-xs ink-warn">
                Nothing selected yet — saving like this leaves the space open to all editors.
              </p>
            )}
          </div>
        )}
      </div>

      {space && (
        <div className="mt-4">
          <span className="mb-1 block text-xs font-medium text-slate-500">
            Categories <span className="text-slate-500">(optional)</span>
          </span>
          <p className="mb-2 text-xs text-slate-500">
            Group this space&apos;s documents into sections. Writers pick a category in the
            editor; documents without one appear under &ldquo;General&rdquo;.
          </p>
          <CategoryEditor spaceId={space.id} initial={initialCategories} />
        </div>
      )}

      {templates.length > 0 && (
        <div className="mt-4">
          <span className="mb-1 block text-xs font-medium text-slate-500">
            Default template <span className="text-slate-500">(optional)</span>
          </span>
          <p className="mb-2 text-xs text-slate-500">
            Pre-fills new documents created from this space. Writers can still switch to
            another template or a blank page. Manage templates under{" "}
            <SettingsLink href="/admin/templates" />.
          </p>
          <div className="w-72">
            {defaultTemplateId !== null ? (
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-compass-200 bg-compass-50 px-3 py-2 text-sm font-medium text-compass-ink-strong">
                <span className="truncate">
                  {templates.find((t) => t.id === defaultTemplateId)?.name ?? `#${defaultTemplateId}`}
                </span>
                <button
                  type="button"
                  onClick={() => setDefaultTemplateId(null)}
                  aria-label="Clear default template (start blank)"
                  className="shrink-0 opacity-60 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ) : (
              <EntityPicker
                options={templates.map((t) => ({
                  id: t.id,
                  label: t.name,
                  sublabel: t.hidden ? "hidden" : undefined,
                }))}
                onPick={(id) => setDefaultTemplateId(id)}
                placeholder="None — search templates…"
                emptyText="No templates match."
                maxVisible={10}
              />
            )}
          </div>
        </div>
      )}

      <div className="mt-4">
        <Field
          label="Default view"
          help="The layout this space opens with. Visitors can switch views any time and their choice is remembered on their browser."
        >
          <div className="w-64">
            <Select value={defaultView} onChange={(e) => setDefaultView(e.target.value)}>
              <option value="front">Front page (default)</option>
              <option value="cards">Cards</option>
              <option value="table">Table</option>
              <option value="tree">Tree &mdash; needs nested pages enabled</option>
              <option value="board">Board</option>
              <option value="timeline">Timeline</option>
              <option value="tags">By tag</option>
            </Select>
          </div>
        </Field>
      </div>

      <div className="mt-4">
        <span className="mb-1 block text-xs font-medium text-slate-500">
          Email subscriptions <span className="text-slate-500">(optional)</span>
        </span>
        <p className="mb-2 text-xs text-slate-500">
          Members of these groups are subscribed automatically — they get an email when a
          document here is published or updated (each person can mute it).
        </p>
        {groups.length === 0 ? (
          <p className="text-sm text-slate-500">
            No groups yet — create one under <SettingsLink href="/admin/groups" />.
          </p>
        ) : (
          <EntityPicker
            options={groups.map((g) => ({
              id: g.id,
              label: g.name,
              sublabel: `${g.member_count} member${g.member_count === 1 ? "" : "s"}`,
            }))}
            value={subGroupIds}
            onChange={setSubGroupIds}
            placeholder="Search groups…"
          />
        )}
      </div>

      {/* Policy defaults (E1, 1.13.0): a disclosure (the DocBlocksStatic
          accordion recipe), closed by default, so the eight fields do not
          lengthen a form most spaces never need. */}
      {space && (
        <details className="mt-4 rounded-lg border border-slate-200 bg-surface">
          <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-slate-800">Policy defaults</summary>
          <div className="border-t border-slate-100 px-3 py-3">
            <p className="mb-3 text-xs text-slate-500">
              How long people have to confirm a policy in this space, and when they are reminded and
              escalated. A blank field inherits the workspace&apos;s number from the compliance Program
              settings; a policy can set its own on its Settings tab.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              {DUE_FIELDS.map((f) => (
                <Field key={f.key} label={f.label} help={f.help} error={defaultsErrors[f.key]}>
                  <TextInput
                    type="number"
                    inputMode="numeric"
                    min={DUE_RANGES[f.key].min}
                    max={DUE_RANGES[f.key].max}
                    step={1}
                    placeholder={`Inherit (${policyInherit[f.key]})`}
                    value={policyDefaults[f.key]}
                    onChange={(e) => setPolicyDefaults((prev) => ({ ...prev, [f.key]: e.target.value }))}
                  />
                </Field>
              ))}
            </div>
            <div className="mt-4 max-w-md">
              <span className="mb-1 block text-xs font-medium text-slate-500">Policy owner</span>
              {policyOwnerId !== null ? (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-compass-200 bg-compass-50 px-3 py-1.5 text-sm font-medium text-compass-ink-strong">
                  {users.find((u) => u.id === policyOwnerId)?.name ?? `User #${policyOwnerId}`}
                  <button
                    type="button"
                    onClick={() => setPolicyOwnerId(null)}
                    data-tt="Clear owner"
                    aria-label="Clear owner"
                    className={iconButtonClass("quiet", "sm", "-mr-1")}
                  >
                    <X />
                  </button>
                </span>
              ) : (
                <EntityPicker
                  options={users.map((u) => ({ id: u.id, label: u.name, sublabel: u.role }))}
                  onPick={(id) => setPolicyOwnerId(id)}
                  label="Policy owner"
                  placeholder="Search people…"
                  emptyText="No people match."
                  maxVisible={10}
                />
              )}
              <span className="mt-1 block text-xs text-slate-500">
                Hears when people are overdue on a policy in this space that names no owner of its own.
              </span>
            </div>
          </div>
        </details>
      )}

      <div className="mt-4 flex items-center gap-2">
        <button
          onClick={save}
          disabled={saving}
          className={buttonClass("primary")}
        >
          {saving ? "Saving…" : space ? "Save changes" : "Create space"}
        </button>
        <button
          onClick={onCancel}
          className={buttonClass("secondary")}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}


/** Inline category manager for one space; changes apply immediately. */
function CategoryEditor({ spaceId, initial }: { spaceId: number; initial: CategoryOption[] }) {
  const [cats, setCats] = useState<CategoryOption[]>(initial);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function reload() {
    const res = await fetch(`/api/admin/spaces/${spaceId}/categories`);
    if (res.ok) setCats((await res.json()).categories);
  }

  async function add() {
    if (!name.trim()) return;
    setBusy(true);
    await fetch(`/api/admin/spaces/${spaceId}/categories`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    setName("");
    toast("ok", "Category added.");
    await reload();
    setBusy(false);
  }

  async function rename(c: CategoryOption) {
    const next = (
      await promptDialog({
        title: "Rename category",
        label: "Category name",
        initial: c.name,
        confirmLabel: "Rename",
      })
    )?.trim();
    if (!next || next === c.name) return;
    await fetch(`/api/admin/spaces/${spaceId}/categories/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: next }),
    });
    toast("ok", "Category renamed.");
    await reload();
  }

  async function move(c: CategoryOption, dir: -1 | 1) {
    const idx = cats.findIndex((x) => x.id === c.id);
    const other = cats[idx + dir];
    if (!other) return;
    setBusy(true);
    await Promise.all([
      fetch(`/api/admin/spaces/${spaceId}/categories/${c.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ position: other.position }),
      }),
      fetch(`/api/admin/spaces/${spaceId}/categories/${other.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ position: c.position }),
      }),
    ]);
    await reload();
    setBusy(false);
  }

  async function remove(c: CategoryOption) {
    if (
      !(await confirmDialog({
        title: `Delete the "${c.name}" category?`,
        body: "Its documents move to General.",
        confirmLabel: "Delete",
        danger: true,
      }))
    )
      return;
    await fetch(`/api/admin/spaces/${spaceId}/categories/${c.id}`, { method: "DELETE" });
    toast("ok", "Category deleted.");
    await reload();
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-surface p-3">
      <ul className="mb-2 space-y-1">
        {cats.map((c, i) => (
          <li key={c.id} className="flex items-center gap-1.5 text-sm">
            <span className="flex-1 text-slate-700">{c.name}</span>
            <button type="button" onClick={() => rename(c)} disabled={busy} data-tt="Rename" aria-label={`Rename ${c.name}`} className={iconButtonClass("quiet", "sm")}>
              <Pencil aria-hidden />
            </button>
            <MoreMenu
              name={c.name}
              width="w-48"
              disabled={busy}
              items={[
                { key: "up", label: "Move up", icon: <ArrowUp />, disabled: i === 0, onClick: () => move(c, -1) },
                { key: "down", label: "Move down", icon: <ArrowDown />, disabled: i === cats.length - 1, onClick: () => move(c, 1) },
                { key: "delete", label: "Delete…", icon: <Trash2 />, danger: true, onClick: () => remove(c) },
              ]}
            />
          </li>
        ))}
        {cats.length === 0 && (
          <li>
            <SectionEmpty>No categories yet.</SectionEmpty>
          </li>
        )}
      </ul>
      <div className="flex gap-2">
        <div className="w-56">
          <TextInput
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
            placeholder="New category name"
          />
        </div>
        <button
          type="button"
          onClick={add}
          disabled={busy || !name.trim()}
          className={buttonClass("secondary")}
        >
          Add
        </button>
      </div>
    </div>
  );
}
