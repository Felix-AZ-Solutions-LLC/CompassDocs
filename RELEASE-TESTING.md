# Release testing

What has to pass before a release goes out. RELEASING.md says how to release; this says when it is ready.

79 lines: 20 run every time, 30 partly or by hand, 29 not yet (January 1, 2027). Change a line's state in the same PR that builds its test.

## When it runs

| Round | When | Time to aim for | What |
|---|---|---|---|
| While building | Every change | About 15 minutes | Lines marked “every time”, plus the licensed tests for the part that changed. |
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
| 1.3 | The licence check still uses the real CompassDocs key | Partly. Checked by hand today |
| 1.4 | Everything going into the release is combined with the newest main before it is tested | Partly. Parts pass alone, then clash when combined |
| 1.5 | Every new page, setting and database table is named in this list's tests | Not yet. New tables were forgotten three times |

### 2. Fresh install

A new customer, from nothing to a first document.

| | Has to work | Today |
|---|---|---|
| 2.1 | The one-line installer on a clean Linux machine, standard edition | Not yet |
| 2.2 | The same with HTTPS and a domain | Partly. Runs only when install files change, and skips the installer script itself |
| 2.3 | The Enterprise edition, then adding a licence | Not yet |
| 2.4 | Setup page, first administrator, sign in, first space, first document, first ticket | Partly. Setup and sign-in only, and only with the HTTPS check |
| 2.5 | Every page opens with no data and says what to do next | Partly. Many pages, not all |
| 2.6 | The finished download starts, on both Intel and ARM machines | Not yet. We build it, and never start it |

### 3. Updating

An existing customer, with their own data in it.

| | Has to work | Today |
|---|---|---|
| 3.1 | Last release to this one, with the full sample company inside | Partly. Done for single tables, not a whole workspace |
| 3.2 | A much older release to this one, in one step | Not yet |
| 3.3 | Restarting a second time changes nothing more | Every time |
| 3.4 | Two copies starting at the same moment | Every time |
| 3.5 | The last release still runs after the update, so going back is safe | Not yet |
| 3.6 | A backup from the last release restores on a clean server, files included | Partly. Same version, same server |
| 3.7 | Counts before and after match: documents, files, people, tickets, confirmations | Not yet |

### 4. The sample company: documents

One fixed set of made-up data that every check loads, so results can be compared.

| | Has to work | Today |
|---|---|---|
| 4.1 | 10 spaces and 500 documents: public, private and space-only, sub-pages five deep | Not yet |
| 4.2 | Every editor block at least once, and one very long document | Not yet |
| 4.3 | Drafts, scheduled, published, sent back, retired and deleted documents | Not yet |
| 4.4 | Files of every kind we accept, one at the size limit and one over it | Not yet |
| 4.5 | 3 handbooks, 20 policies with people who confirmed, are due and are late | Not yet |

### 5. The sample company: helpdesk

Big enough to show what a real desk looks like.

| | Has to work | Today |
|---|---|---|
| 5.1 | 5 teams with 12 agents, covering each way of sharing tickets out, one person away | Not yet |
| 5.2 | 2,000 tickets in every status, with long threads, pictures, zips and merged tickets | Not yet |
| 5.3 | A 16-step workflow partly done, a 40-item checklist, 25 rules, recurring tickets | Not yet |
| 5.4 | Request types, custom fields, approvals, assets, calendar events, saved replies | Not yet |

### 6. The sample company: people and resources

Who is there, and what the server has.

| | Has to work | Today |
|---|---|---|
| 6.1 | 200 people: every role, a manager chain, someone disabled, a customer portal user | Not yet |
| 6.2 | Holidays, two time zones, a clock change and a year end | Not yet |
| 6.3 | The smallest server we recommend, and a nearly full disk | Not yet |

### 7. Documents

Write, find, read, share.

| | Has to work | Today |
|---|---|---|
| 7.1 | Write, save, leave and come back; two people editing the same page | Every time |
| 7.2 | Publish, schedule, unpublish, review, restore an older version | Every time |
| 7.3 | Move, trash and restore, with sub-pages and files | Every time |
| 7.4 | Search, Ctrl K, favorites and links from other pages | Every time |
| 7.5 | Reading styles, page breaks and printing | Every time |
| 7.6 | Bring in a mixed folder of files; send pages out as PDF and Word | Partly. Limits are tested, a real mixed folder is not |
| 7.7 | A private space stays private in search, links, the API and Claude | Every time |

### 8. Policies, handbooks and training

The record has to be right.

| | Has to work | Today |
|---|---|---|
| 8.1 | Ask people to confirm, remind them, confirm, and ask again after a change | Partly. Needs a licence, so GitHub skips most of it |
| 8.2 | The record and its evidence file show who, what version and when | Partly. Needs a licence |
| 8.3 | The confirmation page for people without an account | Partly. Needs a licence |
| 8.4 | Write, publish, read and print a handbook | Every time |
| 8.5 | Training: assign, take, pass, fail and the record | Partly. Lightly covered |

### 9. Helpdesk

The biggest gap: GitHub tests the version without a licence.

| | Has to work | Today |
|---|---|---|
| 9.1 | A ticket from each way in: form, email, portal, phone log, Claude | Partly. Only when I run it by hand |
| 9.2 | Reply, note, undo, pop-out, attachments, merge, split and solve | Partly. Only by hand |
| 9.3 | Queue groups, counts, filters, saved views, and two agents on one ticket | Partly. Only by hand |
| 9.4 | Sharing out: every team setting gives each ticket and step an owner, or says why not | Partly. Only by hand. This is the fault you found |
| 9.5 | A 16-step workflow run to the end: skip, late, away, sent back, stopped | Partly. Only by hand |
| 9.6 | Checklists, rules, approvals and recurring tickets, alone and together | Partly. Only by hand |
| 9.7 | Response times count office hours and holidays correctly | Partly. By date today; it broke at New Year |
| 9.8 | Reports add up to the tickets in the sample company | Partly. Only by hand, with no fixed numbers |
| 9.9 | Customers see their own tickets and nobody else's | Partly. Only by hand |

### 10. Email and connected services

Pretend services every time, the real ones now and then.

| | Has to work | Today |
|---|---|---|
| 10.1 | Email out and in by Microsoft 365 and SMTP, bounces, threading, no mail loops | Every time |
| 10.2 | A service that is slow, down or refusing us: nothing is lost and it says so | Every time |
| 10.3 | Slack, Teams, Google, Intune and Snipe-IT connect, sync and disconnect | Partly. Pretend services; some need a licence |
| 10.4 | One real email out and back, and one real Slack and Teams message, from our own test accounts | Not yet |

### 11. Sign-in, permissions and security

Who can do what.

| | Has to work | Today |
|---|---|---|
| 11.1 | Local sign-in, two-step, lockout and reset | Every time |
| 11.2 | Microsoft, Google and SAML sign-in, and automatic accounts | Partly. Pretend services; Enterprise only |
| 11.3 | Every role against every page and every action, allowed and refused | Partly. Most, not as one full grid |
| 11.4 | Downloads, links and uploads can't be used by the wrong person | Every time |
| 11.5 | Licence added, expired, over its limit and removed: nothing is lost | Partly. Part by hand |

### 12. Claude and the API

Same rules as a person.

| | Has to work | Today |
|---|---|---|
| 12.1 | Claude's document and file tools | Every time |
| 12.2 | Claude's helpdesk tools: drafts only, never sends, never approves | Partly. The browser half needs a licence |
| 12.3 | The public API: reads, writes, limits and refusals | Every time |
| 12.4 | Webhooks are signed, retried and stop when told | Every time |

### 13. Screens and devices

How it looks and where it runs.

| | Has to work | Today |
|---|---|---|
| 13.1 | Each changed page at phone, laptop and wide size, light and dark | Partly. Chosen pages |
| 13.2 | The ten most-used pages in Safari and Firefox | Not yet |
| 13.3 | Keyboard only, and an automatic accessibility check, on those ten pages | Not yet |
| 13.4 | Pictures compared with the last release, so a change nobody meant shows up | Not yet |
| 13.5 | No errors in the browser on any page with the sample company loaded | Not yet |

### 14. Speed and resources

So it does not slow down with use.

| | Has to work | Today |
|---|---|---|
| 14.1 | The ten most-used pages open within a set time with the sample company | Not yet |
| 14.2 | 6 agents working at once for 10 minutes: no slowdown, no errors | Not yet |
| 14.3 | Memory and database connections level off instead of climbing | Not yet |
| 14.4 | Large uploads, big exports and heavy emails stay inside their limits | Partly. Single cases |

### 15. After it is published

Check the thing customers actually get.

| | Has to work | Today |
|---|---|---|
| 15.1 | Both download addresses give the same finished build | Every time |
| 15.2 | Download it as a customer would, start it, sign in and open a page | Not yet |
| 15.3 | Update the last release with it, using the published files | Not yet |
| 15.4 | The website's What's new shows the release | Every time |
| 15.5 | The docs site has the new pages and no broken links | Partly. Checked before merging, not after |
| 15.6 | Our own sites and services answer | Partly. By hand |

## Building it, in order

1. **Each test file gets its own clean database.** 7 of our 22 failed checks were tests tripping over each other's data. It is one reason they pass here and fail on GitHub.
2. **GitHub also tests a licensed copy.** Today it skips 271 browser tests each time, 191 of them helpdesk. A throwaway test licence, made for each run, switches them on.
3. **The checks run side by side.** Today one failed test stops everything after it, so faults turn up one at a time. Run in parallel, one round shows them all. I expect about 15 minutes instead of 40.
4. **Every release is also tested on a moved clock.** New Year, a leap day, a clock change and a late evening. Dates caused 3 failures, and part of a fourth.
5. **The finished download is started before you are told it is live.** Fresh install and update, both editions, both kinds of machine.
6. **One button runs it all and gives one answer.** Ready or not ready, with each line of this list passed or failed. The release script refuses to go on without it.
