import { PublicPage } from "@/components/PublicPage";
import Link from "next/link";
import { chipClass } from "@/components/Chip";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { FileText } from "lucide-react";
import { getSpaceBySlug, listDocumentsBySpace } from "@/lib/db";
import { EmptyState } from "@/components/form";
import { DOC_TYPE_LABEL } from "@/lib/types";
import { FIND_ANONYMOUS } from "@/lib/handbook-visibility";

export const dynamic = "force-dynamic";

async function publicSpace(slug: string) {
  const space = await getSpaceBySlug(slug);
  // Non-public spaces 404 identically to nonexistent ones — no name leaks.
  if (!space || space.visibility !== "public") notFound();
  return space;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ space: string }>;
}): Promise<Metadata> {
  const space = await publicSpace((await params).space);
  return { title: space.name, description: space.description || undefined };
}

export default async function PublicSpacePage({
  params,
}: {
  params: Promise<{ space: string }>;
}) {
  const space = await publicSpace((await params).space);
  // Published only; Handbooks 1.18.0 (H6): never a handbook-only document.
  const docs = await listDocumentsBySpace(space.id, false, FIND_ANONYMOUS);

  return (
    <PublicPage>
      <div className="flex items-center gap-4">
        <span
          className="flex h-12 w-12 items-center justify-center rounded-xl text-2xl"
          style={{ backgroundColor: `${space.color}1a` }}
        >
          {space.icon}
        </span>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{space.name}</h1>
          {space.description && <p className="text-slate-500">{space.description}</p>}
        </div>
      </div>

      {docs.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            icon={<FileText />}
            title="Nothing published here yet"
            body={`Documents published to ${space.name} will be listed here.`}
          />
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-surface shadow-xs">
          {docs.map((d) => (
            <li key={d.id}>
              <Link
                href={`/public/${space.slug}/${d.slug}`}
                className="flex items-baseline gap-3 px-5 py-4 transition hover:bg-slate-50"
              >
                <span className="font-medium text-compass-700">{d.title}</span>
                <span className={chipClass("neutral")}>
                  {DOC_TYPE_LABEL[d.type]}
                </span>
                {d.summary && (
                  <span className="hidden truncate text-sm text-slate-500 sm:inline">
                    {d.summary}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PublicPage>
  );
}
