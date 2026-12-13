# The Initiative Hub: Children's Theatre Investment Fund module, integrated plan

Status: integrated plan, 12 December 2026. Plan only; nothing in it is built yet.
For: the Initiative Hub, the private online workspace of the National Children's Theatre Initiative (the Initiative). This plan describes its Fund module.
Covers: the Children's Theatre Investment Fund (the Fund) and the Children's Theatre Advisory Council (the Council).
Built from four planning papers (process `p1`, security `p2`, screens and data `p3`, Tally and records `p4`), a security red-team review (`c1`), a grants practice review (`c2`), the brief (including the user's decisions of 12 December 2026), and in the repository `docs/security-plan.md`, `docs/auth-plan.md`, `src/types.ts`, `src/store.ts`, `src/App.tsx`, `src/ui.tsx`, `README.md`.
People are described by role only. Sample names in section 14 are fictional.

Where the source plans disagreed, this document states the resolution in a "Resolved" note. Anything still needing a choice is an open decision in section 16 (F1 to F28).

---

## 1. Summary for a board member

The Fund gives grants to arts organisations that make theatre for children aged 0 to 12, in three stages: Seed ($10,000 to $20,000), Development ($20,000 to $80,000) and Presentation ($10,000 to $100,000). Organisations express interest through a short public form (Tally). Fund staff load each expression of interest (EOI) into the Initiative Hub, check it against the published eligibility tests, and arrange a conversation (a chat with staff for Seed, a pitch to a Council panel for Development and Presentation).

The Council is a group of independent industry advisers. It is not a committee of the Board and has no decision power. Its members assess EOIs against published criteria and send a recommendation, with reasons, to the Board.

**The Board decides every grant, at every stage and size, including Seed.** Nobody else (not the Council, the CEO or staff) can approve funding in the Initiative Hub. To keep this fast:
- Small requests (Seed, and small Presentation grants that follow a Fund-supported Development grant) come to directors as a "Fund decision" resolution between meetings. Staff prepare it in two clicks from the Council's recommendation; directors read a one-page card for each request on their phone and approve with one tap after two-step sign-in. Target: applicant told within 8 business days of the Council's recommendation.
- Larger requests come to the next Board meeting as a ready-made paper, or by the same fast resolution if urgent. Target: applicant told within 5 business days of the meeting.

Council members get their own logins and see a separate Fund area in the Initiative Hub: their assigned EOIs, a Council library (Charter, conflict of interest policy, assessment guide), a register of recommendations and Board decisions, and a database of funded projects. They never see board papers, board meetings or board people. Fund staff without a board role are walled off the same way. Senior staff (the CEO, who is also the company secretary) hold both.

Everyone who touches an application (Council member, staff member or director) must declare a conflict of interest on that specific application before they can see anything beyond the organisation, project title, key people and partners. A declared or unresolved conflict locks them out of it, and the record of every declaration goes with the recommendation to the Board.

---

## 2. Principles

1. **The Board decides; the Council advises; staff administer.** No state, table, button or function lets anyone other than the Board approve, decline or defer funding. `fund.decisions.decided_by` has a check constraint `= 'board'` and every decision row must cite a closed Board resolution or a certified Board minute.
2. **The database is the control.** Menus, route guards and token claims are conveniences. Every rule holds when someone calls the API directly with a valid session.
3. **Default deny at four levels:** module, role, application assignment, and conflict declaration. Each must allow before a row or file is returned.
4. **Declare before you see.** Before declaring, a person sees only the declaration card: organisation, project title, key people, partners.
5. **Data crosses modules only through named server functions** that copy a fixed, reviewed snapshot (Fund to Board) or a fixed set of outcome fields (Board to Fund). No foreign key from `fund` to `board`, no view joins them, no shared bucket.
6. **Applicant text is untrusted.** It is stored and shown as plain text everywhere, including in Board papers.
7. **Configurable, versioned and logged.** Criteria, stage assessment methods, recommendation rules and amounts live in Board-approved, versioned settings. Every application records the versions applied to it.
8. **Everyone hears back, with reasons**, and every decision has recorded reasons, including when the Board agrees with the Council.
9. **Sized for the pilot.** About $250,000 and 8 to 15 grants a year, run by one or two staff. Version one builds only what the first two rounds need (section 13).
10. **Built to move.** Everything Fund-related sits in the `fund` schema with a `fund_entity_id`, so the Fund can become a separate entity later.

---

## 3. Roles and the access matrix

### 3.1 Roles

Board access levels stay as in `src/types.ts` (`administrator`, `chair`, `secretary`, `director`, `senior_executive`, `guest`, plus `boardMember`). Fund roles are separate: `core.fund_roles.role` in (`fund_manager`, `fund_officer`, `council_chair`, `council_member`, `board_liaison`). Module access is a separate fact: `core.module_grants.module` in (`governance`, `fund`).

| Role | Governance module | Fund module | Typical person |
|---|---|---|---|
| Chair, Director | Yes | No | Board members |
| Company secretary | Yes (`secretary`) | Yes (`fund_manager`) | The CEO |
| Senior executive | Yes (`senior_executive`) | Yes (`fund_manager`) | Senior staff with both |
| Administrator | Yes, accounts only | No | Platform administrator |
| Fund manager | No | Yes | Staff member running the Fund |
| Fund officer | No | Yes | Other Fund staff (optional; the Fund may run with one person) |
| Council chair | No | Yes | Chair of the Council |
| Council member | No | Yes | Industry adviser |
| Board liaison | Yes (`director`) | Yes (`board_liaison`) | A director who attends the Council as a non-assessing liaison (F10) |

Resolved: `p1` and `p3` added `finance_approver`, `co_opted_assessor` and `council_deputy_chair`; `p2` added `guest_assessor`. All are cut from version one (`c2` section 2.1). Payments are released in the accounting system; a broken panel is fixed by the Board appointing a temporary Council member.

Resolved: one role model only, `core.module_grants` plus `core.fund_roles` plus `fund.assignments` (a table, not `p1`'s `application_scope uuid[]`), per `c1` section 2.

A trigger on `core.module_grants` and `core.fund_roles` refuses: a Fund role without a `fund` grant; a `governance` grant for a Council role holder unless `board_member = true`; a Council role for a director without a Board resolution reference on the row; any grant to oneself. Accounts are created only by the admin group (Chair, company secretary, Administrator); the Fund manager raises the request with the Board appointment reference (`c1` 4.5, `p3` OD-UI-11).

### 3.2 Access matrix

Key: RW read and change (state changes through functions only); R read; A act through a function; Own own rows; Asg assigned applications only, after declaring no conflict, not excluded; Snap the Board-side snapshot only, after declaring; Cnt status or counts only; - nothing returned.

| Resource | Chair, Director | Co. sec. / Senior exec | Admin | Fund manager | Fund officer | Council chair | Council member | Board liaison |
|---|---|---|---|---|---|---|---|---|
| Board meetings, packs, minutes, registers, documents | R (existing rules) | RW | - | - | - | - | - | R (as director) |
| Board interests register | Own, R | RW | - | - | - | - | - | Own |
| `board.fund_submissions` and papers | Snap | RW | - | - | - | - | - | Snap |
| Fund decision resolution, vote | Vote (after declaring) | Open for voting, record | - | - | - | - | - | Vote (unless excluded) |
| Intake list (card fields) | - | RW | - | RW | RW | - | - | - |
| Intake raw payload | - | After declaring | - | After declaring | After declaring | - | - | - |
| Organisations, contacts | - | RW | - | RW | RW | - | - | - |
| Declaration cards | Snap | R (assigned or staff) | - | R | R | Asg card | Asg card | Asg card |
| Applications, files, notes | Snap | Asg-style: after declaring | - | After declaring | After declaring | Asg | Asg | Asg (read only, F10) |
| Own conflict declarations | Own (board side) | Own | - | Own | Own | Own | Own | Own |
| Others' declarations (name, category, managed) | Snap summary | R | - | R | R | R (Council) | R for Asg apps | R for Asg apps |
| Declaration free-text notes | - | R | - | R | - | R | Own | Own |
| Exclusions, lifts | - | A (approve lift) | - | A (propose lift) | R | R | - | - |
| Assessments and scores | - | R | - | R | R | RW own, R panel | RW own, R panel after own submitted | - |
| Recommendations | Snap | R | - | R, staff note | R | Finalise | R | R |
| Board submission drafts | - | Open for voting | - | Mark ready | Draft | - | - | - |
| Decision batch status | - | R | - | Cnt | Cnt | Cnt | - | - |
| Decisions and register entries | Board register | RW | - | R | R | R | R (limited if excluded) | R |
| Funded projects | Board summary paper | RW | - | RW | RW | R | R | R |
| Council library | - | RW | - | RW | R | R, upload | R, acknowledge | R |
| Council interests register | - | R | - | R | R | R | Own | Own |
| Criteria and stage settings | Approve versions (Board) | R, activate | - | Draft | R | R | R (in force) | R |
| Council meetings records | - | RW | - | RW | RW | RW | R | R |
| Fund audit view | - | R | - | R | - | Declaration record only | - | - |
| Exports | - | A | - | A | - | - | - (F20) | - |

---

## 4. Process flow

### 4.1 Application states

Resolved: `p1` had 27 states, `p2` 13 different ones, `p4` its own intake states. Version one uses 12 application states (`c2` 2.2). Outcome detail (`conditional`, `partial`) is a field on `fund.decisions`; post-award progress is `fund.funded_projects.status`.

`fund.applications.state`: `received`, `screening`, `on_hold`, `invited`, `in_assessment`, `recommended`, `with_board`, `approved`, `declined`, `deferred`, `withdrawn`, `closed`.

`fund.intake_submissions.status`: `received`, `needs_attention`, `accepted`, `merged`, `discarded` (with `discard_reason` in `spam`, `test`, `duplicate`).

```mermaid
stateDiagram-v2
    [*] --> intake: Tally webhook (verified)
    intake --> discarded: spam, test, duplicate (staff)
    intake --> received: staff declare, then Accept (reference EOI-2027-0001 already sent)
    received --> screening
    screening --> on_hold: information needed (clock paused)
    on_hold --> screening
    screening --> closed: objective ineligibility, letter L2 sent
    screening --> invited: eligible, conversation booked, panel assigned
    invited --> in_assessment: conversation note recorded, info set complete, panel quorate after declarations
    in_assessment --> on_hold: Seed "More information needed"
    in_assessment --> recommended: rule result computed, Council chair finalises
    recommended --> with_board: company secretary opens resolution or places agenda item
    with_board --> approved: Board decision recorded
    with_board --> declined
    with_board --> deferred
    deferred --> in_assessment
    approved --> closed: letter sent, funded project created
    declined --> closed: letter sent
    received --> withdrawn
    in_assessment --> withdrawn
    with_board --> withdrawn
    withdrawn --> closed
```

### 4.2 Steps

| # | Step | Who | State after |
|---|---|---|---|
| 1 | Applicant submits the Tally form. `tally-webhook` verifies the signature and header key, stores the submission (card fields parsed into columns, payload into `fund.intake_payloads`), assigns the reference `EOI-YYYY-NNNN` and sends receipt letter R1 | System | intake `received` |
| 2 | Staff member opens the intake row: sees only organisation, title, key people, partners; declares (section 6). If clear, the payload opens | Fund officer or manager | |
| 3 | Load: match or create organisation (exact ABN), confirm stage and contact, then Accept, Merge into an existing application, or Discard with a reason. Step-up code if the last one is over 15 minutes old | Fund officer or manager | application `received` |
| 4 | Screening against the published objective tests (`fund.eligibility_checks`), overdue reporting check, "not funded" list. Missing information: letter L4, `on_hold` | Fund staff | `screening` |
| 5 | Objective failure only: letter L2 with the failed tests; the closure is listed in the Board's round report. "Not a fit" is never a staff call (section 5.5) | Fund manager approves (self-approval allowed and flagged when one person runs the Fund) | `closed` (`closed_reason = 'ineligible'`) |
| 6 | Eligible: fit reply L1, conversation booked, panel assigned in `fund.assignments` by stage settings. Each assignee gets a task to declare | Fund staff; Council chair confirms panel | `invited` |
| 7 | Conversation held. Staff note recorded within 2 business days (what was said, no merit opinion). Development and Presentation also need the minimum written information set: budget summary, key people, locations (Presentation), eligibility confirmation, collected by an upload link | Fund staff | `invited` |
| 8 | Assessment opens when every assignee has declared and enough are clear to meet `min_responses`. Seed: Recommend / Do not recommend / More information needed plus a comment. Development and Presentation: score each criterion with comments plus an overall recommendation. Members cannot see others' assessments until they submit | Council members | `in_assessment` |
| 9 | Seed "More information needed": question goes through staff to the applicant, clock paused | Fund staff | `on_hold` then back |
| 10 | System computes the rule result from the frozen stage settings. Council chair finalises wording; if the chair's recommendation differs from the rule result, a reason and moderation note are required and both go to the Board. Splits go to the chair or a Council meeting per settings | Council chair | `recommended` |
| 11 | Fund staff complete the Board submission draft (purpose fit line, envelope position, staff comment) and mark it `ready` | Fund officer or manager | `recommended` |
| 12 | Company secretary gets one notification and one click: "Open for voting" (fast route) or "Place on agenda" (meeting route). `submit-to-board` re-validates and copies the snapshot | Company secretary (or senior executive with both modules) | `with_board` |
| 13 | Directors declare per item, then vote (fast route) or decide at the meeting | Directors | `with_board` |
| 14 | `record-fund-decision` writes the outcome back from the closed resolution or certified minute: application, register entry, funded project (if approved), draft outcome letter | System, triggered by the Board record | `approved`, `declined` or `deferred` |
| 15 | Fund staff check and send the outcome letter (O1 to O5) | Fund officer drafts, Fund manager sends | `closed` once sent; approved grants continue in `fund.funded_projects` |

Service levels (published clocks only, `c2` 2.2): acknowledgement (receipt R1, automatic; load within 2 business days), fit reply within 15 business days of load (resolved between `p1` 15 and `p4` 10: under-promise for the pilot), outcome letter within 3 business days of the decision being recorded. Everything else is a due date on a task.

---

## 5. Decision tiers and rounds

### 5.1 Board process tiers (no delegation)

Resolved: `p1`'s `fund_decision_tiers` (with `delegate`) and `p3`'s `fund_process_tiers` are both replaced by `fund.stage_settings` (section 10), which sets assessment method, recommendation rule and whether a request is eligible for the fast route. Every `delegate` artefact in `p1` and `p2` (`delegate` route, `delegate_role`, `fund_delegate_decisions`, `record-delegated-decision`, `board.fund_delegated_decisions`, `decided_by_type = 'delegate'`) is deleted.

| Process | Which requests (recommended, F2) | Board mechanism | Default window |
|---|---|---|---|
| Fast route | All Seed; Presentation up to $20,000 that follows a Fund-supported Development grant | "Fund decision" resolution, item by item, between meetings | 5 business days |
| Meeting route | All other Development and Presentation; any fast-route item with an escalation flag or pulled by a director | `fund_decision` agenda item with a ready-made paper, at the next Board meeting | Board calendar |
| Urgent | A meeting-route request with a time-critical reason recorded by staff | Same fast resolution; any director can pull it to a meeting | 5 business days |

Escalation flags (fixed in code for version one, `c2` section 7): Council chair's recommendation differs from the rule result; commercial applicant; a director conflict that threatens quorum; organisation's approvals in 12 months would exceed the Board's concentration figure (recommended $120,000 or 20 percent of the envelope, F26). Hard stop for every route: an approval cannot exceed funds received or pledged in writing.

### 5.2 Fund decision resolution (fast route)

Built on the existing `Resolution` model in `src/types.ts` and `castResolutionBallot` in `src/store.ts`:
- `resolutions.kind` gains `fund_decision`; new columns `close_rule` (`all_eligible`, `majority_reached`), `window_business_days`; new tables `board.resolution_items` (one per request, with `fund_application_id`, generated motion, `eligible_voters_snapshot`, `outcome`) and `board.resolution_item_ballots` (per item: `approve`, `not_approve`, `abstain`, `take_to_meeting`).
- Each item is a separate resolution in the Board decisions register (`allDecisions()`), with its own outcome, voters and exclusions.
- Each card shows without opening anything: organisation, project, stage, amount, Council recommendation and rule outcome ("3 of 3 recommend"), dissent, conflicts managed, envelope position after approval, conditions, purpose fit line. "Read one-page summary" opens the server-generated PDF.
- "Approve all" (pink) is offered only for items with no dissent, no differs flag and no escalation flag; others must be voted individually. A "Not approve" or "Take to a meeting" on any item moves that item to the next Board meeting rather than treating a split circular as a decline.
- Closing: the resolution closes as soon as the result is final under the constitution, never waiting for the deadline. Default `close_rule = 'all_eligible'` (closes when the last eligible director votes) because a circular resolution normally needs every director entitled to vote; `majority_reached` is built but off until legal advice confirms it (F1, resolved between `p3` and `c2`).
- Eligible voters are frozen when voting opens. It cannot close until every director on the frozen list has declared on that item. A later declaration flags the item for company secretary review; a ballot from a now-conflicted director is set aside and the result re-evaluated against the frozen list minus that director, with the review recorded (`c1` F18).
- If exclusions leave fewer eligible directors than quorum, the item cannot open by resolution; it goes to a meeting and the company secretary follows the constitution (F1).
- Reminders: 48 hours after opening and on the last morning, only to eligible directors who have not voted. Excluded directors get no reminder.
- Step-up: one tap if a two-step code was entered in the last 15 minutes; otherwise one code, then one tap for the whole batch (F11, keeping `auth-plan.md` section 9).

Target times (F22): small request, Council recommendation finalised to applicant notified **8 business days** (1 day to send and open, up to 5 business days voting, 2 days to letter); 7 or fewer is realistic once F1 is settled. Large request: **5 business days after the Board meeting**, using the company secretary's same-day certification of the outcome.

### 5.3 Rounds and between-round decisions

- The Fund stays always open. Seed runs on a rolling basis with no rounds.
- **Seed batches:** a batch is proposed when 3 Seed recommendations are final or 10 business days have passed since the oldest was finalised, whichever comes first. Both numbers are part of the versioned Seed settings, so a change is drafted, approved by the Board and put in force like any other setting (resolved between `p1` monthly and `p3` ad hoc; F4).
- **Development and Presentation rounds:** `fund.rounds` with a cut-off date; an EOI joins the round whose cut-off falls on or after its load date. Recommend two rounds in the pilot year, aligned to Board meetings, moving to quarterly when volume justifies it (F3). Each round has: cut-off, fit replies by, pitch window, Council moderation meeting, Board paper deadline, Board meeting date, applicants told by.
- **Between-round decisions for larger requests:** only by the urgent route above.
- Cut-off dates are published as "to be considered in the next round, express interest by", which keeps "always open" honest.

### 5.4 How the Board receives recommendations

- Fund-only staff never write into `board`. They mark `fund.board_submission_drafts.status = 'ready'`. The company secretary's "Open for voting" or "Place on agenda" runs `submit-to-board` (`c1` F13).
- `submit-to-board` checks: recommendation `final`; `snapshot_hash` matches; declaration record complete for every assignee; caller holds both modules, fresh code, and is not excluded from the application; envelope check. It then copies a fixed snapshot into `board.fund_submissions` (organisation, project title, stage, amount requested and recommended, recommendation, rule result, reasons per criterion, conditions, purpose fit line, Council declaration summary with names, category and how managed, envelope position) and copies the generated one-page PDF into `board-fund-papers`. All crossing fields are plain text with length limits; the motion is generated, never typed.
- The Board paper says plainly when there is no Council recommendation (for example the Council could not form a quorate panel).
- Board to Fund: `record-fund-decision` takes a `board.resolution_items.id` or a certified `board.minutes.id`, checks in the same transaction that it is closed or certified, passed or failed, and covers this application, and copies outcome, amount, conditions and reasons from the board record, not from the caller. When the Board agrees with the Council, `reasons_public` defaults to "The Board adopted the Council's reasons" plus those reasons; when it differs, a reason is required.
- Fund-only staff see batch status only (`sent`, `open`, `closed`, closes by date), never vote counts or exclusion counts (`c1` F14).
- A round report paper (pipeline, decisions, staff closures with reasons, envelope, service levels, conflicts declared, self-approvals) goes to each Board meeting, built per director so excluded lines are replaced by "One request not shown to you because of a declared interest", with totals only for lines shown.

### 5.5 Staff screening is not a merits decision

Staff may close an EOI only for objective failure of a published test (no ABN, not incorporated or statutory, primary audience outside 0 to 12, project outside Australia, an excluded cost type, overdue reporting after a 30-day hold). "Not a fit with priorities" or doubts about quality go to the Council and the Board decides (`c2` 3.1). Resolved: `p4`'s "Reject as ineligible" at intake is removed; intake is accept, merge or discard only. Deferral is a Board outcome; staff never defer.

---

### 5.6 Pitch sessions and Council meetings

Development and Presentation applicants pitch to a Council panel. Pitches are grouped into **pitch sessions** inside the round's pitch window, so the panel meets once for several pitches.

1. **Invite.** When staff invite an application after screening, they choose a pitch session (or, rarely, a separate time). Letter L1 is drafted and each panel member gets a task to declare.
2. **Build the session.** Staff add, remove and reorder pitches on the session page (`/fund/pitches/:id`). Times run back to back at the session's minutes per pitch.
3. **Send invitations.** One action sends letter L6 (pitch session invitation, with the time, place and pitch prompts) to each applicant and a calendar invitation to every panel member in the session.
4. **Track replies.** Staff record each applicant's reply (confirmed, or asked for another time). Council members accept or decline in the Hub; an open invitation shows on their Tasks.
5. **Record attendance.** On or after the day, staff record for each pitch whether the applicant attended, which panel members were present, and any access adjustments. A pitch counts once at least `pitch_min_panel` panel members are present (a stage setting, default 2). Going ahead below the minimum needs a recorded reason. Assessment cannot open until attendance is recorded.
6. **Missed pitch.** A panel member who was not present may still assess, once they confirm in the assessment form that they watched the recording or read the pitch note. The confirmation time is stored on the assessment.

The **Council meeting** follows the pitch sessions. Staff or the Council chair plan it (`/fund/meetings`); the Hub suggests an agenda of applications the panels could not settle (split results, "more information needed", unresolved "Unsure" declarations). Invitations go to every current Council member and the Board liaison; members accept or send an apology. Attendance is recorded after the meeting, with the quorum (more than half of the assessing members) shown. A meeting without a quorum cannot settle recommendations. Past meetings can still be recorded directly.

Tables: `fund.pitch_sessions` (`round_id`, `title`, `date`, `start_time`, `slot_minutes`, `format`, `location`, `recording_available`, `status`, `invited_at`, `held_at`), `fund.pitch_slots` (`session_id`, `application_id`, `starts_at`, `applicant_reply`, `applicant_note`, `applicant_attended`, `panel_present` uuid[], `adjustments`, `below_minimum_reason`, `recorded_at`, `recorded_by`), `fund.invitation_replies` (`context` (`pitch_session`, `council_meeting`), `context_id`, `person_id`, `reply`). `fund.assessments` gains `missed_pitch_attested_at`; `fund.council_meetings` gains `status`, `start_time`, `location`, `invited_at` and an agenda table.

## 6. Conflicts of interest

### 6.1 Per-submission declaration (everyone)

Applies to every Council member, every Fund staff member (including the company secretary and senior executives) and every director involved. Before anything else about the application is visible, the person sees only `fund.declaration_cards` (organisation, project title, key people, partners) and must choose:
- **No conflict**: a signed, timestamped attestation (`attested_at`, wording version shown, `aal2` session flag).
- **Conflict: I will step out**, with a category (`employment`, `board_seat`, `contract`, `close_relationship`, `alliance_link`, `other`) and a short description.
- **Unsure: ask the Council chair or company secretary.**

Resolved: `p1`'s four-level `none / perceived / actual / material` scale and `p3`'s "No interest / Yes with level" are dropped; exactly the three options above are used (`c2` 5.2). Card content follows `p4` and the brief (organisation, title, key people, partners), not `p1`/`p3` (name and title) or `p2` (no title).

Staff declare at load: the intake list shows only card fields; the payload in `fund.intake_payloads` opens only after the loading staff member declares clear on `fund.intake_declarations`. Resolved: `c2` accepted staff seeing everything at intake; `c1` F6 showed this lets a conflicted staff member read the full submission. This plan uses `c1`'s split, which keeps the speed of `c2`'s approach.

### 6.2 Rules enforced in the database

- `fund.conflict_declarations` and `board.fund_declarations` are append-only. No API role has insert, update, delete or truncate. The only writer is `private.declare_conflict(app, choice, category, description)`, which takes no person argument.
- Allowed transitions: none to any choice; `no_conflict` to `step_out` or `unsure`; `unsure` to `no_conflict` or `step_out` only by a resolver record (`resolved_by`, `resolved_at`, `resolution_note`); `step_out` is terminal for that person and application except through a lift.
- `has_declared_clear(app)` is true only if a `no_conflict` declaration exists and no `step_out` or unresolved `unsure` exists at any time.
- `fund.application_exclusions` and `board.item_exclusions`: no delete ever; a lift sets `lifted_at`, `lifted_by`, `lift_reason`; statement-level truncate trigger raises; check constraint `lifted_by <> person_id`. Lifts need two people: Fund manager proposes, company secretary approves, neither being the excluded person (F14).
- Card changes (a new partner added through Merge) bump `card_version` and re-ask everyone who declared.
- One helper `private.is_excluded_any(app)` reads both exclusion tables, so a Board liaison excluded on one side is excluded on the other.
- `finalise-recommendation` and `submit-to-board` refuse unless every assignee has a declaration; a deferred constraint trigger backs this up.

Resolvers for "Unsure" (`c2` 5.2, resolved against `p1`'s Fund manager with CEO): Council member to Council chair; Council chair to company secretary; Fund staff to the CEO (another senior executive if the CEO is the declarant); director to the Chair of the Board; Chair to the deputy chair or the Board.

### 6.3 Late declarations

When a declaration changes to `step_out` or `unsure` after the person has seen papers: access ends on the next request; a `fund.conflict_reviews` row lists which assessments, discussions and recommendation versions they took part in, plus every view and download from `audit.events`; the Council chair (or company secretary if it concerns the chair) records whether the recommendation stands, with reasons, and records a deletion attestation for downloads. The review outcome goes into the declaration record sent to the Board.

### 6.4 Council interests register

- `fund.standing_interests`: each Council member's and Fund staff member's employment, board seats, contracts, close relationships with applicant organisations, Alliance links. Updated at least annually and on change. Separate from the Board's register and never readable on the board side.
- `fund.interest_confirmations`: a confirmation at the start of each round and each Council meeting (`context` `round` or `meeting`, `changes_made`). The member cannot open the round's declaration list until confirmed.
- Automatic pre-match: at load and when a panel is assigned, `private.match_interests(app)` (runs only inside `load-eoi` and `assign-panel`, not exposed) compares normalised (NFKC) organisation, key people and partner names and ABNs against standing interests. Matches create **proposed** exclusions that a staff member confirms; the member still sees the card and must declare (`c1` F38: stops a crafted list of key people silently locking out a panel).
- Annual eligibility declaration: not employed by a Children's Theatre Alliance member organisation; does not work for or sit on the board of an applicant.
- Who sees what: description text only by the declarant, Council chair, company secretary and Fund manager (`fund.conflict_declaration_notes`); other assignees see name, category and "stepped out" (`c1` F10).

### 6.5 Directors

- Directors keep using the Board's existing interests register, which pre-flags them on a Fund item. It does not replace the per-item declaration.
- Directors declare per item on the resolution card or agenda item before its paper opens (`board.fund_declarations`). A conflicted or unsure director is excluded from that item: no paper, no amount, no recommendation, no vote, no minutes discussion (sees organisation and title only, already shown on the card).
- Every board table whose rows concern a Fund application carries `fund_application_id` and a restrictive `not_excluded_board` policy: `fund_submissions`, `fund_submission_files`, `resolution_items`, `resolution_item_ballots`, `agenda_items`, `minutes`, `actions`, `decision_register_entries`, `pack_pages` (`c1` F16). Board search runs under the caller's RLS.
- The Fund side sees no director names or counts per item. Director vote counts and exclusions stay in the Board's register.
- What the Board sees of Council conflicts: names, category and how managed, per decision (F12). Not the free text and not the Council register.

### 6.6 Probity rules for the Council

- Confidentiality undertaking and conflict of interest policy acknowledged before any card opens (`core.people.fund_ack_version` checked by `can_see_application`; a new version re-locks until acknowledged).
- Approaches from applicants are referred to Fund staff and logged (`contact_logged` event on the application).
- Resubmissions: assessors see the previous reasons; at least one assessor is new where Council size allows.
- A director on the Council is a non-assessing liaison only (F10).

---

## 7. Security split and enforcement

### 7.1 Layout

One Supabase Pro project (Sydney) with schemas: `core` (people, memberships, module grants, Fund roles), `board` (all existing governance tables plus the Fund snapshot tables), `fund`, `api` (thin exposed RPC wrappers, `security invoker`), `private` (definer helpers, not exposed), `audit` (not exposed). Nothing in `public`: revoke all on `public` from `anon` and `authenticated`. Resolved: `p3` put board tables and `people` in `public`; `c1` showed this escapes the structural tests.

One project is acceptable only with 7.3 items 1 and 2 and the structural tests; if either fails its build spike, use two projects (F18).

### 7.2 Policies

- Every table in `board`: restrictive `require_aal2` and `require_board_module`. Every table in `fund`: `require_aal2` and `require_fund_module`. Application-scoped tables on both sides: restrictive `not_excluded`.
- `private.can_see_application(app)` = `has_module('fund')` and an active `fund.assignments` row or a Fund staff role, and `has_declared_clear(app)` for every role (staff included), and not `is_excluded_any(app)`, and the current confidentiality acknowledgement, and state at or after `invited` for card or `in_assessment` for papers.
- Helpers read `core` tables, never token claims. Every definer function lives in `private`, takes no person argument, returns boolean or nothing. Dates use `(now() at time zone 'Australia/Sydney')::date`.
- Column splits instead of column-level hopes: `fund.organisations` (staff only) versus `fund.application_council_view` (organisation name, state, type, Alliance flag, earlier Fund grants, scoped by `can_see_application`); `fund.contacts` staff only; `fund.declaration_cards` separate; `fund.conflict_declaration_notes` separate; `fund.council_members` directory with display fields only (no email or phone).
- Assessments: no direct insert or delete; `grant update (score, comment)` on draft rows only; `submit-assessment` checks completeness against the frozen criteria and stage settings and locks the row; `reopen-assessment` by the Council chair only (`c1` F8).
- State changes only inside `private.transition_application()`; triggers allow state columns to change only when `current_user = 'bh_transition_owner'` (replaces `p2`'s `bh.via_function` setting, `c1` F31).

### 7.3 Red-team fixes folded in (from `c1`)

1. **Per-module Postgres roles** (F2): `bh_board_user`, `bh_fund_user`, `bh_dual_user` set by the access token hook from `core.module_grants`; schema usage granted per role, so a mistaken permissive policy cannot cross modules. Build spike: Storage and Realtime with custom roles.
2. **No service role for data** (F30): Fund and Board functions use the caller's JWT and narrow `private` procedures. Where RLS must be stepped over (webhook insert, snapshot copy, watermarking), functions log in as `fund_fn` or `board_fn` (`nobypassrls`, grants on their own schema and bucket only). The service key is used only by Auth admin functions (`invite-person`, `remove-person`, `reset-mfa`) in a separate deployment.
3. **Stored XSS** (F37): applicant text is plain text end to end (`{value}` with `white-space: pre-wrap`), never `Prose` (`src/ui.tsx` line 134 uses `dangerouslySetInnerHTML`). Staff rich text sanitised on save and render (DOMPurify, tags p, br, strong, em, ul, ol, li, a with `https` only). CSP in `netlify.toml`: `default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; connect-src 'self' https://<project>.supabase.co; img-src 'self' data: blob:; style-src 'self'`, then Trusted Types once `RichText` is replaced. Generated PDFs escape all input; links in applicant text are not clickable.
4. **Session and device storage** (F4, OD-S7): supabase-js session held in memory plus `sessionStorage`, not `localStorage` (F19); no zustand `persist` for fetched content (today `board-hub-prototype-v1`); sign-out clears memory, Cache Storage and IndexedDB; `Cache-Control: no-store` on files.
5. **Storage** (F25): no `select` policy for any API role on `board-papers`, `board-documents`, `board-fund-papers`, `fund-intake`, `fund-applications`, `fund-library`, `fund-projects`. Files are streamed by `get-file` which takes a `file_id` only, looks the row up with the caller's JWT, returns the same 404 for missing and forbidden, watermarks downloads with name, time, application reference and a per-download serial. If signed URLs are ever used: 60 seconds, one file, random UUID paths. Uploads: insert by staff only, server-generated names, no upsert.
6. **Realtime off** (F26): structural test that `supabase_realtime` publishes no table in `board`, `fund`, `core`, `audit`; private channels only. Live counts use polling under RLS.
7. **API surface**: PostgREST OpenAPI disabled (F1); `pg_graphql` disabled; no view without `security_invoker`; no materialised view in exposed schemas.
8. **Generated packs** (F9): per-person, built on request with the caller's JWT and the same `can_see_application`, never cached across people, re-checked at download, invalidated by triggers on declarations and exclusions.
9. **Exports** (F35, F36): server-side only (`export-fund-data`) under the caller's RLS, step-up, logged with row count; cells starting with `=`, `+`, `-`, `@`, tab or carriage return prefixed with a single quote. Client-side `exportCsv` is not used on Fund screens.
10. **Audit** (F33): `audit` owned by `bh_audit_owner` (no login), insert only via `private.log_event`, truncate trigger, retention via `private.purge_audit`, log drain to an external sink. `detail` holds allow-listed field names only; IP and user agent visible to the company secretary only.
11. **Search** (F32): `api.search_board(q)` and `api.search_fund(q)`, both invoker, no combined index, no hidden-result counts, Council search limited to `application_council_view`, `register_entries`, `funded_projects`, library titles; prefix search rate limited.
12. **Front end** (F3): two shells (`BoardShell`, `FundShell`), Board chunk lazily loaded and absent from the Fund preload manifest, no seed data bundled in production.
13. **Links and email** (F20, F21): Fund routes use UUIDs, never references or names; internal emails link to `/fund/tasks` or `/tasks`, never to an application; no email link changes state; `Referrer-Policy: no-referrer`.
14. **Sessions after change** (F24): server functions never read `bh_*` claims; `remove-person` and `change-module-access` end all sessions globally.
15. **Environments**: Netlify production secrets scoped to the production context; previews use a separate Supabase project with synthetic data.

---

## 8. Tally intake

- **Form**: move the EOI form from website code to Tally, embedded on the same page (F23). Hidden fields `source`, `form_version`. No file uploads. Tally owner notification emails off; native integrations off; workspace limited to two named Fund staff with MFA, owned by a Fund role account.
- **Fields added** (from `p4` section 10, trimmed): ABN; organisation type; arts as principal purpose; organisation state; where the project will be made or presented; key people (required, at least the lead creative); partners and co-producers; known relationships with the Council, Board or staff; Presentation communities with postcodes; First Nations involvement; eligibility self-check; earlier reference; access support needs; collection notice acknowledgement; optional future contact consent. Caps on number of key people and partners.
- **Webhook** `tally-webhook` (Supabase Edge Function, Sydney region if the `x-region` header works): POST only, 256 KB limit; constant-time check of `x-fund-intake-key`; HMAC-SHA256 of the raw body against `Tally-Signature`; form id allow list; strip HTML and NFKC-normalise card fields; idempotent on `tally_submission_id` and `tally_event_id`; store card fields in `fund.intake_submissions` and the payload in `fund.intake_payloads`; assign `EOI-YYYY-NNNN`; send R1; alert on more than 20 submissions an hour or more than 5 bad signatures.
- Resolved: `c1` asked the webhook to re-fetch each submission from the Tally API; `c2` cut the Tally API key to avoid holding a powerful secret. Version one holds no Tally API key: signature plus header key plus staff review at load, and nothing automatic follows an unloaded submission except R1. Revisit when automated deletion is added.
- **Mapping** by Tally field key, held in `fund.intake_field_map` by form version; unknown fields send the row to `needs_attention`. Mapping is done inside the load step, not a separate job (`c2` section 7).
- **Load screen** `/fund/intake/:id`: declaration first (section 6.1), then the submission read only on the left, the proposed record on the right, exact ABN match with a link to the public ABN Lookup page, duplicate hints (same email and similar title within 24 hours), returning organisation, overdue report flag. Actions: Accept, Merge, Discard (reason). Discards are reversible for 30 days.
- **Manual entry** `/fund/intake/new` for phone, email or alternative-format EOIs, recording that the collection notice was given.
- **Deletion in Tally**: version one by hand within 7 days of load (resolved between `p1` 7 days, `p2` 30, `p4` immediate by API and `c2` weekly by hand), driven by a weekly "Clear Tally" task that lists rows with `tally_deleted_confirmed_at is null`; Tally's 30-day retention setting as backstop if the plan includes it. Raw payload in the Initiative Hub purged 30 days after load (C17).
- **Collection notice**: `p4` 10.1 wording, adjusted to name Resend if F17 keeps Resend, and to say the Board decides.

---

## 9. Screens by role

Design rules from `README.md` unchanged: navy sidebar, Inter, sentence case, pink only for the one main action and current page marker, status colours with one meaning each. People with both modules get a "Board" and "Fund" switcher under the logo; Fund-only people see "Children's Theatre Investment Fund" as the module title and no board links.

| Route | Screen | Fund staff | Council chair | Council member | Pink main action |
|---|---|---|---|---|---|
| `/fund` | Home: tasks, pipeline counts (table, no kanban), next round, Seed batch status, letters to send | Yes | Tasks, round timeline | Tasks, round timeline, recent outcomes on own assessments | Staff "Review next"; Council "Start next task" |
| `/fund/tasks` | Task list (email link target) | Yes | Yes | Yes | |
| `/fund/intake`, `/fund/intake/:id`, `/fund/intake/new` | Intake list (card fields only), declare-then-load screen, manual entry | Yes | - | - | "Review next" / "Accept" |
| `/fund/applications`, `/fund/applications/:uuid` | List with filters; record with tabs Summary, Eligibility, Conversation, Declarations, Assessments, Recommendation, Board, Letters, History | Yes (after declaring) | Assigned | Assigned, reduced tabs (no contacts, no staff notes) | Depends on state, one at a time |
| `/fund/declare/:uuid` | Declaration card gate (three options) | Yes | Yes | Yes | "Submit declaration" |
| `/fund/assess`, `/fund/assess/:uuid` | Assigned list; Seed form (Recommend / Do not / More information + comment) or scored form (each criterion with descriptors from the frozen version, comment, overall) | - | Yes | Yes | "Submit assessment" |
| `/fund/applications/:uuid/recommendation` | Rule result, members' views, finalise with reason if different | Read, staff note | Finalise | Read | "Finalise recommendation" |
| `/fund/board` | Ready to send, Seed batch builder, drafts marked ready, sent batches (status only) | Yes | - | - | "Mark ready for the Board" |
| `/fund/rounds`, `/fund/rounds/:id` | Round timeline, applications, envelope remaining | Yes | Read | Read (own assignments) | "Close intake" or "Mark round ready" |
| `/fund/register` | "Council recommendations and Board decisions" (renamed from decision register, `c2` 4.2) | Yes | Yes | Yes (limited if excluded) | |
| `/fund/projects`, `/fund/projects/:uuid` | Funded projects database | Yes | Read | Read | Staff "Add project record" |
| `/fund/library` | Council library with required acknowledgements | Upload | Upload to Council folders | Read, acknowledge | "Acknowledge" when outstanding |
| `/fund/meetings` | Council meeting records (date, attendees, declarations confirmed, applications discussed, signed minutes PDF) | Yes | Yes | Read | "Confirm my interests" before a meeting |
| `/fund/me` | Own profile, standing interests, annual declaration, confirmations, acknowledgements, two-step | Yes | Yes | Yes | "Update my interests" when due |
| `/fund/people` | Council terms, Fund staff, access requests | Fund manager | Council list | Council list (names, roles, terms) | "Request new Council member" |
| `/fund/settings` | Criteria versions, stage settings versions, eligibility tests, letter templates, envelope figure, settings change log | Fund manager drafts; company secretary activates after Board approval | Read | - | "Create draft version" |
| `/fund/audit` | Fund audit view | Fund manager, co. sec. | Declaration record per application only | - | |

Board side additions (directors): Fund decision resolution at `/between/:id` (mobile-first cards, declare-first gate per item, "Approve all" only for clean items, "Submit my votes"); `fund_decision` agenda item with declare-first gate and a "Record outcome" panel for the minute-taker; per-person round report; company secretary "Open for voting" and "Place on agenda" from a notification.

---

## 10. Data model

Conventions (resolved C2, OD-R12): `fund` schema without a `fund_` prefix; every Fund table has `id uuid`, `fund_entity_id`, `created_at`, `created_by`, RLS forced, `aal2` and module restrictive policies. Money `numeric(12,2)` AUD. Append-only tables have no update or delete path for any role. Reference `EOI-YYYY-NNNN` (resolved C3 against the earlier formats in `p1`, `p3` and `p4`, which abbreviated the Fund's name), assigned at receipt (C4). Register numbers `FD-YYYY-NNN`.

### 10.1 Core and roles

| Table | Key columns |
|---|---|
| `core.people` | `id`, `auth_user_id`, names, `position`, `state`, `confidentiality_ack_at`, `fund_ack_version`, `last_module` |
| `core.memberships` | `person_id`, `access_level`, `board_member`, `account_owner`, `guest_ends_on` (Fund-only people have no row) |
| `core.module_grants` | `person_id`, `module` (`governance`, `fund`), `starts_on`, `ends_on`, `granted_by`, `revoked_at`, `revoked_by`, `reason` |
| `core.fund_roles` | `person_id`, `role`, `starts_on`, `ends_on`, `appointed_by_ref` (Board reference, required for Council roles and `board_liaison`) |
| `fund.entities` | `id`, `name`, `legal_owner`, `abn`, `active_from` |
| `fund.council_members` | `person_id`, `display_name`, `council_role`, `term_starts_on`, `term_ends_on` (directory, trigger-maintained) |
| `fund.standing_interests` | `person_id`, `organisation_name`, `abn`, `category`, `description`, `from_date`, `to_date`, `reviewed_at` |
| `fund.interest_confirmations` | `person_id`, `context` (`round`, `meeting`, `annual`), `context_id`, `confirmed_at`, `changes_made` |
| `fund.eligibility_declarations` | `person_id`, `year`, `not_alliance_employee`, `no_applicant_roles`, `signed_at` |

### 10.2 Intake and applications

| Table | Key columns |
|---|---|
| `fund.intake_submissions` | `reference`, `source` (`tally_webhook`, `manual_entry`), `tally_submission_id` (unique), `tally_event_id` (unique), `form_version`, `organisation_name_given`, `project_title`, `key_people text[]`, `partner_names text[]`, `stage`, `amount_requested`, `status`, `discard_reason`, `handled_by`, `handled_at`, `application_id`, `receipt_notification_id`, `tally_deleted_confirmed_at`, `payload_purged_at` |
| `fund.intake_payloads` | `intake_id`, `raw_payload jsonb`, `payload_sha256` (readable after declaring) |
| `fund.intake_declarations` | `intake_id`, `person_id`, `choice`, `attested_at` (append-only) |
| `fund.intake_field_map` | `form_version`, `tally_field_key`, `target`, `transform`, `option_map`, `required` |
| `fund.organisations` | `legal_name`, `abn` (unique), `org_type` (`not_for_profit`, `statutory`, `commercial`), `principal_purpose_arts`, `state`, `alliance_member`, `charity_registered`, `dgr_status`, `child_safety_policy_seen_at`, `other_reporting_overdue` |
| `fund.contacts` | `organisation_id`, `full_name`, `email`, `phone`, `deidentified_at` |
| `fund.applications` | `reference`, `organisation_id`, `primary_contact_id`, `stage`, `project_title`, `summary` (plain text), `amount_requested`, `state`, `round_id` (null for Seed or between rounds), `route` (`fast`, `meeting`), `urgent_reason`, `assigned_officer_id`, `previous_application_id`, `parent_project_id`, `criteria_set_id`, `stage_settings_id` (both frozen at `received`), `purpose_fit`, `received_at`, `fit_reply_due_on`, `clock_paused`, `closed_reason` |
| `fund.application_parties` | `application_id`, `kind` (`key_person`, `partner`), `name`, `normalised_name`, `abn` |
| `fund.application_events` | `application_id`, `from_state`, `to_state`, `event`, `actor_id`, `reason`, `at` (append-only; includes `contact_logged`, `complaint_received`) |
| `fund.application_council_view` | `application_id`, `organisation_name`, `org_state`, `org_type`, `alliance_member`, `earlier_fund_grants` (table, written by functions) |
| `fund.eligibility_tests`, `fund.eligibility_checks` | tests: `code`, `label`, `stages`, `mandatory`, `active_from`; checks: `application_id`, `test_code`, `result` (`pass`, `fail`, `unclear`, `not_applicable`), `evidence`, `checked_by`, `confirmed_by`, `self_approved` |
| `fund.conversations` | `application_id`, `type` (`seed_chat`, `pitch`), `scheduled_at`, `held_at`, `staff_lead_id`, `note` (plain text), `note_recorded_at`, `access_adjustments` |
| `fund.files` | `application_id` or `folder_id`, `kind`, `storage_object_id` (UUID path), `visibility` (`staff`, `council`), `version`, `uploaded_by` |

### 10.3 Conflicts

| Table | Key columns |
|---|---|
| `fund.declaration_cards` | `application_id`, `organisation_name`, `project_title`, `key_people text[]`, `partner_names text[]`, `card_version` |
| `fund.conflict_declarations` | `application_id`, `person_id`, `card_version`, `choice` (`no_conflict`, `step_out`, `unsure`), `category`, `attested_at`, `wording_version`, `aal`, `resolved_by`, `resolved_at`, `resolution` |
| `fund.conflict_declaration_notes` | `declaration_id`, `description` |
| `fund.application_exclusions` | `application_id`, `person_id`, `source` (`declared`, `register_match_confirmed`, `staff_identified`), `created_at`, `lift_proposed_by`, `lifted_by`, `lifted_at`, `lift_reason` |
| `fund.conflict_reviews` | `application_id`, `person_id`, `declaration_id`, `participation` jsonb, `reviewed_by`, `outcome` (`recommendation_stands`, `reassess`), `reason`, `download_attestation_at` |
| `board.fund_declarations`, `board.item_exclusions` | Same shapes on the board side |

### 10.4 Criteria, stage settings and assessment

| Table | Key columns |
|---|---|
| `fund.criteria_sets` | `version`, `status` (`draft`, `approved`, `in_force`, `superseded`), `effective_from`, `effective_to`, `approved_by_ref` (required before `in_force`), `change_note`, `scale_min`, `scale_max`, `assessment_guide_file_id` |
| `fund.criteria` | `criteria_set_id`, `code`, `label`, `guidance`, `sort_order`, `weight`, `stages`, `comment_required` |
| `fund.criterion_descriptors` | `criterion_id`, `score`, `descriptor` |
| `fund.stage_settings` | `version`, `status`, `effective_from`, `effective_to`, `stage`, `method` (`recommendation_only`, `scored`), `optional_scoring`, `assessors_assigned`, `min_responses`, `recommendation_rule` jsonb (`counts`, `average`, `unanimous`), `split_handling` (`council_chair`, `council_meeting`), `response_days`, `see_others_before_submit` (default false), `min_amount`, `max_amount`, `conversation_required`, `pitch_prompts` text[], `reply_target_days`, `fast_route_eligible`, `fast_route_max_amount`, `approved_by_ref` |
| `fund.settings_changes` | `table_name`, `row_id`, `field`, `old_value`, `new_value`, `changed_by`, `changed_at` (append-only) |
| `fund.assignments` | `application_id`, `person_id`, `role` (`assessor`, `panel_lead`), `due_on`, `assigned_by`, `status` |
| `fund.assessments` | `application_id`, `assessor_id`, `criteria_set_id`, `stage_settings_id`, `status` (`draft`, `submitted`, `reopened`, `set_aside`), `seed_view` (`recommend`, `do_not_recommend`, `more_information`), `overall_view`, `comment`, `applicant_feedback`, `panel_comment`, `submitted_at`, `reopened_by`, `reopen_reason` |
| `fund.assessment_scores` | `assessment_id`, `criterion_id`, `score`, `comment` |
| `fund.recommendations` | `application_id`, `version`, `rule_result` jsonb, `recommendation` (`fund`, `fund_partial`, `fund_with_conditions`, `decline`, `defer`), `amount`, `conditions`, `reasons_by_criterion` jsonb, `dissent`, `differs_from_rule`, `moderation_note`, `declaration_summary`, `status` (`draft`, `final`, `superseded`), `finalised_by`, `snapshot_hash` |

Criteria and settings rows referenced by any application are immutable (trigger); changes create a new version approved by the Board. Resolved: the version in force **when the application is received** applies (F6), because Seed has no rounds and applicants could only read the criteria published that day.

### 10.5 Board bridge, decisions and records

| Table | Key columns |
|---|---|
| `fund.board_submission_drafts` | `application_id`, `recommendation_id`, `route`, `purpose_fit`, `staff_comment`, `envelope_note`, `status` (`draft`, `ready`, `submitted`) |
| `fund.decision_batches` | `route`, `status` (`ready`, `sent`, `open`, `closed`), `closes_at` (status only, written by a trigger owned by a narrow role) |
| `fund.decisions` | `application_id`, `outcome` (`approved`, `declined`, `deferred`), `approval_kind` (`full`, `conditional`, `partial`), `amount`, `conditions`, `reasons_public`, `board_adopted_council_reasons`, `decided_by` (check `= 'board'`), `decision_method` (`fund_resolution`, `board_meeting`), `source_ref` (not null, opaque text), `decided_on`, `differs_from_recommendation`, `difference_reason` |
| `fund.register_entries` | `register_no`, `application_id`, `reference`, organisation and project snapshot, `stage`, `amount_requested`, Council recommendation and date, outcome, `amount_approved`, `conditions_summary`, `decision_method`, `decision_date`, `council_declarations_summary`, `differs_from_recommendation`, `reasons_public`, `applicant_notified_at`, `status` (`current`, `superseded_by`), `source` (`board_hub`, `manual_record`) |
| `fund.funded_projects` | `grant_reference`, `application_id`, `register_no`, `organisation_id`, `project_title`, `stage`, `previous_grant_id`, `amount_approved`, `amount_paid`, `funding_source` (text, v1), `status` (`offer`, `agreement`, `active`, `reporting`, `acquitted`, `impact_recorded`, `closed`, `lapsed`, `terminated`), `agreement_file_id`, `conditions_checklist` jsonb, `children_reached`, `locations` jsonb (place, postcode, Access Index score and version entered by staff), `public_listing` (`off`, `ready`, `published`), `retention_until` |
| `fund.project_payments` | `funded_project_id`, `paid_on`, `amount`, `accounting_reference` (record of payments made in the accounting system) |
| `fund.envelopes` | `year`, `amount`, `approved_by_ref`; committed and remaining computed from `fund.decisions` |
| `fund.rounds` | `name`, `stages`, `cutoff_date`, `fit_reply_by`, `pitch_window_start`, `pitch_window_end`, `council_meeting_date`, `board_paper_deadline`, `board_meeting_date`, `status` |
| `fund.council_meetings` | `meeting_date`, `round_id`, `attendees`, `apologies`, `applications_discussed uuid[]`, `minutes_file_id`, `signed_by_chair_at` |
| `fund.library_folders`, `fund.acknowledgement_requirements`, `fund.acknowledgements` | folder `visibility` (`council`, `staff`); requirement `file_id`, `roles`, `required_before` (`assessing`); acknowledgement `file_id`, `version`, `person_id`, `acknowledged_at` |
| `fund.letter_templates`, `fund.notifications` | template `code`, `version`, `subject`, `body` (plain text with merge fields), `approved_by`; notification `application_id`, `template_code`, `template_version`, `body_snapshot`, `approved_by`, `sent_at`, `provider_message_id`, `delivery_status` |
| `fund.tasks` | `person_id`, `application_id`, `kind` (`declare`, `assess`, `confirm_interests`, `acknowledge`, `load`, `letter`, `clear_tally`), `due_on`, `done_at` |
| `board.fund_submissions`, `board.fund_submission_files` | Snapshot fields (section 5.4), `fund_application_id`, `snapshot_hash` |
| `board.resolution_items`, `board.resolution_item_ballots` | Section 5.2 |
| `audit.events` | `at`, `module`, `actor_person_id`, `actor_role_snapshot`, `action`, `object_type`, `object_id`, `application_id`, `detail` (allow-listed), `ip`, `user_agent` |

Resolved: the register is an immutable table (C12, `c1` F11), not `p3`'s view. Corrections are new rows. A person excluded from an application sees its register row only after `applicant_notified_at`, and then only organisation, project title, outcome and amount.

---

## 11. Records, privacy and retention

- **Collection notice (APP 5)** replaces "We use your details only to consider your expression of interest": who collects (the Initiative, for the Fund); purposes (assess, contact, decide and record, manage and report on funded projects); who sees it (Fund staff, Council members under confidentiality and conflict rules, the Board); overseas processors (Tally, Europe, until loaded and deleted; Resend, United States, if F17 keeps it); possible publication of funded projects (organisation, title, stage, amount, never contacts); consequence of not providing; link to the privacy policy.
- **APP 6 and 8**: Council members sign a confidentiality undertaking before any card opens; no disclosure of unsuccessful applications to Alliance members; Tally and Resend recorded in the privacy register with their data processing terms.
- **Council downloads**: application papers and pitch materials watermarked; other members' assessments in browser only; no contacts, no staff notes, no bulk export; per-application deletion attestation when a round closes or a late conflict is declared. "View only" is a deterrent, not a control.
- **ACNC**: 7-year record keeping; the register totals grants by financial year for the Annual Information Statement; each Board paper carries a purpose fit line (Governance Standard 1).

| Record | Keep | Then |
|---|---|---|
| Tally copy | Until loaded, deleted by hand within 7 days; 30-day Tally retention backstop | Deleted, logged on the intake row |
| `fund.intake_payloads` | 30 days after load | Purged; mapped application is the record |
| Discarded spam and test rows | 30 days | Deleted |
| Register entries | Permanently (F21) | Kept, no contact details |
| Funded: application, declarations, assessments, recommendation, decision, agreement, payments, reports | 7 years after acquittal, or longer if a funder requires | Detailed files and contacts deleted; project summary kept |
| Unsuccessful or closed ineligible: application, reasons, declarations | 7 years after decision | Deleted except the register row |
| Unsuccessful: contacts and files | 2 years after closing | Deleted (resolved C18, `p4` over `p1`) |
| Audit events | 7 years, or the funded project's period if longer | Purged by `private.purge_audit` |
| Council accounts | Removed at term end | Personal details cleared after 7 years; name kept on records |

Nothing can be deleted inside its period, including by administrators.

---

## 12. Emails

Two kinds, with different rules.

**Internal (staff, Council, directors), through Resend from the Initiative Hub sending domain:**
- No application content: no organisation, title, stage, amount, criteria, scores, recommendation, outcome or names of applicants. No Council names to directors or director names to Council members.
- Allowed variables only: recipient first name, module name, round label, a count, a due date. Templates are code; `send-notification` refuses any other variable. Generic subjects ("Children's Theatre Investment Fund: something is ready for you in the Initiative Hub").
- Links to `/fund/tasks` or the Board task page only, link tracking off, no link changes state, no token in any URL. Recipient lists exclude excluded directors and members.
- Test: every template rendered with marker strings in every application field fails if a marker appears; fails if a URL contains `vote`, `approve`, `declare` or a token parameter.

**Applicant letters** (recommended through Resend from a Fund sending subdomain with reply-to a monitored Fund mailbox, F17):
- R1 receipt (automatic, reference and reply-by date), L1 fit reply, L2 not progressed (objective tests only), L3 combined submissions, L4 more information needed, L5 conversation booking, O1 approved, O2 approved with conditions, O3 approved at a lower amount, O4 declined with reasons against the criteria version used and a feedback offer, O5 deferred or "recommended but funds not available this round", W1 withdrawal confirmed.
- O1 to O5 are available only when `fund.decisions` holds the Board's decision; merge fields come from it, so nothing is retyped; every outcome letter says the Board of the Initiative decided. Template changes to O1 to O5 need the CEO's approval.
- Letters never carry assessor names, individual scores, Council discussion or Board discussion. Every send stored in `fund.notifications` with the exact body; a bounce raises a red flag on the application.
- Resolved: `p2` and `c1` recommended sending applicant letters from the Fund mailbox; `p4` and the brief's stack use Resend. Resend is recommended because it lets the decision flow to the letter without retyping (the user's speed requirement), provided the collection notice names it.

---

## 13. Version one scope versus later

| Version one (keep) | Later (cut for now, do instead) |
|---|---|
| Module split, per-module roles, RLS, structural and negative tests | Two Supabase projects (only if F18 spike fails) |
| Tally webhook with signature check; declare-then-load intake; manual entry | Tally API reconciliation, automated deletion, spam scoring, ABN Lookup integration, trigram matching (manual weekly checks, link to ABN Lookup, exact ABN match) |
| Per-submission declarations, Council interests register, confirmations, late-conflict reviews | |
| Versioned criteria and stage settings with Board approval and change log | Escalation rules as configurable JSON (four fixed flags) |
| Seed recommendation and scored assessment; rule result; chair finalise | Co-opted or guest assessors (Board appoints temporary member) |
| Fund decision resolution with per-item votes, exclusions, frozen voters, write-back; `fund_decision` agenda item | Kanban view, last-module memory beyond the switcher |
| Immutable register; simple funded projects list with payments recorded; letters from templates | Agreements module, milestones, payment release workflow, finance approver role, variations workflow, envelope ledger, funding source allocation and funder acquittal generator, impact returns table (upload documents; capture children reached and locations) |
| Council library with acknowledgements; simple Council meeting record | Full Council meetings module (agendas, packs, annotations, minute signing) |
| One envelope figure per year with computed committed and remaining; hard stop | Access Index reference table and postcode lookup (staff enter scores with version) |
| Complaints as a logged event and document on the application | `fund_complaints` module, legacy CSV import tool (enter earlier grants by hand, marked `manual_record`, with Board minute reference) |

Go-live prerequisites (F27): Council terms of reference, Fund guidelines (eligibility tests, staff screening rule, conflicts procedure, complaints), criteria set version 1 and stage settings version 1 each `in_force` with a Board reference, the pilot envelope, Council appointments. The system refuses to open assessment until those versions exist.

---

## 14. Prototype work to do next

All in the existing React prototype with fictional sample data in `src/seed.ts`; nothing here needs a backend.

1. **Types and store**: add `FundRole`, `ModuleGrant`, `FundApplication`, `DeclarationCard`, `ConflictDeclaration`, `CriteriaSet`, `StageSettings`, `Assessment`, `Recommendation`, `FundDecision`, `RegisterEntry`, `FundedProject`, `Round` to `src/types.ts`; add caps `fundSee`, `fundStaff`, `fundManager`, `council`, `councilChair` and `hasModule(p, m)` beside `can()` in `src/store.ts` (none grants `manage`, `admin`, `boardOnly` or `vote`). Allow a `Person` with no board access level.
2. **Shell**: module switcher, `FundShell` sidebar, `RequireModule` redirect for board URLs, module-scoped search.
3. **"Viewing as" picker** gains: Fund manager "Priya Ellery"; Council chair "Tomas Wren"; Council members "Ada Kowal", "Lewis Marchetti", "Hana Brook" (Hana has a standing interest in a partner organisation); Board liaison (an existing sample director).
4. **Sample applications** (fictional): "Little Lantern Theatre Inc", Seed, "The Moon Who Lost Her Shoes", $15,000, assigned to three members; "Saltbush Puppetry Ltd", Development, "Under the Red Gum", $60,000, with partner "Riverbend Arts Centre" (triggers Hana's proposed exclusion); "Paper Boat Collective Inc", Presentation following Development, $18,000, fast-route eligible; "Bright Hollow Productions Pty Ltd", commercial, Development, $45,000 (escalation flag); one intake submission waiting; one closed as ineligible (no ABN).
5. **Screens to add**, in order: intake list and declare-then-load screen; declaration card gate (three options, "Unsure" path); Council assessment, Seed form and scored form showing criteria version 1 descriptors; recommendation screen with rule result and "differs" reason; `/fund/board` with Seed batch and "Mark ready"; company secretary notification and "Open for voting"; director Fund decision resolution on a phone-sized view with per-item declaration, "Approve all" disabled for the flagged item, "Take to a meeting"; register; funded projects; library with acknowledgements; `/fund/me` with standing interests and round confirmation; settings with criteria version 1 in force, version 2 draft and the change log.
6. **Walk-throughs to run with the Board and a Council chair**: Seed from submission to letter; Hana declares "Conflict: I will step out" and loses the record; a director declares on one item of a three-item batch; a Council member tries a board URL.

---

## 15. Test plan

pgTAP in `supabase/tests/` against a local stack seeded with one person per role at `aal2`; HTTP tests for Storage and functions; Playwright for screens.

### 15.1 Structural

- RLS enabled and forced on every table in `core`, `board`, `fund`; required restrictive policies present (`require_aal2`, module, and `not_excluded` on every application-scoped table and every board table with `fund_application_id`); no table in `public`.
- No `prosecdef` function in an exposed schema; no view without `security_invoker`; no materialised view in an exposed schema; no foreign key from `fund` to `board`.
- `supabase_realtime` publishes no table in `board`, `fund`, `core`, `audit`; OpenAPI and `pg_graphql` disabled; `anon` has no privileges.
- No `select` policy on confidential buckets for API roles.

### 15.2 Negative access tests per role

| Role | Must fail (zero rows or refused) |
|---|---|
| Council member | Any `board` table, bucket or function; `get-file` with a board file id, path or bucket name (same 404); `core.people` other than self; `fund.organisations`, `contacts`, `intake_*`, staff notes, exclusions, audit; any application not assigned; card before `invited`; papers before declaring clear; a conflicted application or its files, assessments, recommendation, register detail before notification; others' assessments before own submitted; setting `submitted_at` directly; re-clearing self after `step_out` or `unsure` by insert, upsert, update or delete; Storage `createSignedUrl` on any bucket; any export |
| Council chair | All of the above except reading Council declarations; cannot lift an exclusion; cannot resolve own "Unsure" |
| Board liaison | In Fund, same as Council member for conflicted applications and cannot assess; in Board, same as director; a conflict on either side excludes on both |
| Fund officer | Every `board` table and bucket; payload or application before declaring; lifting exclusions; activating settings; marking a submission submitted to the Board; audit view |
| Fund manager (no board grant) | Every `board` table and bucket; writing any `board` row; vote counts or director exclusions; an application they are excluded from; granting any module or role; lifting own exclusion |
| Director, Chair | Every `fund` table and bucket; a Fund paper before declaring; for an excluded item: `fund_submissions`, files, `resolution_items` amount and motion, `resolution_item_ballots`, `agenda_items`, `minutes`, `actions`, register entries, pack pages, search results, reminders |
| Company secretary | Opening a resolution on an application they are excluded from; `record-fund-decision` with an open, failed-to-close or wrong-application resolution |
| Administrator (no content role) | Board papers; any Fund application content |
| Any role at `aal1` | Any row |
| Removed person | Any request within one minute; new token refused |
| Any API role | `truncate` on declarations, exclusions, `audit.events`; update or delete on `fund.decisions`, register entries, notifications |
| Function login `fund_fn` | Select from any `board` table (privilege error, not empty RLS result) |

### 15.3 Behaviour

- Seed batch end to end: three recommendations to "Open for voting" in two clicks; per-item ballots; closes on the last eligible vote; outcome written to application, register, funded project and draft letter with no retyping.
- A "Not approve" on one item moves it to the next meeting; others close normally.
- Late director declaration after voting sets the ballot aside and flags review.
- Late Council declaration ends access on the next request and creates a conflict review listing views and downloads.
- Criteria version 2 in force does not change the frozen version or wording shown on earlier assessments.
- Recommendation rule result computed correctly for counts, average and unanimous rules; chair override requires a reason.
- Forged webhook (bad signature, bad header key), replay, unknown form: rejected, ignored, rejected; no receipt sent.
- Every Fund screen rendered with `<img src=x onerror=...>` and `=HYPERLINK(...)` in every applicant field: no script runs; exports neutralised.
- Email marker and link tests (section 12).
- Outcome letters cannot be sent without a `fund.decisions` row; `decided_by` cannot be anything but `board`.
- Netlify deploy previews hold no production Supabase or Resend secrets.

---

## 16. Open decisions

| # | For | Decision | Recommendation |
|---|---|---|---|
| F1 | Board, with legal advice | Does the constitution allow a circular resolution to pass on a majority, and what happens when conflicts reduce eligible directors below quorum? | Check before build. Default: close when the last eligible director votes; build majority close behind a setting. Below quorum: meeting route only |
| F2 | Board | Which requests use the fast Fund decision resolution? | Seed, plus Presentation up to $20,000 following a Fund-supported Development grant, never with an escalation flag. Directors can pull any item |
| F3 | Board | Development and Presentation rounds in the pilot year | Two rounds aligned to Board meetings; quarterly once volume grows. Urgent route for time-critical requests |
| F4 | Board | Seed batching | Propose a batch at 3 final recommendations or 10 business days after the oldest, whichever is first |
| F5 | Board | May staff close EOIs that fail an objective published test? | Yes, objective tests only, Fund manager approval, listed in every round report. "Not a fit" goes to the Council |
| F6 | Board | Which criteria and settings version applies? | The version in force when the application is received, frozen on the application |
| F7 | Board | Scale and weightings | 1 to 5, unweighted in the pilot; recommendation guided by the stage rule |
| F8 | Board | Seed recommendation rule | Three members assigned, two must respond; Recommend if at least two Recommend and none Do not recommend; splits to the Council chair with a reason |
| F9 | Board | Development and Presentation rule | Three assessors, all respond; Recommend if average at least 3.5 and no criterion averaging below 2.5; splits to a Council meeting |
| F10 | Board | A director on the Council | Non-assessing liaison only. If the Board prefers otherwise, that director abstains at the Board on items they assessed |
| F11 | Board | One-tap voting versus the auth plan's fresh code for votes | One tap if a code was entered in the last 15 minutes; otherwise one code for the whole batch |
| F12 | Board | What of the Council declaration record goes to the Board | Names, category and how managed, per decision; not free-text descriptions or the Council register |
| F13 | Board, with the company secretary | What a conflicted director sees of minutes and the register for the item | Before notification: item title and "declared interest, left the meeting". After: resolution wording and outcome, not the discussion |
| F14 | Board (Council terms of reference) | Who resolves "Unsure" and who lifts exclusions | Resolvers as in section 6.2. Lifts: Fund manager proposes, company secretary approves, never the excluded person |
| F15 | Board | Complaints handler | Chair of the Board, or a director the Chair nominates who did not vote on the decision. No merits appeal; feedback and resubmission instead |
| F16 | Board, with legal advice | Grants to commercial companies with an income share in the pilot | Not in the pilot year unless legal advice confirms purpose fit and the income share terms are settled |
| F17 | User | Applicant letters through Resend or from the Fund mailbox | Resend from a Fund sending subdomain, reply-to the Fund mailbox, named in the collection notice |
| F18 | User | One Supabase project or two; per-module Postgres roles | One project with per-module roles and no service role for data, subject to the build spike; two projects if the spike fails |
| F19 | User | Session token storage | Memory plus `sessionStorage`, accepting sign-in per browser tab |
| F20 | Board and Council chair | Can Council members export the register? | No. Unsuccessful applicants and reasons are confidential and the Council is drawn from the sector |
| F21 | Board | Retention | Register permanently; funded detail 7 years after acquittal; unsuccessful records 7 years, contacts and files 2 years |
| F22 | Board | Target times | Small: 8 business days from Council recommendation to applicant notified (revisit after F1). Large: 5 business days after the Board meeting |
| F23 | User | Tally set-up | Move the form to Tally; Business plan if budget allows (30-day retention backstop); no uploads; manual deletion within 7 days in version one |
| F24 | User | Website wording | Add "The Board of the Initiative makes every funding decision, including for Seed"; publish "We will reply within three weeks"; publish round cut-offs |
| F25 | Board | Pilot review | Board reviews the process after the first two rounds using a generated report (times, staff closures, splits, differs count, complaints, self-approvals) |
| F26 | Board | Concentration threshold for escalation | $120,000 per organisation in 12 months or 20 percent of the envelope |
| F27 | Board | Go-live prerequisites | Adopt the Council terms of reference, Fund guidelines, criteria and stage settings version 1, the pilot envelope (funds received or pledged in writing only) and Council appointments before assessment opens |
| F28 | Board (terms of reference) | Council remuneration and related-party treatment | Decide in the terms of reference; record any payment so it can be reviewed as a related-party matter |
