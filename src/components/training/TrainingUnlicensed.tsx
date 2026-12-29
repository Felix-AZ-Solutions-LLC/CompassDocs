/** Where Training would be, in a workspace whose license doesn't have it. */
export function TrainingUnlicensed() {
  return (
    <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
      Training requires a license with the <code className="text-xs">training</code> entitlement.
    </p>
  );
}
