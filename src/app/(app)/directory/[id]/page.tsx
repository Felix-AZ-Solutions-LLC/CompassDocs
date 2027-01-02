import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FileText } from "lucide-react";
import { BackToDirectory } from "@/components/directory/BackToDirectory";
import { ProfilePage } from "@/components/directory/ProfilePage";
import { DocCard } from "@/components/DocCard";
import { EmptyState } from "@/components/form";
import { PageContainer } from "@/components/PageWidth";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { documentsBy, profileFor } from "@/lib/directory-profile";
import { cachedPerson } from "@/lib/page-data";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = Number((await params).id);
  // The plain page name for a visitor who is not signed in.
  const signedIn = await getCurrentUser().catch(() => null);
  const person = signedIn && Number.isInteger(id) ? await cachedPerson(id).catch(() => undefined) : undefined;
  // The tab doesn't name someone who is hidden (1.29.12): the page answers as if they weren't there.
  return { title: person && !person.hidden ? person.name || "Person" : "Person" };
}

export default async function PersonProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  const profile = await profileFor(user, Number.isInteger(id) ? await cachedPerson(id) : undefined);
  if (!profile) notFound();
  const docs = await documentsBy(user, profile);

  return (
    <PageContainer>
      <BackToDirectory />
      <ProfilePage profile={profile} />
      <h2 className="mb-3 mt-8 text-xs font-semibold uppercase tracking-wider text-slate-500">
        Documents by {profile.name.split(" ")[0]} ({docs.length})
      </h2>
      {docs.length === 0 ? (
        <EmptyState
          icon={<FileText />}
          title="No documents yet"
          body={`Nothing is credited to ${profile.name} in the spaces you can see.`}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {docs.map((d) => (
            <DocCard key={d.id} doc={d} />
          ))}
        </div>
      )}
    </PageContainer>
  );
}
