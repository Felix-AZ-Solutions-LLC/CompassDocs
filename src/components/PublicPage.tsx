/** The column of a page on the public site that isn't a document: its front page, a space, search. A document fills the width itself (StandaloneDoc). */
export function PublicPage({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-standalone px-6 py-8">{children}</div>;
}
