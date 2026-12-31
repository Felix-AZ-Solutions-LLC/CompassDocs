import { NextResponse } from "next/server";
import { Readable } from "stream";
import { logoFile, logoKind } from "@/lib/brand-logo";
import { uploadReadStream } from "@/lib/uploads";

export const dynamic = "force-dynamic";

// Serve the uploaded / fetched workspace logo. Deliberately public: the logo
// renders on the login page and the anonymous public site, both pre-auth.
// Only ever streams the logo's own file, or with ?which=word the word logo's
// (opaque random names in the uploads volume), so nothing else is exposed.
export async function GET(req: Request) {
  const logo = await logoFile(logoKind(new URL(req.url).searchParams.get("which")));
  if (!logo) return NextResponse.json({ error: "No logo set." }, { status: 404 });

  const stream = uploadReadStream(logo.file);
  if (!stream) return NextResponse.json({ error: "No logo set." }, { status: 404 });

  return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
    headers: {
      "Content-Type": logo.mime,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      // The URL carries a ?v= cache-buster that changes on every replacement.
      "Cache-Control": "public, max-age=86400",
    },
  });
}
