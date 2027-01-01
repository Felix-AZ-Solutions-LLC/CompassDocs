import { PublicPage } from "@/components/PublicPage";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { listPublicSpaces } from "@/lib/db";
import { EmptyState } from "@/components/form";

export const dynamic = "force-dynamic";

export default async function PublicHome() {
  const spaces = await listPublicSpaces();

  return (
    <PublicPage>
      <h1 className="text-2xl font-bold text-slate-900">Knowledge base</h1>
      <p className="mt-1 text-slate-500">Browse the published documentation.</p>

      {spaces.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            icon={<BookOpen />}
            title="Nothing published here yet"
            body="Spaces published to the public site will be listed here."
          />
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {spaces.map((s) => (
            <Link
              key={s.id}
              href={`/public/${s.slug}`}
              className="rounded-xl border border-slate-200 bg-surface p-5 shadow-xs transition hover:border-compass-300 hover:shadow-sm"
            >
              <div className="flex items-center gap-3">
                <span
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-xl"
                  style={{ backgroundColor: `${s.color}1a` }}
                >
                  {s.icon}
                </span>
                <div>
                  <div className="font-semibold text-slate-900">{s.name}</div>
                  <div className="text-xs text-slate-500">
                    {s.doc_count} article{s.doc_count === 1 ? "" : "s"}
                  </div>
                </div>
              </div>
              {s.description && <p className="mt-3 text-sm text-slate-500">{s.description}</p>}
            </Link>
          ))}
        </div>
      )}
    </PublicPage>
  );
}
