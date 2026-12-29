// What is wrong right now, for the Status page and the sidebar's Status
// badge: one rule, so the two always agree. An open incident speaks for its
// service: an internal system's own status is only its declared incident,
// and a tool whose status page reports the outage someone also declared is
// still one outage. Every other service in trouble counts by itself. Safe to
// import from client components.

const IN_TROUBLE = ["degraded", "outage", "maintenance"];

export interface StatusProblem {
  name: string;
  status: string;
  detail: string;
}

/** Open incidents first (in the order given), then services in trouble that no open incident speaks for. */
export function statusProblems(
  services: { id: number; name: string; status: string; status_detail: string }[],
  incidents: { service_id: number; title: string; severity: string; state: string }[]
): StatusProblem[] {
  const open = incidents.filter((i) => i.state === "open");
  const spokenFor = new Set(open.map((i) => i.service_id));
  const name = new Map(services.map((s) => [s.id, s.name]));
  return [
    ...open.map((i) => ({ name: name.get(i.service_id) ?? "Service", status: i.severity, detail: i.title })),
    ...services
      .filter((s) => IN_TROUBLE.includes(s.status) && !spokenFor.has(s.id))
      .map((s) => ({ name: s.name, status: s.status, detail: s.status_detail })),
  ];
}
