// A message's address on a request's page. Not in live-request, which is for
// the browser only: the portal's page is drawn on the server and calls it.
export const messageAnchor = (id: number) => `message-${id}`;
