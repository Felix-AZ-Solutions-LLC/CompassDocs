# Release testing

What has to pass before a release goes out. RELEASING.md says how to release; this says when it is ready.

79 lines: 51 run every time, 25 in the release check, 2 partly or by hand, 1 not yet. Change a line's state in the same PR that builds its test.

The last column is read by the release check (`test/release/answer.mjs`), so it starts with one of these: **Every time** (the tests of every change), **Release check:** or **After publishing:** and the name of the job in `release-check.yml`, **Partly** or **Not yet**. The release check passes or fails the first three, and names the rest as not checked.

## When it runs

| Round | When | Time to aim for | What |
|---|---|---|---|
| While building | Every change | About 20 minutes | Lines marked “every time”, with and without a licence. |
| Ready to release | Once, on the finished release | About 40 minutes | This whole list, with the sample company loaded: fresh install, update, every area, devices and speed. |
| After it is published | Once, on the real download | About 10 minutes | Download, start, update and sign in. You hear “it’s live” only after this. |

## Rules

- Any line fails: the release stops. Nothing is skipped or marked as known to get it out.
- A test that fails once and passes the next time counts as broken. It is fixed before the next release.
- A fault that reaches you gets its own line here, and a test that would have caught it, in the same fix.
- A new feature adds its lines to this list, and its data to the sample company, before it can be released.

## The list

### 1. Before testing starts

The release is complete and is one thing.

| | Has to work | Today |
|---|---|---|
| 1.1 | Version number, changelog and What's new all name the same release | Every time |
| 1.2 | Style guide, type check, dependency audit, secret and code scans pass | Every time |
| 1.3 | The licence check still uses the real CompassDocs key | Every time |
| 1.4 | Everything going into the release is combined with the newest main before it is tested | Every time. If main moved on meanwhile, the release check runs every test again on the two combined |
| 1.5 | Every new page, setting and database table is named in this list's tests | Every time. A new table fails until it is in the sample company or named with a reason, a new page until the access grid says who may open it, a new setting until a test names it (41 older settings are listed in `test/settings-named.test.ts` as not named yet) |

### 2. Fresh install

A new customer, from nothing to a first document.

| | Has to work | Today |
|---|---|---|
| 2.1 | The one-line installer on a clean Linux machine, standard edition | Release check: Fresh install |
| 2.2 | The same with HTTPS and a domain | Release check: HTTPS and a domain |
| 2.3 | The Enterprise edition, then adding a licence | Partly. Installed and started after publishing; a licence is added on a licensed copy every time, not on that install |
| 2.4 | Setup page, first administrator, sign in, first space, first document, first ticket | Release check: Fresh install |
| 2.5 | Every page opens with no data and says what to do next | Release check: Fresh install |
| 2.6 | The finished download starts, on both Intel and ARM machines | Release check: Fresh install |

### 3. Updating

An existing customer, with their own data in it.

| | Has to work | Today |
|---|---|---|
| 3.1 | Last release to this one, with the full sample company inside | Release check: Update from the last |
| 3.2 | A much older release to this one, in one step | Release check: Update from a much older |
| 3.3 | Restarting a second time changes nothing more | Every time |
| 3.4 | Two copies starting at the same moment | Every time |
| 3.5 | The last release still runs after the update, so going back is safe | Release check: Update from |
| 3.6 | A backup from the last release restores on a clean server, files included | Release check: Update from |
| 3.7 | Counts before and after match: documents, files, people, tickets, confirmations | Release check: Update from |

### 4. The sample company: documents

One fixed set of made-up data that every check loads, so results can be compared. `test/sample/company.ts` says what is in it, and `test/sample/load.ts` puts it into a new, empty workspace.

| | Has to work | Today |
|---|---|---|
| 4.1 | 10 spaces and 500 documents: public, private and space-only, sub-pages five deep | Every time |
| 4.2 | Every editor block at least once, and one very long document | Every time |
| 4.3 | Drafts, scheduled, published, sent back, retired and deleted documents | Every time |
| 4.4 | Files of every kind we accept, one at the size limit and one over it | Every time |
| 4.5 | 3 handbooks, 20 policies with people who confirmed, are due and are late | Every time |

### 5. The sample company: helpdesk

Big enough to show what a real desk looks like.

| | Has to work | Today |
|---|---|---|
| 5.1 | 5 teams with 12 agents, covering each way of sharing tickets out, one person away | Every time |
| 5.2 | 2,000 tickets in every status, with long threads, pictures, zips and merged tickets | Every time |
| 5.3 | A 16-step workflow partly done, a 40-item checklist, 25 rules, recurring tickets | Every time |
| 5.4 | Request types, custom fields, approvals, assets, calendar events, saved replies | Every time |

### 6. The sample company: people and resources

Who is there, and what the server has.

| | Has to work | Today |
|---|---|---|
| 6.1 | 200 people: every role, a manager chain, someone disabled, a customer portal user | Every time |
| 6.2 | Holidays, two time zones, a clock change and a year end | Release check: Another date |
| 6.3 | The smallest server we recommend, and a nearly full disk | Release check: Fresh install |

### 7. Documents

Write, find, read, share.

| | Has to work | Today |
|---|---|---|
| 7.1 | Write, save, leave and come back; two people editing the same page | Every time |
| 7.2 | Publish, schedule, unpublish, review, restore an older version | Every time |
| 7.3 | Move, trash and restore, with sub-pages and files | Every time |
| 7.4 | Search, Ctrl K, favorites and links from other pages | Every time |
| 7.5 | Reading styles, page breaks and printing | Every time |
| 7.6 | Bring in a mixed folder of files; send a page out as a PDF | Every time |
| 7.7 | A private space stays private in search, links, the API and Claude | Every time |

### 8. Policies, handbooks and training

The record has to be right.

| | Has to work | Today |
|---|---|---|
| 8.1 | Ask people to confirm, remind them, confirm, and ask again after a change | Every time |
| 8.2 | The record and its evidence file show who, what version and when | Every time |
| 8.3 | The confirmation page for people without an account | Every time |
| 8.4 | Write, publish, read and print a handbook | Every time |
| 8.5 | Training: assign, take, pass, fail and the record | Every time |

### 9. Helpdesk

Tested with a licence on every change since January 1, 2027.

| | Has to work | Today |
|---|---|---|
| 9.1 | A ticket from each way in: form, email, portal, phone log, Claude | Every time |
| 9.2 | Reply, note, undo, pop-out, attachments, merge, split and solve | Every time |
| 9.3 | Queue groups, counts, filters, saved views, and two agents on one ticket | Every time |
| 9.4 | Sharing out: every team setting gives each ticket and step an owner, or says why not | Every time |
| 9.5 | A 16-step workflow run to the end: skip, late, away, sent back, stopped | Every time |
| 9.6 | Checklists, rules, approvals and recurring tickets, alone and together | Every time |
| 9.7 | Response times count office hours and holidays correctly | Every time |
| 9.8 | Reports add up to the tickets in the sample company | Every time |
| 9.9 | Customers see their own tickets and nobody else's | Every time |

### 10. Email and connected services

Pretend services every time, the real ones now and then.

| | Has to work | Today |
|---|---|---|
| 10.1 | Email out and in by Microsoft 365 and SMTP, bounces, threading, no mail loops | Every time |
| 10.2 | A service that is slow, down or refusing us: nothing is lost and it says so | Every time |
| 10.3 | Slack, Teams, Google, Intune and Snipe-IT connect, sync and disconnect | Every time |
| 10.4 | One real email out and back, and one real Slack and Teams message, from our own test accounts | Not yet |

### 11. Sign-in, permissions and security

Who can do what.

| | Has to work | Today |
|---|---|---|
| 11.1 | Local sign-in, two-step, lockout and reset | Every time |
| 11.2 | Microsoft, Google and SAML sign-in, and automatic accounts | Partly. Pretend services; Enterprise only |
| 11.3 | Every role against every page and every action, allowed and refused | Every time |
| 11.4 | Downloads, links and uploads can't be used by the wrong person | Every time |
| 11.5 | Licence added, expired, over its limit and removed: nothing is lost | Every time |

### 12. Claude and the API

Same rules as a person.

| | Has to work | Today |
|---|---|---|
| 12.1 | Claude's document and file tools | Every time |
| 12.2 | Claude's helpdesk tools: drafts only, never sends, never approves | Every time |
| 12.3 | The public API: reads, writes, limits and refusals | Every time |
| 12.4 | Webhooks are signed, retried and stop when told | Every time |

### 13. Screens and devices

How it looks and where it runs.

| | Has to work | Today |
|---|---|---|
| 13.1 | Each page at phone, laptop and wide size, light and dark | Release check: Layout. What a rule can find: too wide, cut off, on top of each other, a button half hidden, can't be read |
| 13.2 | The ten most-used pages in Safari and Firefox | Release check: Ten pages in another browser |
| 13.3 | Keyboard only, and an automatic accessibility check, on those ten pages | Release check: Ten pages by keyboard and with axe |
| 13.4 | Pictures compared with the last release, so a change nobody meant shows up | Release check: Pictures. It lists what looks different; a person looks |
| 13.5 | No errors in the browser on any page with the sample company loaded | Release check: Every page |

### 14. Speed and resources

So it does not slow down with use.

| | Has to work | Today |
|---|---|---|
| 14.1 | The ten most-used pages open within a set time with the sample company | Release check: Ten pages in time |
| 14.2 | 6 agents working at once for 10 minutes: no slowdown, no errors | Release check: Six agents at once |
| 14.3 | Memory and database connections level off instead of climbing | Release check: Six agents at once |
| 14.4 | Large uploads, big exports and heavy emails stay inside their limits | Every time |

### 15. After it is published

Check the thing customers actually get.

| | Has to work | Today |
|---|---|---|
| 15.1 | Both download addresses give the same finished build | Every time |
| 15.2 | Download it as a customer would, start it, sign in and open a page | After publishing: Fresh install |
| 15.3 | Update the last release with it, using the published files | After publishing: Update from the last |
| 15.4 | The website's What's new shows the release | After publishing: Our website, docs and services |
| 15.5 | The docs site has the new pages and no broken links | After publishing: Our website, docs and services |
| 15.6 | Our own sites and services answer | After publishing: Our website, docs and services |

## Building it, in order

1. **Each test file gets its own clean database.** Built January 1, 2027. 7 of our 22 failed checks were tests tripping over each other's data.
2. **GitHub also tests a licensed copy.** Built January 1, 2027. It used to skip 271 browser tests each time, 191 of them helpdesk. Now 636 run on a licensed copy. Their first run found a real fault: a search box too wide for phones.
3. **The checks run side by side.** Built January 1, 2027. One round shows every fault, in about 19 minutes instead of about 40.
4. **Every release is also tested on a moved clock.** Built January 2, 2027. New Year's Eve, a leap day, a clock change and a late evening. Dates caused 3 failures, and part of a fourth.
5. **The finished download is started before you are told it is live.** Built January 2, 2027. Fresh install and update, both editions, both kinds of machine.
6. **It runs by itself and gives one answer.** Built January 2, 2027. Ready or not ready, with each line of this list passed or failed. Nobody's update gets a build that isn't ready, and the release refuses to go on.
