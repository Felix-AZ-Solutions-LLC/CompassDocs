import { Breadcrumbs } from "@/components/Breadcrumbs";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  listAttachments,
  isTrainingDeckDoc,
} from "@/lib/db";
import { StandaloneDoc } from "@/components/StandaloneDoc";
import { AttachedPdf } from "@/components/files/AttachedPdf";
import { pdfsOnPage } from "@/lib/attached-pdf";
import { ViewTracker } from "@/components/ViewTracker";
import { publicDocument, publicFacts, publicLinks } from "@/lib/public-doc";
import { getAppSettings } from "@/lib/settings-store";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

// Drafts, retired documents and handbook-only policies are never public, and a wrong slug 404s indistinguishably.
async function publicDoc(spaceSlug: string, docSlug: string) {
  return (await publicDocument(spaceSlug, docSlug)) ?? notFound();
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ space: string; doc: string }>;
}): Promise<Metadata> {
  const p = await params;
  const { doc } = await publicDoc(p.space, p.doc);
  return { title: doc.title, description: doc.summary || undefined };
}

export default async function PublicDocPage({
  params,
}: {
  params: Promise<{ space: string; doc: string }>;
}) {
  const p = await params;
  const { space, doc } = await publicDoc(p.space, p.doc);
  const attachments = await listAttachments(doc.id);
  // Public readers have no account, so this is the workspace setting only.
  const settings = await getAppSettings();

  return (
    <>
      <ViewTracker docId={doc.id} />
      {/* The same standalone document as the share page (1.9.2). */}
      <StandaloneDoc
        doc={doc}
        updatedLabel={`Updated ${formatDate(doc.updated_at, settings)}`}
        docKey={`pub-${doc.id}`}
        slideBreaks={(await isTrainingDeckDoc(doc.id)) ? "hidden" : undefined}
        links={await publicLinks(doc.content)}
        facts={await publicFacts(doc, settings)}
        attachments={attachments.map((a) => ({ id: a.id, filename: a.filename, href: `/api/attachments/${a.id}` }))}
        afterText={<AttachedPdf files={pdfsOnPage(attachments, doc.content)} />}
        leading={<Breadcrumbs className="" items={[{ href: `/public/${space.slug}`, label: `${space.icon} ${space.name}` }]} />}
      />
    </>
  );
}
