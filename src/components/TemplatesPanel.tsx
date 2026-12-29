"use client";

import { useRef, useState } from "react";
import { Spinner } from "@/components/Spinner";
import { SettingsLink } from "@/components/SettingsLink";
import { chipClass } from "@/components/Chip";
import { buttonClass } from "@/components/Button";
import { confirmDialog } from "@/components/Dialog";
import { useRouter } from "next/navigation";
import {
  Braces,
  EyeOff,
  LayoutTemplate,
  Plus,
  RotateCcw,
  SquarePen,
  Trash2,
} from "lucide-react";
import { Field, SectionEmpty, Select, TextInput, Toggle } from "@/components/form";
import { RichTextEditor } from "@/components/RichTextEditor";
import { TagInput } from "@/components/TagInput";
import { UnsavedHint, useSaveShortcut } from "@/components/SaveRow";
import { DraftKept, DraftNotice, keptLeavePrompt } from "@/components/drafts/DraftNotice";
import { useDraft } from "@/components/drafts/use-draft";
import { versionMark } from "@/lib/drafts";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { toast } from "@/components/Toasts";
import { DOC_TYPES, DOC_TYPE_LABEL } from "@/lib/types";
import type { DocType } from "@/lib/types";

// Admin manager for document templates (Settings → Templates). Built-ins can
// be edited, hidden, or reset to their shipped content; custom templates can
// also be deleted. Placeholders fill automatically when a writer creates a
// doc from the template; unknown ones (like {{owner}}) stay visible as prompts.

export interface TemplateRow {
  id: number;
  builtin_key: string | null;
  name: string;
  description: string;
  doc_type: DocType;
  title_pattern: string;
  summary: string;
  tags: string;
  body: string;
  hidden: number;
}

const PLACEHOLDERS = [
  { tag: "title", label: "Document title" },
  { tag: "date", label: "Creation date" },
  { tag: "author", label: "Author's name" },
  { tag: "space", label: "Space name" },
];

export function TemplatesPanel({ initial }: { initial: TemplateRow[] }) {
  const router = useRouter();
  const [templates, setTemplates] = useState<TemplateRow[]>(initial);
  const [openId, setOpenId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);

  async function refresh() {
    const res = await fetch("/api/admin/templates");
    if (res.ok) setTemplates((await res.json()).templates);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Starting points writers pick from when creating a document. Placeholders like{" "}
            <code className="rounded-sm bg-slate-100 px-1 py-0.5 text-xs">{"{{date}}"}</code> fill in
            automatically; anything else (say{" "}
            <code className="rounded-sm bg-slate-100 px-1 py-0.5 text-xs">{"{{owner}}"}</code>) stays
            visible as a prompt for the writer. Set a per-space default under <SettingsLink href="/admin/spaces" />, or
            save any existing document as a template from its page actions.
          </p>
        </div>
        {!creating && (
          <button
            onClick={() => {
              setCreating(true);
              setOpenId(null);
            }}
            className={buttonClass("primary")}
          >
            <Plus className="h-4 w-4" aria-hidden /> New template
          </button>
        )}
      </div>

      {creating && (
        <TemplateForm
          onCancel={() => setCreating(false)}
          onSaved={async () => {
            setCreating(false);
            await refresh();
          }}
        />
      )}

      <div className="space-y-3">
        {templates.map((t) => {
          const isOpen = t.id === openId;
          return (
            <div
              key={t.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs"
            >
              <button
                onClick={() => {
                  setOpenId(isOpen ? null : t.id);
                  setCreating(false);
                }}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-compass-50 text-compass-600">
                  <LayoutTemplate className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-800">{t.name}</span>
                    <span className={chipClass("neutral")}>
                      {DOC_TYPE_LABEL[t.doc_type]}
                    </span>
                    {t.builtin_key ? (
                      <span className={chipClass("accent")}>
                        Built-in
                      </span>
                    ) : (
                      <span className={chipClass("label")}>
                        Custom
                      </span>
                    )}
                    {t.hidden === 1 && (
                      <span className={chipClass("warn")}>
                        <EyeOff className="h-3 w-3" /> Hidden
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-sm text-slate-500">
                    {t.description}
                  </span>
                </span>
                <SquarePen className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
              {isOpen && (
                <div className="border-t border-slate-100 p-4">
                  <TemplateForm
                    template={t}
                    onCancel={() => setOpenId(null)}
                    onSaved={async () => {
                      setOpenId(null);
                      await refresh();
                    }}
                  />
                </div>
              )}
            </div>
          );
        })}
        {templates.length === 0 && !creating && (
          <SectionEmpty
            className="py-6"
            action={{
              label: "New template",
              onClick: () => {
                setCreating(true);
                setOpenId(null);
              },
            }}
          >
            No templates yet.
          </SectionEmpty>
        )}
      </div>
    </div>
  );
}

/** What the draft keeper keeps of the form (1.29.4). */
interface TemplateDraft {
  name: string;
  description: string;
  doc_type: DocType;
  title_pattern: string;
  summary: string;
  tags: string;
  body: string;
  hidden: boolean;
}

function parseTemplateDraft(raw: unknown): TemplateDraft | null {
  const d = raw as TemplateDraft | null;
  const texts = d && typeof d === "object" ? [d.name, d.description, d.title_pattern, d.summary, d.tags, d.body] : [null];
  return texts.every((t) => typeof t === "string") ? d : null;
}

function TemplateForm({
  template,
  onCancel,
  onSaved,
}: {
  template?: TemplateRow;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(template?.name ?? "");
  const [description, setDescription] = useState(template?.description ?? "");
  const [docType, setDocType] = useState<DocType>(template?.doc_type ?? "knowledge");
  const [titlePattern, setTitlePattern] = useState(template?.title_pattern ?? "{{title}}");
  const [summary, setSummary] = useState(template?.summary ?? "");
  const [tags, setTags] = useState(template?.tags ?? "");
  const [body, setBody] = useState(template?.body ?? "");
  const [hidden, setHidden] = useState(template?.hidden === 1);
  const [busy, setBusy] = useState(false);

  // 1.29.4: a template is a document's worth of writing, so it is kept like one.
  const fields: TemplateDraft = { name, description, doc_type: docType, title_pattern: titlePattern, summary, tags, body, hidden };
  const { dirty, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(JSON.stringify(fields));
  const nameRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const [mark] = useState(() => (template ? versionMark(fields) : null));
  const draft = useDraft<TemplateDraft>({
    thing: template ? `template:${template.id}` : "template:new",
    value: fields,
    dirty,
    base: mark,
    parse: parseTemplateDraft,
    onRestore: (d) => {
      markDirty();
      setName(d.name);
      setDescription(d.description);
      if (DOC_TYPES.some((t) => t.value === d.doc_type)) setDocType(d.doc_type);
      setTitlePattern(d.title_pattern);
      setSummary(d.summary);
      setTags(d.tags);
      setBody(d.body);
      setHidden(d.hidden === true);
    },
  });
  useLeaveGuard(dirty, hasUnsavedChanges, { message: keptLeavePrompt(draft), ignoreWithin: formRef });
  useSaveShortcut(!busy, () => {
    if (dirty) void save();
  });
  /** A field someone typed in. */
  const typed =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      markDirty();
      set(v);
    };

  async function save() {
    if (!name.trim()) {
      toast("error", "Give the template a name.");
      return;
    }
    setBusy(true);
    const payload = {
      name: name.trim(),
      description: description.trim(),
      doc_type: docType,
      title_pattern: titlePattern.trim(),
      summary: summary.trim(),
      tags: tags.trim(),
      body,
      ...(template ? { hidden } : {}),
    };
    const res = await fetch(
      template ? `/api/admin/templates/${template.id}` : "/api/admin/templates",
      {
        method: template ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );
    setBusy(false);
    if (!res.ok) {
      toast("error", (await res.json().catch(() => ({}))).error || "Could not save the template.");
      return;
    }
    markClean();
    draft.clear();
    toast("ok", template ? "Template saved." : "Template created.");
    onSaved();
  }

  async function reset() {
    if (!template?.builtin_key) return;
    if (!(await confirmDialog({ title: "Restore this built-in template to its shipped content?", confirmLabel: "Restore" }))) return;
    setBusy(true);
    const res = await fetch(`/api/admin/templates/${template.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset" }),
    });
    setBusy(false);
    if (!res.ok) {
      toast("error", (await res.json().catch(() => ({}))).error || "Reset failed.");
      return;
    }
    markClean();
    draft.clear();
    toast("ok", "Template restored to shipped content.");
    onSaved();
  }

  async function remove() {
    if (!template || template.builtin_key) return;
    if (
      !(await confirmDialog({
        title: `Delete the "${template.name}" template?`,
        body: "This cannot be undone.",
        confirmLabel: "Delete",
        danger: true,
      }))
    )
      return;
    setBusy(true);
    const res = await fetch(`/api/admin/templates/${template.id}`, { method: "DELETE" });
    setBusy(false);
    if (!res.ok) {
      toast("error", (await res.json().catch(() => ({}))).error || "Delete failed.");
      return;
    }
    markClean();
    draft.clear();
    toast("ok", "Template deleted.");
    onSaved();
  }

  return (
    <div ref={formRef} className="space-y-4">
      <DraftNotice draft={draft} focusRef={nameRef} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name">
          <TextInput
            ref={nameRef}
            value={name}
            onChange={(e) => typed(setName)(e.target.value)}
            placeholder="Runbook"
            maxLength={80}
          />
        </Field>
        <Field
          label={
            <>
              Description <span className="text-slate-500">(shown in the picker)</span>
            </>
          }
        >
          <TextInput
            value={description}
            onChange={(e) => typed(setDescription)(e.target.value)}
            placeholder="Operational response guide with triage flow and escalation."
            maxLength={200}
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Document type">
          <Select value={docType} onChange={(e) => typed(setDocType)(e.target.value as DocType)}>
            {DOC_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label={
            <>
              Title pattern <span className="text-slate-500">(e.g. Runbook — {"{{title}}"})</span>
            </>
          }
        >
          <TextInput
            value={titlePattern}
            onChange={(e) => typed(setTitlePattern)(e.target.value)}
            placeholder="{{title}}"
            maxLength={120}
          />
        </Field>
        <Field
          label={
            <>
              Tags <span className="text-slate-500">(comma-separated)</span>
            </>
          }
        >
          <TagInput value={tags} onChange={typed(setTags)} placeholder="runbook, on-call" maxLength={200} />
        </Field>
      </div>

      <Field
        label={
          <>
            Summary <span className="text-slate-500">(pre-filled; placeholders work here too)</span>
          </>
        }
      >
        <TextInput
          value={summary}
          onChange={(e) => typed(setSummary)(e.target.value)}
          placeholder="How to respond when {{title}} misbehaves."
          maxLength={300}
        />
      </Field>

      <div>
        <span className="mb-1 block text-xs font-medium text-slate-500">Body</span>
        <div className="rounded-xl border border-slate-200">
          <RichTextEditor value={body} onChange={typed(setBody)} tagMenu={PLACEHOLDERS} />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <Braces className="h-3.5 w-3.5" />
          {PLACEHOLDERS.map((p) => (
            <code key={p.tag} data-tt={p.label} className="rounded-sm bg-slate-100 px-1.5 py-0.5">
              {`{{${p.tag}}}`}
            </code>
          ))}
          <span>
            fill automatically — any other <code className="rounded-sm bg-slate-100 px-1 py-0.5">{"{{tag}}"}</code>{" "}
            stays as a prompt for the writer.
          </span>
        </div>
      </div>

      {template && (
        <Toggle
          label="Hide from the picker"
          help={
            <>
              Hidden templates aren&apos;t offered to writers (or over the Claude connector) but
              keep their content here.
            </>
          }
          checked={hidden}
          onChange={typed(setHidden)}
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={save}
          disabled={busy}
          className={buttonClass("primary")}
        >
          {busy ? (
            <span className="inline-flex items-center gap-1.5">
              <Spinner /> Saving…
            </span>
          ) : template ? (
            "Save changes"
          ) : (
            "Create template"
          )}
        </button>
        <button
          onClick={onCancel}
          className={buttonClass("secondary")}
        >
          Cancel
        </button>
        {template?.builtin_key && (
          <button
            onClick={reset}
            disabled={busy}
            className={buttonClass("secondary")}
          >
            <RotateCcw className="h-4 w-4" /> Reset to shipped content
          </button>
        )}
        {template && !template.builtin_key && (
          <button
            onClick={remove}
            disabled={busy}
            className={buttonClass("danger")}
          >
            <Trash2 className="h-4 w-4" /> Delete
          </button>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <DraftKept draft={draft} />
          <UnsavedHint dirty={dirty} />
        </span>
      </div>
    </div>
  );
}
