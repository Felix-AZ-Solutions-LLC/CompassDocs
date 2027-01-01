// Where a request's read-only view lives (./RequestView); `from` is the
// step's ticket it was opened from. Until 1.41.0 this file also held the
// side column's workflow cards; the steps are on the Steps tab now.

export const requestViewHref = (request: number, from?: number) => `/desk/requests/${request}${from ? `?from=${from}` : ""}`;
