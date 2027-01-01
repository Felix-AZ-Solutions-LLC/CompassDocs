// The edition GitHub's licensed browser tests are built with: what core itself
// carries that needs a licence, and nothing from the enterprise overlay, whose
// code is private (sign-in with Microsoft or Google, directory sync and the
// rest are tested there). test/support/licensed-build.mjs puts it in place.

import type { EnterpriseEdition } from "@/ee-contract";

const edition: EnterpriseEdition = {
  present: true,
  features: ["helpdesk", "policy_ack", "training"],
};

export default edition;
