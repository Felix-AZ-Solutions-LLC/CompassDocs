// The access grid (test/support/access-grid.ts) for everything that is not
// the helpdesk or the workspace's settings: documents, people, training,
// newsletters, the customer portal, the API and the addresses that are open
// to everyone.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/access-app.test.ts

import { runGrid } from "./support/access-run";

runGrid((address) => !/^api\/(admin|helpdesk)(\/|$)/.test(address));
