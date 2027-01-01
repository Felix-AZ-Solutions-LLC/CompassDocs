import Link from "next/link";
import { chipClass } from "@/components/Chip";

import { FilePlus2, FileText, FolderLock, House, LayoutTemplate } from "lucide-react";
import { EmptyState } from "@/components/form";
import { PageContainer } from "@/components/PageWidth";
import { PageHeader } from "@/components/PageHeader";
import { listSpaces, getSpaceBySlug, getApprovalMode, listAllSpaceCategories } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { canPublishDirectly, editableScopeFor, userHolds } from "@/lib/access";
import { DOC_TYPE_LABEL } from "@/lib/types";
import { listTemplates, renderTemplate, type DocTemplate } from "@/lib/doc-templates";
import { getAppSettings } from "@/lib/settings-store";
import { formatDate, settingsForUser } from "@/lib/format";
import { DocEditor } from "@/components/DocEditor";

export const dynamic = "force-dynamic";
export const metadata = { title: "New document" };

export default async function NewDocPage({
  searchParams,
}: {
  searchParams: Promise<{ space?: string; template?: string; parent?: string; title?: string }>;
}) {
  const user = await requireUser();
  const { space, template: tplParam, parent: parentParam, title: titleParam } = await searchParams;
  // From a search that found nothing (1.29.6): the document gets the name it was looked for by.
  const title = typeof titleParam === "string" ? titleParam.trim().slice(0, 200) : "";
  // Only spaces the user can author in are offered (per-space edit rights).
  const spaces = (await userHolds(user, "document.create")) ? await listSpaces(await editableScopeFor(user)) : [];
  if (spaces.length === 0) {
    return (
      <PageContainer>
        <EmptyState
          icon={<FolderLock />}
          title="No editable spaces"
          body="There is no space you can write in yet. Ask an administrator to add you, or one of your groups, under Who can edit on the space."
          action={{ href: "/", label: "Back to dashboard", icon: <House /> }}
        />
      </PageContainer>
    );
  }
  const spaceIds = new Set(spaces.map((s) => s.id));
  const categories = (await listAllSpaceCategories()).filter((c) => spaceIds.has(c.space_id));
  const bySlug = space ? await getSpaceBySlug(space) : undefined;
  // Ignore a ?space= preselection the user can't author in.
  const preselected = bySlug && spaces.some((s) => s.id === bySlug.id) ? bySlug : undefined;
  const canPublish = await canPublishDirectly(user, preselected?.id);

  const templates = await listTemplates(false);

  // ?template= is "blank", "pick" (force the chooser), or a template id.
  // With no param, a preselected space's default template applies automatically.
  let chosen: DocTemplate | undefined;
  let showPicker = false;
  if (tplParam === "pick") {
    showPicker = templates.length > 0;
  } else if (tplParam && tplParam !== "blank") {
    chosen = templates.find((t) => t.id === Number(tplParam));
    if (!chosen) showPicker = templates.length > 0;
  } else if (!tplParam) {
    const defId = preselected?.default_template_id;
    chosen = defId ? templates.find((t) => t.id === defId) : undefined;
    if (!chosen && templates.length > 0) showPicker = true;
  }

  const spaceQS =
    (preselected ? `&space=${encodeURIComponent(preselected.slug)}` : "") +
    (parentParam && /^\d+$/.test(parentParam) ? `&parent=${parentParam}` : "") +
    (title ? `&title=${encodeURIComponent(title)}` : "");

  if (showPicker) {
    return (
      <PageContainer>
        <PageHeader
          icon={<FilePlus2 />}
          title="New document"
          subtitle="Start from a template, or begin with a blank page."
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Link
            href={`/doc/new?template=blank${spaceQS}`}
            className="group rounded-xl border border-slate-200 bg-surface p-4 transition hover:border-compass-300 hover:shadow-xs"
          >
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <FileText className="h-4 w-4 text-slate-400 group-hover:text-compass-600" aria-hidden />
              Blank document
            </div>
            <p className="mt-1 text-sm text-slate-500">
              An empty page — bring your own structure.
            </p>
          </Link>
          {templates.map((t) => (
            <Link
              key={t.id}
              href={`/doc/new?template=${t.id}${spaceQS}`}
              className="group rounded-xl border border-slate-200 bg-surface p-4 transition hover:border-compass-300 hover:shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <LayoutTemplate
                    className="h-4 w-4 text-slate-400 group-hover:text-compass-600"
                    aria-hidden
                  />
                  {t.name}
                </div>
                <span className={chipClass("neutral", "sm", "shrink-0")}>
                  {DOC_TYPE_LABEL[t.doc_type]}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-500">{t.description}</p>
            </Link>
          ))}
        </div>
      </PageContainer>
    );
  }

  const targetSpace = preselected ?? spaces[0];
  const settings = await getAppSettings();

  // Nested pages: "New sub-page" arrives with ?parent=. The parent must be a
  // real doc in the space the page is being made in; anything else is ignored.
  let initialParentId: number | null = null;
  if (settings.nested_pages_enabled && parentParam) {
    const { getDocument } = await import("@/lib/db");
    const parentDoc = await getDocument(Number(parentParam));
    if (parentDoc && parentDoc.branch_of === null && parentDoc.space_id === targetSpace.id) {
      initialParentId = parentDoc.id;
    }
  }
  const rendered = chosen
    ? renderTemplate(chosen, {
        author: user.name || user.username,
        space: targetSpace.name,
        // Today where the author is (their zone: lib/zone).
        date: formatDate(new Date().toISOString(), settingsForUser(settings, user)),
      })
    : undefined;

  return (
    <div>
      {chosen && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-200 bg-slate-50 px-6 py-2 text-sm text-slate-600 sm:px-8">
          <span className="inline-flex items-center gap-1.5">
            <LayoutTemplate className="h-4 w-4 text-slate-400" aria-hidden />
            Template: <strong className="font-semibold">{chosen.name}</strong>
          </span>
          <Link href={`/doc/new?template=pick${spaceQS}`} className="text-compass-700 hover:underline">
            Choose another
          </Link>
          <Link href={`/doc/new?template=blank${spaceQS}`} className="text-compass-700 hover:underline">
            Start blank
          </Link>
        </div>
      )}
      <DocEditor
        // Remount when the template choice changes — soft navigation reuses
        // the client component, which otherwise keeps the old prefill state.
        key={chosen?.id ?? "blank"}
        mode="create"
        canPublish={canPublish}
        spaces={spaces}
        categories={categories}
        nestedEnabled={settings.nested_pages_enabled}
        docLinks={settings.backlinks_enabled}
        maxMb={settings.max_attachment_mb}
        initial={{
          space_id: targetSpace.id,
          title: title || rendered?.title || "",
          type: rendered?.type ?? "knowledge",
          status: "draft",
          summary: rendered?.summary ?? "",
          tags: rendered?.tags ?? [],
          content: rendered?.content ?? "",
          cover: rendered?.cover === true,
          author: "",
          parent_id: initialParentId,
        }}
      />
    </div>
  );
}
