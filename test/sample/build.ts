// The whole sample company, made in memory from one date. The same date
// gives the same company, down to every id, file name and minute.

import { Files } from "./files";
import { Tables } from "./kit";
import { addDesk, type Desk } from "./desk";
import { addDocuments, addSpaces, type Doc } from "./documents";
import { addPeople, type Person } from "./people";
import { addPolicies, type Confirmed } from "./policies";
import { addTickets, type Ticket } from "./tickets";

export interface Company {
  now: number;
  tables: Tables;
  files: Files;
  people: Person[];
  docs: Doc[];
  desk: Desk;
  tickets: Ticket[];
  policies: Confirmed;
  handbookConfirmations: number;
}

/** `roles`: the database's own roles by key, which the product makes at its first start. */
export async function buildCompany(now: number, roles: ReadonlyMap<string, number>): Promise<Company> {
  const at = Math.floor(now / 60_000) * 60_000;
  const tables = new Tables();
  const files = await Files.open();
  addSpaces(tables, at);
  const people = addPeople(tables, at, roles);
  const docs = addDocuments(tables, files, at, people);
  const { policies, handbooks } = addPolicies(tables, files, at, people, docs);
  const desk = addDesk(tables, at);
  const tickets = addTickets(tables, files, at, people, desk);
  return { now: at, tables, files, people, docs, desk, tickets, policies, handbookConfirmations: handbooks };
}
