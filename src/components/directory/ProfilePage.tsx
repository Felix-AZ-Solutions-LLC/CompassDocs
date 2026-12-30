"use client";

// ProfileView on its own page: the server made it, so when an editor answers a suggestion the page is asked for again.

import { useRouter } from "next/navigation";
import type { ProfileData } from "@/lib/directory-profile-shared";
import { ProfileView } from "./ProfileView";

export function ProfilePage({ profile }: { profile: ProfileData }) {
  const router = useRouter();
  return <ProfileView profile={profile} onChanged={() => router.refresh()} />;
}
