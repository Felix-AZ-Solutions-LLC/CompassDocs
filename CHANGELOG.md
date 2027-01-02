# Changelog

All notable changes to CompassDocs are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/), and the project follows
[Semantic Versioning](https://semver.org/).

## [1.44.7] - 2027-01-02

### Improved
- The corner where the top bar and the side rail meet is rounded.

### Fixed
- **The button that opens and closes the sidebar shows in full while you edit a document.** The Save bar covered half
  of it, and on a phone most of the open menu.

### Checks
- The release check finds buttons that are partly hidden behind something.

## [1.44.6] - 2027-01-02

The faults that were left.

### Security
- **Your public site no longer shows retired documents or policies people read only in a handbook.** They are gone
  from its pages, lists, search, links and files. Share links and people who sign in see what they saw before.
- A file or picture somebody sent is served under its own, stricter rules on a built server too, not only the
  general ones.
- KaTeX, which draws formulas in diagrams, is 0.19.8 (GHSA-238p-pmpm-9mq7, low).

### Improved
- **A change that was sent back can be picked up again.** The document says who sent it back and why, with a button
  that opens your own text.
- **A page that isn't for you says so**, and names the permission it needs. It used to drop you on the dashboard.
- **A ticket opens with fewer requests to the server:** 62 in place of 101 from a link, 25 in place of 31 from the list.
  It no longer asks for pages and menus nobody has opened.
- A workflow step that waits says for what: an approval, a day, the requester or the step before it.
- An approval in the desk shows the files of its request.
- Web pages (.html) in a folder of Markdown come in as pages.

### Fixed
- **Checkboxes in the editor sit on their line.** They hung about 8 pixels below it.
- **A list with bullets and checkboxes mixed** keeps its shape in the editor. It got an empty checkbox in front.
- **A workflow step's own due day stays** while its ticket waits or is on hold. It used to move.
- The portal's logo and the Help Center's picture show in their settings cards while the portal is off.
- The desk follows the theme you chose on another device. It kept the old one until you opened a page outside the desk.
- Training without a license shows the same notice as every other licensed section.

## [1.44.5] - 2027-01-02

Small things found along the way, all put right at once.

### Improved
- **Answers from Ask link to their sources.** "[Doc 1]" in an answer is now a small number that opens that
  document, and each source under the answer carries its number.
- **Search says how many it found** and can show the rest. It used to stop at the first 25 without saying so.
- **Ctrl K finds what you typed**: words in any order, without their spaces, by their first letters or with a
  typing slip. It no longer lists names that only happen to contain the same letters.
- On a policy, the confirmation comes before Previous and Next.
- Checklists in a document have the box where the bullet was, and GitHub's `> [!WARNING]` notes are callouts.
- Training's bar has one piece for each slide and a mark for the confirmation.
- The list of people after "@" in a comment opens under the box, not over the comment you are answering.
- In the desk, a long "Answer from" address goes under its label before it is cut.

### Fixed
- **A new document keeps its "In short" and "Applies to".** They were lost when filled in before the first save.
- **A change sent for review says what it doesn't carry**: the category, parent page, cover or schedule. They
  were left out without a word.
- Links between documents made or removed on the page are in the audit log.
- Without the license, a training or read confirmation page says so instead of "not found".
- A file missing from the server's storage, and a backup that is no longer there, each say so.
- An approval email writes a form's dates the way your workspace does.
- An update that takes a while to start no longer leaves an error in Diagnostics for being asked too early.
- "Started this month" in the directory leaves out a day still to come, and a start late last month.
- A list opened from a search or a filter in the desk no longer says it came from Reports.
- The single sign-on page no longer speaks of old versions, and permissions write AI, API and SSO in capitals.

### API
- `GET /api/v1/spaces` gives each space's `front_style`.

## [1.44.4] - 2027-01-02

Found by opening every page as six kinds of people, in every size, in light and in dark.

### Fixed
- **An agent who edits a macro can choose their teams.** "Who can use it" and "Move to team" were empty for
  agents, because the list came from an address only managers may read.
- A deleted ticket opened by an agent no longer has an empty recycle bin beside it.
- The page that says something is for helpdesk managers has a heading.

### Easier to read
- Links in a sentence stand out on dark pages, and the palest grey words (line numbers in version history,
  dashes in tables, the audit log, Training and Analytics) are dark enough to read.
- Screen readers name the editor's text, a callout's kind, Write and Proofread, and the people in the ticket
  list the way they look.

### Releases
- Before each release, every page is now opened as an administrator, a manager, an agent, a viewer, a
  customer and someone signed out; laid out at three sizes, light and dark; and pictured beside the last
  release. The ten most used pages are tried in Safari's engine and in Firefox, with the keyboard alone, with
  an accessibility check and against the clock, and six agents work at once for ten minutes.

## [1.44.3] - 2027-01-02

Found while testing training, imports, licences, connections and large files from start to finish.

### Security
- **An upload that is too big is refused as soon as it passes the limit.** An upload that didn't state its
  size was read into memory whole before its size was checked, so a few very large ones could slow or
  stop a server. One of the addresses that take files needs no sign-in, only an upload link.

### Fixed
- **Importing a folder or an export.** One odd file name or one damaged page no longer stops the whole
  import, and every file left out is named. Links between pages lead to the pages, pictures with spaces
  or brackets in their names come along, a Mac's hidden files are ignored, and two pages with the same
  title in one space stay two pages.
- **The training matrix keeps two courses with the same title apart**, and so do its CSV, its snapshots and
  the audit package. A course someone had finished could show as not assigned.
- A desk import whose CSV can't be read says why and on which line.
- Ask in Slack shows a heading in an answer as a bold line, not with a stray star.

### Releases
- Tested every time from now on: a training from assigned to the auditor's file, a licence from added to
  removed and back, a mixed folder brought in, each connection from connected to disconnected, and the
  memory that large files and exports take.

## [1.44.2] - 2027-01-02

Every release is now installed, updated and restored the way you would do it, before you can get it.

### Releases
- **No update reaches you until it has passed.** The finished download is installed on clean Intel and
  ARM machines, started with HTTPS, and updated from the last release and from a much older one with a
  made-up company of 500 documents and 2,000 tickets inside. Nothing may be lost, going back has to
  work, and a backup has to restore on a clean server. Only then does `latest` move to it.
- All data tests also run at New Year, on a leap day, over a clock change and late in the evening.
- Every role is tried against every page and every address the app answers, allowed and refused.

### Fixed
- **A backup from an older version can be restored on a newer server.** The restore stopped with an
  error when a later version had added something that points at people or documents. It now clears the
  way first, and only after checking that the file holds a workspace.
- **And it works as soon as it is restored.** The server brings it up to date right away; before, some
  pages could fail until the next restart.
- **A due day set by a workflow step or a recurring ticket stays** when someone changes the priority, the
  team or the office hours. It used to become due at once, or lose its day. Tickets opened before this
  version behave as before.
- **A full disk says so.** Adding a file when the server's disk is full now tells you that, and the room
  the unfinished file took is given back.
- A newsletter's button stayed a button only until the newsletter was opened and saved again, and its
  words were hard to read on a dark page.
- The API tokens and single sign-on settings pages no longer draw twice when they open.

## [1.44.1] - 2027-01-01

A security fix. Update soon if people outside your company can reach your CompassDocs address.

### Security
- **Page titles no longer give names away.** Without signing in, someone who knew how could see the
  titles of documents, drafts and private spaces included, and the names of people in the directory.
  They could not open the documents or see anything else about those people. These pages now check who
  is asking first, and a test covers every page like them, so a new one can't bring this back.
- **A newsletter that isn't sent yet is only for those who work on it.** Anyone signed in who knew how
  could read one, drafts included. They could not change it.
- **Another team's macro is no longer readable by its number.** An agent's list already left it out.

## [1.44.0] - 2027-01-01

Every rule on one page, written as a plain sentence.

### Rules
- **One page for automations and assignment rules,** in the order they run: each in words, with on and
  off, when it last ran, and what it couldn't do. The old addresses lead here. Existing rules keep
  working as they did.
- **Write a rule as a sentence.** When, If and Then are short pieces you click to change, by mouse,
  keyboard or phone. Start from a ready-made rule or from nothing.
- **Try it first** on your recent tickets, or on one by its number: which would match, and what would
  change on each. Nothing is changed or sent.
- **See what it did.** Each rule keeps 30 days of history. "Why?" on a ticket says which rule changed it
  and what matched.
- **Quiet tickets.** A rule can run when nobody has answered, or the requester hasn't written, for some
  hours or days.
- **More to check:** status, owner, tags, VIPs, the requester's department and office, office hours and
  form answers. Ask for all of them, or any.
- **More to do:** give the ticket to the next person in turn, the least busy or whoever is on call, and
  stop the rules below.
- **Two rules that disagree** say so on both, before and after you save.
- **Team leads can look** at the rules that touch their teams. They can't change them.
- The Claude connector drafts all of this. A rule it drafts stays off until someone turns it on.

## [1.43.0] - 2027-01-01

Checklists with people and dates, and one page for everything that waits for you.

### Checklists
- **A short card on the ticket** shows what is next, who has it and what is late. "Show all" opens the
  rest.
- **Each item can have** a person or a team, a due date and a note. Say an item can't be done, and why:
  it stops holding up the ticket, and the ticket's owner is told.
- **Sections** group a long checklist, on the ticket and in the editor. Paste a list and each line
  becomes an item.
- **Reminders.** Whoever has an item hears the working day before it is due and when it is late, in
  office hours only.
- **Another team can tick its own items,** add a note and take one, without seeing the rest of the
  ticket. They see its number and subject.
- **Progress on the queue's cards,** "12/40", in red when something is late.
- **Rules, macros and recurring tickets can add checklists.** A rule adds each once to a ticket. A
  checklist one of them uses can't be deleted until you take it off.
- The Claude connector's checklist tools take people, due dates, notes and sections.

### My steps
- **A new page on the desk** lists your workflow steps and checklist items from every ticket, late first,
  with the ones nobody has taken beside them. Its badge counts what is late or due today.

## [1.42.0] - 2027-01-01

Build a workflow the way you would write a list.

### The workflow builder
- **An outline.** A line for each step, with its name, who does it and when it is due changed in place.
  The other settings open under the line. Group steps in stages that fold.
- **Type it or paste it.** Write a whole workflow from the keyboard, or paste a list and get a step for
  each line.
- **Change it quickly.** Drag steps or move them with the keyboard, duplicate a step, a stage or a whole
  workflow, change several steps at once, and undo any of it.
- **Steps without tickets.** A new step is done in the request itself. Switch on its own ticket when
  another team should work it from their queue. Rules and the assignment rules only see steps with
  tickets.
- **Ready-made workflows:** New starter, Leaver, Access request, Purchase, and Room or event setup, each
  with its steps, people, dates and request form. You choose the teams and publish it when it's right.
- **Existing workflows are unchanged.** "Put these in stages" groups one by due date when you ask it to.
- **Picture** shows the workflow as a drawing, to look at and print.
- The Claude connector can draft stages, and steps done in the request.

### For the person who asked
- Their request shows each stage with how much of it is done: "Before day one, 3 of 4 done".
- A person chosen in a form shows by name on the request and in the desk. Before, both showed a number.

## [1.41.0] - 2027-01-01

A request with a workflow, followed in one place, and workflows started from the desk.

### Steps of a request
- **One number for everything.** A step's ticket is its request's number and its place: #1003-4 is step
  4 of #1003. Steps made before this version get theirs too, and old links still work. Type 1003-4 in
  search, in a dialog or to Claude to find it. The API, webhooks and Claude's tools add `ref`; `number`
  stays the key.
- **The Steps tab** on a request shows what is next, how far along it is, and every step: who has it,
  when it is due and how it stands. Finish a step there, give it out before it starts,
  skip it, add one, send it back, or say it can't be done. It takes the place of the workflow cards
  beside the ticket.
- **Add a step to one request** as it runs. It is a line in the request, with its own owner and due day,
  and no ticket. Rules don't see these steps.
- **The queue folds steps under their request,** with the next one and how many are open. Show each step
  as a card of its own from the sort menu.
- **Late steps are chased.** Whoever has a step hears the working day before it is due, and when it is
  late. Steps already late when you update are not announced again.
- **Cover.** When someone is away, their steps move the way their team's tickets do. Steps of someone who
  has left always move.
- **Choose what the person who asked sees.** They see each step, as today. Switch off a workflow's "The
  person who asked sees each step" and they see only how many are done.
- A workflow's lines in the conversation fold into one. Notices and emails say "step", not "task".

### Start a workflow from the desk
- **Start a workflow** in the queue and on the Workflows page: choose one, say who it is for, fill in
  its form. No ticket is needed first.
- **You list the groups who can,** in Desk settings, Workflows, for the whole desk or for one workflow.
  They also need a desk role. Until you list a group, only desk Admins can start one this way, and
  starting one from a ticket works as before. Once you do, the list decides that too.

### Reports
- **A request counts once.** Created, solved, backlog, first reply, resolution and target figures leave
  out its steps' tickets, so they can be lower than before, for past dates too. Open now, unassigned and
  each agent's workload still count them. Choose the Workflow channel to report on steps.
- New Steps dashboard: where requests wait, and which steps run late. The CSV export adds Type and Step of.
- New webhook events: `step.started`, `step.updated`, `step.done`, for steps without a ticket.

### Fixed
- The list of people under a policy: its search box stuck out at most phone widths.

## [1.40.0] - 2027-01-01

Workflows, rules and checklists: a full review, and the faults it found.

### Workflows
- **Every step gets an owner.** A step's ticket went to its team with nobody on it, whatever the team's
  assignment settings said. It now goes out the team's usual way, or to who the step names: a person,
  the request's owner, or whoever did an earlier step ("Who does it" in the builder). The builder and
  the test run say when a team shares nothing out (Manual), so its steps wait until someone takes them.
- **Solving a request with steps still open asks first**, then closes them and tells whoever had them.
  A bulk edit, a macro, the API and Claude do the same without asking. "Cancel workflow" closes them
  too, as its question always said. Taking back "This is sorted" opens them again.
- **A step is never due before it starts.** When a request comes in late, its step is due at the end
  of that working day and says "Started late".
- **A step says where it belongs:** "Step 4 of 16 of #1003" on its card and its ticket. Searching for a
  request's number finds its steps. A stopped workflow says "Stopped" in the queue.
- **A step's ticket opens on an internal note**, shows who asked, and has "Ask the requester". A reply
  on it reached nobody.
- **The builder:** any number of days or hours, names for groups, Undo on Remove, and each card shows
  its rules, who does it and its checklists. Dates in a step's text follow the workspace's format.
- **Rules and webhooks see steps.** A rule that ticks Workflow under "Came in through" runs when a
  step starts; no other rule touches one. `ticket.created` is sent for steps, and their `ticket`
  carries `parent` (`number`, `step`).

### Rules
- **A rule that moves a ticket and names someone outside that team** now moves it, leaves the person
  out, and says so on the ticket. It did neither, and said nothing. The editor warns you first.
- **A ticket moved to a team that shares out its tickets gets an owner,** whoever or whatever moved it.
  An open ticket whose owner can't work in the new team is no longer left with them.
- **The list says what each rule does** in one sentence, when it last ran, how often in the last seven
  days, and why it couldn't finish.
- "Notify the owner" tells the team when a ticket has no owner. If there is nobody to tell, or a rule
  can't solve a ticket, the ticket says so. Rules for missed targets say which target was missed.
- Move a rule to the top, the bottom or a position.

### Checklists
- **Paste a list** and each line becomes an item. **Select several items** to set their team, due date
  or Required together. Duplicate a checklist, and put a deleted one back within 30 days.
- **Ticks are short lines** in the conversation, several in a row fold into one, and they show at once.

### Notices
- **One thing that happens tells each person once,** with the most important notice.

## [1.39.3] - 2027-01-01

Five small faults on the desk and in search.

### Fixed
- **The reply box stays where it is** when a held reply goes out. The reply on its way waited above
  the box, so the box moved up as it left and a click could miss. It now waits where it will land:
  under the box with the newest message first, above it with the oldest first.
- **The 12-hour setting** reaches the rest of the helpdesk: the local time on contact cards, holidays,
  office hours, the reply target tester, "resumes tomorrow 9:00 AM" on a ticket, and what people
  asking for help read about when a team is open.
- **The next event in the top bar** is in your own time zone from the first page after you sign in.
  It was briefly in UTC.
- **Ask lists fewer people who have nothing to do with the question.** "How do I book time off?"
  found the Office Manager, because "off" is in "Office". Words now count as words, and job titles and
  departments only when the question may be asking for someone. A name always counts.
- **Previews in search read as text.** Checkboxes, list dashes, callout titles and links cut in half
  by the preview still showed their marks.

## [1.39.2] - 2027-01-01

Small faults, found while retaking the website's pictures.

### Fixed
- **"Updated by" after an approval** names the person whose change was approved. It kept the editor
  before them, in the dashboard, the document and everywhere else that says who updated it. The
  version history had it right. Documents nothing has touched since their approval are corrected.
- **The editor's buttons stay where they are** as you start typing. "Unsaved changes" and "Kept on
  this device" pushed them onto a second row on a laptop, and moved the page down.
- **Comparing two versions side by side** in Markdown gives the text the room. The line numbers took
  half of it.
- **Diagrams with "reduce motion" on** are drawn like anyone else's, not as small scattered boxes.
- **Analytics:** the last two dates under the chart no longer run together.
- **A wide logo in emails and newsletters** keeps its shape. It was squeezed into a square.
- The sample values in email template previews use a made-up person.

## [1.39.1] - 2027-01-01

Two fixes for the helpdesk: reply times, and events in the calendar.

### Fixed
- **First reply times were wrong since 1.30.0.** An ordinary reply was recorded as sent the moment
  its ticket was opened, so the first reply in reports read as instant and a late one counted as
  on time. New replies are recorded when they are sent, and the update puts the stored times right
  from each ticket's own messages. Reports for that period will change: they show the real times
  now. Overdue warnings and alerts while a ticket waited were right all along.
- **The desk's calendar** drew every event at midnight in the Day and Week views since 1.29.3.
  Events stand at their hour again.

## [1.39.0] - 2026-12-31

Handbooks, share links and public pages read like every other document, and authors hear about
comments.

### Added
- **Handbooks use the document page**: the same sheet, text size, contents bar, cover, facts box
  and page breaks. A policy's attached PDF shows in the handbook too.
- **Share links and public pages** have the same sheet, with Contents and Aa. Text size and width
  are kept in the visitor's browser.
- **Authors are told about comments**: whoever wrote the newest version and whoever wrote the
  document first, once each. The setting is now called **Comments**.

### Changed
- **One way to confirm.** A policy, a policy in a handbook and a whole handbook have the same card,
  with one button: "I've read and understood this". Handbooks no longer have a box to tick first.
  What is recorded, who may confirm and signatures are the same as before.
- **Requests to read a policy open it at the start**, not at the confirm button: notifications,
  emails, to-dos, the dashboard, Slack and Teams. Links already sent do the same.
- A public policy or procedure shows its facts box: who it applies to, when it was last reviewed
  and the key points. The owner is never named there.

### Fixed
- On public and shared pages a link to another document led to the sign-in page. It now goes to
  that document's public page, or is plain text when it isn't public.
- Public and shared pages sent the document's source text to the browser, with the addresses of
  private documents it links to and comments hidden in its Markdown.
- A handbook with one policy showed an empty "Next policy" box.

## [1.38.0] - 2026-12-31

Write on the same sheet readers see, with an optional cover, a facts box on policies and
procedures, and page breaks.

### Added
- **The editor is the reader's sheet.** The title and the text are written where they will be
  read, at the same width and size. The document's details sit beside the sheet, or fold into
  one line above it where there isn't room.
- **A cover** for a document: a colored top with the title, the summary and the key facts. It is
  a switch in the details, off by default. Also in templates, exports, the API and for Claude.
- **A facts box** at the top of policies and procedures: who it applies to, who owns it, when it
  was last reviewed and the key points. It fills itself in, and isn't there when nothing is known.
- **Page breaks**, from Insert or "/", with a section name if you like. A break starts a new sheet
  on screen and a new page on paper. In Markdown: `::page-break[Section name]`.
- Claude can add page breaks, turn a cover on or off, and knows when to use them.

### Changed
- **Aa** (text size and width) applies in the editor too, in place of its own width button.
- "Handbook wording" is now **In short and Applies to**, and Insert's "Training page break" is
  **Training slide**.

### Fixed
- The rich editor broke a training quiz or a compliance block on save. Both are now a card there,
  and are saved back exactly as they were.
- The side panel marked the wrong section as the current one in some documents.
- A long tooltip near the right edge could make a page slide sideways, the editor most of all.

## [1.37.0] - 2026-12-31

Spaces open with a front page, and documents are a sheet of paper with nothing beside the text.

### Added
- **A front page for every space**: a big search box, where to start, everything in the space,
  what changed this month and who to ask. It is the view a space opens with, unless an admin had
  chosen another one or you picked your own. The **View** menu has the other layouts.
- **Four front page styles**, chosen per space: Blue card (the default), Open and white, Soft
  blue band, Two halves. In the space's settings, or **More → Front page style…** on its page.
- **Linked documents open beside** the one you're reading. Back or Close returns you to where you
  were; **Open in full** goes there. Ctrl-click and the middle button open a new tab as before.
- **The side panel shows the space you're in**: its pages, opened to where you are, and the
  sections of the document you're reading. **All spaces** brings the whole list back.
- **A sheet of paper.** One row above the sheet has Edit, Copy link, Aa, the star and More. On
  the sheet are the title, one quiet line, and the text.
- **A small bar at the bottom** with Contents, Aa and where you are ("3 of 9"), and a thin line
  at the top that fills as you read.
- **Aa**: text size and document width, kept on your account.
- **Previous and Next** at the end of a document, in the order of the side panel. They never
  lead to a page you can't open.
- **Last reviewed** in the quiet line, for every reader, on documents that have been reviewed.
- Linked documents at the end are cards with their summary.

### Changed
- One **View** menu replaces the row of layout buttons on a space's page.
- Large spaces open much faster: the first 100 documents, then more as you ask.
- **On a phone the left strip is a drawer** behind a menu button, on every page, so the page has
  the full width.
- Attachments, related documents and "Linked from" moved from the right-hand side to the end of
  the text. Sub-pages are listed there only when the side panel isn't on screen.
- Notices above a document are compact rows, and a published page no longer says so.
- Document width is now separate from the app's page width. If you had the app at Full, your
  documents stay at Full.
- Callouts, accordions, tabs and code are as wide as the text; tables, diagrams and pictures may
  be wider.

### Fixed
- The rich editor turned level 4 to 6 headings into plain text on save.
- Small headings looked like body text.
- Text was squeezed on a tablet with the side panel open.
- Searching in a space gave the number of results listed, not the number found.
- Pages could slide sideways on a phone.
- The create-space API ignored `default_view`.

## [1.36.0] - 2026-12-31

Better reading inside a document: search opens at the words, tables and pictures are easier
to use, a PDF shows on its page, and printing leaves nothing out.

### Added
- **Search opens a document at the words you looked for**, marked, with "1 of 3 matches",
  next and previous. From the main search, Ctrl K and the search in a space. What you searched
  for stays in your browser.
- **Copy a link to one section**: a link icon beside each heading.
- **Next and previous through a document's pictures**, with the caption. Swipe and pinch on a
  touch screen, arrows on a keyboard. Pictures on tickets have it too.
- **An attached PDF shows on the page** when the page has little text and one PDF. In the
  file's menu, **Show on the page** and **Don't show on the page** decide it for any PDF. On a
  phone it is a card with Open.
- **The readable version comparison marks the words that changed**, as Removed and Added.

### Changed
- **Calmer tables**: the filter box comes from 10 rows (was 4), a third click on a heading puts
  the rows back in order, the heading row stays in view, and a shadow shows there are more
  columns to the side. Sorting works from the keyboard.

### Fixed
- **Printing left text out**: tabs that weren't open, closed accordions, the ends of long code
  lines and the later questions of a decision guide. Filter boxes and buttons don't print.
- A link to a heading inside a closed tab or accordion did nothing. It opens it and goes there.
- Enlarged diagrams were unreadable in dark mode.

## [1.35.1] - 2026-12-31

Claude knows everything the document editor can do, the email layout included.

### Added
- **The Claude connector can use every block and format of the editor.** An email ready to
  copy, run blocks, color panels, side-by-side columns, sized pictures, alignment and the rest
  are in the writing guide, each with an example written the way the editor saves it. The
  blocks are also named where assistants look first, for those that never open the guide. A
  new editor block can't ship without its place there.
- **`create_doc` and `update_doc` set what the editor sets beside the text**: the category,
  when a document publishes and unpublishes by itself, and a policy's In short and Applies to.
  The same rights apply as in the editor.
- **`link_docs`** links two documents (related, procedure for, supersedes) or takes a link away.
- `list_spaces` shows each space's categories. `read_doc` shows the category, linked
  documents, files, In short, Applies to and, to people who can edit, the schedule.

### Changed
- Write with AI knows the blocks, and rewriting and Proofread are told to keep them as they are.

### Fixed
- **A callout inside an accordion or a tab came apart when the page was saved in the editor**,
  leaving a stray ":::" on the page, and one more with every save. A page already damaged
  keeps its ":::" until you delete it, and gets no new ones.
- Color panels had no color on the page, and tables without borders showed borders and sorting.
- A video's still picture was lost when the page was edited again.
- The email block's copy buttons were cut off on a phone.

## [1.35.0] - 2026-12-31

Claude can read the text files attached to a ticket.

### Added
- **`hd_read_attachment` in the Claude connector**: the text of a file on a ticket (a log, a
  CSV, JSON or another plain-text file up to 5 MB), for an agent who works that ticket. Long
  files come in parts. Pictures, PDFs and Office files still open from the ticket.
- **`hd_queue` takes `attachment`**: only tickets with a file whose name contains it.

## [1.34.0] - 2026-12-31

Directory, Links, News and Status are one click away, at the top of every page, and the
people you name under a space's "Who can edit" can edit there.

### Changed
- **Directory, Links, News and Status are icons at the top right**, beside New. Point at one
  to see its name; the one you're on is lit. They were two clicks away, under Essentials in
  the sidebar. On a phone, where the bar has no room for them, Essentials is still there.
- **Analytics and Trash are under My work**, folded into Manage as before.
- Status shows a dot at the top of every page while a service has a problem.
- On a tablet the search box is shorter, so there is room for your organization's name.
- **Space author**, the role behind "Who can edit", now holds everything it takes to write in
  that space: create, edit, move, delete and restore drafts, attach files, and use the writing
  help. It still can't publish past review or make a public link. Settings, Spaces says that
  the list works whatever the person's role is.

### Fixed
- **Someone given edit access to a space could see Edit but not use it.** If their own role
  was Viewer, clicking Edit sent them to the Dashboard, and New did the same. This applied to
  people named on the space, to groups, and to custom roles with "Author in space".
- Opening the edit address of a document you can't edit shows the document, not the Dashboard.
- Saving a space's settings no longer adds the Space author role to people who can edit there
  through a narrower role of your own.
- Helpdesk settings: a rule's "Try it" keeps its answer when the departments load after it.

## [1.33.0] - 2026-12-31

New, notifications and your picture are at the top right, Settings is at the bottom of the
sidebar, and your logo can look the way you want in the bar.

### Added
- **Five looks for your logo in the bar at the top**, in Settings under Workspace: on a
  white box (as now, and the default), on a soft box, or with no box.
- **A word logo.** Upload your full logo with its lettering and it takes the place of the
  company name in the bar, by itself or on a white box. Your square logo still shows on the
  sign-in page, in email and everywhere else.
- Each look is shown on your own bar color before you save, and says when your logo would be
  hard to see. A word logo that would be lost on your color is put on a white box for you.

### Changed
- **New, notifications and your picture moved to the top right.** New has its name on it, and
  Search is in the middle. On a phone New is a plus.
- **Settings is at the bottom of the sidebar**, apart from the pages people use every day.

### Fixed
- On a tablet with the side panel open, the Dashboard's Ask button is no longer cut off.

## [1.32.0] - 2026-12-31

A calmer sidebar: one bar across the top, a panel that slides, and nothing that jumps
when you open or close it.

### Added
- **A bar across the top** with your logo, your company's full name and the search box
  (Ctrl K). It stays the same on every page.
- **Recently opened**: the Dashboard's side panel lists what you read last, under your
  favorites.
- **"[" opens and closes the side panel.** It is in Ctrl K and in the list of shortcuts
  too.

### Changed
- **The side panel slides** open and shut, and the page moves with it. One round handle
  on its edge does both, and so does choosing the section you're in. With reduced motion
  set on your device it opens at once.
- **More is now two clear places.** Essentials has Directory, Links, News and Status, with
  Analytics and Trash under Manage. My work has your to-dos, drafts, reviews, training and
  compliance, with the count of what waits on you.
- **One tray at the bottom** holds New document, notifications and your picture. An amber
  dot means something is unread; the number is in the list it opens.
- **Your picture opens a menu**: your account, What's new, the theme and Sign out.
- The icons fit in a short window, with nothing cut off.

### Security
- js-yaml 3.15.3, which fixes a way to make the server work too hard on a crafted file
  (CVE-2026-162278). CompassDocs reads YAML when someone imports documents.

### Upgrade notes
- Nothing to configure. Whether each person's panel was open or closed is kept. Pages are
  as wide as before, and the bar takes 56 pixels of their height.

## [1.31.0] - 2026-12-30

Diagnostics: one check of everything, a record of what went wrong, and a report you can
send to support.

### Added
- **Run full check** (Settings, System, Diagnostics): over 40 checks of the server,
  database, files and backups, email, sign-in, background work, search and AI, helpdesk,
  integrations, license and the browser you use. Problems come first, each with a way to
  fix it.
- **A report file.** Every full check is kept as a report (the last ten): the check
  results, server and database figures, recent errors, which features are used, how many
  of everything is stored, 30 days of activity and which settings are on. It holds no
  document or ticket text, no names of people and no passwords.
- **Send to support**: say what is going wrong, read the file first if you like, and
  send it. Download is there for when this workspace can't send email.
- **Recent errors**: what the server and people's browsers ran into, counted, kept 30
  days without names.
- **`node diagnose.cjs`** on the server, for when CompassDocs won't start: it checks the
  settings, database, encryption key, folders, memory, disk and network, and says what
  is wrong in plain words.

### Changed
- An error page's reference number can be found in Recent errors.

### Upgrade notes
- Nothing to configure. Four small tables are added by themselves at start.
- The report names your site's address and license number, so support knows whose it is.
  Nothing is sent unless you send it.

## [1.30.0] - 2026-12-30

Log contact: tell a ticket that you called, visited or wrote from somewhere else, and
it stops waiting for a reply.

### Added
- **Log contact**, a third tab beside Reply and Internal note (`l`). Say how you reached
  the person, when, and what was said. Only agents see it, and no email goes out.
- **It counts as the answer.** The ticket leaves Needs a reply and the counter stops. If
  nobody had answered yet, it is the first reply, at the time you give. A new message
  from the person brings the ticket back with a fresh counter.
- **Log it**, **Log and wait on them** or **Log and solve**, each with Undo.
- **Left voicemail** waits on the person. If they haven't answered by the next working
  day, the ticket comes back to the queue and its owner is told.
- **Reports** count calls, visits and other contact, by team and by agent.
- The API and Claude see how and when a person was reached, on the internal note.

### Changed
- First reply time counts a logged contact as well as a written reply.

### Upgrade notes
- Nothing to configure. Four columns are added to the messages table by themselves at
  start.
- Logging needs the rights to add internal notes and to answer the requester, which
  agents have.

## [1.29.14] - 2026-12-29

Settings: a front page that says what needs you, one search over every setting, and
changes you can take back.

### Added
- **A front page**: what needs attention, the pages you use most, and recent changes.
- **One search** finds workspace and desk settings, from Settings and from Ctrl K, and
  takes you to the exact card.
- **Duplicate** a macro, rule, request type or workflow. The copy starts switched off
  or as a draft.
- **Put back what was deleted**, for 30 days: macros, rules, request types, workflows
  and canned responses.
- **Try a rule** on recent tickets before you turn it on.
- **Request types** show a live preview and can be put in order.
- **Preview the customer portal** before it is on. Only you see it.
- **Several users at once**: change role, add to a group or disable, with Undo.
- **Audit log** by person and by word. The export follows.
- **Logo**: drop in a file, see it on light and on dark, and undo removing it.

### Changed
- Diagnostics and updates moved to Settings, System.
- Deleting a macro, rule or canned response no longer asks first, because it can be
  undone. Disabling a person now does ask.
- A logo is checked by what the file is, not by its name.

### Fixed
- Remove didn't clear a logo kept at another address.

### Upgrade notes
- Nothing to configure. The tables for this are added by themselves at start. The
  audit log's search index is built in the background after the first start; with
  hundreds of thousands of entries that takes about a minute, and a search is slower
  until it is there.

## [1.29.13] - 2026-12-29

Review: read the change, then decide. Notifications you can sort, and analytics
that start with what to fix.

### Added
- **The change is open beside the queue**, with its size, before the buttons. A
  decision counts only for the version you were shown: if the document moved
  meanwhile, nothing is decided and you see the new one.
- **Send back asks for a reason**, and the author gets it.
- **Answers to suggestions**: "Thanks, done." or a reply of your own.
- **Documents due for review** are in the queue. "Still correct" takes one or
  several, with Undo.
- **Notifications**: All or Unread, keep one as unread, open one in a new tab.
- **Analytics starts with what to fix**: searches that found nothing, pages hardly
  anyone opens, and answers people said were wrong. "Write this" starts the
  missing page. Pages and searches download as CSV.

### Changed
- **Authors get an email when their change is approved or sent back**, and people
  who suggest an edit when it is answered. Each person can turn it off or put it
  in the daily digest under their notification settings.
- Reject is now called Send back.
- Notification settings fold to one line per section.

### Fixed
- The Review badge and the dashboard counted work in spaces a person doesn't review.
- Analytics listed the titles of drafts to people who can't see them.

### Upgrade notes
- Nothing to configure. One column is added by itself at start.
- Two email templates are new and can be edited: a decision on a change, and an
  answer to a suggestion.

## [1.29.12] - 2026-12-29

Directory: the list and the person together, and search that forgives.

### Added
- **The list and the profile side by side.** On a phone the profile opens over the
  list, and Back returns to it. The old List is now called Table.
- **Search that forgives**: names in any order, with or without accents, and phone
  numbers by their digits. Enter opens the first person.
- **Several filters at once**, such as Tax and Chicago. Export and Copy emails
  follow them.
- **Copy** beside every email and phone number, and **Copy emails** for everyone on
  the list.
- **Suggest a correction** on a profile. The people who edit the directory put it in
  with one click, or say why not, and whoever sent it hears back.
- **Edit** on a profile, for the people who may.

### Changed
- The toolbar is search, Filter, the view and View. Export is at the top of the page
  and starts with the list on screen.
- **Pinned people are now favorites**: they are kept on your account, show in the
  sidebar, and can be given a name of your own.
- Your search, filters and view stay in the address, so Back and a shared link show
  the same list.

### Fixed
- A search of the directory could match details that only administrators may see.
  Ctrl K could show an email address that is kept to administrators.
- Exporting an empty list exported everyone.

### Upgrade notes
- Nothing to configure. Two small tables are added by themselves at start. People
  someone pinned in a browser move to their account the next time they open the
  Directory there.

## [1.29.11] - 2026-12-29

News: announcements and newsletters in one place, for the people they are for.

### Added
- **News**: every announcement and newsletter that was meant for you, newest first,
  also after you dismiss it.
- **Announcements for chosen groups.** The groups decide who sees it on the
  dashboard, in News and by email.
- **Schedule an announcement**, and change its time, post it early or cancel it
  until it goes.
- **Edit an announcement** after it is posted. Nobody is emailed again, and
  readers see that it was edited.
- **Bold, lists and links** in an announcement, with a preview. The email looks
  the same.
- **"This emails 214 people"**: before an announcement or a newsletter goes out you
  are asked with the real number.

### Changed
- A newsletter shows **one next step**: Submit for review, Approve or Send. While
  it is a draft it saves by itself.
- The list of announcements shows what is live first, with Scheduled and Past
  beside it. The form opens with New announcement.
- Announcements and Newsletters are now tabs of News. g then n opens News.
- A newsletter sent to chosen groups can be opened only by them, its author, the
  approvers and admins. Ones sent before this stay open to everyone.

### Fixed
- Nobody gets the same announcement or newsletter twice, not even after a double
  click or a restart.
- Readers of a sent newsletter could look up which addresses it did not reach and
  who approved it.
- The part of a long list of chosen groups past 300 characters was lost.
- An announcement went to at most 500 people by email, and a newsletter to 1,000,
  without saying so.

### Upgrade notes
- Nothing to configure. Two tables and some columns are added by themselves at
  start. Announcements posted before this stay visible to everyone.
- Before going back to an older version, take down announcements that are for
  groups or still scheduled: an older version shows them to everyone.

## [1.29.10] - 2026-12-29

Policies and training: one list of what waits on you, and reminders for
everyone overdue in one go.

### Added
- **My to-dos**: policies to confirm, training to take and requests to decide in
  one list, with **To do** and **Done**. People who lead a group also have
  **My team**.
- **The next one is offered** right after you confirm a policy or finish a
  training: "3 left. Next: Remote work".
- **Remind everyone overdue**, for policies and for training. It shows who gets a
  reminder, and who is left out and why, before anything is sent.
- **A due date and a note** when you assign training.
- Group leads can remind one of their people about a training.

### Changed
- **Quizzes keep your answers** when you leave, on any device. You are told about
  questions left blank, and a wrong answer links to its slide.
- **Compliance** and **Training** are now only for the people who run them, with
  the same tabs. The numbers at the top open the list behind them.
- Decks come first in Training, and programs have their own tab. New members is
  a switch that says what happens while it is on.
- A policy's row has one button, Remind; the rest is under More, each with a line
  that explains it.
- g then t opens My to-dos.

### Upgrade notes
- Nothing to configure. One column and one small table are added by themselves at
  start. The old addresses of My policies, Training and the team pages lead to
  the new ones.
- If you wrote your own "Training assigned" email, add {{note}} to it to show the
  note.

## [1.29.9] - 2026-12-29

Handbooks: your documents beside the contents, and readers who are told.

### Added
- **Your documents beside the handbook.** Drag them into place, or tick several
  and add them to a section. Documents and whole sections can be dragged, or
  moved from the keyboard.
- **Tell its readers** when you publish a handbook or save a change, by bell and
  email. It says how many people first. For a change it is off unless you
  choose it.
- **Who still has to confirm**: click the bar for the names, remind them, and
  download a CSV.
- **Duplicate a handbook**, for next year or another office. Confirmations are
  never copied.
- **Find words inside a handbook**, and jump to the place.
- **Continue where you stopped** reading. Only you can see your place.

### Changed
- The contents come first when you edit a handbook; the details fold into one
  line.
- A handbook that asks nobody to confirm says so, instead of "0% confirmed".

### Upgrade notes
- Nothing to configure. Three small tables are added by themselves at start.
- People choose the new handbook notices under Account, Notifications. Someone
  who had turned off email about their subscriptions stays off.

## [1.29.8] - 2026-12-29

Working tickets: files open in a tab, a reply can be taken back for a few
seconds, and the desk app has tabs.

### Added
- **Files open in a new tab** instead of downloading: PDFs, pictures, audio,
  video and text, with a Download button beside them. This is so on tickets,
  documents, the customer portal and the Help Center. Office files, zips and
  web pages still download.
- **Pictures open over the ticket**, with next, previous and zoom.
- **Undo after Send and Solve**, for 8 seconds. Nothing goes to the customer
  until then. Admins set the time, or turn it off, under Desk settings, Reply
  lock.
- **The installed desk app has tabs** for open tickets, and Back and Refresh.
- **On hold until** tomorrow, Monday, in a week or a date. A reply brings the
  ticket back sooner.
- **Previous and next ticket** at the top, and a choice of where Solve takes
  you.
- **Formatting buttons and a preview** of the reply.
- **A ticket for someone without an account**, from New ticket.
- **Save a reply as a canned response.**
- **Calendar**: click a day to add an event, drag an event to move it, with
  Undo.
- The search box ends in "See all tickets" when there are more.

### Changed
- **Reply emails keep bold, italic, lists and links.** They went out as plain
  text before.
- Files you add stay with the draft when you switch tickets.
- Emails with thousands of styled parts open in about half the time.

### Upgrade notes
- Nothing to configure. One table is added by itself at start.
- Solving several tickets at once, automations and the API act at once, as
  before; the wait is for Send and Solve on a ticket.

## [1.29.7] - 2026-12-29

Asking for help: search finds the form as well as the guide, and people can
close their own requests.

### Added
- **One search for help.** Get help and the Help Center find the request form
  as well as the guide.
- **"Needs your answer" comes first**, with an Answer button. My requests has a
  search and remembers its filter.
- **An open request shows a reply when it comes**, without losing what you are
  typing.
- **"This is sorted"** lets the person who asked close their own request, with
  Undo for 15 minutes. The agent who has it is told.
- **A 6-digit code beside the customer portal's sign-in link**, and Send again.
  The code only works in the browser that asked for it.
- **Portal files**: admins choose how many and how large. Large files show
  their progress.
- Approvals show the request's files.

### Changed
- Replies and request forms in Get help and the portal keep what you typed if
  you leave the page.
- The portal says when a reply was sent, and that replying to a solved request
  opens it again.
- Files added to the portal's first question carry on into the form.
- The portal's sign-in email has the code in it. If you wrote your own email,
  the code is added at the end.

## [1.29.6] - 2026-12-29

Finding things: one box where pages appear as you type, and the AI answers
when you ask it to.

### Added
- **Everyday words find the right page.** "Vacation" finds the time off policy
  and "wifi" the wireless guide. Add your own words under Settings, Workspace,
  Content.
- **Results as you type**, documents and attached files by name.
- **Filters you can click**: space, type, tag, author and when it was updated.
- **Follow-up questions**, a button that copies the answer with its sources,
  and "Was this right?".
- **When nothing is found**: create the document, report it as missing, or send
  a request.
- Analytics lists the questions whose answers people said were not right.

### Changed
- **The AI answers when you press Ask or Enter**, not on every search. Typing
  never uses it.
- Going back to an answer shows it again instead of asking again.
- Starter questions come from your own documents.
- Search results read as plain text, without Markdown marks.

### Fixed
- An unusual character in a search address could cause an error.

### Upgrade notes
- Nothing to configure. One column is added by itself at start.
- The public site's search gets the common everyday words, never your
  workspace's own. The customer portal's help search follows in 1.29.7.

## [1.29.5] - 2026-12-29

Spaces and Trash: a space opens with where to start, pages go in the order
you want, and the Trash shows what it holds before you restore or delete.

### Added
- **A front page for every space**: the documents to start with, what changed
  this month and who to ask. It fills itself from what people read; pin up to
  eight documents, or choose the people, to make it yours.
- **One-click filters** in a space: Drafts, Mine, Review overdue and each type,
  with counts, in every layout. They stay when you come back.
- **Put pages in order** in the Tree layout, where nested pages are switched
  on: drag them, or press the handle for Move up, Move down, Move under and
  Move to the top level. With Undo.
- **Several documents at once**: move to the Trash, set a category or a review
  schedule, with Undo.
- **Trash**: preview a document, see who deleted it and when, select all, and
  restore or permanently delete many at once.

### Changed
- **New document** starts in the space you're in, with that space's template.
- The sidebar remembers which branches you opened.
- "Delete forever" is now called "Delete permanently".

### Fixed
- Deleting a document permanently also deletes its files, and is in the audit
  log. Before, the files stayed in storage for good.
- The Trash showed editors the titles of documents in private spaces they
  can't open, and the document picker the titles of drafts they may not read.

### Upgrade notes
- Nothing to configure. Three small tables and three columns are added by
  themselves at start.
- Files of documents deleted permanently before this version aren't cleaned up.

## [1.29.4] - 2026-12-29

Writing a document: one calm row of tools, saving that keeps you on the
page, and files that land where you drop them.

### Added
- **Ctrl S saves and stays.** The button still saves and closes. A new
  document's first Ctrl S makes a draft. It never publishes, and never sends
  anything to review.
- **Type /** to insert a table, a callout, a diagram or any other block
  without leaving the keyboard. The **Insert** menu has the same list.
- **Undo and Redo** in the editor's tools.
- **Drop any files into the text.** Pictures show and other files become
  links, right where you drop them, each with its own progress.
- **Pasted Markdown turns into formatting.** One Undo gives the plain text
  back.
- **Two people on one page.** If someone else saved while you were writing,
  you see both versions side by side and choose, part by part or all at once.
  Nothing is overwritten until you save.
- **Tags in use are suggested** as you type, and a new one says it is new.

### Changed
- The editor has **one row of tools**; everything else is under **Insert** and
  **More formatting**.
- **Schedule**, **Handbook wording** and **Change note** fold into one line
  each that shows its value. One that needs you opens by itself.
- Saves you make within ten minutes count as one version, unless someone else
  opened, confirmed or restored it in between or you wrote a change note.
- Templates and a handbook's name, introduction and audience are kept in your
  browser while you write, like documents.
- "Website embed" is now called "Web page".

### Upgrade notes
- Nothing to configure and no change to the database.

## [1.29.3] - 2026-12-29

Reading a document: the buttons say what they do, a page tells you what
changed since your last visit, and checklists remember the right steps.

### Added
- **"2 versions since you last read it"** at the top of a document, with a
  link that shows what changed. Your own edits don't count.
- **Copy link** next to Edit, and under **More**: **Duplicate**, **Move to…**
  and **Download as Markdown**. A duplicate is a draft with its own copies of
  the files, in this space or another you can write in.
- **Replace** a file on a document and every link to it shows the new one.
  **Rename** it too. The earlier file stays in the version history, and both
  have Undo.
- **Edit your own comments.** They say "edited", and people you newly mention
  are told once.
- **Tags on a document** open a search for that tag.

### Changed
- A document's header has **Edit**, **Copy link**, **More** and the star, in
  place of a row of unnamed icons. Sharing, the review schedule and read
  confirmation settings are under **More**.
- **Checklists** show "3 of 8 done" and have **Start over**, with Undo.

### Fixed
- A document with a button in it showed "Something went wrong" instead of
  opening.
- In the customer portal's Help Center, what a customer typed in the large
  search box was white on white and couldn't be read.
- Ticking one step of a checklist could show every step ticked on your next
  visit. A tick now belongs to its step's words, so editing the page above it
  doesn't move it.
- Breadcrumbs, search results and Claude could show the title of a draft
  parent page to people who may not read it.
- A page opened by CompassDocs support no longer counts as a view.
- The button that clears a filter sits inside its box again, not under it.

### Upgrade notes
- Nothing to configure. One table and one column are added by themselves at
  start.
- **Checklists someone is partway through start again**, except those with one
  step: the old ticks didn't record which step they were for.
- Files can't be replaced on pages people confirm or have confirmed: add the
  new file and save, where you choose whether everyone confirms again.

## [1.29.2] - 2026-12-29

Getting around: one labeled row of icons, a panel for the part you're in,
favorites, and a Ctrl K that works on the page you have open.

### Added
- **Favorites.** Star a document or a space and it stays at the top of the
  sidebar and in Ctrl K. Up to 50 each; only you see yours.
- **Ctrl K works on the page you're on**: edit, move, add to favorites,
  version history, copy link, print. It also finds handbooks and settings
  pages you can open, and always offers to search everything or ask.
- **My drafts** and **Due for review**: every document, with a filter.
- **Links**: a filter, and pin or unpin right on the card.
- **Status**: edit a tracked service in place, and close an incident with a
  note about what happened.

### Changed
- **The sidebar** is a row of icons with their names, and a panel beside it
  for the part you're in: your spaces with their pages, the handbooks, Get
  help, or everything else under **More**. Put the panel away and it stays
  away. The company name shows in full. On a phone the panel slides over the
  page.
- **The dashboard** starts with what needs you. Only a critical announcement
  comes before it.
- The dashboard's search is a box you type in.
- The Status page keeps itself up to date while it is open.
- The page tree loads as you open it, so large workspaces stay quick.

### Fixed
- "7 documents due" opened only the first one, and only three of your drafts
  could be reached from the dashboard.
- Ctrl K no longer stops at "No matches", and puts a real match before one
  that only shares a few letters.
- My drafts and Due for review leave out documents in spaces you can no
  longer open.
- A page width chosen right before you leave or reload the page is saved.
- A menu you move through with the keyboard no longer jumps back to its first
  item when the page behind it refreshes.
- Desk settings, Categories: **Publish changes** pressed right after **Save
  draft** did nothing and didn't say so.

### Upgrade notes
- Nothing to configure. One small table is added by itself at start.

## [1.29.1] - 2026-12-29

Claude puts files into CompassDocs itself: no upload link to open first.

### Added
- **Claude adds files on its own.** Ask it to save a script, a spreadsheet,
  a PDF or a page of code to a document or a ticket. It sends text and code
  directly, fetches a file from a web address, or, where it can run commands
  (Claude Code), uploads the file itself. The new tool is `add_file`.
- **Your open tab asks for a file only you have.** When a file exists only in
  the chat or on your computer, a small box appears in CompassDocs and in the
  desk: drop it, paste it or choose it. No link, no extra page.
- **Code goes into the page as a code block** in the right language, with or
  without the file attached.
- **Files on tickets.** An agent's file goes in as an internal note or waits
  with the reply draft, where it moves into the reply with the text. Nothing
  is sent to the requester. Requesters can add a file to their own request.
- **"Added by Claude for…" with Undo** on the document's Attachments, for a
  day. Undo removes the file and what it put in the page's text.
- Claude can check whether a file arrived (`file_status`), and why one was
  refused.

### Changed
- `request_upload` takes any kind of file, for documents and tickets, and is
  now the last resort: for a device where you aren't signed in.

### Upgrade notes
- Nothing to configure. One small table is added by itself at start.
- Approval applies as before: on a published page whose edits need review,
  the file is attached and its place in the text waits for an approver. The
  desk's Claude connector level still decides what Claude may do on tickets.
- Every file is in the audit log with how it came in.

## [1.29.0] - 2026-12-29

The first of a series: habits that work the same everywhere. What you type
is kept, a change can be taken back, files go in by paste or drop, and Back
returns you to where you were. The next releases take one part of
CompassDocs at a time.

### Added
- **What you write is kept.** Documents, newsletters, help requests, replies
  and new tickets are kept in your browser while you type. After a reload, a
  closed tab or a session that ended, CompassDocs offers the text back:
  **Restore** or **Discard**. It goes when you save, send or sign out, and
  after 30 days. If someone saved a newer version meanwhile, you're told
  before you replace it. Files aren't kept; attach them again.
- **Undo on the notice**, for bulk changes to documents (move, tags, type,
  unpublish), unpublishing in the editor, disabling a user, removing someone
  from a group, archiving or dismissing an announcement, turning off a
  webhook, hiding or unpinning a person in the directory, unlinking a related
  document and archiving a training deck. Each item goes back to what it was,
  without new notices or new requests to confirm. The notice stays 20
  seconds, and F8 takes you to it from the keyboard.
- **Paste a screenshot or drop files** into a ticket reply, a new ticket, a
  help request, the customer portal or a document's Attachments. Pictures
  show a thumbnail and each file its own progress. "Report a problem" takes
  a screenshot too.
- **Newsletters** save with Ctrl+S and warn before you leave with unsaved
  changes.

### Changed
- **Back brings you where you were.** Tabs, filters, sorting, pages and
  opened rows stay when you leave a list and come back, and so does your
  place on the page. They're part of the address, so you can bookmark or
  share a list as you see it.
- **One clear button on each row, the rest under More** (the three dots), in
  Settings lists, on tickets, saved views and reports. The menu works the
  same with a mouse or the keyboard. Announcements, Webhooks and Directory
  people show the list first; the form opens from a button.
- Closing New ticket keeps what was in it, and one file that can't be
  attached no longer stops the others.
- Restoring a document from the Trash is in the audit log.

### Fixed
- Editing a sub-page no longer moves it out from under its parent page, or to
  the bottom of the list. The same goes for edits made by Claude.
- Ask and Search say when something went wrong, with **Try again**, instead of
  breaking or saying nothing matched.
- Cells copied from Excel and text copied from Word paste as text, not as a
  picture.
- A passed training quiz stays passed: a blank quiz can't be submitted, and a
  lower score doesn't replace a pass.
- The Status page and its badge count one incident as one issue.
- In the customer portal, pressing Send after your session ended no longer
  loses the reply.
- Two people editing one newsletter can no longer overwrite each other, and
  the author of one in review can save it.
- Moving a published document, or one with a publish date, into a space where
  you may not publish now waits for review there. A bulk move skips it and
  says so. The same goes for moves and scheduled drafts changed by Claude.
- An address with an id that can't exist ("/doc/abc") says the page wasn't
  found, instead of "Something went wrong".
- **Open the queue** at the end of an import opens every open ticket, not
  only yours.
- The support access log lists only the pages CompassDocs support opened, and
  an article in the Help Center isn't counted as read before anyone opens it.

### Upgrade notes
- Nothing to configure and no change to the database.

## [1.28.1] - 2026-12-29

A security release, from a full review of CompassDocs with sign-in first.
We found all of this ourselves. Please update soon, and read the upgrade
notes if you use SAML, a private identity provider, or
publish CompassDocs without a proxy in front of it.

### Added
- **Unlink from single sign-on**, in Settings → Users under ⋯, for someone
  whose account at your identity provider was replaced: they're signed out,
  and their next sign-in links the account again by email. After a move to
  another provider or tenant, Settings → Single sign-on offers **Let
  everyone link again**, which does the same for every account but the
  administrators'.

### Changed
- **Ten wrong two-step codes in a row lock the account's authenticator
  codes.** A recovery code still works, and an administrator can use Reset
  2FA.
- **Setting up two-step sign-in asks for your password first.** Turning it on
  or off signs your other devices out, and so does an administrator's reset.
  Saving "SSO only" ends the password sessions already open, except the
  break-glass accounts' and your own.
- **Drafts show only in the spaces where you may read drafts**, in search,
  Ask, Claude's connector, the command palette, the dashboard, related
  documents and the API. The right in one space used to show the drafts of
  every space you could read.
- **The one-click Microsoft setup limits sign-in to your own email domains**
  when none are set, so guests of your tenant don't get accounts. Add their
  domain to let them in. A second run in another tenant is refused.
- **Single sign-on never moves an account to a different identity by
  itself.** Someone whose email matches an account that is linked to another
  identity is turned away with the reason. With Google and allowed domains
  set, a personal Google account made on a work address is refused too.
- **SCIM provisioning no longer changes** administrators, break-glass
  accounts, local accounts or service accounts, and making its token needs
  its own permission. New accounts from single sign-on are never created as
  administrators.
- **An image placed in a published document by Claude or an upload link**
  goes to review when the person's own edits would.
- **Text written by AI loads nothing from other sites**: no outside pictures,
  videos or embeds, and diagrams show as code. Links still work.
- PlantUML diagrams no longer `!include` files or addresses; the built-in
  library (`!include <C4/C4_Container>`) still works.
- Training decks and templates can be made only from documents their maker
  can read. Ask hides the directory columns that are set to admins only.

### Security
- Imported and exported Markdown is read with YAML front matter only; a file
  that names another language is skipped. Import archives are limited to
  20,000 files, 512 MB unpacked and 32 MB a file (Notion and Confluence
  exports: 50,000 files, 1 GB, 256 MB a file).
- Requests CompassDocs makes to other servers refuse more reserved and cloud
  metadata addresses, follow the proxy settings exactly, and never pass a
  body or credentials on to another site through a redirect.
- Custom OpenID Connect authorities are https only, fetched without following
  redirects, and must name themselves as the issuer. SAML's entity ID and
  ACS URL are built from the configured address only.
- Password, two-step and signature checks made inside a session are counted
  on the account itself: five wrong tries stop them for 15 minutes. Addresses
  an account often signs in from have a limit too, and a refusal no longer
  tells whether an email and a username belong together.
- A suggestion, a share link and document analytics ask for the permission in
  the document's own space. The newsletter's public image address serves only
  newsletter images. Site icons are checked, limited and stored as what they
  are.
- Titles, names and comments in notification emails are shown as typed, never
  as links or pictures.
- Two administrators removed at the same moment can no longer leave a
  workspace with none.

### Fixed
- A reply that has a delivery report attached ("this is what came back")
  reaches its ticket instead of being taken for a bounce.
- A document that opens with a line of dashes keeps its first lines when it
  is exported.

### Upgrade notes
- **SAML on your own server** needs the workspace's address: a custom domain
  (Settings → Domain & HTTPS) or `COMPASSDOCS_BASE_URL`. Without one, SAML
  sign-in is refused until you set it. If your identity provider has another
  address registered than the one you set, update it there.
- **An identity provider on a private network address** needs
  `COMPASSDOCS_FETCH_ALLOW_PRIVATE=1`.
- **No proxy in front of CompassDocs** (port 3000 published directly): set
  `COMPASSDOCS_TRUSTED_PROXY_HOPS=0`, so addresses sent by visitors are never
  believed.
- Webhooks and AI endpoints that answer a POST with a redirect to another
  host no longer get it: enter the final address.
- A temporary first-administrator password that is shorter than today's rule
  works for 72 hours after the first start.
- A few columns on `users` and one table, `newsletter_assets`, are added on
  start.

## [1.28.0] - 2026-12-29

A queue you can read at a glance, and a page that says what changed for you
after each update. Times and addresses with a colon show whole again.

### Added
- **Each ticket in the queue is a card**, on the desk, in the desk app and
  on phones: the number and status, one time, the subject on up to two
  lines, who asked, and who has the ticket (their picture, or
  "Unassigned"). While an agent is replying, a bar at the foot of the card
  says who and for how long. The help address is named only when it isn't
  your usual one, and the status only when it isn't Open.
- **What's new, once after an update.** On their first visit to the
  dashboard or the desk after an update, each person sees a page with what
  changed for them: everyone, helpdesk agents and admins each get their own
  card, and someone who skipped versions gets them together (the newest
  five). Continue goes where they were going. A link to a document or a
  ticket always opens what it names, new accounts and new installs are never
  sent there, and an update with nothing for someone doesn't open it. Read it
  again under your name → What's new, in the desk's own menu or with the
  command palette; earlier updates are listed below.
- **The text ships with each version** (`whats-new.json`), and the server
  reads `https://compassdocs.io/whats-new.json` about every 6 hours, so the
  wording can be corrected later. The request says nothing about your
  workspace, no page waits for it, and without internet access the built-in
  text is shown. `COMPASSDOCS_WHATS_NEW_URL=off` stops it; another address
  reads your own copy.

### Changed
- **A time in color means someone has to act**: red for a missed deadline,
  amber for one that is close or a reply that has waited an hour.
  A ticket whose first reply was late no longer stays red while its next
  deadline is days away.
- **The reply in the queue leaves the signature out**, so the two lines show
  what the person wrote.
- Dependency updates.

### Fixed
- **Text after a colon no longer disappears.** "11:45" could show as "11",
  "server:8080" as "server" and "key:value" as "key", in documents, tickets,
  Get help and monitoring alerts. What is already written shows whole after
  the update; an alert's description that arrived before it keeps what was
  stored.

### Upgrade notes
- One new column, `users.whats_new_seen`, and one settings row,
  `whats_new_state` (the version that is running and since when), are added
  on start. Nothing to configure. Everyone who already has an account sees
  the page once after this update.
- For contributors: every release needs an entry in `whats-new.json`, or
  `"nothing"` with a reason (RELEASING.md step 1; `npm run
  check:whats-new`, also in the e2e job and release.yml). release.yml
  attaches the file to the GitHub release and, last, checks that the website
  shows the release.

## [1.27.0] - 2026-12-28

A queue that puts who is waiting on top, a desk that stays quick, files
that arrive, and an easier way in for local accounts. Zips and pictures no longer go missing from emailed tickets, the
largest file is yours to set (50 MB, up to 500), people read their own
requests formatted, desktop notifications come back by themselves after a
sign-in, and anyone without single sign-on has a button on the sign-in page.

### Added
- **The queue in three groups.** **Needs a reply** comes first: open
  tickets where the requester wrote last, longest wait first, with a count
  and the first two lines of what they said. A new ticket isn't one; an
  answer from anyone on the desk, or solving it, takes it out. Then
  **Calendar events**: tickets with an event still to set up, back from
  Parked or never parked, soonest first, with the day, the place and when
  it must be ready. Then **Everything else**, in your own sort. Click a
  heading to fold it. Lists without either of the first two look as before,
  and so do Parked, exports and the API.
- **Desk settings → Attachments**: the largest file a ticket takes, one
  number for files people attach and files that arrive by email. 50 MB to
  start with, 1 to 500. Files over 8 MB go up in parts with their progress
  shown, so a large one no longer stops at 10 MB. A mail system's own limit
  still applies to email, and the customer portal takes up to 10 MB a file.
  `COMPASSDOCS_HD_ATTACHMENT_MAX_MB` is used until an admin saves the page.
- **Requesters read their requests formatted**, in Get help and the customer
  portal: replies with their lists, links and emphasis, and the emails they
  sent themselves as they sent them, with a Plain text switch. An agent's
  email shows as its text: its quoted history can hold more than the reply.
- **Sign in with a password** is a button on the sign-in page, single
  sign-on only included, so nobody needs to know `/local`. A browser that
  last signed in with a password opens on the password step.
- **The desk's bell offers notifications** on a device that doesn't show
  them, with one button.

### Fixed
- **The desk slowing down.** Every open desk counted the whole ticket
  history on each change; it now counts open and recent tickets only.
  Every desk tab held a connection open, and a browser allows a site six
  over HTTP/1.1, so with six tabs open everything in all of them stopped:
  now only the tab on show holds one. And some long emails could hold up
  the whole server while their text was read; that work no longer grows
  with the square of their length.
- **Zip files on emailed tickets** were refused though the desk's own
  attach button took them. Email and the desk now take the same kinds.
- **Missing pictures on emailed tickets**: pictures under 4 KB were left
  out without a word, and ones named .jfif, .heif, .bmp or .tiff, or with no
  ending at all, were refused. They come in; only spacers and a signature's
  unused icons are left out. A picture an email doesn't mark as inline is
  drawn in it all the same.
- **A OneDrive or SharePoint link in an email** is named as one, with what
  to do, not as "file type not allowed".
- **Desktop notifications stayed off after signing out and in.** Signing
  out still stops them; the next sign-in on that browser turns them back on.
  A device removed by hand stays off until it is turned on there.
- **Send test on Edge** says when Windows accepted a notification and then
  threw it away, and where to allow it.
- Imports, inbound email and document attachments over 10 MB were cut short
  at 10 MB on their way in.

### Security
- parse5 8.1.1 and es-toolkit 1.54.0, for CVE-2026-133245 (a malformed page
  could tie the server up) and CVE-2026-144776.

## [1.26.0] - 2026-12-12

Bounces, and renewing the desk's Microsoft 365 secret in one step. An email
the recipient's mail server returns later no longer reads as sent and
nothing more: the reply on the ticket says it bounced, why, and for which
address, Outbox → Sent marks it, and the ticket's agent gets a notice. And
the desk's Microsoft 365 card now has **Renew secret**, with the secret's
end in plain sight before it runs out.

### Added
- **A reply that came back says so.** When a bounce (a delivery status
  notification; Exchange calls it an NDR) arrives at a help address, the
  desk matches it to the email it is about and the reply's delivery line
  reads "Bounced: The address doesn't exist. (cara@example.com)", with
  Send again. A delay notice reads "Delayed: Delivery is delayed; the mail
  server is still trying." and is not an error. The mail server's own line
  is one click away under "What the mail server said", shown as text.
- **Outbox → Sent** shows a Bounced chip (Delayed while the server is
  still trying) with the reason on the row, and "Bounced" is a choice in
  the status filter. Resend stays. Workspace email with no ticket (a
  notification, a digest) is marked the same way.
- **Plain reasons** from the status code: the address doesn't exist
  (5.1.1, 5.1.10), the mailbox is full (5.2.2), the message was too large
  (5.2.3, 5.3.4), the recipient's mail server couldn't be reached (5.4.x)
  or refused it (5.7.x); anything else "returned it".
- **A notice, once.** When a reply to a requester bounces, the ticket's
  assignee, and the agent who wrote the reply when that is someone else,
  get "Email bounced on #1047". It is a new desk notification, "Email
  bounced", on for the bell and push (no email of its own); each agent can
  switch it under Desk → Notifications, and the workspace's notification
  policy lists it. A delay tells nobody.
- **An audit entry** per recorded bounce ("Recorded a bounced email"):
  the ticket, the recipient, failed or delayed, and the status code.
- Read from Exchange / Microsoft 365, Gmail, Postfix and Exim reports, as
  the inbound webhook (Postmark, SendGrid, Mailgun, the generic JSON) and
  a connected Microsoft 365 mailbox hand them over. For a Microsoft 365
  mailbox the desk reads a bounce's MIME once, for the report's own parts;
  it still fetches no attachment of automatic mail.
- **Renew secret** on the desk's Microsoft 365 card (Desk settings →
  Email → Microsoft 365). One sign-in as a tenant admin gives the app the
  desk already uses a new client secret, good for 24 months: the same app,
  the same permissions, the same mailboxes, and nothing to copy from Entra.
  The enterprise setup has been able to do this since 1.25.0; the card only
  offered it while no connection existed. Replies that were waiting for a
  working secret go out once it is saved.
- **The secret's end, where you will see it.** The App registration
  section shows a chip beside the secret: "Expires in 12 days", "Expired",
  or "Expiry not recorded" for one entered by hand. From 30 days before the
  end, and after it, the card says so above the mailboxes, with Renew
  secret right there. The desk's "Replies are waiting" banner and Settings
  → Connections already lead to this card.

### Changed
- **A bounce is no longer only dropped as automatic mail.** It is first
  recorded on the email it names: the Microsoft 365 mailbox's "Last
  messages" reads "A bounce: recorded on #1047" with Open #1047, and the
  message is marked or moved like other handled mail. A bounce never opens
  a ticket, never adds a reply to one, and nothing is sent back.
- **A bounce is only believed when it matches.** Bounces are easy to
  forge, so one is recorded only when it names the Message-ID of an email
  that went out in the last 30 days and one of that email's recipients
  (when it names no recipient, the email must have exactly one). Anything
  else is dropped as automatic mail, exactly as before. Out-of-office
  replies and "delivered" reports are untouched.
- The same bounce twice changes nothing. A failure replaces a delay, a
  delay never replaces a failure, and a second failure for another
  recipient of the same email adds that recipient. An email sent again is
  its own email: its bounce lands on that copy.
- The email stays "sent": the outbox's statuses, the queue and how email
  is sent are unchanged.

### Upgrade notes
- Schema changes are added on start: `mail_outbox.bounced_at`,
  `bounce_kind`, `bounce_status`, `bounce_reason`, `bounce_detail` and
  `bounce_rcpt`, and two indexes on `mail_outbox` (the Message-ID as it is
  compared, and `resent_from`). Nothing to configure, and no new
  environment variable.
- **What it can't see.** A bounce is seen only when it comes back to an
  address the desk reads: a help address by the inbound webhook, or a
  connected Microsoft 365 mailbox. A bounce that goes to the workspace's
  own Microsoft 365 sending mailbox, or to a "Bounces go to" address the
  desk doesn't read, and a delivery report from Azure Communication
  Services, isn't read: those emails keep reading "sent". Outbox → Sent
  and the "Bounces go to" field say so.
- A bounce can only be matched when it names the original email: by its
  In-Reply-To or References header, in the report's attached original
  message or headers, or in its text. A provider that hands over none of
  these for a bounce leaves it unmatched, and it is dropped as before.
- Email sent before this version is matched too, while its outbox row is
  kept (30 days).
- **Renew secret needs the Enterprise image built for 1.25.0 or later**
  (it is the enterprise setup that renews in place). Nothing to configure.
- For contributors: the e2e server in CI starts with the Microsoft 365
  test seam, so the two workspace-email browser specs run there instead of
  skipping.

## [1.25.0] - 2026-12-04

Email you can trust: no surprises, one outbox for every email, and no
silent fallback. Replies to a helpdesk email go back to the help address,
not to the SMTP server; the way email is sent changes only when an admin
presses a button that says so; and every email, by every route, is listed
with how it went and can be sent again.

Times in each person's own time zone. Everyone now sees times where they
are: a new Preferences choice, Browser (automatic), is the default for
anyone who never picked a zone, beside Workspace default and a zone from
the list. A new workspace starts in the zone of the browser it was set up
in. Due dates, all-day events and date-only fields show the same day
wherever they are read. Existing workspaces keep their time zone.

Replies from Outlook on the web no longer bring the earlier message with
them.

### Added
- **One outbox for every email**, SMTP and the desk's own Microsoft 365
  included. SMTP still goes out within seconds. Each email records how it
  went out, its From, Message-ID, ticket and message, status, error and
  tries.
- **Outbox → Sent**: every email, searchable by recipient, subject or
  ticket (#1047), with Retry on one that didn't go out and Resend (asked
  first) on one that did. The Outbox shows on every method.
- **A delivery line on every agent reply** (sending, sent, failed, held)
  with Send again.
- **"If Microsoft 365 fails, send by SMTP"**, a per-address option, off by
  default.
- **Browser (automatic)** under Account → Preferences → Time zone, the
  default for everyone who never chose a zone: the app, the desk and the
  emails written to them follow the zone their device is set to. The page
  reports it (`/api/account/browser-zone`) and re-renders in place when it
  moves. Workspace default and a picked zone are the other two choices,
  and the help line names the zone in use ("Times show in
  America/Phoenix (MST).").
- **A new workspace's time zone is its creator's**: setup reads the
  browser's zone (UTC when it won't say). Settings → Workspace offers
  "Use {your zone}" when the workspace's differs from your browser's.
- **Zone labels** ("2:05 PM MST") on the exact time behind every relative
  time, on printed tickets, on SLA emails, on a newsletter's "Scheduled to
  send" line and on the desk's on-call "until" and cover times.

### Changed
- **Looking at a method no longer switches to it.** On Settings →
  Notifications → Email the SMTP and Microsoft 365 tabs only show each
  method's settings, and Save only saves. Switching is one button, "Use
  SMTP for all email" or "Use Microsoft 365 for all email", which always
  asks first and says what changes.
- **Each help address says how its replies leave**: "Replies: Microsoft
  365 (support@…)", "Replies: SMTP" or "Replies: send-from address …". The
  old "Microsoft 365" chip now reads "Reads from Microsoft 365". When a
  mailbox is connected, the matching help address sends through it by
  default, and that choice lives on the help address, so disconnecting and
  reconnecting the mailbox keeps it (migrated from the old setting).
- **Every email names where answers go.** Ticket mail carries the help
  address with the ticket's reply token; everything else the workspace's
  reply address (now on every method, under "Replies go to"). By SMTP the
  bounce address (Return-Path) is the new "Bounces go to", else the help
  address, never the relay's own From.
- **A ticket's thread keeps one Message-ID domain** when the way mail is
  sent changes, so mail clients don't split the conversation.
- **Set up with Microsoft that finishes before Microsoft has activated the
  new app** switches to Microsoft 365 on the next Check connection that
  passes, as the admin asked, and says so.
- Activity, history, comments, notifications, the desk's queue, incident,
  recycle bin, time and asset panels, the dashboard greeting and the
  "last updated" lines read the viewer's zone (it was the workspace's for
  everyone who never chose one, and the browser's in a few panels that
  formatted dates themselves).
- Emails to a person use that person's zone (SLA warnings, event
  reminders, the requester's event reminder for a requester with an
  account; the workspace's otherwise). The weekly digest's Monday-morning
  send, quiet hours and pauses follow the same choice.
- Due dates (read confirmations, training, reviews, exemptions and
  snoozes) are the day in the workspace's zone for every reader and in
  every email, so they never move a day for someone east or west of it.
- Business hours, SLA clocks, scheduled jobs, reminder send times, team
  digests, reports, exports, saved views' "last N days" and the event
  calendar's business days stay on the workspace's or the team calendar's
  zone.

### Fixed
- **No silent fallback to SMTP for desk replies through Microsoft 365.**
  When Microsoft is busy (429, 5xx, a slow sign-in) the reply waits and is
  tried again through Microsoft 365. When it refuses (the sign-in, an
  expired secret, a 403, the connection removed while it is redone) the
  replies are held: a red banner in the desk and on the ticket says why,
  admins get one notice, and Retry all sends each once. A reply too large
  for Microsoft 365 fails with the reason.
- Usage counts include email sent by SMTP.
- The `toLocale*String` calls with no time zone (desk incidents, on-call,
  chat apps, API tokens, recurring tickets, reply lock, time entries, Get
  help's incident banners, read-confirmation reminders and notices) name
  their zone, so the server's render and the browser's agree.
- An asset's ticket list named the UTC day a ticket was opened; it is the
  viewer's day now.
- **An Outlook on the web reply keeps only what was typed.** When a reply
  arrived with only an HTML part, the desk left out Outlook's
  From/Sent/To/Subject block but kept the earlier message below it, so
  the stored reply read "Works now, thank you. --- Please restart the
  projector." The desk now stops at the point where Outlook starts the
  quoted history, the same place the conversation view folds it, and
  leaves out everything after it, along with the line Outlook draws above
  it. A reply typed below the quote is kept whole, and the email that
  opens a ticket is never cut. Replies already stored are unchanged.
- The Docker image names its Alpine release (`node:24-alpine3.24`).
  `node:24-alpine` moved to Alpine 3.25 on the day of this release, which
  has no PostgreSQL 16 client, so the image no longer built.

### Security
- DOMPurify 3.5.1 (GHSA-hrxw-jjj6-2g2j, a `SAFE_FOR_TEMPLATES` bypass;
  CompassDocs doesn't use that option) and fast-xml-parser 5.12.1
  (GHSA-474x-hrwr-fgx4, GHSA-7cfw-w2rf-f3jc).

### Upgrade notes
- Schema changes are added on start: columns on `mail_outbox`,
  `mail_outbox_control` and `hd_mailboxes`, and `users.browser_timezone`.
  One step runs once (`migrated_mail_routes`): each help address takes over
  the "send replies through Microsoft 365" choice its mailbox connection
  had, and the outbox's older rows record the method they went by. Nothing
  to configure.
- Nothing changes how a reply leaves on the upgrade. What changes is what
  happens when Microsoft 365 refuses: the desk's replies are held with a
  banner instead of going out by SMTP. Turn on "If Microsoft 365 fails,
  send by SMTP" on a help address to keep the old behavior for it.
- People who never chose a time zone now see times in their browser's
  zone. The workspace's own time zone is unchanged, and business hours,
  SLAs and schedules still follow it.
- Enterprise: build the image from compassdocs-ee after its PR for 1.25.0
  merges (the one-click Microsoft 365 email setup switches over once the
  connection is verified, and renews the secret in place).

## [1.24.0] - 2026-11-29

Google Workspace quick wins and the Connections page (Google Workspace
parity, release 1). Google districts get sign-in with Google from the
Single sign-on page, a Google SAML walkthrough, Google Chat notifications,
desk email guidance and Cloud Storage backups, none of which needs a Google
app or verification. A new Settings → Connections page lists every
Microsoft and Google connection with its secret's expiry, a Conditional
Access block on Microsoft's one-click setups is now said plainly with the
manual form as the way out, and three CompassDocs Cloud items: a trial's
days left, the trial's AI cap and an email count in the usage report.
Self-hosted installs change only where an admin picks a new option.

### Added
- **An identity provider picker on Single sign-on** (Microsoft · Google ·
  Other). The API has had the vendor since 0.96; the page now sets it.
  Google shows its own steps as a checklist (an Internal consent screen, a
  Web application client with the redirect URI to copy, the client ID and
  secret, the Workspace domain), each ticked from what is filled in; the
  login button says "Sign in with Google", and with the Workspace domain
  filled in Google is asked to offer only accounts there (`hd`). Other
  takes any OIDC issuer. A workspace saved with a custom authority under
  Microsoft opens on Other, which is how it already signed in.
- **Set up with Google Workspace** on the SAML card: Google's custom SAML
  app step by step (the app, the metadata to import, the ACS URL and entity
  ID to copy, Name ID, the name attributes, user access, the button's
  words), open by itself once Google's issuer is saved.
- **Google Chat notifications.** A Google Chat format for workspace
  webhooks (Settings → Notifications → Webhooks), with Chat's own bold and
  links, and Google Chat for your personal chat webhook (Account →
  Notifications). Both check that a Google Chat URL is a space's incoming
  webhook, and both have a Send test whose answer stays under the form
  ("Delivered: Google Chat accepted the test (HTTP 200)."). A personal
  Google Chat or Slack webhook can be tried before it is saved (sent to
  that service's own host); any other is tested once saved.
- **Settings → Connections** (read-only): the up to six Microsoft app
  registrations (single sign-on and SCIM, directory sync, workspace email,
  help mailboxes, Intune, the Teams bot) and every Google connection (Sign
  in with Google, the SAML app and its certificate's end date, directory
  sync, Chat webhooks, Google's SMTP relay, Cloud Storage backups), each
  with its status, its secret's expiry ("Expires in 12 days", "Expiry not
  recorded" for a secret entered by hand), a link to the page that manages
  it (**Renew** within 30 days of expiry) and to the app's Certificates &
  secrets in Entra. One notice names whatever expires within 30 days.
- **The Connect button**, one component for connecting to a vendor (a
  device code for Microsoft, a checklist for bring-your-own, a browser
  redirect for later releases). Single sign-on uses the first two.
- **Conditional Access, said plainly.** When a tenant blocks the device
  code flow (as Microsoft recommends), the one-click Microsoft setups (SSO,
  SCIM, directory sync, Intune, help mailboxes, workspace email) say "Your
  organization blocks this kind of Microsoft sign-in", that nothing was
  created, and offer **Enter the details by hand**, with Microsoft's own
  words folded away. Needs the enterprise image built with this release
  (compassdocs-ee `claude/ee-1.24.0`); with an older overlay core still
  recognizes Microsoft's AADSTS530xx words.
- **Google desk email**: Desk settings → Email → Webhook explains help
  addresses on Google Workspace (forward each through Gmail routing to an
  inbound-parse service that posts to the desk, reply through Google's SMTP
  relay); **Use Google's SMTP relay** on the SMTP form fills in
  smtp-relay.gmail.com, 587, STARTTLS and names the Admin console setting.
- **Backups to Google Cloud Storage**, tested and documented: **Use Google
  Cloud Storage** on the S3 destination fills in the endpoint and region
  and says where to make an HMAC key (README "Backups to Google Cloud
  Storage").
- **A CompassDocs Cloud trial** (an optional `cloudPlan.trialEndsAt`):
  admins see "Trial: N days left" on the dashboard and every settings page,
  with **Contact us to convert** (an email to sales naming the workspace);
  the monthly AI cap is on at the plan's allowance during the trial,
  whatever is chosen (the choice is kept for after it); and the trial's
  license has no grace once it expires.
- **`email` in the usage report**: messages the outbox sent that day
  (schema 1, additive).

### Changed
- The OIDC card is titled "OpenID Connect sign-in"; Microsoft's custom
  authority field moved to Other as its issuer.
- The generic webhook envelope gains a `text` line beside its fields, so
  chat tools that read only `text` show the message.
- Uploads to a `storage.googleapis.com` endpoint carry only the checksums
  an operation requires: AWS SDK v3's default aws-chunked upload with a
  trailing CRC32 is refused by Cloud Storage. Other endpoints keep the
  SDK's default.
- `docs/rbac/google-workspace-provider.md` lists the three scopes the
  directory sync requests (it said five, and not to request
  `group.member.readonly`), why the list can't grow silently, and the
  settled scope decisions (sensitive only, no Gmail, no Marketplace app
  in R1).
- While a cloud trial runs, the settings pages' "license expires in N
  days" notice gives way to the trial's.

### Upgrade notes
- One new column, `plan_usage_daily.email`, added on start. Nothing to
  configure.
- Enterprise: build the image from compassdocs-ee after its PR for 1.24.0
  merges (Conditional Access answered as `code: "conditional_access"`;
  Intune's one-click setup records its secret's expiry for Connections).
- The license console must accept `trialEndsAt` in its `cloudPlan` checker
  before it can sign one; until then nothing changes for trials.

## [1.23.0] - 2026-11-28

The Help Center's front door (design sheet Direction C). The customer
portal's Help Center becomes a branded public face: a hero in the workspace
accent with an optional image, a status line, announcements and maintenance
notices, admin-chosen "Start here" articles, topics with icons, and three
ways to reach the team, including an assistant that answers from public
articles only. Everything new is off or empty until an admin sets it up;
the layout follows the sheet's empty-state rules so a small library never
looks barren. Self-hosted installs without the helpdesk license don't
change.

### Added
- **The hero.** The Help Center's home opens on the workspace accent with
  faint contour lines, an optional eyebrow, the heading (the old greeting),
  the big search and the status line. An uploaded hero image (Desk settings
  → Customer portal → Help Center → Hero, uploaded like the portal's logo:
  PNG, JPEG, GIF or WebP, up to 4 MB) sits under a fixed dark scrim, the
  same in light and every dark style, so white text clears AA over any
  picture.
- **Start here.** Up to 12 articles the admin chooses, in order, falling
  back to the most opened and then the newest. Only public articles ever
  show, whatever is chosen.
- **Topics.** Each category gets a lucide icon and a one-line description
  (Help Center → Categories), on the home and on the category's new banner,
  which also shows one featured article above the list.
- **Talk to us** (Customer portal → Contact & status): Ask the assistant
  (only while it answers), Raise a request with the email address and reply
  time, and Call us with hours and "Open now" or "Closed now" from a chosen
  business calendar. Also in the rail beside every article.
- **The status line** (Contact & status): off, a manual state
  (operational, degraded, outage, maintenance) with a link to the status
  page, or read from a public Atlassian Statuspage-style
  `/api/v2/status.json` by the server, once a minute at most, within 3
  seconds, falling back to the manual state. Always in words, with a dot
  and an icon that only repeat them.
- **Notices** (Customer portal → Notices): announcements, maintenance and
  incidents for customers, separate from the workspace's own
  announcements. Show from / until (both optional), end now or show again,
  linked to topics (their pages and articles show it too) and to requests
  ("Part of …" on Your requests). Audited.
- **The assistant for requesters** (Customer portal → AI answers, off by
  default): an answer card above the search results, grounded only in the
  articles the Help Center makes public, with numbered citations, Yes / No
  and "Raise a request with this answer"; a configurable disclaimer. Its own
  monthly cap in US dollars (reserved before each request under a lock, so
  concurrent questions can't pass it), within the plan's AI allowance on a
  cloud plan; spending is recorded in the AI ledger as the new feature
  `portal` (on the platform's key only, as in 1.22.0) and honours the
  plan's pause; the cap is held within the plan's allowance as it is at the
  time of each question, so a plan moved down lowers it at once.
  Rate-limited per network address and per contact. Off, paused or capped,
  or with no public article at all, the Help Center is plain search and says
  nothing. The card asks only after a search submitted on the page: a
  `/support/search?q=` link pre-fills the box and runs plain search, and
  the card offers "Ask the assistant". An email address, phone number or
  bare domain in an answer stays only when the article it cites says
  exactly that.
- **New request from free text.** While the assistant answers, New request
  starts with "Tell us what's going on": the assistant suggests the request
  type and a subject and an article that might fix it, then the form opens
  filled in, the type as one row with Change and the person's words as the
  first field; "This might fix it" comes first on a phone. Without AI, or
  paused, the type picker as before; "Choose the type yourself" keeps what
  was typed.
- **The article page**: a fuller breadcrumb, the topic's other articles in
  a side nav, "On this page" (DocToc: a card on narrow screens, a sticky
  rail from lg), the topic's notices, "Was this helpful?" (counts only, no
  personal data, like views; No offers a request with the article already
  linked), related articles (document relations through the public rule,
  else the same topic) and Talk to us. Prints as the article alone.
- **Your requests**: cards with a three-step timeline, a filter (Open,
  Solved, All) and a search by subject or number. A request joined into
  another says "Continues in #N" instead of a timeline and is never
  counted as solved.
- **A setup checklist** on Help Center settings (Add folders, Describe
  each space by name, Upload a logo, Describe the request types, Choose
  Start here articles, Add contact details): each item links to the place
  that does it (a space's own settings: `/admin/spaces?edit=<id>` opens
  it) and disappears once done. "Found helpful" joins Last 30 days.
- **A request draft survives signing in.** "Raise a request with this
  answer", and what someone typed when their session ran out, wait in the
  browser for 30 minutes, so the emailed sign-in link's new tab opens the
  form filled in (`?from=answer` / `?from=draft` are kept through sign-in).
- **Search with no match** suggests the three biggest topics and New
  request.

### Changed
- The home follows the sheet's empty-state rules: with 1–15 public
  articles, one Start here list of every article instead of near-empty
  cards; with Start here and Topics both showing, the home stops there
  (Popular, Recently updated and the space cards fill in otherwise); topic
  tiles are one line (rows on a phone); never one card in a three-column
  grid, nor one alone on a last row; Popular and Recently updated never
  repeat Start here or each other; the request tiles show only while there
  are no articles, in a narrow column with contact and status around them.
- Contact & status names a field it can't keep (an email, phone or address
  that doesn't parse) instead of emptying it; the AI cap can't be saved
  blank; Notices names the time zone and warns when "Show until" has
  passed.
- The usage report's `aiUsd` gains `portal` (additive: the console ignores
  a field it doesn't know yet).

### Upgrade notes
- New tables only (`hd_hc_article_feedback`, `hd_portal_notices`,
  `hd_portal_notice_tickets`, `hd_portal_ai_usage`), created on start.
  Nothing to configure: every new section stays hidden until it has
  something to show. The assistant needs an AI provider (Settings → AI).
- No `ee/` change: the portal is gated by the existing `helpdesk`
  entitlement.

## [1.22.0] - 2026-11-28

Plan limits, usage and the AI allowance. A CompassDocs Cloud workspace's
license now carries its plan (Starter, Shared or Dedicated, with its
limits), and the workspace counts its usage once a day, shows it to its
admins, warns them calmly as a meter fills, prices an extra agent before
it is added, keeps AI to an optional monthly cap, and sends the console the
counts, never names or content. Limits are soft: nobody is locked out and
nothing is turned off. Self-hosted installs, and cloud workspaces on an
Enterprise license, don't change.

### Added
- **The plan in the license.** A signed `cloudPlan` claim beside
  `workspace`: `name`, `agentsIncluded`, `agentsMax`, `activeUsersLimit`,
  `storageGb`, `aiAllowanceUsd`, `renewsAt`, and optional `bufferPct` (20),
  `billingContact`, `priceUsd` and `billing`. Read in one place
  (`lib/plan`), only in cloud mode; missing, partial or malformed reads as
  no plan. The README's "The plan in the license" is the schema the console
  signs.
- **Settings → Plan & usage** (admins: whoever can change workspace
  settings). The plan, its price and renewal, the workspace and the billing
  contact, then four meters: agents (included and the plan's maximum),
  active users this month, storage and the AI allowance, each with its
  state as a chip, the 20% buffer as the bar's hatched end, and a six-month
  trend drawn to scale with the limit dashed and the current month hollow.
  Tabs for who counted (with a CSV that stays in the workspace), storage by
  area, and AI by feature. **Upgrade to Shared** (or **Talk to us about
  Dedicated**) sends CompassDocs a request by email from the workspace, or
  opens a prepared email when the workspace can't send.
- **Warnings.** At 80%, at the limit and past the buffer, admins see one
  banner on the dashboard and every settings page (80% a fact, the others a
  warning, never an error; each says nothing stops), dismissed per admin per
  threshold per month, and one email per meter per threshold per month, at
  most one a day: the new built-in "Plan usage threshold" template, to every
  admin or to the billing contact (the license's, shown as such, unless an
  admin chooses another address or every admin). Nobody else sees any of
  it. The dashboard says each in one short line; the settings pages in full.
- **Adding an agent past the included ones** shows the price first: "Adds
  an extra agent: $9.99/mo, prorated", the amount charged now to the plan's
  renewal ($119.88 a year when billed annually), and a button that says the
  price; the server refuses an add that didn't confirm it (409
  `confirm_price`). Past the plan's maximum the add still works inside the
  buffer and says so; at the buffer's end (12 on Starter, 30 on Shared) new
  agents are held with the plan's comparison and an upgrade request (the
  person picker stays, for someone already counted). Nobody already on the
  desk is ever removed. Prices and the upgrade are only for whoever can open
  Plan & usage: a desk Manager who can't sees the rules without a price and
  asks an admin to add an extra agent (403 `plan_admin_needed`). Agents by
  contract (Dedicated) have no price step and no hold.
- **The AI allowance.** AI stays on by default. On Plan & usage → AI an
  admin can stop at the allowance or cap at an amount; once reached, Claude
  in the desk, Ask, Write and Proofread pause until the 1st with a clear
  sentence (the Claude panel shows it as its state), and everything else
  keeps working. Each request is admitted against the month's spending
  with its most it can cost reserved, so requests at the same time can't
  all slip under the cap (the bound is in the README), and the desk's own
  Claude limits keep working inside it. Only AI on the platform's key is
  counted or capped; an admin's own key is theirs. Past the allowance,
  admins see one quiet "billed at cost +30%" line where AI is used.
- **Daily usage counting.** Agents, monthly active users (anyone who signed
  in or used the app this month, requesters once they sign in to the
  portal, API tokens as their person), storage (files, documents' text,
  versions and the Trash; never backups, exports or the search index) and
  AI dollars by feature from every request's tokens at the price list. Kept
  13 months. One replica counts at a time (a tried lock: the others skip,
  never wait), a count is all or nothing (a part that fails fails the count,
  never a 0), and Plan & usage never waits for one.
- **Usage to the console.** Each day's counts go to `POST …/usage` beside
  the license endpoint (or `COMPASSDOCS_USAGE_URL`, on the same origin),
  with the license request's credential: idempotent per workspace and day,
  oldest first, retried with backoff, limited in time and size. The README's
  "Usage to the console" is the contract.
- **A license for another workspace** (cloud plans, the platform's
  bootstrap included) is never used for the plan: the workspace keeps
  running on the last license that matched, never read-only, its admins see
  a plain notice naming both workspaces, and the usage report says so.

### Changed
- In a cloud workspace with a plan, the plan's agent rules replace the
  license's `agents` claim, and Desk settings → Agents shows the plan's
  meter without "Buy more agents".
- Settings → AI shows the monthly spending choice, linking to Plan & usage,
  in a cloud workspace with a plan.

## [1.21.5] - 2026-11-27

Cloud mode, part six, the last of Phase 3: a CompassDocs Cloud workspace's
email goes out through Azure Communication Services (ACS) Email, signed in
with the workspace's managed identity, through the same outbox as Microsoft
365 mail. It is the operator's opt-in (`COMPASSDOCS_MAIL_TRANSPORT=acs`); a
self-hosted install that does not set it is unchanged.

### Added
- **Email through Azure Communication Services (`COMPASSDOCS_MAIL_TRANSPORT=acs`).**
  A third way out beside SMTP and Microsoft 365, set from the environment:
  `COMPASSDOCS_ACS_ENDPOINT` (the Communication Services resource),
  `COMPASSDOCS_ACS_SENDER` (a MailFrom address on a verified domain),
  optional `COMPASSDOCS_ACS_REPLY_TO`, `COMPASSDOCS_ACS_PER_MINUTE` and
  `COMPASSDOCS_ACS_PER_HOUR` (30 and 100 by default, ACS's defaults for a
  custom domain). The app signs in with its managed identity (a Microsoft
  Entra token for `https://communication.azure.com/.default`, the identity
  Blob Storage and PostgreSQL already use); it needs the **Communication and
  Email Service Owner** role on the resource, or a custom role with
  `Microsoft.Communication/CommunicationServices/Read`,
  `Microsoft.Communication/CommunicationServices/Write` and
  `Microsoft.Communication/EmailServices/write`. The README's "Email through
  Azure Communication Services" has the Azure setup.
- **Through the outbox.** Every message is queued (sealed) as before and
  posted once to `emails:send` (api-version 2023-03-31) with its own
  `Operation-Id`. ACS's 202 makes the row *accepted*; its operation is
  looked up shortly after and then less often: Succeeded → sent, Failed or
  Canceled → failed with ACS's reason, unknown after two hours → may not
  have gone out. No answer to the POST is looked up by its `Operation-Id`
  before an admin is asked. 429 with `Retry-After` pauses the outbox and
  fails nothing; a refused identity or sender pauses it with the reason and
  tells the admins once. The outbox paces to the minute **and the hour**
  limits; newsletters draw from the same budget.
- **What each email carries.** From the platform's sender (its display name
  is the sender username's in Azure); Reply-To the message's own, else its
  From when that is another address (a help address, a newsletter's chosen
  sender), else the workspace's reply address; plain text and HTML;
  attachments up to ACS's 10 MB per email after base64, refused in words
  when queued; at most 50 recipients; `Message-ID`, `In-Reply-To`,
  `References`, `List-Unsubscribe` and the other headers passed through.
  Open and click tracking is off.
- **Settings → Notifications → Email under ACS** says "Email is sent by
  CompassDocs Cloud from …", keeps the test email (it waits up to 30
  seconds for ACS's result) and the Outbox (with the hourly limit), and adds
  **Replies go to**, the one setting that stays the workspace's (audited,
  `settings.mail_reply_to`). Switching method is refused (409
  `cloud_managed`). Diagnostics' Run checks signs in to ACS, sending nothing.
- **Start-up check.** A setting that can't work stops the process with one
  line each; in cloud mode that includes `COMPASSDOCS_ACS_CONNECTION_STRING`
  (development only, HMAC-signed) to anything but a loopback endpoint.

### Changed
- The audit label of `settings.mail_check` is "Checked the email
  connection" (it now covers ACS too).

### Security
- ACS access keys (`accesskey=` in a connection string,
  `COMPASSDOCS_ACS_CONNECTION_STRING`) and HMAC request signatures are
  masked in every log line, like the tokens and storage keys before them.
  No token or key is put in an error message.

### Notes
- Microsoft has announced the retirement of Azure Communication Services,
  ACS Email included, on 30 September 2028, with new onboarding limited
  from 23 October 2026. Resources created before then keep working.

## [1.21.4] - 2026-11-26

Cloud mode, part five: CompassDocs staff get into a customer's workspace
only when the customer approves, for a few hours, with every step in the
customer's own audit log; and a customer can take a full copy of their
workspace with them. Both exist only in a CompassDocs Cloud workspace
(support access also needs `COMPASSDOCS_SUPPORT_PUBLIC_KEY`); a
self-hosted install sees no new page, setting or route, and its backups
work as before (a restore also reads an unencrypted files half, below).

### Added
- **Support access (`COMPASSDOCS_SUPPORT_PUBLIC_KEY`, cloud mode).** No
  standing access for anyone at CompassDocs. The console asks
  (`POST /api/support/requests` with a request token signed by its signing
  service, Ed25519: the staff member, the reason, read-only or
  administrator, 15 minutes to 8 hours); the workspace's administrators see
  it in **Settings → Support access** (new, People & access) and in their
  notifications, and approve or deny it there. The staff member then opens
  `/login/support#<grant token>` (the token in the fragment: never sent to
  a server, never in a log), signs in once with it, and works in a support
  session that ends at the earlier of the token's end and the approved
  window. Tokens are verified with the support key only (never the license
  key; up to three keys for rotation), must name this workspace
  (`COMPASSDOCS_WORKSPACE_ID`), are used once (their ids are remembered
  past their expiry), and are refused if expired, not yet valid, longer
  than 8 hours, changed after signing or of the other kind; 60 s of clock
  skew is tolerated. The token format and the console's HTTP contract are
  in the README, "Support access".
- **The support session** is its own service account named "<staff>
  (CompassDocs support)", never one of the customer's: not listed in Users,
  not counted as an administrator or a seat, no password, no email, no
  sign-in step or Duo check (the staff member signed in to the console). A
  banner on every page (and in the desk) says it is a support session, at
  which level, whose, and until when, with **End session**. Read-only
  changes nothing: the request proxy refuses every request that is not a
  read (pages' server actions included) and the session holds only read
  permissions. Neither level can see or change support access, export or
  back up the workspace, open account security or OAuth consent, make API
  tokens, or (administrator level) change sign-in, single sign-on, Duo,
  SCIM, people, roles, groups or the license; the permissions behind them
  are taken away as well. An administrator can revoke access at any moment
  (its sessions end at once); sessions also end at their time, when support
  access is switched off, and when the staff member signs out.
- **Emergency access**, off by default: a workspace can let support sign in
  without waiting for approval (read-only, or read-only and administrator)
  with a recorded reason. Administrators are told at once, and every
  settings page says so until one of them marks it reviewed.
- **Audit.** Every request, approval, denial, revocation, lapse, sign-in,
  refused sign-in, page viewed, change made and session end is in the
  workspace's audit log (category "support"); Settings → Support access
  lists waiting, active and past access with pages viewed and changes made,
  and links to the audit log filtered to support (`/admin/audit?category=`
  now opens the log on a category).
- **Workspace export (cloud mode).** Settings → Import & export → **Workspace
  export**: one archive of the whole workspace, the database (`pg_dump`
  custom format, live sign-in state left out) and every stored file, with a
  README saying how to bring it into a self-hosted CompassDocs and a
  manifest with sizes and SHA-256. The two data files are a backup set, so
  a self-hosted install restores the export from Settings → Backups. Made in
  the background with progress on the page, streamed into the workspace's
  own file store (its blob container, or the uploads folder), never the
  app's local disk, with bounded memory; downloadable for 7 days by
  administrators (`system.export`) from the app only (byte ranges for
  resuming; never a public or signed URL; a download another site starts is
  refused), never by a support session. One export at a time, three a
  day; every start, finish, failure, download and deletion is audited.
  Settings → Backups (managed by CompassDocs Cloud) links to it.
- Routes: `POST /api/support/requests`, `GET /api/support/requests/<id>`,
  `POST`/`DELETE /api/support/session`, `GET`/`PATCH /api/admin/support`,
  `POST /api/admin/support/requests/<id>`, `GET`/`POST
  /api/admin/workspace-export`, `GET`/`DELETE
  /api/admin/workspace-export/<id>`. All answer 404 outside cloud mode
  (the support ones also without the key).

### Changed
- **A backup set's files half may be unencrypted** (`compassdocs-<stamp>.files.tar`,
  as a workspace export carries it): Settings → Backups lists, downloads,
  deletes and restores it like the encrypted `.files.tar.enc`.
- Backups of the uploads folder leave out `exports/` (workspace exports
  being made or kept).
- Cloud mode refuses to start when `COMPASSDOCS_SUPPORT_PUBLIC_KEY` is not
  an Ed25519 public key, is the license key, holds more than three keys, or
  is set without `COMPASSDOCS_WORKSPACE_ID` (one line each).

## [1.21.3] - 2026-11-26

Cloud mode, part four: no database password anywhere, and a license the
console renews without a restart. Both are opt-in; a self-hosted install
(and a cloud workspace that sets neither) behaves exactly as before.

### Added
- **Signing in to PostgreSQL with Microsoft Entra (`DATABASE_AUTH=entra`).**
  The user in `DATABASE_URL` is the managed identity's PostgreSQL role and
  each new connection's password is an Entra access token for
  `https://ossrdbms-aad.database.windows.net/.default` (the user-assigned
  identity named by `AZURE_CLIENT_ID`, or the system-assigned one; workload
  identity when its variables are set), for every connection the app makes:
  the pool and the schema boot, the helpdesk's LISTEN connection
  (`DATABASE_LISTEN_URL` too) and `pg_dump`/`pg_restore` (token in their
  environment only). The token is cached and renewed in the background well
  before it expires, so a token service that blips while a token is good
  costs nothing; with none left, an unreachable token service is waited for
  like a database restart (1.21.2's rules) and a refused identity fails at
  once, each with one line naming the identity and the scope. SSL is
  required and the server's certificate verified (`DATABASE_SSL=no-verify`
  to only encrypt). A setting that can't work (a password in the URL,
  `DATABASE_PASSWORD`, SSL off, no role) stops start-up with one line each.
  The README says what to set up on the Azure side
  (`pgaadauth_create_principal`, the database's owner and grants).
- **The license from the console (`COMPASSDOCS_LICENSE_URL`, cloud mode).**
  The app fetches the workspace's signed license shortly after start, about
  every 6 hours with jitter (one replica's check spares the others), and on
  **Check now** (Settings → License, once per 30 s). It signs in with the
  managed identity (`COMPASSDOCS_LICENSE_AUDIENCE`, recommended) or a bearer
  token (`COMPASSDOCS_LICENSE_TOKEN`). A fetched license is used only when it
  verifies with the vendor's key, names this workspace
  (`COMPASSDOCS_WORKSPACE_ID`, a new `workspace` claim), is active, and is
  not older or shorter than the license in force; the last good one is kept
  in the database, so a restart survives a console outage, and
  `COMPASSDOCS_LICENSE_KEY` stays the bootstrap. The request is limited to
  15 s and 16 KB, follows redirects only to the same origin, and a console
  that is down is retried with backoff (or its `Retry-After`), logged once.
  The HTTP contract is in the README, "License from the console". Renewals
  are audited ("Installed a renewed license from CompassDocs Cloud"), and
  so is Check now.
- `POST /api/admin/license/check` (Check now; `429` with `Retry-After`
  inside 30 s).

### Changed
- **Settings → License in cloud mode** shows the license as "Managed by
  CompassDocs Cloud", with its expiry, when it was last checked and what the
  console said; no box to paste one and no Remove. A license the console
  delivers is refused by `PATCH /api/admin/license` and the setup wizard,
  like the platform's.
- One credential per process for everything the app signs in to with its
  managed identity (Blob Storage, PostgreSQL, the console), in
  `lib/azure-credential`.
- Log redaction also masks JWTs (an Entra access token) wherever they
  appear, in the app's lines and in `start.cjs`'s early ones, and
  `COMPASSDOCS_LICENSE_TOKEN`.

### Fixed
- The helpdesk's LISTEN connection lost the database password when it was
  given separately (`DATABASE_PASSWORD` with a key=value connection
  string): pg-pool keeps a password it was given as a hidden option, which
  the listener's copy of the pool's settings left behind.

## [1.21.2] - 2026-11-26

Cloud mode, part three: a workspace's files in Azure Blob Storage, and
requests that ride out a database restart or failover. A self-hosted
install changes nothing unless it opts in: its files stay in the uploads
folder, at the same paths, and its requests do not wait for the database.

### Added
- **Azure Blob Storage for files (`COMPASSDOCS_FILE_STORE=blob`).** Every
  attachment, image, logo, newsletter file and helpdesk upload (the desk
  import's staging files included) goes through one file store
  (lib/file-store): the uploads folder by default, unchanged, or one
  private container per workspace (`COMPASSDOCS_BLOB_ACCOUNT_URL`,
  `COMPASSDOCS_BLOB_CONTAINER`). Signs in with the managed identity
  (Microsoft Entra, or workload identity), never a key; a connection
  string is for Azurite only and refused in cloud mode unless it is a
  loopback address. Files keep their random names, checked on every call,
  and are only ever served through the app's own routes (video byte ranges
  included); no public or SAS URL is made. The Azure SDK and
  `@azure/identity` (new, 4.14.1) load only in blob mode. See the README,
  "File storage".
- **Start-up and readiness for blob mode.** A missing or invalid setting
  is one error line each and exit 1; a container that is missing, refused
  or unreachable is one error line, and `/readyz` answers 503 `file storage
  unreachable` until it has answered once.
- **`copy-uploads-to-blob.cjs`**, in the image: copies an install's
  uploads folder into its container, verified by size and MD5; idempotent,
  resumable, never overwrites different content, never copies the key file.
- **Stored usage** (`storedUsage()`): the workspace's files and bytes, one
  listing call per 5000 files, for usage metering.
- **Riding out a database restart.** With `DATABASE_RETRY_WINDOW_MS`
  (60 s by default in cloud mode, 0 self-hosted) requests wait through a
  restart or failover with backoff: getting a connection is retried, and so
  is a statement pg refused to send; a statement that was sent is never
  re-run, and a transaction that broke is never resumed. A request never
  waits past the outage's own window or the drain deadline. See the README,
  "Riding out a database restart".
- Telemetry: `compassdocs.db.outages` and `compassdocs.db.retried_requests`.

### Changed
- **Backups** are made from, and restore into, whichever file store is in
  use; an uploads-folder backup restores into a container and the other way
  round.
- **One log line per database outage** (`db.unavailable`, then
  `db.available` with what waited and what gave up), in both modes. An idle
  connection the server closed is noted, not an uncaught error; a broken
  connection is closed, never handed out again. A background task that meets
  an outage skips its run quietly and tries again at the next one.
- `/readyz` never waits for the database.
- Newsletter attachments in blob mode are read from the store when the mail
  is built (queued sends keep working: an uploads-folder path still is one).
- Log redaction also masks `COMPASSDOCS_BLOB_CONNECTION_STRING`,
  `AZURE_CLIENT_SECRET`, `AccountKey=…`, `SharedAccessSignature=…` and a
  SAS's `sig=`.
- **A smaller image** (about 97 MB less in the standalone build): a route
  that can reach the uploads folder no longer makes the build list the
  whole project in its trace file. The files shipped are the same.

## [1.21.1] - 2026-11-26

OpenTelemetry traces and metrics, to Azure Application Insights or any OTLP
collector, for cloud workspaces and self-hosted installs alike. Off unless
an exporter is set: an install that sets neither variable loads none of it.

### Added
- **Telemetry (OpenTelemetry).** `APPLICATIONINSIGHTS_CONNECTION_STRING`
  sends traces and metrics to Application Insights,
  `OTEL_EXPORTER_OTLP_ENDPOINT` to any OTLP/HTTP collector (both: to both);
  `OTEL_SDK_DISABLED=true` turns it off. Logs are not exported: stdout
  already reaches the platform's log store. See the README, "Telemetry
  (OpenTelemetry)", for the variables and what is and isn't recorded.
  - **Traces**: one span per request, named by its route (`GET
    /docs/[slug]`), with Next.js's spans, outgoing HTTP (Microsoft Graph,
    the Anthropic API, Azure Blob, S3, webhooks) and the Postgres queries
    (statement text, never parameter values) beneath it; one span per
    background job run (`job <name>`) and per SMTP send. `/healthz` and
    `/readyz` are never traced.
  - **Sampling**: parent-based, every trace self-hosted and one in five in
    cloud mode, or as `OTEL_TRACES_SAMPLER` / `OTEL_TRACES_SAMPLER_ARG` say.
  - **Metrics** every 60 s: request duration by route, the database pool's
    used, idle and waiting counts, background job runs and failures, mail
    sent and failed.
  - **Privacy**: no headers beyond user-agent, content type and length and
    the request id; no cookies, query strings, request paths (the route
    instead), bodies, SQL parameters, email addresses or client IPs; secret
    values, bearer tokens and API keys masked as in the logs.
  - Every span and metric carries `service.name=compassdocs`, the version,
    the replica, `OTEL_RESOURCE_ATTRIBUTES` and, in cloud mode, the
    workspace (`COMPASSDOCS_WORKSPACE_ID`).
- **`trace_id` and `span_id` on JSON log lines** written inside a traced
  request or job, and the request's `request_id` on its span, so a log line
  leads to its trace.

### Changed
- **Shutdown**: with telemetry on, what it holds is sent during the drain,
  before the database pool closes, for at most 5 s and never past
  `COMPASSDOCS_SHUTDOWN_TIMEOUT`. A collector that hangs or is down never
  holds up the exit or stops the app; its errors are logged once each.
- A malformed `APPLICATIONINSIGHTS_CONNECTION_STRING` is one warning at
  start-up, never fatal.

## [1.21.0] - 2026-11-26

Cloud mode, the first part of CompassDocs Cloud on Azure; and, for every
install, clean shutdowns and a readiness check that waits for the
database's migrations. Self-hosted installs change nothing unless they opt
in.

### Added
- **Cloud mode (`COMPASSDOCS_CLOUD=1`)** for workspaces run by CompassDocs
  Cloud as Azure Container Apps. Domain & HTTPS, the update check and
  one-click updater, and Backups (schedule, destinations, restore) are the
  platform's: they leave the settings rail, its search and the command
  palette, an old link shows "Managed by CompassDocs Cloud", and their APIs
  answer 403 with a plain sentence. The setup wizard asks for no domain,
  HTTPS or cookie choice. See the README, "Cloud mode (COMPASSDOCS_CLOUD)",
  for every variable and API.
- **Secrets from the environment in cloud mode.** `COMPASSDOCS_SECRET_KEY`
  is required (the app refuses to start without it and says why) and no key
  file is ever created or read. A license key, an Anthropic API key or an
  SMTP relay (`COMPASSDOCS_SMTP_*`) set by the platform wins over a saved
  one and shows as "Set by the platform", read-only. Every link and redirect
  comes from `COMPASSDOCS_BASE_URL`, which is required too (an https://
  address); a custom domain left in the settings of a database moved from a
  self-hosted install is never used. The session cookie is always Secure.
- **`DATABASE_PASSWORD`** (any install, optional): the database password
  apart from `DATABASE_URL`, for secret stores.
- **JSON logs** in cloud mode, or anywhere with `COMPASSDOCS_LOG_FORMAT=json`:
  every line on stdout and stderr is one JSON object with time, level,
  message, event and the request's `x-request-id`, and secrets are written
  as `[redacted]`. Readable lines stay the default.

### Changed
- **Clean shutdowns.** The image now starts with `node start.cjs`. On
  SIGTERM CompassDocs stops taking new requests and background work, lets
  what is running finish, closes the database connections and exits 0,
  within 25 seconds (`COMPASSDOCS_SHUTDOWN_TIMEOUT`). The compose files give
  it 30 seconds (`stop_grace_period`) instead of Docker's 10.
- **`/readyz` waits for the migrations**: it answers 503 "migrations in
  progress" after an upgrade until the schema is ready, and 503 "draining"
  while shutting down. `/healthz` is unchanged (no database).
- **For installs that set `COMPASSDOCS_LOG_FORMAT=json`** (readable lines,
  the default, are unchanged):
  - every console line is now one JSON object, not only some (a stack trace
    is one line), and Node's own warnings are JSON lines too (written
    through the console, so a `process.on("warning")` listener no longer
    sees them); `--no-warnings` and `NODE_NO_WARNINGS=1` still silence them;
  - `message` is always present, and lines lead with `time` and `message`;
    `ts` and `event` are still there;
  - fields named like a secret (`password`, `token`, `secret`, `api_key`,
    `authorization`, `cookie`, `credential`…) are written as `[redacted]`,
    and so are the secret variables' values, URL passwords and bearer
    tokens wherever they appear;
  - the first-run setup token is in the line's `setup_token` field, no
    longer inside `message`.

### Upgrading
- **Nothing to do.** Update as usual. If you start the container with your
  own command, use `node start.cjs` to get the clean shutdown.
- **The encryption key stays where it is.** The compose files don't pass
  `COMPASSDOCS_SECRET_KEY`, so a key that sits unused in `.env` doesn't take
  over from `/uploads/.secret.key`. To move the key into `.env` (optional),
  follow the README, "Moving a self-hosted install to
  COMPASSDOCS_SECRET_KEY".
- **If you already set `COMPASSDOCS_SECRET_KEY` yourself** (an override
  file, `env_file`) and a key file with a different key is also there,
  CompassDocs now checks which key the database's credentials were
  encrypted with. When it is the variable's, it starts as before and logs
  that the file is unused. Otherwise it refuses to start, and its log says
  which key to keep, so credentials are never silently left unreadable.
  And when the key file is missing but the database holds encrypted
  credentials, no new key file is written: restore the file, or set the
  variable to the old key (lost for good: set it to a new key and enter
  those credentials again).

## [1.20.41] - 2026-11-22

Security hardening from a full code-scanning review.

### Security
- **Safer outbound requests.** The link and webhook fetcher now recognises
  every way of writing a private or loopback address in IPv6 (including an
  IPv4 address carried inside one), and Slack replies only ever go to
  Slack's own host.
- **No slow-down from crafted input.** Pattern matching on email addresses,
  search queries, SAML metadata, Teams messages and newsletter senders is
  bounded or rewritten so oversized input can't tie up the server.
- **Stronger random tokens.** Reply tokens and integration keys are now
  drawn evenly from their alphabet (they were slightly biased).
- **Writing assistant:** only CompassDocs' own document types reach the
  assistant's instructions, never text from the browser.
- **Audit log:** the line for a failed sign-in now holds a keyed fingerprint
  of the typed name (HMAC from the master key), so it can't be reversed
  even when someone types a password into the name field. Values differ
  from earlier logs.

### Changed
- **Directory → Fields mapping patterns:** new or edited patterns must be
  valid for the safe (RE2) pattern engine, and the error says why a pattern
  is refused. Patterns saved earlier keep working, on the first 1,024
  characters of each value. They are flagged "Rewrite pattern" in
  Directory → Fields and logged on each sync.

### Upgrading
- **Nothing to do.** Update as usual. If Directory → Fields shows a
  "Rewrite pattern" chip, rewrite that pattern without lookarounds or
  backreferences when convenient.

## [1.20.40] - 2026-11-22

Up-to-date dependencies, and the image moves to Node.js 24 LTS.

### Changed
- **The Docker image runs on Node.js 24** (the long-term-support line)
  instead of Node.js 22. Nothing to change on your side: `docker compose
  pull` picks it up like any update.
- **Dependency updates** (minor and patch releases): React 19.3, the
  Tiptap editor 3.34, nodemailer 10.6, the Postgres driver 8.23, the AWS and
  Azure storage SDKs, SAML, DOMPurify, lucide icons and more.

### Upgrading
- **Nothing to do.** Update as usual.

## [1.20.39] - 2026-11-22

CompassDocs has a new home on GitHub. Nothing changes for your install.

### Changed
- **The project moved to the Felix-AZ-Solutions-LLC organization.** The
  code, releases and installer now live at
  github.com/Felix-AZ-Solutions-LLC/CompassDocs. The installer, the Deploy to
  Azure button and the admin console's update check use the new address.
- **Every image is now published to two addresses**: the one your install
  already uses, `ghcr.io/mattny20/compassdocs` (or
  `ghcr.io/mattny20/compassdocs-ee` for Enterprise), and the new
  `ghcr.io/felix-az-solutions-llc/compassdocs` (and `…/compassdocs-ee`). Both
  get the same image at the same time.

### Upgrading
- **Nothing to do.** Your install keeps updating from the address it uses
  today, which gets every release. New installs still use that address too;
  a later release moves new installs to the new one, and the app will tell
  you before anything changes for an existing install.

## [1.20.38] - 2026-11-20

A steadier test suite, and more time for the end-to-end run in CI.

### Fixed
- **The integration test suite no longer fails now and then on a fresh
  database.** Two kinds of test failed only when other test files ran at
  the same time:
  - The tests that need an account without Get help stopped deleting the
    account's built-in Viewer role and nothing else. Every test process
    gives a missing built-in role back when it starts, as each start of
    CompassDocs does, so a file starting in parallel could return Get help
    to that account mid-test. These accounts now have no built-in role at
    all, so there is nothing to give back.
  - A compliance test that saves a policy's audience now names its own
    people from the start. Before, the policy began by asking everyone in
    a shared space, so the save closed other files' rows while those files
    removed their accounts, and the database stopped one of the two.
    CompassDocs removes accounts one at a time, so this can't happen on a
    running instance.
- **The reply pop-out's end-to-end test waits for the window to close.** It
  held back the server's answer to a send until the pop-out was closed, but
  it let the answer through before the window had actually gone. On a busy
  machine the window could still get the answer, so it finished the send
  itself, and the notice the test waits for never appeared. The pop-out
  itself is unchanged: either way, the reply is sent once and nothing comes
  back to send twice.
- **The end-to-end job in CI has 40 minutes instead of 30.** Installing the
  test browser once took 8 minutes, and the job ran out of time.

No change for anyone running CompassDocs.

### Upgrading
- **Nothing to run.**

## [1.20.37] - 2026-11-20

A richer Help Center home, and the product now speaks US English.

### Added
- **A branded header band on the Help Center's home.** The portal's own
  logo (or its initials, as before: the source is the one you set under
  Desk settings → Customer portal → Brand), the portal's name, a one-line
  greeting and a large search box, on your workspace's accent color. It
  follows the workspace's dark style (Slate, Graphite or Black) and prints
  plainly.
- **What do you need?** The request types customers can raise show as
  tiles under the band, with each type's icon, name and description, in
  the order set under Request types. A tile opens that type's form. At
  most eight show, then **More** opens New request with the full list. A
  customer who isn't signed in picks a tile, signs in with the emailed
  link and lands on the form with that type already chosen.
- **Popular articles**: the articles opened most in the last 90 days.
  Opening an article adds one to that article's count for the day and
  nothing else is kept: no name, address, sign-in, network address or time
  of day. Crawlers, link previews and other bots don't count, nor does a
  page the browser only prefetched, nor a request without a usable network
  address; one address counts an article once in 30 minutes and at most 20
  articles in that time. The home works this out in two database queries
  however many spaces it shows.
- **Recently updated**: the articles changed most recently.
- **Browse by space**: a card per space with its description, its article
  count and its three most opened articles, and **See all** for a new
  space page (`/support/spaces/<id>`) listing its articles by category.
  A space gets a card and a page only when you chose it (and didn't hide
  its unfiled category) or when its unfiled documents are public anyway;
  its description shows only for a space you chose. The categories of
  the other spaces, and of any past the first 24 cards, follow as **More
  topics**.
- **Suggestions you can drive from the keyboard.** From two characters the
  search box suggests up to six matches: articles (with their space) and
  up to two request types, which open their form. Arrow Down and Arrow Up
  move through them, Enter opens the highlighted one, Escape closes the
  list, and Enter with nothing highlighted opens the results page as
  before. Screen readers hear a combo box with a list of suggestions.
  Searching still works without JavaScript.
- **Desk settings → Customer portal → Help Center → Home page**: the
  **Greeting** (empty means "How can we help?") and a switch each for
  **Request tiles**, **Popular articles**, **Recently updated** and
  **Spaces**. With Spaces off the home lists the categories as cards, as
  before. Changes are audited with the other Help Center settings
  (`helpdesk.portal.help_centre_updated`, now with the greeting and each
  switch that changed). Settings search finds the card under "greeting",
  "popular" and the other section names.

### Changed
- **US English everywhere.** Every word a person reads is spelled the US
  way: the app, the desk, the customer portal, tooltips and screen reader
  labels, messages and errors, emails, exports, the Claude connector's
  tool descriptions and answers, API error sentences and the public pages.
  "Help centre" is now **Help Center**; "colour", "organisation",
  "licence", "cancelled", "anonymise", "programme", "greyed" and the rest
  are now "color", "organization", "license", "canceled", "anonymize",
  "program", "grayed". Date formats are unchanged.
- **A space nobody published is never named.** Rows in Popular, Recently
  updated and the suggestions say the space they sit in only for a space
  you chose; otherwise they say their category, as category pages always
  have. A document tagged `public` inside a folder of an internal space
  you didn't choose shows its folder's name, never the space's.
- **On a portal for approved domains only**, the request tiles and the
  request types among the suggestions show only to a signed-in customer
  the portal admits; everyone else sees **Sign in** in the header. With
  **Request tiles** switched off, request types aren't suggested either.
- **Every home section follows the Help Center's one rule** for what is
  public: a draft, a document in the trash or in a private space, a
  handbook-only policy, a policy people must confirm or a document in a
  hidden category never appears in Popular, Recently updated or a space
  card, however often it was opened or however recently it changed. The
  home shows the same to everyone, signed in or not. A section with
  nothing in it isn't shown.
- **The search suggestions route** (`GET /support/api/help/search`) also
  answers `types` (the matching request types the portal offers, at most
  two) beside `articles`, and each article carries its space's name. It
  keeps the limit of 40 searches a minute per network address.
- Search engines may index the new space pages exactly when they may
  index categories ("Let search engines index the Help Center").

### Upgrading
Nothing to run. The view counts start empty, so **Popular articles**
stays hidden until articles have been opened.

- **The new home sections are on by default**, also for a Help Center set
  up before this release. Switch any of them off under Desk settings →
  Customer portal → Help Center → **Home page**.
- **The wording is now US English, and nothing stored or exchanged
  changed:** stored values, setting keys, database tables and columns,
  addresses (`/desk/settings/portal/help-centre`), JSON keys in the API
  and webhooks, status values (the import job's `cancelled`, a workflow
  run's `cancelled`, the retention action `anonymise`), event and audit
  action names (`helpdesk.workflow_run.cancelled`,
  `helpdesk.ticket.anonymised`), the API's `unauthorised` outcome, MCP
  tool and parameter names and environment variables keep their names.
  Only the words people read changed.
- **Wording you may have scripted against.** No email subject changed.
  These labels and messages did:
  - audit log labels, on screen and in exports: "Anonymized compliance
    record", "Anonymized helpdesk tickets", "Canceled workflow run",
    "Canceled a workflow run", "Changed the customer portal Help Center",
    "The Microsoft 365 mail app's organization-wide permissions changed",
    "Tried to add an agent past the license's agent allowance"; the
    Help Center's audit target is now "Customer portal Help Center";
  - a newly anonymized ticket's subject is "Anonymized request" and its
    timeline line "Anonymized: names, emails, message text and files were
    removed." (tickets anonymized before keep the old words);
  - a webhook delivery skipped for an anonymized ticket reads "Not sent:
    the ticket was anonymized.";
  - an import's skipped rows read "This ticket was anonymized in
    CompassDocs, so it isn't imported again";
  - API and MCP error sentences that said "licence" say "license" (for
    example "The helpdesk is not included in your license."), and the
    feature on Settings → License reads "Policy acknowledgments";
  - the email template **Compliance program report** (its name in
    Settings → Email templates; the template key and subject are
    unchanged);
  - the Help Center's page title is "Help Center".
- **Texts integrations and operators may match on** whose wording changed:
  - the helpdesk's license refusal, `HD_LICENCE_ERROR`, is now "The
    helpdesk is not included in your license." It is the 402 answer of
    API v1, the desk calendar's ICS feed, inbound mail and the chat apps
    (Microsoft Teams and Slack), the Claude connector's helpdesk tools and
    the desk's other license checks;
  - SCIM's lapsed-license detail (`SCIM_LAPSED_DETAIL`): "This
    workspace's license has lapsed: SCIM can still deactivate accounts,
    but cannot create, change or re-activate them until it is renewed.";
  - SSO and Duo refusals: "Your license doesn't include single sign-on.",
    "Your license has lapsed: …", "The Duo sign-in check needs an
    Enterprise license with SSO.";
  - log lines: "[ack] policy audiences materialized: …", "[ack] could not
    enroll the new account:", "[ack] could not audit the enrollment:",
    "[periodic] helpdesk license check:";
  - the audit log's `target_label` for Help Center changes is "Customer
    portal Help Center" (rows written before keep "Customer portal help
    centre");
  - the Microsoft 365 mailbox errors ("…mailboxes in another organization
    can't be connected…", "…belong to another Microsoft 365
    organization…", "This app can read every mailbox in your
    organization…"), the Teams setup error "Microsoft didn't recognize
    that tenant for this app.", and the recurring-ticket error "That time
    zone isn't recognized.";
  - System → Diagnostics' helpdesk agent lines ("…the license has no
    agent limit.", "…not enforced while the license is in grace",
    "…over the license by N");
  - the Claude connector's handbook notes ("Read confirmation isn't
    included in this workspace's license, …") and tool descriptions
    ("summarize", "license");
  - the import wizard's column warnings ("No subject column was
    recognized. …").

## [1.20.36] - 2026-11-20

The desk queue remembers each agent's sort.

### Added
- **Your sort stays put.** Pick **Newest first** (or Due first, Priority
  first, Recently updated) from the Sort menu at the top of the ticket
  list and the queue keeps it: in every view and team, after a reload,
  the next day, on your other devices and in new desk windows. Desk
  windows already open in the same browser switch to it at once, whichever
  desk page they are on. There is no separate setting to save.
- **No jump as the page loads.** Your sort is read on the server, so the
  list is in your order from its first paint and never re-sorts as it
  arrives. Live updates keep using the order on screen.
- **Settings → Notifications** gets a **Sorting the ticket list** card
  with the same four choices and **Reset to default** (Due first) once
  you have chosen. Changing it there changes the queue too.
- **A save that fails changes nothing.** If your choice can't be saved,
  the list goes back to the last sort that was saved and a message says
  so. Quick changes, and changes made in two windows at once, always end
  on the newest one.
- **The list doesn't blank when the sort changes.** The tickets stay on
  screen until they come back in the new order, so your place and any
  tickets you've selected stay.

### Changed
- **Links that name a sort still win.** A shared link or bookmark with
  `?sort=` (for example `?sort=due`) shows that order, and keeps it while
  you open tickets beside the list, without changing your saved choice.
  Picking another view in the rail goes back to your sort; picking a sort
  from the menu saves it and drops the one in the link.
- **Report drill-downs** carry no sort in their links (as before), so they
  now open in your sort rather than always Due first.
- **The Parked view** keeps listing tickets soonest to wake first,
  whatever your sort or the link says. Its Sort control is shown switched
  off, reading **Soonest to wake**, with a tooltip saying why. A filtered
  list or saved view that starts from Parked does the same, and so does
  Reports' **Parked now** drill-down, which used to list them by due date.
- **Export CSV** of parked tickets comes out soonest to wake first, as the
  list shows them.
- **Priority first** breaks ties between tickets of the same priority and
  update time by ticket, newest first, so equal tickets never swap places
  between reloads or pages. This applies to the tickets API too.
- **Saved views** keep no sort of their own (they never did), so they
  follow your sort.
- The tickets API and Claude's `hd_queue` tool never read the agent's
  preference. In the API, `status_group=parked` with no sort or
  `sort=due` now lists soonest to wake first, as `view=parked` already
  did; any other sort is honoured as asked.

### Upgrading
Nothing to run. The choice is stored with each agent's desk preferences
(`queue_sort`, beside the conversation's order), and nobody has one until
they pick a sort, so after the upgrade everyone starts on the existing
default, **Due first**. Links with `?sort=` behave as before.

## [1.20.35] - 2026-11-20

Dark mode comes in three styles: Slate, as it always was, Graphite and
Black.

### Added
- **Three dark styles.** **Slate** is the deep blue-grey dark mode has
  always had, and stays the default. **Graphite** is neutral grey with no
  blue tint (cards at 24 24 26). **Black** is a true black page (`#000`) for
  OLED screens and dim rooms. Its cards, menus, fields and borders step up
  from it in small neutral shades, so they stay easy to tell apart.
- **Your own dark style.** Account → Preferences → Appearance gets **Dark
  style** under the theme: **Workspace default** (where everyone starts,
  saying which style that is today), Slate, Graphite or Black, each with a
  small preview. It applies whenever you see dark mode: on **Dark**, or on
  **Auto** while your device is dark. It is saved to your account, applies
  at once, and covers everything you see while signed in, the desk and its
  pop-out reply window included.
- **The workspace default.** Settings → Workspace → Branding gets
  **Default dark style**. It applies to everyone on Workspace default and
  waits for **Save changes** with the rest of the page. Each change is in
  the audit log as "Changed the default dark style", with the style before
  and after.
- **The portal, the help centre and sign-in follow the workspace.** The
  customer portal, its help centre, the public site, share and upload
  links, first-run setup, the app-connection (OAuth) consent screen and
  the sign-in pages (with the forced password change and two-step set-up)
  always use the workspace default, whoever is looking, since nobody
  chooses there.
- **No flash.** The style is decided on the server and is already on the
  page when it first paints. While you're signed in it comes from your
  account, however you signed in (password or single sign-on); a signed-out
  browser uses a small `compass-dark-style` cookie, which every sign-in
  sets and signing out clears, so the next person on a shared computer
  starts from the workspace's style.
- **A save that fails changes nothing.** If your choice can't be saved, the
  page goes back to the style you had and says so; a preferences request
  with any invalid field now saves none of its fields.
- **Contrast, checked.** In all three styles body text, secondary text,
  placeholders, links, red, amber and green text and focus rings meet WCAG
  AA, and on Graphite and Black the edge of every form field reaches 3:1
  against its card. A test works the ratios out from the stylesheet itself,
  so a later change can't quietly drop one below its floor.

### Changed
- **Code blocks, the API token and update panels, and the media viewer's
  controls** used a fixed navy that ignored the theme. They now take their
  colour from the dark style: the same navy in light mode and on Slate,
  neutral on Graphite and Black.
- **Tooltips, shadows, the dimmed backdrop behind dialogs and the command
  palette, and the select arrow** follow the dark style (a light neutral
  tooltip, plain black shadows and backdrop on Graphite and Black). On
  Slate and in light mode they are exactly as before.
- **Accent tints follow the style.** The pale accent backgrounds (the
  current page in a rail, a selected row) blend toward each style's own
  page colour, so a custom accent never brings Slate's navy onto Graphite
  or Black. The accent itself, its buttons, links and focus rings, and
  light mode are unchanged.
- **Desk backgrounds.** Secondary text over a desk background picture uses
  the dark style's own colour instead of a fixed Slate value.
- **The installed desk app** colours its title bar on a dark device to
  match your dark style, and its offline page uses it too (the desk
  refreshes its cached copy of that page once).
- **Hardening.** The request proxy now drops a page-path header
  (`x-compass-path`) that a client sends itself, on every path; only the
  proxy writes it.
- **Enterprise single sign-on** (OIDC and SAML) sets the dark-style cookie
  at sign-in, as a password sign-in does. This needs the matching
  Enterprise image; with an older overlay the account still decides while
  signed in.

### Upgrading
Nothing to run, and nothing changes until someone chooses. On start, a new
column, `users.dark_style`, records each person's choice and starts as
`workspace` for everyone. The workspace default is a new setting,
`dark_style`, which reads as **Slate** until an admin changes it. So after
the upgrade every dark page is the Slate it was in 1.20.34, and light mode,
the accent colour, printing and emails are untouched. Printing is always
light, whatever the style on screen.

Slate's form field edges are unchanged at 1.48:1 against a card, below the
3:1 that Graphite and Black meet. Raising them would change every dark page
for everyone, so it is left for a release of its own.

## [1.20.34] - 2026-11-20

Helpdesk tickets for events months away can wait out of the queue until it's
time to prepare.

### Added
- **Hold until the event.** A ticket with an event can be parked from its
  Event block. It goes on hold, leaves the queue, and its reply and
  resolution targets pause. It comes back by itself the prep window's
  working days before the event's setup is due, at the start of that
  working day in the ticket's team calendar. Weekends and holidays don't
  count. An all-day event counts from the start of its first day in the
  desk's time zone. It needs the same permission as changing the ticket's
  status.
- **The prep window.** 10 working days out of the box. Desk settings →
  Event calendar sets it for the desk (0 to 60), and a ticket can have
  its own, set when it is parked or with **Change prep window**.
- **Too close to park.** When the wake date is past or less than an hour
  away, parking is refused with one sentence ("This event is too close to
  park: it would wake today.") and the ticket stays as it is.
- **The Parked chip.** A parked ticket shows "Parked until Tue 3 Mar · for
  the event on Sun 15 Mar" under its subject, with **Wake now** and
  **Change prep window** beside it.
- **The Parked view.** It lists every parked ticket, soonest to wake
  first, with when it wakes and when its event is, and its count beside
  it like the other views.
- **Waking up.** A minute sweep wakes each due ticket once, even with
  several app instances running. The ticket goes back to Open, whatever
  its status was before it was parked (a New ticket wakes as Open), with
  its targets running again and the line "Woke for the event on Sun 15
  Mar". Its owner, or its team when nobody owns it, is told through their
  Event reminders notification settings. The ticket.updated webhook is
  sent. A woken ticket nobody owns goes back to auto-assignment.
- **A wake that fails is retried, then forced.** The sweep tries a ticket
  it couldn't wake again after 2, 4, 8 and 16 minutes, so one ticket never
  holds up the rest. After 5 failed attempts it wakes the ticket with a
  plain status change (back to Open, parking cleared) and an agents-only
  line: "Woke without its usual steps after 5 failed attempts (…). Check
  its targets and its owner."
- **It also wakes at once** when the requester or someone copied writes
  (an updated invite counts only when the person wrote something in it;
  the calendar app's own text doesn't), when the event is cancelled ("The
event was cancelled. Close this ticket
  if nothing else is needed."), when the event is removed, or when the
  event moves so close that its wake date has passed. An agent's reply,
  internal note or field change leaves it parked. A status change ends
  the parking.
- **It follows the event.** Moving the event, or changing whether it is
  all day or its setup time, moves the wake date, with a line on the
  ticket. That includes changes from the API, the Claude connector and an
  updated meeting invite. The wake date is also worked out again when the
  ticket moves to another team, when the desk's prep window changes, and
  when a team's working hours or holidays change. A wake date that is now
  past wakes the ticket on the next sweep. If an event change can't wake a
  ticket that should wake (a cancel or a removed event), the ticket is
  made due at once so the sweep wakes it.
- **Tickets that park themselves.** Desk settings → Event calendar gets
  "Park tickets from meeting invites until they're due" and "Park tickets
  from calendar request types until they're due", both on. The
  acknowledgement goes out first, exactly as before, and the new-ticket
  automations run. That acknowledgement is the ticket's "first reply"
  before it parks; it is the automatic email, so it doesn't meet the first
  reply target, which pauses while the ticket is parked and runs again
  when it wakes. Then the ticket parks itself if its wake date is still
  ahead. If the event is too close, the ticket stays open.
  A meeting invite parks its ticket only when the sender passed the sender
  check or is a known workspace account, and only for an event within 400
  days. Otherwise the ticket stays in the queue, with one line saying why
  for a far-off event ("Not parked: the event is more than 400 days away,
  …"). Parking by hand has no such limit.
- **Scheduled, for the requester.** Get help and the customer portal show
  a parked request as "Scheduled · Sun 15 Mar, 10:00 · Room 4" instead of
  On hold, in the reader's own time and clock style. The Event dialog's
  Place help now says "Requesters see the place on their request." Parking
and waking
  send the requester nothing.
- **A reminder for the requester.** "Remind the requester before the
  event" (off out of the box, 2 days before) sends one short email with
  the date, time and place and a link to the request. It goes once per
  event date, and again if the event moves. It is a new email template,
  "Helpdesk: reminder before an event", and a new requester notification,
  "Event reminders". Through Microsoft 365 it waits in the outbox as
  ordinary mail.
- **Reports.** The new live measure **Parked now** counts parked tickets.
  The **Open now** tile shows "Parked: N" beside it.
- **Saved views.** A view on Not solved gets **Include parked tickets**,
  off by default. The status option reads "Not solved (parked left out)"
  and the view's summary says "parked left out" or "parked included".
- **The API and Claude.** A ticket in the REST API carries
  `parked_until`, `park_reason`, `park_prep_days` (the prep window that
  applies) and `park_prep_days_own`. `event` in a PATCH, and in the Claude
  connector's hd_update_ticket, takes `park: "park"` or `park: "wake"` and
  `prep_days`. These are refused without the permission to change the
  ticket's status. A request whose parking part would be refused (too
  close, already parked, a bad prep window) is refused as a whole, before
  anything in it is saved. hd_read_ticket shows `parking`. Claude in the
desk sees
  when a parked ticket wakes. `view=parked` lists parked tickets in the
  desk, the API and hd_queue.
- Every park, wake and prep window change is one agents-only line on the
  ticket and an audit entry (Parked a ticket until its event, Woke a
  parked ticket, Changed a ticket's prep window).

### Changed
- **Open work leaves parked tickets out.** My open, Unassigned, All open,
  Waiting, In a workflow, Overdue and each team's view and count leave
  them out. So do the Open now, Unassigned now, Breaching now and agent
  workload measures in Reports, and drill-downs into them. The Backlog
  measure leaves a ticket out for each time it was parked, from a new
  parking history, so past days keep their counts after a ticket wakes.
  Auto-assignment leaves parked tickets out of each agent's load, never
  assigns one, and drops one from its waiting queue.
- A parked ticket's status pill in its header still reads **On hold**,
  with the Parked chip beside it. Only the queue row's chip reads Parked.
- **Updated meeting invites.** An update for the same meeting threads into
  the same ticket when it comes from the ticket's requester or, now, from
  the meeting's organiser. The organiser is recorded only when the
  invite's ORGANIZER is the sender's own address and the sender passed the
  sender check, so an attendee or a forwarder can't name themselves (or
  anyone) as the organiser. An organiser's update is matched only when
  exactly one open ticket has that meeting and organiser; with two or
  more, it opens a new ticket. When the organiser isn't the requester,
  their mail goes on the ticket as an agents-only note and the update is
  applied. It is matched on the help address it was sent to when that
  address is listed. Between two copies with the same SEQUENCE, the one
  with the later DTSTAMP (to the second) wins, and a cancellation records
  its DTSTAMP too. An invite from someone copied on the ticket never adds
  or changes its event and never records an organiser; it is added to the
  ticket as a note. An invite that only changes the guest list or the
  description is added to the ticket and changes nothing else.
- Event setup reminders to agents wait while a ticket is parked. When it
  wakes, the nearest reminder that is due goes out.

### Upgrading
Nothing to run. On start, new columns record each ticket's parking
(`parked_until`, `parked_at`, `park_reason`, `park_prep_days`, and
`park_wake_failures`, `park_wake_error`, `park_wake_retry_at` for wakes
that fail), with an index for the wake sweep. A new table,
`hd_ticket_parkings`, keeps each time a ticket was parked for the Backlog
measure; on start it gets a row for any ticket already parked, once.
Each event also keeps its invite's DTSTAMP and organiser. The indexes are
built in the ordinary way, as every index in the schema is; the wake
index covers only parked tickets, so it is small and quick to build. The new
settings and their defaults, under Desk settings →
Event calendar → Holding tickets until the event:

- prep window: 10 working days;
- park tickets from meeting invites: on;
- park tickets from calendar request types: on;
- remind the requester before the event: off, 2 days before when turned on.

**Tickets that already have an event in the future are not parked
automatically.** Agents can park each one from its Event block, and the
Parked view lists them once they are parked. Only tickets opened after the
upgrade by a meeting invite (from a sender who passed the sender check or
a workspace account, for an event within 400 days) or a calendar request
type park themselves.
Turn those two settings off to keep every ticket in the queue as before.
Events from invites before the upgrade have no organiser on record, so
updates to them are matched to the requester only, as in 1.20.33.

## [1.20.33] - 2026-11-18

Helpdesk automations can read what a ticket says and change who asked.

### Added
- **Subject and body conditions.** Under If, a rule can check whether the
  subject or the body contains any of a list of phrases, or none of them.
  A phrase matches its exact text in any case, part of a word included.
  The body is the message the rule already reads (the requester's message
  for "The requester sends a message", the opening message otherwise), as
  agents see it on the ticket. The keyword condition is unchanged.
- **Pattern conditions.** Under Advanced: patterns, "Subject matches
  pattern" and "Body matches pattern" take a regular expression, any case
  unless Match case is ticked. Patterns run on a linear-time engine (RE2),
  so no pattern or email can stall the desk. A pattern is at most 200
  characters and is matched against the first 100 KB of the body. A
  pattern that isn't valid is refused when the rule is saved, with a
  sentence saying what is wrong.
- **Try it.** Under each pattern, paste sample text to see whether it
  matches and what each group caught. It runs in the browser with the same
  engine the rules use, and sends nothing.
- **Change the requester, to a person.** A rule can make someone else the
  requester: a person in the workspace who can use Get help, or an email
  address (with an optional name). Keep the previous requester as a CC if
  you want them on the ticket.
- **Change the requester, from the message.** For mail a web form, an
  alert system or a shared mailbox sends on someone's behalf: the rule
  reads the topmost line that starts with a label ("From:", "Email:" by
  default, your choice), or the first address in the body, and makes that
  person the requester. In "Jane Doe <jane@…>" only the address in angle
  brackets counts, whatever the name says. Someone with no account becomes
  an outside requester, as an email from them would. It acts only on
  messages from the senders listed under "Only for messages from", which a
  rule must have. It never picks one of the desk's own addresses, the
  sender's own address or, unless allowed, any address a desk agent has.
  Options: only addresses at certain domains, and keep the original sender
  as a CC.
- **Copy a value into a field.** A rule can copy up to ten values from the
  subject or the body into the ticket's custom fields, or add them as
  tags: the text after a label at the start of a line ("Asset tag:"), or
  what a pattern's group catches. The value must fit the field: one of a
  choice's options (in any case), a number, a date. By default a field
  that already has a value is left alone.
- **Change requester on the ticket.** Agents who work a ticket can change
  its requester from the requester strip, to fix one a rule got wrong. A
  ticket with no requester gets an **Add requester** button in its place.
- When a rule can't do something (no usable address, a value that doesn't
  fit its field), the ticket shows one line saying why, for agents only.
- Claude can draft rules with all of these, through the Claude connector
  (hd_draft_automation) and Claude in the desk. Drafts are saved switched
  off and unpublished, as before, and are checked as Desk settings checks a
  rule. hd_list_automations describes the new conditions and actions in
  plain words.

### Changed
- **The requester changes only when a ticket is created or the requester
  writes.** A rule that changes the requester can't be saved for "A ticket
  is updated" or the SLA events: those would read the opening message
  again after every change and undo an agent's correction.
- **An agent's change wins.** Once an agent changes or adds a ticket's
  requester by hand, no automation changes that ticket's requester again;
  the ticket notes it once if a rule tries.
- **Free email domains can't be a whole-domain sender.** "Only for messages
  from" refuses entries such as @gmail.com, @outlook.com or @yahoo.com,
  where anyone can have an address. An exact address there is fine.
- **Acknowledgements are limited.** When a rule takes the requester from
  the message, the "request received" email to that address is sent at
  most 5 times a day per address and 60 times an hour per rule. Past
  that the requester still changes, the acknowledgement is held and the
  ticket says so.
- Every requester change, by a rule or by hand, is one agents-only line on
  the ticket ("changed the requester from A to B") and is recorded in the
  audit log (Changed a ticket's requester). The previous requester is
  dropped from the ticket unless kept as a CC. The new requester is no
  longer a CC, and a customer-portal contact who is no longer the requester
  stops seeing the ticket. Values a rule copies are audited too.
- Closed tickets and tickets on legal hold take a requester change like
  any other field edit.
- A rule that would set a requester or a field value the ticket already
  has does nothing, so "A ticket is updated" rules still settle. Every rule
  in a run reads the same triggering message, with its real sender, even
  after an earlier rule changed the requester.
- A rule naming a person who can no longer be a requester (their account
  is gone or can't use Get help, or outside senders were switched off), or
  a custom field that was deleted, follows the 1.20.30 rules: the save
  drops it and says so, or is refused when it was all the rule did.
- A rule, or a draft from Claude, copies only into custom fields of its
  desk department's teams, or fields of all teams. Publishing a draft is
  checked the same way.

### Security
- **The display name never picks an address.** Inbound email now reads
  From, To and Cc the way mail clients do: in `"ceo@company.com"
  <attacker@example.com>` the address is the one in angle brackets. Before,
  the first address in the value won, so a display name could pose as
  another sender.
- **A DMARC pass must be for the From domain.** A DMARC pass in a
  forwarding server's Authentication-Results header now counts only when
  it names header.from and that aligns with the From address's domain.
  This tightens the sender check behind trusted senders (1.20.25) and
  behind "Change the requester from the message". Mail whose provider
  reports its own verdict (SendGrid, Postmark, Mailgun, the generic JSON's
  fields, Microsoft 365 mailboxes) is unchanged. If a trusted sender's mail
  stops being treated as trusted after the upgrade, check that its
  forwarding server writes header.from in Authentication-Results.
- "Change the requester from the message" acts only on an email whose
  sender passed that check. An address trusted without SPF or DKIM results
  ("Trust sender addresses without SPF or DKIM results") still opens
  tickets as before, but doesn't count. Neither do imported messages.

### Upgrading
Nothing to run. On start, new columns record whether each incoming email's
sender passed the sender check, when an agent last set a ticket's requester
by hand, and when an acknowledgement was held. Email from before the
upgrade has no record of its check, so "Change the requester from the
message" never acts on it; every other condition and action does. The new
regular-expression engine, re2js (MIT), is a JavaScript package with no
native code, so every image architecture builds as before. Existing rules
work unchanged.

## [1.20.32] - 2026-11-18

No workspace email sent through Microsoft 365 is dropped for going too fast.

### Added
- **An outbox for email through Microsoft 365.** Every workspace email that
  goes through Microsoft 365 is now queued first and sent at about 25 a
  minute, spread over each minute, under Exchange Online's limit of about
  30 messages a minute per mailbox. That covers notifications, digests,
  reminders, announcements, subscriptions, directory reports and exports,
  newsletters and helpdesk mail. Before, only newsletters were paced; other
  email could be lost when Microsoft asked the mailbox to slow down.
- **Urgent mail goes first.** Portal sign-in links and helpdesk replies to
  requesters are sent before ordinary notifications, which are sent before
  digests, announcements, reminders and newsletters. When there is room,
  a message goes out within seconds of being queued.
- **A daily limit that waits instead of bouncing.** The outbox counts
  recipients over the last 24 hours and stops ordinary mail at 9,500, under
  Microsoft's 10,000 a day. Mail over that waits in the outbox until there
  is room. Urgent mail may use the rest.
- **Outbox under Settings, Notifications, Email** (while Microsoft 365 is
  chosen): how many messages are waiting, how many went out in the last
  hour, today's recipients against the daily limit, whether sending is
  paused, why, and until when. It lists the messages still waiting, each
  with Discard, and **Discard all waiting**. It also lists the messages that
  failed or may not have gone out, with Retry and Discard. Retry, Discard,
  Discard all waiting and Try now are recorded in the audit log.
- **Helpdesk replies show when their email didn't go out.** A reply is
  accepted at once. If its email later fails or may not have arrived, the
  message in the ticket says so, with Send again.
- Administrators get one notification when sending is paused by a problem
  every message would hit, and one per burst of failed messages. System
  diagnostics shows an Email outbox row.

### Changed
- When Microsoft asks the mailbox to slow down, the message stays queued and
  all sending pauses for at least a minute, or as long as Microsoft asks.
  Newsletters share the same limit, so together they stay under it.
- If Microsoft doesn't answer after a message was sent, the message is
  marked "May have gone out" and is never sent again on its own. Check the
  sending mailbox's Sent Items, then Retry or Discard it.
- A problem every message would hit (the app can't sign in or isn't allowed
  to send, the mailbox is missing) pauses sending with Microsoft's reason
  instead of failing each message. Sending resumes when the settings are
  saved or Check connection passes, or by itself after 10 minutes.
- A message Microsoft refuses on its own (too large, a bad recipient) is
  marked failed, with Microsoft's reason. So is a message refused again
after
  other mail went out, or one refused five times, so a single message can't
  hold up the rest.
- Changing the sending mailbox no longer strands mail already waiting: each
  message goes out from the mailbox set at the time it is sent, under the
  same sender name.
- An email to more than 500 recipients is refused straight away instead of
  waiting. One with no valid address shows as failed in the Outbox.
- Messages are stored encrypted until they are sent, because they can hold
  sign-in links. A sent message's content is deleted straight away; who it
  went to and when is kept for 30 days. A failed message keeps its content
  until it is retried or discarded, for up to 30 days.
- Switching from Microsoft 365 to SMTP while messages are still waiting now
  asks first and says how many. After the switch they go out by SMTP from
  the SMTP From address. To drop them instead, discard them under Outbox
  first.
- SMTP sending is unchanged: messages go out at once, as before. Send test
  email, the email template test, a newsletter's test send and the
  helpdesk's test messages still send at once and show Microsoft's answer
  straight away.

### Upgrading
Nothing to run. On start, a migration creates the outbox tables
automatically. Nothing changes for workspaces that send by SMTP.

## [1.20.31] - 2026-11-18

Send the workspace's email through Microsoft 365.

### Added
- **Email through Microsoft 365.** Under Settings, Notifications, Email,
  choose "Send email with: Microsoft 365" and enter the sending mailbox's
  email address (and its sign-in name if different) and the app
  registration. Mail goes out through Microsoft Graph, and a copy lands in
  the mailbox's Sent Items, so use a dedicated mailbox. Available in every
  edition.
- **Set up with Microsoft** (Enterprise): the first run creates the
  "CompassDocs Workspace Mail" app with only Mail.Send, grants consent and
  makes a client secret. Later runs give that same app a new secret, change
  nothing else and remove the secret made before. It never reuses another
  app found by its name.
- **Lock it to one mailbox.** The page shows the Exchange Online PowerShell
  that limits the app to the sending mailbox, ready to copy.
- **Check connection** signs in and confirms the app may send as the mailbox
  without sending anything, and warns if it can also send as other
  mailboxes.
- **Newsletters through Microsoft 365** go out in the background at about 25
  a minute, with progress, the reason for each failure and a way to retry
  the ones that failed.
- System diagnostics shows Microsoft 365 email by its last check and warns
  30 days before a client secret made by Set up with Microsoft expires.

### Changed
- Switching to Microsoft 365 first says what changes: the From address,
  helpdesk send-from addresses and the attachment size limit. Both SMTP and
  Microsoft 365 settings are kept when you switch.
- Through Microsoft 365, helpdesk replies go out from the sending mailbox
  under the help address's name, and answers still come back to the help
  address. Send-from addresses are used only with SMTP; the desk's own
  Microsoft 365 mailbox connection still sends as each help mailbox.
- One email through Microsoft 365 can be at most about 2.9 MB with its
  attachments. Larger scheduled exports and newsletters are refused with a
  clear message.
- Changing the sending mailbox needs the client secret again.
- Opening the admin page no longer contacts Microsoft; Run checks or Check
  connection does.
- Messages that said SMTP isn't configured now say email isn't set up.
- The audit log records changing how email is sent, saving or checking
  Microsoft 365 settings, replacing its secret, a one-click setup that did
  not finish, and test emails.

### Fixed
- A backup restores again when it was made by a newer pg_dump (17 or
  later) than the database server: the newer client's session settings,
  such as transaction_timeout, no longer stop the restore.

### Upgrading
Nothing changes until an administrator chooses Microsoft 365: existing
workspaces keep sending through SMTP. Two new tables for newsletter delivery
are created on start.

## [1.20.30] - 2026-11-18

Settings that name something deleted save again.

### Fixed
- **Customer portal:** after a request type offered in the portal was
  deleted, every "Save portal settings" failed with "One of the request
  types no longer exists. Reload the page." and reloading did not help.
  Deleting a request type now removes it from the portal's settings, and the
  settings save again.
- **Customer portal:** deleting a team chosen for a request type no longer
  breaks saving. The type stays offered and its requests go to its own team.
- **Help centre:** deleting a space chosen for the help centre no longer
  breaks saving ("One of the spaces no longer exists"). The space and its
  categories leave the help centre's settings.
- **Checklists:** a checklist that named a request type or owner team that
  was later deleted no longer refuses every save, including publishing
  changes Claude drafted. The deleted entry is dropped.
- **Automations:** a rule that named a team or request type that was later
  deleted no longer refuses every save ("Unknown team."). A deleted entry
  next to others is dropped. If it was the only team or request type the
  rule checks for, the save explains how to fix it instead of turning the
  rule into "any team". If the rule moved tickets to a deleted team, the
  move is dropped and the save says so. The rules editor shows deleted
  entries so they can be removed.
- Deleting a request type, team or space records in the audit log what it
  removed from these settings.

### Upgrading
Stale portal entries are cleaned up automatically on the next read or save
of the portal settings. Nothing to run.

## [1.20.29] - 2026-11-18

A custom domain that can't lock you out, and Azure VMs that come back after
a reboot.

### Added
- **Saving a custom domain checks it first.** CompassDocs looks the name up
  and asks itself for a one-time proof through it. If the name doesn't reach
  this server, nothing switches: the domain waits under the field with a
  plain reason, such as "docs.example.com doesn't exist in DNS yet (no
  record found)", "it points at 1.2.3.4", "Couldn't reach it on port 80" or
  "Cloudflare's proxy is on for this name".
- **A waiting domain goes live on its own.** It is checked again every 5
  minutes for 24 hours and switches when it passes, with a bell notice to
  administrators. **Check again** runs the check now. **Use it anyway**
  switches without the check after a warning, for setups the check can't
  see.
- **HTTPS is confirmed after the switch.** For two minutes CompassDocs waits
  for the new domain's certificate. If HTTPS never answers (port 443 closed,
  or Let's Encrypt refused), the previous address is put back and the domain
  waits again with the reason.
- **Fallback addresses.** Once a custom domain is live, the address you
  saved it from and any in COMPASSDOCS_FALLBACK_HOSTS keep working over
  HTTPS, listed under **Also reachable at**. The Azure template sets its
  cloudapp.azure.com address there. Links in email always use the custom
  domain.
- The audit log records each failed check, each domain applied, rolled back
  or switched on without its check, and each fallback removed.

### Changed
- The setup wizard uses the same check and opens the new domain over HTTPS
  once it is live.
- Plain HTTP on any other name, an IP address included, now redirects to the
  custom domain over HTTPS.
- A certificate pasted for a waiting domain waits with it and replaces the
  live certificate only when that domain goes live.
- Removing a fallback address asks first, and the address you are using
  can't be removed.

### Fixed
- Saving a domain before its DNS was visible no longer takes away the
  address you were using.
- **Azure one-click VMs start again after a reboot.** The data disk's
  /etc/fstab line now uses UUID=, and Docker waits for the disk. Re-running
  the installer as root repairs VMs deployed earlier; the Azure docs have
  the manual steps too.
- The admin email for certificates accepts a plain email address only.

## [1.20.28] - 2026-11-18

A tidier ticket: newest first, changes as one line, files with their email.

### Added
- **Newest first, reply box on top.** A ticket opens with the reply box at
  the top, then the newest messages. The newest requester message and the
  newest reply stay open, with everything since; older history folds into
  "Show N earlier messages".
- **Order, per agent.** The Order control above the conversation switches
  between Newest first and Oldest first (the reply box at the bottom,
  nothing folded). Your choice follows you to other devices.
- **Attached emails come in.** An email attached to a client's email (.eml,
  or Outlook's .msg) is added to the ticket as a file to download. Microsoft
  365 mailboxes add attached messages as .eml files; an attached email with
  no name is named after its subject.

### Changed
- **Changes are one line, not a note.** A change to a ticket's priority,
  owner, team, category, sub-category, custom fields, subject, language or
  event reads as one muted line with an icon, like the status and CC lines.
  An automation's change names the rule, with a robot icon. Earlier changes
  are shown the same way after the upgrade. Notes people write, and an
  automation's own notes, stay notes.
- **Files are a list under their email:** type, name, size and Download for
  each, with the number of files and their total size, as wide as the email
  above it.
- **Pictures that are part of an email** (signature logos, pasted
  screenshots, pictures from the earlier emails in a reply) show inside the
  email and are no longer listed as files. Switch the email to Plain text,
  or print it, to list them.
- **Printing a ticket** still shows the whole conversation, oldest first.

### Fixed
- **Settings, Agents on a phone:** no more blank space above each person,
  and the role is no longer cut off.
- **Emails with an attached email** no longer say the file type isn't
  allowed.

## [1.20.27] - 2026-11-17

A polished, hardened desk: security fixes from a full audit, one-click SCIM
provisioning, and a look over every desk page.

### Security
- **SSO only now refuses password sign-in**, except for break-glass
  administrator accounts you list in Settings, Single sign-on. Each
  break-glass sign-in is audited, and those accounts must use two-step
  sign-in. On upgrade, a workspace with SSO only already on gets its local
  administrators listed so nobody is locked out.
  COMPASSDOCS_SSO_ONLY_DISABLED=1 is an emergency switch. Remove local
  passwords clears the passwords of everyone SSO covers; administrators keep
  theirs.
- **Require two-step sign-in** (Settings, Sign-in security): off by default;
  choose administrators, administrators and desk agents, or everyone. People
  it covers set up an authenticator at their next password sign-in. Duo and
  SSO sign-ins already count.
- **Sign-in throttling per account**, whatever the address, so guesses
  spread over many addresses are slowed. An address the owner has signed in
  from is slowed, never shut out. Password checks are hashed a few at a time
  so a flood can't stall the server.
- **Passwords:** 12 characters minimum for new and changed passwords, and
  stronger hashing; existing passwords are upgraded at their next sign-in.
  Temporary passwords expire after 72 hours, and a password change owed
  blocks the API too.
- **Sessions** end 30 days after they began (adjustable), whatever their
  activity.
- **Tokens and app connections:** a password reset or change revokes the
  account's API tokens and app connections. New API tokens expire (30, 90 or
  365 days). Claude connector access lasts 90 days and needs permission to
  create tokens. Administrators can see and revoke every account's tokens
  and connections under Sign-in security. The consent page is protected
  against cross-site approval.
- **Links in mail come only from your workspace address** (your custom
  domain, or COMPASSDOCS_BASE_URL), never from the request. Without one,
  mail links are relative and the customer portal sends no sign-in links;
  the desk and Setup say so.
- **Backups include attachments**, encrypted, as a set with the database.
  The app never deletes off-site copies, and downloads are audited. A
  restore keeps audit entries newer than the backup.
- **Security settings keep enforcing after a licence lapses:** SSO only, Duo
  and SCIM deactivation stay on, new accounts aren't created, and only
  relaxing changes are allowed.
- **Also:** a one-time setup token for a new install (printed in the server
  log), SAML replay protection on the signed assertion, spreadsheet-formula
  protection in every CSV export, the audit log mirrored to the server log,
  limits on the Claude connector endpoint, pinned outbound requests, desk
  attachments not kept in the browser cache, capped request bodies, and HSTS
  for a year.
- **Merging tickets from different requesters** now warns, naming both, that
  each will see the other's conversation.
- **Next.js 16.4.6** (GHSA-mfr8-8qww-v76h; CompassDocs doesn't use the
  affected feature).

### Added
- **Set up provisioning with Microsoft** on the SCIM card: finds or makes
  the provisioning app in Entra, fills in the Tenant URL and a new token,
  and checks the connection. One-click sign-on setups now create an app
  Entra can provision too.

### Changed
- **Desk polish from a screenshot review of every desk page,** in light,
  dark and on a phone:
  - **Phone:** 16 px gutters; the ticket's actions wrap so Solve is always
    reachable; Request types shows the list or the editor; search folds into
    an icon; bigger touch targets; no zoom when typing in the reply box;
    tabs and tables show when there's more to scroll.
  - **Ticket:** status, priority, team and owner come first in the side
    column.
  - **Dark mode:** info strips and accent text read properly, and selected
    chips match.
  - **Consistency:** page actions stay top-right; switches sit at the card's
    edge; tables share one header style; the settings menu follows the page;
    the bell's count no longer covers the bell.
  - **Setup** only ticks steps that are really done, and asks for the
    workspace address.
  - **Teams and request types** pick their icon from tiles.

### Fixed
- **Automations:** Review straight after Save draft opened the draft as it
  was before the save, and Publish was then refused as if Claude had saved a
  newer one.
- **The dashboard on a phone** no longer scrolls sideways a few pixels.

## [1.20.26] - 2026-11-17

Microsoft 365 mail with attachments comes in again.

### Fixed
- **Emails with attachments or signature pictures were held back** by the
  Microsoft 365 mailbox connection since 1.20.8, waiting with "Microsoft 365
  refused to read a message's attachments (error 400, BadRequest)". The desk
  asked Microsoft for a field the attachment list doesn't have, so Microsoft
  refused the whole list. Waiting messages are taken in at the next check,
  or press Try all waiting now.
- **An attachment problem never holds an email back for long:** after two
  tries the email is taken in without the files it couldn't read, and the
  ticket names them.
- **A message Microsoft refused** now says so on its Last messages line,
  instead of "Microsoft didn't answer in time".
- **Messages dropped before 1.20.25** can be taken in anyway too.

## [1.20.25] - 2026-11-16

Microsoft 365 mail: see why, and take it in anyway.

### Added
- **Every Last messages line says why.** A dropped or waiting message names
  its reason in words: which header made it automatic mail, the ticket an
  "already taken in" copy went to, a colleague whose account can't use Get
  help, a sender over the limit with the next try, or Microsoft's own error
  code. Where a setting would change it, the line links there.
- **Take in anyway** on a dropped message, for whoever manages email
  settings: it reads the message again and skips only the rule that dropped
  it. Loops and blocked contacts are never taken in; a duplicate offers its
  ticket instead. Each one is in the audit log.
- **Try now** on a waiting message, and **Try all waiting now** on the
  mailbox.
- **Trusted senders** (Desk settings, Email, Who can write in): addresses or
  domains, such as a docketing system or a scanner, whose mail is never
  dropped as automatic mail and isn't held to the per-sender limit. They
  must still pass the sender check.
- **The per-sender limit can be set**, from 5 to 200 messages in 10 minutes
  (20 by default).

### Changed
- **A colleague whose account can't use Get help** is no longer dropped
  while mail from outside the workspace is accepted: their mail becomes a
  ticket from an outside sender, with a note saying why.
- **A message Microsoft refuses to read** while the mailbox otherwise reads
  is given up after two tries and shown with Microsoft's error, instead of
  waiting for up to a week.

## [1.20.24] - 2026-11-16

Upcoming events in the desk's top bar.

### Added
- **The next event in the top bar.** A pill next to Claude shows the next
  timed event that hasn't ended in the next 14 days: Now while it runs, then
  its time, Tomorrow, a weekday or a date. All-day events are never in the
  pill; it's hidden when nothing timed is coming up and shrinks on narrow
  windows.
- **Every upcoming event, one click away.** The pill opens a list grouped by
  day: all-day events first (with Day 2 of 5 on longer ones), then timed
  events in order, and "Today: N all-day events" at the top when there are
  any. An event opens that day in the Calendar for all teams, without
  changing your saved Calendar view.
- **Today's count on the Calendar icon.** The rail shows how many of today's
  timed events haven't ended, in your time zone; it drops as each one ends,
  with no reload, and is hidden at 0. All-day and past events never count.

### Changed
- **The Calendar page follows a link** to a day or team while it is already
  open.

## [1.20.23] - 2026-11-16

Desk departments.

### Added
- **Desk departments.** Group teams into desk departments such as IT, HR and
  Facilities. A desk department holds teams and their macros, canned
  responses, checklists, request types, workflows and automations; recurring
  tickets follow their team. A team is in exactly one desk department, and
  an agent is in every desk department one of their teams is in.
- **Agents see their own departments' content**, plus items in All
  departments, everywhere they use it: the reply box, macros, checklists,
  Start a workflow, New ticket, Claude in the desk and the Claude connector.
  Anyone who sees every team's tickets sees every department's content.
  Queues don't change.
- **Automations per department.** A ticket runs its team's desk department's
  rules plus All departments' rules.
- **Desk settings, Teams, Desk departments:** create, rename and delete desk
  departments and move teams. A team move lists what changes first and asks
  to confirm; the team's own macros and canned responses go with it.
- **Manage a desk department**, a new capability (Manager by default):
  manage every kind of content in your own teams' desk departments. Feature
  capabilities now work only in your own teams' desk departments; items in
  All departments are admin-only.
- **A Desk department field** on every content editor, with a filter when
  you see more than one.

### Changed
- **On upgrade** every team and item goes into one desk department, General,
  so nothing changes until an admin splits it up. Customised Manager roles
  get the new capability only if they already manage macros, automations,
  request types, workflows and team members.
- **Nothing points across desk departments:** a workflow's request type, a
  checklist's request types and workflow checklists, an automation's macro
  and a recurring ticket's request type must be in the same desk department
  or All departments. A move that would break this is refused with a list.
- **API v1 /me** reports the desk departments the token's teams are in.
- **README:** Enterprise is $499.99 a year with unlimited users and 3
  helpdesk agents included; extra agents are $125 a year each.

## [1.20.22] - 2026-11-16

Claude in the desk suggests starting a workflow.

### Added
- **Workflow suggestions from Claude.** Ask Claude about a ticket and it can
  suggest a request type's workflow for it, with the answers it took from
  the conversation. It only suggests types the agent could start for that
  requester (the same rule as Start a workflow), never one already running
  on or opened from the ticket, and at most one per question.
- **The card** shows the request type, the workflow and its version, whether
  it runs on this ticket or on a new request, Claude's reason, the proposed
  answers, answers it left out and why, and questions still to answer.
  Person answers are marked **Check this person**.
- **Review and start** opens the Start a workflow dialog with Claude's
  answers filled in, all editable; nothing starts until the agent starts it.
  **Dismiss** closes the card. A card starts at most once, shows **In
  review** in the agent's other tabs, and shows **Out of date** when the
  requester changed or the workflow already started.
- **Attribution.** The note and audit entry for a start from a card read "·
  suggested by Claude".

### Changed
- **Claude's tools follow the agent.** The workflow tools are offered only
  with a ticket open, to agents who can start a workflow in its team, while
  **Suggest ticket changes** is on.
- **Person answers from Claude** match one active account by exact full
  name, or by email only where the agent can see emails; numbers and
  usernames are never taken as a person.
- **Erasing a person's data** now locks the affected tickets before removing
  their Claude cards.

## [1.20.21] - 2026-11-16

Agents start a workflow from the desk.

### Added
- **Start a workflow on a ticket.** The ticket's … menu has **Start a
  workflow…**. Pick a request type that runs a published workflow and fill
  in its form, with the same questions and checks as Get help, prefilled
  from the requester's directory entry. The dialog says up front where the
  workflow will run.
- **On this ticket or on a new request.** A ticket with no request type yet
  becomes that request and its workflow runs on it, with progress in the
  Workflow and Request details cards. A ticket that is already a request
  opens a new request for the same requester, and an internal note on each
  links to the other.
- **New ticket, Request type.** The desk's New ticket form has an optional
  request type; choosing one shows its form and the workflow starts when the
  ticket is created.
- **New capability, Start a workflow.** On by default for Agent, Team lead
  and Manager; admins always have it, Newbies don't. Desks with a customised
  role matrix get it on columns that can see a queue and send replies.
- **Audit and notes.** Each start writes "Workflow started by Sam Lee" with
  the workflow and its version, and an audit entry.

### Changed
- **Only types the requester could choose are offered:** types open to
  everyone or to a group they belong to, for an active account that can use
  Get help. A customer-portal contact is offered the portal's own types, and
  the new request stays in their portal.
- **A new request goes to its type's team** only when you can open tickets
  there.
- **POST /api/helpdesk/tickets** now refuses a request type that starts a
  workflow unless the agent has Start a workflow (403) and the requester
  could choose that type (400).
- **Directory values hidden from you are never prefilled** into a form you
  fill in for someone else.

### Testing
- **COMPASSDOCS_TEST_REQUEST_LIMIT_SCALE** (testing only) multiplies the
  new-request limits for the e2e rig, so full runs stop hitting 429s. Never
  set it in production.

## [1.20.20] - 2026-11-15

One agent writes a ticket's reply at a time.

### Added
- **Reply lock.** The first agent to start a reply holds the ticket's reply:
  typing, pasting, or inserting a macro, canned response, article, Claude
  draft or file takes it. Everyone else sees the reply box read-only with
  the holder's avatar and "Sam Lee is replying"; hovering the avatar shows
  "Sam Lee · replying since 10:42". The same avatar shows on the ticket's
  row in the queue and in the ticket header. Internal notes are never
  locked, so anyone can still add one.
- **The lock lets go by itself** when the holder sends, empties the box,
  presses **Let go**, closes the ticket, or doesn't touch the reply for the
  idle time (2 minutes by default). A lock is never held more than 60
  minutes without a send, and each agent holds at most 3; a fourth releases
  their oldest.
- **Take over and Release.** Managers and admins, and team leads in the
  teams they lead, can take over a reply after confirming; the person
  writing sees "Priya took over this reply. Your text is kept as a draft."
  with **Copy my text**. They can also release a lock, and admins can
  release all of one person's locks from Desk settings, Reply lock.
  Take-overs and releases are in the audit log.
- **Works with the pop-out and live updates.** The lock moves with a reply
  into its own window and back, and others see a lock appear or clear within
  a couple of seconds.
- **Desk settings, Reply lock:** on or off, the idle time (1 to 15 minutes),
  and the replies being written now.

### Changed
- **A reply from anyone but the holder is refused** on every path: the desk,
  API v1, macros, Claude, incident updates and review approval. An agent's
  reply by email while someone else holds the lock is kept as an internal
  note, so nothing is lost. Automations an agent's own action sets off meet
  the lock as that agent; system automations, requesters and imports are not
  affected.
- **Approving a held newbie reply** warns if someone else has replied since
  it was written.

### Upgrading
- **Nothing to run.** Reply locks start **off** on existing desks (switch
  them on in Desk settings, Reply lock) and on for brand-new ones. A new
  capability, "Take over a reply", is on for Team lead and Manager. New
  tables and columns are added on start.

## [1.20.19] - 2026-11-15

The queue updates live.

### Added
- **The queue updates live.** New and changed tickets show in the queue
  within a couple of seconds, without a reload (before, the list refreshed
  once a minute). A new ticket slides in at its place and is briefly
  highlighted; one that is solved, reassigned or filtered out slides out;
  one that changes place moves there. Your place is kept: if you have
  scrolled, are selecting rows, or have a ticket open in the split view,
  nothing moves under you, and tickets arriving above show a "1 new ticket
  ↑" pill. With reduced motion the list updates without animation.
- **Live counts.** My open, Unassigned, All open, Overdue, In a workflow,
  Waiting, Solved this week, Reviews, saved views and team counts change
  with the same signal, with a brief roll and pulse.

### Security
- **You only hear about tickets you can see.** The live signal carries no
  ticket content and is limited to your teams and tickets you own; a
  signed-out session or a removed agent stops receiving it within a minute.

### Upgrading
- **Nothing to run.** Small triggers on tickets are added on start. Each
  server process keeps one extra database connection to listen for changes;
  it checks itself every 45 seconds and the desk falls back to polling if it
  stops working.
- **Connection poolers.** A pooler in transaction mode (such as pgbouncer)
  can't deliver the change notices, so the desk polls every 30 seconds
  instead and logs why. Set `DATABASE_LISTEN_URL` to a direct or
  session-mode connection to get live updates through a pooler.
- **Proxies** should not buffer `/api/helpdesk/live` and should allow idle
  connections of more than 25 seconds. After a deploy every desk tab reloads
  its list once, spread out over a few seconds.

## [1.20.18] - 2026-11-15

Pop out the reply.

### Added
- **Pop out the reply into its own window.** The **Pop out** button at the
  top right of the reply box, or Shift+O, opens the reply in a window of its
  own, so you can keep working in the desk. What you have typed, Reply or
  Internal note, attached files and a picked macro go with it. The ticket
  shows "Replying in another window" with **Show window** and **Bring
  back**. Send from the window and it closes and the ticket refreshes; close
  it without sending and the reply comes back to the ticket. One window per
  ticket; several tickets at once work. Not shown on phones.
- **Everything works in the window.** It shows the ticket's number, subject,
  requester, who else is viewing or replying, CCs and the latest messages.
  Macros, canned responses, articles, attachments, Send with a status, the
  solve questions, newbie review and the "replied while you were typing"
  warning all work there.

### Security
- **A reply is never sent twice.** Each send carries a one-time key the
  server checks; **Bring back** waits while a send is on its way, and a
  window closed mid-send is checked before its text comes back.
- **Only one window can send.** A pop-out whose reply was taken back in the
  desk turns read-only; if a pop-out stops answering, the desk asks before
  taking the reply back.
- **Desk drafts belong to each agent** and are cleared when you sign out,
  which also closes your pop-outs. A pop-out refuses to send if someone else
  has signed in.
- **Desk pages send `Cross-Origin-Opener-Policy: same-origin`,** and links
  in messages to other sites open in a new tab.

### Upgrading
- **Nothing to run.** A small table (`hd_message_send_ids`) is added on
  start. Unsent desk drafts from earlier versions are kept for the first agent who
  opens the desk in that browser.

## [1.20.17] - 2026-11-15

A server that starts alongside busy instances, and emails shown the same
whether or not the desk was just started.

### Fixed
- **A failed start no longer leaves the server failing every request.** If
  the database was briefly unreachable while the server started, or its
  start-up check lost a lock conflict to another instance, the server used
  to keep that error and fail every request until it was restarted. The next
  request now tries again.
- **Starting an instance while another removes several people at once no
  longer conflicts.** The start-up check that gives every account its
  workspace role skips accounts being deleted at that moment instead of
  waiting on them, so neither the start nor the removal fails.
- **Formatted emails get their full time to display.** Each email has 3
  seconds to be made safe for viewing. The first email after the server
  started (or after a slow one) also had to wait for the safety checker to
  load, about a second of its 3, so the same email could show or be
  refused depending on timing. The 3 seconds now start once the checker is
  ready.

### Changed
- **The integration test suite runs reliably in parallel.** Test files
  that change workspace-wide settings (help addresses, Microsoft 365 mail,
  compliance defaults) no longer run alongside the files that depend on
  them, and the timing-based tests check measured work instead of the
  clock. No change for anyone running CompassDocs.

### Upgrading
- **Nothing to run.**

## [1.20.16] - 2026-11-15

Claude drafts categories, automations and recurring tickets.

### Added
- **Claude drafts automation rules.** Through the Claude connector
  (`hd_list_automations`, `hd_draft_automation`) or a draft card in Claude
  in the desk, Claude can write a new rule or propose changes to an existing
  one. A new rule is saved switched off; proposed changes wait beside the
  live rule, which keeps running unchanged.
- **Claude drafts recurring tickets.** `hd_list_recurring` and
  `hd_draft_recurring` work the same way: a new schedule is saved paused and
  opens nothing; changes wait beside the live schedule.
- **Claude drafts changes to the category list.** `hd_list_categories` and
  `hd_draft_categories` propose new categories and sub-categories and
  renames. Claude never deletes or merges. Pickers, rules and the API keep
  using the live list until the changes are published; publishing a rename
  updates tickets, request types, rules and saved views, as a rename on the
  settings page does.
- **Review before anything changes.** Drafts show on the Categories,
  Automations and Recurring tickets tabs as "Draft from Claude" or "Changes
  from Claude", with **Publish**, **Save draft** and **Discard**. A rule's
  review shows "What this rule will do": every trigger, condition and
  action, including who is assigned or notified and which macro reply is
  sent.

### Changed
- **Rules assign and notify desk agents only.** "Assign to" and "notify one
  person" must be active desk agents, on the settings page and through
  Claude.
- **The automation editor shows every action.** An assignee picker, a named
  person under Notify, and a shared macro by name even when you can't manage
  it.

### Fixed
- **No more gaps on the Desk settings overview.** The group cards now stack
  in columns, so a short card no longer leaves empty space under it.

### Security
- **Publishing is explicit and checks what you reviewed.** A draft is
  published only from its review, and only if it is the draft you looked at,
  the live rule or schedule hasn't been edited since Claude drafted it, and
  the categories it renames still have the names you saw. Category renames
  and rule edits no longer race each other.

### Upgrading
- **Nothing to run.** New columns on automations and recurring tickets and a
  category draft table are added on start; every existing rule and schedule
  stays published and unchanged. Draft tools need the connector's "notes"
  level or above; in Claude in the desk they follow the "Draft replies and
  internal notes" switch, and only for people who can manage that setting.
- **Rules that assign or notify someone who isn't a desk agent keep
  running,** but must be changed to a desk agent before they can be saved
  again.

## [1.20.15] - 2026-11-15

Claude works with macros.

### Added
- **Claude applies macros through the connector.** `hd_list_macros` lists
  the macros you can use, with what each one does in plain words, and
  `hd_apply_macro` applies one as you, with every check the desk makes. The
  connector never sends a reply: a macro's reply is saved as a draft for an
  agent to send, and its status change is not made, so a "reply and solve"
  macro never solves a ticket whose requester has heard nothing.
- **Claude suggests macros in the desk.** Claude in the desk can suggest a
  macro for the open ticket. The card names the ticket, lists what the macro
  will do and shows the whole reply; **Apply** runs it through the desk's
  own rules, exactly as if you had applied it. A macro that solves is
  applied only with its ticket open.
- **Start a reply draft from a canned response.** `hd_draft_reply` takes
  `canned_id`.
- **"Applied a macro" in the audit log** for macros applied through Claude.

### Security
- **A macro suggestion is used once, and only as shown.** Apply refuses if
  the macro or the ticket changed since Claude suggested it ("The macro
  changed since Claude suggested it. Ask again."), and a card can't be
  applied twice.

### Upgrading
- **Nothing to run, and no schema change.** The connector's macro tools need
  the "Also update tickets" level to apply and are read-only below it; in
  Claude in the desk, macro suggestions follow the "Suggest ticket changes"
  switch.

## [1.20.14] - 2026-11-15

Claude works with checklists.

### Added
- **Claude drafts checklists.** Through the Claude connector
  (`hd_draft_checklist`, `hd_list_checklists`) or in Claude in the desk (a
  draft card with **Save as draft**), Claude can write a new checklist or
  propose changes to an existing one. A draft waits in Desk settings,
  Checklists, marked "Draft from Claude" or "Changes from Claude", until
  someone with checklist rights publishes or discards it. Until then it is
  offered nowhere: not in the picker, not by request types and not by
  workflow tasks.
- **Claude ticks checklist items.** The connector's `hd_update_checklist`
  ticks or unticks items, several at once, and can add a library checklist
  to a ticket. In Claude in the desk, a card lists every item and the agent
  presses **Apply**. Claude acts as the agent, with the desk's own checks,
  and the timeline says "via Claude". It never solves a ticket: required
  items still block solving until they are ticked.
- **Checklist ids in `hd_read_ticket`.** It also lists the checklists that
  can be added to the ticket (`checklist_templates`).

### Changed
- **Publishing a checklist draft is always explicit.** Saving a published
  checklist edits the live copy and keeps any pending draft; only
  **Publish** publishes it, and only the draft the person looked at.

### Security
- **"Via Claude in the desk" is tied to a real card.** A tick, an added
  checklist or a draft is marked as coming from Claude in the desk only when
  it matches a card Claude offered that agent.
- **A batch of ticks is all or nothing.**
- **The Claude connector limits the size of a request.**

### Upgrading
- **Nothing to run.** Two columns are added to checklists on start; every
  existing checklist stays published and unchanged. The connector's tick
  tool needs the "Also update tickets" level and the draft tools need
  "notes" or above; in Claude in the desk they follow the "Suggest ticket
  changes" and "Draft replies and internal notes" switches.

## [1.20.13] - 2026-11-15

Desk settings that are easy to find.

### Added
- **Search desk settings.** A search box at the top of the desk's settings
  menu finds any page or setting by its name or by another word for it:
  "SMTP" or "mailbox" finds Email, "Outlook" finds Microsoft 365 mailboxes,
  "MFA" or "Duo" finds Sign-in and Duo, "SLA" finds Reply targets, "reply
  templates" finds Canned responses. Enter opens the top result, which
  scrolls to the setting and briefly outlines it. People only see results
  for settings they can open.
- **A settings overview.** Desk settings opens on an overview with one card
  per group, listing each page and its tabs.

### Changed
- **Desk settings are grouped.** The menu has nine groups: General, Teams
  and people, Email, Tickets, Automation, Requesters, Integrations, Security
  and data, and You. Related pages are now tabs under one heading: Agents
  and roles (Agents, Skills and languages, Roles), Assignment (Teams, Rules,
  On call), Forms and fields (Request types, Categories, Custom fields,
  Checklists, Before you solve), Reply targets (Targets, Office hours,
  Holidays, Test a due time), Automations (Automations, Recurring tickets),
  Macros and replies (Macros, Canned responses) and Customer portal
  (Settings, Help centre, Customers).
- **CompassDocs settings search matches better.** The admin settings search
  now matches words in any order and lands on the setting with the same
  brief outline.

### Upgrading
- **Nothing to run, and no schema change.** Every desk settings address
  keeps working, so bookmarks and links still open the same page.

## [1.20.12] - 2026-11-15

Scrolling in the desk.

### Fixed
- **The conversation and the side panel scroll on their own.** On a ticket,
  the conversation (messages and the reply box) and the side panel (Event,
  Checklists, Time, Priority, Owner, Due and the rest) each have their own
  scrollbar, and scrolling one never moves the other. The ticket's header
  and requester strip stay where they are. On a phone, and in the split view
  when there is no room for two columns, the ticket still scrolls as one
  page.
- **No scrolling past the end.** The desk could scroll on into empty space
  below the last message, menu or field. Hidden screen-reader labels were
  making the page much taller than the window; every pane now ends at its
  content.
- **No sideways slide.** Some panes could be nudged a little sideways by a
  trackpad or a swipe. They no longer move.
- **Page Down and Space work after a click.** Clicking in a ticket's
  conversation or side panel lets the keyboard scroll it.
- **Menus stay inside the side panel.** Menus such as Priority and Owner
  were cut off at the side panel's edge; a menu now moves back inside the
  area that would clip it, everywhere in the app.

### Upgrading
- **Nothing to run.** Layout changes only.

## [1.20.11] - 2026-11-15

Incoming email shows as it was sent.

### Added
- **Email shows formatted in the conversation.** An incoming email that came
  with an HTML part now shows in the desk conversation as the sender
  formatted it (tables, bold, colours, signatures), with no click. It sits
  on white paper with a thin edge, sized to the email; a very long email
  stops at about 2,400 pixels with "Show the rest".
- **Quoted history folds away.** In a reply, the earlier messages quoted
  under it (Gmail, Outlook, Apple Mail, Thunderbird, Yahoo and others) fold
  under "Show quoted text". A ticket's first email and forwards are never
  folded.
- **Plain text or formatted, per agent.** Each email has a switch between
  "Plain text" and "Formatted". The last choice becomes that agent's
  default; it is also under Settings, Notifications, "Emails in the
  conversation".
- **Pictures on request.** Remote pictures stay hidden until you press "Show
  images" on that email. Pictures sent inside the email always show.

### Changed
- **"View original" is now "Open in a window".** The dialog and its Print
  button are unchanged.

### Security
- **The email runs nothing.** The formatted email is cleaned as before and
  shown in a frame that cannot run script, submit forms or reach the desk;
  links open in a new tab.
- **Pictures, fonts, styles and scripts that another site asks for are
  served without your session.** This stops a picture in an email from
  reaching a desk address with an agent's sign-in by way of a redirect. What
  other sites legitimately embed (the logo in the app's emails, the sign-in
  artwork, newsletter pictures, public help centre files) is public and
  keeps working.
- **Folding quoted text is bounded.** A hostile email cannot make it slow;
  an email that is too complex shows as plain text, and that answer is
  remembered for the message.

### Upgrading
- **Nothing to run, and no schema change.** Every email kept since 1.20.8
  shows formatted. Emails from before 1.20.8 show as text, as before.

## [1.20.10] - 2026-11-14

A fix for long links in messages.

### Fixed
- **A long link no longer runs past its message.** In the desk, a very long
  link (such as the login or tracking links in alert emails) made its link
  chip wider than the message and pushed it over the side panel. Link chips
  and long unbroken words now wrap inside the message, in the desk and
  everywhere else documents and messages are shown.

### Upgrading
- **Nothing to run.** A style change only.

## [1.20.9] - 2026-11-14

Print the original email.

### Added
- **Print from "View original".** The Original email dialog has a Print
  button that opens a print view of that email in a new tab, with a header:
  the ticket's number and subject, who it is from, the ticket's CCs, when it
  arrived, and who printed it and when. Press Ctrl+P or Cmd+P to print or
  save it as a PDF. Pages carry "Ticket #… · Original email" and page
  numbers, and pictures and table rows are not split across pages.
- **Pictures follow the dialog.** Remote pictures print only if you pressed
  "Show images"; pictures sent inside the email always print.
- **The same protection as viewing.** The print view runs no script, the
  email cannot hide or change the printed header, and only agents who can
  see the message can print it.

### Upgrading
- **Nothing to run, and no schema change.** Every original kept since 1.20.8
  can be printed. The email's own To and Cc lines are not kept, so the
  header shows the ticket's CCs instead.

## [1.20.8] - 2026-11-14

See incoming email as it was sent, filter the queue by custom fields, and
export tickets as CSV.

### Added
- **"View original" for incoming email.** Emailed messages on a ticket get
  an envelope button that shows the email as its sender wrote it:
  formatting, signature, and the quoted or forwarded history the text view
  leaves out. Replies from the desk are still sent as plain text. It works
  for mail through the inbound webhook and through Microsoft 365 mailboxes,
  from this version on; earlier messages have no original.
- **It is shown safely.** The email is cleaned on every view and shown in a
  sealed frame that cannot run scripts or reach the desk. Remote pictures
  are hidden until you press "Show images" for that message; pictures sent
  inside the email show straight away. An email too complex to clean in a
  few seconds is not shown, and its text stays in the conversation. Agents
  only, with the same visibility as the message.
- **Filter the queue by custom fields.** The Filter dialog and saved views
  take conditions on custom fields that fit each kind (any of, contains, at
  least, before, is a person, not filled in, and more). Conditions show as
  removable chips. API v1 `GET /tickets` takes `cf.<key>=<condition>`, and
  the Claude connector's `hd_queue` takes `custom_fields`.
- **Export CSV from the queue.** Exports the whole current list (up to
  10,000 tickets) with ticket details, category and sub-category, the event,
  and a column per custom field, for people with "Export tickets" (Managers
  and Admins by default). Each export is written to the audit log.

### Changed
- **API v1 messages carry `has_original_html`.**
- **Turning incoming HTML email into text is faster** and bounded on very
  large or deeply nested mail.
- **Removing an account also deletes the stored originals** of every message
  on the tickets that person was on, since others' replies quote them.
- **The CSV formula guard** (also used by compliance exports) now also
  catches a leading line feed, full-width formula characters, and formula
  characters after leading spaces.

### Upgrading
- **Nothing to run.** One table, `hd_message_html`, is added on start. Saved
  views from 1.20.7 work as before.
- **Dependencies:** `dompurify` is added and `jsdom` moves to the runtime
  dependencies (both were already installed).
- **Rolling back to 1.20.7 is safe,** but 1.20.7 ignores custom field
  conditions in saved views (they then list more tickets) and does not
  delete stored originals when a ticket is anonymised. See the updating
  page.

## [1.20.7] - 2026-11-14

Microsoft 365 mailboxes for desk email: the desk reads your help mailboxes
directly through Microsoft Graph, with no forwarding and no inbound mail
provider in between.

### Added
- **Connect Microsoft 365 help mailboxes.** Desk settings → Email has a new
  Microsoft 365 card. The desk reads each connected mailbox through
  Microsoft Graph: Microsoft tells it when mail arrives, and a timer checks
  as well, which is also how installs Microsoft cannot reach are served.
  Shared mailboxes and user mailboxes work; distribution lists and Microsoft
  365 groups do not, and the page says to use a shared mailbox instead.
- **"Set up automatically with Microsoft".** Sign in once as a tenant admin
  and the desk creates its app registration, with no mail permission at all.
  A form stays for entering an app registration by hand.
- **The app is limited to your help mailboxes.** An Exchange administrator
  runs one block of Exchange Online PowerShell, generated with your real
  IDs, that allows the app those mailboxes and nothing else. "Check access"
  reports what the app can reach, and the page warns for as long as the app
  can read every mailbox in the organisation.
- **Sender checks come from Microsoft.** Exchange's own SPF, DKIM and DMARC
  results decide whether a sender is verified, and every existing rule about
  who may add to a ticket applies unchanged. Each mailbox lists how its last
  messages were read.
- **Send replies through Microsoft 365.** "Send replies from" on a help
  address gains "Through Microsoft 365", which sends as the mailbox so
  replies appear in its Sent Items. If Microsoft refuses, the reply goes out
  by SMTP from the workspace address and the refusal is shown and audited.
- **After a message is taken in** it is marked as read, or moved to a folder
  such as "Processed" (a setting). Meeting invites that arrive this way fill
  in the ticket's event.

### Changed
- **A help address on a connected mailbox carries its reply address even
  when the inbound webhook is off,** and "Send test" on an address that
  sends through Microsoft 365 goes through Microsoft 365.
- **The one-click Microsoft setups only accept a host override for a local
  test rig or one of Microsoft's own national clouds.**

### Upgrading
- **Nothing to run, and nothing changes until you connect a mailbox.** The
  inbound webhook and SMTP work exactly as before. Three tables are added on
  start.
- **For mail to arrive at once,** Microsoft must be able to reach
  `/api/helpdesk/m365/notify/…` on your CompassDocs address over public
  HTTPS. Without that, turn notifications off on the card and the desk reads
  on the timer.
- **Aliases:** unless your tenant has `SendFromAliasEnabled` turned on,
  Exchange rewrites an alias to the mailbox's main address on mail in and
  out, so the desk cannot tell which alias a message was sent to. Use one
  shared mailbox per help address, or turn that setting on.
- **The one-click setup needs the 1.20.7 enterprise image.**

## [1.20.6] - 2026-11-13

Three additions to the desk: a managed list of categories and
sub-categories, custom fields per team, and an event calendar.

### Added
- **Categories and sub-categories, managed by the desk admin.** Desk
  settings → Categories holds one list of ticket categories, each with
  sub-categories: add, rename, reorder, archive, merge and delete. Renaming
  or merging updates the tickets, request types, automations, saved views
  and report filters that use the name.
- **Sub-category on tickets.** It shows in the side panel, the queue filter,
  saved views, reports (with drill-down), the printed ticket, the API
  (`subcategory`, and a new `GET /categories`), webhooks and the Claude
  connector. Before you solve gains "A sub-category".
- **Custom fields.** Desk settings → Custom fields lets an admin create
  fields (short text, long text, pick one, yes / no, date, date and time,
  number, a person), assign each to one or more teams or to all teams, and
  mark each "Agent only" or "Public". Every ticket on those teams shows the
  fields in its side panel; agents fill them in there.
- **Public custom fields show to the requester,** read-only, on their
  request in Get help and in the customer portal. Agent-only fields never
  leave the agent side.
- **Custom field values stay with the ticket when it changes team.** They
  are in the API (`custom_fields`, and a new `GET /custom-fields`), webhooks
  and the Claude connector, and Before you solve can require one.
- **Event calendar.** A ticket can carry an event: start, end or all day,
  place, and how long before the start setup must be ready. Any request type
  can put its requests on the calendar, with a new "Date and time" question
  for the time.
- **Meeting invites by email fill in the event.** An update changes the same
  ticket; a cancellation marks the event cancelled and adds a note, without
  closing the ticket.
- **Setup complete.** A ticket with an event can't be solved or closed, by
  any route, until its setup is marked complete. Solve shows it as a tick
  box in Before you solve.
- **Calendar page:** Day, Week and Month, by team, coloured by team or
  status, with optional layers for due dates and recurring tickets, and a
  list on phones. Print a day sheet with tick boxes, a week or a month.
- **Reminders before setup is due** (a day and an hour before, out of the
  box), plus one if an event starts with setup still open. Each agent
  chooses bell, email or push under "Event reminders".
- **Double-booking warning** when two events share a place and overlap. It
  never blocks.
- **Private calendar feed links** for Outlook, Google Calendar and Apple
  Calendar, per team or for all your teams. A link is shown once and can be
  replaced or revoked.

### Changed
- **A category is picked from the list, no longer typed:** on the ticket, in
  request types, in automations and in the queue filter. A name that is not
  on the list is refused with the allowed values (`code:
  "category_not_listed"`); nothing adds a category by itself.
- **The API can set a ticket's category.** `PATCH /tickets/{number}` now
  takes `category` and `subcategory`; it used to refuse `category`.
- **The time export has a new last column,** "Sub-category".
- **Enterprise image builds can leave the type check to a separate step**
  (`COMPASSDOCS_BUILD_SKIP_TYPECHECK=1`). Unset, builds are unchanged.

### Fixed
- **Pressing Solve several times no longer reopens the Before you solve
  dialog** after you cancel it.
- **The Before you solve dialog's buttons no longer cover the last line
  above them.**

### Upgrading
- **Nothing to run.** Categories already on tickets, request types and
  automations join the list on the first start; spellings that differ only
  by case or spacing become one. No custom field or event exists until you
  add one.
- **Schema:** new tables for categories, custom fields and their values,
  ticket events, event reminders, calendar feed links and calendar
  preferences; new columns `subcategory` on `hd_tickets` and
  `hd_request_types` and `calendar` on `hd_request_types`. All are added on
  start.
- **Rolling back to 1.20.5 is safe:** it ignores the new tables and columns.

## [1.20.5] - 2026-11-13

Three additions: send-from addresses for the desk's email, a Duo approval on
top of sign-in, and "Before you solve" requirements on tickets.

### Added
- **Desk email: send-from addresses.** Desk settings → Email has a second
  list, "Send-from addresses": add as many addresses as your mail provider
  lets you send from, each with an optional From name and its own Send test.
  Editing a help address now has "Send replies from", which picks one of
  them or the workspace address. Replies about that address's tickets go out
  From the pick; the Reply-To stays the help address, so answers still
  thread onto the ticket.
- **A refused send-from address does not hold mail back.** When the mail
  provider refuses an address, the reply goes out from the workspace
  address, the refusal shows on both lists until a test passes, and it is
  written to the audit log.
- **Duo sign-in check (Enterprise, with single sign-on).** Settings → Single
  sign-on has a new card for a Duo Universal Prompt application. Ask for a
  Duo approval after every sign-in (password or SSO), or only when someone
  opens the desk, with a number of hours a desk approval lasts (12 by
  default). Which methods people may use (Duo Push only, say) is set in
  Duo's own policy.
- **Break-glass accounts skip Duo.** Name the accounts that sign in without
  it; each of their sign-ins is written to the audit log.
- **You choose what happens when Duo cannot be reached:** people are stopped
  with a message (the default), or let in with a line in the audit log.
  Being let in covers a real outage only and lasts one hour, then Duo is
  asked for again.
- **Duo cannot lock you out by mistake.** A rule only turns on after you
  pass a Duo approval yourself against the saved details, changing the
  details turns the rules off, and `COMPASSDOCS_DUO_DISABLED=1` on the
  server switches the check off in an emergency.
- **Duo answers on one address.** The approval comes back to your custom
  domain, or without one to the address "Test with my account" ran on.
  People who reach CompassDocs on another address are told which one to
  use.
- **While a rule is on,** changing the Duo settings or your own email
  needs a session that has passed Duo (or a bypass account), and a session
  that still owes the desk its approval cannot create an API token or
  approve the Claude connector.
- **Before you solve.** Desk settings → Before you solve lets an admin say
  what a ticket needs before it can be solved: things on the ticket (an
  owner, a team, a category, a tag, a linked asset, time logged, a reply
  sent) and closing fields of your own, such as a resolution code or a root
  cause. A set applies to every ticket or to chosen teams and request types.
- **One dialog when the agent solves.** Solve, the `e` key, the status menu
  and "Send and set Solved" open a dialog with only what is missing; filling
  it in solves the ticket. Answers show in the ticket's side panel as Solve
  details, and are in the API (`solve_details`), the `ticket.solved` webhook
  and the Claude connector.
- **The same rule for every way of solving.** Macros and the API are refused
  with what is missing (409, `code: "solve_requirements"`), bulk edits skip
  the ticket and say why, and an automation's status change is dropped.

### Changed
- **The audit entry for a refused sender is now
  `helpdesk.send_address.refused`** (it was
  `helpdesk.mailbox.send_from_failed`), and a help address's audit details
  name its `send_address`.
- **API tokens, the Claude connector, SCIM, webhooks, inbound email and the
  customer portal are never asked for Duo.**

### Fixed
- **An email is no longer lost when its help address is removed at the
  same moment it arrives.** The ticket is created without a help address.

### Upgrading
- **Nothing to run.** Help addresses that send from themselves keep doing
  so: each gets a send-from address equal to itself on the first start.
  Solving is unchanged until you add a requirement set, and sign-in is
  unchanged until you set Duo up.
- **Schema:** new tables `hd_send_addresses`, `hd_solve_requirement_sets`,
  `hd_ticket_solve_answers` and `duo_states`; a column on `hd_mailboxes` and
  three on `sessions`. All are added on start.
- **The Duo check needs an Enterprise licence with single sign-on.** No new
  enterprise image content is needed beyond the 1.20.5 build.

## [1.20.4] - 2026-11-11

One-click setup for Microsoft Intune. The desk can now create Intune's app
registration in Entra for you.

### Added
- **Microsoft Intune: "Set up automatically with Microsoft".** On the Intune
  page, sign in once as a tenant admin and CompassDocs creates the app
  registration with the one permission it needs, grants admin consent, saves
  the details with the secret encrypted, connects Intune and starts the
  first sync. The form stays for doing it by hand.
- **It leaves Entra tidy.** Nothing is created when you sign in to a
  different tenant than the one your Intune devices came from, or when
  Intune already has its own app registration. If a step fails after the app
  was made, the app is removed again.
- **When Microsoft is slow to activate the new app,** the details are saved
  anyway and the page asks you to press Test connection in a minute.

### Fixed
- **Intune notices a newly granted permission at the next try,** instead of
  up to an hour later.

### Upgrading
- **No schema change.** The one-click setup needs the 1.20.4 enterprise
  image. Workspaces already connected to Intune are not changed.

## [1.20.3] - 2026-11-10

The requester strip. On a ticket, the person who asked now sits in a strip
under the ticket header, above the conversation, with their contact buttons,
devices and tickets in view.

### Changed
- **The requester moved from the side panel to a strip under the ticket
  header.** Closed, it shows who asked, with their title, department, office
  and local time; one group of buttons (Email, Call, then Teams, Webex or
  Slack); and a line of facts: their devices, open and earlier tickets, and
  their manager. Call lists the numbers when the person has more than one.
- **Open the strip for four tiles:** Contact (copy or open each value),
  Devices (every device assigned to them, with compliance from Intune),
  Work, and History (open tickets, earlier ones, satisfaction ratings).
- **The strip remembers open or closed per agent,** follows the pane on a
  phone, and shows only what contact cards, assets and tickets hold. "Also
  on this ticket" stays in the side panel.

### Upgrading
- **No schema change.** Nothing to set up: the strip uses your contact cards
  and asset sources as they are.

## [1.20.2] - 2026-11-10

Several help addresses for the helpdesk, an Integrations hub in Desk
settings, Teams as a list with a page per team, and Intune with its own
sign-in. Plus two fixes on the desk's settings and ticket pages.

### Added
- **Several help addresses:** Desk settings → Email lists every address
  people write to. Each has its own From name, a team its new tickets start
  in, and can send replies from the address itself. One address is the
  default.
- **One webhook takes mail for every address.** A ticket remembers the
  address it came in on, replies go out under that address, and agents can
  change "Answer from" on the ticket. The queue can be filtered by address.
- **Send test per address** goes to your own email and shows your mail
  provider's answer, so you know an address may send before customers see
  it.
- **Integrations hub:** Desk settings → Integrations shows everything the
  helpdesk connects to as cards with their status: Snipe-IT, Microsoft
  Intune, Teams, Slack, the Claude connector, Claude in the desk, the API
  and webhooks, and alert sources. Each opens on its own page.
- **Intune signs in with its own app registration** (tenant, client ID and
  secret on its own page) and no longer needs directory sync.
- **API and webhooks:** tickets carry a `mailbox` field.

### Changed
- **Teams settings is a list;** each team opens on its own page, and Add
  team is a short dialog. The page no longer grows with every team.
- **Snipe-IT, Intune, Chat apps, the Claude connector and API and webhooks
  moved under Integrations** and left the settings menu. Old addresses
  redirect.

### Fixed
- **The Save row sat flush against the last card** on desk settings pages;
  it now keeps the page's gap, pinned or not.
- **A very long address header in inbound mail could stall the desk.**
  Addresses are now read in one pass, with caps on length and count.
- **Tooltips at the top of the ticket pane were cut off.** A tooltip with no
  room above now opens below, and stays inside the screen edges.

### Upgrading
- **Additive schema, applied on start:** a table of help addresses and the
  address on each ticket. Your current help address becomes the default
  address with its From name; nothing else changes until you add more.
- **Sending from an address** only works if your mail provider allows your
  mail account to send as it. A refused send falls back to your main address
  and is recorded in the audit log.
- **Intune keeps using the directory sync app** until you enter its own
  tenant, client ID and secret. Its app needs only the application
  permission DeviceManagementManagedDevices.Read.All, with admin consent. On
  the same tenant, devices and links are kept.
- **Rolling back to 1.20.1 is safe:** it ignores the new table and column.

## [1.20.1] - 2026-11-10

Helpdesk agent allowances. Enterprise licences sold from today include 3
helpdesk agents, and more can be bought at $125 a year each. The desk now
shows how many agents are in use against the licence and explains the limit
when someone new is added. Licences issued before this change keep unlimited
agents.

### Added
- **Agents in use on Settings → Agents:** "5 of 6 agents" with a bar and a
  link explaining how to buy more, a notice when the desk has more agents
  than the licence includes, and a plain "unlimited on your licence" line
  for licences without a limit. Only people who can manage agents see it.
- **Add agent at the limit:** the dialog explains that every agent on the
  licence is in use and links to buying more. Changing an existing agent's
  role or teams is never blocked.
- **License page:** a Helpdesk agents row next to Seats, and the Helpdesk
  now listed with the other Enterprise features.
- **Diagnostics:** a Helpdesk agents check with agents in use against the
  licence, including while a licence is in its grace period.

### Changed
- **The setup checklist counts agents** the same way as the Agents page.

### Upgrading
- **No schema change.** Nothing changes for existing customers: licences
  issued before this release have no agent limit.
- **Who counts:** every active person on the Agents page, workspace
  Administrators and newbies included. API tokens, deactivated people and
  Reports-only people don't count.
- **Nobody loses access:** only adding someone new to the desk is refused at
  the limit. Directory sync, SSO, SCIM, group and role changes are never
  blocked; the Agents and License pages show how far over the licence the
  desk is instead. Nothing is refused while a licence is in its grace
  period.
- **Older versions** ignore the allowance in new licence keys.

## [1.20.0] - 2026-11-07

Claude in the desk. A Claude chat docked beside the ticket you're working
on: ask it what fixed this before, what your articles say, or to draft the
reply, and it works on the desk with you. It acts as you, with your desk
role and teams, drafts into your reply box and suggests changes you apply
with a click. A person always sends.

### Added
- **Claude in the desk:** a Claude chat docked beside the open ticket. Open
  it with the Claude button in the top bar or Ctrl/Cmd+J, with quick prompts
  to summarise, find earlier fixes, draft or translate a reply.
- **Claude works as the agent,** with their desk role and teams. It reads
  the ticket and its notes and searches solved tickets, articles and assets,
  and shows the tickets and articles it used. It never reads or acts on a
  ticket in the recycle bin.
- **Drafts go into the reply or note box,** and a person always sends; a
  newbie's reply still waits for review. Changes to status, priority, tags,
  team or owner wait for the agent to Apply. Internal notes are kept out of
  reply drafts unless the agent ticks "May quote internal notes" for that
  question.
- **Chats are kept per ticket for each agent.** Retention, anonymising,
  deleting a ticket for good, removing an account and the personal data
  export cover them, and chats with no ticket are removed after 90 idle
  days.
- **Desk settings → Claude in the desk:** on or off, per team, what Claude
  can do, web search on listed sites only, and monthly spending limits for
  the workspace and per agent, with this month's estimated use. Every chat
  turn and every applied change is in the audit log.

### Changed
- **AI features use the current Claude models,** with Opus by default and
  Sonnet and Haiku as options. A model chosen before is kept.
- **Proofreading, writing help and Ask** say plainly when Claude declines.

### Upgrading
- **Additive schema, applied on start:** new tables for Claude in the desk's
  chats, messages, cards, usage and the tickets each chat touched. No
  existing data changes.
- **Nothing changes until an admin turns it on:** Claude in the desk is off
  by default, and so is its web search.
- **Claude in the desk needs the Anthropic provider** in Settings → AI and
  the helpdesk licence. It uses the workspace's API key and is billed per
  use.
- **The Anthropic SDK** moves to its current major version, now under the
  Apache-2.0 licence.
- **New sweep:** chats with no ticket are removed after 90 idle days, with
  the other helpdesk sweeps.
- **Rolling back to 1.19.4 is safe:** it ignores the new tables.

## [1.19.4] - 2026-11-07

Teams and Slack, an API with webhooks, a help centre for customers, Intune
devices, your own artwork behind the desk, sharing and printing tickets, and
a recycle bin. People raise and follow requests and approve them from a
chat, other tools work with the helpdesk through tokens and signed webhooks,
customers find answers before they ask, and a deleted ticket can be restored
for 30 days.

### Added
- **Desk settings → Chat apps:** connect your own Microsoft Teams bot (Azure
  Bot app ID, client secret and tenant ID) and Slack app (bot token and
  signing secret). Secrets are stored encrypted and never shown again; the
  page shows the address to paste in, with Test and the setup steps.
- **Raise a request from Teams or Slack** by messaging the app, or with the
  Get help message action. It suggests a request type and articles, then a
  card to raise it. Desk replies arrive in that chat and the answers there
  go back to the ticket; internal notes and replies waiting for review are
  never sent.
- **Approval cards in Teams and Slack** with Approve, Decline, Ask a
  question and Open. Only the approver's own click decides, and a question
  reaches the requester as it does from the app.
- **Channels that open tickets:** a mention in a chosen channel, or a chosen
  Slack reaction, opens a ticket for that channel's team. Agents can turn a
  channel message into a ticket when that option is on. Teams requests are
  checked against the Bot Framework token and your tenant, Slack requests
  against the signing secret.
- **Desk settings → API and webhooks:** API tokens that act as a desk role
  with chosen teams (never above the creator's), shown once, with expiry,
  last used and Revoke.
- **Helpdesk REST API** under `/api/helpdesk/v1`: list and search tickets
  with cursor paging, read a ticket, change status, priority, team, owner
  and tags, add notes and replies, list approvals and read report numbers.
  Every call is checked like the desk and recorded in the audit log.
- **Outgoing webhooks** for ticket, message, note and approval events,
  signed with `X-CompassDocs-Signature`, sent in order per webhook, retried
  for 24 hours, with a delivery log and Send a test. A webhook failing for a
  day turns off and tells admins.
- **Customer portal help centre:** customers search your chosen articles
  with suggestions as they type, browse categories and read articles before
  raising a request, with no sign-in needed. The request form suggests
  matching articles from the subject.
- **Desk settings → Customer portal** gains Help centre and Customers tabs:
  choose spaces and/or documents tagged `public`, reorder or hide
  categories, and see searches, answered without a request and the top
  search for the last 30 days. Drafts, private spaces, handbook-only and
  confirm-required policies, comments, version history and authors are never
  public, and search engines are told not to index it unless you allow it.
- **Microsoft Intune as an asset source** (Desk settings → Assets), signing
  in with the Microsoft 365 directory sync's app registration. Devices sync
  every 30 minutes; a device whose serial a Snipe-IT asset has shows as that
  asset with an Intune line (compliance, last check-in, OS), and other
  devices are Intune assets of their own. Turning it on names the missing
  `DeviceManagementManagedDevices.Read.All` permission when Microsoft
  refuses.
- **Desk settings → Appearance:** artwork behind the desk with Solid, Subtle
  or Glass panels, chosen separately for light and dark mode. Pick a
  built-in artwork or upload a landscape JPG, PNG or WebP (8 MB, 1920 × 1080
  or more), re-saved without metadata. The desk dims each picture as much as
  it needs so text keeps WCAG AA contrast. Agents can pick their own
  background from their menu once you turn on Let agents choose their own
  (off by default); only they see it.
- **Share a ticket with another agent** from its … menu, with an optional
  message. Only agents who can already see the ticket can be picked; they
  get a "Shared with you" bell, email and push and can be made to follow it.
  The timeline notes the share for agents only.
- **Print a ticket or save it as a PDF:** choose what to include (details,
  internal notes, checklists and assets, time, attachment names), then a
  paper layout with a header, footer and page numbers opens. Ctrl/Cmd+P on a
  ticket opens the same dialog. Held replies and Claude drafts are never
  printed, and each print is recorded in the audit log.
- **Recycle bin:** deleting a ticket moves it to the bin, where it can be
  restored for 30 days before it is deleted for good. Delete many tickets at
  once from the bulk bar, with Undo after each delete. Deleted tickets leave
  queues, search, reports, the portal, the Claude connector, the API and
  webhooks.
- **Desk roles:** Delete tickets now moves tickets to the recycle bin and
  restores them, in the teams of the role; the new **Delete for good**
  empties the bin early and is Admin only.

### Changed
- **Linking an asset** is refused, with the reason, when it is gone from its
  source, came from a replaced Snipe-IT address or Intune tenant, or its
  source is switched off.
- **A merge may leave a ticket with more than 10 checklists.** Add a
  checklist is disabled at 10 with the reason, every checklist still counts
  for solving, and a request type or workflow that would add an eleventh
  leaves an internal note.
- **Retention's Delete** now moves old closed tickets to the recycle bin,
  never their open task tickets.
- **Names in automatic timeline notes** (assets, devices, checklists,
  agents, rules) are shown as plain text.
- **Video posters** in documents now show.

### Fixed
- **Desk settings → Agents:** the Add agent and Change teams dialogs
  scroll on a short screen, so Add to desk stays reachable on a desk with
  many teams.

### Upgrading
- **Additive schema, applied on start:** new tables for chat apps, API
  tokens and webhooks, the help centre, desk artwork and each agent's
  background; new columns `hd_tickets.deleted_at`, `deleted_by` and
  `deleted_by_name`, `hd_assets.assigned_upn`, `hd_messages.event` and
  `hd_portal_links.hc_journey`. No existing data changes.
- **Roles:** a role customised before 1.19.4 keeps Delete tickets, which now
  moves tickets to the bin. Only Admin gets Delete for good. Tickets deleted
  after upgrading can be restored for 30 days.
- **Teams:** the tenant must be entered as its ID (a GUID), not a domain.
- **Intune** needs the enterprise directory sync and the
  `DeviceManagementManagedDevices.Read.All` application permission with
  admin consent. Only Microsoft's global cloud is supported.
- **New sweeps** (webhook deliveries, Intune sync, recycle bin purge) run
  with the other helpdesk sweeps and only with the helpdesk licensed.
- **Rolling back to 1.19.3 is safe**, except that tickets in the recycle bin
  would show as live again; empty or restore the bin first.

## [1.19.3] - 2026-11-06

Assets on helpdesk tickets, with Snipe-IT as the source. Agents see which
laptop or monitor a ticket is about, its warranty and the tickets raised on
it before, and can log a maintenance record in Snipe-IT when they solve the
ticket. Requesters can pick their own device when they ask for help.

### Added
- **Desk settings → Assets:** connect Snipe-IT with its address and an API
  key (stored encrypted and never shown again), with **Test connection** and
  **Sync now**. Assets sync every 30 minutes, and a tag or serial is also
  looked up live. Every change is in the audit log.
- **Assets card on each ticket:** link devices, with the requester's own
  listed first, and see each one's status, warranty and earlier tickets.
  **Open in Snipe-IT** opens the asset there. Up to 10 assets can be linked
  by hand; merging moves every link to the kept ticket, so it may hold more,
  and the maintenance record then covers the 10 you choose.
- **An asset's page** lists its tickets and its maintenance records in
  Snipe-IT. A ticket or record from a queue you don't work is counted but
  not shown.
- **Log a maintenance record when solving.** If a ticket has a linked asset
  and the setting is on, Solve, the `e` key and **Send and set Solved**
  offer a maintenance record (type, supplier and your note). The ticket
  number is added; the subject never is. It is sent once, right after your
  solve. If Snipe-IT refuses it, an internal note says why and the ticket
  stays solved.
- **Get help:** requesters can pick one of their own devices when they raise
  a request. Devices are matched on a confirmed email address only.
- **Who sees assets:** agents see the assets of the people whose tickets
  they work, and can search every asset by tag, serial or name while
  **Agents can search all assets** is on (the default). Requesters see only
  their own devices.
- **Claude connector:** an agent's ticket read lists the linked assets, and
  `hd_asset_lookup` finds assets by tag, serial, name or person.
- **Merging, anonymising and the personal data export** cover assets:
  merging moves the links, anonymising removes them (and the device from the
  ticket's audit entries), and the export lists the assets on the person's
  own requests.
- **Desk settings:** the New badge and the "New in" note now point to
  Assets.

### Upgrading
- **Additive schema, applied on start:** new tables `hd_assets`,
  `hd_ticket_assets` and `hd_asset_maintenance_log`. No existing data
  changes.
- **Nothing reaches Snipe-IT until an admin connects it.** The sync runs
  with the other helpdesk sweeps, only with the helpdesk licensed and a
  source connected.
- **A Snipe-IT server on a private network** needs
  `COMPASSDOCS_FETCH_ALLOW_PRIVATE=1`, like other outbound connections.
- **Disconnecting Snipe-IT** stops new links, lookups, the Get help device
  picker and maintenance records. Assets already linked stay on their
  tickets and can still be unlinked, and reconnecting to the same address
  keeps them.
- **Rolling back to 1.19.2 is safe:** it ignores the new tables.

## [1.19.2] - 2026-11-06

Major incidents, skills and language routing, checklists and canned
responses for the helpdesk, plus the loose ends from 1.19.1. When something
breaks for everyone, one incident ticket keeps every affected person updated
and puts a banner in Get help. Tickets reach the agent who knows the subject
and speaks the language, routine jobs follow a checklist, and agents insert
their usual answers with a keystroke.

### Added
- **Major incidents.** Declare one from a ticket or a queue selection: a
  ticket for the outage, with the related tickets linked to it. Link and
  unlink more by hand (each ticket checked on its own), or let new tickets
  of the incident's team whose subject or description contains chosen words
  (three letters or more) link themselves while it is open.
- **Post update** sends one update to everyone affected: a public reply on
  every open linked ticket the poster may answer, and one email and bell per
  person (requesters, CCs and people who said "Me too"), never held for a
  digest. Notification policies list it as **Major incident updates**, with
  a new email template.
- **Solve the incident and its linked tickets** solves each ticket as if it
  were solved by hand (solved email, survey, time and checklist rules). Any
  that can't be solved stay open, with the reason.
- **Get help shows a banner** for an open major incident, to everyone or to
  the team's requesters, with the latest update and a **Me too** button that
  counts you as affected without raising a request.
- **Desk:** a Major incidents group in the queue, and chips on the
  incident's ticket and the tickets linked to it. Incidents can also post
  their updates to an internal service on the Status page and resolve it
  there when solved.
- **Desk roles:** Link tickets to a major incident (Agent and up) and Run
  major incidents (Team lead and up).
- **Skills and languages** (Desk settings → Skills and languages): tag
  agents with what they know and the languages they speak. Team leads tag
  the people below them in their own teams.
- **Every ticket has a language,** taken from the requester's directory
  entry or detected on your server from the first message (English, French,
  German, Spanish, Italian, Portuguese, Dutch). Agents can change it in the
  ticket's properties.
- **Assignment rules** can check the ticket's language and assign to an
  agent with the right skills or language, in turn, falling back to the
  team's turn or waiting in the queue. The rule editor shows who matches
  today, and **Test a ticket** explains the match.
- **Checklists** (Desk settings → Checklists): reusable lists of steps with
  required items, an owner team and due dates counted in business days. Add
  one to a ticket by hand, or have a request type or a workflow task add it;
  a ticket can hold several.
- **Ticking a checklist item** is noted on the timeline and in the audit
  log. Required items must be ticked before a ticket can be solved, whether
  from the desk, bulk edit, a macro or the Claude connector; an automation
  whose solve is blocked still sends its reply and applies its other
  changes. Requesters and portal customers never see checklists; the Claude
  connector's ticket read lists them for agents.
- **Canned responses:** text-only snippets for replies and notes. Type `;`
  in the reply box, or use the **Canned response** button, to insert one at
  the cursor. Unlike macros they never change the ticket. The requester's
  name, the ticket number, the team and your name are filled in when you
  insert.
- **Desk settings → Canned responses:** yours, a team's or the workspace's,
  in folders, with their uses in the last 30 days. Team leads edit their
  teams' ones, using the existing macro permissions. Deleting a team deletes
  its canned responses, and its dialog says how many; Managers can delete a
  deactivated person's personal ones without reading them.
- **Claude connector:** `hd_canned_responses` lists the canned responses you
  can use (read only), filled in for a ticket when given its number.
- **Customer portal survey:** a solved request asks "How did we do?" (Good,
  OK, Not good, optional comment) in the portal and by email link. Answers
  count in the same satisfaction reports as Get help's survey. The kept
  request also lists a request that was joined with it.
- **Desk settings:** new pages show a **New** badge until you open them, and
  a "New in 1.19.2" note you can dismiss.
- **Import:** the dry run and re-reading the export run in the background,
  with progress and time left; you can leave the page, and the bell says
  when it's ready.

- **Status services per team.** In Desk settings → Teams, tick the Status
  page services that matter to each team, with a pop-up level per service:
  outage and degraded, outage only, or off (banner only). Team leads choose
  for their own teams from the desk's status popover.
- **Desk status pill:** the top bar shows how many of your teams' services
  are affected, with their states, when they were last checked and a link to
  the Status page. Agents see only their teams' services, and only with the
  Status page's own read permission.
- **Desk pop-up** when a service your team follows degrades or goes down,
  once per person, with **Declare major incident** (or a link to the major
  incident already open for it) and **View details**, and a note when it is
  back. Trouble that returns within ten minutes counts as the same spell.
  New desk notification: A service your team uses is down (bell and push by
  default); it replaces the workspace's own status bell for you.
- **Queue banner:** a team's queue shows a banner while a service it follows
  has trouble, with **Declare major incident** and **Hide for today**.
- **Declare a major incident from a Status page service,** prefilled with a
  title, auto-link words and the team's open tickets that mention it. Once
  the service has recovered, the people who can run the incident are asked
  whether to solve it and its linked tickets; nothing is solved
  automatically.

### Changed
- **Recurring tickets:** a holiday or calendar change updates each
  schedule's next run straight away.

### Fixed
- **Helpdesk email:** a colleague copied on the first email who replies to
  all before the desk has answered now joins that ticket (verified senders
  only), instead of opening a new one, and people already on that email get
  no second copy.
- **Import:** saving the mapping no longer re-reads the whole export each
  time, and "Not in the file" stays chosen. A dry run never uses an export
  read with other columns or files; saving the mapping reads it again first.

### Upgrading
- **Additive schema, applied on start.** New tables for canned responses and
  their uses, skills and languages (and agents' tags), checklist templates
  and ticket checklists, major incidents (links, updates, people affected),
  team status services (followed services, episodes, notices and asks) and
  the desk's "New" badges; new columns `hd_tickets.language` and
  `language_source`, and four background-check columns on `hd_import_jobs`.
  No existing data changes.
- **Desk roles** gain two capabilities, Link tickets to a major incident
  (Agent and up) and Run major incidents (Team lead and up). Roles
  customised before get them only if they can already reply to requesters.
- **New notifications:** Major incident updates (requesters, email and
  bell), A service your team uses is down (desk, bell and push) and Import
  checks (bell).
- **Import API:** `POST /api/helpdesk/admin/import/<id>/dry-run` now answers
  202 and runs in the background; poll the job until it is ready.
- **Rolling back to 1.19.1 is safe:** it ignores the new tables and columns.

## [1.19.1] - 2026-11-06

The helpdesk grows up. Claude can work in the helpdesk through the Claude
connector, for requesters, agents and admins, but only ever drafts: a person
sends every reply and decides every approval. Agents merge duplicates and
edit tickets in bulk, copy people in, follow tickets, see who else is on a
ticket, and save their own views. Outside customers get a portal of their
own. Tickets come in from Zoho Desk or CSV, open themselves on a schedule,
and carry the time spent on them. Workflows count business days, and the
helpdesk gains retention, legal hold and a personal data export.

### Added
- **Claude connector: helpdesk tools.** For requesters: what you can ask
  for, articles that may answer you first, raise and follow your requests,
  reply on your own, and approvals waiting for you. For agents: the queue,
  the full ticket, internal notes, reply drafts, ticket updates, summaries
  and report numbers. For admins: drafts of workflows, request types and
  macros. Claude acts as the person, with exactly their roles and team
  scope.
- **Claude never sends a reply, decides an approval or publishes.** Replies
  are drafts an agent sends from the desk, approvals return a link to decide
  in the app, and workflows, request types and macros are saved as drafts.
- **Desk: Draft from Claude** above the composer. **Use as reply** moves it
  into the reply box, where the agent edits and sends it under the usual
  rules (a newbie's reply still waits for review); **Discard** removes it.
  Requesters never see drafts.
- **Desk settings → Claude connector:** read only, notes and drafts (the
  default), or also update tickets, with the recent activity made through
  Claude. Notes, drafts and ticket changes made through Claude say "via
  Claude" on the timeline, and each write is in the audit log.
- **Merge tickets.** Select two or more in the queue, or use a ticket's
  menu, and pick the ticket to keep: it keeps its number, reply targets and
  owner. The others close as "Merged into #1049", and their messages (with
  their times, marked "from #1051"), attachments, CCs, followers and tags
  move across. Their requesters become CCs and can be told by email, and
  time entries and running timers move across too. Tickets in a running
  workflow are refused with the reason. An email reply on a merged ticket's
  thread lands on the ticket it was merged into, even one that arrives while
  the merge is happening.
- **Bulk edits.** Tick rows (shift-click for a range, `x` for the focused
  row) to change the status, priority, team, owner or tags of up to 200
  tickets at once. Each ticket is checked on its own with the same rules as
  editing it, and any skipped are listed with the reason.
- **CCs.** Requesters copy people from the directory onto a request (and
  outside addresses when outside senders are on); agents add them from the
  desk. CCs read the public conversation, reply, and get the public replies
  by bell and email, never internal notes. Outside CCs are mailed only while
  outside senders are on, and blocked portal customers are never copied.
  Requests you are copied on show in **My requests**. Up to 20 per request.
- **CCs by email.** Colleagues on the Cc line of a new request become CCs,
  and a CC's reply joins the ticket instead of opening a new one (verified
  senders only). Desk replies go to the requester with the CCs on Cc, as one
  shared copy with no personal greeting. An agent who is also a CC, or a CC
  who follows, gets one notice per reply. The reply tab reads "Reply to
  Daniel + 2 CC", and contact cards list CCs.
- **Follow a ticket** to hear of new replies, notes and status changes
  ("Tickets I follow" in Desk settings → Notifications). Agents follow the
  tickets they reply to unless they turn off **Follow tickets I reply to**;
  an unfollow sticks until you press Follow again. Followers hear of a
  newbie's reply once a lead approves it.
- **See who else is on a ticket.** "Sam Lee is viewing" or "is replying", or
  "Sam and 2 others", under the ticket's subject. If someone replies while
  you type, **Send** warns you first and shows their message: keep editing,
  discard yours or send anyway. Macros that send a reply warn too.
- **Saved views.** Filter any list (the new **Filter** dialog: contains,
  status, priority, team, owner, tag and how recently a ticket was created)
  and save it for yourself or for a team. Each view sits under **Views**
  with its own count. Team leads create, change and delete their team's
  views.
- **Business days in workflows.** Wait steps, task due dates and approval
  reminders can count business days or hours in a team's calendar, skipping
  weekends and holidays. Calendar time stays the default, so existing
  workflows and runs on their way are unchanged. A Wait step can also end a
  number of days before or after a date in the form. The builder shows a
  worked example from the team's calendar, and **Test run** lists the
  holidays it skipped.
- **Desk settings → Shortcuts** picks the request type each shortcut opens
  (report a problem with a page, ask about a policy, request access, report
  a broken link), or hides it.
- **Desk settings → Retention and privacy** can close solved tickets after a
  set number of days, then anonymise or delete closed tickets after a
  retention period. Each rule has its own switch and both are off until an
  admin turns them on, so nothing changes on upgrade. **Preview the next
  run** lists every ticket it would change, and switching anonymising on
  asks first when tickets are due.
- **Legal hold** keeps a ticket from being closed, anonymised, deleted, or
  merged into a ticket that isn't on hold. Removing an account anonymises
  that person's tickets, except those on hold, in the same step as the
  removal, so a removal that fails changes nothing. A removed person's CC
  record kept on a held ticket is never mailed or treated as a CC.
- **Settings → Users: Personal data** downloads a person's helpdesk
  requests, answers and public conversation as a JSON file, for people who
  may delete users. The download is audited.
- **Customer portal** for people outside your organisation, at `/support`.
  They sign in with a one-time link sent to their email (it works once, for
  15 minutes); no account needed. A customer sees only their own requests
  and the public conversation, with agents by first name and team: never
  internal notes, replies waiting for review, your directory or CompassDocs.
- **Desk settings → Customer portal:** turn it on, choose the request types
  customers can raise and the team each goes to, anyone with an email or
  approved domains only, the portal's name and logo, limits per address,
  blocked words and domains, and block or unblock customers. Request types
  that need your directory (a person field, a manager approval, a space
  grant, a directory condition or route) can't be offered. Customers hear
  about their request, replies and solving by email, with a link back, and
  can reply by email. Portal tickets carry an **Outside customer** chip, and
  Reports show Customer portal as a channel of its own.
- **Import from Zoho Desk or CSV** (Desk settings → Import): upload a Zoho
  Desk export (.zip) or a CSV file, map departments, statuses, priorities
  and agents, check a dry run that counts what will be created, updated,
  matched and skipped (with every skipped row and its reason), then import
  in the background. Stop and resume at any time.
- **Imports are safe to run again.** Tickets keep their source id and are
  updated, not duplicated, and each shows its "Zoho #" number. Original
  created and solved times and message authors are kept. No email, notice,
  assignment, rule or workflow runs. Open tickets start their reply targets
  at import time; closed tickets get none. HTML is made safe, images become
  links, and attachments follow the usual type and size limits.
- **Import: name where a CSV comes from.** Tickets are kept apart per
  source, so two systems' ids never overwrite each other; import again under
  the same name to update.
- **Recurring tickets** (Desk settings → Recurring tickets). Schedules per
  team open a ticket daily, weekly, on the nth weekday or a day of the
  month, in chosen months, or every N days or weeks, at a set time in the
  team's time zone. Runs open on time in every time zone. Holidays move a
  run to the next working day, skip it, or are ignored, and the editor
  previews the next three dates. Recurring tickets go through the team's
  assignment rules and automations like any new ticket; **Open one now**
  creates one at once.
- **A merged ticket is read-only,** with a link to the ticket it joined:
  replies, notes and status changes go on the kept ticket, and reports no
  longer count it as solved.
- **Time tracking.** A Time card on each ticket with a timer (one per agent)
  and **Log time**. Agents edit their own entries, team leads their team's,
  and requesters never see time. A team can ask for time when a ticket is
  solved, from Solve, the `e` key or **Send and set Solved**. Reports gain
  **Time logged** and **Time per ticket** by agent, team, request type and
  category, and the Time logged widget exports its entries as CSV.

### Changed
- **Desk roles:** Merge tickets and Bulk edit are back on the Roles page, on
  for Agent and above. A role customised in 1.19.0 gets Merge only if it can
  change status, and Bulk edit only if it can change at least one field.
- **Desk roles:** Admins can give a role **Reply after review** again, and
  the Roles page says an Admin's replies are never held.
- **Any Enterprise licence includes the helpdesk,** including keys issued
  before 1.19, which don't list it. New keys list it explicitly.
- **Settings → Users:** less frequent row actions sit in a **More** menu, so
  the table fits without scrolling sideways.
- **Settings → Notifications → Policies** shows its tab to people who may
  read notification policies, even without the webhooks permission.
- Re-timing a ticket from its creation counts paused time in business hours,
  not whole nights and weekends.

### Fixed
- **Customer portal:** a request joined with another shows "Joined with #N",
  opens the kept request, and the customer is told by email. Email replies
  to a joined or closed request land on the kept request or on a new portal
  request the customer can see.
- **Customer portal:** limits and blocks count `name+tag@` as `name@`, and
  email replies and notices stop when the portal is off or the address's
  domain is blocked or not approved.
- **Import:** an attachment is taken only from its own ticket's or message's
  folder in the zip, never another ticket's file of the same name. Tickets
  anonymised since an import are skipped when it runs again. A long import
  never runs twice at once after a pause.
- **A desk Admin's public replies were held for review** as if they were a
  Newbie's. Admins now reply directly.
- Switching a policy's read confirmations on, or a group or space change,
  could fail if an account was removed at the same moment. The removed
  account is now skipped.

### Security
- **Helpdesk email links never follow the address a visitor's browser
  claims.** A customer portal sign-in request could change where later
  helpdesk email links pointed; links now come from your domain or the app's
  own address. Set your domain (Settings → Domain) so sign-in links do too.

### Upgrading
- **Additive schema, applied on start:** new tables for CCs and followers,
  presence, saved views, recurring tickets and their runs, time entries,
  import jobs and the customer portal (contacts, sign-in links, sessions),
  plus new columns on `hd_tickets` (legal hold, anonymised, import source,
  portal contact, paused business time), `hd_messages` (import id) and
  `hd_teams` (ask for time when solving). No existing data changes.
- **Nothing destructive runs on upgrade.** Auto-close and retention are off
  until an admin turns them on.
- **New sweeps** (presence, recurring tickets, imports, retention, portal
  housekeeping) run with the other helpdesk sweeps and only with the
  helpdesk licensed.
- **The customer portal** lives at `/support` on your CompassDocs address.
  Set the workspace domain (Settings → Domain) before turning it on, so
  sign-in links always point to it. It stays off until an admin turns it on.
- **Rolling back to 1.19.0 is safe:** it ignores the new tables and columns.

## [1.19.0] - 2026-11-06

Helpdesk, a new Enterprise feature (`helpdesk`). Employees ask for help in
**Get help** at `/help`, inside CompassDocs, and agents work tickets in the
**desk** at `/desk`, a full-screen workspace of its own that stays open in
its own tab and installs as an app with push notifications. Requests can run
multi-team workflows with approvals, tasks and hand-offs; each team keeps
its own office hours, holidays and reply targets; tickets are assigned by
hand, in turn, by load, by rule or to whoever is on call; monitoring tools
open tickets of their own; and reports are dashboards you build. Two changes
reach every workspace: email templates are now built from a header, a body,
a signature and a footer, with a branded Standard header and footer on by
default, and notifications gain workspace policies and a full personal
matrix.

### Added
- **Get help** (`/help`). A **Get help** item in the sidebar (and the
  command palette) for everyone with the new **Get help** permission, after
  Handbooks, with a badge for requests waiting on you and approvals waiting
  for you. Search your guides before asking: suggestions come from your own
  documents, within each person's space access, and never show handbook-only
  policies. Then pick a request type card, fill in its form and follow the
  request from **My requests**.
- **Get help: request forms** say what happens next, name your approver from
  the directory, and prefill answers from your directory entry. A request
  opens on a step-by-step tracker with every reply, its files and the
  workflow's progress; replying reopens a solved request. Requests show a
  notice when the answering team is out of hours, and the card of the agent
  helping you, with their team and availability.
- **Get help: Approvals** (`/help/approvals`). Approve, decline with a note
  (the requester sees it) or ask the requester a question, from Get help,
  from the email or from two new rows in the dashboard's **Needs your
  attention**: "N requests need your approval" and "N of your requests are
  waiting on you".
- **Get help from where you are.** **Report a problem with this page** on a
  document, **Ask about this policy** on a handbook policy, **This link is
  broken** on a quick link, and **Request access** on a private space you
  can't open each open a request with the page, policy, link or space
  already filled in.
- **The desk** (`/desk`), a full-screen workspace for agents with its own
  top bar (search, a **CompassDocs** link back, the bell and your
  availability: Available, Away or Offline) and an icon rail: Tickets,
  Approvals, Workflows, Reports and Settings. It uses the same sign-in as
  CompassDocs; a **Desk** item in the sidebar opens it in a new tab. Search
  finds solved and closed tickets too.
- **Desk: queues and tickets.** Views (Mine, Unassigned, Open, Overdue, In
  workflow, Waiting, Solved this week) and team queues with live counts, and
  a split ticket view with deep links. Tickets are numbered from #1001. The
  ticket pane has public replies and internal notes, macros, article links,
  attachments (25 MB each by default), **Send and set** a status, inline
  properties and the SLA clock. Automated tickets open the composer on an
  internal note. Keyboard shortcuts: `j` and `k` move, `Enter` opens, `r`
  replies, `n` adds a note, `e` solves, `a` takes the ticket, `/` searches,
  and Ctrl/Cmd+Enter sends. They follow the account's single-key shortcuts
  setting.
- **Desk: install it as an app.** **Install Desk** puts the desk in its own
  window (CompassDocs Desk, with its own icons and an offline page) on
  computers and phones: Chrome, Edge and Brave install it, Safari on macOS
  Sonoma or later adds it to the Dock, iPhone and iPad add it to the Home
  Screen, and Firefox keeps it in a pinned tab. Each browser gets its own
  steps.
- **Desk: push notifications** in Chrome, Edge, Firefox, Brave and Safari
  (macOS 13 or later, and iOS and iPadOS 16.4 or later from the Home
  Screen). Send a test, and rename or remove each device. Brave needs **Use
  Google services for push messaging** turned on; the desk says so. Push
  stops on a device when you sign out of it, sign out everywhere, are
  deactivated or are removed from the desk.
- **Desk: your notifications** (Desk settings → Notifications). Choose push,
  email or the bell per event (assigned to me, new in my teams, requester
  replied, mentions and notes, approvals, workflow tasks, a workflow
  stopped, reopened, replies for review, SLA nearing and breached), new
  tickets per team, quiet hours with urgent and SLA break-through, private
  previews, sound, and pause for an hour, until tomorrow or until you
  resume.
- **Desk roles: Newbie, Agent, Team lead, Manager and Admin**, assigned in
  Desk settings → Agents. Each role is a set of capabilities in six sections
  (tickets, replies, macros, reports, people and teams, configuration) that
  admins adjust in Desk settings → Roles; Admin always has everything, and a
  person can only give roles below their own. Team leads manage only the
  newbies and agents in their own teams.
- **Reply review.** A newbie's public replies wait for a team lead. Leads
  approve them (editing the text if they like) or return them with a note
  from **Reviews**. Files on a held reply stay with the desk until it is
  approved.
- **Workflows.** A request type can start a workflow of Approval, Task,
  parallel Task groups, Wait, Notify and Finish steps, built in the desk's
  workflow builder. Edits are drafts until you publish them, and requests
  already running keep the version they started with. **Test run** takes
  sample answers for every question and a sample requester, and shows who
  approves, which steps are skipped, the team each task would go to and when
  tasks fall due, without creating anything.
- **Workflows: approvals** go to a team, a named person or the requester's
  manager from the directory. When there is nobody to ask (no manager, a
  deleted team or approver), the team's leads stand in, and the request says
  so. One reminder goes out if nobody decides.
- **Workflows across teams.** Any step can run **Only if** a form answer,
  the requester's directory entry or an earlier team's hand-off matches.
  **Route to team by answer** sends a task to, for example, Facilities
  London or Facilities Paris by the requester's office, with a fallback
  team. A task can ask for **hand-off fields** (an asset tag, a badge
  number) that its team fills in when it marks the task done; later steps
  can check them and quote them in messages. A task can't be solved without
  its required hand-off, however it is solved.
- **Workflows: Can't be done.** A task team can mark its task **Can't be
  done** with a reason. As the step says, the workflow either carries on, or
  stops and hands the request back to its team to **Retry step**, **Skip and
  carry on** or **Cancel workflow**. Task tickets show the request they
  belong to, every team's progress, and a read-only view of the request;
  internal notes stay hidden. Deleting a task ticket lets its workflow carry
  on.
- **Request access** to a private space. The space's owner (or, without one,
  whoever manages space access) approves, and sees which space it is for;
  the requester sees only "the people who look after the space". Read access
  to that space, and only that space, is granted when that same space's
  approval is given, and the grant is in the audit log. Other request types
  can't name a space.
- **Business calendars.** Each team works to its own office hours (split
  shifts, 24/7, shifts past midnight, any time zone) and observes holiday
  sets: whole or part days, once or every year. Paste a list or import an
  .ics file, and copy a year's holidays to the next. **Test a due time**
  shows when a target would fall due and which closures it skipped. Hours
  default to the workspace's time zone.
- **Reply targets.** Reply and resolution targets per priority, counted in
  business time and paused while a ticket is Waiting on requester or On
  hold, with nearing and breach warnings. A team can override the workspace
  target for any priority. Moving a ticket keeps the business time it has
  used and counts the rest against the new team's target. Queues say when a
  clock is stopped ("Paused for Christmas Day, resumes Mon 09:00", or "No
  office hours" for a calendar with none), and editing a calendar, holiday
  or team target re-times the open tickets it affects.
- **Assignment** (Desk settings → Assignment), per team: **Manual**, **Round
  robin** (with a weight per person) or **Load balanced** (fewest open
  tickets). Choose who takes tickets (available, or away too; which desk
  roles; a cap on open tickets; office hours only), the same person as last
  time, and moving tickets on when their owner is away or has not replied in
  time (at most 3 times per ticket). Team leads set up their own teams.
  Agents can pause auto-assign from the availability menu.
- **Assignment rules** run first on every new ticket. Match on channel,
  alerts and API senders, integration, request type, category, priority,
  words, tags, form answers, the requester's department, office or VIP
  status, and office hours; then move the ticket, tag it, set its priority
  (also from an alert's severity) and assign it to a person, the team's
  turn, the least busy, a team lead or above, or whoever is on call. **Test
  a ticket** explains which rule would match and where a ticket would go,
  and each ticket shows its assignment history.
- **On call.** On-call rotas per team with one-off cover, a four-week view
  and who is on call now; handovers keep their local time across clock
  changes.
- **Email channel.** Forward your help address to the desk's inbound webhook
  (Postmark, SendGrid, Mailgun or generic JSON). Known users' mail opens
  tickets in the team the alias names; replies thread back by a private
  token in the reply address, subject and Message-ID, with quoted history
  removed. Mail from outside the workspace is ignored and logged unless you
  accept it, and no reply is sent to it. Only people who manage the email
  channel see the webhook address.
- **Email channel: sender authentication.** A sender's From address counts
  only when the mail provider confirms the domain (DMARC pass, or SPF or
  DKIM passing aligned with it). Unverified mail is treated as an outside
  sender and never added to an existing ticket. For providers that report no
  results, Desk settings → Email has **Trust sender addresses without SPF or
  DKIM results** (off by default).
- **Integrations** (Desk settings → Integrations): Prometheus Alertmanager,
  Grafana, Datadog, Azure Monitor, PagerDuty-style events, generic webhooks
  and API bots open tickets. Each has its own key, shown once and stored
  only as a hash, a team, a severity to priority map and a rate limit.
  Repeated wrong keys are rate limited before anything is written.
- **Integrations: alerts dedupe.** A repeat adds a note to the open ticket,
  a resolved alert solves it (never one a person has replied on), and a
  repeat after solving reopens it within the window. Retries have one
  effect. Automated tickets are marked **Automated**, show the alert's links
  and fields beside the ticket, and send no requester mail, receipts or
  surveys. A recent deliveries log shows what each alert became.
- **Integrations: automated mail.** List a tool's sender addresses and its
  mail opens alert tickets even though it is auto-generated, when the
  provider's SPF or DKIM checks pass; a subject tagged [RESOLVED] or [OK]
  solves the ticket. Mail with no sender verdict is refused unless the
  integration has **Accept mail without SPF or DKIM results** on.
- **Contact cards** from the directory. Agents see the requester's card
  beside the ticket and on hover (title, office and local time, manager,
  desk and cell phone, email, Teams, Webex and Slack, VIP, earlier tickets),
  with copy buttons. Requesters see who is helping them, with the agent's
  team and availability; phone numbers are off for them by default. Desk
  settings → Contact cards maps directory fields to each line and sets what
  each side sees. Cards follow the directory's visibility rules: a field set
  to admins only never shows to anyone else.
- **VIP requesters** from a directory field, a directory export marker or a
  helpdesk VIP list of people, groups and departments, shown to agents as a
  **VIP** chip and usable in assignment rules and reports.
- **Reports and dashboards.** Six built-in dashboards (Overview is the
  default) and dashboards of your own, from number, line, area, bar,
  stacked, donut, gauge, heatmap, table and leaderboard widgets and live
  tiles that refresh each minute. Add widgets from a live gallery, configure
  them in a side panel, reorder them by drag or keyboard, resize them and
  set targets.
- **Reports: over 30 measures**: volume, backlog, first reply and resolution
  times in each team's business hours, SLA attainment and breaches,
  satisfaction, one-touch resolution, approvals, workflow time per team and
  more. Filter by date, team, assignee, request type, priority, channel,
  status, tag, workflow or VIP, and compare with the previous period or last
  year. Links keep the view, and every chart opens its tickets in the queue
  with every filter it used. **Explore** splits any measure by up to two
  dimensions and adds it to a dashboard. Alerts and API tickets are left out
  unless included.
- **Reports: sharing, export and schedules.** Share a dashboard with a team
  or everyone who reads reports. Export a widget or a dashboard as CSV, or a
  dashboard as PDF, or email a dashboard's summary daily, weekly or monthly
  with a CSV or PDF link. Everyone sees only their own scope.
- **Automations**: when / if / then rules (a ticket is created or updated,
  the requester writes, an SLA is nearing or breached) on team, category,
  priority, request type, words or channel, that set fields, add a note,
  send a macro reply or notify, with loop protection.
- **Macros** with placeholders and field changes, personal, for a team or
  for everyone. A macro makes only the changes the agent's desk role allows,
  and a newbie's macro reply is still held for review.
- **Satisfaction survey**: one question from 1 to 5 in the solved email,
  answered signed in, once per request.
- **Setup checklist** (`/desk/setup`) in five steps (teams, hours and reply
  targets, email, request form, satisfaction) with a one-click starter set:
  IT, HR and Facilities teams, starter reply targets (urgent: reply in 1
  hour; everything else: reply in 4 business hours, resolve in 2 business
  days), six request types with their workflows, three macros and an example
  rule.
- **Helpdesk notices** by bell and email for every request event, with links
  to Get help for requesters, the desk for agents and Approvals for
  approvers. New templates under **Email templates**: request received, new
  reply, ticket assigned, approval needed, approval decided, workflow task,
  request solved, workflow message, SLA nearing, SLA breached, report digest
  and internal note. Internal-note emails carry no reply address or thread
  reference, so an emailed answer can't reach the requester: it is filed as
  an internal note.
- **Notification policies** (Settings → Notifications → Policies) set, per
  event and channel (bell, email, push, chat), the workspace default and
  whether people may change it (**Locked on**, **Locked off**, **Person
  chooses**), plus instant, hourly or daily email delivery. People who may
  only view the policies see them read-only. Changes are audited.
- **Hourly and daily email digests** gather notices into one email per
  person. They wait for desk quiet hours, retry a refused send the same day,
  never send twice and use absolute links. Read confirmation requests,
  newsletters, announcements and the weekly digest are never held.
- **Email template parts.** Every email is built from a header, a body, a
  signature and a footer, chosen per email under Settings → Notifications →
  Email templates. Headers, signatures and footers are reusable libraries;
  each email keeps its own body and subject. Built-ins: **Standard header**
  (logo, workspace name, accent bar), **Standard footer**, **Team
  signature**, and **No header**, **No signature** and **No footer**.
  Preview any combination at desktop or phone width, or send a test to
  yourself.
- **Branded emails are built for mail clients**: a 600px table layout with
  inline styles, readable in dark mode, with a plain-text version.
- **The footer's Manage your notifications link** opens the email's own
  section of your notification settings. It is left out of mail to people
  without an account, and of emails that already carry their own link.
- **Team versions of helpdesk emails.** A helpdesk team can have its own
  version of any helpdesk email, for example with a team header or
  signature; anything a team does not set uses the workspace's choice. Desk
  settings → Email templates edits them in the desk.
- **Audit actions** for every helpdesk change (`helpdesk.*`), the email
  template parts (`email_template.*`) and the notification policy
  (`notification.policy_updated`).

### Changed
- **Every email is branded by default.** The Standard header and Standard
  footer frame each message, with no signature, and what each email says is
  unchanged. Existing emails gain them on upgrade, unless an admin had
  already chosen a header or footer of their own. Emails with a layout of
  their own (newsletters, the weekly digest, the directory sync report) are
  unchanged. To send plain emails as before, make **No header** and **No
  footer** the defaults.
- **Your existing template edits carry over** into each email's body, and
  **Reset to original** restores the built-in wording.
- **Account → Notifications** is now a full matrix of events and channels in
  sections, with email frequency per section, quiet hours, and **Pause
  everything except security** (1 hour, until tomorrow, a week, or until you
  resume). Choices the workspace locked show "Set by your workspace".
  Existing personal choices carry over unchanged. If preferences can't be
  read, only compliance and security mail is sent.
- Security notices (password, two-factor and new sign-in alerts) are locked
  on in the catalog, ready for when CompassDocs sends them.
- The dashboard's **Needs your attention** gains the two Get help rows
  above, for people with the helpdesk licensed.

### Fixed
- A private space's name, and a draft or private document's title, no longer
  show in the browser tab to someone who can't open them.
- Training rows on **Account → Notifications** could not be saved.

### Security
- Inbound email and alert text can no longer insert images, embeds, videos
  or disguised links into a ticket: the desk writes every link itself, and
  an alert's link targets can't break out of their link.
- Alert subject patterns that could backtrack without end are refused, and
  every subject match has a time budget.
- The inbound email webhook enforces its 40 MB cap on chunked bodies too.
- Uploads have a per-person quota: files not yet sent are capped at 60 files
  or 300 MB, and everything one person uploads at 500 files or 2 GB a day.
  Abandoned drafts older than six hours are cleared first to make room.

### Upgrading
- **Licence.** The helpdesk needs the Enterprise image and a licence with
  the new `helpdesk` feature. Without it, Get help and the desk stay out of
  the sidebar and the palette, `/help` and `/desk` show the licence page,
  the helpdesk API answers 402, and the helpdesk sweeps do nothing. The
  email template parts, notification policies and personal preferences are
  in every edition.
- **Additive schema, applied on start:** 37 new `hd_*` tables for the
  helpdesk, `email_template_parts` and `email_template_compositions` for the
  email parts, and `user_notify_prefs`, `notify_digest_queue` and
  `notify_digest_state` for notifications. No existing table changes.
  Helpdesk tables stay empty until someone sets up the helpdesk; the starter
  set is added only from the setup checklist.
- **New permissions:** `helpdesk.request` (Get help; every built-in role),
  `helpdesk.agent`, `helpdesk.agent_all`, `helpdesk.admin` and
  `helpdesk.reports` (the Administrator role), and
  `notification.policy_read` and `notification.policy_manage` (the
  Administrator role). Custom roles get none of them, so add **Get help** to
  a custom role whose people should raise requests.
- **New built-in roles:** **Helpdesk agent** (works the queues of the
  helpdesk teams they belong to) and **Helpdesk manager** (every team,
  configuration and reports). An agent also needs membership of a team.
  People who hold helpdesk permissions get the matching desk role until an
  admin assigns one. A custom role you already named "Helpdesk agent" or
  "Helpdesk manager" keeps its people and permissions; its key moves to
  `helpdesk-agent-custom` (or `helpdesk-manager-custom`), and the move is
  audited.
- **Push notifications** need HTTPS (localhost aside) and outbound HTTPS
  (443) to the browsers' push services: `fcm.googleapis.com` (Chrome, Edge
  on Android, Brave), `updates.push.services.mozilla.com` (Firefox),
  `web.push.apple.com` and other `*.push.apple.com` hosts (Safari) and
  `*.notify.windows.com` (Edge on Windows). Push goes through `HTTPS_PROXY`
  when it is set. The push keys are kept encrypted under the master key:
  changing `COMPASSDOCS_SECRET_KEY` without migrating it means agents turn
  push on again.
- **New environment variables, all optional:** `COMPASSDOCS_PUSH_HOSTS`
  (more push service hosts, comma-separated), `COMPASSDOCS_PUSH_SUBJECT`
  (the contact push services see, an `https:` or `mailto:` address;
  recommended, since Safari needs a valid one; by default the custom domain,
  then the site's address, then the SMTP sender) and
  `COMPASSDOCS_HD_ATTACHMENT_MAX_MB` (the largest helpdesk attachment, 25 by
  default) and `DATABASE_POOL_WAIT_MS` (how long a request waits for a free
  database connection before failing, 30000 by default; before 1.19.0 it
  waited forever). Attachments are kept in the uploads volume.
- **Inbound endpoints.** The email webhook
  (`/api/helpdesk/inbound/<secret>`) and the integrations endpoint
  (`/api/helpdesk/intake/<id>`) must be reachable from your mail provider
  and monitoring tools. Treat the email address's secret like a password;
  rotating it stops the old address at once.
- **Check your mail provider's sender results.** Inbound mail is linked to
  an account only when the provider reports SPF, DKIM or DMARC results that
  pass. Postmark and SendGrid report them; on Mailgun, turn on spam
  filtering. Without results, colleagues' mail is treated as outside mail
  until you turn on **Trust sender addresses without SPF or DKIM results**,
  which lets anyone send mail that looks like a colleague's.
- **Emails look different.** Every email gains the Standard header and
  footer on upgrade (see Changed) unless an admin chose otherwise. Check
  Settings → Notifications → Email templates after upgrading if your mail
  must stay plain.
- **Minute-tick sweeps.** Every minute each instance runs the helpdesk's
  sweeps: SLA warnings and breaches, workflow waits, task dues and approval
  reminders, assignment retries and reassignment, scheduled report emails,
  and the clean-up of unused uploads. Each sweep claims its own rows, so
  several instances never double up. The hourly tick also sends the hourly
  and daily email digests.
- **Rolling back to 1.18.4 is safe:** it ignores the new tables. Personal
  notification choices are also written to the old place, so they survive.
  Emails go back to 1.18's layout and to the template wording saved before
  the upgrade, which 1.19.0 reads but never changes; edits made in 1.19.0
  come back when you upgrade again.

## [1.18.4] - 2026-11-06

The document editor moves to Tiptap 3. Nothing changes in how documents
are written, stored or shown.

### Changed
- **The rich-text editor runs on Tiptap 3** (3.33), with tiptap-markdown
  0.9, its Tiptap 3 release. This clears the moderate Tiptap 2 advisory
  (GHSA-cp6q-959q-f8rh), whose fix exists only in the Tiptap 3 major.
  Documents, templates and newsletters are stored as the same Markdown,
  byte for byte: the editor reads and writes every stored body exactly as
  before, and a new round-trip test pins it. The editor looks and behaves
  as it did, from the toolbar to tables, task lists, the link dialog and
  `[[` document links, with the one exception below. Tiptap 3 additions
  that would change a saved document or a keystroke (link titles, table
  cell alignment, image sizes, a trailing empty paragraph, the list
  keymap) stay off. tippy.js and Popper leave the dependency tree. The one
  advisory left is a low KaTeX one that arrives with mermaid.
- **Typing a space at the end of a link ends the link.** Before, the
  space and the words after it joined the link until it was turned off;
  now the link stops where it did. Typing inside a link still extends it,
  and web addresses still link themselves as you type.
- Dependabot proposes Tiptap majors again, as one grouped pull request.
  tiptap-markdown stays patch-only, like the other 0.x packages.

## [1.18.3] - 2026-11-06

People asked to confirm a policy only through a handbook are now reached
like everyone else: they see those policies, are reminded about them and
are counted, and every link takes them into the handbook.

### Changed
- **My policies, the dashboard and the sidebar count** now include
  policies a person is asked to confirm only through a published handbook
  (because they can't open the policy's space). Each such row opens the
  policy in the handbook, at its confirm bar, and names the handbook
  instead of the space. Unpublishing the handbook takes the row away.
- **Requests, reminders, the welcome and bundled mails and the bell**
  reach these people, with links into the handbook
  (`/handbooks/{id}/{doc}#confirm-reading`) and a line naming it: "It's in
  **Employee Handbook**." in the request and due mails, "(in Employee
  Handbook)" in the welcome and bundled lists. When a policy is in several
  handbooks a person reads, the oldest one is used. A link never points
  to a handbook the person can't read, or to a draft one.
- **Email templates** `ack_request` and `ack_due` gain the tags
  `{{handbook_line}}` and `{{handbook_title}}`, both blank for people who
  can open the space. A customised template without them keeps working
  and simply leaves the line out.
- **Remind, the hourly sweep, escalations, Team compliance on the
  dashboard, the team view and the compliance portal** count these
  people, and a group lead can remind them.
- **The Record tab, the portal and the team view** mark them **Through a
  handbook**. The tag names the handbook only to people in its audience
  or who manage it; anyone else reads "a handbook you can't open". On
  your own compliance record such a policy links to the handbook, and
  its space is not named.
- **The roster, matrix and person-record CSVs** append an
  `asked_through` column: the handbook a person is asked through ("a
  handbook" when you can't see which), blank otherwise. Every other
  column keeps its place.

### Fixed
- **The Require readers to confirm switch** could ignore a click made
  while another setting in the Read confirmation popover was saving. It
  now shows as busy until that save finishes.

### Unchanged
- Who can read a document. A handbook still opens its published policies
  only to its own audience.

## [1.18.2] - 2026-11-05

SOPs in handbooks, and policy handbooks in the Claude connector. A
handbook now names SOPs and mixed contents properly, and Claude can read
the handbooks you can read, tell you where you stand, and build draft
handbooks for a person to review and publish.

### Added
- **SOPs in handbooks.** The editor's search filters by **Policies**,
  **SOPs** or **All types** (the panel is now **Add documents**), and
  every count and position names what a handbook holds: "4 SOPs", "SOP 2
  of 4", or for a mix "3 policies and 2 SOPs" and "Document 2 of 5".
  Other document types in a mix are counted as other documents. A
  handbook of policies only reads as before. An SOP that requires
  confirmation is confirmed with the handbook like a policy; one that
  does not is **For information**. The printed copy's cover, running
  header and acknowledgement page name its contents the same way.
- **`list_handbooks`** lists the handbooks you can read and the drafts you
  can edit, with the owner, the status, the number of policies and
  sections, when each was last updated and whether it asks to be
  confirmed as a whole. With the Read confirmation licence it gives your
  own progress (N of M confirmed), and a handbook's editors, and people
  with Read compliance program, also get the audience progress the
  Handbooks page shows. It can be narrowed to one space, to workspace
  handbooks, or to drafts or published handbooks.
- **`read_handbook`** reads a handbook as its reader shows it: the
  introduction, the sections in order and each numbered policy with its
  type, its facts (Owner, Approved by, Version, Effective, Next review,
  Applies to), its In short points, its text and its reader address. Pass
  a document id to read one policy. Access is the reader's: a published
  handbook opens every published policy in it to its audience, even from
  a space they cannot open, a draft is its editors' alone, and an editor
  sees a document from a space they can't add from only as "A document
  you can't open". A long handbook is cut to a text budget and the answer
  names the policies to read one at a time.
- **`handbook_status`** gives your own standing on each policy (To
  confirm, Confirmed, Updated since you confirmed or For information),
  your progress, and whether your whole-handbook confirmation is on record
  for the handbook as it stands. Editors also get the share and number of
  the audience who confirmed it, without names. Without the Read
  confirmation licence it says that confirmation isn't available.
- **`create_handbook`** creates a workspace or space handbook, with the
  same permission (Build handbooks for the owner), checks and limits as
  **New handbook**, optionally with its first sections. It always creates
  a draft and never publishes: the answer links to the editor, where a
  person reviews and publishes it.
- **`update_handbook_contents`** replaces a handbook's sections and their
  documents, with the checks of the **Contents** card's Save, and can set
  **Where people find it** for documents in it, with the permission the
  editor's menu needs. Send the `updated_at` you read and a save made
  after someone else's is refused instead of overwriting it. On a
  published handbook the change is live at once, as Save is; it never
  publishes or unpublishes.
- The connector's handbook changes are audited as the editor's are
  (`handbook.created`, `handbook.contents_changed`,
  `handbook.find_mode_changed`), marked as made through the connector.

### Changed
- **Whole-handbook confirmations check what the person saw.** The confirm
  page sends the statement and the contents it showed, and the server
  compares both with its own before writing anything. Contents changed
  since the page was drawn (a document added for information, a type
  changed) are refused as a changed policy is, and the page refreshes. A
  confirm page left open from before the upgrade refreshes once.
- **A handbook that already holds documents other than policies words its
  statement differently after the upgrade**, for confirmations made from
  then on: "all 3 documents in ... (2 policies and 1 other document)", or
  for two, "both documents in ... (1 policy and 1 SOP)" and "both SOPs in
  ...". A handbook of policies only keeps the 1.18.0 sentence, "all 2
  policies" included, and records already made keep their words.
- In a mix, types other than policies and SOPs are counted as "other
  documents" ("3 policies, 2 SOPs and 1 other document").

### Unchanged
- **No connector tool confirms a handbook or a policy.** Confirmation is
  the person's own, in the app: the answers say where to confirm
  (`/handbooks/{id}/confirm`, or each policy's page).

## [1.18.1] - 2026-11-05

Sign-in quick links move to the top of the artwork, as buttons in a bar
level with the logo.

### Changed
- **Quick links on the sign-in page sit in a bar across the top of the
  artwork.** On screens 1024 pixels and wider, the links an admin marks
  **Sign-in page** are now buttons the height of the logo, each with the
  link's icon, right-aligned in a frosted bar that runs the full width of
  the artwork with the logo on its left. When there are more than fit,
  the row scrolls sideways. The middle of the artwork is clear again, and
  the headline, tagline and caption sit where they did before quick
  links. Over a photo the bar is darker, so the links stay readable.
- **On phones the links sit at the top of the band**, in one row that
  scrolls sideways, with the logo and workspace name below them. The
  sign-in preview and the forced password change show the same.
- Nothing changed in **Settings → Links**: the same links, chosen the same
  way, still open in a new tab, come after the sign-in form for the
  keyboard, are left out of print, and turn solid for reduced
  transparency, more contrast and forced colours. With no sign-in links
  the artwork is unchanged.

## [1.18.0] - 2026-11-05

Policy handbooks. A handbook brings published policies from any spaces
together in numbered sections with an introduction, for people to read as
one, print as a paper copy and, with the Read confirmation licence,
confirm as a whole. Each policy in a handbook can also be kept out of its
space's listings, so readers find it only in the handbook.

### Added
- **Handbooks.** A **Handbooks** page lists the handbooks you can read and
  the drafts you can edit, with the number of policies, the owner, the
  status and a print link. For a handbook that asks to be confirmed as a
  whole, its editors also see progress (Read confirmation licence).
  **Handbooks** is in the sidebar and the command palette for anyone who
  reads a handbook or may build one.
- **Building a handbook.** **New handbook** takes a title, an owner (the
  whole workspace, or one space you manage), an introduction, the
  audience, and two switches: **Ask readers to confirm the whole
  handbook** and **Require a typed signature**. The **Contents** card adds,
  renames and removes sections and moves policies up and down, across
  sections too; **Add policies** searches the published documents you may
  add. One **Save** (or Ctrl/Cmd+S) keeps everything; **Publish**,
  **Unpublish** and **Delete** are named actions and ask first. If someone
  else saved the handbook since you opened it, your save is refused and
  your edits stay on the page until you reload. Every change is audited.
- **The Build handbooks permission** (`handbook.manage`). Held globally,
  as the Administrator role holds it, it builds workspace handbooks and
  handbooks owned by any space. Assigned on a space, it builds handbooks
  owned by that space from the spaces where the person holds it. An editor
  only sees, and can only publish or widen, contents from spaces they
  could add from: documents from other spaces show as "A document you
  can't open", and the audience, owner and Publish are refused.
- **Who reads a handbook.** A draft is its editors' alone. A published
  workspace handbook is read by everyone or by chosen groups. A published
  space handbook is read by everyone who can read the space, or by the
  people in chosen groups who can read it.
- **Handbook access opens its policies.** Anyone who can read a published
  handbook reads every published document in it through the handbook
  (the text, its images and the printed copy), even from a space they
  cannot open. The document's own page keeps the space's permissions.
  Unpublishing the handbook, or taking a document out of it, ends that
  access.
- **The handbook reader**, at `/handbooks/{id}`, with the contents down the
  side (behind a **Contents** button on phones) and one address per
  policy. A policy page shows its type, **Handbook only** where that
  applies, **Policy k of N**, a facts row (Owner, Approved by, Version,
  Effective, Next review, Applies to) from the latest published version,
  an **In short** box, the text, and **Next**. The Owner is chosen as the
  compliance portal chooses it.
- **Read confirmation in the reader** (Read confirmation licence). Each
  policy shows **To confirm**, **Confirmed**, **Updated since you
  confirmed** or **For information**; the contents tick what you have
  confirmed and show your progress, and a confirmation bar under each
  policy confirms it, typed signature and all. After a re-ask, a **What
  changed in version N** box lists the notes since the version you
  confirmed.
- **Confirm the whole handbook** (Read confirmation licence), at
  `/handbooks/{id}/confirm`. Every policy is listed with where it stands;
  one statement and one button confirm every policy still waiting for
  you, each against its current version and exactly as its own card would
  (the same record and `document.acknowledge` audit entry, marked as made
  through the handbook). A policy that asks in its own words is listed
  under the statement and keeps its words on its record. Your name and
  password are asked once when any waiting policy needs a typed signature
  or the handbook's switch is on. Every check runs before the first record
  is written, and a page drawn before a policy changed is refused as
  stale. Once nothing is left waiting, one whole-handbook record (who,
  when, and the policies and versions confirmed) is kept for reporting.
- **Require a typed signature** covers confirmations made in the handbook:
  the whole-handbook confirm and the reader's confirmation bar. Someone
  who reads a policy only through handbooks signs if any published
  handbook they can read that holds it asks for a signature. Confirming on
  the policy's own page follows the policy's own setting.
- **A handbook's audience joins its policies' confirmation audience** (Read
  confirmation licence). A policy set to ask everyone who can see its
  space also asks everyone who reads it through a published handbook, and
  an audience rule may name them. A private-space policy in a handbook for
  everyone therefore asks the whole workspace. Publishing, unpublishing or
  deleting a handbook, changing its audience or contents, and changes to
  its groups or space bring the policies up to date at once.
- **In short and Applies to.** A document's properties have up to five
  **In short** points (200 characters each) and an **Applies to** line
  (200 characters), shown in the handbook reader and the printed copy. On
  live content, changing them needs publish rights.
- **Where people find it.** Each policy in a handbook is **Space +
  handbook** (as today) or **Handbook only**. A handbook-only document is
  left out, for ordinary readers, of its space page and page tree,
  search, Ask, the dashboard, the command palette, `[[` link suggestions,
  related documents, sub-pages and Linked from, space and tag counts, the
  directory, the weekly digest, subscription notices, the public site,
  the Outlook add-in, the chat channel, the Claude connector and the v1
  API. People who may write in its space still see it, marked **Handbook
  only**, and the space page says how many of its documents are. Anyone
  who can open the space can still open it by its link. A handbook-only
  document in no published handbook shows everywhere as usual.
- **The printed copy**, at `/handbooks/{id}/print`: a cover, a contents
  page, each policy on a new page with a running header and its facts and
  In short, and an acknowledgement page to sign. Every page has a footer
  naming the handbook, who printed it and when ("uncontrolled when
  printed") and the page number. A4 or Letter. Every print is audited.
- **Audit actions:** `handbook.created`, `handbook.updated`,
  `handbook.contents_changed`, `handbook.find_mode_changed`,
  `handbook.published`, `handbook.unpublished`, `handbook.deleted` (also
  for each handbook a space deletion removes), `handbook.printed` and
  `handbook.confirmed`.

### Changed
- When a confirmation request is re-opened (an audience comes back, a
  handbook is republished, an account regains access), a confirmation
  that still counts for the current version is kept instead of being
  asked for again. A material change or a re-ask still asks again, and a
  re-enabled account still starts afresh.
- Erasing a person's compliance record also anonymises their
  whole-handbook confirmation records.
- A page header's actions drop onto their own row when they do not fit
  beside the title, instead of pushing the page sideways on a phone.

### Known limitation
- People asked to confirm only through a handbook (who cannot open the
  policy's space) confirm in the handbook. Reminders, **My policies**,
  the sidebar badge, Team compliance and the team view still count only
  people who can open the policy's space.

### Upgrading
- Additive schema, applied on start: `handbooks`, `handbook_sections`,
  `handbook_items`, `handbook_audience`, `handbook_confirmations`,
  `documents.find_mode`, `documents.summary_points` and
  `documents.applies_to`. No new environment variable.
- The Administrator role gains **Build handbooks**. Custom roles do not;
  add it to a role, or assign it on a space, to let others build them.
- Rolling back to 1.17.0 is safe: it ignores the new tables and columns.
  Handbook-only documents show in their spaces again, handbooks are gone
  until you upgrade again, and with the Read confirmation licence the
  hourly sweep closes the requests of people asked only through a
  handbook (their confirmations are kept).

## [1.17.0] - 2026-11-05

A new home dashboard and quick links. Every section is now a tile with its
title inside, in two columns: what changed and what people read on the
left, and the links and people that matter to you on the right. Quick links
learn from what you click, admins can feature links for everyone, and
chosen links appear on the sign-in page across the artwork.

### Added
- **Quick links on the dashboard.** A tile in the right column with three
  groups: **Pinned by you** (links you pinned from the Links page, or your
  own title and http(s) address, up to 12), **From your admin** (links an
  admin features for everyone) and **Most used · last 30 days** (the links
  you clicked most, with counts; while you have little history it fills
  from what is popular across the workspace). A **New** chip marks links
  added in the last week. **Add a quick link** opens a dialog with **From
  the Links page** and **Your own link**; the pencil reorders and removes
  pins, with Undo. Only you see your pins, and nobody is ever shown a link
  they cannot see on the Links page.
- **Link usage.** Clicks on the Links page, on Quick links and on the
  sign-in page are counted without changing where a link points, so
  copying a link still copies the real address. **Settings → Links**
  shows each link's clicks over the last 30 days. Clicks are kept for 90
  days, and an account's clicks lose their name when the account is
  deleted.
- **Featured and sign-in links in Settings → Links.** Each link has a
  **Dashboard** toggle (everyone's Quick links) and a **Sign-in page**
  toggle. Only a link everyone can see may go on the sign-in page;
  restricting a link to groups takes it off. Both are audited.
- **Quick links on the sign-in page.** Up to 8 links marked **Sign-in
  page** sit on a frosted bar across the middle of the artwork on screens
  1024 pixels and wider, and on a strip along the bottom of the band on
  phones, so the artwork still shows through. They open in a new tab, come
  after the sign-in form for the keyboard, are left out of print, and turn
  solid for reduced transparency, more contrast and forced colours. The
  sign-in preview and the forced password change show them too. This is
  the one control allowed on the artwork.
- **My team.** Who you report to, your team-mates under the same manager
  and your direct reports, from the directory's manager field, each linking
  to their profile. Teams presence shows where the Enterprise presence
  feature is on.
- **People this week.** New starters, work anniversaries and birthdays from
  the directory's start-date and birthday fields; a field kept from you in
  the directory stays out of the tile.
- **My training** (Training licence): your open training, overdue first,
  with progress and due dates.
- **Team compliance** (Read confirmation licence): for managers in the
  directory, how many of their direct reports have confirmed the three
  least-confirmed policies; hover a count to see who is still to confirm.
  It follows the **Group leads see policy standing** setting, and always
  shows to people with **Read team policies**.
- **Popular this week.** The five most-read documents of the last 7 days
  that you can read.
- **A status strip** under the greeting with a dot for every tracked
  service and a link to Status. It replaces the problems banner and is left
  out when no service is tracked.
- **Edit dashboard**, beside the date: show or hide each section for
  yourself. A hidden section is not loaded at all.

### Changed
- **Latest in your spaces** is a compact table (document with its type and
  any Draft tag, space, who updated it, when) with a **Following |
  Everything** switch. Following is the spaces you follow and is the
  default when you follow any.
- **Spaces** is one tile with two columns of spaces, each with its document
  count and last update; **New space** is offered to people who can both
  create spaces and manage their members.
- The greeting and Ask bar run full width above the tiles. Announcements,
  newsletters, Needs your attention and Pick up where you left off stay
  above the tiles, as before.

### Upgrading
- Additive schema, applied on start: `link_clicks`, `user_quick_links`,
  `links.dashboard_featured`, `links.signin` and
  `users.dashboard_hidden`. No new environment variable.
- Rolling back to 1.16.0 is safe: it ignores the new tables and columns.

## [1.16.0] - 2026-10-27

Sign-in, redesigned. The sign-in page is a cover beside a calm form
column, the cover drawn from the accent color or from artwork an admin
uploads, with the workspace's own headline and help. When single sign-on
is set up (Enterprise), people enter their email or username first and go
straight to their identity provider or to a password, and the page never
says whether an account exists. The password step accepts an email, and
the forced password change wears the same shell. It also closes older
holes: an email a person typed on their own profile can no longer capture
a colleague's first single sign-on, and a burst of sign-in attempts sent
at once can no longer outrun the lockout.

### Added
- **A new sign-in page.** From 1024 pixels wide, a cover fills the screen
  beside a plain form column; on a phone, or in a narrower window such as
  the full sign-in page opened from the Outlook add-in, the cover is a
  band above the form. The cover carries the logo, the workspace name set
  large (or a headline of your own), a tagline and a caption. Every
  control stays in the form column, the first and password steps (and the
  forced password change) name the workspace ("to continue to Acme"), and
  the column shows the logo and name itself whenever the cover does not.
  With no artwork the cover is drawn from the accent color (a gradient, a
  compass dial and a fine grain) and loads nothing extra. The form comes
  first for the keyboard and for screen readers, and each step has its
  own heading. The artwork steps aside in Windows high-contrast mode, and
  print leaves the cover out and shows the logo and name above the form.
- **Sign-in artwork**, under **Settings → Workspace → Sign-in page**, a new
  page beside Branding and Content. Upload a JPEG, PNG, WebP or GIF of up to
  15 MB, at least 1280 × 720 pixels and at most 100 megapixels; a bigger
  picture is refused with its size in pixels, however big, and a file that
  is cut short is refused rather than shown with a gap. 2560 pixels or wider
  looks sharpest, and a narrower picture gets a warning. CompassDocs stores
  three WebP copies (960, 1600 and 2560 pixels wide) so phones download
  less, keeps only the first frame of an animation and drops location and
  camera data; an upload that fails while they are written (a full volume,
  say) leaves none of them behind. While the picture loads, the page paints
  its average color and a blurred copy, so nothing jumps. **Keep in view**
  picks which of nine points of the picture stays in view when a screen
  crops it, **Artwork side** puts the picture left of the form (the default)
  or right of it, and **Show the name and headline over the artwork** can be
  turned off when the picture already carries your branding (the form then
  shows the logo and name). Text over a photo sits on a shade that keeps it
  readable on any picture, at least 5.8:1 on a pure white one, and darker
  still when the visitor asks for more contrast. Upload and Replace apply at
  once; **Remove artwork…** asks first, because it deletes the files. The
  copies are served before sign-in from `/api/brand/artwork` and cached for
  good, since every upload changes their address.
- **Your own words on the sign-in page.** **Headline** (up to 60
  characters; blank shows the workspace name), **Tagline** (140) and
  **Caption** (80, such as a photo credit) go on the cover. **Example
  email** (64) shows faintly in the empty Email or username field. **Help
  text** (160) and **Help link** (an https:// or mailto: address, which
  turns the help text into a link) replace "Forgot your password? Ask your
  administrator to reset it." under the form, on every step. Text is kept
  without control characters, line breaks or doubled spaces; a value over
  its limit is refused with the field named, never cut.
- **A live preview** of the sign-in page beside those settings, with the
  unsaved changes, at Laptop (1440 × 900), Ultrawide (3440 × 1440) or Phone
  (390 × 844) size, light or dark; **Open full-size preview** opens it in a
  new tab. The preview is the real page answering from a script, and nothing
  typed in it is sent anywhere. It answers with the workspace's own
  providers and **SSO only**, as the page does: try `name@sso.example` for
  single sign-on, `name@both.example` for a choice when two providers are
  set up, or the password `2fa` for the code step (the code is 123456); with
  SSO only on, any other email or username goes straight to the one
  provider, or to a choice of two. Admins who can read the single sign-on
  settings also see **How people sign in**, the routing below in sentences,
  with a warning when SSO is set up but cannot be used yet or when no email
  domains are set.
- **Email-first sign-in when single sign-on is set up** (Enterprise,
  `sso`). The page asks for an email or username, and **Continue** sends
  it on:
  - with **SSO only** on, everyone goes to the identity provider;
  - an email whose domain is listed in a provider's **Allowed email
    domains** goes straight to that provider, whether or not an account
    exists yet, so a new colleague is created on first sign-in (when OIDC
    and SAML both list the domain, the person picks);
  - an existing account that signs in with SSO (named by its username, or
    the one account with that email) goes to its provider;
  - everyone else, an unknown identifier included, is asked for a
    password.

  One provider is followed at once ("Redirecting to Microsoft"), with a
  link after three seconds in case the browser stays put; a choice of two
  is offered as two buttons. The page never reveals whether an account
  exists: an unknown identifier and a password account get the same
  answer, byte for byte, nothing about an account (its name, its status,
  whether it has a password) is ever returned, and an account is read only
  when no setting decides. Those lookups are limited to 20 a minute and
  100 an hour per address, recorded once as `auth.lookup_throttled` when
  the limit engages; someone who reaches it can still open **Other ways to
  sign in**. An empty domain list claims no domain. A workspace without
  SSO, and every Community install, keeps the one form for email or
  username and password and makes no lookup at all.
- **Use a password instead**, under **Continue**, for administrators and
  for accounts that keep a password inside a single sign-on domain; it
  shows the password field without asking the server anything. A local
  administrator is never sent to SSO by an account match, so typing their
  username reaches the password step too. While **SSO only** is on the
  link is hidden, and the break-glass is **`/login?local=1`**: "Sign in
  with a password", the email or username and password form, with **Use
  single sign-on instead** to go back.
- **Other ways to sign in.** On every password step while single sign-on
  is set up, the provider buttons sit in a closed **Other ways to sign
  in** panel under the form, never beside the password field, and it looks
  the same for every account. After a wrong password the page adds one
  sentence pointing there, without naming any account.
- **The sign-in page remembers who signed in last** on this browser: the
  email or username is filled into the empty field on the next visit,
  never submitted and never moving the cursor, with **Not you? Use another
  account** to forget it. It is kept for 180 days in the browser's own
  storage (never a cookie), written after a successful sign-in or just
  before a hand-off to the identity provider.
- **Show password** under the password field (**Show passwords** on the
  forced change), switched back off before the form is sent so the browser
  still offers to save the password, and **Caps Lock is on.** under the
  password field while it is.
- **Confirm an account's email** from **Settings → Users**: each row
  shows the email, an email its owner typed on their profile is marked
  **Unconfirmed**, and **Email…** sets or confirms it (saving it unchanged
  confirms it). Single sign-on links to an unconfirmed email, group sync
  matches it and the directory links a profile by it only after that. The
  chip's tooltip and the dialog ask the admin to confirm only an address
  that belongs to that person, because single sign-on gives the account to
  whoever signs in with it; any other address is changed or cleared
  instead. Recorded as **Changed email**.
- Audit log entries **Uploaded sign-in artwork** (with the picture's
  size), **Removed sign-in artwork** and **Updated the sign-in page** (with
  the fields changed).

### Changed
- **The password step accepts an email.** Sign in with your username or
  with your email address: the username is tried first, then the one
  active account with a password whose email it is. An email that two or
  more active accounts with a password share signs none of them in; a
  disabled account or one without a password (SSO, SCIM) doesn't count.
  The API field is still `username`, so scripts, the Outlook add-in and
  the break-glass `curl` keep working.
- **The forced password change wears the sign-in shell.** After a first
  sign-in or an admin reset, **Set a new password** shows the same cover
  and column, the account in a "Signed in as" row with **Sign out**,
  larger fields, **Show passwords** and a full-width **Set password &
  continue**. A hidden username field lets password managers update the
  right entry. Changing a password from Account → Security looks as it
  did.
- **Outlook add-in:** the sign-in window's field reads **Email or
  username**, and its "use the full sign-in page" link comes back to the
  add-in after signing in.
- The sign-in page's buttons are the large size and its fields 2.5rem
  tall, with 16-pixel text on phones so iOS does not zoom in on focus. The
  form cannot be sent before the page is ready, so nothing typed early is
  lost or sent in an address, and a slow, offline or failed answer is said
  in words ("Couldn't reach the server. Check your connection and try
  again.") instead of failing quietly.
- **An email must be free.** One that another account already uses, as
  its email or its username, is refused with "That email address is
  already used by another account." on **Account → Profile**, and on
  **Settings → Users** by **Add user** and **Email…**. An email now signs
  in, so it has to name one account. **Add user** also refuses an address
  that doesn't look like an email, as **Email…** does.
- **Logo and artwork uploads must state their size.** A request with no
  `Content-Length` (a chunked body) is refused with 411 before any of it
  is read, and one over the limit with 413. The logo upload read a
  chunked body in full before. The settings pages are unaffected.
- **Manage branding** (`workspace.branding_manage`) now also covers the
  sign-in artwork and the sign-in page's text, so a role holding it can
  run the new page. The Workspace section's description and the settings
  search include the sign-in page, and the Branding card links to it.

### Fixed
- A Google or generic OIDC sign-in no longer shows "Sign in with
  Microsoft" and the Microsoft logo: the button reads **Sign in with
  Google** with Google's mark, or **Sign in with single sign-on** with a
  key icon, and the SAML button carries a building icon beside its own
  label.
- A single sign-on error from the identity provider is announced to
  screen readers (an alert, and part of the field's description), and the
  page never sends the person straight back to a provider that just
  failed: one provider waits behind **Continue**. Reloading the page no
  longer shows the old error.
- The recovery code field on the two-factor step opens a keyboard with
  letters on phones. It offered digits only, so a recovery code could not
  be typed there.
- `/login` no longer fails with a server error for an `sso_error` such
  as `constructor` or `toString`, or a repeated one; an unknown code
  shows the general "Something went wrong during sign-in" sentence.
- A Microsoft sign-in on a multi-tenant authority (`common`,
  `organizations` or `consumers`) with no allowed email domains is no
  longer offered: it could never succeed, because the callback refuses
  it. **How people sign in** says what to add.
- A logo, attachment or other upload whose write fails part way (on a
  full uploads volume, say) no longer leaves a partial file behind.

### Security
- **A self-typed email can no longer capture someone's single sign-on.**
  Any local account could type a colleague's address on its profile; the
  colleague's first SSO sign-in was then linked to that account (the
  oldest account with the email won), synced groups matched it by email,
  and the directory linked it to the colleague's profile. Accounts now
  record whether their email was typed by their owner. Until an
  administrator confirms such an email (see Confirm an account's email),
  SSO never links to it, Entra and Google group sync never match it, and
  **Auto-link directory** and directory sync never link a profile by it.
  An email that more than one account has is never linked either, and
  group sync matches an email only when exactly one account has it
  confirmed; an administrator changes or clears the address on the other
  accounts, since **Email…** refuses an address another account uses.
  Directory links already made are kept. Present since profile emails
  became editable; the Enterprise image carries the SSO and Google side.
- **A sign-in for an unknown account takes as long as a real one.** An
  unknown, disabled or password-less account failed without the password
  check, about 49 ms sooner, which told an attacker that the account did
  not exist or could not use a password. Every failure now spends the same
  check, and the password step reads the database once whatever was
  typed, so an email that belongs to an account costs no extra query.
- **The sign-in throttle keys on what was typed**, as in 1.15.0, and is
  checked before any database read, so a lockout never shows which
  account an email belongs to. A username and its email each get five
  attempts per address, within the 30-per-address limit. A lock engaged
  by the typed signature or a password change, which count against the
  username, holds for signing in with the username, not with the email.
- **A burst of sign-ins can no longer outrun the lockout.** The throttle
  was checked before the password and the failure counted after it, so
  attempts sent at once all passed the check: one address could try far
  more than five passwords for a name, or 30 in all, in each 15 minutes,
  and wrong two-factor codes likewise. Each attempt is now counted as it
  starts and given back when it does not fail. Present before 1.16.0.
- **A name signs in only as the throttle counts it.** The account was found
  with the database's case folding and the attempts counted with the app's,
  which differ on a UTF-8 database (as the bundled one is): a dotted capital
  I (İ) in place of an i signed in as the plain name with five attempts of
  its own, for each such spelling. A spelling the two fold differently now
  signs nobody in. Present for usernames before 1.16.0.
- **Changing your password is throttled and audited.** Account →
  Security and the forced change check the current password, and a wrong
  one was refused without limit and without a record. Wrong ones now count
  against the username and address, with failed sign-ins under the
  username and wrong typed signatures: five in 15 minutes lock all three
  for 15 minutes (429). Each is in the audit log as `auth.login_failed`
  with `via: change_password`, and the lock as `auth.lockout`. Present
  before 1.16.0.
- **Wrong two-factor codes are in the audit log** as `auth.login_failed`
  with `stage: two_factor`, as well as counting towards the lockout as
  before, and the lockout they cause is recorded as `auth.lockout`.
- **An identifier over 254 characters**, the longest email address, is
  refused on the sign-in and lookup routes ("Invalid username or
  password." on sign-in), so it never reaches the throttle, an account
  read or the audit log.
- The lookup accepts only a same-site JSON `POST`, sets no cookie, writes
  no audit row per lookup and is never cached, and it carries the typed
  identifier only in that JSON body, never in its address. When an email
  routes to Microsoft or another OIDC provider, the address that starts
  single sign-on carries it as `login_hint` for the provider, so a proxy
  that logs query strings sees it there; the SAML start carries none.
  That address is built on the server and always stays on this site.
- **Dependencies:** `undici` 8.12.3 (CVE-2026-109869 and other advisories:
  denial of service through excessive content encodings and unbounded
  buffers, certificate checks dropped in some agents, cache poisoning on
  cross-origin redirects), used for outbound webhooks and fetches; and
  `nodemailer` 10.2.1 (address parsing that could add a recipient the
  header did not name).

### Enterprise image
These ship from the Enterprise overlay, in the 1.16.0 Enterprise image.
- **The identity provider no longer asks for the email again.** The OIDC
  start passes the email typed on the sign-in page as `login_hint`, plus
  `domain_hint` on a multi-tenant Microsoft authority and `hd` on Google
  when the domain is allowed, so Microsoft and Google go straight to that
  account. It is a hint only: the callback still signs in whoever the
  provider returns and still checks the allowed domains.
- **SAML sign-in survives the identity provider's post back.** The SAML
  flow cookie is now `SameSite=None; Secure` on HTTPS, so the provider's
  cross-site `POST` to the ACS carries it. Browsers leave a `SameSite=Lax`
  cookie off such a post, and the sign-in ended in "The sign-in attempt
  expired or was tampered with." Without HTTPS it stays `Lax`.
- **Single sign-on links only a confirmed, unique email.** On a first
  OIDC or SAML sign-in, an existing account is linked by email only when
  exactly one account has that email and its owner did not type it on
  their profile. Before, the oldest account with the email was linked.
  A refusal still refuses, but the sign-in page now says which cause it
  was, each in its own sentence: the one account with the email has an
  address its owner typed (`link_unconfirmed`), more than one account has
  it (`link_ambiguous`), it is an administrator's (`link_admin`), or it is
  linked to another provider (`link_other_provider`). Each refusal is in
  the audit log as **Refused a single sign-on link**
  (`auth.sso_link_refused`), with the provider, the cause and the account
  that blocked it.
- **A linked account's email confirms itself.** When an account already
  linked to single sign-on signs in and the provider asserts the same
  email, an **Unconfirmed** mark on it is cleared.
- **Google group sync matches members by their Google user id**, which
  is how an account linked through Google sign-in is recorded, and
  otherwise by an email exactly one account has confirmed, never one its
  owner typed. Before, it matched by email alone.

### Upgrading
- One schema change, applied on start: `users.email_self_set` and two
  indexes, on `lower(username)` and `lower(email)`. No new environment
  variable. The sign-in page's settings are new keys in the settings
  table, and its artwork lives in the uploads volume beside the logo, so
  backups cover both. A workspace without single sign-on gets the new
  page with the same one form.
- Password (local) accounts whose owner changed their email on their
  profile, as the audit log recorded, start **Unconfirmed**. An account
  already linked to single sign-on is not marked: its owner could no longer
  edit the email, so it is the one the identity provider matched. With
  single sign-on, synced groups or directory sync, check
  **Settings → Users**: confirm with **Email…** only an address you know
  belongs to that person, and change or clear any other. Until then SSO will
  not link the account on a first sign-in, Entra and Google group sync will
  not match it by email, and the directory will not link a profile by it.
  Links made before the upgrade, to SSO or to a directory profile, are kept,
  so also look through the audit log's **Updated own profile** entries for
  an email changed to someone else's address.
- Two accounts may already share an email, since nothing checked before
  1.16.0. Such an email is never linked to single sign-on, and it signs
  neither in when both are active and have a password; give each its own
  with **Email…** (or clear it on all but one).
- With single sign-on, add your email domains under **Settings → Single
  sign-on** (**Allowed email domains**, on the OIDC and the SAML panel) so
  new colleagues go straight to SSO; with none listed, only existing SSO
  accounts are sent there and everyone else is asked for a password.
  **Settings → Workspace → Sign-in page** shows how people will sign in.
- With **SSO only** on, bookmark `https://YOUR-HOST/login?local=1`: it is
  the password sign-in when the identity provider is down or
  misconfigured. SSO only removes no password, so anyone who has one,
  administrators included, can still sign in there.
- Rolling back to 1.15.0 works: it ignores the new column, indexes,
  settings keys and artwork files. While rolled back, anyone with a
  password account can again put any email on their profile, and it is
  not marked **Unconfirmed**. Upgrading again does not re-check, because
  the audit-log backfill runs only once, when the column is added. After
  a re-upgrade, review the audit log's **Updated own profile** entries
  from the time on 1.15.0, and change or clear with **Email…** on
  **Settings → Users** any email that isn't that person's own.

## [1.15.0] - 2026-10-23

Directory: download links. Copy a link to an export, put it in an email or
on an intranet page, and whoever clicks it signs in and gets the file.

### Added
- **A download link for every export preset.** Settings → Directory → Export
  has a new **Download link** card under each preset: pick PDF, CSV or
  contact cards (.vcf), then **Copy link**, or open it in a new tab to try
  it. A preset that makes one file per section sends its PDF and CSV as a
  ZIP, and the picker says so. On the
  Directory page, **Export → Copy download link…** does the same for
  anyone who can export, with the preset to pick. The link is built on the
  workspace's custom domain when one is set.
- **Clicking the link signs you in, then downloads the file.** The link
  opens `/directory/download/<preset>`: a signed-out visitor goes through
  sign-in (password, SSO) and comes back to it, and the page starts the
  download at once. It says "Preparing your PDF…" while the file is made,
  then "Downloaded" with the file name once it is in the downloads folder,
  with **Back to home** to the dashboard and **Download again**. A direct
  link sits under the status, while the file is made and after, for a
  browser that blocks the automatic download; taking it hands the download
  to the browser, which reports it. Coming Back to the page from home shows
  "Downloaded" again rather than downloading a second copy; reloading the
  page, or opening the link again, downloads a fresh one.
- The file is made for whoever opens the link, from what their own
  account can see: the same columns, people and restrictions as their own
  Export menu, never the copying admin's. A link carries no secret and
  grants nothing; an account that cannot read the directory is told so.
- A link to a preset that has since been deleted says "This download link
  no longer works" with a way to the directory, instead of quietly serving
  the default preset. A refusal (the export rate limit) or a transfer cut
  off half way is said in words with **Try again**; a session that expired
  goes back through sign-in.
- The audit log's "Exported directory" entry carries `via: "link"` for an
  export made through a link.

### Changed
- A new preset made in the editor is given its id by the server when it is
  first saved, from its name, so its link reads
  `/directory/download/front-desk-list` rather than the placeholder it had
  before ("new-export-3"). The id avoids every live preset's id and every
  deleted one (the workspace now keeps a list of the last thousand deleted
  preset ids), so a link to a deleted preset never starts serving a preset
  made later. A saved preset keeps its id for good: renaming it never
  breaks a link already sent. Through the API, a preset sent without an
  `id` is named the same way; one sent with an id keeps it, which can bring
  a deleted id, and its links, back on purpose. Saves of the presets now
  run one at a time.

### Fixed
- Saving presets whose ids repeated in a particular way (`a`, `a-3`, `a`)
  no longer hangs the save: the duplicate is numbered past a suffix that is
  itself taken.
- Recipients typed into a preset's **Send to** box count as an unsaved
  change at once, so **Save** (and Ctrl/Cmd+S, even with the box still
  focused) saves them.

### Security
- Next.js 16.4.2 (from 16.3.8): fixes two critical advisories,
  unauthenticated remote code execution in the image optimization API with
  SVG files (GHSA-2464-fhr4-w9xw) and in `use cache` functions returning
  typed arrays (GHSA-673q-mjm6-r5xr), and a denial of service through
  Server Actions (GHSA-p3m5-59mp-jv5r).
- DOMPurify 3.4.17 (through Mermaid): fixes a critical SAFE_FOR_TEMPLATES
  bypass in shadow-root content (GHSA-cg2g-xh64-v4q7) and a high IN_PLACE
  hook issue (GHSA-mrv2-3pqr-j5jr).

## [1.14.1] - 2026-10-21

Directory: an assistant written as an AD distinguished name with a
"Last, First" name now links to the right person.

### Fixed
- **An assistant named by a distinguished name with a comma in it now
  links.** AD's `assistant` attribute, synced through a directory
  extension, holds the assistant's distinguished name, and a CN in the
  "Last, First" form is escaped in it: `CN=Ruiz\, Dana,OU=Staff,…`. The
  resolver cut the name at the escaped comma and read the pieces on their
  own, so such an assistant linked nobody, or, when a piece such as `Dana`
  happened to be someone's mail nickname or SAM account name, the wrong
  person; assistants with a "First Last" CN were unaffected. The CN is now
  read with its escapes (`\,`, the hex form `\2C`, the older quoted
  `CN="Ruiz, Dana"`, and the CN's OID `2.5.4.3=`).
- **A distinguished name matches the exact account it points at.** Whenever
  a people field is mapped from Microsoft, the sync also asks Graph for each
  person's `onPremisesDistinguishedName`, `onPremisesSamAccountName`,
  `onPremisesUserPrincipalName`, `mailNickname` and `proxyAddresses` (Graph
  returns them only when asked), and the resolver indexes the person's own
  DN, compared in one canonical form whatever escape spelling either side
  used. A DN now names its account even when two people share the name or
  the CN is not the Entra display name, and an assistant given as an
  on-premises sign-in name resolves too. A DN that is nobody's own (an
  assistant who moved OU while the attribute kept the old DN, a shortened
  DN) still falls back to its CN as a display name, as before.
- **Several distinguished names in one value are told apart.** A
  multi-valued people attribute (AD's `secretary`, a multi-valued
  extension) is now stored with "; " between its values and keeps up to
  4,000 characters, cut only between values; a value is read DN by DN,
  including a DN after an address or a name, and a DN that matches nobody
  is reported once, whole, instead of as its pieces.
- **A SAM account name or mail nickname two people hold links nobody.**
  They are unique only within one AD domain; such a value is reported as
  shared, like a shared display name, instead of linking whichever person
  came first. An on-premises sign-in name or alias never takes an address
  from the person whose primary address it is.
- People columns in a CSV import resolve with the same stored handles as
  the sync (rows still match existing people by email, then by name). The
  sync panel, the health card, the sync report email and a mapping's
  preview separate their samples with " · " or "; ", so a DN's commas no
  longer run into the next sample.
- Letter case was never the cause and is unchanged: every handle and value
  is compared lowercased, so a case-only difference between AD and Entra
  (which Entra Connect does not carry over) cannot break a link. The
  directory guide now says so.

### Upgrading
- Nothing to do. The first directory sync after the upgrade fetches the
  extra properties and fills the missing links; until then the stored
  records match "Last, First" DNs by name. A multi-valued people field
  shows its values with "; " between them once, in the next sync's preview.
  A value that linked an arbitrary one of two people sharing a SAM account
  name or nickname is reported as shared instead. No schema change;
  rollback to 1.14.0 is supported (the extra properties are ignored and
  such DNs stop matching again).

## [1.14.0] - 2026-10-21

Read confirmation, part six: program operations and evidence. The portal
says what to do next (a needs-attention queue, seven tiles and stacked
bars), the programme is snapshotted every month with a SHA-256 an auditor
can verify, bundled as one audit package and summarised in a scheduled
report, every person has one compliance record, group leads see where
their team stands and get one weekly digest for both programmes,
compliance managers act in bulk across policies and people, policies are
grouped into sets for onboarding and the annual cycle, and five policy
events reach chat channels with counts only (Enterprise, `policy_ack`).

### Added
- **The portal knows what to do next: a Needs attention queue on
  Compliance › Overview.** Under the tiles, one row per person and reason
  over the live policies (published, required, not retired), computed in
  one set-based pass and worked to zero: the person (linking to their
  compliance record), the policy (linking to its Record tab) and a reason
  chip, decided in this order: **Overdue · 29 Oct 2026** (the due date and
  the policy's grace have passed), **Escalated** (the escalation has fired
  and still stands), **Never opened** (asked more than 14 days ago and no
  view of the document since the ask), **Opened, not confirmed** (asked
  more than 14 days ago, opened since, still unconfirmed); plus every
  **Standing exemption · review** (an exemption with no end date that has
  stood for more than twelve months, with its reason) and two policy-level
  rows from the decisions ledger that lead the list: **Confirmed text
  drifted 7.8% since v12** (kept edits moved the text past the re-ask
  threshold, the drift measured against the version people confirmed) and
  **Kept against the suggestion 3 times** (three or more kept edits since
  the last ask went against the heuristic's advice), each with **Ask
  everyone to re-confirm…** as its action. The people follow in the order
  above (overdue by due date, the rest by how long they have waited), up
  to 200 rows; the header counts what is hidden: **showing 12 of 19 · 7
  snoozed** (**showing 19 of 19** when nothing is cut; no count line on
  an empty queue). Compliance managers act per row: **Remind**, **Extend 7
  days** (with Undo), **Snooze** (out of the queue and no automatic
  reminders for a week, with Undo; nothing else changes), **Exempt…** (the
  roster's reason and optional end date, with Undo) and, on a standing
  exemption, **Remove exemption** (with Undo). An empty queue reads
  **Nothing needs attention.** In the API, `GET /api/admin/compliance`
  carries `attention: { rows, total, snoozed }` with `reason` one of
  `overdue`, `escalated`, `never_opened`, `opened_not_confirmed`,
  `standing_exemption`, `drifted`, `kept_n`, and `total` counted before
  the limit. A person's latest view is read through `idx_views_doc_user`,
  one index probe per row, never a scan of the document's view history.
- **Snooze hides a row from the queue, and nothing else.** A row whose
  snooze is still running leaves `attention.rows` and is counted in
  `attention.snoozed`. It stays in every number: the Overdue tile, the
  policy's and the person's overdue counts, the roster, the exports and
  the snapshot never look at a snooze, so nobody can snooze the
  organisation to zero overdue. The Overview's Snooze tooltip reads **Hide
  from this queue for 7 days**, and while a snooze hides rows the card
  ends with the sentence that it changes nothing else.
- **Seven tiles on the Overview, and the people behind Overdue.** The
  tiles are **Policies**, **Compliance** (%), **Overdue** (in the error
  ink above zero, with **17 people** under the number), **Due in 7 days**,
  **Pending** and **Exempt**, over the live policies, with
  **Re-confirmation due in 30 days** kept as a seventh; the grid holds
  seven across on a Wide page and five and two on a Normal one. `kpis`
  gains `overdue_people` (the people with at least one overdue row),
  `due_7d` (open, unconfirmed rows whose deadline falls inside the next
  seven days), `pending` (the new name of `outstanding`, which stays),
  `exempt` (exempt rows of active accounts on the live policies, outside
  every denominator), `escalated`, `snoozed` and `drifted` (live policies
  whose confirmed text drifted past the re-ask threshold). Paused and
  retired policies are outside every new sum, as they are outside the old
  ones.
- **A stacked bar on every live Policies row.** Confirmed (accent),
  pending (slate), overdue (red) and exempt (hatched, beside the
  denominator, so it reads in dark mode and on paper), with the legend
  **312 confirmed · 88 pending · 12 overdue · 4 exempt** under it and the
  same four numbers as the bar's accessible name. `docs` rows of the
  portal payload carry `confirmed`, `pending`, `overdue` and `exempt`
  (confirmed and pending partition the people the policy asks; overdue is
  the late part of pending; exempt sits outside the denominator), plus
  `last_reminded_at` (the manual Remind or the sweep's newest stamp,
  whichever is later), `owner_user_id` / `owner_name` (the policy's own
  owner, else the space's Policy owner, else whoever switched the
  requirement on, passing over anyone who is not an active account),
  `edit_default` (`ask` | `material` | `reset`), `overdue_grace_days`,
  `kept_since_reset` and `set_names`; `users` rows carry `exempt` beside
  `overdue`.
- **Sort, "In set" and a filter above the Policies rows.** **Sort** offers
  Most overdue (the default), Lowest compliance, Due soonest and Title
  A-Z; **In set** appears once any live policy belongs to a set and
  narrows the list to that set's policies; **Filter policies** narrows by
  title, space, owner or set name with its live **3 of 28 policies**
  count.
- **The owner, the kept edits and the set on the Policies row.** The first
  meta line ends **· owner Priya Shah**; the second ends **· 3 edits kept
  since v12** once an editor has kept an edit since everyone was last
  asked; each set a policy belongs to is a neutral chip with the set icon,
  **New starter onboarding**, beside the edit-default chip.
- **One Export menu on Policy progress.** For `compliance.export` holders,
  **Export** opens a menu: **Matrix CSV**, **Ledger CSV**, **Audit package
  (ZIP)** and **Print…** last. Each download is an audit row, as before.
- **Standing, Show and a filter on Compliance › People.** Each person's
  row ends with a Standing chip: **Compliant**, **3 outstanding** or **2
  overdue**; a **Show** control (All / Outstanding / Overdue / Compliant)
  and **Filter people** (name, username or role) with its live count sit
  above the table, which pages past 50 rows. The person's name links to
  their compliance record (`/compliance/person/{id}`).
- **The matrix CSV says where everyone stands.** `GET
  /api/admin/compliance?format=csv` ends every row with two new columns
  after the five of 1.13.0: `status` (`confirmed` | `pending` | `overdue`
  | `exempt`, the same rule as the tiles and the bars, with the policy's
  grace applied; a former-staff row reads `confirmed`) and `set` (the
  policy's sets, joined with "; "); the per-policy CSV appends `set`.
- **Tamper-evident snapshots of the read confirmation programme, on
  Compliance › Evidence.** A snapshot is the whole programme serialised
  once to stable JSON text (`format: compassdocs-compliance-snapshot/1`:
  the settings in effect, the totals the Overview's tiles show, every
  policy with the version people are asked to confirm and its SHA-256,
  the matrix (one cell per policy and person with status, source, dates,
  deadline, snooze, exemption and removal), every current confirmation
  with its version, hash, signature, identity proof, statement, reading
  evidence, IP and user agent, the decision ledger, the notice log folded
  per person, and the row count and SHA-256 of the full ledger, hashed but
  not embedded). Keys are in a fixed order, arrays by id, dates ISO, so
  the same data serialises to the same bytes; the SHA-256 is computed over
  exactly that text, stored verbatim (`compliance_snapshots.data`) and
  downloaded verbatim with the hash in `X-Content-SHA256`, so `sha256sum`
  on the file reproduces it. Three kinds: **manual** (**Take snapshot
  now** for `compliance.program_manage`, toast "Snapshot stored · sha256
  {prefix}"; `POST /api/admin/compliance/snapshots` answers `{ ok, id,
  sha256 }`), **monthly** (the hourly orchestrator takes one per calendar
  month, UTC, claimed through a partial unique index so exactly one
  instance stores it) and **retirement** (one per policy, scoped to it,
  written by Retire policy after its commit; a snapshot that fails never
  fails the retire and is audited as `ack.snapshot_failed`). The Evidence
  page (`/compliance/evidence`, for `compliance.export` holders; the tab
  sits after Sets) lists every stored snapshot newest first: Taken (and
  who took it, or "automatic"), Kind (Monthly with its period, Manual,
  Retirement with the policy's title), the SHA-256 prefix with a copy
  control for the whole hash, **Verify** (`GET …/snapshots/{id}?verify=1`
  recomputes the hash over the stored text: "Hash matches", or "Hash does
  not match the stored record") and a download named for the row
  ("Download snapshot 2026-09"); paged at 25 rows; "Monthly snapshots
  start automatically; take one now for a point-in-time record." until
  the first one; the controls hide on paper and the record stays. `GET
  /api/admin/compliance/snapshots` lists the newest 100. Every snapshot is
  audited as `ack.snapshot` {snapshot_id, kind, sha256, period |
  document_id}.
- **The audit package: one ZIP, streamed, with a hash manifest.** `GET
  /api/admin/compliance/audit-package` (`compliance.export`; **Audit
  package (ZIP)** on the Evidence page, with the latest monthly snapshot's
  SHA-256 prefix printed beside it, the latest of any kind until a month
  has passed) bundles everything an auditor asks for: `summary.json` (a
  snapshot of the same instant), `matrix.csv`, `acknowledgements.csv`
  (the full ledger, written from a cursor 500 rows at a time and never
  built in memory), `decisions.csv`, `waivers.csv` (the exemptions),
  `notices.csv`, `audit-extract.csv` (every `ack.*` audit row plus the
  three legacy `document.acknowledge` / `document.ack_required` /
  `document.ack_removed` keys), one folder per policy
  (`policies/{id}/policy.json` with the settings in effect, `roster.csv`,
  `history.csv`, `waivers.csv`, `decisions.csv` and `versions/v{N}.md` for
  every version a current confirmation or a decision cites, read from the
  version history or, for a purged policy, from the archived texts, so
  its SHA-256 in the manifest equals the rows' `content_sha256`), every
  stored snapshot under `snapshots/` and `manifest.json` last
  ({generated_at, app_version, workspace, files: [{name, sha256}],
  generated_by}), so `sha256sum -c` against the manifest verifies the
  whole bundle and the manifest's hash of `acknowledgements.csv` equals
  `summary.json`'s `ledger_sha256`. The audit row `ack.audit_export`
  {format: "package", bytes, policies} is written once the stream has
  closed, with the size that went out.
- **A policy's own package.** `GET
  /api/documents/{id}/acknowledgements?format=package` is the same ZIP
  scoped to one policy (its rows, its ledger, its decisions and notices,
  its audit rows, its retirement snapshot and the texts its confirmations
  cite), so an exporter can hand an auditor one policy's bundle. It
  takes the roster permission the record page takes plus
  `compliance.export`, exactly as the ledger CSV does (the file carries
  IPs and user agents); audited as `ack.audit_export` {format:
  "package", document_id, bytes, policies: 1}.
- **The scheduled programme report, from a card on Program settings.**
  Settings key `ack_report` = `{ enabled, cadence: "weekly" | "monthly",
  recipients: [user ids] }`, read and written through `GET` / `PUT
  /api/admin/compliance/report` (`compliance.export` to read,
  `compliance.program_manage` to write; the GET names the recipients and
  when the report last went out; the PUT takes any subset, refuses the
  first problem with 400 before anything is written (an unknown key, a
  wrong type, "weekly or monthly", up to 50 recipients, "Every recipient
  must be an active account."), and audits each changed key as
  `ack.report_settings` {key, from, to}); `PUT
  /api/admin/compliance/settings` accepts the same `ack_report` object
  with the same checks, "Every recipient must be an active account."
  included, before anything is written. The **Compliance report** card
  under Compliance › Settings (**Send the compliance report**, **Weekly
  (Monday)** / **Monthly (with the snapshot)**, a Recipients picker over
  active accounts, with when the report last went out) saves through the
  report's own route inside the page's one Save; a report that is on
  needs at least one recipient before Save enables. Weekly, the first
  hourly tick of each ISO week (UTC) sends it, claiming the week
  (`ack_report_week`) only after SMTP is found configured and at least
  one recipient is still an active account with an address, so neither
  an unconfigured workspace nor a list whose accounts were all
  deactivated since the save burns the week; monthly, it rides with the
  monthly snapshot and carries that snapshot's hash. The body is the new
  editable template **Compliance programme report** (`ack_program_report`:
  `period`, `summary`, `snapshot_sha256`, `snapshot_label`, `portal_url`,
  `org_name`), the summary being "- **28** policies · **94%** compliance
  (1,412 confirmed, 61 pending, 23 overdue, 9 exempt)", "- **17** people
  overdue · **4** escalations this period · **6** new joiners enrolled ·
  **3** exemptions granted · **4** standing exemptions older than a year"
  (a new joiner is an account created in the period and enrolled in it,
  whether the space or an onboarding set admitted them), "Lowest
  compliance:" (the five live policies with the lowest share confirmed)
  and "Deadlines in the next 14 days:" (per policy, how many people and
  the earliest date). Each send is audited as `ack.report_sent` {period,
  cadence, recipients, sent, snapshot_sha256}.
- **Erasure reaches the snapshots.** Anonymising a person's compliance
  record now also rewrites every stored snapshot that named them (their
  own rows by id: name, username, address, signature, IP and user agent;
  and any value equal to their name or address anywhere in the text), in
  the same transaction, re-serialised the way snapshots are written and
  re-hashed; each rewrite writes `ack.snapshot_rewritten` {snapshot_id,
  user_id, previous_sha256, sha256}, saying the original hash no longer
  applies, and `ack.anonymised` carries the count as
  `snapshots_rewritten`. The name of whoever took a manual snapshot
  (`taken_by_name`, the Evidence page's "by {name}") becomes the alias
  too, and the person's own confirmations now lose their typed signature
  and their browser's user agent as well as their name, address and IP
  (the ledger CSV carries both; an unsigned row still reads unsigned).
- **A per-person compliance record.** `/compliance/person/{id}`, and
  `/compliance/person/me` for your own: everything one person must
  confirm, has confirmed and was told. **Current requirements** is one row
  per open or exempt assignment on a live policy: the policy, its space
  and sets, the standing `confirmed` / `pending` / `overdue` / `exempt`,
  how and when the person was assigned ("by group", "named person", "by
  role", "by hand", "new joiner", "Onboarding set", "everyone in
  Security space", "re-confirmation cycle"), the deadline, the current
  confirmation with its version (marked "(inferred)" for confirmations
  from before 1.10.0, through `version_source`), hash, typed signature,
  identity proof, read time and reached-end report, the IP where the
  viewer may see it, the exemption, a snooze and a per-person re-ask with
  its reason; **Prior confirmations** are the confirmations a later cycle
  replaced, each with what replaced it ("Superseded by: v13 on 3 Sep
  2026 - "Section 4 now covers contractors"", "annual re-confirmation on
  1 Oct 2026", or the person's own later confirmation), assignments
  closed when the person left an audience ("Required 1 Mar to 30 Sep
  (left Engineering)"), open rows on a policy that stopped asking (its
  requirement switched off, or the policy paused or trashed with it on),
  marked **No longer required** and reading "Required from 1 Mar 2026"
  with the standing frozen when it stopped, so a confirmation the ledger
  still carries stays on the record, and rows on retired policies with
  the standing frozen at retirement; **Notices** is the notice log for the
  person, newest first.
  CSV beside Print; the printed page carries "Generated {date} by {viewer}
  · CompassDocs {version}". The API is `GET
  /api/admin/compliance/people/{id}`, answering `{ person, current,
  history, notices, hidden, viewer_kind }` (`{id}` may be `me`; any
  signed-in account may ask; 402 without the licence); `?format=csv`
  downloads the same rows as a 21-column file (`policy, set, status,
  source, assigned_at, removed_at, due_at, acknowledged_at, version,
  version_id, version_source, content_sha256, signed_name,
  identity_proof, read_seconds, reached_end, ip, exempt_reason,
  exempt_by, exempt_until, superseded_by`; a row whose policy stopped
  asking reads "no longer required" in the last), and every download writes
  `ack.record_exported` ("Exported a person's compliance record") with the
  person, the number of rows, the viewer's kind and the hidden count,
  before the response streams.
- **Who sees whose record, decided in SQL.** Four kinds of viewer, in this
  order: the person themselves and holders of the Compliance section see
  every row; a lead of a group the person belongs to (when the Program
  setting **Group leads see policy standing** is on) and a holder of
  `compliance.team_read` (for anyone in a group, as the team page lists
  them, so its links never answer 404) see the person's policies in
  spaces they can read; a holder of `document.ack_roster_read` on a space
  opens the record of someone with an assignment or a confirmation on a
  policy in that space and sees the person's policies there (a global
  grant opens anyone's); anyone else is answered 404 "No such person."
  (Page not found), the same answer an unknown id gets. The filter runs
  inside every query (the current rows, the history, the notices), so a
  lead's page, JSON and CSV never carry a private-space
  policy's title, address or row: a policy the viewer may not see counts
  only in `hidden` ("2 policies you can't view"). The recorded IP address
  is carried only on rows whose space the viewer holds
  `document.ack_roster_read` on, or when the viewer holds
  `compliance.export`; it is `null` otherwise, for the person's own record
  too.
- **Actions on the record** (`compliance.program_manage`): **Remind about
  everything outstanding** (one bundled reminder through the bulk
  endpoint's `remind_people` over every open row, in one call; a policy
  that reminded them within the hour is skipped), **Ask to re-confirm…**,
  **Exempt from…**, **Extend…** and **Remove exemption**, each over the
  policies it applies to, asking in the same words as the Record tab and
  offering Undo in the toast; administrators who may delete accounts also
  see **Anonymise compliance record…** here.
- **Links to the record**: the Record tab's and the portal's roster rows,
  the People page, the needs-attention queue, the team view, the Users
  page's **Compliance record** button, **View your record** on the
  confirmed card at the end of a policy, and **Your record** on My
  policies.
- **A team view for group leads: Compliance › Team.** Leading a group (the
  same group leads Training uses) now opens where that group's members
  stand on the policies that ask them: one card per led group ("{n}
  members · {m} confirmed · {k} open", with an **{x} overdue** chip when
  anyone is), a table of Person (a link to the person's compliance
  record), Policy, Status (Confirmed / Pending / Overdue / Exempt), Due
  and Actions, and a **Show** control (All / Open / Overdue), scoped to
  the spaces the lead can read: a policy a member owes in a space the
  lead cannot see is a count on the member's row (`hidden_count`, "and 2
  policies you can't view") and never a title; a member with nothing to
  confirm still appears once. `GET /api/compliance/team` answers
  `{ groups: [{ id, name, members, confirmed, open, overdue }], rows }`,
  each row with its status, due date, confirmation date, last reminder
  and `may_remind` (whether this viewer may remind it). The **Team** tab
  appears in the Compliance section's row for anyone the page opens for:
  leads when Program settings allow, and `compliance.team_read` holders
  (who see every group; with no groups in the workspace they read "You
  don't lead any groups yet."). The view is an **opt-in for upgraded
  workspaces**: Program settings → *Group leads see policy standing*
  (`ack_defaults.leads_see_policies`) is off for a workspace that had
  saved program settings before 1.14.0 and on for a new install, because
  widening what every existing lead can see is a permissions change.
- **`compliance.team_read`** ("Read team policies": see policy standing
  for groups you lead), the policy twin of `training.team_read`: held by
  the Compliance manager role, grantable to any role, and opening every
  group for a holder, setting or not. In the catalog under `compliance`.
- **A lead's Remind, one person at a time.** `POST /api/compliance/team
  { assignment_id }` queues one reminder for that person through the
  outbox (a manual reminder from the lead, delivered within the minute,
  never coalesced), stamps the row's reminder date and count, and is
  audited `ack.reminder_sent` with `{ by: "lead", user_id, assignment_id
  }`. It is governed by the row's own cadence, not the portal's
  per-document hour: inside the policy's *days between reminders* (the
  policy's number, else the space's, else the workspace's, else 7) it
  answers 429 "{Name} was reminded {n} days ago." ("earlier today" on the
  day), which the page shows as its toast; the success toast reads
  "Reminder queued for Ana Ruiz.". A lead reminds only members of groups
  they lead (403 "You can only remind members of groups you lead."); a
  programme manager may remind anyone the view shows. On a row the
  viewer may not remind (a `compliance.team_read` holder who is neither
  the group's lead nor a programme manager) the page shows **Remind**
  disabled, with **Only the group's lead or a programme manager can
  remind**. A row in a space
  the viewer cannot read reads as absent (404); a confirmed or exempt row
  is 400 with the reason.
- **"You lead a team. See your team's policies"** on My policies: a
  lead's banner above the standing line (and above the empty state for a
  lead with nothing to confirm), only for someone the team page opens
  for. `GET /api/compliance/mine` answers `lead_team: boolean` by the
  page's own rule.
- **Program settings → Team leads**: the card with the toggle **Group
  leads see policy standing** ("Leads of a group see where its members
  stand on policies in spaces they can read, and get the weekly
  summary."), saved with the page's one Save. A first save keeps it on.
- **The Team leads block on the compliance Overview** (programme
  managers): the same block Training's Overview shows (now one shared
  component, `TeamLeadsBlock`), with the policy sentence ("Leads see a
  scoped view of their group's policies (and training, if licensed) and
  get a weekly summary."), a picker per group (an account without a
  display name listed by its username), and a notice with the link
  to Program settings while leads do not yet see policy standing. It
  reads and writes `GET` / `PUT /api/compliance/leads` (the Compliance
  section; `program_manage` to write; 402 without the licence), so a
  compliance manager need not hold the Training section or its licence.
  The leads are one list for both programmes: a lead named on either page
  is a lead on both.
- **The weekly team digest covers policies, from a neutral scheduler.**
  The lead digest moved out of the training sweep into its own module
  (`lib/team-digest`), called by the new periodic orchestrator
  (`lib/periodic`, one `[periodic]` step in the hourly tick after the
  compliance sweep), so a workspace licensed for read confirmations alone
  gets it. One email per lead: a **Training** section when training is
  licensed and a **Policies** section when read confirmations are
  licensed and leads see policy standing ("- **Engineering**: 38 confirmed
  · 6 open · **2 overdue**", then the three most overdue people within the
  lead's scope, "Ana Ruiz · Code of conduct · due 3 Oct 2026"). The
  template key stays `training_team_digest` so an existing override
  survives; it gains the tag `{{policy_summary}}` and a neutral default
  subject "[{{org_name}}] Your team this week" (the label is now "Team
  digest (leads)"). A digest that carried the Policies section writes one
  notice-log row per lead (kind `digest`), so a lead's record shows it
  was sent.
- **`lib/periodic`**: `runPeriodic()` runs, in order and each in its own
  catch, the team digest, the monthly compliance evidence, the weekly
  compliance report and the weekly channel summary; `isoWeekId(d)` and
  `monthId(d)` key the claims; `claimPeriod(key, period)` (lib/db) is the
  settings-table claim the weekly steps share, true once per period
  across instances.
- **Policy sets: onboarding and the annual cycle as one unit, on
  Compliance › Sets.** A set is a named, ordered bundle of policies
  (`policy_sets`, `policy_set_docs`) a compliance manager assigns to
  **people and groups, or to everyone**, in one go, and that **every new
  account lands on on day one** when the set auto-assigns (on by default).
  The **Sets** tab (after People, `/compliance/sets`,
  `compliance.program_read` to open) lists every set with its ordered
  members as chips ("1. Acceptable Use"), its standing over the members'
  open rows ("87% · 6 overdue", "Nobody asked yet"), an **Auto-assign**
  chip while new joiners get it and an **Inactive** chip once
  deactivated. **New set** (`compliance.program_manage`) opens a form
  above the list: **Set name** (for example "New starter onboarding"), an
  optional description, the policies in order (a search box over every
  published, unretired document that appends, and the reordering list of
  the directory export's Section order recipe with move-up / move-down /
  remove, each row naming its space and whether it is "not yet required")
  and the **Auto-assign to new joiners** switch. **Assign** opens a dialog
  with **Add people…** and **Add groups…** pickers, says beforehand
  which members will start requiring confirmation ("These 2 documents
  will start requiring confirmation: …") and which already ask everyone
  who can see their space and will not be narrowed, and offers **Assign
  set** or
  **Assign to everyone** (behind "Assign "New starter onboarding" (8
  policies) to every active member?"); the toast carries the answer's
  counts ("Set assigned: 8 policies, 412 people · 2 switched on").
  Assigning a set writes the same include rules onto every member policy
  (each rule tagged with the set, so a row it admits reads source `set`),
  moves a member to targeted mode unless it already asks everyone who can
  see its space (a set never narrows: such a member is left as it is and
  reported), **switches on a member that did not yet require
  confirmation** with the workspace defaults, and reconciles each member
  exactly as saving its audience does, so every count keeps reading the
  assignment rows; the people a member starts asking get one request
  notice per policy through the shared outbox. Assigning to everyone puts
  each member in space mode with its rules cleared. A new account's
  auto-assign writes the onboarding set's rule naming them on each
  targeted member and admits them past a member policy's own "Enrol new
  joiners automatically" switch: the set is the explicit instruction.
  **Deactivate** stops auto-assign and assignment and changes no row
  (reversible, "Set deactivated · Undo"; its name is free while it is
  deactivated); **Delete** asks with "Policies and confirmations stay;
  only the set is removed. This cannot be undone." (and, for a set that
  auto-assigns, wants the set's name typed) and leaves the rules it wrote
  (untagged) and every assignment. Editing a policy out of a set does the
  same for that policy in the same save: the rules the set wrote on it
  lose their tag and stay as plain rules the Settings tab can then edit,
  and its people keep their rows. Names are unique among active sets,
  case-insensitively. A program_read-only viewer sees the sets and no
  control. The API: `GET` / `POST /api/admin/compliance/sets`, `PATCH` /
  `DELETE` / `POST /api/admin/compliance/sets/{id}` (`{ user_ids?,
  group_ids?, everyone? }`, up to 200 ids each, answering `{ policies,
  people, added, switched_on, not_narrowed }`). Audited as
  `ack.set_created` ("Created policy set"), `ack.set_updated`,
  `ack.set_deactivated`, `ack.set_deleted` and `ack.set_assigned`
  ("Assigned policy set") with the set, the people, the policies and the
  members switched on.
- **My policies groups the rows by set.** Under To confirm, the rows of a
  set sit under their own label, "New starter onboarding · 3 of 8 done"
  (the person's rows in that set over every state), in the set's order; a
  policy in two sets appears under the first; rows in no set follow under
  no label. `GET /api/compliance/mine` rows carry `set_names` and
  `set_position`.
- New tests: `test/ack-attention.test.ts` (the queue's reasons, order,
  limit and numbers; a snoozed overdue row staying in the counts and
  leaving the queue; paused and retired policies absent; the docs row's
  bar numbers, owner cascade, last reminder, edit default and set names;
  the matrix header), `test/ack-retention.test.ts` (the matrix header's
  two new columns), `test/ack-snapshots.test.ts` (byte-stable text hashed
  over exactly its bytes; Verify detecting a changed row; the manifest
  hashes equal to the files and the manifest last; the per-policy package
  carrying only that policy's rows; the ledger streamed across more rows
  than one page; the monthly claim won once across two concurrent calls;
  a retire writing its snapshot; an erasure rewriting and re-hashing with
  its audit row and the snapshot taker's name; the report's bullets,
  windows and settings validation, an exempt and a snoozed overdue row in
  the counts, the per-policy package's waivers, notices and audit
  extract, the weekly run never burning the week without SMTP or with
  nobody to mail and sending once across two parallel runs, new joiners
  admitted by an onboarding set, the per-policy package refused without
  `compliance.export`, and the housekeeping of the deadline claims),
  `test/ack-boot.test.ts` (the tables, the indexes and the column after
  an upgrade boot; a second boot moving nothing),
  `test/ack-record.test.ts` (the four viewer kinds, the hidden count, the
  IP rule, the 21 columns, the CSV's audit row, `me`, the 404s and the
  401), `test/team-policies.test.ts` (the rule; a lead of a broad group
  getting a count, not a title; the per-row remind cadence; 403 outside
  the lead's groups), `test/team-digest.test.ts` (training unlicensed
  with the Policies section still sending; training alone licensed;
  both sections in one email; two `runPeriodic` calls in parallel
  sending once; a failing step reported while the next still runs; the
  week 1.13.0's key already holds not sent again; an override without
  `{{policy_summary}}` rendering without the section),
  `test/ack-sets.test.ts` (create, order, update; assign writing one rule
  per policy and reconciling with source `set`; a member switched on;
  space-mode members not narrowed; a new account landing on an
  auto-assign set's policies on day one; deactivate, delete and the name
  409); e2e specs `compliance-evidence`, `compliance-record`,
  `compliance-team`, `compliance-sets` and the portal spec's new cases
  (the orchestrator runs them on the licensed rig).
- **Bulk actions on Compliance › Policies.** Every live row has a checkbox
  and the toolbar a **Select all shown** checkbox that respects the filter
  and the sort (shift-click selects a range in that order). While anything
  is checked a bar reads **3 policies selected** with **Clear selection**
  and the actions over the checked policies: **Remind** (asks "Remind 2,118
  people?" with the policies it acts on and the ones skipped because they
  were reminded within the hour, then toasts **Reminders queued for 2,118
  people · 1 policy skipped**), **Set deadline…** (the Settings tab's
  Deadline choices, with "Also move existing deadlines"), **Set owner…** (a
  person, or Clear owner), **Set reminders…** (the four reminder numbers; a
  blank field is left as each policy has it unless you clear the blanks so
  they inherit again), **Ask everyone to re-confirm…** (one question naming
  the policies, the confirmations it resets and the people it notifies,
  with the reason inside it), **Add to set…** (an active set; nobody is
  assigned) and, for `compliance.export` holders, **Export CSV (selected)**
  (the matrix narrowed to the checked policies). Deadline, owner and
  reminders tell and offer **Undo**, which re-sends what each policy held.
  On both bars a finished action clears the selection and puts focus on
  **Select all shown**.
- **Bulk actions on Compliance › People.** A checkbox per person, **Select
  all shown** over what Show and the filter leave, and a bar **3 people
  selected** with **Remind about everything outstanding** (one notice per
  person listing every policy they still need to confirm; the outbox
  bundles them), **Ask to re-confirm…** (their confirmed rows on every
  policy, with a reason), **Exempt from…** (the policies the selected
  people owe, a reason and an optional end date) and **Extend due…** (days
  and an optional reason). Exempt and Extend offer **Undo**, which
  reverts every row they changed, in calls of 200 rows.
- **`POST /api/admin/compliance/bulk`** (`compliance.program_manage`): one
  endpoint behind both bars and the record page. `{ action, doc_ids?,
  user_ids?, assignment_ids?, params }` with the actions `remind`,
  `set_deadline`, `set_owner`, `set_reminders`, `reask`, `add_to_set` (over
  up to 200 `doc_ids`) and `remind_people`, `reask_people`, `exempt_people`,
  `extend_people` (over up to 200 `user_ids`, or `assignment_ids` for the
  named rows only). It answers `{ done, queued, skipped: [{ id, title,
  reason }] }` in the shape of `/api/documents/bulk`, plus `previous` (the
  values each policy held, for Undo) on the three reversible policy actions
  and `changed` (the assignment ids) on the people actions; 400 names the
  first problem. Every action composes the programme's existing writes
  (the portal's reminder, the deadline mover, the Settings tab's setters,
  the re-confirmation claim, the set's membership update, the assignments
  dispatcher) and every notice is an outbox row delivered by the minute
  tick: nothing in the request sends mail. `GET
  /api/admin/compliance/bulk?user_ids=1,2` lists the live policies the
  named people owe (what **Exempt from…** offers).
- **`GET /api/admin/compliance?format=csv&doc_ids=1,2,3`** narrows the
  matrix CSV to those policies; the `ack.export` row names them.
- **Audit keys.** One summary row per bulk call: `ack.bulk_remind`,
  `ack.bulk_due_set`, `ack.bulk_owner_set`, `ack.bulk_reminders_set`,
  `ack.bulk_reasked`, `ack.bulk_added_to_set`, `ack.bulk_people_reminded`,
  `ack.bulk_exempted` (and 1.13.0's `ack.bulk_extended` for Extend due…),
  beside the per-policy and per-row rows the underlying writes keep
  writing (`ack.due_set`, `ack.defaults_set`,
  `ack.reconfirmation_requested`,
  `ack.set_updated`, `ack.exempted`, `ack.due_extended`, …).
- **Five compliance events for outgoing webhooks (Enterprise,
  `policy_ack`).** The org-level webhooks (Settings → Notifications) can
  now carry the read-confirmation programme's news to a #compliance or a
  team channel, with the counts and the policy title and never the names of
  the people who owe a confirmation (those reach owners and leads through
  the outbox): `policy.requested` ("**Priya Shah** asked 412 people to
  confirm **“Acceptable Use Policy”** by 29 Oct 2026.", from the portal's
  and the shield's Request with notice, a whole-audience "Ask everyone to
  re-confirm…" (one per policy from the Policies bar's bulk re-ask too),
  an audience save that adds people, a policy set assignment, and an
  annual cycle as "Annual re-confirmation of **“…”** started: 412 people
  to confirm."),
  `policy.deadline_approaching` ("**“…”** is due in 3 days: 88 people
  still to confirm.", once per policy per due date, inside the policy's
  *days before due* window), `policy.escalated` ("7 people are more than a
  week overdue on **“…”**.", from the escalation sweep, once per policy per
  sweep that escalated someone), `policy.weekly_summary` ("Policy
  compliance this week: 94% · 23 overdue across 4 policies · lowest: Data
  Handling 71%.", plus "Monthly snapshot sha256 a1b2c3…" when the month's
  evidence snapshot was taken, one message per hook per ISO week) and
  `policy.retired` ("**“Travel policy”** was retired by Priya Shah; replaced
  by **“Expenses and travel”**."). Each event is sent once per policy, after
  the notice to the people themselves has been queued, and never waits on
  the channel: a slow endpoint never slows a Request or a retire. The
  per-space filter applies (the event carries the policy's space); the
  weekly summary goes only to hooks with no space filter, since a scoped
  hook asked for one space's news. The generic JSON envelope carries a
  `policy` object (`{ id, title, due_at, due_label, counts: { required,
  acked, overdue }, people, days?, cycle?, superseded_by? }`) and, on the
  summary, a `summary` object; the Webex, Teams, Slack and email formats
  carry the sentence. The checklist on Settings → Notifications → Webhooks
  lists the five under a **Compliance** heading while read confirmations are
  licensed; a hook saved with one keeps it either way.
- **`lib/compliance-webhooks`**: `emitPolicyRequested`,
  `emitPolicyEscalated`, `emitPolicyRetired`, `emitPolicyDeadlines` (the
  hourly sweep's deadline pass, claim `ack_deadline_hook_{docId}` on the
  deadline's day) and `weeklyPolicyChannelSummary()` (claim
  `ack_weekly_hook`, run by `lib/periodic`); everything gated on the
  licence, and nothing claimed while no hook subscribes (for a deadline,
  while no subscribed hook covers the policy's space: every one scoped
  elsewhere claims nothing), so a hook added later still hears a deadline
  that is still ahead and a week nobody listened to is not burned. The
  hourly housekeeping drops an `ack_deadline_hook_{docId}` row once its
  policy is purged.

### Changed
- `complianceDocs` resolves each policy's owner and grace and counts its
  exempt rows in the same seven set-based reads it already made (no
  per-policy query was added); `complianceUserSummary` counts a person's
  exempt rows in a subquery of its own, so the open-row join and its three
  counts are untouched.
- **The Overview's tile labels are shorter.** "Policies requiring
  confirmation" is **Policies**, "Overall compliance" is **Compliance**,
  "Outstanding confirmations" is **Pending** and "Overdue confirmations"
  is **Overdue**; "Fully compliant people" is no longer a tile (the People
  page's Standing chip and Show control carry it).
- **The People page's Overdue column is a number.** The count reads in
  the error ink above zero; the **2 overdue** chip moved to the Standing
  column, where it is the person's state rather than a measurement.
- **The drift chip reads "7.8% drift since v12".** The edits count it
  used to carry ("Edited 3 times since v12 without re-asking") is now the
  subtitle's **3 edits kept since v12**; the chip shows only while
  something has drifted, in amber once the drift reaches the re-ask
  threshold (when the Overview's queue lists the policy).
- **The Policy progress card's "Export CSV" link is the Export menu's
  "Matrix CSV".** Same route, same file name, same audit row.
- **The Compliance tab row reads Overview, Policies, People, Sets,
  Evidence, Team, Settings.** Sets opens with `compliance.program_read`;
  Evidence with `compliance.export` (the same key as every CSV;
  `compliance.program_read` alone gets the not-found page on
  `/compliance/evidence`); Team for leads the page opens for and
  `compliance.team_read` holders; Settings with
  `compliance.program_manage`.
- The Record tab's roster rows link each person to their compliance
  record.
- `sha256Hex` and the CSV line writer moved to `src/lib/evidence.ts`,
  which both audit packages share (`manifestFor`, `addStreamedCsv`,
  `hashCsv`); `lib/training-audit` still exports `sha256Hex`.
- `ack_report.recipients` is a list of user ids (the key was reserved in
  1.10.1 with a `{users, groups}` shape that nothing wrote; a stored
  object of that shape reads as its users).
- The training sweep (`trainingHourly`) no longer sends the weekly team
  digest; `lib/periodic` does, under the claim key `team_digest_week`
  (1.13.0's key `training_team_digest_week` is read before the claim and
  written after a won one, so the upgrade week is sent once). Every
  weekly step checks what it needs (a licence, leads
  with an email, SMTP) before claiming the week, so a tick that can send
  nothing does not burn it.
- `claimTrainingPeriod` (lib/db) is now `claimPeriod`; the old name is
  kept as an alias for one release.
- The training-only digest reads as it did in 1.13.0 (no headings); with
  both sections the two are headed **Training** and **Policies**. The
  digest's link goes to `/compliance/team` when the Policies section is
  present, else to `/training/team`.
- `PUT /api/admin/compliance/settings` accepts
  `ack_defaults.leads_see_policies` (true or false; refused otherwise) and
  audits a change as `settings.compliance` like the other program
  settings. The first save that writes `ack_defaults` on a workspace that
  never saved one stores `leads_see_policies` as the value it read (on),
  whatever keys the save names, so a script's save never turns it off.
- Training's Overview renders the shared `TeamLeadsBlock` with its own
  sentence against `/api/training/leads`; nothing it shows or saves
  changed. Its "No groups yet" line is the house `SectionEmpty`.
- `PUT /api/compliance/leads` audits `training.leads_set` (the key the
  training route writes, because the list is one) with
  `via: "compliance"`.
- **The assignment source `set`.** A row admitted by a rule a set wrote
  reads `source = 'set'` (before `user`, `group` and `role`; `space` still
  wins in space mode); a new account's row reads `set` when the
  onboarding set's rule names them, else `new_member`. The hourly sweep,
  the Settings tab's save and every other writer are unchanged.
- **The Deadline and Reminders fields are shared.** The Settings tab's
  Deadline radio cards and the four reminder fields now come from one
  module (`components/PolicyFields`) that the bulk dialogs use too; the
  Settings tab looks and behaves as before.
- **A bulk Remind skips rather than refuses.** A policy reminded within the
  hour is reported as skipped with the minutes ("reminded 20 minutes ago"),
  as is one with nobody pending; the rest are queued. A bulk re-ask treats
  the hour guard the same way ("asked again 12 minutes ago") and skips a
  policy nobody has confirmed yet.
- `lib/periodic`'s `policy_channel_summary` step now imports
  `lib/compliance-webhooks` statically (the dynamic-specifier placeholder
  of wave 1 is gone), so the production bundle carries it.
- `lib/webhooks`: the JSON transport sits behind `webhookTransport.post`
  (the same SSRF-guarded fetch, now a swappable seam the tests use); the
  six existing events' envelopes and formats are byte for byte as before.

### Upgrading
- **Schema additions, all metadata-only.** One new table,
  `compliance_snapshots` (id, taken_at, kind, period, document_id SET
  NULL, taken_by SET NULL, taken_by_name, sha256, data), its partial
  unique index `idx_compliance_snapshots_monthly ON (period) WHERE kind =
  'monthly'` (the monthly claim) and two partial indexes under the SET
  NULL references (`idx_compliance_snapshots_doc`,
  `idx_compliance_snapshots_taken_by`), so purging a policy or deleting
  an account never scans the snapshots; two more, `policy_sets` and
  `policy_set_docs`, with the index `idx_policy_set_docs_doc`; and one
  nullable column, `policy_audience_rules.set_id` (`ON DELETE SET NULL`),
  with the partial index `idx_policy_rules_set` under it so deleting a
  set never scans the rules. All behind the usual catalog guards: no
  one-shot migration, no count moves, nothing backfilled. The first
  monthly snapshot is taken by the first hourly tick after the upgrade,
  labelled with the current month; from then on one is taken by the
  first tick of each calendar month (UTC). The report is off until an
  admin turns it on.
- **Nothing to run for the queue and the numbers.** They read
  `policy_assignments`, `doc_views` (through `idx_views_doc_user`, in
  SCHEMA_SQL since 1.11.0) and `ack_decisions` as they stand. A workspace
  upgraded from 1.13.0 whose rows carry no due date shows no overdue,
  escalated or due-in-seven-days rows until deadlines are set; "never
  opened" and "opened, not confirmed" start naming people 14 days after
  they were asked, which for the rows the 1.13.0 migration wrote is 14
  days after the policy's last ask. The queue's **Remind** is a
  per-person reminder (the bulk endpoint's `remind_people` over that
  row; a person reminded within the hour is skipped), never the policy's
  whole audience.
- **Leads see nothing new until an admin opts in.** One new settings key
  under `ack_defaults`, `leads_see_policies`: a workspace upgraded with a
  saved `ack_defaults` row reads *Group leads see policy standing* as
  off, so `/compliance/team`, the My policies banner, a lead's access to
  a member's record and the digest's Policies section stay closed to
  leads until the toggle is turned on under Program settings → Team leads
  (or `PUT /api/admin/compliance/settings` with `{ "ack_defaults": {
  "leads_see_policies": true } }`). A workspace with no saved program
  settings reads it as on, and a first save keeps it on. Evidence
  appears for whoever already holds `compliance.export`; the compliance
  report stays off until an admin turns it on and names its recipients.
- **Existing `training_team_digest` overrides must add
  `{{policy_summary}}`** to show the Policies section; without it the
  override renders exactly as before (the Training lines only). The
  default subject changed from "Your team's training this week" to "Your
  team this week"; an override keeps its own.
- The `compliance.team_read` permission is added to the Compliance
  manager role on boot, as every seeded role is refreshed; a custom role
  gains it only when granted.
- **Audit log.** New keys `ack.snapshot_failed`, `ack.snapshot_rewritten`,
  `ack.report_settings`, `ack.report_sent`, `ack.record_exported`,
  `ack.set_created`, `ack.set_updated`, `ack.set_deactivated`,
  `ack.set_deleted` and `ack.set_assigned`; `ack.snapshot` and
  `ack.audit_export` (labelled since 1.10.1) are now written;
  `ack.reminder_sent` is also written for a lead's Remind (`by: "lead"`);
  `ack.anonymised` carries `snapshots_rewritten`. Existing keys are
  unchanged; `training.leads_set` is now labelled "Set team leads" (was
  "Set training leads"), since the leads list is shared.
- **Payloads and files.** The portal payload's new keys (`attention`, the
  seven `kpis` keys, the docs and users row fields) and the mine route's
  `set_names`, `set_position` and `lead_team` are additive; a client
  built against 1.13.x ignores them, and the pages fall back to the
  1.13.0 keys where one is missing. The matrix CSV grew two columns at
  the end (32 columns now) and the per-policy CSV one (`set`, 35);
  scripts that read by column name are unaffected, scripts that count
  columns need the new totals. `set_names` on a record's rows is filled
  once sets exist in the workspace; `[]` otherwise. The bulk endpoint
  composes existing writes and outbox rows: reminders sent in bulk are
  queued and delivered within a minute or two, as the portal's Remind
  already is, and **Remind about everything outstanding** queues one
  `due` row per policy naming the people, so a person on more than three
  policies gets one notice listing them (the 1.13.0 bundling) and the
  notice log attributes those rows to the system, as it does the sweep's.
  The record page's **Remind about everything outstanding** goes through
  the same bulk action (`remind_people`): one bundled reminder.
- **Rollback to 1.13.0 is supported.** A 1.13.0 binary on a 1.14.0
  database ignores the three tables and the column (its `UNIQUE
  (document_id, kind, ref, effect)` on the rules still holds); a set
  assigned to people writes rules a rolled-back binary reads as a
  manager's. Snapshots taken on 1.14.0 stay in the table and are listed
  again after the re-upgrade; the report does not send while rolled back.
  The compliance events are new values in the `webhooks.events` list, and
  two settings-table claim keys (`ack_weekly_hook`,
  `ack_deadline_hook_{docId}`) appear as the sweeps first claim them; a
  1.13.0 binary ignores a hook row that names a policy event (it never
  fires them) and the keys.
- **Nothing is sent until a hook subscribes.** Existing hooks keep their
  events; an administrator ticks the compliance events on a hook (or adds
  one) to start receiving them. A hook with no space filter then hears the
  titles of policies in private spaces too, exactly as `document.published`
  does today: scope a hook to a space when its channel should not.

### Security
- Dependency update for an advisory published this week: markdown-it
  14.3.3 (CVE-2026-111758, quadratic-time rendering of a single
  multi-line link reference definition), transitive through the editor's
  Markdown support (tiptap-markdown and prosemirror-markdown).

## [1.13.0] - 2026-10-20

Read confirmation, part five: who must confirm (a policy's audience), a due
date for every person with a policy, space and workspace cascade, automatic
reminders and escalation from the hourly sweep, exemptions, extensions and
snooze on the roster, and asking one person to re-confirm (Enterprise,
`policy_ack`), plus two directory requests in core: section order and
section heads on exports.

### Added
- **Who must confirm: a policy's audience.** A policy asks either **everyone
  who can see its space** (space mode, what every policy did before) or
  **specific groups, people and roles** (targeted mode: Entra, Google or
  manual groups, named people, the ladder roles Viewer / Editor / Approver /
  Admin, minus exclusions, with an option to leave out the document's author
  and the space's approvers) (saving space mode clears the policy's rules,
  exclusions apply in targeted mode only, and the author is matched through
  the directory's linked names). The audience is materialised as one
  **assignment row per person** (`policy_assignments`), and every count
  reads those rows: the portal's tiles and rows, the Record tab, the people
  view, My policies, the sidebar badge, the summary behind the editor's
  question and the notices. The rule that a policy can only reach people who
  can see its space still holds: every audience is intersected with the
  space's visibility, so a rule narrows and never widens, and a person a
  rule names who cannot see the space is not enrolled (the preview counts
  them as "without access"). Saving an audience answers how many people it
  added and removed ("Audience saved: 14 people added, 3 people removed from
  the audience") and queues one request notice for the people it added or
  re-opened, worded with each person's own deadline through the shared
  outbox (people the directory hooks or the hourly sweep add are first told
  by the reminder sweep); the API is `PATCH
  /api/documents/{id}/ack-settings` with `audience_mode`, `rules` (`[{kind,
  ref, effect}]`, up to 200), `exclude_stewards` and `assign_new_members`,
  and `GET …?preview=1&rules=…` counts a draft without saving it (`{ count,
  no_access, sample }`). A saved audience is audited as `ack.audience_set`
  ("Set who must confirm a policy") with the mode, the rules and the counts.
- **Rows are kept, never deleted.** A person who leaves a policy's audience
  (leaves the group, loses access to the space, is excluded by a rule, is
  disabled) keeps their row, closed with the reason (`left_group`,
  `access_removed`, `audience_narrowed`, `disabled`); their past
  confirmations stay on the record. When they return, the same row re-opens
  with a fresh cycle and a new-joiner deadline, its reminder and escalation
  stamps cleared and its exemption history intact, and they are asked again:
  a confirmation from before they left no longer counts. Closing a row never
  touches the acknowledgements ledger.
- **New accounts are enrolled automatically.** A person created locally, by
  SCIM or at their first SSO sign-in gets a row for every policy whose
  audience admits them and has **Enrol new joiners automatically** on (the
  default), due the new-joiner days from the day they join (14 built in, or
  the space's / workspace's number; the same number every later addition to
  an audience gets), and **one welcome notice** listing the policies with
  their due dates ("Welcome: 3 policies to read", linking My policies)
  instead of one request per policy; a single policy goes as the usual
  request. The email is the new editable template **Welcome: policies to
  read** (`ack_welcome`: `count`, `policy_list`, `portal_url`, `org_name`);
  the per-kind Read confirmations email choice is honoured, the master
  switch is not, as for every notice of the family. Audited as
  `ack.auto_enrolled` ("Enrolled new account in policies").
- **Audiences follow the directory.** Adding someone to a group or replacing
  a group's members (a manual edit, an Entra or Google sync), granting or
  removing a group's membership of a private space, changing a space's
  visibility, and disabling or re-enabling an account bring the policies
  concerned in line at once. Changes made in Roles & permissions take effect
  within the hour: the hourly compliance sweep reconciles every live policy
  first (and heals a policy switched on by a rolled-back 1. A group write
  reconciles only the policies the group reaches: those with a rule naming
  it, and those in private spaces the group holds a membership grant on (or
  every private space when it holds read-all globally); the hourly sweep
  covers the rest. One policy's failure no longer stops the others: it is
  logged and counted, and the sweep heals it.12.0 binary that has no
  settings row). The scheduled directory sync's report gains the line
  **Policy audiences updated: +12 / −3** when a run moved anyone. Each
  change that moved rows is audited `ack.audience_reconciled` ("Updated a
  policy's audience") with the counts.
- **Only the people a policy asks can confirm it.** The confirmation card,
  the sticky control and the notice row appear only for a person with an
  open row; someone outside the audience, or excused from it, reads the
  document like any other, and `POST /api/documents/{id}/ack` answers 400
  "This document doesn't ask you for a read confirmation." for them.
- **Deadlines per person, with a policy, space and workspace cascade.**
  Every assignment row now carries a due date (`policy_assignments.due_at`),
  set the moment the person's clock starts: when they are enrolled, when an
  annual re-confirmation cycle fires, and when a manager asks them again.
  The date comes from the policy's own rule when it has one (a number of
  days after assignment, or a fixed date such as "by 30 June"), else from
  the space's **Policy defaults**, else from the workspace's **Program
  settings**, else from the built-in 14 days. A fixed date applies while it
  is still ahead; once it has passed, new assignments fall back to the
  relative rule rather than starting overdue. A fixed date is a calendar
  day: the person is due until that day ends in the workspace's time zone,
  so the chip, the roster and the email all name the day the manager chose.
  A deadline never blocks the document: an overdue policy is confirmed the
  same way, and the record shows the date it was confirmed.
- **Two grace periods, named apart.** *Days for new joiners* is what anyone
  who joins a policy's audience after it was switched on gets, from the day
  they are added (a new account, a person a rule, a group change or a space
  grant admits, a returner), 14 days built-in; the audience a switch-on
  enrols, and the rows the upgrade wrote, get the days to confirm instead,
  so the card's help ("New accounts and people added to the audience get 14
  days from the day they join") is what the rows do. *Grace days after the
  due date* is the time after a due date before a person counts as overdue
  (0 built-in: the moment the date passes). Overdue means the due date plus
  the grace has passed and no current confirmation stands; a confirmed row
  is never overdue, however old its date, and a row with no due date never
  is.
- **Program settings: Deadlines and reminders.** A fourth card on
  `/compliance/settings` with the seven numbers every policy inherits: days
  to confirm, days for new joiners, grace days after the due date, the first
  reminder's lead time, the days between reminders, the days overdue before
  escalation, and the days between nudges for a policy with no due date. A
  blank field keeps the built-in (the help reads "Built-in: 14"); a typed
  value must be a whole number of days in range (1 to 365; the grace 0 to
  90; nudges 0 to 365). In the API, `PUT /api/admin/compliance/settings`
  takes the seven as keys of `ack_defaults` (`due_days`, `new_joiner_days`,
  `overdue_grace_days`, `remind_before_days`, `remind_every_days`,
  `escalate_after_days`, `nudge_every_days`; `null` for the built-in) and
  refuses anything out of range with the first problem named. Each key that
  changes writes an `ack.defaults_set` audit row ("Changed policy defaults")
  with `{scope: "workspace", key, from, to}`.
- **Space policy defaults.** A space can set its own layer of the cascade:
  `PATCH /api/admin/spaces/{id}` accepts `policy_defaults`, any subset of
  the seven numbers plus `owner_user_id` (the person escalations go to for
  the space's policies), each `null` to inherit from the workspace again.
  Keys are merged over what the space holds, validated the same way as the
  workspace's, and audited per changed key as `ack.defaults_set` with
  `{scope: "space", space_id, key, from, to}`.
- **Read confirmation emails say when.** The `ack_request` template gains
  `{{due_line}}` ("Please confirm by 29 Oct 2026.") and `{{due_suffix}}` ("
  by 29 Oct 2026", appended to the default subject), and `{{due_date}}` and
  `{{days_left}}` are now filled: each from the recipient's own assignment
  row, so one notice to people with different deadlines renders once per
  distinct date, and the in-app line reads "Please read and confirm "Code of
  Conduct" by 29 Oct 2026." Dates are formatted the workspace's way (its
  date format and time zone). People with no due date get the sentences as
  before. A workspace that overrode the template keeps its own body and
  subject and adopts the new tags when it next edits them; the preview
  pane's sample now shows a due date.
- **Annual re-confirmation restarts the clocks.** When a cycle fires, every
  open assignment row of that policy gets a fresh due date from the cascade,
  and its reminder and escalation stamps are cleared, in the same
  transaction as the marker, so the notice that goes out already says the
  new date. Exempt and removed rows are left alone. The sweep's `ack.recert`
  audit row gains `rearmed` (the rows restarted).
- **Moving existing deadlines.** Changing a policy's relative rule applies
  to people enrolled from then on; **Also move existing deadlines** on the
  Settings tab recomputes every open row of the policy from the rule as it
  now stands (the fixed date while ahead, else the later of each row's cycle
  start and its assignment, plus the days, so a row the upgrade wrote dates
  forward from the upgrade and a re-asked row from its re-ask), leaves a row
  whose date would not change alone, re-arms an escalation that already
  fired when the new date is ahead, and puts the old and new dates onto the
  row's `due_history` (`{kind: "moved", from, to, by, at, reason}`, the last
  ten kept beside a manager's "extend" entries) so an SLA change is never
  lost; a move is undone by applying the previous rule again, never as an
  extension. Audited as `ack.due_moved` ("Moved read confirmation
  deadlines") with `{policy, n, from_rule, to_rule}`; the rule itself is
  `ack.due_set` ("Set read confirmation deadline") when it is saved from the
  Settings tab.
- **Automatic reminders.** Nobody clicks thirty Remind buttons any more: the
  hourly sweep reminds every person whose confirmation is due soon or
  overdue, on a cadence each policy can set and otherwise inherits (the
  Settings tab's **Reminders** card, the space's policy defaults, then
  Program settings: first reminder 3 days before the due date, then every 7
  days while it is due or overdue; a policy with no due date is nudged every
  N days only when N is above 0, never by default). A reminder is one in-app
  notice, **Due in 3 days: confirm "Acceptable Use Policy"** / **Due today:
  …** / **Overdue: …** with the date as its body, linking the confirmation
  card, and one email from the new editable template **Read confirmation due
  reminder** (`ack_due`: `doc_title`, `doc_url`, `due_date`, `due_line`,
  `status_label` Due soon / Overdue / Reminder, `org_name`). Someone with
  more than three policies to confirm in the same hour gets one notice
  instead, **You have 5 policies to confirm**, listing the titles and due
  dates and linking My policies (the template **Read confirmation reminders,
  bundled**, `ack_due_bundle`: `count`, `policy_list`, `portal_url`,
  `org_name`); the record still shows one row per policy. Snoozed, exempt
  and removed rows, confirmed people, disabled accounts, paused and retired
  policies are never reminded, and the grace days keep a row "due" rather
  than "overdue" until they have passed.
- **Escalation.** Once someone is past the due date, its grace and the
  policy's **Escalate after** days (7 by default), the policy's owner is
  told once per person: **Overdue: 7 people on "Acceptable Use Policy"**,
  body **More than 7 days overdue: Ana Ruiz, Ben Lo, +5**, linking the
  Policies page with that policy's roster expanded when the owner holds the
  Compliance section, else the policy's Record tab. Without an owner of its
  own the policy falls to its space's Policy owner (the space's Policy
  defaults), then to whoever switched the requirement on, then to the
  space's approvers; switching the requirement on records who did it, and
  the first requester is kept; an owner or requester who is not an active
  account that can see the space is passed over, and both settings routes
  refuse such a pick with 400 "The owner must be an active account that can
  see this space." The leads of every group the overdue people belong to
  hear too, linked to the policy itself (a team view comes later), but only
  about policies in spaces they can read: a lead of a broad group gets
  nothing about a private-space policy. The email is the new template
  **Overdue read confirmations, escalation** (`ack_escalation`:
  `policy_title`, `overdue_count`, `overdue_list`, `portal_url`,
  `org_name`). Extending a person's due date re-arms their escalation.
- **Two notification rows.** Account → Notifications gains **Policy
  reminders** ("A policy you must confirm is due soon or overdue") and
  **Compliance escalations** ("People you own or lead are overdue on a
  policy"), each with in-app, webhook and email switches; the bell shows the
  reminder with a clipboard-clock icon and the escalation with a shield.
  Like read confirmation requests, these emails ignore the personal master
  switch and honour the per-event email choice, and the record shows it.
- **Every automatic send is on the record.** Each reminder writes one
  ack_notices row per person and policy (kind `due`), each escalation one
  row per recipient (kind `escalation`), with the channels that went out; a
  delivery that fails is retried from the record like every other notice.
  The audit log gets `ack.reminder_auto` {policy, reminded, overdue} and
  `ack.escalated` {policy, overdue, recipients, days} by the system when the
  sweep claims, and a second entry of each with the delivery counts
  (pending, emailed, noticed, bundled) when the notices have gone out.
- **The portal's manual Remind** now also stamps the rows it reaches
  (`reminded_at`, `reminder_count`), so the automatic cadence counts from
  it. Every event-driven notice (a request, an edit's re-ask, Remind, the
  annual cycle) reaches only people who can still see the policy's space at
  delivery: a person whose grant was revoked in Roles & permissions is
  neither told nor stamped while the hourly reconcile has yet to close their
  row.
- **Exemptions, extensions and snooze on a policy's roster.** Three
  per-person levers on a policy assignment, each with a recorded reason or
  date and its own audit entry, so a programme can reach 100% honestly and
  the record explains every gap. **Exempt** (a reason, required, up to 300
  characters; an optional end date) takes the person out of every
  denominator at once: the Overview tiles, the policy's progress, the People
  view, My policies, the pending lists and the reminder and escalation
  sweeps, while the roster keeps the row with status **Exempt** and the
  exemption in plain text ("On leave until 1 Dec · Priya Shah · 3 Oct"). An
  exemption's end date is a calendar day in the workspace time zone, stored
  as that day's last instant the way a fixed deadline is, so the roster, the
  CSV and the audit row name the day the manager chose and the hourly sweep
  clears the exemption once that day has ended there. Removing an exemption,
  an exemption that expires and a per-person re-ask give the row the same
  deadline the reconcile and the re-confirmation cycle would: the policy's
  fixed date, ending in the workspace time zone, while it is still ahead,
  else today plus the days the cascade resolves. The server refuses
  exempting yourself with 400 "Ask another compliance manager to record your
  exemption.", and nothing in that request is written. **Remove exemption**
  returns the person to pending with a fresh deadline from the defaults
  cascade (the policy's days, else the space's, else the workspace's, else
  14; a fixed date still ahead wins) and their reminders start over. An
  exemption with an end date is cleared by the hourly sweep once the date
  passes and the row is re-armed the same way; a standing exemption (no
  date) stays until it is removed. **Extend** pushes a deadline out by 1 to
  365 days (7 by default) from today or from the current date, whichever is
  later, clears the escalation and any snooze, and keeps the move on the row
  (`due_history`, the last 10 moves: `{ kind: "extend", from, to, by, at,
  reason }`); **Undo** is the inverse of the last extension on each row.
  **Snooze** pauses automatic reminders for 1 to 30 days (7 by default) and
  changes nothing else: a snooze never changes a person's status, the
  numbers, the roster, an export or the record, and overdue stays a function
  of the deadline and the confirmation alone. **Unsnooze** resumes them.
- **Two endpoints, one bound.** `POST /api/admin/compliance/assignments {
  action, assignment_ids, days?, reason?, until? }` with `action` one of
  `exempt`, `unexempt`, `extend`, `undo_extend`, `snooze`, `unsnooze` or
  `reask` (the per-person re-ask, which needs a reason of 10+ characters)
  and 1 to 200 ids, for holders of `compliance.program_manage`; and its
  space-scoped twin `POST /api/documents/{id}/acknowledgements/actions` with
  the same body for a holder of `document.ack_require` on the policy's space
  (or a program manager), whose every write is bound to that document, so
  ids from another policy's roster are never touched and come back in
  `skipped`. A retired or switched-off policy takes no lever (the twin
  answers 400 "This document doesn't ask for a read confirmation.", the
  admin route reports the ids as skipped); a paused policy keeps its rows
  and takes them, so an exemption can be recorded ahead of its resumption.
  Both answer `{ ok, action, changed, skipped }` (`until` on a snooze) and
  400 with the first problem named; 402 without the licence.
- **The record and the exports carry it.** The JSON record (`GET
  /api/documents/{id}/acknowledgements`) rows gain `assignment_id`,
  `due_at`, `exempt`, `exempt_reason`, `exempt_by_name`, `exempt_at`,
  `exempt_until`, `snoozed_until` and `asked_again_at` (the person's own
  cycle start when they were asked again individually; `null` otherwise).
  The per-policy CSV's `status` column takes `exempt` (an exempt row is in
  no count, whatever confirmation it holds), and both the per-policy and the
  portal-wide CSV end with five new columns after the six of 1.12.0:
  `exempt_reason`, `exempt_by`, `exempt_until`, `snoozed_until`, `due_at`.
  Former-staff rows carry five blanks. Existing columns stay in place.
- **One audit entry per row changed**, against the policy: `ack.exempted`
  (the person, the reason, until), `ack.exemption_revoked` (by a manager, or
  by the sweep when the date passed), `ack.due_extended` (from, to, the
  days, the reason), `ack.due_extension_undone`, `ack.snoozed` (until) and
  `ack.unsnoozed`; a bulk extend adds one `ack.bulk_extended` summary (the
  count and the days). A per-person re-ask through these endpoints writes
  `ack.reconfirmation_requested` with `scope: "users"` and the `user_ids`,
  one per policy.
- **Dialogs can ask for a date.** `formDialog` fields take `type: "date"`
  (the native date input; like every native control it takes the workspace
  accent from the global rule).
- **Ask one person to re-confirm, with a reason.** Until now a re-ask was
  all or nothing: **Ask everyone to re-confirm…** moved the document's
  marker and every confirmation went stale. A suspect three-second
  confirmation, a colleague back from leave, a manager's request for one
  person: those now have their own action. **Ask to re-confirm…** on a
  roster row (the Record tab and the portal's expand row; the bar over
  ticked rows says **Ask 3 people to re-confirm**) opens one question, *Ask
  Ana Ruiz to re-confirm "Expense policy"?*, with the standing ("Their
  confirmation of version 12 stays in the record. They are asked to read the
  document and confirm again.") and one required field, **Why is this person
  being asked again?** (10 characters or more). On confirmation the document
  marker does not move: one statement restarts the confirmation cycle of
  that person's assignment row (`policy_assignments.cycle_started_at`), so
  their confirmation alone stops counting, they get a fresh deadline from
  the policy's rule (the fixed date while still ahead, else today plus the
  days to confirm) and their reminder and escalation stamps clear so the
  automatic reminders start over for the new deadline. Everyone else's
  confirmation, the Remind cooldown and the annual cycle's next date are
  untouched, and the prior confirmation stays in the record tied to the
  version it covered. The History tab gains a row (**Asked again**, source
  *Manual*, your reason, "1 affected"), and only the people named are told,
  at once, in the re-ask wording with your reason as the body. On the
  document they see *"Dana Whitfield asked you to confirm this document
  again on 3 Mar 2026: "…""* above the statement, the strip's *"… asked you
  to confirm this document again on 3 Mar 2026. Please read it and confirm
  again."*, and the sticky chip **Re-confirm needed**; the roster row reads
  **Asked again 3 Mar 2026**. People named who are exempt, whose row was
  closed, or who were never asked are skipped and listed back; when nobody
  named has an open row the request is refused ("This person isn't asked to
  confirm this document." / "None of these people are asked to confirm this
  document.") and nothing is written. A per-person ask has a brake of its
  own: a person asked *again* within the last hour is skipped (a person in
  their first cycle, however recent, can be asked at once, so a suspect
  three-second confirmation is never held up); when that is why nobody named
  could be asked, the route and the assignments endpoints' reask answer 429
  "Ana Ruiz was asked again 12 minutes ago." ("These people were asked again
  12 minutes ago." for several), and otherwise those ids are listed in
  skipped. It stamps no policy-wide cooldown, so asking one person again
  never blocks Remind or a whole-audience ask, and vice versa.
- **The per-person re-ask API.** `POST /api/documents/{id}/ack/reconfirm {
  reason, user_ids }` (the same route and guards: `document.ack_require` on
  the space or `compliance.program_manage`; 402 without the licence) takes
  `user_ids` as a list of up to 200 user ids (duplicates collapse) and
  answers `{ ok, reset, queued, user_ids, skipped }`: `user_ids` the people
  whose cycle restarted (and who are notified), `skipped` the rest of the
  list. 400 with the first problem named: "user_ids must be a list of user
  ids.", "Choose at least one person.", "Ask up to 200 people at a time.",
  the reason rule, or the nobody-open sentence above (the answer then also
  carries `skipped`); 429 when nobody named could be asked because everyone
  with an open row was asked again inside the last hour (the answer carries
  `skipped`). Without `user_ids` (or with `null`) the route is the
  whole-audience ask it was. The assignments endpoints' `reask` action
  reaches the same statement by assignment id, across policies.
- **A per-person ask on the ledger.** It is a `reset` row of scope `users`
  (`ack_decisions.scope`, reserved since 1.10.0): `confirmations_affected`
  is the number of rows re-opened, `eligible` the audience, `decided_at` the
  same instant the rows carry as their new cycle start, `reason` yours. The
  audit entry `ack.reconfirmation_requested` carries `scope` (`all` |
  `users`), `user_ids` (the people re-asked; `null` for a whole-audience
  ask), `skipped` and `cooldown` (the subset of `skipped` held by the hour),
  beside the counts it had.
- New tests: `test/ack-audience.test.ts` (the rule sanitiser and the toast;
  space mode equal to the old set on an internal and a private space; the
  cycle-aware currency across the reader, the summary, the roster and My
  policies; a group rule hit and miss, a named person, an exclude rule, the
  preview, and back to space mode re-opening the same rows; a named person
  without access not enrolled until the grant; stewards left out;
  leave-and-rejoin re-opening the same row with its history; disable and
  re-enable; the 400 for an unassigned person; a new account enrolled with
  one welcome, one mail and one record row per policy, a single policy as a
  request; the migration leaving every count identical) with the shared
  fixture helper `test/support/assign.ts`; `test/ack-due.test.ts` (the
  cascade with its origins and both validators, the end of a fixed day in
  four zones, a past fixed date falling back, calendar days left, overdue
  with grace, the three layers and the workspace audit row, moving deadlines
  with the history bounded to ten, the cycle's re-arm through every layer,
  the email tags with and without a date, one notice to three people with
  two dates); `test/ack-sweep.test.ts` (two parallel sweeps claim each row
  once; the cadence through the policy, space and workspace layers; snoozed,
  exempt, removed, confirmed and disabled rows and paused or retired
  policies never claimed; the grace; escalation once after due plus grace
  plus escalate days, the recipients per policy and a lead off a private
  space; the re-arm after an extension; the manual stamp) and
  `test/ack-outbox.test.ts` (the bundle for a person on four rows with one
  mail, the per-person wording and the email opt-out, a failed bundle
  charged to every row and resumed by the retry, the escalation row's two
  links); `test/ack-exempt.test.ts` (an exempt row out of every denominator;
  self-exemption refused and nothing written; the 300- and 200-bounds;
  un-exempt re-arming through the cascade; expiry; the extend math,
  `due_history` and the last-ten rule; undo; snooze clamped at 30 with the
  invariant proved by a before-and-after snapshot of status, summary, roster
  and CSV; the document bound on every lever; the per-person re-ask through
  the dispatcher) and `test/ack-retention.test.ts` (both headers' legacy
  prefix with the five columns); `test/ack-reask.test.ts` (a per-person ask
  leaving the marker and everyone else's currency; the decision row's scope
  and counts; only the people named told; exempt and removed people skipped;
  the whole-audience path unchanged); `test/ack-boot.test.ts` (the three
  tables, the indexes, the flag, the spaces column and the payload column
  after an upgrade boot; a second boot moving nothing; the KPI equality
  before and after the migration) and `test/compliance-settings.test.ts`
  (`due_days` a known key). The e2e specs gain the per-person re-ask's two
  400s (`e2e/compliance-portal.spec.ts`) and the eleven trailing CSV columns
  (`e2e/compliance-rbac.spec.ts`).
- **Export presets: a preview of the sections, and their order.** In a
  preset's **Order and filter** card, choosing a **Sections by** field now
  opens a **Section order** list right under it: one row per section the
  field makes of the people the preset prints (its **Only people where**
  filter applied), labelled as the PDF prints them, with a count ("Phoenix ·
  12 people"), in the field's own order (a field with options in their
  order, other values alphabetically). Move up and Move down put the
  sections in the order the file should print them; **Reset to field order**
  goes back to the field's own. A value that is not in the list (a new
  office, a value nobody had when the order was set) prints after the listed
  ones, in the field's order, and "No <field>" stays last. The PDF (the
  table, the two- and three-column layouts and the photo cards), the CSV's
  Group column and the contacts export follow the order; a **One file per**
  zip split by the same field names its files in it too. The Directory
  page's Groups view is unchanged. In the API: a preset's `section_order`
  (the group values, up to 200, each once; dropped when the preset has no
  Sections by field, and cleared when the field changes), `GET
  /api/admin/directory/export-presets/sections?field=<key>&filter=<JSON>`
  (`{ sections: [{ value, label, count }] }`; 400 for a field the export
  cannot section by), and `section_order` as an export override (a JSON
  array; a request that overrides `group_by` without one, "What I see"
  included, starts from the field's order).
- **Section heads: the people who head a department, an office, any
  section.** Under **Settings → Directory → Fields**, the options of any
  field the directory can make sections by (what **Sections by** offers)
  gain a **Heads** list: for each option, up to five people, picked by name
  and shown with their own value for the field ("Jane Smith · Executive"),
  since the point is a head who sits elsewhere, as department heads in an
  executive or admin department do. On the Directory page's **Groups** view
  each group lists its heads first, in the order set, with a **Head** chip
  after the name, and its heading reads "Engineering (13) · Head: Jane
  Smith" ("Heads: Jane Smith, Pat Lee" for several); a head whose own value
  is another group is an ordinary tile there as well. On exports that make
  sections by that field (the PDF's table, its two- and three-column
  layouts, the photo cards, and every file of a **One file per** zip), each
  section starts with its heads as rows like any other, the name followed by
  " · Head" (after the name format and the marker symbols), and the
  section's heading carries " · Head: Jane Smith"; a head who sits in the
  section they head prints once, at its top, and the heading's count covers
  members and heads. A head is drawn from the people the export covers, so
  one a preset's **Only people where** leaves out leads no section in it,
  and every file of a **One file per** zip draws from the whole zip (a head
  whose own value is another section still leads their section's own file).
  The CSV ends every row with a **Section head of** column, after Markers,
  listing the sections the person heads ("Engineering; Design"), whether or
  not the file makes sections; a head prints once in the CSV, where their
  own value puts them (a head of the section they sit in leads it), as in
  the contacts export, so the toggle changes no row of a spreadsheet. The
  contacts export is unchanged: one card per person, where their own value
  puts them. A new preset toggle in **Order and filter**, **Section heads
  first** (on; shown only once the Sections by field has a head), puts the
  heads at the top; off, they print only where their own value puts them and
  the heading carries no suffix. The **Section order** list names each
  section's head under its count. A person who leaves the directory, or is
  hidden, stops heading a section at once, with nothing to edit. In the API:
  an option's `heads` (directory person ids) on `GET` / `POST
  /api/admin/directory/fields` and `PATCH …/fields/{id}` (400 for an id that
  is not a whole number, more than five, or a person the directory does not
  have), `section_heads` on a preset and as an export override, and `heads:
  [{ id, name }]` per section from `GET
  /api/admin/directory/export-presets/sections`. A field save that changed
  who heads a section audits as `directory.field_updated` with
  `heads_changed: true`.
- **Settings tab: Who must confirm, Deadline and Reminders.** The Read
  confirmation page's Settings tab gains three cards between Confirmation
  statement and Re-confirmation, all under its one **Save settings** row.
  **Who must confirm**: a stacked radio group, **Everyone who can see this
  space** ("Every active account with access to the space, and anyone who
  gains access later.") or **Specific groups, people and roles** ("Only the
  groups, people and roles named here, minus any exclusions."); the second
  opens the pickers **Groups** (each group marked Entra, Google or Manual),
  **People** (under it the rule "People must be able to see this document's
  space. Someone who cannot is shown as "No access" in the preview and is
  not required until access is granted in Space settings."), the **Roles**
  checkboxes (Viewer, Editor, Approver, Admin) and **Exclude** (groups and
  people in one box, placeholder "e.g. Contractors"); a targeted audience
  naming nobody is refused inline ("Name at least one group, person or
  role."). Two checkboxes apply in both modes: **Exempt the document's
  author and approvers** (off) and **Enrol new joiners automatically** (on,
  with "New accounts and people added to the audience get 14 days from the
  day they join"). The live line under them counts the rules as the card
  holds them, nothing written: "Applies to 412 people · 3 without access"
  (the clause only when someone named cannot see the space). Saving toasts
  "Audience saved: 14 people added, 3 people removed from the audience" or
  "Audience saved. Nobody was added or removed." **Deadline**: a stacked
  radio group, **Inherit (14 days, from Security)** (or "…, the workspace
  default" / "…, built-in", naming where the number comes from), **Days
  after assignment** with a Days field (1 to 365, refused inline outside
  that) or **Fixed date** with a date (today or later; "The deadline cannot
  be in the past."; a stored date that has passed shows "This date has
  passed; new assignments use the inherited days until you set another
  date." and Also move existing deadlines recomputes from the inherited days
  without re-sending it One Save applies the deadline rule before the
  audience, so people the same save adds are dated by the rule as saved;
  "Also move existing deadlines" runs after both.); the helper line "Current
  audience: due 29 Oct 2026 · new joiners: 14 days after they join" reads
  the stored rule; the secondary button **Also move existing deadlines**
  recomputes every open deadline from the rule as the card holds it and
  toasts "Moved 412 deadlines" with **Undo** (the previous rule re-applied
  the same way) when the rule changed, or without Undo when it did not (a
  move under the same rule has no inverse). Changing the days applies to
  future assignments; setting or changing a fixed date moves every open
  deadline by itself and the save toasts "Moved 412 deadlines" beside
  "Settings saved.", with Undo. **Reminders**: four number fields in a
  two-column grid, **Remind before due (days)**, **Remind every (days while
  overdue)**, **Escalate after (days overdue)** and **Nudge without a
  deadline every (days, 0 = never)**, each reading "Inherited from workspace
  (3)", "Inherited from Security space (3)" or "Built-in (3)" while blank
  and the field's own sentence once set; and **Policy owner**, a people
  picker whose placeholder is whoever switched the requirement on, with
  "Hears when people are overdue. Leave blank for whoever switched the
  requirement on, else the space's approvers." Re-confirmation and Lifecycle
  are unchanged.
- **`PATCH /api/documents/{id}/ack-settings` takes the three cards'
  fields.** Beside the audience fields above: `due_days` (1 to 365 or null
  to inherit), `due_at` (`YYYY-MM-DD`, today or later, or null) and
  `move_existing` (true moves every open deadline to the rule as it now
  stands; a new or changed fixed date moves them without it; the answer
  carries `moved`), `remind_before_days`, `remind_every_days`,
  `escalate_after_days`, `nudge_every_days` (each in its range or null to
  inherit) and `owner_user_id` (a user id or null; "Owner not found." for an
  unknown id, "The owner must be an active account that can see this space."
  for one who is not), any subset in one call, 400 naming the first problem
  before anything is written; one save of the audience writes the rules and
  reconciles the rows, answering `added`, `closed` and `reopened`, and a
  targeted audience with no include rule is 400 "Name at least one group,
  person or role.". `GET` answers every field beside `owner_name`,
  `requested_by` (whoever switched the requirement on: written by the
  switch-on itself, through the portal's Request or the popover, and kept
  across a later switch-on), `defaults` (the cascade resolved with the
  policy's own layer: `values`, `origin` per key, `space`) and `inherited`
  (the same cascade without it: what a blank field falls back to). Audit:
  `ack.audience_set` {mode, rules, exclude_stewards, assign_new_members,
  added, closed, reopened}; `ack.due_set` {due_days, due_at, from_rule,
  moved_existing, moved} beside the move's own `ack.due_moved`;
  `ack.defaults_set` {scope: "policy", space_id, key, from, to} per reminder
  number or owner that changed, as the space and workspace layers audit
  theirs; the 1.12.0 fields keep `ack.settings_changed`.
- **The shield popover links All settings.** The Read confirmation popover
  keeps its four controls (the Require toggle, the status line with View
  record, When the text changes, Ask everyone to re-confirm…) and gains one
  link, **All settings**, to the document's Read confirmation Settings tab
  for holders of `document.ack_require` on the space or
  `compliance.program_manage`; the audience, the deadline and the reminders
  are set there, never in the popover.
- **Space settings: Policy defaults.** Editing a space (Settings → Spaces)
  opens a **Policy defaults** disclosure with the seven numbers of the
  deadline cascade (Days to confirm, Days for new joiners, Grace days after
  the due date, First reminder, Days between reminders, Days overdue before
  escalation, Days between nudges), each with the placeholder "Inherit (14)"
  showing the workspace's number, and a **Policy owner** picker; a blank
  field inherits, and the values save with the space through `PATCH
  /api/admin/spaces/{id}` `policy_defaults` (refused inline outside each
  range). A policy in that space then reads "Inherit (21 days, from
  Security)" on its Deadline card and "Inherited from Security space (3)"
  under a blank reminder field.
- **The roster acts on its rows.** The Record tab and the portal's expand
  row (`AckRoster`) gain a leading checkbox column, row actions as icon
  buttons (Extend due date…, Exempt…, Remove exemption, Snooze / Unsnooze
  (the date in the toast; Unsnooze's Undo re-snoozes for the days that were
  left), Ask to re-confirm… on a row with a current confirmation) and a bulk
  bar "{n} selected" with the same actions over the checked people (up to
  200 at a time). Every action tells and offers Undo as the inverse call
  ("Exempted Ana Ruiz from "AUP" · Undo", "Extended 12 deadlines by 7 days ·
  Undo", "Snoozed reminders for Ana Ruiz until 27 Oct 2026 · Undo"); the
  re-ask is a notice already sent and offers none ("Ana Ruiz will be asked
  to re-confirm."). A steward holding `document.ack_require` on the policy's
  space acts through the document's own route, a program manager through the
  admin route; the control is disabled while a request is in flight and
  focus returns to the row.
- **Due and Exemption columns.** The roster shows each person's deadline
  and, in plain text, their exemption ("On leave until 1 Dec 2026 · Priya
  Shah · 3 Oct 2026"), the reason and asker of a per-person re-ask, or a
  snooze ("Snoozed until 22 Oct 2026"); the snooze invariant is spelled out
  under the table whenever a snoozed row is on the page.
- **Overdue, Exempt and "Asked again" on the roster.** Status chips gain
  **Overdue** (red, past the due date and the policy's grace) and **Exempt**
  (neutral); a row asked to re-confirm on its own carries "Asked again
  {date}" beside Pending after a real re-ask; the Show filter gains Overdue
  and Exempt.
- The roster JSON (`GET /api/documents/{id}/acknowledgements`) adds
  `asked_again_reason` and `asked_again_by` to each row's re-ask fields and,
  beside `rows`, `defaults.overdue_grace_days`, the policy's resolved grace.
- **Due dates for readers.** A policy's deadline now reaches the person it
  applies to, as information and never a wall: the confirmation card at the
  end of the document carries a chip "Due 29 Oct 2026" (neutral more than
  three days out, amber at three or fewer) or "Overdue since 29 Oct 2026"
  (red); once overdue, one sentence above the same button says "This was due
  29 Oct 2026. Confirming now still records today's date." The notice
  strip's one sentence gains " by 29 Oct 2026" and keeps its one action; the
  sticky document bar shows "Due in 2 days", "Due tomorrow", "Due today" or
  "Overdue" beside the jump link (only "Overdue" stays on a phone). Every
  cue leaves with the pending state. The date comes from the reader's own
  assignment row and the grace from the policy's defaults cascade, formatted
  in the workspace's date format and time zone, so the three surfaces name
  one day.
- **My policies knows about deadlines.** Each row carries the person's due
  date; the To confirm group is ordered overdue first, then the soonest
  deadline, then the most recently changed, and its chips read "Overdue ·
  due 29 Oct 2026" (red) or "To confirm · due 29 Oct 2026" (amber); "Changed
  since you confirmed {date}" and "Confirmed {date} · v12" are unchanged.
  The empty state says policies will appear "with their due dates". `GET
  /api/compliance/mine` rows gain `due_at` and the state `'overdue'`, and
  arrive in the page's order.
- **The dashboard counts the overdue ones.** The "Needs your attention" row
  reads "3 policies need your read confirmation · 1 overdue" and names each
  deadline in its detail ("Expense policy (due 29 Oct 2026)" after the
  space's icon), listing the overdue policy first. New
  `countOverdueAcksFor(userId, scope)` beside `countPendingAcksFor`;
  `listPendingAcksFor` rows gain `due_at` and `overdue`.
- **Each reader is told their own reason.** After a per-person re-ask the
  person asked reads "{name} asked you to confirm this document again on
  {date}" on the strip (ending "by {date}" with their fresh deadline) and
  the card (with the reason), while someone whose confirmation lapsed with
  an earlier whole-audience ask keeps reading that one: the page matches the
  ledger row written at the same instant as the reader's own row (new
  `getMyAssignment(docId, userId)`), and falls back to the newest
  whole-audience reset otherwise. The popover's "asked {date} by {name}"
  speaks for the whole audience only.
- **The portal row's Settings button.** Each live row on Compliance ›
  Policies carries an icon button, **Read confirmation settings** (the
  tooltip and the accessible name), for `compliance.program_manage` holders,
  opening the policy's Settings tab (`/doc/{id}/acknowledgements/settings`):
  who must confirm, the deadline, the reminders, the statement and the rest
  live there, not on the portal.
- **"+6 enrolled this week" on the portal row.** A live row's meta line says
  how many people joined the policy's audience in the last seven days (open
  rows assigned since then: a new account enrolled on arrival, a person a
  rule or a group change admitted, everyone a switch-on enrolled); nothing
  when nobody did. Someone returning to the audience keeps their row and is
  not an enrolment.
- **The deadline on the portal row.** The same meta line reads the policy's
  rule and its standing: **Due 14 days after assignment** (the policy's own
  days, else the space's, the workspace's or the built-in 14) or **Due 29
  Oct 2026** for a fixed date, followed by **· 12 overdue** once anyone is
  past their due date and the grace with no current confirmation.
- **The reminder cadence on the portal row.** A second meta line replaces
  the bare "last reminded 3 hours ago": **last reminded 2 days ago · next
  automatic reminder 29 Oct 2026**, the first half from whichever came
  later, the manual Remind or the sweep (both stamp the same rows), the
  second from the hourly sweep's own rule (before the due date, every N days
  while overdue, a snooze pushing it out), **never reminded** while nobody
  has been, and the next re-confirmation date after it as before.
- **Overdue confirmations on the Overview.** Compliance › Overview gains a
  sixth tile, **Overdue confirmations**: over the live policies, the open
  rows whose due date and grace have passed with no current confirmation
  (the part of Outstanding that is late). `GET /api/admin/compliance`
  carries it as `kpis.overdue`.
- **An Overdue column on the People page.** Each person's row shows how many
  of their outstanding confirmations are past their due date: an error chip
  **2 overdue** when any is, a plain 0 otherwise. `users` rows of the portal
  payload carry `overdue`.
- **The portal payload's new row fields.** Every `docs` row of `GET
  /api/admin/compliance` carries `enrolled_week`, `overdue`, `due_rule` (`{
  due_days, due_at, resolved_days }`: the policy's own rule, both null when
  it inherits, and the days the cascade settles on) and `reminder` (`{
  last_reminded_at, next_reminder_at }`, null on a paused or retired row).
- New tests: `test/ack-statement.test.ts` gains the settings route's new
  fields (the GET's two resolutions agreeing on a fresh policy; the preview
  in space mode and for one user rule, its 400s, nothing written; the
  audience's five refusals, a targeted save closing the unnamed rows with
  its audit row, space mode re-opening them; the deadline's four refusals,
  30 days applying to future rows only, the move dating each row cycle start
  plus 30 with `ack.due_set` and `ack.due_moved`, a fixed date moving by
  itself to the end of its day, the same date again writing nothing; the
  cadence's four refusals, three keys audited as `ack.defaults_set` with
  scope `policy`, the same values again writing none, a clear audited; no
  `ack.settings_changed` from any of it); `test/my-policies.test.ts` (the
  deadline order with its tiebreak over 21 policies, the dashboard's order
  and `due_at` / `overdue`, an overdue row first and counted once by
  `countOverdueAcksFor`, `getMyAssignment`); NEW `test/ack-portal.test.ts`
  (a backdated row overdue on the policy and the person while a confirmed
  one is not and the required and confirmed counts do not move; a row with
  no due date never overdue; the space's grace delaying both counts and a
  shorter one restoring them). The e2e specs gain the Settings tab's three
  cards and the space disclosure (`e2e/ack-settings.spec.ts`), the Record
  tab end to end (NEW `e2e/ack-roster.spec.ts`: the Due and Exemption
  columns, the Overdue and Exempt filters, Extend and Exempt with Undo,
  Snooze and Unsnooze, Ask to re-confirm… with its chip, the bulk bar over
  two rows), the twin route's bound, the snooze invariant and the
  self-exemption 400 (`e2e/compliance-rbac.spec.ts`), My policies' overdue
  row and the reader's cues (NEW `e2e/my-policies.spec.ts`), the per-person
  re-ask's own sentence on the card (`e2e/acknowledgements.spec.ts`) and the
  portal row's settings button, "+1 enrolled this week", the deadline copy,
  the Overdue tile and the reminder subtitle
  (`e2e/compliance-portal.spec.ts`).

### Changed
- "Who owes a policy" is no longer recomputed from the space's visibility at
  read time; it is the policy's open assignment rows (not removed, not
  exempt) for active accounts. The portal, the Record tab, the people view,
  My policies, the badge, the dashboard row, the summary, the counts frozen
  on retirement and the notices all read the same rows, and a confirmation
  is current against the later of the document marker and the person's own
  cycle start, so a per-person re-ask or a return to the audience shows that
  person pending and nobody else.
- The nav gate for Compliance (`hasPolicyInScope`) now asks whether any
  policy in scope asks this person, not whether a policy exists in scope:
  people outside every audience no longer see the item.
- Switching a policy's requirement on and un-retiring it reconcile the
  audience at once (the switch-on also writes the policy's settings row);
  retiring leaves the rows as they are, since `ack_required = 0` already
  takes the policy out of every sum.
- **The document's "last decision" is the whole audience's.** The shield
  popover's status line, the summary API's `last_decision`, the Record tab's
  subtitle and the portal's "Last asked" line are dated from the newest
  decision that concerned everyone (scope `all`); a per-person re-ask is a
  row in History, not the document's last ask. (`lastAckDecision` takes
  `scope`; `ackSummary` asks for `all`.)
- `claimReconfirmation` no longer throws on `userIds`: it is the per-person
  statement, in the same transaction shape as the whole-audience one (the
  ledger row and the notice roll back with it). Its answer carries `scope`,
  `asked_at`, `user_ids` and `skipped` on both paths.
- The hourly tick's read-confirmation work is one orchestrator,
  `complianceHourly` (the audience reconcile, expired exemptions, reminders,
  escalations, then the re-confirmation cycles, each an atomic claim with
  its own error handling, tagged `[compliance]` in the log), in place of the
  1.12.0 inline re-confirmation call. `claimDueRecertifications` and
  `recertifyDueAcks` take the workspace defaults and time zone the tick
  loads once (`defaults`, `timeZone`) and read them themselves when a caller
  passes none.
- `GET /api/documents/{id}/acknowledgements` rows and the roster sort exempt
  rows last (pending, then confirmed, then exempt).
- The pg `date` parser now reaches two columns: `documents.ack_effective_at`
  and `policy_settings.due_at`, both read as `'YYYY-MM-DD'` text on purpose.
- The empty-body answer of `PATCH /api/documents/{id}/ack-settings` lists
  the eighteen settable fields.
- The Settings tab saves only the fields that changed since the last save
  (the rules travel whole whenever any of them moved), so an unrelated save
  never re-judges a stored fixed date that has since passed.
- The Record tab's Show filter is All / Pending / Overdue / Confirmed /
  Exempt; Pending still lists everyone who has not confirmed (overdue people
  included) and never an exempt person.
- The version history's reset chip says "Asked 3 people to re-confirm"
  ("Asked 1 person …") for a per-person re-ask instead of "Asked everyone to
  re-confirm" (the history page passes the decision's scope and count).
- The audit label for `ack.reconfirmation_requested` is now "Asked to
  re-confirm" (it covers the whole-audience and the per-person ask).
- The dashboard's policies row lists the person's priority (overdue, then
  the soonest deadline, then the most recently changed) instead of the most
  recently changed alone, so its three titles are My policies' first three.
- **The portal row's meta text is two lines.** The first is the audience and
  the deadline ("Updated 3 Oct 2026 · +6 enrolled this week · Due 29 Oct
  2026 · 12 overdue"), the second the reminders and the cycle ("last
  reminded 2 days ago · next automatic reminder 29 Oct 2026 · Next
  re-confirmation 1 Jan 2027"); nothing moved off the row.
- **The expand row's roster acts.** Expanding a policy row on Compliance ›
  Policies now shows the Record tab's roster with its checkbox column, the
  Due and Exemption columns, the Overdue / Exempt / Asked again chips, the
  row actions and the bulk bar, posting to
  `/api/admin/compliance/assignments` for `compliance.program_manage`
  holders and read-only for everyone else; every action and every Undo
  reloads that roster and the counts above it.
- The All confirmations view and the ledger CSV measure a confirmation
  against the later of the document marker and the person's own cycle, as
  every count does, so after a per-person re-ask they agree with the Current
  version view.
- A pause does not stop the clock: when a paused policy is published again
  (by hand, in bulk, on schedule or through an approved change request), or
  a retired one is un-retired, every open row whose deadline ran out
  meanwhile is re-armed from the cascade with its reminder and escalation
  stamps cleared, so nobody is overdue and escalated at the first tick for a
  date that passed while nothing was asked.

### Upgrading
- **Schema additions, all metadata-only.** Three new tables
  (`policy_settings`, `policy_audience_rules`, `policy_assignments`) with
  four indexes; one column on `spaces`, `policy_defaults` (jsonb, NOT NULL
  DEFAULT `'{}'`); and one on `ack_outbox`, `payload` (jsonb, nullable, no
  default: what a sweep hands the delivery beside the recipient list). A
  1.12.0 binary boots on a 1.13.0 database and ignores all of them. Every
  existing space reads as inheriting everything; the workspace's existing
  `ack_defaults` keys (`edit_default`, `keep_reason_required`,
  `recert_months`) are untouched, and the seven new keys are absent until an
  admin saves the card, which reads as the built-ins.
- **One migration, and no count moves.** On the first boot a one-shot
  migration (flag `policy_assignments_migrated`, counts logged as `[ack]
  policy audiences materialised: …`) writes one settings row per policy that
  requires confirmation or was retired (space mode, new joiners enrolled)
  and one open row per person who owed it under 1.12.0's rule, dated from
  the confirmation marker, so every roster, every tile and every
  confirmation's currency are the same before and after
  (test/ack-boot.test.ts proves it on a 1.12.0-shaped database, booted
  twice). Nothing is sent: the welcome notice is for accounts created after
  the upgrade. A policy switched on by a 1.12.0 instance during a rolling
  deploy, or an account created or a policy switched on while rolled back to
  1.12.0, heals at the next hourly sweep; the rows it writes take the
  policy's cycle, so every confirmation recorded in the meantime stays
  current and no count moves.
- **Nothing starts overdue, and nothing is reminded or escalated on its
  own.** The migration dates nobody; due dates appear as rows are enrolled,
  re-asked or cycled from now on, and a workspace that wants its existing
  audiences dated sets a rule on the policy's Settings tab and uses "Also
  move existing deadlines", which dates every open row from its cycle start.
  A row is reminded only once its due date is within the cadence, and
  escalated only once it is past the due date by the grace and the escalate
  days, so a workspace whose policies get 14-day due dates sees its first
  automatic reminders eleven days later; set the numbers under Program
  settings → Deadlines and reminders before then if the built-ins are not
  wanted. A crash between the claim and the notice drops that cycle's
  reminder (the next cadence step sends it), as training does.
- Read confirmation emails and in-app lines gain the "by {date}" clause only
  for people whose row carries a due date; everyone else sees the 1.12.0
  copy. Custom `ack_request` templates are not changed.
- **Rollback to 1.12.0 is supported.** The exemption, snooze and deadline
  columns live on `policy_assignments`; 1.12.0 ignores them and counts
  eligibility the old way, so after a rollback a targeted audience reads as
  everyone in the space and an exemption recorded on 1.13.0 is not honoured
  (everyone is counted again) until the upgrade is repeated; nothing is
  lost.
- Both CSV headers grew five columns at the end (the per-policy file now has
  34 columns, the portal-wide file 30). Scripts that read by column name are
  unaffected; scripts that count columns need the new totals.
- `POST /api/documents/{id}/ack/reconfirm` now accepts `user_ids` (a client
  that sent it before 1.13.0 was answered 400 "Per-person re-asks arrive
  with audiences."); the `ack.reconfirmation_requested` audit entry gains
  `scope`, `user_ids` and `skipped`, and existing keys are unchanged.
- **Audit log.** New keys `ack.audience_set`, `ack.auto_enrolled`,
  `ack.audience_reconciled`, `ack.due_set`, `ack.due_moved`,
  `ack.defaults_set`, `ack.exempted`, `ack.exemption_revoked`,
  `ack.due_extended`, `ack.due_extension_undone`, `ack.bulk_extended`,
  `ack.snoozed`, `ack.unsnoozed` and `ack.reminder_auto`; `ack.escalated` is
  now written; `ack.recert` carries `rearmed`. The seven deadline and
  reminder numbers under Program settings audit as `ack.defaults_set` (scope
  `workspace`) rather than `settings.compliance`; the other program settings
  are unchanged.


- Nothing to run for the cards, the roster, the reader's cues or the portal:
  they read the rows and columns the migration and the sweeps write. A
  policy without a `policy_settings` row (switched on by a 1.12.0 binary
  during a rolling deploy) gets one on its first save from the Settings tab
  or at the next hourly reconcile, whichever comes first; until a policy has
  an assignment row for a person, that person sees no card and no cues, as
  the audience rules say.
- The portal payload's new fields (`kpis.overdue`, `users[].overdue`, and
  `enrolled_week`, `overdue`, `due_rule`, `reminder` on `docs` rows) and the
  roster JSON's `asked_again_reason`, `asked_again_by` and `defaults` are
  additive; a client built against 1.12.x ignores them. The overdue counts,
  the tile and the People column read `policy_assignments.due_at` through
  the grace cascade, so a workspace upgraded from 1.12.0, whose migrated
  rows carry no due date, shows 0 overdue until deadlines are set.
- **Directory: nothing to migrate.** A preset saved before 1.13.0 has no
  section order and prints its sections in the field's order, as it did; no
  option has heads until an admin picks some, and until then every page, PDF
  and CSV is what it was (a preset saved before 1.13.0 reads as **Section
  heads first** on, which prints nothing new while no field has a head). A
  1.12.x binary reads a field with heads and ignores them; saving that field
  while rolled back writes its options without their heads, which must be
  picked again after the re-upgrade.

## [1.12.0] - 2026-10-19

Read confirmation, part four: a page of your own, the Record tab as a
ledger, the statement and a typed signature on every confirmation, annual
re-confirmation on an interval, and retirement. (Enterprise, `policy_ack`.)

### Added
- **My policies.** Compliance in the main navigation now opens on a page
  of your own: every policy you are asked to read and confirm, and where
  you stand on each. A standing line ("3 of 5 policies confirmed") and a
  progress bar, then two groups: **To confirm** (the most recently
  changed first, matching the row's "Updated" line) and **Confirmed**. Each row is the policy's space and title,
  linking straight to the confirmation card at the end of the document,
  when it was last saved ("Updated 3d ago"), and one chip from a closed
  set: **To confirm**, **Changed since you confirmed 3 Mar 2026** (an
  edit, a re-ask or the annual cycle lapsed an earlier confirmation) or
  **Confirmed 3 Mar 2026 · v12**. A filter box appears over ten rows.
  With nothing in scope the page reads "Nothing to confirm"; once
  everything is confirmed, "You're up to date. 5 policies confirmed."
  closes the Confirmed group. No history, print or CSV here: the person
  record (1.14.0) holds those. In the API: `GET /api/compliance/mine`
  answers `{ rows: [{ id, title, space_icon, space_name, state,
  acknowledged_at, prior_acknowledged_at, rev, updated_at }], confirmed,
  total }` with `state` one of `pending`, `reconfirm` or `confirmed`
  (`overdue` arrives with due dates in 1.13.0); any role, 402 without the
  licence.
- **The Compliance section is routed.** One header and a tab row over
  **My policies** (`/compliance`), **Overview** (`/compliance/overview`,
  the tiles), **Policies** (`/compliance/policies`: Request read
  confirmation, every policy's progress with Remind, Ask everyone to
  re-confirm…, Stop requiring, the per-policy download, the roster expand
  and the Paused group, and the matrix's Export CSV on the Policy progress
  card) and **People** (`/compliance/people`), with **Settings**
  (`/compliance/settings`) as the last tab. The row lists only the tabs
  the viewer may open: the three portal pages need
  `compliance.program_read` (anyone else gets the not-found page, as the
  training pages answer), Settings needs `compliance.program_manage`.
  Every portal action, dialog, toast and sentence is as it was.
- **Who sees Compliance.** The sidebar row shows for anyone with a policy
  in a space they can see, not only portal managers, and never without
  the licence: people whose workspace keeps every policy in spaces they
  cannot see never get the row, and it stays once everything is
  confirmed. The row carries a badge with the number of policies to
  confirm ("3 policies to confirm" to a screen reader), like Training's
  open assignments; while it does, the sidebar's More fold stays open, so
  work waiting for you is never behind a fold.
- **What the reader confirms is on the record.** Every confirmation now
  stores the confirmation statement the server showed when the button was
  pressed, as `statement_text` on the row, so an auditor reads the words the
  person agreed to rather than the words the workspace uses today. The
  statement is the policy's own when it has one (below) and the workspace
  default from Program settings otherwise; the client never supplies it. The
  row also keeps the browser's User-Agent (`user_agent`, the first 300
  characters; the audit row carried it since 1.10.1, the record did not),
  shown and exported under the same rule as the IP address. The JSON record
  (`GET /api/documents/{id}/acknowledgements`) carries `statement_text`,
  `signed_name` and `identity_proof` on every row and former-staff row
  (`null` while pending). Confirmations from before 1.12.0 read as unsigned
  with no statement text; nothing is backfilled or guessed.
- **A policy can carry its own confirmation statement.** The Read
  confirmation page gains a **Settings** tab (Record · History · Settings,
  shown to holders of `document.ack_require` on the space and to program
  managers) with a card, **Confirmation statement**, and one **Save
  settings** row. The statement field ("Shown above the confirm button and
  stored with every confirmation. Legal teams may add a clause such as "and
  that I will comply with it".") takes up to 500 characters, shows the
  workspace default as its placeholder and reads as the default when left
  blank; the card at the end of the document renders it as Markdown directly
  above the button, so pressing the button is the confirmation itself and no
  dialog asks twice. `GET /api/documents/{id}/ack-settings` answers `{
  statement, statement_default, signature }` and `PATCH` takes any subset of
  `{ statement, signature }` (the statement trimmed, 500 characters at most,
  `null` or blank to return to the default; `signature` a boolean), answers
  the same shape read after the write, refuses the first problem it finds
  with 400 (an unknown key included, so a field from a later release never
  saves silently) and writes one `ack.settings_changed` audit row `{
  statement_changed, signature, signature_changed }` when something
  changed, none for a no-op. The route takes the guards of its sibling
  routes, in their order: the document in the caller's scope (404, a draft
  the caller may not read included), the licence (402), then
  `document.ack_require` on the document's own space or
  `compliance.program_manage` (403), so the shipped Compliance manager
  preset, which the Settings tab admits, saves from the tab too.
  `superseded_by_title` is answered only when the replacement is in the
  caller's own scope (the id always is, so the chip falls back to
  "Document #id"). Everything a PATCH can be refused for is judged before
  anything is written, the replacement first, and `next_recert_at` on a
  policy with no interval (and none in the same call) answers 400 "Set an
  interval before a next re-confirmation date.", so a 400 means nothing
  changed and no audit row was written.
- **Optional typed signature per policy.** The same card's switch, **Require
  typed signature** ("The reader types their full name; local accounts also
  re-enter their password. SSO accounts are identified by their sign-in
  session."), adds a **Sign to confirm** block to the card at the end of the
  document: **Type your full name to sign** ("Exactly as it appears on your
  account: Dana Whitfield") and, for an account with a password,
  **Re-enter your account password**. The confirm button waits, with the
  help "Sign above to confirm" under it, until the typed name matches the
  account's (case and spacing do not matter); the password is checked on the
  server. The done state then reads "You confirmed version 12 on 3 Mar 2026,
  14:02, signed as Dana Whitfield." and the printed standing line ends
  "· signed as Dana Whitfield". A
  kept edit's **Re-confirm the current text** asks for the signature again
  on such a policy. The row stores the name as typed (`signed_name`) and how
  the signer was identified (`identity_proof`: `password` for a local
  account that re-entered it, `sso_session` for an SSO account, which has no
  password to re-enter and is identified by the session that reached the
  route, `typed_name_only` for a local account that somehow carries no
  password hash; `''` on an unsigned row). The password is never stored and
  never reaches an audit row: the route takes it out of the body before
  anything else reads it. `POST /api/documents/{id}/ack` accepts `{
  signed_name, password }` beside `version_id` and `reached_end`, answers
  409 "Type your full name exactly as it appears on your account (Dana
  Whitfield)." or "Password check failed. Re-enter your account password to
  sign." without recording anything, and its 200 body gains `signed_name`.
  The password check sits behind the sign-in throttle, counted against
  the username-and-address pair only: five wrong passwords lock that pair
  for fifteen minutes, for signing and for the sign-in form alike, and the
  route answers 429 "Too many failed attempts. Try again in 15 minutes.";
  the sign-in form's per-address spray counter is not fed, so an office
  signing a policy from one address cannot lock its own sign-in. A
  signed-in session is therefore not an unthrottled way to guess the
  account's password, and a wrong password is on the record as a failed
  sign-in is: `auth.login_failed` with `via: "attestation"` against the
  policy, and `auth.lockout` (`minutes: 15`) when that miss engaged the
  lock. The password itself reaches no row. The audit row
  `document.acknowledge` gains `signed_name` and `identity_proof` beside
  `user_agent`.
- **The Record tab is a real table.** The per-document Read confirmation
  page's Record tab now runs on the house table with the house controls
  over it: a **Show** switch (All / Pending / Confirmed), a **Filter
  people** box with its live count ("3 of 42 people"), paging at 50 rows,
  and a **View** switch between **Current version** (one row per person
  asked, their confirmation that counts against the marker) and **All
  confirmations** (every confirmation ever recorded for the document,
  newest first, including the ones a later re-confirmation or a re-ask
  replaced). The current view's columns are Person, Role, Status,
  Confirmed, Version, **Signed** (the name typed when the policy requires a
  signature, behind a pen icon; blank otherwise), Read time and Reached end
  (self-reported); the All confirmations view shows Person, Confirmed,
  Version, Signed, Read time and, for a viewer who holds
  `compliance.export`, **IP**. A confirmation whose account has since been
  removed shows the name recorded at the time with an **Account removed**
  chip. The collapsed former-staff section gains the Signed column too; the
  two footnotes and the progress bar stay.
- **An Export menu replaces the Export CSV button** on the record page:
  **Export CSV** (the per-policy record, as before), **Ledger CSV (all
  confirmations)** (every confirmation ever recorded for the policy, for
  `compliance.export` holders only, because it carries the IP address and
  user agent of each) and **Print…** last. The printed page opens with a
  title line "Read confirmations · {policy} · as of {date}" and keeps every
  control off paper.
- **The ledger.** `GET /api/documents/{id}/acknowledgements?view=all`
  answers every confirmation ever recorded for the document as JSON (`rows`
  with `superseded`, `account_removed`, `current`, the version, hash and
  evidence fields, the statement, signature and identity proof; `ip` and
  `user_agent` blank unless the caller holds `compliance.export`).
  `GET /api/documents/{id}/acknowledgements?format=ledger` downloads the
  same as CSV, and `GET /api/admin/compliance?format=ledger` the whole
  workspace's ledger (every document, purged ones under the title recorded
  at the time, grouped by document, newest first within each); both need
  `compliance.export` and answer 403 without it. The ledger header is
  `document,document_id,space,name,username,email,role,acknowledged_at,superseded,version,version_id,content_sha256,version_source,statement,signed_name,identity_proof,read_seconds,reached_end_self_reported,ip,user_agent,account_removed`.
  A row is `superseded` when the current view no longer shows it: a later
  confirmation by the same person exists, or everyone was asked again after
  it. The two ledger downloads write `ack.export` with `{ format: 'ledger',
  doc_id: <id> | 'all', rows, with_ip: true }` before the response streams,
  beside the roster and matrix rows 1.10.1 introduced.
- **Annual re-confirmation on an interval.** A policy can ask everyone to
  read and confirm it again every 6, 12 or 24 months (any whole number of
  months from 1 to 60 through the API) without anyone editing it. Each
  policy stores its **next re-confirmation date**: set with the interval
  (the last ask plus the interval, or 14 days out when that is already
  past, so a policy last asked two years ago schedules a first cycle
  people can see coming instead of firing at the next tick), restarted by
  every reset (a material change, a merge, a restore, an approval, a
  scheduled publish, **Ask everyone to re-confirm…**, a cycle) and left
  alone by an editorial fix. When the date passes, the hourly sweep moves
  the confirmation marker to the newest version in one atomic claim (the
  statement moves the date its own condition tests, so every app instance
  may run it and each cycle fires once), writes a **Reset** row from
  source *Annual re-confirmation* by *Scheduler* on the History tab with
  the confirmations it reset and the people eligible, and queues one
  notice that goes out at once and is never coalesced: *Please re-confirm
  "Expense policy"* with "Annual re-confirmation: it has been 12 months
  since you confirmed "Expense policy". Please read it again and confirm."
  The reader's strip and card already show the cycle's own sentence
  instead of a comparison (1.11.0, B3). A paused (unpublished), trashed or
  retired policy, and a draft branch, wait until they are live again. Each
  cycle is audited as `ack.recert` ("Asked for annual re-confirmation") by
  the system with the version, the confirmations reset and the people
  eligible; the delivery writes its own `ack.recert` with the counts, as
  before.
- **Effective date.** A policy is dated the day its requirement is first
  switched on (`ack_effective_at`), kept through an off-and-on and through
  an upgrade (existing policies are undated until someone dates them on
  the Settings tab). The effective date and the next re-confirmation date
  are calendar days and read as the day chosen in every time zone: the
  card's "Effective 1 Jan 2026", the popover's "next 1 Jan 2027", the
  portal row's "Next re-confirmation 1 Jan 2027" and the Settings tab's own
  line go through one day formatter pinned to UTC, so a workspace west of
  UTC no longer reads the day before.
- **Program settings → Re-confirmation.** A **Re-confirm every** default
  (Never / 6 months / 12 months / 24 months; Never until an admin chooses)
  that a policy receives when it is first set to require read
  confirmation, with "Applied when a policy is first set to require
  confirmation. Each policy can change it on its Settings tab." Saved as
  `ack_defaults.recert_months` (null, 6, 12 or 24; anything else answers
  400 "must be 6, 12 or 24 months, or null for never", and a hand-edited
  value the build does not offer reads as Never), audited
  `settings.compliance` per changed key like the other defaults. A
  policy's own interval survives a later change of the default and an
  off-and-on of its requirement.
- **Retire a policy.** A policy can be retired: an end-of-life state beside
  the document's status that keeps the evidence. `POST
  /api/documents/{id}/ack/retire { reason }` (ten characters or more)
  switches the requirement off and records who retired it, when and why in
  one statement, guarded on the policy not being retired already (409 "This
  policy is already retired."). The confirmation marker stays where it is,
  so the final roster is reproducible from the ledger; the policy's queued
  notices (a reminder, a re-ask not yet sent) are cancelled; and the decision
  ledger gains a **retired** row with the standing frozen at that moment
  (confirmed of required, and the version people had been asked to confirm).
  The document itself is untouched: unpublish it separately if people should
  no longer read it, and a paused (unpublished) policy can be retired too.
  For holders of `document.ack_require` on the space or
  `compliance.program_manage`; the answer is `{ ok, acked, required, rev }`.
  Audit: `ack.retired` ("Retired policy") with the reason, the replacement,
  the frozen counts, the version and the number of notices cancelled.
- **What readers see on a retired policy.** The confirmation card and the
  sticky control are gone (the policy asks nobody), and the notices strip
  shows one neutral row for everyone: "Retired 3 Mar 2026 · replaced by
  Expense policy 2026", with the replacement as a link when the reader may
  open it, or "Retired 3 Mar 2026" alone. For a manager, the shield
  popover shows "Retired 3 Mar 2026 · un-retire it on the Settings tab"
  (the tab linked) in place of the Require readers to confirm switch,
  which PATCH /ack would only refuse with 409.
- **Un-retire.** `POST /api/documents/{id}/ack/unretire` clears the
  retirement (the replacement too) and switches the requirement back on.
  Confirmations made before the policy was retired count again, unless the
  text changed while it was retired: a save with the requirement off moves
  the marker, so those people are asked again rather than shown as current
  for words they never read. A re-confirmation cycle that fell due while
  the policy was retired is moved a whole interval out in the same
  statement, so nobody is asked again the day a policy comes back. An
  unpublished document resumes as Paused. 409 "This policy is not retired."
  otherwise; the answer is `{ ok, current, eligible }`. Audit:
  `ack.unretired` ("Resumed retired policy") with the standing and
  `superseded_by_cleared`, the replacement the un-retire removed (`null`
  when there was none), as `ack.retired` names the one that was set. The
  "Policy resumed: 42 of 50 confirmations still current" toast offers
  **Ask everyone to re-confirm…** while anyone's confirmation is still
  current, on the Settings tab and in the portal: the same question and
  reset as the page header's button.
- **A replacement.** `documents.ack_superseded_by` names the policy that
  replaced a retired one; it is validated as a published document other
  than the policy itself, inside the caller's scope. `PATCH
  /api/documents/{id}/ack-settings { superseded_by }` sets it (400 with
  the reason when it is refused), audited as `ack.settings_changed` with
  the old and new ids.
- **The compliance portal keeps retired policies.** `GET
  /api/admin/compliance` lists them after every live and paused policy,
  each with `ack_retired_at`, `ack_retired_by_name`, `ack_retired_reason`,
  `ack_superseded_by`, `superseded_by_title` and `retired_rev`, and with
  `required` and `acked` frozen at retirement (the final standing, "42 of
  50 confirmed v12"). The tiles leave them out, and the request picker
  (`candidates`) never offers one, so "Request read confirmation" cannot
  silently re-require a retired policy.
- **The Trash keeps the evidence.** A trashed document with confirmations
  on record is no longer removed by the retention sweep. It waits in the
  Trash with a chip, "Retired policy · 42 confirmations on record" (or
  "Policy · 42 confirmations on record" for one that was never retired),
  and "kept until deleted forever" in place of its purge date, until an
  administrator chooses **Delete forever**, which archives the confirmed
  text first as before. Trashing a retired policy is allowed.
- New tests: `test/attestation.test.ts` (the name rule and its username
  fallback, local versus SSO versus hash-less accounts, a wrong password,
  the throttle engaging on the fifth failure, which says so, and refusing
  the right password until it lifts, the pair-only rule: another account
  on the same address still signs after one account's five failures and
  the address is not locked for sign-in, and that the result never carries
  the password or the typed name); `test/ack-statement.test.ts` (the stored
  statement is the served one, workspace default or the policy's own,
  never the client's; the User-Agent cut at 300; a 1.11.x-shaped call takes
  the defaults; a signature policy's 409s, the signed row, the roster and
  `getCurrentAck` carrying the name, and the audit row without the
  password; a wrong password audited as `auth.login_failed`, the fifth as
  `auth.lockout`, the right one then 429; a console spy proving the
  password reaches no log line; the settings route's GET, every 400, the
  trim, the no-op, the subset, the clear, a viewer's 403 and an anonymous
  401; a refused replacement beside other fields changes nothing and
  writes no row; a next date without an interval refused by name);
  `test/training-signature.test.ts` (the training route's signature branch
  driven directly: wrong name 409 and wrong password 409 in the route's
  own words, the sixth attempt 429, the right pair 200 with the name
  recorded, a miss audited without the password);
  `test/markdown-inline.test.ts` (the inline schema keeps emphasis, code
  and a link and drops an embed, a video, an image, a task list, a
  heading, raw HTML and styles); `test/ack-ledger-view.test.ts` (the
  ledger's ordering, superseded rule, removed-account snapshot and
  purged-document rows) and the CSV headers' legacy prefixes, the ledger
  header and the personal-data rule (ip and user agent blank without
  `compliance.export`); `test/my-policies.test.ts` (the three states and
  their order, the scope rule, the badge count, a retired policy absent);
  `test/ack-sweep.test.ts` (two sweeps in parallel fire one cycle, one
  ledger row and one notice; a marker older than the interval schedules the
  first cycle 14 days out; a paused, trashed or retired policy waits; a
  reset moves the next date) and the default interval round-tripping and
  refusing 7 in `test/compliance-settings.test.ts`; `test/ack-retire.test.ts`
  (retire freezes the counts and writes the ledger row, a second retire is
  refused, edits while retired advance the marker, a retired policy is out
  of the candidates and the pending list, the purge guard, un-retire with
  the prior confirmations current, the PATCH 409, the cancelled outbox
  rows); and the double-boot test's three blocks (every new column, default
  and foreign key after an upgrade boot, existing rows unsigned and no cycle
  scheduled, a 1.11.x-shaped INSERT taking the defaults, values set between
  boots surviving a second boot). The e2e specs gain the signature document
  (the settings route's defaults and validation, the policy's own statement
  on the card, the button waiting on the name, a wrong password's toast, the
  signed confirmation and the record carrying the name and the proof), the
  Record tab's controls, the All confirmations view listing a superseded
  row, the Export menu and the ledger download, the 403 on both ledger files
  for a role without `compliance.export`, My policies (the API shape, the
  standing line, the row and its chip and link, the badge, the dashboard
  row, the up-to-date line, the "Changed since you confirmed" chip after a
  re-ask, and a plain viewer's one-tab section with the portal paths
  answering not found), the routed portal pages, and the API-level retire
  and un-retire flow (403 for a read-only role, the DocNotices row, the
  card restored).
- **The compliance portal's Retired group.** Compliance › Policies lists
  retired policies in a collapsed **Retired · 3** group at the foot of the
  Policy progress card, below Paused, each row with a neutral **Retired
  3 Mar 2026** chip (who retired it is the chip's tooltip), the final
  standing frozen at retirement ("42 of 50 people confirmed v12"), the
  reason, **Replaced by** with the replacement as a link when one was
  named, **View record** (the policy's Read confirmation page, which stays
  open with History) and the per-policy CSV for exporters. No Remind, no
  re-ask, no Stop requiring: nothing is asked and nothing can be stopped.
  **Un-retire** is the row's one action for `compliance.program_manage`
  holders: it asks once ("Resume read confirmation for "Expense policy"?
  Confirmations made before it was retired stay on record. If the text
  changed while it was retired, people whose confirmation is older than the
  current version are asked again." / **Resume**) and toasts "Policy
  resumed: 42 of 50 confirmations still current"; while any confirmation
  is still current the toast carries **Ask everyone to re-confirm…** as
  its action, the row's own question and POST, for the case where that
  number is the wrong one.
- **Retire policy… on the portal row.** Beside Remind, Ask everyone to
  re-confirm… and Stop requiring, managers get **Retire policy…**, which
  opens the same question as the Settings tab's Lifecycle card ('Retire
  "Expense policy"?', the standing, "Why is this policy being retired?" with
  a reason of at least 10 characters, **Retire policy**), posts to the
  policy's retire route and toasts "Policy retired: 42 of 50 confirmations
  on record"; the row moves to the Retired group.
- **Re-confirmation on the portal.** A policy with an interval shows
  "Next re-confirmation 1 Jan 2027" on its row's meta line, after "Updated
  … · last reminded …". Compliance › Overview gains a fifth tile,
  **Re-confirmation due in 30 days**, counting the live policies (published,
  required, not retired) whose next date falls within 30 days; `GET
  /api/admin/compliance` carries it as `kpis.recert_due_30`, and every
  `docs` row now carries `ack_recert_months`, `ack_next_recert_at` and
  `ack_effective_at`.
- **The Record tab's subtitle counts cycles.** On a policy with an interval
  the sentence under the Read confirmation title ends "· Cycle 4 · annual"
  ("· Cycle 2 · every 6 months"): the first ask is cycle 1 and every annual
  re-confirmation on the History tab starts the next.
- **Settings tab: Re-confirmation and Lifecycle.** The Read confirmation
  page's Settings tab gains two cards under its one **Save settings** row.
  **Re-confirmation**: **Re-confirm every** (Never, 6 months, 12 months or
  24 months, the workspace's value marked "(workspace default)", and an
  interval the API set outside those four shown as it is, "18 months");
  **Next re-confirmation**, shown once an interval is chosen and prefilled
  the way the server schedules it (the day everyone was last asked plus the
  interval, or 14 days out when that has already passed), with the help
  "Everyone is asked again on this date. A material change restarts the
  interval." and a past date refused inline ("The next re-confirmation date
  cannot be in the past."); a warning when the first cycle was pushed out
  ("People last re-confirmed 18 months ago. The first cycle is scheduled
  for 2 Nov 2026: change the date, or use Ask everyone to re-confirm
  now."); and **Effective date**. **Lifecycle**: **Replaced by**, a picker
  over the published documents you can see, saved with the settings and
  shown to readers once the policy is retired; **Retire policy…**, which
  asks the same question as the portal row (above) and retires the policy
  in place, the card then reading "Retired 3 Mar 2026 by Mia Manager" with
  the reason; and **Un-retire**, which asks the same question as the
  portal's and resumes with the same toast, "Policy resumed: 42 of 50
  confirmations still current". Only a date you change is checked: a
  stored next date that has already passed (a retired or paused policy's,
  which the sweep leaves alone) shows the hint "This date has passed; the
  next cycle fires when the policy is live again." under the field, and
  the statement, the signature and the replacement still save. After
  Retire or Un-retire, focus lands on the button that replaced the one
  used (the card's heading for a moment while the page refreshes), never
  on the page body.
- **`PATCH /api/documents/{id}/ack-settings`** takes `recert_months` (a
  whole number of months from 1 to 60, or null for never),
  `next_recert_at` (a date not in the past, or null to schedule from the
  last ask), `effective_at` (a date, or null) and `superseded_by` (the id
  of a published document in your scope, or null), any subset in one call,
  400 naming the first problem ("A policy cannot be replaced by itself.",
  "The replacement must be a published document you can see."). `GET`
  answers them beside `marker` (when everyone was last asked),
  `recert_default` (the workspace interval) and `superseded_by_title`. The
  `ack.settings_changed` audit row carries what the PATCH moved
  (`recert_months`, `next_recert_at`, `effective_at`, and the replacement's
  old and new ids as above), and a PATCH that changes nothing writes none.
- **The cycle on the document.** The shield popover's status line gains a
  second line, "Re-confirm yearly · next 1 Jan 2027", and the confirmation
  card's version line gains "Effective 1 Jan 2026 · re-confirm yearly"
  (either half alone when the other is unset; nothing without both).

### Changed
- **CSV columns appended; existing columns unchanged.** Both the per-policy
  CSV and the portal matrix append six columns at the end, in this order:
  `statement` (the confirmation statement the person confirmed under),
  `signed_name`, `identity_proof` (`password`, `sso_session` or
  `typed_name_only` when the policy requires a signature; blank otherwise),
  `recert_months`, `effective_at` and `next_recert_at` (the policy's
  re-confirmation settings, blank while none are set). The per-policy CSV's
  `user_agent` column, reserved and blank since 1.10.1, is now filled for
  confirmations made on 1.12.0 or later under the same rule as `ip`: filled
  only when the caller holds `compliance.export`, blank otherwise. The JSON
  roster rows carry `user_agent` beside `ip` for an exporter.
- **The portal matrix leaves out retired policies**, as the portal's tiles
  do: nobody owes a retired policy, so it has no row there. Its evidence
  stays exportable through its own record page (Export CSV and the ledger
  CSV) and in the workspace ledger.
- **A retired policy stays retired until un-retired.** `PATCH
  /api/documents/{id}/ack { required: true }` on a retired policy answers
  409 "This policy is retired. Un-retire it first.", and so does every
  portal action on one (`POST /api/admin/compliance` with `request`,
  `remind` or `stop`); the switch-on itself refuses a retired policy, so no
  path but un-retire brings the requirement back while the retirement
  stands.
- The decision ledger's `retired` outcome, reserved since 1.10.0, is now
  written; the History tab and the ledger exports show it with the frozen
  counts.
- **The portal's roster expand is the Record tab's roster.** Expanding a
  policy row on Compliance › Policies now shows the same table as the
  policy's Record tab: Person with email, Role, the Confirmed / Pending
  chip, the confirmation time, the version, the typed signature, Read time
  and Reached end, with the **Show** filter, **Filter people** and its live
  count, and a pager past 50 people, in place of the four-column table of
  1.10.1. The IP column is not shown here (it belongs to the All
  confirmations view, which the expand row does not offer); the per-policy
  CSV and the Record tab remain the complete record.
- The Overview's tiles follow the page width.
- `GET /api/documents/{id}/ack` (the summary) carries `ack_recert_months`,
  `ack_next_recert_at` and `ack_effective_at`.
- The Settings tab saves only the fields that changed since the last save,
  so a stored next date that has since passed is never re-judged by a save
  that did not touch it.
- **Ask everyone to re-confirm…** and every reset of a policy's
  confirmations now also restart its re-confirmation interval; nothing
  changes for a policy without one. A cycle also stamps the policy's
  reminder time, so **Remind** keeps its one-hour cooldown after the
  cycle's notice went out. A policy with an interval of its own that is
  stopped and requested again keeps its next re-confirmation date, unless
  that date passed while it was off: then the request moves it out a whole
  interval, as un-retire does, so the hourly sweep does not ask everyone a
  second time on top of the request that just went out.
- The training deck's e-signature gate runs through the same check as the
  policy signature (`lib/attestation`, extracted from the training route):
  its two sentences are unchanged, and its password branch is now throttled
  like a sign-in, as above: the sixth wrong password answers 429, the lock
  holds for the sign-in form too, and a wrong password is audited as
  `auth.login_failed` (`via: "attestation"`) and `auth.lockout` against
  the deck's document.
- The card's confirmed sentence and the printed standing line read
  "signed as {name}" on a signed confirmation; unsigned confirmations read
  as before. The card's confirmation statement is rendered as inline Markdown (one
  sentence at the card's own size): a clause may carry emphasis, code or a
  link, and nothing else; a directive, an image, an embed, a task list or
  raw HTML in a statement is dropped on the card rather than rendered; the
  default statement renders exactly as it did.
- The dashboard's attention row reads "3 policies need your read
  confirmation" (it said "3 documents need…"), counts every pending
  policy rather than the first twenty, and opens the one policy's
  confirmation card when exactly one is pending and My policies otherwise
  (it used to open the first policy whatever the count).
- `/compliance` no longer sends people without the Compliance section to
  the dashboard: it is My policies for everyone. The portal's **Export
  CSV** moved from the page header, now the section's, to the Policy
  progress card on the Policies page; the header's Settings button is the
  Settings tab.
- The palette's "Go to Compliance" follows the sidebar's rule and also
  answers "my policies", "read confirmation" and "confirm".

### Upgrading
- **Schema additions, all metadata-only.** On `documents`: `ack_statement`
  (text, null = the workspace default), `ack_signature` (integer, NOT NULL
  DEFAULT 0), `ack_recert_months` (integer), `ack_next_recert_at`
  (timestamptz), `ack_effective_at` (date), `ack_retired_at`,
  `ack_retired_by` (references `users`, SET NULL when the account goes),
  `ack_retired_by_name`, `ack_retired_reason` and `ack_superseded_by`
  (references `documents`, SET NULL when the replacement is purged); on
  `acknowledgements`: `statement_text` (text, NOT NULL DEFAULT ''),
  `signed_name` (text, null when unsigned), `identity_proof` (text, NOT
  NULL DEFAULT '') and `user_agent` (text, NOT NULL DEFAULT ''); and three
  partial indexes: `idx_documents_ack_recert` on `documents
  (ack_next_recert_at) WHERE ack_required = 1 AND ack_recert_months IS NOT
  NULL`, for the hourly sweep, and `idx_documents_ack_retired_by` and
  `idx_documents_ack_superseded_by` under the two SET NULL references
  (each `WHERE … IS NOT NULL`, so they hold only retired rows), so that
  removing an account or purging a replacement does not scan `documents`. Every line is a catalog-guarded `ADD COLUMN
  IF NOT EXISTS` with a constant default, or a guarded index: no rewrite,
  no backfill, no lock on an up-to-date table. The Record tab, the ledger
  reads and My policies add no schema of their own; they are served by
  `idx_ack_doc` and `idx_ack_user` from 1.10.0.
- **Nothing to migrate, and nothing fires.** Existing policies keep the
  workspace statement and ask for no signature; existing rows read as
  unsigned with no statement text and no user agent. No policy has an
  interval until someone sets one, and the workspace default applies only
  to policies switched on from then; existing policies carry no effective
  date until it is set. No policy is retired. Bookmarks to `/compliance`
  open My policies; the portal's lists are under `/compliance/policies` and
  `/compliance/people`, its tiles under `/compliance/overview`;
  `/compliance/settings` is unchanged.
- The portal's two new payload fields (`kpis.recert_due_30` and the three
  re-confirmation columns on `docs` rows) are additive; a client built
  against 1.11.x ignores them.
- **Rollback to 1.11.2 is supported.** 1.11.2 ignores the new columns and
  the indexes and leaves them in place. While rolled back: a row it writes
  takes the defaults (unsigned, no statement text, no user agent), a
  policy's own statement and signature switch wait unused, and a policy
  that requires a signature records unsigned confirmations until 1.12.0
  runs again; no cycle fires, and an interval is honoured again on
  re-upgrade; a retired policy reads as a policy whose requirement is off
  (the columns and the ledger row stay for the re-upgrade), and if someone
  re-requires a retired policy from 1.11.2's request picker while rolled
  back, it comes back as retired after the re-upgrade (its requirement
  reads as on in the record, and Retire is refused as already retired):
  use Un-retire to resume it; and the
  retention sweep purges trashed documents with confirmations as it did
  before (the archive still keeps every cited text).
- Scripts that read the CSVs by column name are unaffected; scripts that
  count columns should expect six more at the end of both files.
- Privacy: the password a local account re-enters to sign is checked
  against the stored hash and discarded; it is not stored on the row, in
  the audit log or in any log line. The User-Agent now kept on the row was
  already on the confirmation's audit row; on the record and in the CSV it
  is filled only for holders of `compliance.export`, as the IP address is.
  The ledger exports and the IP column of the All confirmations view are
  the only new places the recorded IP address and user agent surface, and
  both are behind `compliance.export`; a roster reader without that key
  sees the same ledger rows with those two fields blank.

## [1.11.2] - 2026-10-19

Directory settings, organised: a Display page, export presets as a list
beside a grouped editor, markers in front of names, and name formats.

### Added
- **Directory settings: a Display page.** The Directory page defaults (the
  list's columns, the field the Groups view opens on, Sort names by) leave
  the Export page for a page of their own, **Settings → Directory →
  Display**, as one card, **Directory page defaults**, with one Save. The
  tab row is now People · Display · Fields · Offices · Export · Sync.
- **Export presets: a list beside the editor.** The Export page is a
  preset list on the left (one row per preset, lit when open, with a
  **Default** chip, a **ZIP** chip when the preset makes one file per
  value, and a **Scheduled** chip with the schedule sentence under it)
  and the selected preset's editor on the right: its name and actions
  (Make default, Duplicate, Download PDF, Delete; Download PDF waits, and
  says so, while anything on the page is unsaved, the markers included)
  over five cards, each
  one job: **Document** (preset name, title, subtitle, footer note, file
  name, name format, workspace logo), **Page** (paper, orientation,
  density, margins, layout, cards per row or page layout, shaded rows,
  page numbers, printed date, office information and its blocks per row),
  **Columns** (the columns in order with Wrap after, assistant details,
  photos, the markers to print), **Order and filter** (sections by, sort
  by, then by, pinned people first, only people where, one file per) and
  **Schedule** (the email schedule, with
  a notice when mail is not set up). One Save for the page, as before;
  every control, rule and message is unchanged. The list stacks over the
  editor on a phone. The settings search finds the cards ("Export ›
  Columns", "Display › Directory page defaults").
- **Directory export markers.** Settings → Directory → Export gains a
  **Markers** card: a symbol (an asterisk, a dagger, or any character the
  PDF can print) in front of a person's name on exports, for people who
  match a field value, with a name for the key: "* Public notary",
  "† Partner". A marker reads any field but the name and the link columns
  (a synced attribute, a custom attribute, a manual one), matches as the
  export filter matches (the raw value, the option's code or its label,
  case-insensitively; a multi-valued field on any of its values), and a
  blank value marks everyone who has any value. Each preset ticks the
  markers it prints under **Columns → Mark people with**; the symbols go
  in front of the name in the PDF's table and cards and in the CSV's Name
  column, every assistant's name carries the assistant's own symbols, the
  PDF's footer prints the key on every page (one marker after another,
  separated by a middle dot) and the page plan leaves room for it, and the CSV ends each row with a
  **Markers** column listing the labels. Up to 24 markers; a symbol the
  PDF cannot print is refused by name rather than saved to come out as a
  box. An export made by someone who is not a directory admin prints only
  the markers the preset lists (the export route's `markers` override can
  drop one, never add one), and a marker on a column they may not see is
  left out of its key and its Markers column altogether. In the card, Add
  a marker lands on the new row's name, Remove moves to the next row (or
  back to Add a marker when the table is empty), and Other… opens straight
  into the symbol box. In the API: `GET` / `PUT /api/admin/directory/markers`, a preset's
  `markers` (marker ids) and the audit entry `settings.directory_markers`
  ("Updated directory markers").
- **Name formats on exports.** A preset's **Document → Name format**
  writes the Name column, the who's-who cards and assistant names one of
  six ways: *As written*; *First name Last name*; *Last name, First name*;
  *First name Last initial*; *Last name, First initial*; or *First initial
  Last name* ("Smith, Jane A." becomes "Jane Smith", "Smith, Jane", "Jane S.",
  "Smith, J." or "J. Smith"). Honorifics, suffixes and credentials come
  off as the name sort already drops them, a particle surname rides whole
  ("van Beethoven, Ludwig") and its initial is the surname proper's
  ("Ludwig B.", "Maria C." for "de la Cruz, Maria"), and a single-word
  name prints as it is.
  Sorting is unchanged. In the API: a preset's `name_format`; both options
  ride on the export route as overrides like the other preset options.

### Changed
- The ordered column list wraps its per-row controls on a phone instead
  of pushing the card sideways, its add-column menu never exceeds the
  card, and its Move up, Move down and Remove are the house icon buttons
  on both the Display and the Export page.
- The preset editor's cards size their grids by the editor pane rather
  than the window, so at the Normal page width the Page card's selects and
  the Order and filter card's filter keep a readable width instead of
  clipping; the Markers table fits the settings column at that width
  without scrolling sideways.
- Delete on the last remaining preset says why it is off ("Keep at least
  one preset"); Add a marker says so at 24 ("Up to 24 markers."). Ctrl/⌘+S
  on the Export page saves the presets only; Save markers has its own
  button and no shortcut, so one keystroke never fires two saves.

### Upgrading
- Nothing to migrate. A preset saved before 1.11.2 prints no markers and
  writes names as written: its PDF and CSV are the files it made before.
  Markers are empty until an admin adds one.

## [1.11.1] - 2026-10-19

Directory export: wrap a column after a number of characters, sort by
first or last name, assistant details on the sheet, and page margins.

### Added
- **Wrap a column after a number of characters.** Every column in a
  preset's "Columns, in order" list carries a **Wrap after** input (8 to
  120 characters; blank keeps the column automatic). A long title or
  email wraps onto the next line instead of running on, or being cut in
  the two- and three-column layouts, which charge a wrapped row the lines
  it takes (counted at a tenth fewer characters a line than the limit, so
  a value of capitals or digits exactly at the limit never spills onto an
  unplanned page; over-counting only leaves white space). Columns without
  a limit keep the widths every export had; limited columns that would
  take more than two thirds of the row are scaled down together so the
  table still fits. A value out of range disables Save as soon as it is
  typed and is named once you leave the box; a problem in another preset
  than the one on screen is named above Save. A limit belongs to the
  column while it is in the preset. Hidden for the photo-cards layout,
  where columns have no width. In the API the preset's `column_limits` is
  `{ "title": 24 }`, kept for the preset's own columns only.
- **Sort by first name or last name.** "Sort by" and "Then by" offer
  **First name** and **Last name** under Built-in, right after Name, so a
  phone list can read Smith, Jane without renaming anyone. The parts come
  from the display name: "Smith, Jane A." sorts as Jane / Smith, "Dr. Jane
  A. Smith Jr." as Jane / Smith, "Ludwig van Beethoven" as Ludwig / van
  Beethoven (a particle surname keeps its particles; a two-word name never
  loses its first word), honorifics and suffixes are dropped as the
  initials already drop them, credentials (PhD, MD, JD, CPA, Esq.) come
  off the end only ("JD Vance" sorts as JD / Vance), and a single-word
  name is both. Ties fall through to the next key and then to the full
  name. The
  keys are `name:first` and `name:last` wherever a sort key is accepted
  (a preset's `sort` / `sort2`, the Directory list, the export's `sort`);
  they are never columns.
- **Sort names by, on the Directory page.** The toolbar gains **Sort
  names by** (Full name, First name, Last name) in every view: it orders
  the list's Name column, the cards, and the members of each group in the
  Groups view and the cards' sections (when titles carry no option order,
  which otherwise comes first). The choice is remembered in the browser
  and starts from the admin's default; "What I see" exports carry the
  same sort, so the PDF matches the screen. The Directory defaults card
  gains the same choice as the admin default (`directory_name_sort`, read
  and written by `GET` / `PUT /api/admin/directory/list-columns` as
  `name_sort`; anything but `full`, `first` or `last` is refused with
  400).
- **Assistant details on the sheet.** When the Assistant column is in a
  preset, an **Assistant details** list offers the assistant's own fields
  (phone, extension, office, any custom field); the ticked ones follow
  each assistant's name on paper and in the CSV, as "Pat Lee · 602-555-0100
  · x204", blanks skipped, several assistants joined with "; ". The
  details are read from the assistant's own row among everyone the viewer
  may see, not from the rows in the file: a "What I see" export of the
  people on screen shows an assistant's phone when the assistant is off
  screen, a one-office sheet shows an assistant who sits in another
  office, and every file in a "One file per" zip reads the same list. An
  assistant the viewer may not see at all shows the name alone. With no
  fields chosen the column reads as before.
  In the API the preset's `assistant_fields` is `["phone", "extension"]`.
- **Page margins.** A **Margins** choice of Normal (every export's page
  until now), Narrow (0.3 in), Wide (1 in) or Custom, with Top, Right,
  Bottom and Left in inches (0.2 to 2, one decimal place) when Custom. A
  value with more decimals, or out of range, is refused inline and Save
  waits; what is typed is what is saved. The footer and the two- and
  three-column page plan follow the margins.
  In the API: `margins` (`normal` | `narrow` | `wide` | `custom`) and
  `margin_custom` (`{ top, right, bottom, left }` in inches).
- `POST /api/directory/export` (and the `GET` form) accepts the four new
  options as overrides on top of a preset: `column_limits`,
  `assistant_fields`, `margins` and `margin_custom` (JSON-encoded on a
  `GET`). Each is sanitised like the stored preset: unknown columns,
  out-of-range numbers and junk are dropped or clamped, never refused.
- Tests: the layout planner (margins, column widths, wrapped rows), the
  name parts and the first- and last-name sort, the assistant text, the
  sanitiser, and a rendered PDF and CSV.

### Changed
- The export's row cells (PDF, cards and CSV) read one cell function, so
  the assistant details and every other value are the same text in each
  format. The export route strips a viewer's restricted contact columns
  from a preset's assistant details as it already does from its columns.
  The preset editor's "Columns, in order" list is a fieldset with a
  legend, so a click on a row's text no longer focuses the first row's
  Wrap after input.

### Upgrading
- Nothing to migrate. A preset stored before 1.11.1 has none of the new
  keys; it reads as automatic widths, no assistant details and Normal
  margins, and renders exactly as it did. The admin's "Sort names by" is
  Full name until changed.

## [1.11.0] - 2026-10-16

Read confirmation, part three: every write path decides, readers see what
changed since they confirmed, and reading evidence lands on the record.
(Enterprise, `policy_ack`.)

### Breaking
- **Integrations that edit the text of a confirmed policy must now say
  what readers should see.** Until 1.10.1 a `PATCH /api/v1/documents/{id}`
  or a connector `update_doc` that changed the text or title of a published
  document people have confirmed went through, and the document's edit
  default decided for it (under the recommended default: everyone was asked
  again, silently from the caller's point of view). From 1.11.0 such a call
  is refused until it decides: `PATCH /api/v1/documents/{id}` answers **428
  Precondition Required** with `{ error: 'This document requires read
  confirmation. Pass ack_policy "keep" (editorial fix) or "reset" (material
  change), with ack_reason.', decision_required: true, confirmations: 42,
  eligible: 50, baseline: "v12", change: { pct, wordsChanged,
  blocksChanged, headingsChanged, numbersChanged }, suggested: "keep" }`,
  and nothing is written; `ack_policy` with no usable `ack_reason` (a reset
  needs a reason of at least 10 characters; a keep follows Program settings'
  **Require a reason for editorial fixes too**; longer reasons are cut at
  500) answers **400** "ack_reason is required when the text of a confirmed
  policy changes.", and any other value of `ack_policy` answers 400
  'ack_policy must be "keep" or "reset".'; the field is validated whenever
  it is sent, on every path, so a bad value is refused even on a change
  that is not substantive. The connector's `update_doc` returns `{ ok: false, decision_required:
  true, confirmations, eligible, baseline, change, suggested, hint: "Ask the
  person whether this is an editorial fix or a material change and why,
  then call update_doc again with ack_policy and ack_reason." }` (a result,
  not a tool error, so the assistant asks instead of guessing) and `{ ok:
  false, error }` for the two 400s. The same rule applies to a PATCH or an
  `update_doc` with `publish: true` that puts a draft live whose text
  drifted from the confirmed version: the publish is where the decision is
  taken. A metadata-only change (summary, tags, type, status to draft, a
  move), a draft that stays a draft, and a document that does not require
  read confirmation are never refused for want of a decision (only a bad
  `ack_policy` value is, as above). A script
  that edits policies through the API or the connector must send
  `ack_policy` and `ack_reason` on those calls; a script that only reads,
  creates, or edits ordinary documents is unaffected. The app's own `POST
  /api/documents/{id}/merge`, `POST /api/documents/{id}/versions/{vid}/restore`
  and `PATCH /api/change-requests/{id}` answer the same 428 and 400 on the
  same condition (see **Added**). The invariant the tests pin: **tokens may
  edit a policy and must decide; tokens can never confirm one.** A personal
  API token (`cdk_`) or an OAuth access token (`cdo_`) is accepted by the
  v1 API and the connector and refused with 401 by `POST
  /api/documents/{id}/ack` and `POST /api/documents/{id}/ack/reconfirm`,
  which resolve the person from the session cookie only, and the connector
  offers no tool that confirms.

### Added
- **Every write path decides, in the same words.** The v1 API, the Claude
  connector, zip imports, the editor's schedule field, a branch merge, a
  version restore and the review queue now carry the read-confirmation
  decision through one shared pre-flight (`lib/ack-decision`), so a refusal
  reads the same and shows the same numbers whichever door the change came
  through. Until now a merge, a restore or an approved change request that
  changed the text of a confirmed document followed the document's edit
  default with nobody asked. Merging a branch into, or restoring an older
  version over, a published document that people have confirmed, when the
  incoming text differs from the version they confirmed, is answered **428**
  with the body under **Breaking** until the call says `ack_policy` `keep`
  (editorial fix) or `reset` (material change) with an `ack_reason` (a
  reset needs a reason of at least 10 characters; a keep follows Program
  settings' **Require a reason for editorial fixes too**; 400 for a bad
  policy or an unusable reason); nothing is written on a refusal. Restoring
  the confirmed version itself, merging a branch whose text matches it, or
  a merge that changes nothing substantive asks nothing (a bad `ack_policy`
  value is still refused). In the app the note typed in the question is
  the version note and the recorded reason, for a restore as for a merge
  (`POST /api/documents/{id}/versions/{vid}/restore` accepts `note` for
  the same purpose; absent, the note reads "Restored version N from
  YYYY-MM-DD", as before). The decision is recorded on the History tab
  from source *Merge* or *Restore* with the reason, and the audit rows
  `document.branch_merge` and `document.restore_version` carry
  `{ ack_policy, confirmations_reset }`, where `ack_policy` is `keep` or
  `reset` (what was applied) or `null` when nothing was decided (a merge or
  restore that changed nothing substantive), the vocabulary
  `document.scheduled_publish` uses.
- **The submitter recommends, the approver decides.** A change request now
  carries the submitter's recommendation for the readers (`ack_policy` `keep`
  | `reset`, or none, and `ack_reason`), taken from every way a request is
  made: a save without publish rights, a merge or a restore that queues for
  review (the branch banner and version history ask the submit question
  before queuing), the v1 API and the MCP connector. Approving a request
  that changes the text of a confirmed, published document applies the
  approver's own `ack_policy` when they send one (`PATCH
  /api/change-requests/{id}` takes `{ action, note, ack_policy, ack_reason
  }`; a reset needs a reason of at least 10 characters; a keep follows
  Program settings' **Require a reason for editorial fixes too**), otherwise
  the submitter's recommendation, and when the request carries none the
  approval is answered **428** with the same body so the review queue can
  ask. A stored recommendation is checked against the same reason rule at
  approval; one whose reason fails it counts as none, so the approval
  answers 428 and the queue asks, with the recommendation pre-selected,
  rather than complaining about a reason the approver never sent.
  `change_request.decide` is checked on the document's own space, and on
  the target space when the request moves the document; a role holding it
  on another space is answered 403 before anything is read, so the 428
  numbers never reach someone who may not decide. The decision row records
  both sides: what was recommended and by whom, what was applied and by
  whom, and the reason (the approver's when they gave one, else the
  submitter's, else the change note), so version history can read
  "Editorial (recommended by Alex, approved by Priya)"; the approver's
  reason, when given, is also the version note (else the request's note, as
  before). The review list tells the queue whether each target requires
  read confirmation and which version people confirmed. The audit row
  `change_request.approve` gains `{ ack_policy, confirmations_reset,
  submitted_policy }` (`ack_policy` is `keep` or `reset` as applied, or
  `null` for an approval that decided nothing, such as a metadata-only
  request, so a recommendation the approval did not act on is never
  audited as applied), and the author's "approved" notice ends with what
  the decision did: "Confirmations kept." or "42 people asked to
  re-confirm."
- **A merge refuses to overwrite a newer live document.** `POST
  /api/documents/{id}/merge` accepts `base_updated_at` (the source's
  `updated_at` the client last saw) and answers 409 in the same shape as a
  save (`{ conflict: true, error, current_updated_at, current_author }`) with
  "The live document changed since this branch was created. Review it before
  merging." when the source was saved since; clients that send nothing keep
  the historical behaviour.
- **The v1 API and the connector say where a policy stands.** `GET
  /api/v1/documents/{id}` gains `ack_required`, `ack_edit_default` (`ask` |
  `material` | `reset`) and `ack: { confirmations, eligible, version }`
  ("v12", or null before the first version), the standing an integration
  needs before it edits; `PATCH` accepts `ack_policy` and `ack_reason`, uses
  the reason as the version note when no `note` came, and answers with the
  same document shape plus `ack_outcome` (`changed`, `substantive`, `reset`,
  `confirmations_reset`, `policy`, `source`), as the app's PUT does. The
  connector's `update_doc` schema gains `ack_policy` (enum `keep` | `reset`:
  "Required when the document requires read confirmation and the body or
  title changes: keep = editorial fix (people are not asked again); reset =
  material change (everyone re-confirms). Always include ack_reason saying
  what changed and why.") and `ack_reason`; `read_doc` says so up front on
  such a document ("> read confirmation: required · 42 of 50 people have
  confirmed v12 · a change to the body or title needs ack_policy (keep or
  reset) and ack_reason in update_doc"; "1 of 1 person has confirmed v3"
  when one person is eligible). Decisions taken this way are rows
  on the History tab with source *API* or *MCP*, the token's owner as the
  decider and the reason given, and are echoed to the audit log as
  `ack.confirmations_kept` / `ack.confirmations_reset`, as before, with
  the caller's IP address (the connector's audit rows carried none until
  now; see **Changed**).
- **Imports no longer overwrite a policy by accident.** Settings → Import
  gains the checkbox **Also overwrite documents that require read
  confirmation**, off by default. Off, a document that requires read
  confirmation is left unchanged when the zip carries a document with the
  same space and title and the document is published, or is paused
  (unpublished with the requirement on) and the zip would publish it,
  counted as skipped and listed under the warnings ("expense-policy.md:
  "Expense policy" requires read confirmation and was left unchanged. Tick
  "Also overwrite documents that require read confirmation" to replace
  it."); a zip that keeps a paused policy a draft updates the draft, and
  the decision waits for the publish as it does for every draft edit;
  every other document is imported as before. On, the policy is
  overwritten and its edit default decides what readers see (source
  *Import*, the importer as the decider, "Imported" as the reason), and
  the summary says what that did: "3 policies will ask people to
  re-confirm." and "2 policies that require read confirmation were left
  unchanged." when some were. The run is audited as one row,
  `document.import` ("Imported documents": the file name, the counts
  created, updated, skipped, policies skipped and re-asks queued, and
  whether the box was ticked), and every overwritten policy is echoed as
  `ack.confirmations_kept` / `ack.confirmations_reset` with the importer as
  the actor and their IP address, as every other write path echoes its
  decision. For scripts, `POST /api/import` reads the multipart field
  `overwrite_policies` (`"1"` to allow) and the result gains
  `reconfirm_requested` (policies whose readers will be asked again) and
  `policies_skipped`.
- **The editor says what a scheduled publish will do, and the scheduler
  says what it did.** Arming **Publish automatically at** on a draft that
  requires read confirmation, whose title or text differs from the version
  people confirmed, shows under the field "Publishing on schedule will ask
  42 people to re-confirm: the text changed since version 12." (or, when
  the document's *Ask only when a change looks material* setting would keep
  an editorial-looking change, "Publishing on schedule will keep
  confirmations: the change since version 12 looks editorial (document
  setting)."), because nobody is there to be asked when the schedule fires.
  The hint follows the fields as you type and disappears when the text
  matches the confirmed version again. The scheduled publish itself writes
  `document.scheduled_publish` with `{ ack_policy, confirmations_reset }`:
  `ack_policy` is `reset` or `keep` (the edit default decided), or `null`
  when there was nothing to decide (the text is what people confirmed, or
  the document asks nobody).
- **An unpublished policy is paused, not gone.** Until now unpublishing a
  document that requires read confirmation made it vanish from the
  compliance portal, the per-person numbers and the dashboard, with the
  requirement still on and nobody told. From 1.11.0 the requirement stays
  on, every confirmation is kept, and the policy moves to a collapsed
  group at the foot of the portal's Policy progress card, headed **Paused
  (unpublished) · 3** with its count, each row carrying an **Unpublished**
  chip (its tooltip:
  "Read confirmation is paused while the document is unpublished.
  Confirmations are kept.") and its standing ("3 of 5 people confirmed")
  and no action: Remind, **Ask everyone to re-confirm…**, **Stop
  requiring** and the record download all need a published document.
  The four tiles count published policies only, so taking a policy down
  for a rewrite neither drops the overall percentage nor adds outstanding
  confirmations; the People table and the dashboard's "documents need
  your read confirmation" row skip it for the same reason (nobody owes a
  policy that is down). Publishing it again with the text people confirmed
  puts it straight back in the live list with its counts; publishing it
  with changed text is the same decision as any other publish of a
  drifted draft (the editor's question, or the edit default for a caller
  that cannot ask). The editor's **Unpublish this document?** question
  says so on a policy: "Read confirmation is paused while the document is
  unpublished. Confirmations are kept." A scheduled unpublish of a policy
  writes `document.scheduled_unpublish` with `{ ack_paused: true }`.
- **The side doors are on the record.** An image placed by the Claude
  connector's `add_image` (with `insert`) or dropped through an upload
  link into a confirmed, published document keeps every confirmation and
  is recorded exactly like an editor's editorial fix: a **Kept** row on
  the History tab from source *Image* or *Ticket* with the reason "Added
  image" / "Added file", the version note "Added image" / "Added file" in
  version history, an `ack.confirmations_kept` audit entry, and a count on
  the portal's drift chip ("Edited 2 times since v12 without re-asking ·
  1.4% drift"), so a diagram that *was* the policy is caught by the
  compliance manager and re-asked with **Ask everyone to re-confirm…**
  rather than resetting everyone for a screenshot, and never passing
  silently. The image's alt text (or the file name standing in for it) is
  kept to one line with no markdown in it (line breaks, brackets,
  parentheses, angle brackets, backticks and backslashes become spaces;
  300 characters at most), so what lands in the text is exactly one image
  line and nothing else, never a second image or a line of policy text
  recorded as an editorial fix. The person who minted the upload link is
  the row's decider.
- **What changed since you confirmed.** A re-confirmation no longer looks
  like a first request. When a reader's confirmation has lapsed, the notice
  strip says so in one sentence with the day, "This document changed since
  you confirmed it on 3 Mar. Please read the changes and confirm again.",
  with the same **Jump to confirmation** link, and the sticky bar's control
  reads **Re-confirm needed** (**Re-confirm** on a phone) instead of
  "Confirmation pending". The card at the end carries, above the statement,
  one line saying why: after a text change "Updated 3 Mar by Matt: "Section
  4 now covers contractors"" (the change note from the decision ledger; an
  edit, a merge, a restore, an approval, the API and the rest all read this
  way), after **Ask everyone to re-confirm…** "Matt asked everyone to
  confirm this document again on 3 Mar: "Section 4 now applies to
  contractors too."", and, when the annual cycle arrives, "Annual
  re-confirmation. It has been 12 months since you confirmed this document.
  Please read it again and confirm." When versions were written since the
  one the reader confirmed, a disclosure **What changed since you last
  confirmed (2 versions)** lists them with their notes, authors and dates,
  then renders the difference against the confirmed text (the same rendered
  diff as the editor's "Show changes") under a "+12 / −3 lines" header, with
  **Open in version history**, which opens Version history with the
  confirmed version and the current one already selected
  (`/doc/{id}/history?from={versionId}&to=current`). The confirmed text is
  read through the attested-version store, so the comparison works for the
  version a record cites even when it is not the marker's version, and a
  confirmation from before 1.10.0 is compared against the newest version
  that existed when the person confirmed ("Compared with version 11 (version
  inferred), which you confirmed on 3 Mar 2026."). A manual re-ask with no
  text change shows the reason and no disclosure, and the strip reads
  "Everyone was asked to confirm this document again on 3 Mar. Please read
  it and confirm again." rather than claiming the document changed. Nothing
  is served by a new endpoint: the page passes the two texts to the card.
  (The **Changed since you confirmed** chip on My policies arrives with that
  page in 1.11.1.)
- **Version history opens on a compare.**
  `/doc/{id}/history?from={versionId}&to={versionId|current}` preselects the
  two versions; only the document's own version ids are honoured, and
  anything else falls back to the default compare (previous against
  current).
- **Reading evidence on the record.** Every confirmation now stores two
  things beside the version and its hash: how long the document was open
  on screen for that person since everyone was last asked, and whether
  their browser reported that the end of the text had been on screen.
  The read time is summed on the server from the browser's view
  heartbeats (every 15 seconds while the tab is visible; each view capped
  at 30 minutes and bounded by the time the page was actually open) at the
  moment the confirmation is posted; the confirmation itself never sends a
  time. The reached-end flag is the same
  latch that flips the sticky bar to "Confirm now" (scrolling to the end
  or moving focus into the card both set it), stored as the reader's own
  report and labelled as such. The **Record** tab gains a **Read time**
  column ("6 min", "under 1 min", blank when no view was recorded) and a
  **Reached end (self-reported)** column with a check mark or nothing;
  the collapsed former-staff section carries both too. A read time is
  shown in amber only when it is shorter than a quarter of a typical read
  of the document at 200 words per minute, measured against the live
  text, with the tooltip "Shorter than a typical read of this document";
  a footnote under the table says what the columns are and that neither
  is proof of comprehension. Nothing is gated: the card's button is as
  available as it was, and confirmations from before 1.11.0 show a blank
  read time and no check mark.
- **CSV and API.** The per-policy CSV appends `read_seconds` (whole
  seconds, blank when unknown) and `reached_end_self_reported` (`yes` /
  `no` on a confirmed row, blank while pending) after
  `version_approved_by`; every existing column stays in place. The JSON
  roster and former-staff rows carry `read_seconds` and `reached_end`
  (`null` on a pending row). `POST /api/documents/{id}/ack` accepts
  `reached_end` and records it only for the JSON boolean `true`; a missing
  field, a string or a number records `false`. A confirmation made through
  the API without opening the page records no read time.
- New tests: the integration suite gains the submitter's recommendation on
  a request, the approver's choice over it (keep over reset, reset over
  keep, the reason rules, nothing applied for a non-substantive request),
  a keep without a reason on a merge while the program setting is off,
  a decision key held on another space only (403, the request stays
  pending), the pre-flight a review decision goes through and the notice
  sentence;
  `test/ack-tokens.test.ts` (new) drives the route handlers directly and
  pins the token invariant (a cdk_ and a cdo_ bearer accepted by the v1
  API and the connector and answered 401 by both confirmation routes; no
  connector tool confirms), the v1 PATCH contract (the 428 body verbatim,
  both 400s, a refused call writes nothing, metadata is never refused for
  want of a decision, keep
  and reset with their ledger rows, a draft edit never refused and the
  publish of a drifted draft refused until decided), the connector's
  `decision_required` result and its publish-of-drift case, and the import
  guard (skipped and named, a paused policy the zip would publish skipped
  the same way, overwritten when allowed with the reset counted and echoed
  to the audit log, an unchanged re-import counted as no re-ask); six
  lifecycle
  cases (every metadata path, bulk tag, type, move and status, nested
  pages, schedules, trash and restore, keeps the counts; a pause keeps the
  counts, leaves the per-person numbers and the dashboard, and resumes on
  republish; unpublish, edit, republish asks again and the shared
  pre-flight answers 428 for that publish; draft branches are out of every
  compliance query even when forced; the two side doors through their real
  call shapes, the drop link through its route handler, an alt text or
  file name carrying markdown landing as one image line; the scheduler's
  audit rows); `getLatestAck` (the newest confirmation, current or lapsed,
  the version it cites, the inference for a row without one, and that
  another person's row is never returned); the read time summed since the
  marker and its 30-day fallback, the stored flag and the whole-seconds
  rule, the body rule, the threshold rule, the CSV cells, and the
  double-boot test asserts the two columns and the index after every boot
  (from a 1.9.4-shaped and a 1.10.0-shaped database). The e2e specs gain
  the restore-on-policy flow (428, 400, 200, no question for the confirmed
  version), the API-level approval flow (recommendation applied,
  overridden, 428 until decided, both sides on the row, the author's
  notice), the v1 flows over HTTP (GET fields, 428 then 200, metadata,
  publish-of-drift, the connector's hint and `read_doc` line, and a token
  that edits a policy and cannot confirm it), the paused group, the
  re-confirmation after a material change (the strip, the sticky control,
  the reason line, the disclosure with the diff, the history link opening
  the compare, confirming again) and a manual re-ask with no text change
  (the reason line, the honest strip sentence, no disclosure).

### Changed
- The review queue's Approve now toasts its result ("Approved." and the
  decision sentence); before it only removed the card. Reject is
  unchanged. The editor's question takes three more modes (approve,
  restore and merge) and an optional title; in every mode the note typed
  in it is the version note as well as the recorded reason; the save and
  submit modes and their labels are unchanged. A merge or a restore that
  goes to the review queue asks the submit question in the app ("Submit
  changes to a confirmed document?", the same two cards, the note
  prefilled from the banner's note or "Restored version 9 from
  2026-02-01", a primary that reads **Submit. Recommend keeping
  confirmations** / **Submit. Recommend re-confirmation**), so the request
  carries the submitter's recommendation and reason the way the editor's
  own submission does. Version history and the History tab show what the
  submitter recommended when the approver overrode it: "Editorial (kept)
  recommended material change by Alex, approved by Priya"; when the two
  agree the line stays "recommended by Alex, approved by Priya". Keyboard
  focus returns to the button that opened a question from a 428, so
  Cancel no longer leaves a keyboard user at the top of the page; each
  review-queue card is an article named by the request's title.
- The History tab's source label for a branch merge reads **Merge** (was
  "Branch merge"). The compliance portal's paused group reads **Paused
  (unpublished) · 3**, its description says "program", and the four tiles
  are a description list, so the number is the definition of its label
  for assistive technology. The admin import page's checkbox help says
  what the import does: "On, such documents are overwritten and each
  one's edit default decides what readers see (under the recommended
  default everyone is asked to re-confirm)." Every scrolling table (the
  Record tab among them) prints whole on a portrait page: the minimum
  width that makes it scroll on screen is dropped in print.
- An approval of a text change to a confirmed policy no longer resets by
  default when the submitter recommended keeping confirmations: the
  recommendation applies unless the approver overrides it. A request with
  no recommendation and an approval with no decision keeps the 1.10.1
  behaviour (the document's edit default decides) only through
  `approveChangeRequest` itself; the API answers 428 first.
- `PUT /api/documents/{id}` checks `ack_policy` before the review queue as
  well as before a direct save, so a request submitted with a bad value is
  refused (400) instead of queued without a recommendation. The v1 API,
  the MCP connector, a merge, a restore and an approval refuse the same
  value the same way: the field is validated whenever it is sent, before
  the question whether the change is substantive, so `ack_policy: "auto"`
  or garbage on a metadata-only change is 400 on every path.
- The connector's audit rows (`document.update`, `document.publish`,
  `attachment.upload` and the two decision echoes) now carry the caller's
  IP address, as the v1 API's and the drop link's already did.
- The 1.10.0 sentence "Integrations that edit policies through the v1 API
  or the MCP connector keep working; a text change resets confirmations as
  before" no longer holds for the text of a confirmed policy: see
  **Breaking**. Metadata edits, drafts and ordinary documents keep working
  unchanged.
- **Draft branches are never policies.** The compliance portal, the
  per-person numbers and the dashboard's pending row now exclude draft
  branches in the query itself (a branch could never carry the
  requirement, since only the shield's switch writes it, and branching
  copies nothing of it; the queries now say so, as the Request picker
  already did).
- The portal-wide CSV matrix (`GET /api/admin/compliance?format=csv`)
  lists published policies only; a paused policy's record is still on its
  own Read confirmation page and in its per-policy CSV. `GET
  /api/admin/compliance` rows gain `status` (`published` or `draft`), and
  `kpis` are the sums over the published rows. `POST /api/admin/compliance`
  on a paused policy still answers 404 "Document not found or not
  published."; switch it off, if you must, from the shield on the
  document (`PATCH /api/documents/{id}/ack { required: false }`).
- The end-of-document card's confirmation now posts `{ version_id,
  reached_end }`: `reached_end` is the page's own report that the end of the
  article has been on screen (the latch the sticky bar already used), stored
  with the record as evidence (see the reading-evidence entry). The card
  never sends a reading time; the server sums that from the view
  heartbeats itself.

### Upgrading
- **Schema additions.** `change_requests.ack_policy` (text, default
  `'auto'`) and `change_requests.ack_reason` (text, default `''`);
  `acknowledgements.read_seconds` (integer, null when unknown) and
  `acknowledgements.reached_end` (integer, NOT NULL DEFAULT 0); and the
  index `idx_views_doc_user` on `doc_views(document_id, user_id, viewed_at
  DESC)`, which the read-time sum and the later never-opened probe share.
  All of them are catalog-guarded `ADD COLUMN IF NOT EXISTS` / `CREATE
  INDEX IF NOT EXISTS` lines; the two `change_requests` columns are added
  after the `doc_views` index is built, so on a rolling upgrade the
  exclusive lock they take on `change_requests` (which every app page
  reads for the review badge) is held for the tail of the boot, not across
  the index build. No backfill: the evidence starts at upgrade,
  and requests pending at upgrade carry no recommendation, so approving one
  that changes the text of a confirmed policy asks the approver (428
  through the API) until they decide.
- **Unpublished policies reappear as paused.** Policies that were
  unpublished before 1.11.0 with the requirement still on reappear in the
  portal's **Paused (unpublished)** group (they were invisible on 1.10.x;
  the record never went anywhere). Nothing is sent and nothing is reset by
  the upgrade.
- **The per-policy CSV gains two trailing columns**, `read_seconds` and
  `reached_end_self_reported`, after `version_approved_by`; the portal-wide
  CSV is unchanged. No existing column moved.
- Privacy: no new tracking is added. The read time is a sum of the view
  records the workspace already keeps, copied onto the attestation record
  because view records are not retained with the document, and shown only
  to people who may read the record (`document.ack_roster_read`). The
  reached-end flag is reported by the reader's browser and is never
  treated as more than that.
- **Rollback to 1.10.1 is supported.** 1.10.1 ignores the new columns and
  the index and leaves them in place: a request submitted on 1.11.0 with a
  recommendation is approved there as the document's edit default decides,
  and the recommendation stays on the request unused and unrecorded; rows
  written on 1.10.1 during a rollback carry no read time and no report;
  paused policies are hidden again, unchanged; images through the connector
  and upload links follow the document's edit default again (under the
  recommended default everyone is asked); and the import checkbox is
  absent.

## [1.10.1] - 2026-10-16

Read confirmation, part two: tell people once, a settings popover on the
shield, a deliberate re-ask, and a portal that asks before it sends.
(Enterprise, `policy_ack`.)

### Added
- **Tell people once.** A material change now tells everyone whose
  confirmation lapsed. Every read-confirmation notice (the portal's
  Request and Remind, and the new re-confirmation notice after a reset)
  is a row in a notification outbox, delivered within a minute by
  whichever instance's timer gets there first, never on the request path:
  a save of a 500-reader policy returns at once and no proxy timeout can
  leave half the people emailed. A reset queues its notice inside its own
  transaction (a rolled-back approval or merge tells nobody); notices from
  a text save (edit, merge, restore, approval, schedule, the API and MCP)
  wait two minutes and merge, and a person who already heard about a
  document that day is not told again unless they confirmed it since, so
  three saves in an afternoon are one notice. A manual "ask everyone to
  re-confirm" always delivers. Links in a notice use the custom domain
  when one is set; otherwise they use the address of the request that
  queued it (the portal, the editor's save), carried on the queue row, so
  a workspace without a custom domain still gets absolute links and
  nothing is remembered from one request to the next.
  In-app: "Changed. Please re-confirm "Expense policy"" with "{who}
  changed "{title}": {change note}. Please read the changes and confirm
  again."; every link lands on the confirmation card
  (`/doc/{id}#confirm-reading`), including notices written before 1.10.1.
  The audit entry `ack.reset_notified` (`ack.requested` /
  `ack.reminder_sent` for the portal's actions) is written when the
  delivery finishes, with the real counts
  `{pending, emailed, noticed, skipped_recent}`. Two Requests at once (a
  double submit, two managers, the portal and the popover) queue one
  notice: only the call that switched the requirement on queues it, and
  Remind's one-hour limit is one atomic claim, so two clicks in the same
  second send one reminder and the other answers 429.
- **A per-person notice log.** Every notice is provable per recipient:
  `ack_notices` keeps who was told, about which policy, in what way
  (request, reminder, updated), when, by whom, and the channels that
  actually went out (`inapp`, `email` only when the mail server accepted
  it, `webhook`). A row whose channels lack `email` because the person
  turned the read-confirmation email off reads "email opted out". The row
  outlives the account (name and email snapshot) and the policy (title
  snapshot), and anonymising a person rewrites it like every other record
  (and the queue row's requester name; the queue's error column names a
  person by id, never by address). The record is written as soon as the
  in-app notices are, before the mail goes out, and an instance keeps its
  claim on the queue fresh while it delivers, so a long delivery (hundreds
  of readers on a slow mail server) is never taken over by another
  instance and sent twice. A delivery that fails (SMTP down, a template
  that will not render, an inbox that took no rows) keeps its row for a
  retry after ten minutes, up to three attempts; the retry resumes from
  the notice log, emailing only the people the earlier attempt could not
  reach and never repeating an inbox row. The third failure closes the row
  with its error and is audited `ack.notice_failed`; a row an instance
  died on during its last attempt is closed and audited the same way by
  the next delivery run, so nothing is left half-done and unreported.
- **The shield is a popover.** The read-confirmation shield on a document
  opens **Read confirmation** instead of toggling: **Require readers to
  confirm**, the standing ("42 of 50 confirmed · v12 · asked 3 Mar 2026 by
  Matt", or after a quiet switch-on "Required 3 Oct by Matt (no notice
  sent)" and, reopened, "0 of 42 confirmed · v12 · no notice sent yet"
  until someone is asked) with **View record**, **Ask everyone to re-confirm…**, and **When the text
  changes**, the per-document edit default: *Ask the editor each time*,
  *Ask only when a change looks material* or *Always ask everyone to
  re-confirm* (the workspace default is marked). Switching the requirement
  on asks "Require read confirmation?" with the audience ("Everyone who
  can see this space (42 people) will be asked to read and confirm this
  document.") and **Require and notify** / **Require quietly**; Cancel
  leaves it off. Switching it off keeps the record and offers **Undo** in
  the toast. A document receives the workspace value from Program settings
  the first time it is set to required. Under *material* the editor's
  question opens only for a change the heuristic calls material or
  borderline; an editorial-looking save is kept without asking ("Saved as
  an editorial fix (document setting). Confirmations kept.") and recorded
  on the History tab from source *Default*, so it is never silent. Under
  *always* nothing is asked, the change note is required (the field says
  so inline) and the toast reads "Saved. 42 people will be asked to
  re-confirm." Callers that cannot ask (merge, restore, the API, MCP,
  imports, an approval, a scheduled publish) follow the same default, so a
  procedure set to *material* no longer re-asks everyone for a corrected
  typo that came in through the API, and a change request approved on
  such a policy, or a scheduled publish of one, keeps an editorial-looking
  change from source *Default* and asks everyone again for anything else
  from source *Approval* or *Schedule*. The help under the change note says
  which applies. The approver's progress row left the notice strip: the
  popover carries it, so an approver who is also a reader no longer sees
  two rows. The portal shows the setting as a chip (**Asks editor** /
  **Asks when material** / **Always re-asks**) with the full option
  sentence as its tooltip.
- **Ask everyone to re-confirm, without editing.** Until now the only way
  to ask readers again was to change the text. **Ask everyone to
  re-confirm…** sits in three places that always read the same: the
  popover, the Read confirmation page header beside **Export CSV**, and
  the compliance portal's policy row beside **Remind**. It opens one
  question, *Ask everyone to re-confirm "Expense policy"?*, with the
  standing ("42 of 50 people have confirmed version 12. This resets those
  confirmations, notifies everyone who can see the document, and shows
  them your reason.") and one required field, **Why are readers being
  asked again?** (10 characters or more). The button says what it does:
  **Ask 42 people to re-confirm**. On success the toast reads "42 people
  will be asked to re-confirm." and the roster shows everyone Pending; the
  prior confirmations stay in the record, tied to the version they
  covered. When nobody has confirmed the current version the control is
  disabled with "Nobody has confirmed this version yet. Use Remind." No
  version is written: the text did not change. The marker, the version it
  points at and the Remind cooldown move in a single database statement
  whose guard is the cooldown itself, so two managers, two tabs or two
  instances asking at once produce exactly one reset, one ledger row and
  one notice; the other is answered 429 "Readers were asked again 12
  minutes ago." Request, Remind and the re-ask share that hour. Anyone who
  may require read confirmation on the space (`document.ack_require`) or
  run the compliance programme (`compliance.program_manage`) may ask.
- **The portal asks before it sends anything.** **Request read
  confirmation** opens the same question as the shield (*Require read
  confirmation for "Expense policy"?*, the audience, **Require and
  notify** / **Require quietly**); Cancel sends nothing and switches
  nothing on. **Remind** asks too, because sending mail cannot be undone:
  *Remind 88 people?* ends "This cannot be undone." and the button reads
  **Send reminders**. Each policy row gains **Stop requiring** (the record
  is kept; the toast carries **Undo**, which switches it back on quietly).
  The toasts say what was queued: "Read confirmation required: 42 people
  will be notified." / "Reminders queued for 88 people."
- **The read / manage / export split is enforced.** The three compliance
  permissions were defined in 1.9.x but never checked: anyone granted the
  Compliance section could mail the workspace and export the matrix.
  Every portal handler now carries its own key: `compliance.program_read`
  opens the portal and its JSON, `compliance.program_manage` is needed to
  request, remind, stop or change the program settings,
  `compliance.export` to download any CSV. A role without a key is
  answered 403, and the portal hides the controls a read-only holder
  cannot use. Every export writes one audit row, `ack.export`, with the
  format (`matrix` or `roster`), the document, the row count and whether
  the IP column was filled. The per-policy record gains two trailing
  columns, `ip` and `user_agent`, filled only for a caller who also holds
  `compliance.export`; a roster reader without it still gets the version,
  hash and name columns an auditor verifies against, with the IP left
  blank (`user_agent` is reserved and blank: the record does not store it
  yet). `document.ack_roster_read` and `document.ack_require` are checked
  on the document's own space: a role granted either key on one space
  cannot read the record of, or switch the requirement on, a document it
  can merely read in another (403). The per-policy record, the re-ask and
  the shield's settings answer 404 for a draft the caller may not read,
  as the document itself does.
- **Program settings.** The portal gains **Settings**, which opens
  `/compliance/settings` for anyone who holds `compliance.program_manage`:
  the defaults every policy inherits, on one page with one Save row and an
  unsaved-changes guard. **Editing**: **When the text of a policy
  changes** (the edit default a policy receives when it is first set to
  require read confirmation) and **Require a reason for editorial fixes
  too** (on by default). **Confirmation statement**: the **Default
  statement** on the card at the end of every policy, with a live preview
  (one sentence of up to 300 characters; the house sentence until
  changed). Both are honoured in this release: the end-of-document card
  shows the workspace's statement, and when the reason requirement is
  off an editorial fix needs no change note (the field reads "Change note
  (optional)"; a material change always needs one, and anything typed is
  recorded either way). Until an administrator changes something, every
  default reproduces the behaviour the product already had. Deadlines, reminders,
  annual re-confirmation, evidence and the typed signature arrive with the
  items that honour them, so the page never shows a control nothing
  reads.
- **Who published and approved the version.** Each version now records
  who published it and, when it came through a change request, who
  approved it and which request carried it. The read-confirmation summary
  exposes `published_by_name` / `approved_by_name` for the version people
  confirmed and for the newest version; the card and the version history
  say "published 3 Mar 2026 by Matt · approved by Priya", and both CSVs
  gain `version_published_by` and `version_approved_by`. Versions written
  before 1.10.1 get the publisher's name from the byline and the
  approver's name from the "approved by" note where one was written; the
  rest stays blank.
- **Email template.** The *Read confirmation request* template gains the
  tags `change_note`, `reason`, `due_date` and `days_left` (blank when
  they do not apply), `request_label` now reads *Action required*,
  *Reminder*, *Updated* or *Annual re-confirmation*, the body says "read
  and confirm" and ends with "Open the document and confirm at the end
  that you have read and understood it." The subject is unchanged. A
  workspace that edited the template keeps its own wording and adopts the
  new tags and sentence when it next edits or resets it. The free-text
  tags of this template (`requester_name`, `doc_title`, `change_note`,
  `reason`) are rendered as written: markdown or HTML typed into a change
  note or a re-ask reason appears as those characters in the mail, not as
  a link or an image. Other templates are unchanged.
- **API.** `PATCH /api/documents/{id}/ack` takes `{ required?,
  edit_default?, notify? }` (400 with no known field or a wrong type;
  `required: true` runs the portal's request sequence, with `notify`
  defaulting to false as the 1.10.0 toggle told nobody, and is a no-op on
  a document that already requires confirmation) and answers `{ ok,
  ack_required, edit_default, queued, eligible }`; `GET
  /api/documents/{id}/ack` adds `workspace_edit_default` and
  `keep_reason_required`, and `edit_default` is now the document's real
  value. `PUT /api/documents/{id}` with `ack_policy: "keep"` no longer
  needs a 10-character `ack_reason` when Program settings turns off
  "Require a reason for editorial fixes too"; `reset` always needs one. `POST
  /api/documents/{id}/ack/reconfirm { reason }` answers `{ ok, reset,
  queued }` (400 when the document is not published or not required, or
  the reason is under 10 characters; 402 unlicensed; 403 without either
  permission; 404 outside the caller's space scope; 429 inside the hour;
  `user_ids` is accepted and refused with "Per-person re-asks arrive with
  audiences." until the per-person re-ask ships). `POST
  /api/admin/compliance` validates `action` against `request` | `remind`
  | `stop` and answers 400 `Unknown action.` otherwise (before 1.10.1
  anything but `remind` meant `request`, so a malformed call switched a
  policy on and mailed everyone); `request` accepts `notify: false` and
  answers `{ ok, queued, eligible }`, `remind` answers `{ ok, queued }`,
  `stop` answers `{ ok, acked, required }`; `GET
  /api/admin/compliance?preview={docId}` returns `{ eligible, pending,
  required }` and the GET payload gains `can: { manage, export }`. `GET`
  and `PUT /api/admin/compliance/settings` read and write the program
  settings (`PUT` takes any subset, validates every key and answers 400
  with the key named; the response echoes the saved settings and
  `changed`). Every `PATCH /api/documents/{id}/ack` answer carries the
  five fields, read after the writes, whichever fields were sent; `POST
  /api/admin/compliance` refuses a `notify` that is not `true` or `false`
  (400); a second `request` for the same policy that lands in the same
  instant is answered 400 "already asks" rather than queuing a second
  notice, and a second `remind` in the same second answers the 429.
- **Audit.** `document.ack_required { notify, eligible, queued }` and
  `document.ack_removed { acked, required }` from the shield and the
  portal; `ack.edit_default_set { from, to }`;
  `ack.reconfirmation_requested` with the reason, the version, `reset`,
  `eligible`, `queued` and the ledger and outbox row ids; `ack.export`;
  `settings.compliance` ("Updated compliance settings"), one row per
  changed key with `{ key, from, to }`; `ack.notice_failed`.
- New tests: the integration suite grows with the outbox and the notice
  log (coalescing, the daily rule, retries that never repeat a row,
  rollback leaves no notice), the program settings, the re-ask (two
  parallel claims produce one reset and one refusal, the shared hour, no
  version written), version provenance and the per-document edit default;
  e2e specs for the portal's questions, Stop requiring with Undo, both
  CSV downloads, the re-ask flow, a read-only compliance role and the
  popover.

### Changed
- The portal's **Request** and **Remind** queue instead of sending: the
  response says how many people will be told, the one-hour Remind
  cooldown is unchanged, and a request that requires without notifying
  starts no cooldown. The 429 inside the hour reads "A reminder went out
  less than an hour ago. Give people a moment." Two Request or two Remind
  calls at the same moment queue one notice, not two: only the call that
  switches the requirement on queues the request, and the Remind cooldown
  is stamped in the same statement that admits the reminder, so the hour
  is enforced atomically.
- **Compliance portal hygiene.** Every portal action runs through the
  house action helper with toasts (no more top-of-page notice banners),
  the People table and the per-policy roster are the house table with a
  pager (50 rows a page), the roster expand shows **Confirmed** /
  **Pending** chips with the time and the version confirmed, a roster that
  cannot be loaded says so in a toast and folds the row back, and a
  policy's cached roster is dropped after Request, Remind, Stop requiring
  and Undo. The licence gate offers **Open License** only to someone who
  can open Settings → License.
- The inbox fan-out reports what it reached (inbox and webhook counts and
  the ids behind them) instead of returning nothing, and an inbox insert
  skips an account deleted a moment earlier instead of failing the whole
  batch.
- Read confirmation request emails say "read and confirm", never
  "acknowledge".
- Both compliance CSVs guard against spreadsheet formula injection: a cell
  that starts with `=`, `+`, `-` or `@` is prefixed with an apostrophe, so
  a name, a title or a reason is never run as a formula when the file is
  opened.
- The popover's **When the text changes** select never shows two
  parentheticals: the workspace's option reads "Ask the editor each time
  (workspace default)". The disabled **Ask everyone to re-confirm…**
  (shown until someone has confirmed the current version) can be reached
  with the keyboard and announces its reason, "Nobody has confirmed this
  version yet. Use Remind.", instead of explaining itself on hover only.
  The Program settings licence gate offers **Open License** to the same
  people as the portal's gate: anyone who can open Settings → License.

### Fixed
- On a phone the compliance portal's policy-row actions (Remind, Ask
  everyone to re-confirm…, Stop requiring, the download) wrap onto a
  second line instead of being clipped by the card, and printing the
  portal leaves its controls off the paper, as the record page already
  did. The document toolbar spans the content width on a phone, so the
  share, review-schedule and read-confirmation popovers no longer hang off
  the left edge of the screen when the toolbar holds only a few icons.

### Upgrading
- **Boot takes no lock on an up-to-date table.** Every `ADD COLUMN IF
  NOT EXISTS` and every `CREATE INDEX IF NOT EXISTS` in the schema now
  looks the catalog up before it runs (Postgres locked the table first and
  looked second, so each of them locked `users`, `documents`,
  `doc_versions` and the rest for a moment on every start, and a start
  that raced a save could deadlock against it), and the remaining
  every-boot statements (the `users` ladder trigger, the training
  history's NOT NULL and foreign-key swap, the `spaces` visibility
  default) are guarded the same way. A boot against an up-to-date
  database runs, at the top level, only `CREATE TABLE IF NOT EXISTS`,
  catalog lookups, one `CREATE OR REPLACE FUNCTION` and three row-level
  updates: no exclusive and no share lock on any table, so a rolling
  restart no longer blocks or deadlocks against a save on another
  instance. The first boot after an upgrade runs the identical DDL. A
  unit test reads the schema out of the source and fails on any
  unguarded statement; the double-boot test checks the catalog after
  every boot, from a 1.9.4-shaped and from a 1.10.0-shaped database.
- The schema adds the tables `ack_notices` and `ack_outbox`,
  `documents.ack_edit_default`, and five columns on `doc_versions`
  (`published_by`, `published_by_name`, `approved_by`, `approved_by_name`,
  `change_request_id`; created once in a guarded block). A one-shot backfill fills the provenance
  names for existing versions and records `migrated_version_provenance =
  1` in settings. Existing policies start on *Ask the editor each time*;
  the workspace default applies to policies first required after the
  upgrade.
- Nothing is sent for anything that happened before the upgrade: the
  notice log starts now. Closed outbox rows (delivered, or given up after
  three attempts, with their error) are dropped after 30 days by the
  hourly maintenance; the audit entry is what lasts.
- A custom role that held only `compliance.program_read` could request,
  remind and export before 1.10.1; it cannot now. Grant
  `compliance.program_manage` and/or `compliance.export` to the roles that
  should run or export the programme (the built-in Compliance manager
  role holds all three).
- **Rollback to 1.10.0 is supported.** 1.10.0 ignores the new tables and
  columns: a reset sends no notice (the portal's Request and Remind send
  at once, as before), the editor is asked on every text change whatever a
  policy's edit default says, and the version columns are left as they
  are. A notice queued and not yet delivered goes out when 1.10.1 boots
  again, so a policy also reminded from the 1.10.0 portal may be noticed
  twice. Versions published while on 1.10.0 show no publisher or approver
  after re-upgrade (the backfill runs once), and an account anonymised on
  1.10.0 keeps its name in the notice log until it is anonymised again on
  1.10.1.

## [1.10.0] - 2026-10-16

Read confirmation, part one: no more silent resets, and the confirmation
sits where reading ends. (Enterprise, `policy_ack`.)

### Added
- **The editor asks before it resets anyone.** Saving a text or title
  change to a document people have confirmed opens one question, before
  anything is busy: "How should readers see this change?" with the numbers
  ("42 of 50 people have confirmed version 12"), two choices (**Editorial
  fix. Keep confirmations** / **Material change. Ask everyone to
  re-confirm**), one sentence saying which looks right and why ("Looks
  editorial: 14 words in one paragraph changed (1.1% since v12)."), a
  **Show changes** diff against the confirmed version, and a change note
  that both choices require. The primary button says what will happen:
  "Save. Keep confirmations" or "Save and ask 42 people to re-confirm".
  Ctrl+S, Save changes, Publish on a drifted draft and Submit for review
  all pass through it; Cancel leaves the editor dirty; a save that only
  touches tags, the summary, the category or the type never asks, even
  after an editorial fix. Without publish rights nothing is asked: the
  save goes to the review queue as before, and approving a text change
  asks everyone again (the submitter's recommendation and the approver's
  choice arrive in 1.11.0).
- **Confirm at the end.** A document that requires read confirmation ends
  with a confirmation card after the text: the statement ("I confirm that
  I have read and understood this document."), the version being
  confirmed ("Version 12 · published 3 Mar 2026 by Matt") and one button.
  The notice strip at the top is a one-sentence pointer with "Jump to
  confirmation" instead of a live button. The sticky bar carries a
  "Confirmation pending" jump link that reads "Confirm now" once the end
  of the text has been on screen, and a "Confirmed {date}" chip afterwards;
  on phones it shows the control and the title only. Nothing is ever
  locked: the card's placement is the only gate. Once confirmed, the card
  reads "You confirmed version 12 on {date}" (a link to your own record
  arrives with My policies in 1.11.1), and after an editorial fix it
  offers "Re-confirm the current text (v13)".
  A printed policy carries the printer's standing.
- **Every confirmation is tied to a numbered version and its SHA-256.**
  The page declares the version it rendered; the record stores that
  version and the hash of its text. Confirming a document that changed
  while you were reading it records nothing: the page says so and
  refreshes. Confirmations made before 1.10.0 show "version inferred".
- **The decision ledger.** Every keep and every reset is a row: the
  version, who decided (and who submitted, on an approval), the source
  (edit, merge, restore, approval, schedule, bulk, API, MCP, import,
  image, ticket, default),
  the reason, what the heuristic suggested and whether it was overridden,
  the share of words changed, and how many confirmations it touched.
  The per-document record is now a **Read confirmation** section with a
  **Record** tab (the roster, with the version each person confirmed) and
  a **History** tab (the ledger). Version history rows carry "Asked
  everyone to re-confirm" or "Editorial (kept)"; the compliance portal
  shows "Last asked {date} by {name}: {reason}" per policy and, once edits
  have been kept, "Edited 3 times since v12 without re-asking · 7.8%
  drift".
- **Attestation records outlive the person and the policy.** Deleting an
  account keeps its confirmations with a name and email snapshot;
  disabling one drops it from the count but not the record; a collapsed
  "Former staff and disabled accounts" section lists them. Purging a
  policy from the Trash first archives every version a record cites, so a
  stored hash stays verifiable after the document is gone. Settings →
  Users gains **Anonymise compliance record…** (typed confirmation) which
  replaces a person's name, email and IP on every confirmation and
  decision with "Former staff #id"; counts, dates, versions and hashes
  stay. Audit log entries are kept as written: each
  `document.acknowledge` row still carries the name, IP and browser
  recorded at confirmation, and `ack.anonymised` names the account.
- **One word for read confirmation.** The product now says "read
  confirmation" everywhere a person reads it: readers confirm or
  re-confirm, chips read Confirmed / Pending, a text is "version 12"
  (v12). On the Compliance portal "Request acknowledgement" is "Request
  read confirmation" and the tiles read "Policies requiring confirmation"
  and "Outstanding confirmations"; the request email is the "Read
  confirmation request" template with the subject
  `[Workspace] Action required: confirm "Title"` (a workspace that edited
  the template keeps its own wording). API paths, audit keys, permission
  keys and the licence label keep "acknowledgement". The style guide
  documents the glossary, the choice dialog and the end-of-article card.
- **API.** `GET /api/documents/{id}/ack` returns the read-confirmation
  summary for anyone who may edit the document or read its roster
  (`?baseline=1` adds the confirmed text); a draft is hidden from anyone
  who may not read drafts, as the document itself is. `PUT
  /api/documents/{id}` accepts `ack_policy` (`keep` | `reset`; absent =
  reset, anything else 400) and `ack_reason` (cut at 500 characters),
  answers 400 when the text of a confirmed document changes without a
  note of at least 10 characters, and echoes `ack_outcome`.
  `POST /api/documents/{id}/ack` requires `{ version_id }` (400 when
  absent, 409 `{ stale: true }` when it is not the latest version).
- **Audit.** A full read-confirmation vocabulary under `ack.`
  (`ack.confirmations_kept`, `ack.confirmations_reset`, `ack.anonymised`
  and the rest of the family), labels for `document.ack_required` and
  `document.ack_removed`, the version and hash on `document.acknowledge`.
- New tests: the integration suite grows from 118 to 188 (version
  anchoring, retention, the decision ledger, the change heuristic, the
  roster sentence, and a double-boot upgrade check), plus an e2e spec for
  the reader flow, the phone sticky bar, the editor question, the
  bulk-publish guard and the API rules.

### Changed
- **Confirmations no longer reset on every save.** A confirmation counts
  while it is newer than the document's confirmation marker, which moves
  only when the text or title changes and the editor chooses to ask again
  (or a caller that cannot ask saves a text change). Changing the summary,
  tags, category or type, moving a document, scheduling, unpublishing and
  republishing unchanged text, trash and restore, bulk edits and a save
  with nothing changed never ask anyone again. A save that changes nothing
  is not a save: no version, no "updated" time, no notice, no
  `document.update` audit row (a save that only sets a schedule or moves a
  page under another parent is still audited, with what changed, and a
  branch merged with its text unchanged still records
  `document.branch_merge`, marked unchanged, as it moves to the Trash).
- Callers that cannot ask (branch merge, version restore, change-request
  approval, a scheduled publish of a draft whose text drifted from the
  confirmed version, the MCP connector, the v1 API, image placement,
  importers) reset confirmations when they change the text, with the
  version note (on an approval, the change request's note) as the reason;
  the decision is recorded with its source, and an approval row names the
  submitter beside the approver. A bulk publish of such a drifted draft is
  skipped instead, with "requires a re-confirmation decision; publish it
  individually". The choice for merge, restore and change-request approval
  arrives in 1.11.0.
- A reset sends no notice in this release; the re-confirmation notice and
  the outbox it queues through arrive in 1.10.1.
- Both compliance CSVs keep every existing column in place;
  `revision_as_of` now holds the confirmation marker date (it was the last
  save), and these columns are appended: `version`, `version_id`,
  `content_sha256`, `version_source`, `former_staff`, `asked_at`,
  `asked_by`, `reason`, `kept_since_asked`.

### Upgrading
- The schema adds `documents.ack_revision_at` (backfilled from
  `updated_at` inside the schema transaction, so no existing confirmation
  changes state) and `ack_version_id`; `acknowledgements.version_id`,
  `content_sha256`, `user_name`, `user_email`, `document_title`; the
  tables `attested_texts` and `ack_decisions`; the index `idx_ack_user`.
  Two one-shot migrations run on the first boot and record
  `ack_marker_schema = 1` and `ack_retention_schema = 1` in settings: the
  version inference for existing rows, and the swap of the acknowledgement
  foreign keys to ON DELETE SET NULL (added NOT VALID, then validated, so a
  large ledger is checked without blocking writes). The ledger starts at
  upgrade; nothing is backfilled into it.
- **Rollback to 1.9.x is supported.** 1.9.x ignores the new columns and
  tables. After a rollback, edits made on 1.9.x move only `updated_at`, so
  on re-upgrade confirmations that 1.9.x showed as stale become current
  again until the next text change; records whose person or policy was
  deleted while on 1.10 are invisible to 1.9.x and reappear on re-upgrade.
  Two more consequences of time spent on 1.9.x: the one-shot inference
  does not run again, so documents and confirmations created there carry
  no version id after the re-upgrade (they show "version inferred" with no
  number; a document's marker catches up at its next text change), and
  accounts deleted there leave their records without a name or email
  snapshot.
- Integrations that edit policies through the v1 API or the MCP connector
  keep working; a text change resets confirmations as before.

## [1.9.4] - 2026-10-14

### Fixed
- **A link opened while signed out now lands on that page after sign-in**
  instead of the dashboard. Someone who receives a link to a document,
  a search or any other page and is not signed in is sent to the sign-in
  page with the page remembered, and arrives there once they sign in —
  with a password, through Microsoft or SAML single sign-on, and even
  when a first-login password change comes first. The remembered page
  can only ever be a page in this workspace: an address that points
  off-site, at the sign-in page itself or at an API falls back to the
  dashboard.

## [1.9.3] - 2026-10-02

Documents, part four: the places you find things.

### Added
- **The Ask page has a first-run state.** Before a question it offers
  suggested questions, operator chips (type: tag: space: author:) that
  insert at the caret, the documents people here read most this month
  (scoped to what you can see), and your own recent questions, kept in
  this browser only. A question in the address bar still runs at once.

### Changed
- **The dashboard's Spaces are a compact grid** of the eight most recently
  active, instead of one 70px card per space in a single column; Latest
  never repeats a document already in the pick-up cards and always shows
  eight; the inert clock icon on each row is the document's type badge.
- **Search results use the screen**: a column grid (one at Normal, two at
  Wide, three on a wide monitor) with two-line snippets, and the empty
  state spans it. The "related" badge explains itself to readers too.
- **Inside a space, cards show the author** and a "Review overdue" chip
  instead of repeating the space's own name, and the layout switcher is
  the house segmented control.

## [1.9.2] - 2026-10-02

Documents, part three: one standalone document, a history pane that uses
the screen, and a palette you can drive with a mouse.

### Added
- **The command palette has mode chips** — All, Actions, People, Spaces,
  Shortcuts — under the search box, mirroring the Tab cycle, so mouse
  users can filter too; focus stays in the box. **Links are indexed**:
  searching "Clio" finds the configured shortcut in its own Links group
  and opens it in a new tab. The results are a proper listbox with
  labelled groups, a busy state and a spoken result count; keycaps read
  "Enter", not a glyph.

### Changed
- **Shared and public documents are one page.** The share page and the
  public document page render the same standalone document — the same
  masthead, summary, reading card, attachments panel and print output —
  so they can no longer drift. On all three reading surfaces a body that
  opens with "# Title" no longer shows the title twice: the leading
  heading is dropped when, and only when, it repeats the document's
  title.
- **Version history's compare pane grows with the screen** (never smaller
  than before), the Original and Modified radios have readable labels and
  spoken names ("Original: version 3"), and notes get the house tooltip.

## [1.9.1] - 2026-10-02

Documents, part two: the editor's layout.

### Changed
- **Properties sit beside the text.** At Wide and Full the editor's
  properties — space, parent page, category, type, schedule, summary,
  tags, change note — live in a sticky rail to the right of the editor,
  under the Cancel/Save row, so writing starts near the top of the page
  instead of 660px down and a select no longer stretches to 740px on a
  wide screen. At Normal and on narrow screens they sit above the text
  as before, in the shared field controls.
- **The toolbar never jumps.** It is two rows: every tool that applies
  anywhere, and a row for the current block — heading highlights,
  table, image, panel, button and spacer tools — that is always present
  at one height, so the text under the toolbar no longer shifts when
  the caret enters a heading or a table.
- **The Markdown pane grows with the document** instead of scrolling
  inside a fixed box; the page scrolls, as it does for rich text.

## [1.9.0] - 2026-10-02

Documents, part one: the editor wraps where the page wraps, the table of
contents moves into the rail, and publishing is a button.

### Added
- **Publishing is an explicit action with a visible status.** The editor
  shows the saved state as a chip beside the title ("Draft", "Published",
  "Not saved yet") and offers the actions that state and your rights
  allow: Save draft and Publish on a draft; Save changes and Unpublish
  (which asks first) on a published document; Submit for review when you
  cannot publish directly. The Status select is gone, the scheduling
  fields follow the real status, and Ctrl+S keeps the document as it is.
- **The table of contents lives in the rail** at Wide and Full — "On this
  page", capped at half the viewport with its own scroll — and stays a
  collapsible card above the body at Normal and on narrow screens. Both
  mark the heading you are reading as you scroll, and a link to a heading
  lands on it when the page opens.

### Changed
- **The editor shares the reader's measure.** Rich text and the Preview tab
  wrap running text at the same Normal / Wide / Full measure as the
  document page, so the editor looks like what it produces instead of
  running 230-character lines across a Full column; tables, code, callouts,
  accordions, tabs and embeds keep the full width, and the newsletter and
  template editors are unchanged.

## [1.8.2] - 2026-10-02

The admin console, part three: a way to the fix, a picker instead of a
wall, one place for "New", a Trash that scales, and a vocabulary.

### Added
- **Failing diagnostics link to their fix.** "Email (SMTP) — Attention"
  now carries "Set up SMTP"; AI, semantic search, the licence and the
  MCP connector likewise. Every "Settings → X" reference in the product
  is a link when you can open that section and plain text when you
  cannot, and each settings section has a Docs button to its page on
  docs.compassdocs.io.
- **A searchable picker replaces the checkbox walls** for webhook spaces,
  link groups, newsletter and announcement audiences: type to find,
  chips to remove, Enter never submits the form by accident. A link
  restricted to groups can no longer widen to everyone by removing the
  last chip — Save waits for a group or "Everyone".
- **The Trash is paged and searchable.** Fifty at a time with "Showing
  1–50 of 4,333", a filter by title or space, and no document bodies
  loaded to draw a list. Users and Spaces share the same filter box with
  a live "3 of 89" count; the audit log's pager sits above and below the
  table.
- **One place for the primary create action**: top-right of the intro
  row, opening the inline form above the list. "Add user" moves there
  (Auto-link beside it), Groups gets "New group", Spaces already had it.

### Changed
- The audit log never prints a raw key: 163 actions have labels
  ("Updated person", "Assigned training") and anything unknown reads
  "Directory · Person updated". "Users & roles" is "Users"; "docs" is
  "documents"; controls that narrow a list say "Filter …", lookups that
  fetch say "Search …". The guide has a Vocabulary section.

## [1.8.1] - 2026-10-02

The admin console, part two: sections with several jobs get pages.

### Changed
- **Roles & permissions** is four routed pages — Roles, Assignments,
  Explain access, Health — so a deep link lands on the right one and the
  old Section access address goes straight to Assignments instead of
  the wrong tab.
- **Workspace** is two pages, Branding (name, logo, accent, date & time)
  and Content (trash retention, attachments, document organisation,
  comments, Outlook add-in, session timeout, approval workflow), each
  with its own Save that sends only its own settings — a save on one
  page can no longer reset the other's fields.
- **Notifications** is four pages — Webhooks, Email, Email templates,
  Ask in chat — instead of one page stacking a link card, an
  89-checkbox webhook form, SMTP and chat.
- Settings search knows every new page and card; nothing was added to
  the rail.

## [1.8.0] - 2026-10-02

The admin console, part one: one sub-navigation, and a settings search
that finds the card you mean.

### Added
- **Settings search finds pages and cards, not just sections.** Typing
  "timezone", "trash", "saml" or "restore" in the rail's search box now
  shows "Workspace › Date & time", "Workspace › Trash retention",
  "Single sign-on › SAML 2.0", "Backups › Backups and restore" — rows
  that link straight to the card. Enter opens the first match, Escape
  clears, the down arrow moves into the results, and screen readers hear
  the match count. People with a delegated role only see rows inside
  sections they can open.
- The Notifications section has two pages, Channels and Email templates,
  under one header and tab row; the templates page no longer hand-writes
  its own title and back link.

### Changed
- The directory's tab row is the shared sub-navigation, and the tabs of
  a section are declared once in the settings registry, so the rail
  search and the tab row cannot disagree.

## [1.7.3] - 2026-10-02

Forms, part four: empty states, notices, tooltips, shortcuts, the visitor
404 and one password rule.

### Added
- **A way to turn single-key shortcuts off** (WCAG 2.1.4). Account →
  Preferences → Keyboard: with the switch off, the bare keys (/ @ > # ?
  c and the g-chords) do nothing, and the shortcut sheet stops listing
  them. Ctrl or ⌘ K always works. Default on, so nothing changes until
  you ask.
- **Relative times carry the exact time.** "3d ago" in space tables and
  version history is a real time element: the workspace-formatted exact
  time shows on hover and on keyboard focus, and the raw database string
  is gone.
- The public site has its own not-found page inside its header, and the
  root 404 is written for a visitor: neutral copy, Sign in, and Browse
  the knowledge base when the public site is on.
- The OAuth consent screen explains a failed connection with a heading,
  a notice and a way back instead of a bare red sentence.

### Changed
- **One password minimum everywhere: 8 characters.** Setup, the forced
  first-login change, Account → Security and admin resets all agree, the
  forms say so under the field, and the API refuses the same way. The
  forced-change page carries the brand mark and a sign-out link.
- Thirty hand-rolled "nothing here" lines are the shared empty-state
  components, with an action where there is somewhere to go; the Status
  page no longer shows an emerald "All services operational" banner over
  zero services; the licence gates (Compliance, SCIM, SSO) are one notice
  with a route to the License page for people who can open it.
- Prerequisite states ("Email options need SMTP…", a built-in role is
  read-only) look like notices with an action, never like validation
  errors, and the bare amber hints use the AA colour pair in both themes.
- Native title attributes on controls are the house tooltip (they never
  showed on keyboard focus); accent swatches are named and announce
  their pressed state; a guard test scans whole files for the rule.

## [1.7.2] - 2026-10-02

Forms, part three: real modals, undo instead of "are you sure", and row
actions that cannot misfire.

### Added
- **Undo instead of a question.** Moving a document to the Trash and
  discarding a draft branch no longer ask "are you sure" — they do it and
  say so, with an Undo button on the toast that restores through the
  Trash. Toasts can carry one action and stay a little longer when they
  do.
- **Row actions that cannot double-fire and never fail silently.** Delete,
  archive, unlink, restore, purge, reset, vote and the role select ignore
  a second click while the first is in flight, stay busy until the
  refreshed page has arrived, and report the server's own reason (or a
  specific sentence) when something fails — twelve of them used to fail
  without a word. Restoring from the Trash says "Restored".
- **The editor's small questions are dialogs.** Insert video, embed a
  page, insert or edit a button and describe an image open themed dialogs
  that validate (a video URL must be one the player can show; an embed
  height has bounds). The Link button opens a small anchored panel under
  it: type or paste the address, Enter applies, Remove clears it.
- Menus (Write with AI, directory Columns and Export) take keyboard focus
  when they open and walk their items with the arrow keys.

### Changed
- The lightbox, the video theater, the insert-video dialog and the
  analytics drill-down are the one Modal: Escape through the shared
  overlay stack (a lightbox over a training deck closes only itself),
  the page behind is inert, focus returns to what opened them, each has
  a name, and the drill-down finally closes on Escape. The theater scrim
  no longer turns into a near-white wash in dark mode.
- The irreversible confirmations share one dialect ("This cannot be
  undone.").

## [1.7.1] - 2026-10-02

Forms, part two: a Save row that knows what you did, and dialogs that
belong to the product.

### Added
- **Save knows whether there is anything to save.** Every settings page
  with a Save button (Workspace, AI, Domain, Backups, Single sign-on,
  SAML, Microsoft sync, directory offices, schedule and export presets)
  shares one row: disabled while nothing changed, "Unsaved changes" with
  a Ctrl/⌘+S hint while something has, "Saved" for a moment after, and
  pinned to the bottom of the screen only while there is work to save.
  Leaving the page with unsaved changes asks first — the guard the editor
  already had, now shared with it. The editor shows the same state text.
- **Dialogs that match the product.** Confirmations and small prompts no
  longer use the browser's own boxes, which ignore the theme, sit outside
  the overlay order and are suppressed in some kiosk profiles. The new
  dialogs are themed, focus-trapped, close on Escape through the shared
  overlay stack, hand focus back, and say what the button does ("Delete
  user", not "OK"). Destructive ones start on Cancel. Temporary passwords
  are typed into a masked field with a length check; renames and template
  names validate before they are sent; "extend due dates" takes a bounded
  number.
- **Type to confirm** for the actions that cannot be undone: restoring a
  database backup (RESTORE), making a space public (PUBLIC), and deleting
  a space that still holds documents (its name). The two chained restore
  confirmations are one dialog.
- Changing someone's role from the users table asks first, and warns when
  you are about to remove your own admin access.

### Changed
- 59 native confirmations across 42 files are the themed dialog. The
  editor's leave prompt stays the browser's own on purpose: it must work
  while any other dialog is open.

## [1.7.0] - 2026-10-02

Forms, part one: fields that assistive tech understands, one input recipe,
and controls that are as wide as what goes in them.

### Added
- **Fields speak for themselves.** Every labelled field links its help or
  error text to its control (aria-describedby, aria-invalid), and an error
  is announced the moment it appears — there was not a single one of either
  in the product before. A form-level failure (a wrong password, a server
  that said no) is an alert, not a silent red box.
- **Bounded numbers validate inline.** Trash retention, attachment and
  video sizes and the session timeout show "Must be between 0 and 3650"
  under the field instead of letting the server clamp the value while the
  toast says "saved"; Save refuses with a reason while a field is wrong.
  The add-user form checks the username, email and password rules the API
  enforces before it sends anything, and focuses the first problem.
- **A width scale for single-line controls** (xs / sm / md / lg / full):
  a number is 160px, a name or password 448px, a URL or key 576px, so a
  display-name field no longer runs 2,000px across a 2560 screen with a
  switch 1,950px from its label. Toggle rows are bounded by default.

### Changed
- Login, setup, change-password, add-user, API tokens, licence, profile,
  preferences and the Outlook add-in forms are built on the shared field
  controls — same label size, same focus, same disabled look — with every
  autocomplete, input mode and length attribute kept. Setup focuses its
  first field. The Outlook sign-in form has real labels, its header uses
  the workspace accent instead of a hard-coded blue, and a server error
  during search says so instead of "No results".
- The 55 hand-rolled input class strings across the product (editor
  settings, training, newsletters, audit filters, search boxes, pickers)
  now come from one recipe, with a compact variant for table rows and
  toolbars. A hand-written input fails the build.

## [1.6.3] - 2026-10-01

The component system, part four: working states, feedback, hit areas.

### Added
- **You can see that something is happening.** Sidebar and settings rows
  show a small spinner while the next page loads (after a short delay, so
  fast clicks never flash it); the dashboard, a space, the directory and
  analytics show the shape of the page while their data loads; tables
  that are refreshing dim and say so to screen readers; one spinner and
  one loading row replace the five loader styles; the audit log says
  when a filter fails.
- **Toasts that screen readers hear.** Success and error regions are
  always present, so the first toast is an announcement rather than a
  box that appears with its text already inside; errors use the alert
  role and stay longer; timers pause while the pointer is over a toast;
  each carries an icon and a dismiss target you can hit. The inline
  "Saved" flash on the profile is a toast like everything else.
- **One copy button.** Copy → Copied with a check and an announcement,
  at every place a value is copied (share links, tokens, the Claude
  connector URL and config, SCIM endpoints, role ids, attachments, code
  blocks, the update command).

### Changed
- **Targets you can hit.** Every icon-only control sits in a box at least
  28px square (sidebar "manage spaces", the page-tree chevrons, directory
  card actions, toast dismiss); the Toggle grows to 44×24 with a visible
  off state. "Remove key" on the AI page moves into a danger zone.

## [1.6.2] - 2026-10-01

The component system, part three: tables, icons, floating panels.

### Changed
- **Tables that behave.** Sortable headers are real buttons with
  `aria-sort` and an icon instead of a typed arrow; the audit log's header
  stays on screen while its thousands of rows scroll; rows light up on
  hover so a title and its actions 1,600px apart on a wide monitor read
  as one row; dates, counts and action columns shrink to their content
  so the primary column takes the slack. Users, Trash, the audit log,
  role assignments, the space table, the directory list and People admin
  use it; People admin's row actions are icon buttons with a separator
  before Delete.
- **Icons instead of typed glyphs.** The "＋", "✓", "✨" and "📋"
  characters that sat off the baseline and ignored the accent are lucide
  icons at the house sizes; "Submitted for review" is built on the shared
  empty state; buttons that open an editor say "New …", buttons that
  append a row say "Add …"; a scan test keeps glyphs out.
- **One floating panel.** Menus, pickers and popovers (the bell, the
  directory's Columns and Export menus, the editor's Write menu, the
  profile QR card) share one `Popover`: one radius and padding, the
  floating elevation tier, outside-click, Escape through the overlay stack
  and focus back to the trigger. Three elevation tiers (card, float,
  modal) are tokens.

## [1.6.1] - 2026-10-01

The component system, part two: cards, headings, chips, table headers.

### Changed
- **One card and one heading ladder.** Cards share one wrapper (`Card`),
  and the headings inside a page step down one size per level: section
  heading, card title, sub-heading, eyebrow. The eight card-title styles
  and seven uppercase label combinations are gone; the oversized
  text-lg card titles drop one step, so "Users & roles" finally reads
  larger than "Users (2)", and the uppercase labels that were as large as
  body text drop to the eyebrow tier.
- **One chip.** Status, type and tier badges come from one `Chip` with a
  closed set of tones, each carrying its dark-mode pair (dark space pages
  are no longer walls of pale mint and lilac) and a print override so a
  dark-mode chip prints light. Status text is label-cased ("Active",
  "Published"), emerald is the single success hue, audit categories
  render neutral, and one Enterprise badge replaces the hand-written
  copies.
- **One table header.** Every table's header row is the same AA grey,
  semibold eyebrow, and digits line up in every column (tabular numerals
  on every table). Sorting, sticky headers and row hover follow in 1.6.2.

## [1.6.0] - 2026-10-01

The component system, part one: one button, one page title.

### Changed
- **One button.** Every text button now comes from one recipe
  (`Button` / `buttonClass`): primary, secondary, ghost and danger
  variants; three sizes with fixed heights so adjacent controls line up
  (row actions in tables are the small size, forms and headers the
  default, sign-in and hero actions the large one); a busy state that
  keeps the label. The 41 slightly different primary recipes measured in
  the review — different heights, weights, radii and disabled opacities,
  eight of them too light to read — are gone, and a guard test fails the
  build on a new one.
- **One page title.** Every top-level page renders its title through
  `PageHeader` (icon, title, subtitle, back link, actions), so the heading
  ladder is real: page title, document title, section heading, card
  title, eyebrow. The three training sub-pages that used a smaller title
  and the pages that lacked an icon (New document, Version history, Read
  confirmations) now match the rest. A guard test fails the build on a
  hand-written page title.

## [1.5.2] - 2026-10-01

Account inside the shell, one segmented control, back links, the inbox.

### Added
- **A Notifications page.** The bell's panel now ends with "See all
  notifications" and "Preferences"; the page lists everything newest first,
  loads older pages on demand and marks all read. The notifications API
  pages opt-in (`?before=<id>&limit=`) and keeps its shape otherwise.
- **One segmented control** (`Segmented`) for theme, page width, interface
  scale and the document width switch: arrows move the choice like a
  native radio, Tab lands on the current one, and the three styles it
  replaces are gone. Picking a page width on Preferences re-flows the page
  at once.

### Changed
- **Account settings live inside the app.** Profile, preferences,
  notifications, security and API tokens keep the sidebar, palette, toasts
  and width preference instead of dropping into a separate gradient shell
  with a "Back to CompassDocs" link to the dashboard. The frame matches the
  settings console (an eyebrow, a rail, the section as the page title);
  URLs are unchanged, and the forced password change stays standalone.
- **One back link and one breadcrumb.** Sub-pages (a person's team, a
  document's history and read confirmations, training transcripts,
  certificates and archived decks, a newsletter, email templates) share one
  back link — an arrow and the destination's name, never "Back to X" — and
  the document and public document pages share one breadcrumb trail.
- **The dashboard's search box is the Ask entry.** It no longer shows a
  Ctrl K keycap that opens something else, grows with the page instead of
  truncating at 1920 and above, and the sidebar trigger uses the palette's
  own placeholder. "Ask Acme" is spelled from one source everywhere.

## [1.5.1] - 2026-10-01

Rails and the settings console frame.

### Changed
- **One navigation-row recipe for every rail.** The sidebar, the settings
  rail and the account rail used three slightly different rows (radius,
  icon tint, label style, hover); they now share one (`RailLink`), with the
  same current-page marker for assistive tech. Shell widths are tokens, so
  the sidebar and the rails grow together with the interface scale.
- **The settings console shows the section as the page.** "Settings —
  Manage your workspace" is a small eyebrow instead of a second page title,
  and the section ("Users & roles") is the page's heading at the normal
  page-title size, so the first control sits near the top and every admin
  page has exactly one top-level heading. The rail is tighter, sticks while
  a long page (Workspace, Notifications, Backups) scrolls, and scrolls inside
  its own box so all twenty entries fit a 900px-tall laptop.

## [1.5.0] - 2026-10-01

Shell and wayfinding.

### Added
- **Every page has its own browser title**, page first and workspace last
  ("Users & roles — Acme", "History · Production Deployment SOP — Acme"),
  so tabs, history and password managers stop reading the same product
  name everywhere. Sign-in, setup, the forced password change and the OAuth
  consent page are not indexed, and a robots file keeps crawlers out of
  everything except the public site when indexing is on.
- **The sidebar always lights the page you are on.** Trash, Newsletter,
  Analytics, Announcements and Compliance used to live behind a closed
  "More" fold with no active row; a folded destination is now shown
  whenever it is the current page, and **Settings is pinned** for admins so
  every settings page lights its row. Long workspace and page names
  truncate with a tooltip instead of colliding with the bell; the account
  footer is one link (avatar, name, role) instead of three to the same page.
- **Tooltips that never clip.** The bell, the collapse toggle and every
  editor toolbar button show their tooltip below the control instead of
  off the top of the screen; the collapsed rail's tooltips sit to the right
  of the icon and escape the rail's scroll area; the brand's tooltip grows
  rightwards so a long workspace name stays on screen; the toolbar no
  longer shows two bubbles per button, and long labels wrap.
- **Screen-reader wayfinding.** Every navigation and sidebar landmark is
  named, breadcrumb separators are silent, the skip link really lands on
  the content, badge counts say what they count ("3 pending reviews"),
  unread notifications say so, the bell declares its popup, and Escape in
  the notifications panel defers to an open palette and returns focus to
  the bell.

## [1.4.4] - 2026-10-01

### Added
- **A visible keyboard focus ring everywhere.** One rule gives every link,
  button, switch, tab, menu item and form control a 2px accent outline on
  keyboard focus (lighter in dark mode); the pale ring inputs used to draw
  measured 1.3:1 and 83 controls hid the outline altogether. The command
  palette input and the editor body, whose panels are the frame, are the
  two documented exceptions.
- **Accent colours that always pass AA.** Buttons, links and focus rings
  derive from a shade that keeps white text at 4.5:1; a light accent is
  darkened for those while tinted surfaces keep the chosen hue. The Teal,
  Emerald and Amber presets move to their AA shades, the picker shows the
  live ratio and what a too-light colour becomes, and the swatches are named
  for screen readers. Dark-mode accent ink is one token
  (`--compass-ink`) instead of two hand-synced copies.
- **Reduced motion.** The OS "reduce motion" setting now collapses every
  transition and animation (spinners excepted), not only the palette scrim.

### Fixed
- Red text in dark mode lifts to a readable red (about 6:1 instead of
  3.6:1); delete controls hover to a tint instead of a pale pink slab in
  dark mode (`hover-danger`); "Unsaved changes" and other free-standing
  amber or green text use shades that pass AA in both themes (`ink-warn`,
  `ink-ok`); links inside sentences are underlined (`link`), starting with
  every empty-state link.

## [1.4.3] - 2026-10-01

Contrast and dark-mode fixes that touch nearly every page.

### Fixed
- **Readable secondary text.** Help lines, descriptions, timestamps,
  captions, rail labels, palette and notification copy and "nothing here"
  lines used a grey that measured about 2.5:1 on the light surface, below
  the WCAG AA floor. Every run of words now uses the next step up (389
  sites); the lighter grey is kept for icons, dividers and placeholders.
- **Dark mode on the roles page.** The "Built-in roles are re-derived…"
  note and the permission-group rows rendered as light slabs with grey ink
  in dark mode. Five double-flipped overrides deleted; eleven classes that
  never generated anything removed with them.
- **Shared links, the public site, the upload page, sign-in and the Outlook
  pane** no longer half-flip in dark mode: a client with a dark OS who opens
  a share link used to get a dark canvas with white cards whose text had
  inverted to near-white. Those surfaces now use the themed surface and
  canvas tokens, byte-identical in light mode.
- `test/style-drift.test.ts` fails the build on a dark-mode slate override,
  a compass-950 class, slate-400 text or a bg-white on a themed surface.

## [1.4.2] - 2026-10-01

### Added
- **Interface scale** under Account › Preferences: Compact (90%), Default,
  Large (110%) or Larger (120%). A multiplier on the fluid root, so the
  sidebar, rails, icons, chips, tooltips and reading measures all follow the
  same factor — which browser zoom alone cannot do without breaking
  overlays. Saved to the account and applied before first paint, so a
  Large page never flashes at the default size. Print output is unchanged.

## [1.4.1] - 2026-10-01

The interface scales with the monitor.

### Added
- **Fluid interface scale.** One rule grows everything together — type,
  icons, the sidebar, rails, tooltips, toasts, the Normal/Wide columns —
  from 16px on a laptop (up to 1280 wide) to 18px on a large monitor (from
  2400 wide; about 17px at 1920). Browser zoom and the OS text-size setting
  keep working, breakpoints do not move, and print output is unchanged.
- **Card grids follow the column, not the monitor.** Directory cards and
  tiles, the org chart and team pages, Links, the dashboard and the space
  Cards view pick their column count from the width you chose (and whether
  the sidebar is open) instead of the viewport, so a 2560 monitor at Wide no
  longer packs five 200px cards into a 1,088px column, and Full gets six or
  seven readable ones.
- **Full is a wide, centred page** (112rem, about 2,016px on a large
  monitor) instead of edge-to-edge on an ultrawide. Nothing changes below
  about 2,100px of window width.
- **Normal on the document page** stacks the right rail under the article
  and gives the text a 65-character measure; it used to share the column
  with the rail and run 45 characters wide. The table of contents hugs the
  reading measure instead of spanning the whole column.
- The public site and the share page use a column that grows with the
  screen (56rem on a laptop, up to 76rem on an ultrawide).
- `e2e/scale.spec.ts` asserts the root sizes, the print reset, the bounded
  Full width and that nothing scrolls sideways at 2560 and 3440.

## [1.4.0] - 2026-10-01

First of the interface-scaling releases. Nothing looks different yet: this
release moves every pixel-pinned size onto the rem scale so that 1.4.1 can
grow the whole interface with the monitor from one rule.

### Changed
- Two new text steps, `text-2xs` (11px) and `text-3xs` (10px), replace the
  arbitrary `text-[11px]` / `text-[10px]` on chips, keycaps, captions and
  tags across the app; the document body is `1rem` instead of `16px`, code
  `0.8125rem` instead of `13px`; tooltips and palette keycaps are sized in
  rem; the editor height, the users-table minimum width, the version-compare
  pane and the toggle knob are on the spacing scale. Pixel-identical at the
  default root size.
- STYLEGUIDE gains a *Scaling* section (rem only, the px allow-list) and
  `test/style-scale.test.ts` fails the build on a new px literal.

### Security
- Dependency updates for advisories published this week: nodemailer
  10.0.13 (address-parser denial of service, GHSA-prgh-xp8r-p3m5 and
  GHSA-v53p-9fqp-m79j) and undici 8.11.2 (CVE-2026-19534, CVE-2026-84961
  and eight related fixes).

## [1.3.5] - 2026-09-27

### Added
- **Teams presence** (Enterprise). *Show Teams presence* on the Microsoft
  365 sync settings puts a live dot on every synced person's avatar —
  cards, list rows, grouped tiles — and a badge beside the name on their
  profile: Available, Busy, In a meeting, Presenting, Do not disturb,
  Away, Offline, with the detail on hover. Read from Microsoft 365 while
  the page is open (one batched request a minute for the whole page,
  cached briefly on the server), never stored. Needs the
  `Presence.Read.All` application permission; the one-click setup now
  grants it, a hand-made registration adds it under API permissions.
  Off by default.

## [1.3.4] - 2026-09-27

What each person may see, and directories that deliver themselves.

### Added
- **Who sees a field.** Every field — and each of the contact columns
  email, phone and mobile — can be for *everyone signed in* or *admins
  only*. An admin-only value is stripped on the server before it reaches
  the directory, a profile, the people API, an export, a contact card or
  the Columns menu, so a mobile number the whole firm should not have
  never leaves the building. Set per field in its row under Fields, and
  for the contact columns in the new *Contact details* block there.
- **One file per office.** A preset can make a zip with one PDF (or CSV)
  per value of any group-by field — every office its own sheet, each
  titled with the office — from the Export menu (marked *ZIP*) or ad hoc
  with `split=office` on the export route.
- **Who's who.** A preset's layout can be *photo cards*: a grid of two to
  five cards a row, each with the person's 240px photo (or initials),
  name, title and the other columns underneath, in the preset's sections
  and order, with the office blocks still closing the document.
- **Presets that email themselves.** Each preset can go out weekly (on a
  weekday) or monthly (on a day of the month) at a UTC hour, as PDF or
  CSV, to the recipients you list — the same file the button makes, as an
  attachment. A schedule starts from the moment it is saved, so the first
  send is the next slot, not the one that just passed; one instance runs
  it, and the Export page shows when each preset last went out.

### Changed
- The per-user export limit is 30 a minute (was 12): an admin trying
  presets, a zip per office and a who's who in one sitting fits.

## [1.3.3] - 2026-09-27

Who reports to whom.

### Added
- **Reports to.** A built-in people field, one manager per person, with
  *Direct reports* as its other end. On Enterprise it fills itself from
  the identity system — Microsoft's manager relationship
  (`manager.mail`) and Google's manager relation — unless you clear the
  mapping under Fields. Set it by hand on the People page, or import a
  *Reports to* column from a CSV. Both ends show on cards, profiles, the
  list and every export.
- **Org chart.** A fourth view of the directory: the heads of the
  company at the top, each person's reports beneath, three levels open
  and the rest a click away, with a badge for the size of each team.
  Search keeps the matches and the line above each; people not yet in a
  reporting line sit in their own section. A reporting line that loops is
  broken at one person and said so.
- **Team on the profile.** Every profile shows the chain above the person
  (top of the company first), the people alongside them, and their direct
  reports, with *Open in org chart* and a **team page** — everyone below
  them, level by level, exportable as PDF, CSV or contact cards.
- **Directory health** flags reporting lines that loop.

## [1.3.2] - 2026-09-27

### Security
- **Dependency updates.** Next.js 16.2 → 16.3.6 (fixes an unauthenticated
  remote code execution in the image optimisation API, GHSA-2xp9-vwfh-vxw4,
  and CVE-2026-75604), nodemailer 9.0 → 9.1.1 (address-parser denial of
  service and recipient-domain bypasses), sharp 0.35.3 → 0.35.5 (libheif),
  and the js-yaml, nanoid, @xmldom/xmldom, mermaid and DOMPurify advisories
  in the tree. No code changes. The remaining advisory in the tree is a
  moderate one in Tiptap 2 whose fix is the Tiptap 3 major, which will ship
  with an editor upgrade rather than a patch.

## [1.3.1] - 2026-09-27

The directory as something an admin runs, not just fills.

### Added
- **Directory health.** The People page opens with what the data says
  needs a hand: people with no office, title, phone or email; values an
  option list does not know; two people with the same name; people
  references the last sync could not match; a sync that has not run in a
  while; hidden entries; people without a photo. Each finding counts,
  names a few examples, and links to the page that fixes it.
- **Import from CSV.** Paste or upload the export's format, or any
  spreadsheet with a name or email column. CompassDocs reads the columns
  and suggests a target for each, shows what every row would do — add,
  update, unchanged, or a problem it names — and writes nothing until
  you say so. Rows match people by email, then by exact name; a synced
  person takes the manual layer only, and new rows are manual entries.
- **Preview a sync** (Enterprise). *Preview* beside *Sync now* fetches
  from the tenant or the Workspace account and shows who would be added,
  changed (and which fields), removed or adopted — without writing
  anything. A real sync now reports the same breakdown when it finishes.
- **Scheduled syncs with a report** (Enterprise). Each provider can sync
  every hour or every day at an hour you pick; one instance runs it. After
  each scheduled run an email goes to the recipients you set with what
  changed, what could not be matched, and whether the removal brake held
  anything back. Quiet runs are silent unless you ask otherwise.

## [1.3.0] - 2026-09-27

Reaching a person, not just finding them.

### Added
- **Save contact.** Every profile has a contact card (.vcf) — name, title,
  company and department, work and mobile numbers as typed, email, the
  office's address, main line and fax from its profile, a link to the
  profile, the assistant and card fields as notes, and the photo — and a
  **QR code** a phone camera scans to add the person with no app and no
  account. The Export menu adds **Contacts (VCF)** for everyone on screen,
  and a preset can be exported as one; each office's address rides on its
  people.
- **Teams and Outlook.** People synced from Microsoft 365 get *Chat in
  Teams* and *Schedule a meeting* on their profile and card.
- **Bigger photos.** The sync now stores a 240px copy beside the 48px
  thumbnail; the profile page shows it, the contact card carries it, lists
  stay light. Admins can **upload a photo** for anyone on the People page
  (cropped square, both sizes made on the server); a provider's photo
  replaces it on the next sync.
- **Date fields.** A field can be a *Date* (ISO, "5/1/2020", "May 1, 2020"
  and Graph's `employeeHireDate` all read; shown as "May 1, 2020"; sorts
  chronologically). A date field can mean *the start date* — profiles show
  "Since May 2020 · 6 years", the directory opens with **Started this
  month** and **Anniversaries** — or *a birthday*, for **Birthdays this
  month**. All three strips appear only when there is someone to show.
- **What the records hold.** The mapping editor lists every property the
  stored records actually contain, with how many people carry a value and a
  sample; click one to map it. Suggestions add `employeeHireDate`.
- "No office / No department" sections on the Groups view link admins
  straight to the people missing the value.

## [1.2.8] - 2026-09-25

### Changed
- **Office blocks stand side by side** at the end of the PDF — one to four
  to a row, chosen per preset (two by default); a lone full-width block
  lays its fields two abreast, narrower ones stack them. A row of blocks
  moves whole to the next page when it does not fit. The **Export** menu on
  the Directory page has an *Office information* switch for "what I see"
  exports; each preset keeps its own.

## [1.2.7] - 2026-09-25

### Added
- **Three-column PDF layout**, beside the two-column one — for a name-and-
  extension list on landscape paper, or any table narrow enough to stand
  three abreast.

## [1.2.6] - 2026-09-25

### Fixed
- **Assistants named by display name now link.** A people-field value only
  resolved when it was an email or an Entra object id; a tenant whose
  custom attribute holds "Dana Ruiz", "Ruiz, Dana", a sign-in name, a mail
  nickname or SAM account name, a distinguished name
  (`CN=Dana Ruiz,OU=…`) or "Dana Ruiz <dana@firm.com>" saw the mapping
  preview fill and the sync report nearly every one unresolved, with no
  links on the directory or the PDF. All of those forms resolve now,
  against the synced records and against people typed in by hand; a name
  two people share resolves to nobody and the sync report says so
  ("(2 people share this name)") rather than guessing.

## [1.2.5] - 2026-09-25

### Added
- **Two-column PDF layout.** A preset can lay the table out in two columns
  side by side, so a short table — name and extension — fills the sheet
  instead of running down the left of an empty page. Rows are dealt into
  columns of a known height for the paper, orientation and density; a
  section header never sits alone at the foot of a column; values are cut
  to one line. The office blocks still close the last page.
- **Alternate rows shaded** on the PDF (on by default for every preset, with
  a switch), so the eye keeps its line across a wide page.
- **"Then by" sort.** A second sort key breaks ties in the first — Office,
  then Title — each with its own direction; the name always breaks the
  final tie. The sort menus group keys as Built-in / Fields / Links, so a
  synced custom field is as easy to pick as Name; a field with options
  sorts in the admin's order.

## [1.2.4] - 2026-09-25

### Added
- **Office profiles.** `Settings → Directory → Offices` describes each
  office beyond the people in it — address, main phone, fax, hours, parking,
  shared spaces by default, and any field an admin adds (multi-line or not,
  in the order they print). Offices come from the Office field's options
  and from the values people carry; one nobody is in yet can be added by
  hand. A **PDF export closes with a block for every office that appears in
  it** — the Phoenix sheet carries the Phoenix details, a firm-wide list
  carries every office — placed after the last row; a block that does not
  fit on the last page moves whole to the next. Each preset has an *Office
  information* switch (on by default), and "what I see" exports honour it.

### Changed
- **Directory settings are pages now**: People, Fields, Offices, Export and
  Sync each have a route under Settings → Directory with a tab row under the
  section header, instead of one long page with a save button in every card.
  Each page keeps one primary action; the Offices page saves fields and
  values together. Bookmarks to `/admin/directory` still open People. The
  settings rail stays lit for every page of the section.
- The Style Guide now says when a settings section should split into pages
  and where a card's primary action sits.

## [1.2.3] - 2026-09-25

### Added
- **Manager from Entra ID.** A mapping that reads `manager.*` (`manager.mail`,
  `manager.userPrincipalName`, `manager.displayName`) now works: the
  enterprise sync expands the manager relationship, which Graph never returns
  from a plain property list. A people field mapped to `manager.mail` gives a
  "Reports to" link, or the other way round with the direction set to "the
  people this person is … to".
- **Typed picks in a path.** `relations[assistant].value`,
  `phones[work].value` — a bracketed word other than `primary` keeps the
  array elements whose `type` matches, which is how Google Workspace stores
  relations, phones, emails and addresses.

### Changed
- The mapping editor for a people field says up front that Entra ID has no
  assistant attribute and lists where a tenant keeps one (Exchange custom
  attributes 1–15, a directory extension, the manager relationship); the
  suggestions for a people field are those, not the text-field properties.

## [1.2.2] - 2026-09-25

### Fixed
- **"Not mapped" did not stick.** Saving a directory field's mapping as
  *Not mapped (manual only)* cleared the new mapping but left the legacy
  path column behind, and the field read that column back — so the property
  returned on the next load. For fields mapped before 1.2 the editor also
  opened on *Not mapped* while the row showed the mapping. The legacy column
  now follows the mapping on every save, and a legacy-only mapping is read as
  the one mapping it is.

## [1.2.1] - 2026-09-25

### Fixed
- **Upgrading to 1.2.0 failed at boot on any workspace with provider-mapped
  custom fields** (`column "k" does not exist`). The migration that moves a
  sync's values out of the manual layer read `jsonb_each` with the wrong
  column names; it only ran when a field had a Graph or Google mapping, which
  the release verification database did not have. The statement is fixed, the
  migration resumes from where it stopped (the steps before it were recorded
  as done and are not repeated), and nothing written by 1.2.0 needs undoing.
  Workspaces without mapped fields were never affected.

## [1.2.0] - 2026-09-25

The directory becomes something you configure rather than something you
work around: every field is a row in a registry, every value can be mapped
in from your identity system, and every view — including the PDF — reads the
same configuration.

### Added
- **The directory registry.** `Settings → Directory → Directory fields` now
  lists every attribute the directory shows, built-in columns included. A
  field has a **kind** (text, choice, or people), optional **options** — an
  ordered list of values with labels and aliases — and a **mapping** per
  connected provider. Options are what give the directory an order: the
  Groups view sections and the sort inside them follow the option order, so
  "Attorneys, then Admin, IT, Accounting, Records" is a list an admin drags
  into shape, not the alphabet. Labels turn a code into a name (`PHX1` shows
  as "PHX1 – Phoenix"); aliases fold raw values into one option
  (`*Attorney*`, `Partner`, `Of Counsel` → Attorney) without anyone editing
  Entra. A **"Values seen in data"** harvester lists what the field actually
  holds, with counts, and flags what matches no option.

- **A mapping engine, with preview.** A mapping is no longer one property
  name. It can read a property (dotted paths, array indexes, Google's
  `[primary]` entries), **compose** several (`{officeLocation} – {city}`),
  **extract** with a pattern (`x(\d{2,5})$` over the phone numbers),
  fall through a list of **fallbacks**, derive **initials** or the local part
  of an email, or read **group membership** — each provider group a person is
  in contributes a value. Every mapping can be **previewed against the stored
  records** before it is saved ("fills 84 of 96 — 3 would be empty", with
  samples), and saving re-applies it to everyone immediately, with no resync.
  The sync now keeps each person's raw provider record for exactly this.

- **Two layers per person.** What a sync produced (`synced`) and what an admin
  typed (`custom`) are stored separately; the admin's value wins per key, and
  clearing it — "use synced value" — reveals the provider's again. Admins can
  now open the editor for synced people: name, title and contact details stay
  read-only (they belong to the provider), everything else is theirs and
  survives every sync. This also fixes a bug where a value cleared in Entra
  never cleared here.

- **Assistants, properly.** The single assistant link is now a many-to-many
  relation — one legal assistant supporting five attorneys is five links, an
  attorney with a primary and a backup is two — shown from **both ends**:
  "Assistant: Dana Ruiz" on the attorney, "Assists: Ortiz, Chen, Diaz" on
  Dana. Both appear on cards, in the list (two columns), on profiles, in
  exports and in search. Any field of kind *people* works this way, so a
  "Supervising attorney" or "Backup assistant" field costs nothing extra.
  From Entra, a people field maps to an attribute holding emails, sign-in
  names or object ids (Graph has no assistant property), on either end — an
  admin says whether the value on a person names *their* assistants or the
  people *they* assist. Unresolved references are reported on the sync panel
  and retried each run.

- **Group by anything.** The Departments tab is now **Groups**: sections by
  any field an admin marks *group by* — department, title, office, a
  practice-group field — in option order, with an "attorneys first" order
  inside each section when Title has options, and each attorney's assistants
  named on their tile. Cards can be sectioned the same way. A filter menu
  offers the grouped field's values.

- **Pins.** Admins pin people to the top of every view (reception, IT, the
  records desk), in an order they set; each person can also star their own.

- **PDF and CSV export.** The Print button is now **Export**: server-rendered
  PDFs from admin-defined **presets** — paper size (Letter, A4, Legal),
  orientation, density, workspace logo, title and subtitle, columns and
  order, sections by any group-by field, sort, a filter (one office's sheet),
  photo thumbnails, a key-contacts section, a footer with the printed date,
  "Page X of Y" and a confidentiality line, and a file name — plus **"What I
  see"**, which exports exactly the people, columns and grouping on screen,
  as PDF or CSV. The old print-columns setting migrates into the default
  preset. Browser print remains as a fallback.

- **Admin defaults for the on-screen list**: the default columns (Title is no
  longer in the shipped default — it took the room contact details need) and
  the field the Groups view opens on. The column menu shows how many people
  have a value for each column, so a column that would be blank all the way
  down says so first.

- **A new hire typed in by hand is adopted by the sync** that later matches
  their email — the same row, now owned by the provider — so links, pins and
  manual values survive the first sync, and a community workspace that
  licenses the sync does not end up with everyone twice.

### Changed
- **Chips are neutral by default and show the option's label**, never a raw
  code. Fields that were tag-style before keep the accent colour; new ones opt
  in, and an option can carry its own colour. A "Notary" field holding an
  office code no longer renders as a red box saying `PHX1`.
- Choosing a view no longer inherits the sort last clicked in the list — the
  grouped views used to silently reorder by whatever column was last sorted.
- Built-in field keys are reserved; an existing custom field keyed like one
  is renamed (`department` → `department_custom`) at boot, with its values.

### For the enterprise overlay
- The sync may now hand core each person's raw provider record (`record`)
  and let core apply the mappings; the previous `custom` path still works.
  Core publishes the properties and group ids the current mappings need.

## [1.1.1] - 2026-09-25

### Fixed
- **Fresh installs of 1.1.0 could not start.** The `image_upload_tickets` table
  added in 1.1.0 was declared in the schema before the `users` and `documents`
  tables it references. Every existing database already had both, so upgrades
  were unaffected and the release verification — run against a long-lived
  database — passed; a brand-new database failed at boot with
  `relation "users" does not exist`. The table is now declared after its
  dependencies, and the schema is verified against an empty database.

## [1.1.0] - 2026-08-03

### Added
- **The MCP connector can actually add images now.** `add_image` accepted one
  thing — the whole file base64-encoded inside a tool argument — and that fails
  two independent ways. Base64 inflates by a third, so a 300 KB screenshot is
  ~400,000 characters in one argument, well past the caps clients put on tool
  input (a 10,000-character cap allows 7.3 KB, which is a favicon). And a
  screenshot pasted into a conversation reaches the assistant as *vision* input:
  there are no bytes for it to re-emit, at any size. That second one is the
  commonest request there is, which is why the failures looked arbitrary —
  sometimes a refusal, sometimes plausible-looking base64 that failed the type
  sniff.

  Three more ways in, all server-side, all through the same validator:

  | | when to use it |
  | --- | --- |
  | `source_url` | the image has a public address — the server fetches it, so the bytes never touch the conversation and size stops mattering |
  | `from_attachment_id` | reuse an image already in the workspace (copied, not shared, so deleting the original can't blank the copy) |
  | `request_upload` | the picture only exists as something a person can see — returns a link they drop the file into |
  | `data` | still there, still base64, still only sensible for small files |

- **`insert`.** `add_image` can place the image in the body in the same call
  (`"append"`, `"top"`, or `"none"` to keep the old behaviour of returning just
  the snippet). Uploading and placing used to be two calls, and the second one
  got skipped — or done as a whole-body rewrite that clobbered a concurrent
  edit. `insert` appends or prepends and touches nothing else.

- **Image drop links (`/upload/<token>`).** `request_upload` returns a link the
  assistant hands to a person; they drag, paste, or choose a file and it is
  attached and placed automatically. The page needs no login on purpose — the
  screenshot is often on a different device from the session that asked for it.
  What keeps it narrow: 24 random bytes, one document, one hour, one use (the
  claim is an atomic `UPDATE`), image bytes only, rate-limited per IP, and the
  upload is attributed and audited as the person who minted it.

### Changed
- The connector's tool descriptions and server instructions now steer toward
  `source_url` and `request_upload` rather than base64, and the "no image given"
  error says which of the four to use for a picture that only exists in the
  conversation.

## [1.0.3] - 2026-08-03

### Changed
- **The reading measure now scales with the page-width setting.** Paragraphs and
  bullet lists were capped at one width whatever you picked, so on a wide
  monitor at **Full** the text used about 40% of the column while tables and
  callouts beside it spanned all of it — the width control visibly did nothing
  to the part you were actually reading.

  Choosing a wider page is a request for density, so the measure widens too:

  | Setting | Text | ≈ characters per line |
  | --- | --- | --- |
  | Normal | fills the column | ~71 |
  | Wide | 75ch | ~98 |
  | Full | 90ch | ~117 |

  It stays bounded rather than uncapped on purpose. Letting text fill the column
  outright is ~190 characters per line on a 2000px window — far past the point
  where lines become hard to track, and the problem the measure was added to
  solve in 0.88.

  The share page and the public document page are unchanged at ~78 characters:
  they have no width preference to read, and legibility is the right default for
  an anonymous reader.

## [1.0.2] - 2026-08-03

### Fixed
- **The rest of the document blocks follow the page width.** 1.0.1 freed tables,
  fenced code and diagrams from the reading measure but missed five block types,
  so a page could render visibly ragged — a callout at the measure sitting
  directly above a table spanning the column, an accordion half the width of the
  code block above it.

  Callouts, the accordion, tabs, the decision tree, video and embeds now follow
  the content column like everything else that is a panel or a piece of media.
  Body text is unchanged.

  Containers mattered most: a table inside a tab or an accordion was capped by
  its narrow parent as well as by its own width, so the same table rendered at
  roughly half the size inside a tab as outside one.

## [1.0.1] - 2026-08-03

### Fixed
- **The page width setting now changes the document you're reading.** The
  reading measure introduced in 0.88 capped the whole prose container rather
  than the text inside it, which had two consequences. **Wide and Full rendered
  the document body identically** — both hit the same ceiling, so choosing Full
  moved nothing you were looking at. And anything wide by nature was squeezed
  into that same column: a ten-column table or a long command line scrolled
  sideways inside a narrow strip while the rest of the page sat empty beside it.

  The measure now applies to the text, which is what it was for. Tables, fenced
  code and rendered diagrams use the full column instead, so on a wide screen a
  table that used to hide four columns behind a horizontal scroll simply fits.
  Body text is unchanged at every setting — it was already at the measure and
  stays there.

  Nothing was ever unreachable: the hidden columns scrolled, they just gave no
  sign they were there.

- `tsc --noEmit` was failing on a type error in the 1.0.0 authorization test
  (`spacesWith` returns `"all" | number[]`, and the test called `.sort()` on the
  union). The test passed at runtime and the app build was unaffected, since
  the build doesn't typecheck `test/`.

## [1.0.0] - 2026-08-03

The role ladder is gone. Everything CompassDocs decides about access is now a
permission, held by a role, assigned to a person or a group — optionally on a
single space.

### Changed
- **Seeing drafts and publishing without review are permissions.** These were
  the last two questions still answered by the four-rung ladder, and they were
  asked at about thirty-five places: search, the space list, the nested page
  tree, the command palette's recent documents, relation and backlink pickers,
  the Outlook add-in, the MCP connector, and the document page itself. None of
  them consulted the permission model, so a custom role holding **Read drafts**
  saw no drafts anywhere, and one holding **Publish document** still had its
  work queued for review. Both now do exactly what they say.

  Where the page or endpoint knows which space it is working in, the grant is
  checked against that space — so a role granted on one space reveals drafts
  there and nowhere else.

  **If you use custom roles, this widens what they can do** — to what the role
  already said. Nobody gains access they were not granted. Workspaces using
  only the four built-in roles see no change: the built-in roles hold exactly
  the permissions their rung used to imply.

- **Notifications and rosters follow permissions too.** Six queries decided who
  to notify, who is expected to acknowledge a policy, and who can be reached
  for review by checking `role = 'admin'` directly in SQL. Somebody holding
  "Read every space" through a custom role could open a private space and still
  be left out of its notifications, with no permission check anywhere that
  would have shown it. The weekly digest had the same gap and covered only
  public spaces for them. Review notifications can now also be held per space,
  so a reviewer scoped to one space is finally told about it.

- **The last-admin guard asks the right question.** Demoting, disabling or
  deleting a user was blocked by counting accounts with the `admin` rung. In a
  workspace that has moved to custom roles that is the wrong count: five people
  could hold "Change user roles" and the last legacy admin still could not be
  demoted. The guard now asks whether anyone would be left who can restore
  access — the same check every role edit and revocation has used since 0.94.

- **Per-space editors can be anyone.** The Spaces admin screen only offered
  accounts at editor rung or above as per-space editors. That was right while a
  per-space grant merely unlocked rights the rung already carried; it now
  prevents the thing the grant exists for. Any active account can be granted
  authoring in a single space without being promoted anywhere else.

### Removed
- **The three legacy per-space grant tables** (`space_groups`, `space_editors`,
  `space_editor_groups`). 0.99 copied them into role assignments and stopped
  reading them; 1.0 deletes them. The copy runs once more at boot before the
  drop, so nothing is lost even if a grant was written after the 0.99
  migration recorded itself as done, and the drop refuses to proceed at all if
  the roles the grants move into are missing.

  **This is a one-way door.** A workspace that starts 1.0 and then rolls back
  to 0.98 or earlier loses its per-space grants, because the tables they lived
  in no longer exist. Take a backup before upgrading, as always — and if you
  want to verify the migration first, run `tools/verify-rbac-migration.sql`
  *before* the upgrade, while the original rows are still there to compare
  against.

### Notes
- The `COMPASSDOCS_AUTHZ_LEGACY=1` break-glass remains, and now restores the
  pre-1.0 behaviour at every one of the newly ported sites as well. It is there
  so a workspace can recover from a bad role edit without database surgery or
  an image rollback.
- Roles → Health shows which route and permission pairs the two models disagree
  about. Before 1.0 that was a porting scoreboard; now that nothing else
  consults the ladder, a pair that starts differing without a role edit behind
  it is worth reporting.

## [0.99.1] - 2026-08-03

### Fixed
- **Custom roles now work over the public REST API.** Every `/api/v1` endpoint
  checked the old four-rung role ladder and consulted no permission at all, so
  a custom role that worked perfectly in the app was ignored by the API: a
  viewer granted "Create document" could create one through the web app and got
  `403 Creating documents needs the editor role` through `POST
  /api/v1/documents`. The API now asks the same question the rest of the app
  asks — and asks it per space, so a role granted on one space authorises work
  there and nowhere else.

  Token scopes are unchanged and still apply independently: a read-only token
  stays read-only however privileged its owner becomes.

  **If you use custom roles, this widens what your API tokens can do** — to
  exactly what the role already allowed everywhere else. Nobody gains access
  they weren't already granted; the API stops ignoring the grant. Workspaces
  using only the four built-in roles see no change.

## [0.99.0] - 2026-08-03

### Changed
- **Per-space access is role assignments, all the way down.** Space membership
  and per-space edit rights were the last things still living in their own
  tables (`space_groups`, `space_editors`, `space_editor_groups`) — read
  alongside role assignments since 0.95, but never actually replaced by them.
  They are now assignments of two seeded roles, **Space member** and **Space
  author**, scoped to the space you grant them on. Existing grants migrate
  automatically at first boot; the Spaces admin screen works exactly as before.
  The difference is that a per-space grant now shows up in the roles console,
  the effective-permission explainer, and the audit trail like every other
  grant, instead of being invisible to all three.

  The old tables are left in place, unread, so a workspace can still roll back
  to 0.98. A later release removes them.

### Added
- An integration test suite (`npm run test:integration`) covering the directory
  removal brake against a real PostgreSQL — including the case 0.98.1 fixed,
  where re-running a sync could never clear a tripped brake. It runs in CI
  ahead of the end-to-end suite.

## [0.98.2] - 2026-08-02

### Changed
- The two directory panels now use the shared notice classes rather than
  hand-written colors. No visible change — both already carried their dark
  variants — but the style guide keeps notice color in one place precisely so
  the next person to touch these doesn't have to remember to.

## [0.98.1] - 2026-08-02

### Fixed
- **A directory that legitimately shrank could never finish syncing.** The
  removal brake — which stops a sync from deleting more than half the people it
  owns, so a broken credential can't empty your directory — compares what just
  arrived against what is currently stored. That means it cannot tell a broken
  sync from a deliberately smaller one, and re-running changed nothing: a team
  that narrowed its group filter, or really did lose that many people, tripped
  the same brake on every subsequent sync, forever. The panel now says what was
  held back and offers **Sync and remove the N** to allow it once, after a
  confirmation naming the count. Normal syncs are still braked; nothing turns
  the guard off implicitly.
- **A blocked Microsoft 365 sync said nothing at all.** The Microsoft path
  discarded the brake's report and returned only a count, so a tenant whose
  sync had quietly stopped removing departed staff saw a plain success on every
  screen. It now surfaces the same warning and the same override as Google.

## [0.98.0] - 2026-08-02

### Added
- **Google Workspace directory sync works end to end** (Enterprise). Connect a
  service account, test the connection, and pull people and groups — alongside
  Microsoft 365 if you run both. Each provider owns the people it synced, so
  connecting one never removes the other's. Settings → Directory now has a
  Google panel with a connection test, a sync button, group import, and the
  client ID and scopes to paste into Google's delegation screen.

### Changed
- **Section access has moved into Roles & permissions.** Announcements,
  Compliance, and Training have been backed by real roles since 0.94, so the
  separate page was a second view of the same thing — and a partial one: it
  could never show someone who reached a section through a custom role. The
  delegation shortcut now lives on the Assignments tab, where the full picture
  is. The old link redirects, and the API behind it still works.

## [0.97.0] - 2026-08-02

### Added
- **Google Workspace can now be configured.** Settings → Directory takes a
  service-account key and the administrator to impersonate, and tells you the
  exact scopes to authorise and the client ID to paste into Google's
  domain-wide delegation screen. A malformed key is rejected when you paste it
  rather than failing at the next sync with an error that points elsewhere.
- **Single sign-on has a vendor choice.** Picking Google sets the right sign-in
  authority for you; before this it meant knowing to paste a URL into an
  "Advanced" field. Existing setups are untouched and stay on Microsoft.
- **Directory fields can map from both providers.** Each custom field holds a
  Microsoft attribute path and a Google one, so a workspace connected to both
  populates the same field from either.

### Fixed
- **Users & roles showed only part of the picture.** Someone holding a custom
  role — running the launchpad, or the audit log — appeared as a plain
  "Viewer", so the obvious page for auditing access gave an incomplete answer.
  Every role a person holds is now listed beside their role, with the number of
  spaces where a grant is scoped to one.

## [0.96.0] - 2026-08-02

### Added
- **Groundwork for Google Workspace alongside Microsoft.** CompassDocs can now
  hold two corporate directories at once without them fighting: each owns its
  own people and groups, has its own attribute mapping, and can be synced
  independently. Sign-in gains a vendor choice, so Google no longer has to be
  configured through an "Advanced" override field.
- **A brake on directory removals.** If a sync returns far fewer people than the
  directory currently holds — a bad credential, a filter that stopped matching —
  the removals are skipped, the updates still apply, and the reason is logged.
  A misconfiguration can no longer empty your directory.

### Fixed
- SCIM provisioning recorded every pushed user under the same generic provider,
  so users from two different directories could be matched to each other.
- The external-id lookup documented itself as case-insensitive while doing an
  exact match. It is case-insensitive now, and can be scoped to one directory.
- Group identifiers were required to be unique across all directories rather
  than within one, which would have made the same team syncable from only one.

## [0.95.0] - 2026-08-02

### Added
- **Roles can be granted for a single space, and it now means something.**
  Assignments have carried a space since custom roles arrived, but nothing
  consulted it. Grant a role "in Engineering only" and it unlocks Engineering
  and nothing else — including read access to a private space, which previously
  could only come from a group.

### Changed
- **The last two hard-coded administrator bypasses are permissions.** Seeing
  every space and authoring in every space are now `space.read_all` and
  `space.author_all`, held by the Administrator preset. Administrators are
  unaffected; the difference is that these are grants a workspace can move,
  audit, and see explained, instead of constants buried in a module.

  Everything here is additive — no existing access changes, and per-space
  grants sit alongside the group and per-space edit rights you already have.

## [0.94.0] - 2026-08-02

### Changed
- **Section access and the newsletter are role grants now.** Delegating
  Announcements, Compliance, or Training used to be stored separately from
  everything else, as did who can write and approve the newsletter. Both are
  ordinary roles today, so the same grant can go to a group, be explained in
  Roles & permissions, and be revoked in one place. The settings pages work
  exactly as before — the storage moved underneath them, and existing grants
  were carried over on first start.
- **Training team leads.** Leading a group still opens the team view on its
  own. It can now also be granted as a permission, which closes the one check
  in CompassDocs an administrator could not reach at all.

### Fixed
- A change to someone's role could have silently revoked their section
  delegation or newsletter access. Caught before release; the two are now kept
  properly separate.
- The "does everyone have a role" health check counted delegated grants as
  ladder mismatches, reporting problems that weren't.

## [0.93.0] - 2026-08-02

### Added
- **Custom roles are here.** Settings → **Roles & permissions** lets you build
  a role out of any of the ~200 things CompassDocs can do, and grant it to a
  person or a group — for the whole workspace, or for a single space. A group
  grant follows the group, so people joining or leaving pick up and lose the
  role without anyone revisiting the page.

  This is what the last two releases were building toward: **permissions now
  decide access**, not the four fixed roles. Someone can run the launchpad, or
  the audit log, or backups, without being made an administrator.

- **A permission matrix that's usable.** Permissions are grouped by what they
  act on, each group collapses, and a search box filters across names, keys,
  and descriptions at once, with select-all per group.

- **"Why can this person do that?"** The **Explain access** tab lists
  everything someone effectively holds and which role — and which group — gave
  it to them.

- **Health checks for the model itself.** One tab answers the three questions
  worth asking: can anyone still restore other people's access, does the new
  model still agree with the old role ladder, and does everyone have a role.

### Changed
- **The settings console is no longer all-or-nothing.** Each section now has
  its own permission, so a delegated role sees exactly the sections it can use
  and the navigation shows only those. Previously the whole console required
  the administrator role even for a section you'd been given.
- Your four existing roles are unchanged and keep working exactly as before —
  they are now presets you can duplicate and modify. The presets themselves
  stay read-only so that upgrades adding new permissions keep granting them.

### Security
- Any change that would leave **nobody** able to manage users — editing a role,
  deleting one, revoking a grant — is applied, checked, and rolled back with an
  explanation. The workspace cannot be locked out of itself.
- `COMPASSDOCS_AUTHZ_LEGACY=1` restores the previous role-based enforcement at
  startup if a workspace needs to fall back. The console shows a banner while
  it is set.

## [0.92.0] - 2026-08-02

### Added
- **Every part of the app now knows which permission it requires.** Work
  continues on custom roles: all 166 places the API checks whether you're
  allowed to do something have been labelled with the specific permission
  they're protecting — "create a group", "restore a backup", "revoke a
  share link" — rather than just a role name. Administrators can see the
  running comparison between the old role check and the new permission
  check under the API; it currently reports **189 agreements and no
  disagreements**.

  **Nothing about your access changes in this release.** The old check is
  still the one that decides. The new one runs alongside it purely so any
  difference shows up before it can affect anyone, and the switch happens
  in a later release once that comparison stays clean.

## [0.91.0] - 2026-08-02

### Added
- **Groundwork for custom roles.** CompassDocs is moving from four fixed
  roles to real role-based access control, where a role is a named set of
  permissions you can create and edit, and can be granted for the whole
  workspace or for a single space. This release installs the machinery —
  the permission catalogue, the roles themselves, and who holds them — but
  **nothing about your access changes yet**. Viewer, Editor, Approver and
  Administrator are now ordinary roles holding exactly the permissions they
  always implied, and everyone keeps the role they had. The screens for
  creating and assigning roles arrive in a later release.
- Administrators get three read-only views under the API to inspect the
  new data: the role list, a cross-check that every account's role came
  across intact, and — most usefully — **who could still restore everyone
  else's access** if something went wrong.

### Changed
- The protection that stops you removing the last administrator no longer
  counts people with the "admin" role, because with custom roles that
  wouldn't mean anything. It now asks the question that actually matters:
  is there still at least one active person who can manage other people's
  roles? Demoting, disabling and deleting are all checked against it.

## [0.90.0] - 2026-08-02

### Changed
- **Authoring in a space now requires being able to see it.** The internal
  check for "may this person write here?" trusted its callers to have
  already confirmed the space was visible to them. That assumption was
  wrong twice — it's what made 0.89.1 possible — so the check now confirms
  visibility itself. The workspace-wide "editors may edit any space they
  can see" option is unchanged and still on by default; it was only ever
  meant to widen writing across spaces you can already see, and now it
  can't do more than that.

### Fixed
- Internal groundwork for the permissions rewrite: the value that carries
  "which spaces may this request see" can no longer be constructed by hand
  or accidentally left out of a database query. Seventeen queries could
  previously be called without it and would then return results from every
  space; that only ever happened on admin-only screens, where it was
  correct, but it was one typo away from not being. Those screens now say
  so explicitly, and three places that build their own view of the
  workspace — the public site, the Slack/Teams integration, and analytics —
  now go through named, reviewable entry points.

  No behaviour changes for anyone who could already see what they were
  looking at.

## [0.89.1] - 2026-08-02

### Security
- **An editor could publish a document out of a private space they had no
  access to.** Creating a share link checked that you may *edit* the space
  but never that you may *see* it — and because the default "editors may
  edit any space they can see" setting makes the edit check pass for every
  editor, any editor could mint an anonymous `/share/…` link for any
  document in any private space, then read it (and its attachments) with no
  account at all. Restoring a document from the Trash had the same missing
  check, letting an editor pull documents back into a space they cannot see.
  Both now verify space visibility first, as the equivalent move and review
  routes already did.

  Affects every release since share links shipped in 0.57.0. Exploiting it
  required an account with the Editor role or higher. Workspaces with no
  private spaces are unaffected; so are workspaces that turned share links
  off. Existing share links are unchanged — review them under each
  document's Share menu if you want to be certain none were created this
  way.

## [0.89.0] - 2026-08-02

### Fixed
- **Dark mode had white slabs everywhere.** About fifty tinted panels were
  written for light mode only and rendered as cream rectangles punched into
  dark pages — including the most important message on Domain & HTTPS.
  Several places had the opposite bug and were genuinely unreadable: the
  command palette's own input text, the new-document template picker's
  heading, and the header of every code block.
- **Empty pages looked like different products.** Sixteen pages that can be
  empty used eleven different treatments. They're now one, and they tell
  you how to fill them — an empty Links page offers "Add links" instead of
  only describing where links would go.
- **The workspace date and time settings now apply everywhere.** Roughly
  half the app ignored them, so the audit log could read "2026-08-02, 03:58"
  while the account security page two clicks away read "08/02/2026, 3:58 AM"
  for a comparable event. The per-user timezone was dead on those surfaces
  too.
- **Dates could be a day out.** Several pages formatted timestamps inside
  the database, in the server's timezone, so a document touched near
  midnight showed the wrong day to anyone in a different zone. The weekly
  digest email had the same bug and ignored each recipient's format.
- The audit log honoured the workspace date format but silently ignored the
  per-user preference.

## [0.88.0] - 2026-08-02

### Added
- **The sidebar now shows you where you are.** The main navigation was the
  only one in the app that never highlighted the current page — settings,
  account and the space tree all did. It does now, in both the wide and the
  icon-only rail.
- **Documents have a readable line length.** Body text ran to 98 characters
  per line at the default width and 187 on a wide monitor, well past the
  comfortable range. Prose is now capped at a readable column — around 64
  to 70 characters — while the title, notices, toolbar and side panel keep
  using the full width you chose. Body text is also a point larger.

### Fixed
- **The mobile navigation was unusable with a screen reader.** On a phone
  the rail is always collapsed, so the entire primary navigation was
  unlabelled icons; spaces announced as the name of their emoji. Everything
  is now named, and the phone controls are proper 44px tap targets.
- **The mobile navigation drawer wasn't a real dialog.** It ignored Escape,
  left the page behind it scrollable and focusable, and in dark mode washed
  the page white instead of dimming it.
- **Escape now closes only the top layer.** The overlay ordering added in
  0.86.0 was never actually wired up, so each overlay handled Escape itself
  — with a palette open over the navigation drawer, one press could close
  both.
- **Controls that only worked with a mouse.** Stop tracking a service,
  unlink a related document and reorder sub-pages were invisible on phones
  and tablets — not merely awkward, but permanently hidden — and drew their
  focus ring on an invisible box when tabbed to. The directory's sortable
  columns weren't operable by keyboard at all.
- Unnamed form controls got accessible names, including each row's role
  selector in Users, which previously announced thirty identical anonymous
  dropdowns with no indication of whose role was about to change.
- The table of contents now remembers whether you opened it, and stops
  listing the document's own title as its first entry.

## [0.87.0] - 2026-08-02

### Fixed
- **The editor no longer discards unsaved work.** Previously you could type a
  paragraph, press Ctrl+S out of habit (which did nothing), click something
  in the sidebar, and the work was gone with no warning. Now Ctrl/Cmd+S
  saves, and an editor with unsaved changes asks before letting them go — on
  reload, on tab close, on Cancel, and on that sidebar click. A document you
  haven't touched never nags you.
- **Save no longer scrolls out of reach.** The Save button now rides along
  with you down a long document, the way the formatting toolbar already did.
- **Content you couldn't get to.** Below roughly 1180px the user list silently
  dropped its Status and Actions columns, so Reset password, Disable and
  Delete were unreachable rather than merely awkward; on a phone the buttons
  to create a document in a space, and to edit or trash one, sat off the edge
  of the screen entirely. Board view gave document titles as little as three
  characters of room while leaving a quarter of the row empty, the directory
  clipped every card on a phone, and the analytics tables handed most of
  their width to single-digit columns.
- **Real not-found and error pages.** A link to a deleted document used to
  eject you to a stock browser-style 404 with no way back — and a white slab
  in dark mode. You now get a proper page inside the app that explains the
  likely cause and offers a way onward.
- **Failures that said nothing now speak.** Twelve actions that either popped
  an OS dialog or failed silently — including revoking a share link, which
  could fail while still showing the live link — now show the server's actual
  explanation. Account settings never had a toast host mounted at all, so its
  confirmations went nowhere.
- The dashboard's search box still hard-coded a ⌘K hint, showing the wrong
  key on Windows and Linux next to a sidebar that showed the right one.
- Account settings ignored the Normal/Wide/Full page-width preference — on
  the very page that offers it.

## [0.86.0] - 2026-08-02

### Added
- **Command palette.** Press **⌘K** (**Ctrl+K** on Windows and Linux) from
  anywhere to open a search overlay that floats in front of whatever you're
  looking at — it never navigates you away. It searches documents, people,
  spaces, every navigation destination, and actions, all in one list, with
  the documents you opened recently offered before you type a thing.
- **People search.** `@` opens a dedicated people mode over the directory,
  matching on name, email, job title, and department, with photos.
- **Keyboard shortcuts.** `/` search · `@` people · `>` actions · `#` spaces
  · `?` the full shortcut sheet · `c` new document · and `g` then a letter
  to jump anywhere in the left-hand navigation (`g h` dashboard, `g p`
  people, `g t` training…). Shortcuts you have no access to aren't bound.
  Press `?` any time for the list, which names the right modifier for your
  platform.
- Shortcuts never fire while you're typing — in the editor, an input, or
  with another dialog open — and the mode keys work on European keyboard
  layouts where they're typed with AltGr.

### Fixed
- ⌘K was advertised on the dashboard but did nothing when the sidebar was
  collapsed or on a phone, because the shortcut lived inside the sidebar's
  search box. The palette is now mounted app-wide, and the sidebar's search
  affordance works in both the wide and the icon-only rail.
- `/api/search` no longer returns a server error for a negative `limit`, and
  is now rate limited like the other search endpoints.
- Closing a zoomed image while taking a training deck no longer throws you
  out of the deck — an open overlay now owns the Escape key.
- The document-link and @mention pickers had unreadable highlighted rows in
  dark mode.

## [0.85.1] - 2026-08-01

### Fixed
- **Settings pages ignored the page-width preference.** 0.85.0's readable
  column pinned settings content to a fixed width inside the page
  container, so Normal / Wide / Full had no effect on most settings pages
  (the few table-heavy ones still responded, which made it look
  inconsistent). Settings now follow the account preference like every
  other page.
- Single sign-on, the team-lead training view, the training player, the
  training certificate, and the new-document template picker had the same
  problem from earlier releases — all now honor the preference. Printed
  certificates are unchanged: the certificate itself keeps its fixed
  width, only the page around it widens.

## [0.85.0] - 2026-08-01

### Added
- **Settings console, phase 2.** Building on 0.84's structure:
  - **Shared form controls.** Every settings form now uses one set of
    primitives — labeled fields with help text and error states, selects,
    textareas, and proper toggle switches for boolean options — so every
    page looks and behaves the same.
  - **Readable width.** Settings content sits in a comfortable reading
    column instead of stretching across ultra-wide screens; table-heavy
    sections (users, audit log, spaces, content health, directory,
    templates) keep the full width.
  - **Danger zones.** Destructive actions get a clearly separated
    red-bordered card — starting with license removal.

### Changed
- Boolean options across Workspace, Public site, SSO/SAML/SCIM, Directory
  sync, Spaces, Templates, and Chat panels render as toggle switches with
  their explanations attached.

## [0.84.0] - 2026-08-01

### Added
- **Settings console, phase 1.** The admin settings got a full structural
  refresh:
  - The settings rail is now **grouped by area** — Platform, Content,
    People & access, AI, and Operations — with a search box that filters
    across every section by name and keywords.
  - Every settings page has a **unified header** (icon, title, one-line
    description) driven by a single registry, so the nav and the page can
    never disagree about what a section is called.
  - **Toast notifications.** Saving anything in settings now confirms with
    a toast in the corner (and failures show a red one) instead of
    transient inline "Saved." flashes that varied page to page. Persistent
    status — license expiry, TLS state, import summaries — stays inline.

### Changed
- Duplicate panel titles removed across settings: pages no longer repeat
  their own name above the content, and multi-panel pages use clear
  sub-headings ("OpenID Connect (OIDC)", "Webhooks", "All links").
- Several previously silent actions (adding a webhook, saving a document
  template, switching the approval workflow) now confirm with a toast.

## [0.83.0] - 2026-08-01

### Added
- **Custom tooltips.** A new app-wide tooltip system replaces the browser's
  native `title` bubbles (slow, unstyled, and invisible to keyboard users):
  styled, theme-aware tooltips that appear on hover *and* keyboard focus.
  All 124 control tooltips across the app now use it, and every icon-only
  control gained a matching `aria-label` for screen readers.
- **Platform style guide.** `STYLEGUIDE.md` codifies the UI patterns —
  page skeleton, title icons, subtitle tiers, empty states, buttons,
  tooltips, chips, color/theming rules, print rules, and accessibility —
  so every future page ships consistent by construction.

### Changed
- Ask now follows the Normal / Wide / Full page-width preference like every
  other page.
- Page subtitles unified to one style across Directory, Links, Review,
  Trash, Settings, Analytics, Ask, and Training.
- The Service status page and the training compliance matrix hide their
  controls when printing, for clean record copies.

## [0.82.1] - 2026-08-01

### Fixed
- **Service status follows your page-width preference.** The Status page was
  hard-coded to a narrow column and ignored the Normal / Wide / Full setting;
  it now uses the standard page container like every other page.
- **Consistent page-title icons.** Newsletter, Review queue, Links,
  Directory, Ask, Settings, Trash, and Service status now carry the same
  accent-colored icon beside the page title that Analytics, Announcements,
  Compliance, and Training already had — and Training's title now matches
  the standard size.

## [0.82.0] - 2026-08-01

### Added
- **Compliance matrix.** A new Matrix tab in the training console: every
  person × every deck in one grid — done, waived, open, overdue, or not
  assigned — with person search and CSV export.
- **Point-in-time snapshots.** A snapshot of the full training record is
  stored automatically every month (and on demand with one click), hashed
  with SHA-256 over the exact stored text — `sha256sum` on the downloaded
  file reproduces the stored hash, so evidence is tamper-evident.
- **One-click audit package.** Overview → Evidence exports a single ZIP:
  summary, compliance matrix, all assignment and history records as CSV,
  every stored snapshot, and a manifest with a SHA-256 for each file.
- **Scheduled monthly report.** Opt-in email (with a recipient picker) sent
  alongside each monthly snapshot: completion rate, overdue counts, and the
  decks that need attention. Template editable under Email templates.
- **E-signature confirmations.** A per-deck "Require e-signature" setting:
  trainees type their full name — and local accounts re-enter their
  password — before the confirmation is recorded. The signed name appears
  on the certificate and in every export. Every completion (signed or not)
  now also records a SHA-256 of the exact content confirmed.
- **Question-level quiz analytics.** Each deck card shows how often every
  quiz question is answered correctly across attempts, so a confusing
  question stands out from a confusing slide.
- **Team leads.** Managers can name leads per group: leads get a scoped
  `/training/team` view of just their group's status (no manager access
  needed) plus a weekly email digest.

### Fixed
- Native checkboxes, radios, sliders, and progress bars now follow the
  workspace accent color — they previously stayed browser-default blue
  regardless of the color chosen in the console settings.

## [0.81.0] - 2026-08-01

### Added
- **Training console, rebuilt for scale.** Manage decks is now a dense,
  searchable table — sort by title, lowest completion, or most overdue;
  filter by free-form deck tags; click a row to expand the full deck card.
- **Bulk people actions.** Each deck's people table gains status filter
  chips, name search, and row checkboxes with a bulk bar: remind, waive,
  **unassign** (open assignments only — completed records are never
  removed), and **extend due dates** (someone on leave no longer trips the
  escalation with no remedy). Completed rows get a per-person **Reopen**.
- **Per-person training transcript.** Click any name for one page with a
  person's live assignments and every prior certification cycle — quiz
  scores, waivers, confirmed versions — printable, with CSV export. The
  record auditors actually sample.
- **Needs-attention queue.** The Overview's inert overdue list is now a
  triage queue combining overdue, quiz-below-pass, and stalled (14+ days
  idle) assignments, with inline Remind / +7 days / Snooze — work it to
  zero.
- **Manager deck preview.** Walk any deck exactly as trainees will, without
  assigning it to yourself; nothing is recorded.
- **Evidence retention.** Completed training now survives deletion:
  offboarding a user or deleting a deck archives the completions to the
  history table first, and history rows carry name/title snapshots instead
  of vanishing with their foreign keys.

### Changed
- Deck settings (due days, auto-assign, quiz pass %, recertification, tag)
  are all editable after creation; programs are editable too (rename,
  add/remove/reorder decks, auto-assign toggle separate from active).
- "Remind now" sends email as well as the in-app notification and resets
  the reminder cadence, so the sweep no longer double-nudges within hours.
- Action feedback moved to toast notifications that are visible wherever
  you are on the page (and settings-save failures are no longer silent).
- Deck cards and Overview bars now agree on the numbers: counts cover
  active users only, and waived is reported separately from completed
  everywhere. Per-deck CSV gained the quiz and prior-completion columns
  the org CSV already had.
- The drop-off insight ("most stop at slide N") shows without opening the
  people list, and Overview's deck bars sort lowest-completion first.

## [0.80.0] - 2026-08-01

### Added
- **Quizzes.** Add a `:::quiz` block to any slide (editor button included):
  multiple-choice questions, single- or multi-select. Grading happens
  server-side — the answer key never reaches the trainee's browser — and a
  per-deck pass threshold (default 80%) must be met before the final
  confirmation unlocks. Scores appear on the dashboard, in CSV exports, on
  certificates, and in the audit record.
- **Recurring recertification.** Give a deck a "recertify every N months"
  interval and completed assignments reopen automatically when it elapses —
  the prior completion is preserved in a history table, the person is
  notified, and the due clock restarts. A "Reopen completed" button does the
  same on demand after a material document update.
- **Completion certificates.** Every real completion (not waivers) gets a
  printable certificate — name, deck, date, quiz score, document version,
  and the assignment record number — linked from the player, the My
  Training card, and the manager's people list.
- **Org-wide Overview tab.** Training managers get KPIs (active decks,
  people, completion %, overdue), per-deck completion bars, an overdue
  list, and a whole-program CSV export for auditors.
- **Per-person deck view.** Each deck card now expands to a people table —
  status (open/overdue/completed/waived), quiz score, prior completions —
  with a per-person **Remind now** button that bypasses the reminder
  cadence, and certificate links.
- **Overdue escalation.** When someone crosses a week overdue, the deck's
  creator gets a notification (once per assignment).
- **Drop-off insight.** Deck cards show the slide where most in-progress
  trainees stopped.
- **Claude connector training tools.** `create_training_deck`,
  `assign_training`, and `training_status` — ask Claude "who hasn't
  finished security onboarding?" or have it assign the new SOP deck.
  Gated by the training entitlement and Training-section access.

## [0.79.0] - 2026-08-01

### Added
- **Onboarding programs.** Bundle training decks into a named package (e.g.
  "New starter onboarding"): active programs auto-assign every deck to each
  new member, and a program can be assigned to people, groups, or everyone
  as one unit — with a single notification instead of one per deck.
- **Waivers for existing staff.** Rolling CompassDocs out to a team that
  already did the training elsewhere? Waive a deck for selected people or
  for everyone: it's marked done without anyone being nagged, recorded as
  *waived* (not completed, no confirmed version) in the dashboard and CSV
  so the audit trail stays honest.
- **Archive & delete decks.** Retire a deck to the new Archived decks page
  (hidden from everyone's Training tab, history kept, restorable any time)
  or delete it permanently along with its assignment history.
- **Training page breaks you can see while editing.** The editor button now
  inserts a break that previews as a labeled "slide break" marker — and on
  the published document page the break renders as nothing at all, so a
  deck doc reads as one clean page outside the player.
- **Save & exit in the player.** Leave a deck mid-way from the header button
  (or Esc) — progress is saved continuously, so Continue picks up where you
  left off.

### Changed
- **Searchable pickers replace long dropdowns.** Creating a deck now opens a
  search-as-you-type picker showing the ten most recently updated published
  docs; the same combobox pattern replaces entity dropdowns elsewhere that
  got clunky with many items.

### Fixed
- **Custom accent color in dark mode.** Accent-colored text and icons no
  longer fall back to the stock blue when a workspace accent is set — text,
  buttons, and tints now derive from the same accent everywhere (the
  Training screens made the mismatch obvious).

## [0.78.0] - 2026-07-31

### Added
- **Training & onboarding** (enterprise `training` entitlement). Any
  published document becomes a training deck: slides split on `---` lines
  (new editor buttons insert slide breaks), and an optional
  `:::compliance` block at the end sets the wording of the final
  confirmation gate. Assign decks to people, groups, or everyone — or
  auto-assign to every new member — with a due-in-N-days deadline. The
  new **Training** tab shows everyone their assignments with progress and
  due dates; the slide player (next/back, arrow keys, resume) ends in a
  recorded confirmation that captures the document version confirmed.
  Managers (admins or Training-section grantees via Settings → Section
  access) get the deck builder, a per-deck progress dashboard, and CSV
  export for audit evidence. Assignment and due/overdue reminders flow
  through the notification center and two new editable email templates.

## [0.77.0] - 2026-07-31

### Changed
- **Cards view handles sub-page-heavy spaces gracefully.** Sections now use
  masonry packing (cards fill columns top-to-bottom), so one document with
  a long sub-page list no longer opens a block of dead space beside its
  neighbors. Sub-page lists under a card cap at 4 rows and fold the rest
  behind "N more sub-pages…" — expandable in place, with the cap spanning
  the whole nested subtree.

## [0.76.0] - 2026-07-31

### Added
- **Image uploads through the Claude (MCP) connector.** The new `add_image`
  tool takes a screenshot or any image as base64 (a `data:` URI works too),
  stores it as a normal document attachment, and returns the exact markdown
  snippet to place in the body. The file type is detected from the bytes —
  PNG, JPEG, GIF, and WebP are accepted (SVG deliberately not); the
  workspace's attachment size limit applies, uploads respect space edit
  rights, and every upload is audited. The connector's writing guide and
  instructions now cover the image workflow end to end.

## [0.75.0] - 2026-07-30

### Added
- **One-click updates from the admin console.** Deploy the optional updater
  companion from the docs' compose block (Watchtower with its HTTP API — the
  Docker socket never touches the web app, and the updater has no published
  ports) and **Settings → System → Version & updates** gains an
  **Update now** button: pull the new image, restart, and watch the console
  confirm the new version, usually in under a minute. Triggers are
  admin-only and audited; without the companion, nothing changes.
- Release images now also carry the **`:latest`** tag, so installs (and the
  updater) can follow releases without editing tags.

## [0.74.1] - 2026-07-30

### Added
- **Outbound proxy support.** On egress-locked networks (Azure NSGs,
  corporate firewalls) set `HTTPS_PROXY` / `NO_PROXY` on the container and
  every server-side fetch — status polls, outgoing webhooks, AI and
  embeddings calls — routes through the proxy. Pair with
  `NODE_EXTRA_CA_CERTS` when the proxy re-signs TLS.
- **An "Outbound HTTPS" diagnostics check.** Settings → System → Diagnostics
  now probes a public status page from the server (direct or via the
  configured proxy) and, on failure, names the actual blocker — DNS, a
  refused tunnel, TLS — instead of a silent status board stuck on "Unknown".

## [0.74.0] - 2026-07-30

Is it just me, or is Zoom down? CompassDocs now answers that — and tells
everyone.

### Added
- **A Status page for the tools your org relies on.** Admins pick services
  from a catalog (GitHub, Zoom, Slack, Cloudflare, Dropbox, OpenAI,
  DocuSign, Box, NetDocuments, iManage Cloud, Google Workspace, Salesforce,
  AWS, Microsoft 365, …) or point at any custom status page. CompassDocs
  polls each vendor's own status page about every five minutes — the
  Atlassian Statuspage JSON format covers most of SaaS, with dedicated
  adapters for Slack, Google, Salesforce, and AWS, and an RSS/Atom fallback
  for everything else. A fetch hiccup never flips a state.
- **Outage alerts, everywhere people already look.** When a tracked service
  goes down — and when it recovers — everyone gets a bell notification and
  a personal chat-webhook post (with its own row in the notification routing
  grid), a banner appears at the top of the dashboard, and the sidebar's
  Status entry shows a count.
- **Manual incidents for internal systems.** Phones, on-prem servers,
  anything without a status page: approvers declare an incident (severity,
  title, first update), post updates that build a timeline, and resolve it
  when it's over — with notifications at both ends. Incidents can also
  annotate a vendor outage with org-specific guidance.
- **Microsoft 365 tenant health (enterprise).** The M365 catalog entry reads
  real service health (Exchange, Teams, SharePoint…) from Microsoft Graph
  using the same Entra app registration as the directory sync — grant it
  `ServiceHealth.Read.All` and it lights up.

## [0.73.4] - 2026-07-29

### Fixed
- **The Claude connector's Approve button works again in Chromium browsers.**
  The 0.64.1 Content-Security-Policy sent `form-action 'self'` on the OAuth
  consent page, and Chrome/Edge enforce that directive against the redirect
  that follows approval — so clicking **Approve** silently did nothing and the
  page never advanced. The consent page now allows exactly the redirect
  targets registration accepts (https and loopback); every other page keeps
  the strict policy.

## [0.73.3] - 2026-07-29

### Added
- **Claude connector check in Diagnostics.** Settings → System → Diagnostics
  now verifies the MCP connector's sign-in advertisement: it shows the OAuth
  origin your install advertises (and whether it came from the custom-domain
  setting or the proxy's forwarded headers), flags plain-`http://` issuers,
  host mismatches, and missing `X-Forwarded-Proto`, and probes the advertised
  discovery URL from the server — so "unable to connect to the sign-in
  service" in Claude turns into a named cause and fix on your own System page.

## [0.73.2] - 2026-07-29

### Fixed
- **The doc page always shows what you just saved.** Saving in the editor
  navigated to the document before flushing the client-side page cache, so
  the page could show the pre-save copy — a freshly applied heading
  highlight looked lost even though it saved fine, until a hard reload.
  The cache now flushes before the redirect.

### Changed
- **Version compare pickers read "Original" and "Modified"** (instead of
  A / B), and the compare header says "Original vN → modified vM".

## [0.73.1] - 2026-07-28

### Changed
- **Version compare now opens in a rendered, doc-layout view.** The history
  page diffs versions section-by-section and renders each section through
  the real document pipeline — callouts, lists, and tables look like the
  page, removed sections sit red-tinted directly above their green-tinted
  replacements, and long unchanged runs fold away. The exact source diffs
  are still there as **Markdown** (side-by-side) and **Inline** views.

## [0.73.0] - 2026-07-28

Your account, properly. The account page is now a real settings area — and it
learned some long-requested tricks.

### Added
- **A settings shell that scales.** Account settings now use a left-rail
  layout with focused sections — Profile, Preferences, Notifications,
  Security, API tokens — each with its own URL. Password changes moved into
  Security (the forced first-login reset keeps its focused page).
- **Profile editing.** Set your display name, email, and a profile photo
  (resized in the browser, shown in the sidebar and account header; initials
  remain the fallback). Single sign-on and SCIM accounts see name and email
  read-only — the identity provider stays the source of truth.
- **Theme that follows you.** Light/dark/auto is now saved on your account
  and applied on any browser you sign in from. The sidebar toggle still
  works — it writes through to your account.
- **Per-event notification routing.** A delivery grid in Account →
  Notifications: for each event type (mentions, comments, subscribed spaces,
  change requests, review decisions, review reminders, read confirmations)
  choose whether it reaches your in-app inbox, your chat webhook, and — where
  an email exists — your email. Defaults preserve existing behavior exactly.
- **Your time zone, your dates.** Pick a personal time zone and date format;
  timestamps on documents, history, the dashboard, and acknowledgements
  render in them (workspace settings remain the default). The weekly digest
  now arrives Monday morning in each recipient's own time zone.

### Changed
- **One style of add button in the doc panel.** Sub-pages' "+ New" link and
  Related documents' "Link a document" button now use the same compact
  bordered chips as Attachments, right-aligned in each section header — the
  Related-documents chip also pops a collapsed section open.
- **"Less" moved to the bottom of the sidebar fold.** After clicking "More",
  the toggle now sits below the expanded items (Newsletter … Settings), so
  "Less" closes the list it ends instead of hiding above it.

## [0.72.0] - 2026-07-27

A calmer document page: the side panel is for content, actions moved to the
toolbar.

### Changed
- **Share link and Review schedule moved to the toolbar.** Both are now
  compact popovers behind icons next to Print/History/Edit (the review icon
  turns amber when a review is overdue) instead of permanently-expanded
  panel cards. Same controls, a click away, out of the reading path.
- **Collapsible panel sections.** Sub-pages, Related documents, and
  Attachments now collapse: sections with content start open, empty ones
  start tucked to a slim header row (with their add-buttons still in
  reach), and your choice is remembered per browser. Sections that are
  empty stay entirely hidden for viewers, as before.

## [0.71.0] - 2026-07-27

Video, upgraded end to end.

### Added
- **Self-hosted video that actually streams.** The attachment endpoint now
  serves byte ranges (`206 Partial Content`), so uploaded videos seek and
  scrub properly — and play at all in Safari. Playable video types stream
  inline instead of downloading.
- **A video size limit of its own.** Settings → Attachments gains a
  separate cap for video uploads (default 200 MB, up to 2 GB) — screen
  recordings no longer fight the document-attachment limit.
- **More providers.** `::video` now also embeds **SharePoint / Microsoft
  Stream**, **Google Drive**, **Wistia**, and **Dailymotion** links, plus
  `dai.ly` short links — joining YouTube, Vimeo, Loom, and direct files.
- **A real insert dialog.** The editor's Video button opens a dialog with
  live provider detection, optional caption and poster, and an
  upload-a-video-file option (no more URL prompt). Pasting a supported
  video link on its own line auto-converts to a video block.
- **Theater mode & posters.** Hover any video for a theater-mode button
  that expands it to fill the screen (Esc closes); uploaded videos accept
  a `poster="…"` pre-play thumbnail.

## [0.70.0] - 2026-07-27

Concurrent-edit safety, and a permanent end-to-end test suite.

### Added
- **Edit-conflict protection.** Saving a document that someone else changed
  while you were editing is now refused with a clear message (and a link to
  the latest version) instead of silently overwriting their work. The editor
  sends the version it loaded; the server compares before applying.
- **Editing presence.** Open a document another editor already has open and
  both of you see a banner naming who else is in — lightweight awareness,
  no locking. Heartbeats age out server-side within seconds of a closed tab.
- **End-to-end test suite in CI.** A Playwright suite (login, dashboard,
  create/search, the strict-mode approval loop with its inbox notification,
  the REST API scope matrix, and the new conflict + presence behavior) runs
  against a real production build + PostgreSQL on every pull request.

## [0.69.1] - 2026-07-27

### Added
- **Zoomable diagrams & images.** Mermaid and PlantUML diagrams (workflows,
  decision trees, sequence charts) now open in a full-screen viewer on
  click — scroll wheel or ＋/− to zoom (25%–800%), drag to pan,
  double-click to toggle, Esc to close. Inline images use the same viewer
  (they previously only expanded to fit the screen).

### Fixed
- Attachment and DMS-link rows show the **full file/link name in a
  tooltip** on hover — long names truncate in the narrow side panel and
  were unreadable.

## [0.69.0] - 2026-07-27

Link out to your document-management system.

### Added
- **DMS links.** Documents can now carry links into **iManage**,
  **NetDocuments**, and **SharePoint** (or any https URL) — shown alongside
  attachments with a branded badge per system, but nothing is stored in
  CompassDocs: they're titled deep links that open in the source system,
  which keeps enforcing its own permissions. Editors add them with **＋
  Link** in the Attachments panel (URL + optional display name — the system
  is auto-detected from the host, including iManage `iwl:` desktop links);
  anyone who can see the document can follow them. Adds and removals are
  audited. Up to 50 links per document; only `https://` (and `iwl:`) URLs
  are accepted.

## [0.68.0] - 2026-07-27

A public REST API, and token scopes to go with it.

### Added
- **REST API at `/api/v1`** for scripts and integrations, authenticated with
  personal access tokens (`Authorization: Bearer cdk_…`):
  - `GET /me` (introspection), `GET /spaces`
  - `GET/POST /documents`, `GET/PATCH/DELETE /documents/:id` — with paging,
    space/status filters, and the approval workflow honored: an editor's API
    edit to a published doc is queued as a change request (`202`), never
    silently published
  - `GET /search?q=` — the app's hybrid search, operators included
  - JSON errors, and a 120 req/min per-user rate limit
- **Token scopes.** Personal access tokens now carry `read`/`write` scopes,
  chosen at creation (Manage account → API tokens shows each token's scope).
  Read-only tokens are enough for search/exports and are refused by write
  endpoints — and by the Claude connector, which needs read + write.

### Changed
- Tokens created before 0.68 keep full read + write access (their historical
  behavior); nothing breaks.

## [0.67.0] - 2026-07-27

A notifications center: everything that happens to you in CompassDocs now
lands in one inbox behind a bell in the sidebar.

### Added
- **Notification inbox.** A bell in the sidebar with an unread badge, a
  dropdown of recent notifications, one-click mark-read (or mark-all), and
  deep links into the right document. Notifications cover:
  - **@mentions** and **new comments** on threads you've participated in
  - **Publishes and updates** in spaces you subscribe to
  - **Change requests** — approvers hear when one is submitted; authors
    hear when theirs is approved or declined (with the reviewer's note)
  - **Content reviews coming due** (approvers) and **read-confirmation
    requests** (enterprise)
- **Personal chat webhook.** Paste a Slack or Teams incoming-webhook URL in
  Manage account → Notifications and your notifications are also posted
  there. Server-side the delivery goes through the SSRF-safe fetch layer,
  and only `https://` URLs are accepted.
- `GET/POST /api/notifications` for the inbox (list, unread count,
  mark-read).

### Changed
- Mention and read-confirmation notices moved from targeted dashboard
  announcements into the notification inbox — the dashboard announcement
  board is now purely for org-wide posts. Existing targeted announcements
  still display until dismissed or expired.
- In-app notifications are delivered even when SMTP isn't configured
  (emails remain optional on top).
- Read notifications older than 90 days are pruned by the hourly
  maintenance sweep.

## [0.66.0] - 2026-07-27

The dashboard grew up: it is now a personal work hub built around what YOU
need to do, not workspace trivia — its first significant redesign since the
initial release.

### Added
- **Personal greeting** with your local time of day, plus a prominent
  search / Ask bar right on the dashboard.
- **Needs your attention.** One card that gathers everything waiting on you —
  change requests to review, documents needing your read confirmation,
  content reviews coming due, and open reader suggestions — with a direct
  link for each. Only appears when something actually needs you.
- **Pick up where you left off.** Your in-progress drafts (jump straight to
  the editor) and the documents you most recently opened.
- **Latest in your spaces.** Recent publishes and updates as an
  author-attributed activity list instead of anonymous cards.

### Changed
- Spaces moved to a compact side column with document counts.
- The static stat tiles (documents / spaces / tags) and the tag cloud are
  gone; search covers tag discovery.

## [0.65.0] - 2026-07-27

Operations release: audit-log export for compliance teams, first-class
monitoring endpoints, and database housekeeping.

### Added
- **Audit-log export** (Enterprise). Admins can download the audit log as CSV
  or JSON from Settings → Audit log, filtered by category and date range. The
  download streams in batches, so a year of events exports without straining
  the server, and every export is itself recorded in the log. Also available
  at `GET /api/admin/audit/export?format=csv|json&category=&from=&to=`.
- **Date-range filters** on the audit log screen (all editions).
- **Health probes.** `GET /healthz` (liveness — process up) and `GET /readyz`
  (readiness — database reachable, with latency) for load balancers and
  orchestrators. Both are unauthenticated and dependency-appropriate: a
  struggling database fails `/readyz` without tripping `/healthz` restarts.
- **Prometheus metrics** at `GET /metrics`: process memory/uptime, pg pool
  state, login/search/AI/export counters, and workspace gauges (users,
  documents, sessions, audit events). Scrapers authenticate with a bearer
  token via `COMPASSDOCS_METRICS_TOKEN`; signed-in admins can view it in a
  browser without one.
- **Diagnostics panel** on Settings → System: live checks of the database,
  upload storage, SMTP, AI provider, semantic search, license, and metrics
  endpoint, with a re-run button.
- **Structured logging option.** `COMPASSDOCS_LOG_FORMAT=json` switches
  operational events to JSON lines for log shippers.

### Changed
- Expired sessions and used OAuth codes are now purged hourly instead of
  accumulating forever; supporting index added.
- Document lookups by slug got an exact `(space_id, slug)` index for large
  spaces.

### Fixed
- Audit-log entries with identical timestamps could interleave out of order in
  the admin list (text-ordered tiebreak); ordering is now strictly numeric.

## [0.64.1] - 2026-07-27

Security hardening release from a full internal audit. No action required on
upgrade; two settings auto-migrate (see notes).

### Security
- **Stored XSS in search snippets fixed.** The in-space search box and the
  Outlook add-in rendered `ts_headline` output without escaping; document text
  containing HTML could execute in a viewer's browser. All snippet renderers
  now share one escape helper.
- **SSRF hardening on outbound fetches.** The AI (OpenAI-compatible) and
  embeddings endpoints now go through the SSRF-guarded fetch, and that guard
  now **blocks private/RFC1918 ranges by default** (cloud-metadata and loopback
  were already blocked). Deployments that intentionally fetch internal hosts
  can opt back in with `COMPASSDOCS_FETCH_ALLOW_PRIVATE=1`.
- **Access-control scope checks** added to change-request approve/reject and to
  the review-schedule, page-move, and suggestion-resolve endpoints, so an
  approver/editor can't act on documents in a private space outside their
  scope.
- **SSO account-linking hardened** (Enterprise). SSO no longer silently links
  to an admin account or one already bound to a different provider; OIDC now
  ignores an explicitly-unverified email and never treats the mutable
  `preferred_username` as an identity; multi-tenant Entra requires an
  email-domain allowlist. SAML gained a single-use replay guard.
- **Login throttle** now derives the client IP from the trusted proxy hop
  (`COMPASSDOCS_TRUSTED_PROXY_HOPS`, default 1) instead of a spoofable
  `X-Forwarded-For`, so the lockout can't be bypassed.
- **Secrets & 2FA at rest.** The Microsoft 365 directory-sync client secret and
  the TOTP secret are now sealed like every other credential (both auto-seal on
  next boot / next enrollment). TOTP codes can no longer be replayed within
  their validity window.
- **Content-Security-Policy** tightened from frame-only to a full policy
  (`default-src`/`script-src`/`connect-src` locked to `self`), and per-user
  rate limits added to the AI and PlantUML endpoints.

## [0.64.0] - 2026-07-27

### Added
- **SAML 2.0 single sign-on (Enterprise).** Connect any SAML identity
  provider — Okta, OneLogin, Google Workspace, ADFS, Entra SAML apps —
  alongside (or instead of) Microsoft OIDC sign-in, under Settings → Single
  sign-on. Paste the IdP metadata XML to auto-fill the endpoints and signing
  certificate, hand the IdP admin the shown SP entity/ACS URLs, and choose
  just-in-time provisioning and default role. Uses the same `sso` license
  entitlement as OIDC. Each sign-in is bound to its own request (replay- and
  CSRF-resistant), and assertion signatures are verified against the
  configured certificate.
- **Search operators.** Narrow results with `type:`, `tag:`, `space:`,
  `author:"name"`, and `status:` (draft/published, for people who can see
  drafts) — mixed freely with keywords. Active filters show as removable
  chips, and an operator-only query browses the newest matching documents.

### Changed
- **Better search ranking.** Titles now outrank body text, an exact title
  match gets a boost, and recently-updated documents win ties — so the most
  relevant, freshest document tends to come first. A no-results search now
  suggests what to try instead.
- **Accessibility & readability.** A full pass brings text contrast to WCAG
  AA across every screen in both light and dark themes, adds larger touch
  targets and clearer labels, and confirms no page overflows horizontally on
  a phone.
- **Next.js 16.** The application now runs on Next.js 16 with the Turbopack
  build — faster builds and up-to-date dependencies, with no change to how
  the app works.

## [0.63.1] - 2026-07-27

### Changed
- **Tailwind CSS 4.** The UI build moved from Tailwind 3.4 to 4.3 (CSS-first
  configuration, faster builds). No visual or behavioral changes: the
  themeable palette, dark mode, and the workspace accent color work exactly
  as before — verified page-by-page in both themes.

## [0.63.0] - 2026-07-26

### Added
- **Weekly digest email.** An opt-in Monday-morning summary (Account →
  Notifications → *Weekly digest*): what changed in your subscribed spaces
  this week, reviews to handle (approvers and admins), and the week's
  most-read documents — each scoped to what the recipient can see, and only
  sent when there's something to report. Fired once per week no matter how
  many app instances run.
- **Bulk operations in the space table view.** Select documents with
  checkboxes and publish, unpublish, set the type, move to another space,
  or add/remove a tag in one action. Every document is checked against the
  same rules as a single edit — space scope, edit rights, and the approval
  workflow — and anything ineligible is skipped with a reason, never
  forced.
- **Scheduled publish & auto-unpublish.** Drafts can be given a *publish
  automatically at* time and published docs an *unpublish automatically at*
  time (visible to users with publish rights, next to Status in the
  editor). A minute-level scheduler fires them with atomic claims (safe
  across instances), notifies space subscribers on publish exactly like a
  manual publish, and records `document.scheduled_publish` /
  `document.scheduled_unpublish` in the audit log. Stale schedules on
  hand-published or trashed docs are cleared, never re-fired.
- **"Was this helpful?" on documents.** A thumbs-up/down at the end of
  every document (one vote per person, revisable; a "No" invites an
  optional note). Ratings feed a new **Poorly rated** section in
  Settings → Content health: three or more votes and mostly "not helpful."
- **Installable app (PWA) & accessibility.** CompassDocs now installs to
  the home screen / dock (web app manifest, brand icons and theme color) —
  no service worker by design, so signed-in content is never cached stale.
  Keyboard users get a skip-to-content link past the sidebar, and the main
  content region is a proper labeled landmark.

## [0.62.0] - 2026-07-26

### Added
- **Bring your own AI provider.** **Settings → AI** now has a provider
  choice for Ask, ✨ Write, and ✨ Proofread: **Anthropic (Claude)** — the
  default, unchanged — or any **OpenAI-compatible** `/v1/chat/completions`
  endpoint: OpenAI itself, an Azure gateway, or a fully local engine
  (Ollama, LM Studio, vLLM) via a custom URL, so answers can be generated
  without anything leaving your network. The API key is optional for local
  engines and sealed at rest like every credential; the endpoint is
  validated with a tiny live request when you save, with specific messages
  for a wrong URL, bad key, or unknown model. This matches the provider
  flexibility [semantic search] has had since 0.49.

## [0.61.0] - 2026-07-26

### Added
- **AI writing assist in the editor.** A new **✨ Write** menu beside
  Proofread: **draft from the title** (a structured starter with
  `[placeholders]` instead of invented facts), **improve**, **expand**,
  **make shorter**, **summarize into the summary field**, and **change
  tone** (professional, friendly, concise, confident). Every result shows
  in a review panel first — nothing touches your document until you click
  apply — and the helpers use the same admin-configured Anthropic key and
  model as Ask and proofreading, degrading gracefully when no key is set.
  Markdown structure and code blocks are preserved, and rewrites never
  invent facts.
- **Ask CompassDocs from Slack and Teams.** A Slack slash command (e.g.
  `/askdocs how do we roll back a deploy?`) and a Microsoft Teams outgoing
  webhook answer questions in-channel with the same grounded, cited answers
  as in-app Ask — sources linked back to the knowledge base. Chat answers
  draw **only from published documents in non-private spaces**, so private
  content never reaches a channel. Set up under **Settings → Notifications
  → Ask in chat**: paste each platform's verification secret (sealed at
  rest like every credential) and flip the enable switch — requests are
  authenticated with Slack request signing (with replay protection) and
  Teams HMAC.
- **Content health report.** A new **Settings → Content health** page shows
  where the knowledge base is quietly rotting, computed live from signals
  the app already tracks: **broken internal links** (references to deleted
  pages), **orphaned documents** (nothing links to them), **overdue
  reviews**, **stale documents** (published, 180+ days unedited, on no
  review cycle), **unread documents** (no views in 90 days), **possible
  duplicates** (near-identical openings by embedding similarity, when
  semantic search is configured), and documents whose **author is no longer
  an active user**. Scorecards up top; every row links to the document.
- **Import from Confluence or Notion.** A guided migration under
  **Settings → Data → Migrate from another tool** takes the zip you export
  from Confluence (*Export space → HTML*) or Notion (*Export → Markdown &
  CSV*), auto-detects the format, and imports it into a new or existing
  space. It rebuilds the page hierarchy as **nested pages**, converts
  Confluence's HTML (headings, lists, tables, code) to clean Markdown,
  strips Notion's page-id suffixes, and pulls in **images and file
  attachments** — rewriting every reference to the imported copy. Upload
  shows a preview (detected source, page and attachment counts) before you
  commit, and you choose whether pages land as drafts to review or are
  published. The action is admin-only and recorded in the audit log.

## [0.60.0] - 2026-07-24

### Added
- **Space views.** Every space page now has a view switcher: the classic
  **Cards**, a sortable **Table** (title/type/status/author/updated, grouped
  category column, review-overdue flags), a **Tree** outline (when nested
  pages are enabled), a **Board** grouped by status or type (including a
  "Review overdue" column), a **Timeline** of freshness buckets with overdue
  reviews surfaced on top, and a **By tag** grouping. Your choice is
  remembered per space per browser, and admins can set each space's default
  view under Settings → Spaces.
- **Table of contents on documents.** Docs with two or more H1–H3 headings
  get a collapsible TOC at the top (collapsed by default) whose links jump
  to the section — no markdown changes needed, heading anchors are added
  automatically.
- **Quick print directory.** Press Print / PDF on the Directory (any view)
  and what prints isn't the screen — it's a compact phone list with exactly
  the columns an admin configured (built-in fields and custom directory
  fields, in order) under Settings → Directory → Quick print directory.
  Hidden entries are never printed.

## [0.59.5] - 2026-07-24

### Changed
- **Dependency refresh** (from the weekly Dependabot sweep): React 19.2.7,
  lucide-react 1.26, AWS S3 SDK, Aileron fonts, PostCSS/Autoprefixer, and
  CI action updates (setup-node v7, buildx v4, login-action v4,
  build-push-action v7, download-artifact v8). Two 0.x packages where a
  "minor" bump can break — `@anthropic-ai/sdk` and `tiptap-markdown` — are
  deliberately held back for a planned migration, and Dependabot is now
  configured to propose only patches for them (Tiptap v3 majors likewise
  excluded until the editor migrates as a whole).

## [0.59.4] - 2026-07-23

### Fixed
- **The sidebar no longer crowds out the spaces list on short screens.**
  Everyday items (Dashboard, Ask, Directory, Links, Review queue) stay
  visible; the less-used, role-gated items (Newsletter, Analytics,
  Announcements, Compliance, Trash, Settings) now sit behind a **"More"**
  fold — folded by default, one click to expand, remembered per browser.
  The Trash count surfaces on the More row while folded so nothing hides.
  The nav and spaces list also share one scroll region now, so on a very
  short window everything stays reachable instead of the spaces list
  absorbing all the squeeze.

## [0.59.3] - 2026-07-21

### Fixed
- **Space-subscription emails sent for MCP-connector edits had relative
  links** (a bare `/doc/…` path, which mail clients render as a dead link)
  instead of the full `https://your-domain/doc/…` URL. Documents created or
  updated through the Claude connector now resolve the public origin the same
  way the web app does — and `notifySpaceSubscribers` additionally falls back
  to the configured custom domain whenever a caller can't supply an origin,
  so subscriber email links are always absolute on any install with a domain
  set. Webhook notifications for connector-driven publishes and change
  requests now include the document/review link too, matching the web paths.

## [0.59.2] - 2026-07-21

### Fixed
- **Actionable errors when the encryption master key is unavailable.** If the
  key file (`/uploads/.secret.key`) can't be read — most commonly because the
  uploads volume is still root-owned after the 0.59 non-root upgrade and the
  one-time `chown` was missed — saving any encrypted credential (SSO client
  secret, SMTP password, backup credentials, AI/embeddings API keys, custom
  TLS key) used to fail with a generic "could not save", and the log blamed a
  key *mismatch*. Now: the settings APIs return an error naming the key file,
  the cause, and the exact fix command; the startup log prints the same
  actionable line once at boot; and decrypt failures distinguish "key file
  unreadable" (fixable, key intact) from a genuine key mismatch.
- The upgrade notes' volume `chown` example targeted unprefixed volume names,
  which on a default install silently created fresh empty volumes instead of
  fixing the real ones (Compose prefixes volume names with the project name).
  The [Updating guide](https://docs.compassdocs.io/self-hosting/updating/) now
  uses `docker compose run --rm --no-deps --user 0 app chown -R 1001:1001
  /uploads /backups`, which always operates on the service's real volumes.

## [0.59.1] - 2026-07-21

### Fixed
- **MCP connector authorization behind a reverse proxy that doesn't forward
  `X-Forwarded-Proto`.** The OAuth discovery documents
  (`/.well-known/oauth-authorization-server`,
  `/.well-known/oauth-protected-resource`) and the MCP `401` challenge now
  build their issuer and endpoint URLs from the **configured custom domain**
  (Settings → Domain & HTTPS) when one is set, instead of trusting the
  request's forwarded headers. A proxy (commonly hand-rolled nginx) that
  forgets `proxy_set_header X-Forwarded-Proto $scheme;` previously made the
  server advertise `http://` URLs, which every OAuth client rejects — the
  connector failed with a generic "Authorization failed" for no visible
  reason. With a custom domain configured, the metadata is always advertised
  over HTTPS. Installs without a custom domain (dev, or reached by IP) are
  unaffected and still use the request headers.

## [0.59.0] - 2026-07-20

### Security
- **The container now runs as a non-root user** (uid/gid 1001). The three
  writable data directories (`/uploads`, `/backups`, and the optional
  custom-TLS cert dir) are created and owned by that user in the image.

  **Upgrading from 0.58.x or earlier requires a one-time `chown`** of your
  existing volumes so the non-root process can write to data created by the
  old root container — see the
  [Updating guide](https://docs.compassdocs.io/self-hosting/updating/).
  Fresh installs need no action.

## [0.58.0] - 2026-07-20

### Security
- **CSRF protection** on cookie-authenticated API requests: a browser
  presenting a cross-origin `Origin` header is rejected (a second layer on
  top of the existing `SameSite=Lax` session cookies), including on login.
- **SSRF protection** for server-side fetches of admin-supplied URLs (quick
  link icons, workspace logos, outgoing webhooks): cloud metadata,
  loopback, and link-local targets are refused and every redirect hop is
  re-validated. Intranet (RFC1918) hosts stay reachable by default;
  `COMPASSDOCS_FETCH_BLOCK_PRIVATE=1` locks those down too.
- **Supply-chain scanning in CI**: npm audit (high+), Trivy
  (vulnerabilities, secrets, misconfig), and Dependabot update PRs.

## [0.57.1] - 2026-07-20

### Fixed
- **Side panel no longer slides under the sticky title bar.** When
  scrolling a long document, the sticky panel's top offset now clears the
  floating title bar, so the first section header (Sub-pages, Related
  documents, …) stays fully visible.
- **Consistent side-panel headers.** Sub-pages and Attachments gained
  their icons (matching Share link, Review schedule, and Linked from), and
  Related documents now uses the same text weight as the rest instead of
  a lighter shade.

## [0.57.0] - 2026-07-20

### Added
- **Public share links** (off by default — Settings → Public site). Create
  a tokenized read-only link to a single published document and hand it to
  anyone — no account, no exposing the whole space. Links are unguessable,
  always `noindex`, optionally expiring (7/30/90 days), revocable or
  regenerable from a Share link card in the doc's side panel (which also
  counts opens), and audited. Inline images and attachments work through
  the link, scoped to exactly that document. Unpublishing the document —
  or turning the master switch off — disables every link instantly.

## [0.56.0] - 2026-07-20

### Added
- **Content review reminders.** Give any document a review cadence
  (monthly to yearly) from a new Review schedule card in its side panel,
  and CompassDocs keeps it honest: when the review comes due, the document
  shows an overdue notice with one-click "Mark as reviewed", due documents
  surface in an amber block on the dashboard for editors, and approvers
  get an email (an editable template like every other alert, sent once per
  due date). Marking a document reviewed — or simply editing its content —
  pushes the next review a full interval out, and every review action
  lands in the audit log.

## [0.55.0] - 2026-07-20

### Added
- **Nested pages** (off by default — Settings → Workspace → Document
  organization). Documents can have sub-pages up to 3 levels deep: a
  Sub-pages panel with manual ordering and a "New sub-page" shortcut, a
  parent selector in the editor, ancestor breadcrumbs, tree views on space
  pages and in the sidebar, and hierarchy-aware search results. Sub-pages
  stay in their parent's space; moving a document to another space detaches
  it and promotes its children — nothing is ever orphaned or deleted.
- **Backlinks & `[[` link autocomplete** (off by default, same settings
  card). Type `[[` in the rich editor to search and link any document
  inline, and every document shows a "Linked from" panel listing the
  documents whose content links to it — extracted automatically on every
  save, with existing content indexed the moment the toggle turns on.
- **Claude connector**: `create_doc`/`update_doc` accept a `parent`, and
  `read_doc` reports a document's path, sub-pages, and backlinks — so
  "add a sub-page under the incident runbook" lands in the right place.

## [0.54.1] - 2026-07-20

### Fixed
- **Attachments fit the side panel.** The attachment list still used its
  old two-column card grid from when it lived below the document, so in the
  narrow side panel the Copy link/Delete buttons overlapped the file size
  and forced the panel to scroll. It's now a compact single-column list —
  thumbnail, truncating filename, size, and icon actions (with tooltips) on
  one line.
- **Small screens get a usable layout.** The sidebar previously kept its
  full width on phones, crushing the content to a sliver. It now starts as
  the icon rail on small screens, and expanding it floats the full sidebar
  over the page with a backdrop instead of squeezing the layout. Desktop
  behavior (and the remembered collapse preference) is unchanged.
- The "Suggest an edit" button uses a proper icon instead of an emoji.

## [0.54.0] - 2026-07-20

### Changed
- **Cleaner document pages.** The header is now pure typography: title, one
  compact meta line, and the summary as a plain lede paragraph instead of a
  colored box — content stops competing with chrome.
- **One notice strip instead of stacked banners.** Read-confirmation
  (reader prompt and approver progress), draft status, draft branches in
  progress, and pending changes now share a single quiet container with one
  row each, right above the content.
- **Read-confirmation toggle moved into the action row.** The approver-side
  "Require read confirmation" checkbox box is gone; it's now a shield icon
  next to Print/History/Edit that highlights when active, with progress and
  the record link in the notice strip.
- **Sticky title bar.** In long documents, a compact bar with the title,
  status, and actions fades in at the top once the header scrolls away.
- Icon-only buttons throughout the app now consistently carry tooltips.

## [0.53.0] - 2026-07-20

### Added
- **Document templates.** Creating a document now starts from a template
  picker: six built-ins ship out of the box (SOP, Runbook, Policy, Meeting
  notes, Incident postmortem, Decision record), each a full scaffold using
  rich blocks — callouts, Mermaid triage flows, severity tables,
  checklists. Placeholders fill in automatically ({{title}}, {{date}},
  {{author}}, {{space}}); anything else, like {{owner}}, stays visible as a
  prompt for the writer. A blank page is always one click away.
- **Template management (Settings → Templates).** Admins can edit any
  template's name, type, tags, title pattern, and body in the rich editor
  (with an insert-placeholder menu), hide templates from the picker, reset
  built-ins to their shipped content, create new ones from scratch — or
  save any existing document as a template straight from its page actions.
- **Per-space default templates.** Each space can name a default template
  (Settings → Spaces): creating a document from that space pre-fills it
  automatically, and the writer can still switch templates or start blank.
- **Templates over the Claude connector.** A new `list_templates` MCP tool
  exposes each template's structure, and `create_doc` accepts a `template`
  parameter — ask Claude to "draft a runbook for X" and the document lands
  in your team's standard runbook shape, with type, tags, and title pattern
  applied.

## [0.52.0] - 2026-07-19

### Added
- **Related documents.** Link documents to each other with typed
  relationships — **Related**, **Procedure for ↔ Procedures** (connect a
  policy to its accompanying procedures), and **Supersedes ↔ Superseded
  by**. Links are stored once and shown on both documents with the right
  label for each side, respect permissions (a related document you can't
  open isn't listed; drafts stay hidden from viewers), and anyone with edit
  rights on the space manages them inline — search, pick a relationship,
  done.

### Changed
- **Document pages get a right-hand panel.** Related documents,
  attachments, and suggestions now live in a sticky side panel next to the
  content instead of stacking below it — the reading flow stays clean, and
  the metadata is visible without scrolling. Comments remain below the
  document. On smaller screens the panel stacks under the content.

## [0.51.0] - 2026-07-19

### Changed
- **Compact sidebar footer.** The theme switcher, Manage account, and Sign
  out are now icon buttons with tooltips on a single row beside your name —
  half the vertical space of the old two-row footer. The theme button cycles
  Light → Dark → Auto (the icon shows the current mode, the tooltip says
  what's next). The collapsed sidebar keeps all three controls as a stacked
  icon column instead of hiding them.

## [0.50.2] - 2026-07-19

### Fixed
- **Announcements and Compliance use the standard page shell.** When they
  moved to the main navigation in 0.50 they lost the app's page container,
  so they rendered edge-to-edge while Analytics sat in the centered,
  width-preference-aware layout. Both pages now use the same container, and
  all three operational pages share one header pattern (icon + title +
  subtitle at the same size and position).

## [0.50.1] - 2026-07-19

### Fixed
- **Consistent tags and headings on the operational pages.** Compliance's
  page title now matches Announcements' size, and the "Enterprise" tag uses
  the same chip style as every other status tag (the app-standard size,
  weight, and casing) — the same normalization applied to the one-off
  Enterprise chip variants on the SCIM, Groups, and Directory settings
  panels.

## [0.50.0] - 2026-07-19

### Changed
- **Announcements and Compliance moved to the main navigation.** Settings
  stays focused on management and configuration; day-to-day operations now
  live in the sidebar at `/announcements` and `/compliance` (old Settings
  URLs redirect). The sidebar shows each entry only to people who can use
  it.

### Added
- **Delegated section access** (Settings → **Section access**). Grant
  individual users or groups access to Announcements and Compliance
  independently — a comms lead can run announcements, an HR manager can run
  the compliance program, neither needs the admin role. Admins always have
  access; grants apply immediately to the sidebar, pages, and APIs, and
  changes are audited (`settings.section_access`).
- **Settings search.** A search box above the Settings navigation filters
  sections by name and by what's inside them — typing "smtp" finds
  Notifications, "logo" finds Workspace, "api key" finds AI.
- **Scalable people & group pickers.** Settings pages that assign users or
  groups (space visibility, edit rights, subscriptions, group members,
  section access) now use a searchable multi-select with keyboard support
  and capped dropdowns instead of long checkbox walls and giant selects —
  fast and uncluttered even with thousands of accounts. The Users & roles
  and Newsletter people tables gained search filters too.

## [0.49.0] - 2026-07-19

### Added
- **Semantic search.** Search now understands meaning, not just keywords —
  "how do we handle refunds?" finds the reimbursement policy even when no
  word matches:
  - Documents are chunked and embedded into **pgvector**; results are
    fused with the existing full-text search (reciprocal-rank fusion), so
    keyword precision and semantic recall work together. Semantic-only
    hits carry a subtle **"related"** badge.
  - **Ask AI** and the **Claude connector's `search_docs`** use the same
    hybrid retrieval, so AI answers can cite documents that share no
    keywords with the question.
  - **Bring your own embeddings** (Settings → AI → Semantic search):
    Voyage AI, OpenAI, or any OpenAI-compatible endpoint — including
    fully local engines like **Ollama** and LM Studio via a custom URL.
    Write-only API key, connection test, and a one-click **Rebuild
    index** with live progress; documents re-embed automatically as
    they're created and edited.
  - **Respects every permission**: space visibility, private-space
    groups, and draft access are enforced on semantic hits exactly like
    keyword hits. The public site stays keyword-only by design (no
    per-query provider cost from anonymous traffic).
  - **Degrades gracefully**: no pgvector, no provider, or a provider
    outage all leave keyword search working exactly as before.
- The bundled docker-compose files now use the `pgvector/pgvector:pg16`
  PostgreSQL image (a drop-in superset of `postgres:16` — existing data
  volumes upgrade in place).

## [0.48.0] - 2026-07-19

### Added
- **Claude connector: the full editing toolbox.** The MCP API now knows —
  and grants access to — everything the in-app editor can do:
  - New **`writing_guide` tool**: the complete authoring reference for
    every rich block (callouts, tabs, accordions, interactive checklists,
    Mermaid and PlantUML diagrams, decision trees, video and website
    embeds, auto-filterable tables) with exact markdown syntax. The server
    instructions tell Claude to consult it before writing, so connector-
    authored documents use the same block vocabulary as the editor.
  - **`update_doc` can now publish** a draft (approval-aware: approvers
    and admins publish immediately; an editor's publish attempt queues a
    `publish` change request for review in strict mode, exactly like the
    app), **change the document type**, and **move a document to another
    space** (edit access required on both sides).
  - Publishing via the connector fires the same webhooks and subscriber
    emails as publishing in the app, and audit entries distinguish
    publish from edit.

## [0.47.0] - 2026-07-19

### Added
- **Editable email templates** (Settings → Notifications → **Email
  templates**). Every alert email CompassDocs sends is now a template an
  admin can customize:
  - Five templates: document published/updated (space subscribers),
    announcement blasts, comment @mentions, acknowledgement requests and
    reminders, and workflow-event email channels.
  - **Edit in the doc editor** — the same rich text editor used for
    documents, with a live **preview** that renders your draft with
    realistic sample values as you type.
  - **Dynamic tags** like `{{doc_title}}`, `{{actor_name}}`, and
    `{{doc_url}}` are replaced with the real values when each email is
    sent. An **Insert tag** menu in the editor toolbar drops them at the
    cursor, and each template lists exactly which tags it supports;
    unknown tags are left visible so typos are easy to spot.
  - **Reset to default** restores the built-in copy with one click, and a
    "Customized" badge shows at a glance which templates have been
    changed. Saving a template that matches the default simply clears the
    override.
  - Custom bodies are markdown, rendered through the same sanitized,
    brand-accented HTML pipeline as newsletters — plain-text parts are
    generated automatically, and untouched installs keep sending exactly
    what they always have.
  - Template edits and resets are audited (`settings.email_template`,
    `settings.email_template_reset`).

### Changed
- Announcement, mention, subscriber, acknowledgement, and workflow-event
  emails now render markdown (bold, links, quotes) in their HTML parts
  instead of fixed hand-built markup.

## [0.46.0] - 2026-07-19

### Added
- **Central compliance portal** *(enterprise, Settings → Compliance)*. One
  place to run the whole policy-acknowledgement program:
  - **KPIs**: policies requiring acknowledgement, overall compliance %,
    fully-compliant people, and outstanding acknowledgements.
  - **Policy progress** — every ack-required document with its progress bar,
    revision date, and last-reminder time; expand any row to see exactly
    **who has acknowledged and who's pending**, and download the per-policy
    CSV record.
  - **Request acknowledgement** — pick any published document and click one
    button: it starts requiring acknowledgement, and everyone who can see it
    gets a **targeted dashboard notice and an email** with a direct link.
    Compliance emails are sent regardless of personal notification settings.
  - **Remind** — one click notifies only the people who still haven't
    acknowledged (with an hourly cooldown so nobody gets spammed), stamped on
    the policy row.
  - **People view** — each person's required/acknowledged counts with a
    Compliant / outstanding badge.
  - **Export CSV** — the full portal-wide compliance matrix (policy × person
    with timestamps) for auditors.
  - Everything is audited (`ack.requested`, `ack.reminder_sent`).

## [0.45.0] - 2026-07-19

### Added
- **Knowledge-base analytics.** A full analytics dashboard (sidebar →
  **Analytics**, approvers and admins) showing how the knowledge base is
  actually read, searched, and used:
  - **KPI strip** with period-over-period deltas: total views, unique
    viewers, average time on document, documents viewed, searches, searches
    with no results, downloads, and public-site views (internal vs external
    share).
  - **Views over time** chart (all views, public-site views, and daily
    active users) with hover details.
  - **Trending documents** (biggest gains vs the previous period), **most
    viewed** (views, uniques, avg time, downloads), and **least viewed**
    published documents — the ones to refresh, promote, or retire.
  - **Search analytics**: top searches (including Ask AI questions) and
    **searches that found nothing** — your content gaps, each linked so you
    can run it yourself.
  - **User engagement** (most active readers with time spent) and **author
    analytics** (docs, reach, views per doc).
  - **Recent activity** feed of views, searches, and downloads.
  - **Filters** for date range (7d/30d/90d/1y), space, category, author, and
    tag — and **click any document for a drill-down** (daily chart, totals,
    top readers).
- **The data behind it**: privacy-conscious view tracking on document pages
  (time-on-page via visibility-aware heartbeats, capped at 30 minutes;
  anonymous tracking only on the public site), search capture across app
  search, Ask AI, and public search (typing bursts collapsed), and download
  counting for real file attachments (inline images excluded). Analytics
  never blocks or slows reading — every write is fire-and-forget.

## [0.44.0] - 2026-07-19

### Added
- **SCIM provisioning** *(enterprise)*. CompassDocs is now a SCIM 2.0 service
  provider, so Microsoft Entra ID (or any SCIM client) can manage the user
  lifecycle automatically — new hires appear, name/email changes flow through,
  and departed employees are deactivated without anyone touching Settings:
  - Endpoints under `/api/scim/v2` (ServiceProviderConfig, ResourceTypes,
    Users with `eq` filtering and pagination, and Entra-compatible PATCH —
    including string booleans and both path/no-path operation forms).
  - **Setup in Settings → Single sign-on**: copy the tenant URL, generate the
    secret bearer token (shown once, stored only as a SHA-256 hash, rotatable),
    and toggle the endpoint on/off. The card shows when Entra last called.
  - Provisioned users arrive as **Viewers** who sign in via SSO — the SSO
    login links them by externalId first, then by email. **Deactivation is
    immediate** (live sessions are revoked) and **deletes are soft**: accounts
    are disabled, never destroyed, so authorship and audit history survive.
  - Every provisioning action lands in the audit log (`scim.user_create`,
    `scim.user_update`, `scim.user_disable`, `scim.user_enable`, plus token
    generation and enable/disable).
  - Group provisioning intentionally stays with Entra group sync (richer
    membership data); the SCIM `/Groups` surface answers politely.
  - Requires an enterprise license with the `scim` entitlement — existing
    enterprise licenses already include it.

## [0.43.1] - 2026-07-19

### Changed
- **One-click block buttons.** The "+ Block" dropdowns are gone: both the
  rich-text toolbar and the Markdown tab now have a row of icon buttons
  (callout, tabs, accordion, checklist, Mermaid, PlantUML, decision guide,
  video, website embed — plus table in Markdown mode), each with a tooltip.
- **Icons instead of emoji.** Callout headers (note/info/tip/warning/danger)
  now use crisp line icons matching the rest of the UI, in both the reader
  view and the editor; the video and embed fallback notices follow suit.

## [0.43.0] - 2026-07-19

### Added
- **Rich blocks are now first-class in the rich-text editor.** The blocks
  introduced in 0.42 no longer appear as raw directive text in WYSIWYG mode:
  - **Callouts** edit as live colored boxes — pick the kind (note/info/tip/
    warning/danger) from a dropdown, type the title inline, write rich
    content inside.
  - **Accordions** edit as titled sections with an inline title field.
  - **Tab groups** edit as stacked, titled panels (each panel fully
    editable); readers still get real tabs.
  - **Mermaid, PlantUML, and decision fences get a live preview** rendered
    right under the code while you type (debounced).
  - **Checklists are native task lists** — click to tick, `- [ ]` GFM under
    the hood, nestable.
  - **Video and website embeds** appear as preview cards with change-URL and
    remove controls.
  - A **“+ Block” menu** in the toolbar inserts any of them (callout, tabs,
    accordion, checklist, diagrams, decision guide, video, embed).
  - Everything still round-trips through the exact same Markdown directives —
    switch freely between Rich text and Markdown modes; storage, diffs,
    export, and the public site are unchanged.

## [0.42.0] - 2026-07-19

### Added
- **Rich document blocks.** Ten new building blocks for documents, all
  authored in plain Markdown (with an **Insert block** menu in the editor's
  Markdown tab) and rendered everywhere documents appear — including the
  public site and the editor's Preview:
  - **Mermaid diagrams** — ` ```mermaid ` fences render flowcharts, sequence
    diagrams, Gantt charts, and more, right in the page (rendered locally in
    the browser, light- and dark-theme aware).
  - **PlantUML diagrams** — ` ```plantuml ` fences render via a PlantUML
    server (plantuml.com by default; point `COMPASSDOCS_PLANTUML_SERVER` at a
    self-hosted server to keep diagram text in-network, or set it to `off`).
    Results are cached; dark mode gets a matching theme.
  - **Callout blocks** — `:::note`, `:::tip`, `:::info`, `:::warning`,
    `:::danger`, each with an optional custom title.
  - **Tabs** — `::::tabs` with `:::tab[Title]` panels, for
    per-platform instructions and side-by-side variants.
  - **Accordions** — `:::details[Section title]` collapsible sections.
  - **Embedded videos** — `::video{src="…"}` for YouTube (privacy-enhanced
    no-cookie player), Vimeo, Loom, uploaded video attachments, and direct
    video files, with an optional caption.
  - **Website embeds** — `::embed{src="https://…" height="500"}` shows a live
    page in a sandboxed frame (dashboards, status pages, forms).
  - **Interactive checklists** — GFM task lists (`- [ ]`) are now clickable
    for every reader; progress is saved per document on their device and
    never modifies the document itself.
  - **Decision trees** — ` ```decision ` fences define a question-and-answer
    flow (`id: question` + `- Answer -> target` lines) that readers walk
    through one step at a time, with a breadcrumb of choices, back/start-over
    controls, and a highlighted recommendation at the end.
  - **Tables with filtering** — every Markdown table with 4+ rows gets a
    filter box and click-to-sort headers (numeric-aware), automatically.

## [0.41.0] - 2026-07-19

### Security
- **Credentials are now encrypted at rest.** The SMTP password, Anthropic API
  key, SSO client secret, backup credentials (S3 secret key / Azure connection
  string), and custom TLS private key are sealed with AES-256-GCM under a
  master key that never touches the database. The key comes from the
  `COMPASSDOCS_SECRET_KEY` environment variable (32 bytes as 64 hex or 44
  base64 characters — recommended), or is auto-generated on first boot into a
  `0600` key file inside the uploads volume (`COMPASSDOCS_KEY_FILE` overrides
  the location). Existing plaintext values are migrated in place on upgrade;
  no re-entry needed. **Keep a copy of the key (or key file) somewhere safe
  that is not your backup bucket** — it's required to restore encrypted
  backups on a new host.
- **Session tokens are stored hashed.** The sessions table now holds the
  SHA-256 of each cookie token instead of the token itself, so a leaked
  database can't be replayed as a login. Existing sessions are migrated in
  place — nobody gets signed out by the upgrade.
- **Backups are encrypted.** New backups are written (and mirrored off-site)
  as `.dump.enc` files — AES-256-GCM under the same master key — and the
  plaintext dump never rests on disk. Restore transparently handles both
  encrypted and older plaintext backups.
- **Login throttling.** Five failed attempts for the same account+IP within
  15 minutes locks that pair out for 15 minutes (HTTP 429 with `Retry-After`);
  30 failures from one IP across any accounts locks the IP. Wrong two-factor
  codes count too, and each lockout is recorded in the audit log
  (`auth.lockout`). Successful logins clear the counter.
- **Security headers on every response**: `Strict-Transport-Security`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy`, a restrictive
  `Permissions-Policy`, and an anti-clickjacking Content-Security-Policy
  (`frame-ancestors 'self'`). The Outlook task pane keeps a carve-out so it
  stays embeddable by Outlook's own origins — the add-in is unaffected.

## [0.40.0] - 2026-07-19

### Added
- **Enterprise-grade versioning.** The version history page is now a full
  revision explorer:
  - **Compare any two versions** — pick A and B from the timeline and see a
    **side-by-side or inline diff** with line numbers, added/removed counts,
    word-level change highlighting inside modified lines, and long unchanged
    runs folded behind a "show" control. Title changes are diffed too.
  - **Restore a previous version.** One click makes an older version the
    current one — as a *new* version on top of the history (nothing is ever
    rewritten), stamped with who restored it and which version it came from
    (a "Restored" badge in the timeline). Restores respect the approval
    workflow: on a published document, editors in strict mode submit the
    restore to the review queue instead of applying it directly.
  - **Change notes.** The editor has a "Change note" field, so every save can
    say *why* it happened; notes appear in the version timeline and survive
    the review queue (approved changes keep the submitter's note and record
    the approver). Every version already records who made it and when.
- **Draft branches.** Editors can branch any document into a private working
  copy (branch button on the document page, or from Version history). The
  branch is invisible in spaces, search, dashboards, and Ask AI, can never be
  published directly, and carries a banner linking back to the original with
  **Merge into original** (with an optional change note) and **Discard**
  actions. Merging follows the approval workflow — approvers/admins merge
  instantly (the branch then moves to the Trash), while editors in strict
  mode submit the merge for review and keep the branch until it's approved.
  A live-branch notice on the source document links to its branches.
- **Audit events** for the new flows: `document.restore_version`,
  `document.branch_create`, and `document.branch_merge` (with actor, target,
  and IP, like every other audit entry).

## [0.39.0] - 2026-07-19

### Added
- **Outlook add-in.** CompassDocs in the Outlook ribbon (Windows, Mac, and
  web; Microsoft 365 / Outlook 2016+): a task pane with keyword search, Ask
  AI with cited sources, and recent documents — and while composing email,
  **Insert link** on any result plus **Insert answer into email** under AI
  answers, dropped at the cursor with a sources footer. The pane is served
  by your own workspace (same origin, same session, same permissions) and
  signs in through an Office dialog that supports both passwords and SSO.
  Admins download a manifest generated for their workspace's address
  (Settings → Workspace → Outlook add-in) and deploy it via the Microsoft
  365 admin center's Integrated apps — re-downloading later updates the
  add-in in place. See the docs guide: Guides → Outlook add-in.

## [0.38.0] - 2026-07-18

### Added
- **Comments on documents.** Every document now has a discussion thread:
  any signed-in user who can see a document can comment on it. Threads
  follow the document's access rules (private-space documents keep their
  comments private), and comment activity is recorded in the audit log.
- **@Mentions with notifications.** Type `@` in the composer to mention a
  teammate (autocomplete from active users). Mentioned users are notified
  two ways: an **email** containing the comment and a link to the document
  (respects each user's notification-email switch), and a **dashboard
  notice** visible only to them with a "View document" button (dismissible,
  auto-expires after 14 days). Self-mentions don't notify.
- **Workplace-safety controls** (Settings → Workspace → Comments):
  - a workspace-wide **on/off switch** — turning comments off hides all
    threads immediately without deleting anything;
  - a **restricted-words list** (case-insensitive; single words match on
    word boundaries, phrases as substrings) — comments containing a listed
    term are rejected with a clear message;
  - **admin moderation**: admins can remove any comment (authors can remove
    their own). Removed comments keep their slot with a "removed" placeholder,
    and the removed text is never sent to clients again.

## [0.37.0] - 2026-07-17

### Added
- **Favicon link chips.** External links in rendered documents and
  newsletters display as a soft chip with the target site's **favicon**
  beside the link text. Icons are fetched once server-side through a cached,
  signed-in-only proxy (public-looking https hosts only — IP literals and
  internal names are refused), so readers never touch the external site just
  by viewing a page. Internal links stay plain; in the editor, external
  links show a chip with an ↗ marker.
- **Header image top padding.** An optional 5 / 10 / 15 px gap above the
  newsletter banner (Settings → Newsletter), reflected in the mini-preview.

### Fixed
- **Color panel automatic text color now survives email delivery.** The
  panel's ink was set on the wrapper div only, which many mail clients
  (Outlook in particular) don't inherit into paragraphs — so white-on-navy
  in the editor arrived black-on-navy in the inbox. The renderer now stamps
  the panel's text color explicitly on every text element inside the panel
  (paragraphs, headings, lists, cells), while highlighted headings keep
  their own dark ink and explicit colors still win.

## [0.36.0] - 2026-07-17

### Added
- **More newsletter appearance controls** (Settings → Newsletter). A
  **header background color** (behind the banner, or behind the default bar
  — the workspace name's ink flips automatically to stay readable); a
  **header image scale** slider (20–100%, centered) so a masthead doesn't
  have to span the full column; and an **outer background** for the area
  around the content card — any color plus an optional subtle tiled
  **texture** (dots, grid, or stripes; served from the app so they render
  in inboxes). A live mini-preview on the settings page shows the combined
  result.

### Changed
- **The editor toolbar is now sticky.** Editing long documents or
  newsletters no longer means scrolling back to the top for formatting —
  the toolbar pins to the top of the window while the content scrolls, in
  both the document and newsletter editors.

## [0.35.0] - 2026-07-17

### Added
- **Newsletter email appearance** (Settings → Newsletter). Admins set the
  email's **content width** (480–900 px, default 640) and can upload a
  **custom header banner** — a masthead image that replaces the default
  logo + workspace-name bar at the top of every newsletter. Remove it to
  return to the default. Applies to test, manual, and scheduled sends.
- **Archive newsletters to a space.** Pick an archive space in the draft
  window and every send files a published copy as a document in that space
  (titled with the subject, tagged `newsletter`) — past issues become
  searchable in the knowledge base. Works for scheduled sends too, and the
  activity thread records the archived document.

### Fixed
- **Image size slider survives dragging.** Grabbing the slider no longer
  makes it vanish after the first pixel (the first change used to steal
  focus and drop the image selection, so the click position became the
  size). The drag now previews live, the image follows to the release
  point, and the controls stay put for repeat adjustments.

## [0.34.0] - 2026-07-17

### Added
- **Tables in the editor.** Insert a 3×3 table (with header row) from the
  toolbar; inside a table, extra controls add/delete rows and columns or
  remove the table. Simple tables store as portable GFM pipe Markdown; the
  new **transparent table** toggle strips all borders and shading — an
  invisible layout grid for side-by-side content (shown as dashed guides
  while editing, invisible to readers and in email).
- **Heading highlights.** With the cursor in an H1–H3, pick a pastel
  background from the toolbar palette. Highlighted headings render as a
  colored pill with automatically dark text — in documents, on the public
  site, and in newsletter emails.
- **Color panels.** A colored container block (the free-form sibling of the
  code and email blocks): wrap any content — text, images, lists, buttons —
  on one of nine backgrounds. The text color **auto-contrasts** with the
  chosen background (white on deep colors, ink on pastels), with an explicit
  Dark/White override.
- **Font choices.** A small set of email-safe fonts — Default, Serif
  (Georgia), Typewriter (Courier), Rounded (Trebuchet) — applied per
  selection, rendering identically in the app and in inboxes.
- **Side-by-side photos.** Images are now inline: size two photos to ~45%
  each and they sit next to each other in one paragraph — in the editor, on
  document pages, and in newsletter emails (the width token becomes a real
  width in email HTML). For finer control, use a transparent table.
- **Image size slider.** The S/M/L/Full presets became a 10–100% slider
  (5% steps) with a live percentage readout.
- **Newsletter email attachments.** Attach up to 5 files (5 MB each) to a
  newsletter; they're sent WITH the email as real MIME attachments — on test
  sends, manual sends, and scheduled sends. Managed on the newsletter page
  by anyone who can edit it; blobs are cleaned up on delete.

## [0.33.0] - 2026-07-16

### Added
- **Richer editing toolbar** (documents and newsletters). New tools:
  **underline**, **text alignment** (left / center / right per paragraph or
  heading), **indent / outdent** (nests list items when inside a list),
  **clear formatting**, a **format painter** (copy formatting from one spot,
  apply it to the next selection), and a one-click **divider**. Every toolbar
  button now shows a proper tooltip. Formatting Markdown can't express is
  stored as small sanitized HTML islands inside the Markdown — it round-trips
  through the raw Markdown view, renders on document pages, the public site,
  and in newsletter emails, and is scrubbed against an allowlist (tags,
  attributes, and CSS properties) everywhere it's rendered.
- **Newsletter content blocks.** The newsletter composer gains
  email-specific blocks: **images** (upload, paste, or drag in — hosted at
  unguessable public URLs so they display in recipients' inboxes),
  **call-to-action buttons** (accent-colored, editable label + URL),
  **dividers**, and **spacers** (three sizes, shown as a striped bar while
  editing, pure whitespace in the email).
- **Scheduled sends.** Approved newsletters can be scheduled for a date and
  time; the app delivers within a minute of the chosen moment (works across
  restarts and multiple instances — the claim is atomic, so no double
  sends). Scheduling and cancelling land in the activity thread and the
  audit log, and the list shows when each approved piece will go out.
- **Newsletters on the dashboard.** A sent newsletter appears as a card on
  every user's dashboard for three days (counted in the sidebar's unread
  badge) until that user dismisses it. Sent newsletters are now readable by
  every signed-in user; the editorial thread stays with the newsletter crew.
- **Choose the From address.** Admins curate a sender list under Settings →
  Newsletter (`Name <address@domain>` entries); each newsletter can pick one
  of them — for test sends, manual sends, and scheduled sends alike — or
  keep the workspace SMTP default.

## [0.32.0] - 2026-07-16

### Added
- **Newsletter editorial workflow.** Newsletters moved out of the admin
  console into a dedicated **Newsletter workspace** (sidebar → Newsletter)
  with a draft → review → approve → send lifecycle. Access is a per-user
  capability — **Contributor** (write drafts and submit for review) or
  **Approver** (also review, comment, edit directly, approve, and send) —
  granted under Settings → Newsletter, with admins always having full
  access. Each newsletter can optionally be restricted to specific
  approvers; leaving the list empty lets any approver act. Approvers can
  add comments and suggestions to an activity thread, edit the content
  directly, send a piece back to the author with required notes, or
  approve it for sending; approved content locks for the author. Review
  requests and decisions are emailed to the people concerned (best-effort,
  when SMTP is configured), the full editorial trail lives in the piece's
  activity thread, and submissions, decisions, sends, and deletions are
  audited.

### Changed
- **Settings → Newsletter** is now the access roster (who can contribute
  or approve) instead of the composer; writing and sending happen in the
  Newsletter workspace. Existing sent newsletters appear in the
  workspace's history unchanged.

## [0.31.0] - 2026-07-16

### Added
- **Directory attributes as fields or tags.** Every custom directory
  attribute now has a display type: **Field** (label + text value — office
  location, employee ID, extension) or **Tags** — comma-separated values
  rendered as badge chips, ideal for skills, certifications, or
  technologies. Pick the type when creating an attribute (Settings →
  Directory) or flip it anytime; tags render on directory cards, in list
  columns, and on profile pages, in light and dark themes.

## [0.30.0] - 2026-07-16

### Added
- **Email template blocks.** Documents can now hold copy-paste email
  templates in a dedicated block — the email sibling of the code block.
  Write an ` ```email ` fence (or click the new **✉ Email template** button
  in the rich editor, which inserts a starter with a distinct in-editor
  look), and readers see a letter-style card: leading `Subject:` / `To:` /
  `Cc:` / `Bcc:` lines become styled envelope fields, the body renders in a
  normal reading font, and **Copy subject / Copy body / Copy all** buttons
  make pasting into a mail client one click per part. Works on the public
  site and in dark mode.

## [0.29.0] - 2026-07-16

### Added
- **Categories within spaces.** Admins can define ordered categories per
  space (Settings → Spaces → Edit → Categories); writers pick one in the
  document editor, and the space page renders documents grouped into
  sections with uncategorized docs under "General". Deleting a category
  keeps its documents; moving a document to another space clears its
  category (or keeps it when the target has the same category id).
- **In-space search.** Every space page gets a search box scoped to that
  space — debounced, keyword-highlighted results that respect visibility
  and draft rules, replacing the document grid while a query is active.
- **App-wide page width as an account preference.** The Normal / Wide /
  Full choice from document pages now applies to the whole app (dashboard,
  spaces, search, directory, links, settings) and is stored on your account
  — set it under Manage account → Preferences or with the toggle on any
  document. **Wide is the default** for new and existing users.

### Changed
- **Icon action buttons on documents.** Print/PDF, History, Edit, and
  Delete are now clean icon buttons (printer, clock, pencil, trash) with
  tooltips and accessible labels.
- Every screen now shares the same page container — consistent width,
  padding, and spacing across the app and settings pages.

## [0.28.0] - 2026-07-16

### Added
- **Unread-announcements badge.** The sidebar's Dashboard entry now shows a
  count of active announcements you haven't dismissed yet (a dot when the
  sidebar is collapsed), clearing as you dismiss them.

### Fixed
- **Announcements are now legible in dark mode.** Info blocks rendered
  dark-on-dark titles and the warning/critical blocks stayed bright; all
  three severities (dashboard block, read-confirmation banner, and the
  admin screen's chips) now have proper dark-theme colors.
- The theme toggle's emoji (☀️/🌙/🖥️) are replaced with the app's icon set
  (Sun / Moon / Monitor).

## [0.27.0] - 2026-07-16

### Added
- **Organization newsletter.** Compose a rich email under **Settings →
  Newsletter** using the **same editor as documents** (headings, lists,
  links, quotes, code, tables) and send it through your SMTP settings as a
  **branded HTML email** — your logo and accent color in the header, the
  subject as the title, a plain-text fallback, and a "Sent by …" footer.
  **Send test to me** delivers a preview to your own inbox without recording
  anything; real sends go to **everyone** or to **selected groups**
  (individual messages, deduplicated, 1000-recipient cap), are listed in a
  send history with recipient counts, and land in the audit log. Relative
  links in the content are rewritten to absolute so they work from inboxes.

## [0.26.0] - 2026-07-16

### Added
- **Organization announcements.** Admins can post messages that appear in a
  colored block at the top of **every user's dashboard** (Settings →
  Announcements): a title, a message, an Info / Warning / Critical severity,
  and an optional auto-hide after 1–30 days. Users can dismiss a message for
  themselves; admins can archive (and restore) it for everyone — personal
  dismissals survive. Optionally, a post is **also delivered** through the
  channels you already configured: **email via SMTP** to everyone or to
  selected groups (targeting affects the email only — the dashboard block
  always shows for all users), and **chat webhooks** via a new
  `announcement.posted` event (Webex, Teams, Slack, generic, email
  channels). Posts, archives, deletes, and email counts are audit-logged.

## [0.25.0] - 2026-07-16

### Changed
- **One "Manage account" page.** The personal settings that were spread over
  four little pages — notification preferences, security & MFA (two-factor
  auth and active sessions), password change, and API tokens / connected
  apps — now live together on a single account page with a profile header
  and quick section shortcuts. Click **Manage account** (or your name) at
  the bottom of the sidebar. Old `/account/*` URLs redirect to the right
  section, and the focused set-a-new-password page still appears when a
  password change is required at sign-in.

## [0.24.0] - 2026-07-16

### Added
- **Easier workspace logos.** Settings → Workspace now offers two new ways to
  set your logo alongside the existing image-URL field: **fetch your
  website's icon** (type `yourcompany.com` and CompassDocs grabs and caches
  the site's favicon), or **upload an image** (PNG/JPEG/GIF/WebP/ICO up to
  1 MB — no SVG, same script-safety policy as attachments). Fetched and
  uploaded logos are stored in the uploads volume (so they're in your
  backups and survive site redesigns), served from a public route so the
  login page and public site show them pre-auth, and a **Remove logo**
  button returns to the compass mark. Changes are audit-logged.

## [0.23.0] - 2026-07-16

### Added
- **Per-space edit rights.** Admins can now restrict who may *author* in a
  space — create, edit, move, or trash documents and manage attachments —
  independently of who can read it. Each space's **"Who can edit"** setting
  (Settings → Spaces) offers **All editors** (default) or **only selected
  people and/or groups** (manual or Entra-synced). An org-wide switch,
  **"All editors can edit all spaces"** (on by default, so nothing changes on
  upgrade), ignores all per-space lists when enabled. Only admins can change
  grants or the switch; admins always retain edit access; approvers still
  review queued changes; anyone with view access can still read and suggest.
  Enforced server-side everywhere — pages, APIs, and the Claude connector —
  and the UI follows: the Edit button disappears and restricted spaces drop
  out of the new-document and move-to-space pickers.

### Fixed
- Deleting an attachment now requires edit access to the document's space
  (previously any editor could delete any attachment by id).
- Restoring a document from the Trash now requires edit access to the space
  it returns to.
- Settings → License now labels the support entitlement "Dedicated support
  (48-hour response)" to match the current plans.

## [0.22.0] - 2026-07-16

### Added
- **Quick links launchpad.** A new **Links** page in the sidebar gives every
  signed-in user shortcuts to the external tools your org uses (HR portal,
  status pages, ticketing…). Admins curate it under **Settings → Links**:
  - **Categories** to organize links into sections, with reordering; deleting
    a category moves its links back to "General".
  - **Group-based visibility** per link — show a link to everyone, or only to
    members of selected groups (manual or Entra-synced). Enforced
    server-side, including the icon.
  - **Icons three ways**: the site's favicon fetched and cached
    automatically when you save (with a re-fetch button), your workspace
    brand logo, or a custom uploaded image (PNG/JPEG/GIF/WebP/ICO, 1 MB max —
    no SVG, same script-safety policy as attachments). Links without a usable
    icon get a letter tile in your accent color.
  - Everything is audit-logged (`link.created` / `link.updated` /
    `link.deleted`, category events, icon uploads).

## [0.21.1] - 2026-07-16

### Fixed
- **Settings → License now lists the Policy acknowledgements entitlement.**
  0.21.0 shipped the feature but forgot to add it to the entitlement list in
  the admin license console, so admins couldn't see whether their license
  granted `policy_ack` (it showed no row at all). The row now appears with
  the usual Enabled / Not licensed / Not in build status.

## [0.21.0] - 2026-07-16

### Added
- **Policy acknowledgements** *(enterprise — new `policy_ack` entitlement)*.
  Approvers and admins can require read confirmation on any published
  document. Readers see an **"I've read and understood this"** banner (and a
  dashboard reminder listing everything awaiting them); each confirmation is
  recorded with person, timestamp, and IP in an append-only ledger and the
  audit log. **Editing the document resets everyone to pending** — a revised
  policy must be re-confirmed. A per-document compliance page shows live
  progress and who's outstanding (scoped to the people who can actually see
  the document, so private spaces count only granted groups), with CSV
  export for auditors. Community/unlicensed installs show none of this and
  the APIs return 402.

## [0.20.0] - 2026-07-16

### Added
- **Space subscriptions with email alerts.** Every space page gains a
  **Subscribe** button — subscribers get a short email whenever a document
  in that space is published or updated (including changes landing through
  the review queue and via the Claude connector). Emails go only to people
  who can actually see the space, never to the person who made the change,
  and use the workspace SMTP settings.
- **Admin-assigned group subscriptions.** In Settings → Spaces, subscribe a
  whole group to a space — every member is subscribed automatically as
  membership changes (works with Entra-synced groups). Individuals can mute
  a group-assigned subscription without leaving the group.
- **Account → Notifications**: a personal page listing every subscription
  (with mute/unsubscribe controls and "via group" indicators) plus a master
  "email me" switch.
- **Account ↔ directory linking.** Accounts link to their people-directory
  entry — automatically by SSO identity or email (an **Auto-link directory**
  button in Users & roles; enterprise directory syncs also link on the fly),
  with the link surviving syncs. Article bylines and profile "documents by"
  lists now resolve through the link, so a renamed directory entry no longer
  breaks them.

## [0.19.1] - 2026-07-15

### Added
- The author byline on a document page links to the author's
  [directory profile](https://docs.compassdocs.io/guides/directory/) when
  their name matches a directory entry (hover shows their title). Authors
  without a directory entry stay plain text.

## [0.19.0] - 2026-07-15

### Added
- **The people directory joins the Ask feature.** Questions like "who is the
  head of IT?" or "who handles payroll?" now surface matching people —
  name, title, department, and contact details — alongside document answers.
  With an AI key configured the model cites directory facts as [Directory];
  in keyword mode the people appear as cards. Matches link to their profile.
- **Person profile pages.** Every directory entry gets a profile at
  `/directory/{id}` — photo, title, department, contact links, office,
  assistant, and custom fields — plus **Documents by {name}**: everything
  they've authored, filtered to the spaces *you* can see. Names throughout
  the directory (table, cards, and department views) now link to profiles.

## [0.18.0] - 2026-07-15

### Added
- **Workspace accent color.** Settings → Workspace → Branding gains an accent
  picker (nine presets plus any custom hex). One color re-tints the entire
  product — buttons, links, focus rings, highlights, and tinted surfaces, in
  light and dark themes, on the login page, and on the public site. The full
  color ramp is derived automatically from your single brand color.
- **A real icon picker for spaces.** The 12-emoji row becomes a searchable,
  categorized catalog of ~90 icons (General & docs, Tech & engineering,
  Business & sales, People & culture, Security & operations, Places & misc) —
  type "security" or "training" to find the right one. Any emoji can still be
  typed or pasted by hand.
- **"Ask CompassDocs" now carries your name**: the sidebar entry, the Ask
  page heading, and the dashboard link all say "Ask {your workspace name}"
  (from Settings → Workspace).

## [0.17.1] - 2026-07-15

### Fixed
- **Moving a document between spaces now works.** Changing the Space in the
  editor and saving was silently ignored — the update API never read the new
  space. Moves now apply immediately for approvers/admins (and in open
  approval mode); an editor's move of a published doc in strict mode rides
  along with their change request, applies on approval, and the review queue
  shows a "→ moves to …" badge so approvers see it. The target space must be
  one the editor can see, and moving a doc out of a Public space immediately
  removes it from the public site.

## [0.17.0] - 2026-07-15

### Added
- **Print / Save as PDF.** Every document page — in the app and on the public
  site — gains a **Print / PDF** button that opens the browser's print
  dialog, where "Save as PDF" is built in on every platform. Print
  stylesheets strip the app chrome (sidebar, buttons, breadcrumbs,
  suggestion box) so the output is a clean document: badges, title, byline,
  and content, with images and code blocks kept whole across page breaks.

## [0.16.0] - 2026-07-15

### Added
- **Image sizing.** Select an image in the rich-text editor and pick
  S / M / L / Full from the toolbar (25/50/75/100% of the text column). The
  size travels as a `"w=NN%"` title in standard markdown —
  `![shot](url "w=50%")` — so it renders consistently in the editor, the
  preview, the document page, and the public site, and can be typed by hand
  in the Markdown tab.
- **Click to zoom.** Images on document pages (app and public site) open in a
  full-screen lightbox on click; Esc or another click closes it.
- **Adjustable page width.** Document pages and the editor gain a
  Normal / Wide / Full width toggle (top right). The choice is per-person,
  remembered in the browser, and shared between reading and editing.
- **Alt text for images.** Select an image and click **Alt** in the toolbar
  to describe it for screen readers (and for when the image can't load). The
  description is stored as the markdown alt — `![description](url)` — and can
  also be edited directly in the Markdown tab.
- The rich-text editor toolbar now uses the app's icon set instead of
  emoji/ASCII labels.

### Changed
- **Copy link** on an attachment now copies a plain URL instead of a
  markdown snippet — embedding an image in the doc is done by pasting it
  straight into the editor.

## [0.15.0] - 2026-07-15

### Added
- **Inline images in documents.** Paste a screenshot (or drag one in, or use
  the new 🖼️ toolbar button) in either editor mode and it lands right at the
  cursor — write a step, paste the screenshot, write the next step. The image
  uploads as a document attachment behind the scenes (stored as standard
  markdown `![alt](/api/attachments/…)`), renders in the rich editor, the
  preview, the document page, and the anonymous public site, and respects the
  existing attachment size limit. Starting a brand-new document? The first
  pasted image quietly saves a draft so it has a document to attach to — you
  keep editing and save as usual.

### Fixed
- The attachment **upload** endpoint now enforces space access like every
  other document route — an editor can no longer upload files to a document
  in a private space they can't see.

## [0.14.0] - 2026-07-15

### Added
- **Public site — share spaces with the world, no login.** Space visibility
  now has three tiers: **Public** (anyone on the internet), **Internal**
  (everyone signed in — the default; existing spaces migrate here
  automatically), and **Private** (granted groups). A new anonymous,
  read-only site at `/public` serves the *published* documents of Public
  spaces: a branded landing page, per-space article lists, full document
  rendering with attachments, and rate-limited full-text search scoped to
  public content only. Drafts, suggestions, internal/private spaces, AI
  answers, the API, and the Claude connector all stay behind the login.
- **Settings → Public site**: master switch (off by default — nothing is
  exposed until an admin turns it on; when off every `/public` page 404s
  and public attachments stop serving) and a **search-engine indexing**
  toggle (off = `noindex`, reachable only by link).
- The review queue badges change requests that target a Public space
  ("🌐 Goes public") so approvers know a change lands on the open internet.
- The space editor warns and asks for confirmation before a space is made
  Public.

### Fixed
- Search-result snippets now HTML-escape document text before highlighting,
  so raw HTML in a document body can't be injected into the search page
  (internal search and the new public search both).

## [0.13.0] - 2026-07-15

### Added
- **Private spaces.** Settings → Spaces now has a *Who can see it* control:
  **Public** (everyone signed in — the default, and how every existing space
  keeps behaving) or **Private** (admins plus granted groups only). Private
  spaces vanish for everyone else across the whole product — sidebar,
  dashboard, space/document pages, version history, full-text search, AI
  answers, attachments, the REST API, and the Claude connector all resolve
  the signed-in user's space scope server-side and return 404s that don't
  even leak the space's name.
- **User groups** (Settings → Groups): named sets of users you can grant on
  any number of private spaces. Create/rename/delete groups and manage
  members by hand; every change is audited.
- **Microsoft Entra group sync** *(enterprise, Microsoft 365 directory sync
  entitlement)*: browse the tenant's security groups, import the ones you
  want, and keep membership mirrored with **Sync now**. Members are matched
  to CompassDocs accounts by SSO identity first, then email; group renames in
  the tenant propagate; removing someone in Entra revokes their space access
  on the next sync. Reuses the Settings → Directory app registration
  (GroupMember.Read.All — the one-click setup already grants it).

## [0.12.0] - 2026-07-15

### Added
- **Email alerts (SMTP).** Settings → Notifications gains an **Email (SMTP)**
  section — host/port/encryption/credentials (password write-only), from
  address, and a send-test-email button. Any relay works (Microsoft 365,
  Google Workspace, SES, Postmark, self-hosted). Add an *Email* channel with
  comma-separated recipients and it behaves like every other channel: same
  events, same space scoping, same Test button and delivery status.
- **Two new notification events**: **Document published** (direct publishes
  from the app or the Claude connector) and **Suggestion left** (reader
  feedback, with a preview of the suggestion text).
- **Per-space channel scoping**: each notification channel can be limited to
  specific spaces — leave unchecked for all. #engineering only hears about
  Engineering docs.

## [0.11.0] - 2026-07-15

### Added
- **Chat notifications for the approval workflow.** Settings → Notifications
  lets admins register outgoing webhooks — **Webex**, **Microsoft Teams**
  (Workflows / Adaptive Cards), **Slack**, or generic JSON — for change
  submitted / approved / rejected events, with per-event subscriptions, a Test
  button, and last-delivery status per hook. Deliveries are fired in the
  background and never slow down a save; webhook URLs are stored write-only.
  Notifications fire from the app UI and the Claude connector alike.

## [0.10.2] - 2026-07-14

### Fixed
- **Domain & HTTPS pushes were still rejected (403) even after 0.10.1.** Root
  cause found by reproducing against a real Caddy: Node's fetch marks every
  request `Sec-Fetch-Mode: cors`, so Caddy's admin API demands an allowed
  `Origin` header — and a bare admin config only accepts its own listen
  address. The app now sends `Origin: http://0.0.0.0:2019` (derived from the
  admin URL, with a fallback), which is accepted by old *and* new configs —
  existing installs self-heal on upgrade with no Caddyfile or volume surgery.

### Added
- **TLS smoke test in CI**: every change to the deploy files, Caddy
  integration, or Dockerfile now boots the real HTTPS stack and walks the full
  flow — setup → login → save a domain (internal CA) → assert the config push
  applied and HTTPS actually serves the app, with a clean Caddy admin log.

## [0.10.1] - 2026-07-14

### Fixed
- **Domain & HTTPS settings never reached the reverse proxy.** Caddy's admin
  API rejects requests whose Host isn't in its allowed origins, and ours only
  allowed the listen address — so every config push from the app (Host
  `caddy:2019`) got a 403 and saving a domain silently did nothing. Both the
  bootstrap Caddyfile and the app-generated config now allow `caddy:2019`.
  Existing HTTPS installs: re-download the Caddyfile
  (`curl -fsSL https://raw.githubusercontent.com/mattny20/CompassDocs/main/deploy/Caddyfile -o Caddyfile`),
  pull the new image, then `docker compose up -d --force-recreate caddy` and
  re-save your domain settings.

## [0.10.0] - 2026-07-14

### Added
- **One-click Deploy to Azure.** A "Deploy to Azure" button (README and docs)
  opens a guided portal wizard that launches the full stack — app, Postgres,
  optional Caddy HTTPS — on an Ubuntu VM via Docker Compose. Fully
  configurable: any VM size (native size picker), new or existing virtual
  network, public IP new/existing/none with a DNS label, separate SSH/web CIDR
  allowlists, OS disk type/size, an optional dedicated data disk (formatted
  and mounted as Docker's data root on first boot), edition + license key,
  HTTPS on/off, headless admin bootstrap, and an Anthropic API key. Templates
  live in `deploy/azure/`.

## [0.9.3] - 2026-07-14

### Fixed
- **HTTPS (Caddy) deployments failed to start** with `exec: "run": executable
  file not found in $PATH` — the TLS compose files overrode the Caddy image's
  command without naming the binary. Both TLS compose files now use
  `["caddy", "run", …]`. Existing installs: re-download the compose file (or
  edit the caddy `command:` to start with `"caddy"`), then
  `docker compose up -d`.

## [0.9.2] - 2026-07-14

### Fixed
- **Settings → System showed a stale version** (stuck at 0.5.2) because
  releases since then never bumped `package.json` — the number the app
  displays. The version is bumped again with every release from now on, and
  the release workflow refuses to tag a release whose version doesn't match
  `package.json`, so it can't silently drift again.

## [0.9.1] - 2026-07-14

### Added
- **"Connect Claude — one click" card** on the API tokens page: shows your
  instance's MCP URL with a copy button and the three steps to add it as a
  custom connector in Claude — no docs required.

## [0.9.0] - 2026-07-14

### Added
- **Two-factor authentication (TOTP).** Any user can add an authenticator-app
  code to their password sign-in under *your name → Security*: scan the QR,
  confirm a live code (so a bad scan can't lock you out), save eight one-time
  recovery codes. Password logins then require the current code — or a
  recovery code — after the password. Admins get a **Reset 2FA** escape hatch
  in Users & roles for lost devices; everything lands in the audit log. SSO
  users keep getting MFA from their identity provider.
- **Active sessions.** The Security page lists every signed-in device
  (browser/OS, IP, sign-in time, current device highlighted) with per-device
  **Sign out** and **Sign out everywhere else**.

## [0.8.0] - 2026-07-14

### Added
- **One-click Claude connect.** CompassDocs now ships its own OAuth 2.1
  authorization server for the MCP connector: discovery metadata, dynamic
  client registration, a browser consent screen ("Claude wants to connect →
  Approve"), PKCE-verified token issuance, and rotating refresh tokens. In
  Claude (desktop or claude.ai), just add `https://your-host/api/mcp` as a
  custom connector and click Connect — no tokens to copy, no config files.
  Personal API tokens keep working for clients without the OAuth flow.
- **Connected apps** on the API tokens page: see every app you've approved
  (with last-used times) and disconnect any of them instantly.
- The login page now supports a safe `next` redirect, so the consent flow
  returns you to the approval screen after signing in.

## [0.7.0] - 2026-07-14

### Added
- **Claude connector (MCP).** CompassDocs now ships a built-in MCP server at
  `/api/mcp`. Connect it to the Claude desktop app and Claude can search your
  knowledge base, read documents, draft new articles straight into CompassDocs
  as markdown, and revise existing ones — acting as you, with your role. Edits
  to published documents follow the approval workflow (queued as change
  requests when review is required), and every action is audit-logged.
  Available in every edition.
- **Personal API tokens.** Each user can mint and revoke tokens under
  *your name → API tokens* (`/account/tokens`). Tokens are shown once, stored
  hashed, display last-used times, and the page generates a ready-to-paste
  Claude Desktop config.
- **Run blocks.** Fenced code blocks now render with a header bar — language
  label and one-click **Copy**. Shell-flavored blocks (```bash, ```sh,
  ```powershell, ```run, …) get terminal styling with a **Copy commands**
  button, built for runbooks. Presentation only; nothing executes.

## [0.6.2] - 2026-07-14

### Added
- **One-click setup for the Microsoft 365 directory sync** *(Enterprise)*:
  the same "Set up automatically with Microsoft" flow as SSO, now on
  Settings → Directory. One tenant-admin sign-in creates the app registration
  with the `User.Read.All` and `GroupMember.Read.All` application permissions,
  **grants admin consent**, mints a 24-month secret, and fills in the sync
  configuration — then "Sync now" runs the first import.
- The directory sync panel also shows its client secret's expiry date.

## [0.6.1] - 2026-07-14

### Added
- **One-click SSO setup** *(Enterprise)*: a "Set up automatically with
  Microsoft" button on Settings → Single sign-on. Sign in once as a tenant
  admin (device code — no pre-existing app registration needed) and CompassDocs
  creates the Entra app registration with the right redirect URI, a 24-month
  client secret, and the service principal, then fills in and enables the
  configuration. The one-time token is discarded; no standing Microsoft
  permission is kept. Manual entry still works as before.
- The SSO panel now shows the stored client secret's expiry date when known.

## [0.6.0] - 2026-07-14

### Added — single sign-on (Enterprise)
- **Sign in with Microsoft.** With the `sso` entitlement, the login page gains
  a Microsoft Entra ID sign-in button (OpenID Connect authorization code +
  PKCE, full ID-token validation). Accounts are matched by directory identity,
  linked by email to existing users, or auto-provisioned with a role you
  choose.
- **Settings → Single sign-on**: tenant/client credentials (secret is
  write-only), auto-provisioning with a default role, an email-domain
  allowlist, an SSO-only mode that hides the password form (with a documented
  break-glass path), and a test sign-in button.
- **Works beyond Entra**: an advanced custom-authority setting points the same
  flow at any OIDC provider (Okta, Auth0, …).
- SSO activity lands in the audit log: `auth.sso_login`,
  `user.sso_provisioned`, `settings.sso`.

## [0.5.2] - 2026-07-13

### Added
- **Collapsible sidebar.** A toggle at the top of the left navigation collapses
  it to a slim icon-only rail — every destination stays one click away (with
  tooltips, and a dot in place of numeric badges) while documents and the
  directory get the extra width. Expanding restores the full layout, and the
  choice is remembered per browser.

## [0.5.1] - 2026-07-13

### Changed
- **Crisp SVG icons replace emoji in the UI chrome.** The sidebar, settings
  navigation, and the directory's view switcher / contact rows now use a
  consistent line-icon set (Lucide) instead of emoji — sharper, uniform across
  platforms, and aligned with the brand. User-chosen emoji (like space icons)
  are untouched.

## [0.5.0] - 2026-07-13

### Added — directory v2
- **Multiple views**: Cards, a sortable **List** (click a column header to
  sort), and **Departments** (grouped). The choice is remembered per browser.
- **Column chooser** for the list view — pick exactly which columns you see,
  including custom fields; preferences persist per browser.
- **Assistant links**: connect a person to their assistant; shown on cards and
  as an optional list column.
- **Custom fields**: admins define extra fields (cost center, pronouns,
  extension, …) that appear in the column picker, optionally on cards, and are
  editable per person.
- **Custom-field Graph mappings** *(Enterprise)*: map any custom field to any
  Microsoft Graph user property — including the Exchange custom attributes
  (`onPremisesExtensionAttributes.extensionAttribute1–15`) — and the Microsoft
  365 sync fills it automatically. Manual values for unmapped fields survive
  syncs.

## [0.4.0] - 2026-07-13

### Added
- **People directory.** A new **Directory** page (📇 in the sidebar) gives every
  signed-in user a searchable phone/people directory — name, title, department,
  email, phones, office — with department filtering and profile photos. Admins
  manage entries under **Settings → Directory** (add, edit, hide, remove).
- **Microsoft 365 directory sync** *(Enterprise)*. Connect a Microsoft Entra
  tenant (app registration with admin-consented `User.Read.All`) and the
  directory fills itself: users, titles, departments, phones, and profile
  photos, synced on demand. Junk-account controls included — guests excluded by
  default, optional require-title/require-phone filters, and optional scoping to
  a single Entra group. Requires the new `directory_sync` license entitlement.

## [0.3.5] - 2026-07-13

### Added
- **Anthropic API key in the setup wizard.** Optionally enter the AI key during
  first-run setup to enable AI answers and proofreading immediately — same
  write-only store as **Settings → AI**, where it can be changed later.
- **Update from a source tarball (manual installs).** The **Version & updates**
  panel now shows tarball-based update steps and a direct download link for
  installs running without Docker, using each release's source `tar.gz`.

## [0.3.4] - 2026-07-13

A first-run-experience release: install, activate a license, and set up your
domain + HTTPS entirely from the one-line installer and the setup wizard.

### Added
- **Domain & HTTPS in the setup wizard.** When CompassDocs runs behind its
  bundled Caddy reverse proxy, the first-run wizard now lets you enter your
  domain and pick an HTTPS mode — **Automatic** (Let's Encrypt, public DNS),
  **Self-signed** (internal CA, for LAN / internal DNS), or **Off** — and applies
  it to the proxy immediately. No separate trip to Settings required.
- **One-command HTTPS install.** Pass `COMPASSDOCS_TLS=1` to the installer to
  bring up CompassDocs behind Caddy on ports 80/443 (community and enterprise):
  ```
  curl -fsSL .../install.sh | COMPASSDOCS_EDITION=enterprise COMPASSDOCS_TLS=1 bash
  ```
  New `deploy/docker-compose.tls.ee.yml` provides the enterprise HTTPS stack.
- **Apply an Enterprise license during first-run setup.** The setup wizard (on
  Enterprise builds) has an optional license-key field, so a customer can
  activate Enterprise features right after install — the plain one-line installer
  is all that's needed. The key is validated before the admin account is created.

### Changed
- **Session cookie security is now automatic.** A new `secure_cookies` setting
  (**auto** / always / never) replaces the manual `COMPASSDOCS_INSECURE_COOKIES`
  toggle as the primary control. In the default **auto** mode, the login cookie
  is marked `Secure` over HTTPS and left un-Secure over plain HTTP — matching how
  each request arrives — so a plain-HTTP install no longer hits a login loop with
  no configuration. Choose it in the **setup wizard**, and switch to **Always
  require HTTPS** later under **Settings → Domain & HTTPS** once your certificate
  is installed. `COMPASSDOCS_INSECURE_COOKIES=1` still works (forces insecure in
  auto mode).

## [0.3.2] - 2026-07-13

### Fixed
- **Login loop on plain-HTTP deployments.** Session cookies are `Secure` in
  production, which browsers won't send back over `http://` — so an install
  served at `http://host:3000` bounced every request back to the login page.
  Serving over HTTPS remains the recommendation; for intentional plain-HTTP
  setups (internal LAN/VPN, or a TLS-terminating proxy the app can't detect),
  set **`COMPASSDOCS_INSECURE_COOKIES=1`** to drop the `Secure` flag. Default
  behavior is unchanged (Secure in production).

## [0.3.1] - 2026-07-13

### Enterprise licensing (open-core)
- **License settings page** (Settings → License) showing whether the running
  build is Community or Enterprise, and the status of any applied license key.
- **Offline license verification** — Enterprise licenses are Ed25519-signed
  tokens verified locally against a built-in public key. No license server and
  no phone-home; works air-gapped, with a 14-day grace period past expiry.
- **Open-core edition system** groundwork: enterprise features (SSO, SCIM,
  audit-log export, priority support) are gated by *both* the build and the
  license. The Community edition is unaffected and fully functional on its own.
- Embedded the production license-signing public key.

### Notes
- Enterprise feature implementations ship in the separate Enterprise build; this
  release provides the core-side licensing framework they plug into.

## [0.3.0] - 2026-07-13

The first public release of CompassDocs — an open-source team knowledge platform
for SOPs, technical docs, and policies, with AI-powered search, roles, and an
approval workflow. Self-hosted, AGPL-3.0.

### Knowledge & authoring
- **Spaces** to organize documents by team, product, or topic — create, edit,
  and manage them from the admin console.
- **Four document types** (SOP, technical, policy, how-to) with tags, summaries,
  and per-space browsing.
- **Rich-text editor** (WYSIWYG) with a formatting toolbar, plus a raw Markdown
  mode and live preview — both edit the same document.
- **AI proofreading** for grammar, spelling, and clarity, with apply-or-dismiss
  suggestions.
- **Full-text search** with keyword highlighting and a ⌘K quick-search.
- **Ask CompassDocs** — AI answers grounded in your own documents, with inline
  citations. Falls back to keyword search when no API key is set.
- **Version history** — every change is snapshotted and attributed.
- **Attachments** and inline images, with a configurable size limit.
- **Import & export** the whole knowledge base as front-matter Markdown.

### Governance
- **Roles** — Viewer, Editor, Approver, Admin — with a last-admin guard.
- **Approval workflow** — strict (review-required) or open publishing, with a
  review queue for change requests and suggestions.
- **Trash & retention** — soft-delete with restore and a configurable
  auto-purge window.
- **Audit log** — an append-only record of security- and content-significant
  actions (auth, users, content, settings, backups); secrets are never logged.

### Administration
- **Settings console** — branding, timezone, date/time formats, light/dark/auto
  theme, idle session timeout, and more.
- **AI configuration** — set the Anthropic API key (validated on save) and model
  from the UI.
- **Custom domain & HTTPS** — a bundled Caddy proxy with automatic Let's Encrypt,
  self-signed, or bring-your-own certificates, configured from the console.
- **Backups & restore** — scheduled full-database backups with retention and
  one-click restore, mirrored off-site to S3-compatible storage or Azure Blob.
- **System page** — version, database, storage, and resource usage at a glance.
- **Update checker** — see when a newer release is available, with the upgrade
  command.

### Deployment
- **One-command Docker install** with a browser-based first-run setup wizard.
- **Multi-arch images** (linux/amd64 and linux/arm64), published to
  `ghcr.io/mattny20/compassdocs`.
- **PostgreSQL** storage; the app migrates its own schema on start.
- Also runs manually with Node.js 20+ and PostgreSQL 14+.

[0.5.2]: https://github.com/mattny20/CompassDocs/releases/tag/v0.5.2
[0.5.1]: https://github.com/mattny20/CompassDocs/releases/tag/v0.5.1
[0.5.0]: https://github.com/mattny20/CompassDocs/releases/tag/v0.5.0
[0.4.0]: https://github.com/mattny20/CompassDocs/releases/tag/v0.4.0
[0.3.5]: https://github.com/mattny20/CompassDocs/releases/tag/v0.3.5
[0.3.4]: https://github.com/mattny20/CompassDocs/releases/tag/v0.3.4
[0.3.2]: https://github.com/mattny20/CompassDocs/releases/tag/v0.3.2
[0.3.1]: https://github.com/mattny20/CompassDocs/releases/tag/v0.3.1
[0.3.0]: https://github.com/mattny20/CompassDocs/releases/tag/v0.3.0
