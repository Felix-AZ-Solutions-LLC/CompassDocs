import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import {
  listNewsletterComments,
  listNewsletterFiles,
  listNewsletterApproverPool,
  listGroups,
  listSpaces,
} from "@/lib/db";
import { spaceScopeFor } from "@/lib/access";
import {
  canApprove,
  canUseNewsletter,
  canEditContent,
  canSubmit,
  canDecide,
  canSend,
  canComment,
  canDelete,
} from "@/lib/newsletter-access";
import { getMailMethod, mailConfigured } from "@/lib/mail-config";
import { listNewsletterFromAddresses } from "@/lib/newsletter";
import { newsletterFor, readerCopy } from "@/lib/newsletter-load";
import { PageContainer } from "@/components/PageWidth";
import { NewsletterWorkspace } from "@/components/NewsletterWorkspace";

import type { Metadata } from "next";
import { cachedNewsletter } from "@/lib/page-data";
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const got = await load(Number(id)).catch(() => null);
  return { title: got?.n.subject || "Newsletter" };
}

/** Its title and its page both ask who is reading. */
async function load(id: number) {
  const user = await requireUser();
  const n = await cachedNewsletter(id);
  return n ? newsletterFor(user, n.id, n) : null;
}

export default async function NewsletterDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const hasModuleAccess = canUseNewsletter(user);
  // Somebody it wasn't sent to, and who doesn't work on it, has nothing here.
  const got = await load(Number((await params).id));
  if (!got) redirect(hasModuleAccess ? "/newsletter" : "/news");
  const { n: whole, approverIds, crew } = got;
  const n = hasModuleAccess ? whole : readerCopy(whole);

  const [comments, groups, pool, smtp, fromAddresses, nlFiles, spaces, mailVia] = await Promise.all([
    hasModuleAccess ? listNewsletterComments(n.id) : Promise.resolve([]),
    // What only somebody who works on it needs.
    crew ? listGroups() : [],
    crew ? listNewsletterApproverPool() : [],
    mailConfigured(),
    crew ? listNewsletterFromAddresses() : [],
    listNewsletterFiles(n.id),
    crew ? spaceScopeFor(user).then((scope) => listSpaces(scope)) : [],
    getMailMethod(),
  ]);

  return (
    <PageContainer>
      <NewsletterWorkspace
        initial={{
          newsletter: {
            ...n,
            created_at: String(n.created_at),
            updated_at: String(n.updated_at),
            sent_at: n.sent_at ? String(n.sent_at) : null,
          } as any,
          comments: comments.map((c) => ({
            id: c.id,
            author_name: c.author_name,
            body: c.body,
            kind: c.kind,
            created_at: String(c.created_at),
          })),
          files: nlFiles.map((f) => ({ id: f.id, filename: f.filename, size: f.size })),
          approver_ids: hasModuleAccess ? approverIds : [],
          can: {
            edit: canEditContent(user, n, approverIds),
            submit: canSubmit(user, n),
            decide: canDecide(user, n, approverIds),
            send: canSend(user, n, approverIds),
            comment: canComment(user, n, approverIds),
            delete: canDelete(user, n),
          },
        }}
        groups={groups.map((g) => ({ id: g.id, name: g.name, member_count: g.member_count }))}
        spaces={spaces.map((s) => ({ id: s.id, name: s.name, icon: s.icon }))}
        approverPool={pool}
        smtpReady={smtp}
        mailVia={mailVia}
        fromAddresses={fromAddresses}
        hasModuleAccess={hasModuleAccess}
        crew={crew}
        mayRetry={canApprove(user, approverIds)}
      />
    </PageContainer>
  );
}
