# Board Hub: authentication, account and user management plan

Status: draft for review, updated 12 December 2026 (Pro plan, app and SMS, email domain decided)
Owner: National Children's Theatre Initiative
Related: `docs/security-plan.md` (overall security plan)

This plan covers everything about who can get into Board Hub and how their account is looked after: invitations, signing in, two-step verification, passwords, lost devices, sessions, changing roles, removing people, and the administrator tools for all of it. It is written so that every flow is designed and tested before the back end is built.

Board Hub uses Supabase Auth for identity, Supabase Postgres with Row Level Security for access, Supabase Edge Functions for privileged actions, and Resend for email. Facts about Supabase below were checked against its documentation in December 2026. Items marked **Verify in build spike** must be proven in a test project before we rely on them.

---

## 1. Principles

1. **Invite only.** Nobody can create their own account. There is no public sign-up page.
2. **Two-step verification for everyone, always.** No account can see any governance data until it has a verified authenticator. This is enforced in the database, not just in the screens.
3. **The database decides access, not the browser.** Roles live in a table only administrators can change. Every table and file checks them on every request.
4. **Nobody can see or set another person's password.** Administrators can only send a reset link.
5. **Removing access is immediate and complete.** Sessions end, files stop opening, and the person cannot sign back in.
6. **No single person can lock the board out, or quietly let themselves in.** At least two account owners, and resetting an administrator's two-step verification needs a second administrator.
7. **Every security event is recorded** and kept for seven years, in line with the record keeping in the security plan.
8. **Plain, calm wording.** Directors use personal email and personal devices and may not be technical. Every screen says what happened and what to do next.

---

## 2. Decisions needed from you

| # | Decision | Recommendation | Why it matters |
|---|---|---|---|
| D1 | Supabase plan | **Decided: Pro plan.** Not Team. | Needed for inactivity timeout, maximum session length, blocking leaked passwords, daily backups and no project pausing. |
| D2 | Account lockout after repeated wrong passwords or codes | **Decided: build our own** sign-in check (section 6.3) | Supabase's built-in lockout hooks are only on the Team and Enterprise plans. Rate limits and CAPTCHA exist on Pro. |
| D3 | Recovery when a director loses their phone | **Recovery codes we build ourselves**, plus administrator-assisted reset with an identity check | Supabase's own recovery codes are marked experimental. |
| D4 | Second factor types | **Decided: authenticator app and SMS code**, as set out in section 8.0. The app is recommended; SMS is offered for people who cannot or prefer not to use an app, and as a backup. | Supabase supports both on Pro. SMS needs the Advanced MFA Phone add-on (US$75 a month for the project, not covered by the spend cap) plus per-message charges from the SMS provider. SMS is weaker than an app because a phone number can be stolen through a SIM swap, so section 8.0 adds protections. |
| D5 | Who can change a director's email address | **The director, confirmed from both old and new addresses**, with administrators notified. Administrators can also change it after an identity check. | Directors use personal email, which changes more often than work email. |
| D6 | Inactivity timeout | **30 minutes**, with a warning at 25 | Matches the prototype setting. Can be changed in Settings. |
| D7 | Maximum session length | **12 hours**, then sign in again | Stops a session on a forgotten laptop lasting for days. |
| D8 | Guest access | **Expires automatically** on a date the administrator sets (default: 7 days after the meeting) | Guests attend one meeting and should not keep access. |
| D9 | Account owners | **The Chair and the Company Secretary** | Two owners so one person leaving or losing access never locks the board out. |
| D10 | Email domain for sign-in emails | **Decided: `childrenstheatre.com.au`.** Recommend sending from a subdomain such as `board.childrenstheatre.com.au` (for example `noreply@board.childrenstheatre.com.au`) | Must be verified in Resend with SPF, DKIM and DMARC. A subdomain keeps Board Hub's sending reputation separate from the Initiative's everyday email, and setting it up does not touch existing mail settings. |
| D11 | SMS provider | **Twilio**, using a registered sender name of "BoardHub" or the Initiative's name | Supabase connects directly to Twilio, MessageBird, Vonage and Textlocal. Australian rules on SMS sender names are tightening, so the sender name should be registered through the provider. Confirm the account owner and billing contact. |

---

## 3. Account life cycle

Every person record has one of these states. The People page shows it, and the audit log records every change.

| State | Meaning | Can sign in? |
|---|---|---|
| Not invited | Record exists (for example a guest or a future director) but no invitation sent | No |
| Invited | Invitation sent, not yet accepted. Shows when it was sent and when the link expires | No |
| Invitation expired | Link expired before use. Administrator can resend | No |
| Setting up | Password set but two-step verification not finished | Only to finish set-up. No data visible |
| Active | Fully set up | Yes |
| Suspended | Access paused (for example leave of absence, suspected compromise). Reversible | No |
| Access expired | Guest or fixed-term access passed its end date | No |
| Removed | Left the board or organisation. Name stays on past minutes, votes and signatures | No |

Rules:
- Removing or suspending a person ends all their sessions at once (section 9.4).
- A removed person is never deleted while their records must be kept. After the retention period, their personal details are cleared and their name is kept only where it forms part of the official record (minutes, resolutions, signatures).
- Re-inviting a removed person restores the same record, so their history stays joined up.

---

## 4. Roles and access

The six access levels from the prototype stay as designed: Administrator, Chair, Company Secretary, Director, Senior executive, Guest, plus the separate "Board member" tick. Committee membership is separate again.

How they are stored and enforced:
- A `memberships` table holds each person's access level, board member flag, committee memberships, start and end dates. Only administrators, the Chair and the Company Secretary can change it, and only through a server function that writes to the audit log.
- Row Level Security policies call small database functions such as `is_board_member()` and `can_manage()` that read this table. They do **not** trust role information inside the sign-in token, because a token can be up to an hour old. A role change therefore takes effect on the very next request.
- One **restrictive** policy on every table and storage bucket requires a two-step verified session (Supabase calls this `aal2`). Without it, nothing is returned, whatever other policies say.
- Protections stop people changing their own role, and stop the last account owner being removed or demoted.

Separation of duties:
- An administrator cannot raise their own access level.
- Resetting an administrator's, the Chair's or the Company Secretary's two-step verification needs a second person from that group to approve (section 8.4).
- Changes to an account owner need the other account owner to approve.

---

## 5. Inviting someone and first sign-in

### 5.1 Administrator side
1. People, Add person: name, email, position, access level, board member tick, term dates, and for guests an access end date.
2. Choose "Send invitation now" or save to invite later.
3. A server function creates the account in Supabase Auth and sends the invitation through Resend. The invitation link is valid for **24 hours** (Supabase's limit for email links).
4. The People page shows Invited, with Resend invitation and Cancel invitation.

### 5.2 New person side
1. Email: "You have been invited to Board Hub for the National Children's Theatre Initiative." The button opens a Board Hub page with a **Continue** button (not a direct one-click link, because some email security scanners open links automatically and would use up the one-time link).
2. **Create your password.** Minimum 12 characters, checked against known leaked passwords. A strength hint and "show password" toggle. Passphrases are encouraged.
3. **Set up two-step verification.** Explains in one sentence why, then offers two choices: **Authenticator app (recommended)** or **Text message to my mobile**.
   - App: shows a QR code and the setup key as text (for people adding it on the same phone), suggests common authenticator apps without endorsing one, and the person enters a 6-digit code to confirm.
   - Text message: the person enters their Australian mobile number, receives a 6-digit code, and enters it to confirm.
   - After either, the person is offered the other as a backup ("Add a backup method"). Skipping is allowed, but recovery codes in step 4 are then essential.
4. **Save your recovery codes.** Ten single-use codes. Download, print or copy. The person must tick "I have saved these somewhere safe" to continue.
5. **Confidentiality acknowledgement.** A short statement that board papers are confidential, must not be forwarded, and that downloads are watermarked and logged. The person agrees. The date is stored (useful for the ACNC governance standards and the board's own records).
6. Check their details (name, position, mobile number for identity checks) and land on the Dashboard.

If they stop part way, the next sign-in takes them back to the step they reached. Nothing is visible until all steps are done.

### 5.3 Edge cases to handle
- Link expired: page says so and offers "Ask for a new invitation", which notifies the administrator. It does not send a new link automatically, so an attacker cannot trigger one.
- Link already used: page says the invitation has been accepted and shows the sign-in button.
- Person already has an account: invitation is refused with a clear message to the administrator.
- Email bounces: Resend reports it; the People page shows "Invitation could not be delivered" with the reason.

---

## 6. Signing in

### 6.1 Normal sign-in
1. Email and password. Turnstile CAPTCHA (invisible unless suspicious).
2. Six-digit code from the authenticator app, or "Text me a code" for people with SMS set up. "Use a recovery code instead" link.
3. If the person has more than one method, the last one they used is offered first, with "Use another method".
4. Land where they were going (a link from an email takes them to that meeting after sign-in).

### 6.2 Messages
Error messages never reveal whether an email address has an account. "Email or password is incorrect" for both. Rate limit and lockout messages say how long to wait.

### 6.3 Lockout (our own, see D2)
Sign-in goes through a small server function that keeps a count of failures per email address and per network address:
- 5 failed passwords in 15 minutes: that email is locked for 15 minutes. The person is emailed: "Someone tried to sign in to your account."
- 10 failures in 24 hours: locked until an administrator unlocks it, and administrators are alerted.
- 5 wrong two-step codes in a row: the session is ended and the person must start again. Supabase also limits code checks to 15 a minute per network address.
**Verify in build spike:** routing password sign-in through a server function while keeping the normal Supabase session in the browser.

### 6.4 New device notice
When someone signs in from a browser not seen before, they get an email: "New sign-in to Board Hub" with the device type, approximate location and time, and "If this was not you, reset your password and contact the Company Secretary."

---

## 7. Passwords

| Flow | How it works |
|---|---|
| Forgot password | "Forgot your password?" asks for email. The same message appears whether or not the address exists. Email has a Continue button to a reset page. Link valid for 1 hour, single use, one request a minute. After setting a new password the person must still enter their two-step code. All other sessions are ended. Email confirmation sent: "Your password was changed." |
| Change password (signed in) | My account, Security. Requires current password and a fresh two-step code. Ends all other sessions. Confirmation email. |
| Administrator "send password reset" | Sends the same reset email. The administrator never sees or sets the password. Logged. |
| Rules | Minimum 12 characters. Leaked password check (Pro plan). No forced periodic changes (current guidance is that forced rotation makes passwords weaker). Forced change only after a suspected compromise. |

---

## 8. Two-step verification

### 8.0 Methods: authenticator app and SMS
Each person can have an authenticator app, an SMS mobile number, or both. Supabase allows up to 10 methods per person.

| | Authenticator app | SMS code |
|---|---|---|
| Recommended for | Everyone who can | People who cannot or prefer not to install an app, and as a backup |
| Works without mobile signal | Yes | No |
| Risk | Low | A stolen phone number (SIM swap) could receive the codes |
| Cost | None | Supabase add-on plus a small charge per text |

Protections for SMS:
- Codes expire after 5 minutes and a new one can be requested once a minute. A person can request at most 10 texts an hour.
- **Changing or adding a mobile number** for SMS codes needs a fresh code from an existing method (or an administrator identity check), and the person is emailed at once: "The mobile number for your Board Hub sign-in codes was changed."
- Only Australian mobile numbers at launch, to limit cost and fraud. Others can be enabled by an administrator.
- Sensitive actions (section 9) accept either method, but the security history shows which method was used.
- If an administrator chooses, SMS can be limited to a backup method for administrator, Chair and Company Secretary accounts, so those accounts must use an app. Recommended.

### 8.1 Managing your own
My account, Security shows each method (authenticator apps and SMS numbers, shown as the last three digits only) with its name and date added. Options:
- **Add a backup method**: a second app (for example a password manager) or an SMS number.
- **Change mobile number** for SMS codes (protected as in section 8.0).
- **Rename** an authenticator.
- **Remove** an authenticator: requires a fresh code. The last one cannot be removed, only replaced (add the new one first).
- **Generate new recovery codes**: requires a fresh code. Old codes stop working at once.

Supabase ends all other sessions when a new authenticator is verified, which is the safe behaviour we want.

### 8.2a Lost authenticator app, has SMS set up
The person signs in with an SMS code instead, then removes the lost app and sets up a new one from My account. The account owners are not notified (this is normal use), but the person is emailed and it is logged.

### 8.2 Lost phone, has recovery codes
1. Sign in with email and password, choose "Use a recovery code instead", enter one code.
2. A server function checks the code (stored only as a one-way hash), marks it used, removes the old authenticators, and takes the person straight into setting up a new one.
3. New recovery codes are issued. The person, the account owners and the audit log are all notified.

### 8.3 Lost phone, no recovery codes
1. The sign-in page offers "I cannot use my authenticator or recovery codes". This sends a request to the administrators. It does not remove anything by itself.
2. An administrator confirms the person's identity **by phone or video call using contact details already on file**, never using details given in the request, and never by email alone.
3. The administrator chooses "Reset two-step verification" on the person's record, ticks "I have confirmed this person's identity by phone or video", and records how.
4. A server function deletes the authenticators (this also ends all the person's sessions in Supabase). On next sign-in the person goes through set-up again.
5. The person and both account owners are emailed. Audit log entry includes who approved it and how identity was checked.

### 8.4 Resetting a senior account
For an administrator, the Chair or the Company Secretary, step 3 above creates a **request** that a second person from that group must approve within 24 hours. Nobody can reset their own.

### 8.5 Compromised authenticator
Treat as an incident: suspend the account (ends sessions), reset password and two-step verification, review the audit log for that person, then restore. Follows the incident response steps in the security plan.

---

## 9. Sessions

| Control | Setting | How |
|---|---|---|
| Inactivity timeout | 30 minutes (D6) | Supabase inactivity timeout (Pro), plus a browser timer that warns at 25 minutes: "You will be signed out in 5 minutes. Stay signed in?" |
| Maximum session | 12 hours (D7) | Supabase time-boxed sessions (Pro) |
| Token life | 10 minutes | Short sign-in tokens so changes and sign-outs take effect quickly. Supabase advises not going below 5 |
| Step-up for sensitive actions | Fresh code within 15 minutes | Server functions check when the last two-step code was entered before: changing password or email, managing authenticators, managing people or roles, changing security settings, casting a vote, signing a document, downloading a full board pack |

### 9.1 My sessions
My account, Security lists active sessions (browser, device type, approximate location, last active) with "Sign out" on each and "Sign out of all other devices".

### 9.2 Sign out
Sign out clears the session in Supabase and in the browser, and removes any cached pages and pack positions held in the browser.

### 9.3 Shared or public computers
The sign-in page offers "This is a shared computer", which sets a 10-minute inactivity timeout and stores nothing after sign-out.

### 9.4 Ending someone else's sessions
Used when an administrator removes or suspends a person, or chooses "Sign out everywhere". A server function blocks the account in Supabase and deletes that person's sessions. **Verify in build spike:** the exact Supabase admin method for ending another user's sessions immediately (blocking the user plus deleting their session rows is the expected approach).

---

## 10. Changing details

| Change | Who | How |
|---|---|---|
| Name, position, mobile | The person or an administrator | Normal edit, logged |
| Email address | The person (D5) | Enter new address, confirm a code sent to **both** old and new addresses (Supabase secure email change), administrators notified |
| Email address | Administrator | Only after an identity check, recorded on the change. The person is notified at both addresses |
| Access level, board member, committees | Administrator, Chair, Company Secretary | Takes effect on the next request. The person is emailed. Logged with old and new values |
| Account owner transfer | Account owner, approved by the other owner | Logged, both notified |

---

## 11. Removing access (offboarding)

One action, "Remove access", does all of this, and the confirmation screen lists it:
1. Blocks sign-in and ends all sessions immediately.
2. Removes them from future meeting attendee lists and from committees (past records unchanged).
3. Cancels pending signature requests and pending votes that are addressed to them, and tells the organiser.
4. Reassigns or flags their open actions to an administrator.
5. Keeps their name on past minutes, decisions, votes, signatures and the interests register.
6. Emails them a short confirmation and records the reason (term ended, resigned, other).
7. Adds a reminder to the next quarterly access review to confirm the removal.

Files already downloaded cannot be recalled, which is why downloads are watermarked and logged.

Scheduled checks run daily:
- Guests whose access end date has passed are set to Access expired.
- Directors whose term has ended are flagged to administrators (not removed automatically, since terms are often extended).
- Invitations older than 24 hours are marked expired.
- Accounts with no sign-in for 90 days are flagged for review.

---

## 12. Administrator tools (People page)

For each person, depending on state:

| Action | Notes |
|---|---|
| Send, resend or cancel invitation | |
| Send password reset | Never shows or sets a password |
| Reset two-step verification | Identity check required, second approver for senior accounts |
| Unlock account | After lockout (section 6.3) |
| Suspend and restore | Reversible, ends sessions |
| Sign out everywhere | |
| Change access level, board member, committees, term dates, guest end date | |
| Remove and restore access | Section 11 |
| View security history | That person's sign-ins, failures, resets, role changes |

Page-level tools:
- Filters: state, access level, two-step not set up, never signed in, locked, term ending soon.
- **Access review** (quarterly): every active person listed with access level, last sign-in and two-step status. Each must be confirmed or removed before the review can be recorded. Result kept in the audit log.
- Export of the people list (no passwords or secrets, obviously, and no recovery data).

---

## 13. Email (Resend)

All sign-in emails go through Resend from a verified Initiative domain (D10), using our own branded templates.

- **Approach:** Supabase's "Send Email" hook calls our server function, which sends with Resend's API using our templates. This gives one look for all emails and lets us record delivery. Fallback: Supabase's custom SMTP setting pointed at Resend.
- **Link tracking off** for all account emails, so links are not rewritten.
- **Links go to a Board Hub page with a Continue button,** not straight to a one-time link, so email scanners cannot use them up.
- **No governance content in any email,** only a prompt to sign in (as in the security plan).
- Every email says who it is from, why it was sent, and what to do if it was unexpected.

Account emails needed:
Invitation; invitation reminder; welcome (after set-up); SMS mobile number added or changed; password reset; password changed; email change confirmation (old and new address); email changed; two-step verification added, removed or reset; recovery codes used; recovery codes regenerated; new device sign-in; account locked; account unlocked; access level changed; access suspended; access restored; access removed; guest access ending soon; reset request awaiting your approval (senior accounts).

---

## 14. Records and audit

Supabase keeps its own sign-in logs for a limited time only, so Board Hub copies every account event into its own `security_events` table, kept for seven years. Each entry records: when, who it affected, who did it, what happened, the network address and browser, and for administrator actions the reason given and the identity check used.

Events recorded: invitation sent, resent, cancelled, accepted, expired; sign-in success and failure; lockout and unlock; code failures; password reset requested and completed; password changed; email change requested and completed; authenticator added, renamed, removed, reset; recovery code used; recovery codes regenerated; session ended by user or administrator; inactivity sign-out; access level or board status changed; suspended, restored, removed; guest access expired; access review completed; confidentiality acknowledgement accepted.

The audit log page gets a "Security" filter, and each person's record shows their own security history.

---

## 15. Data model (summary)

| Table | Purpose |
|---|---|
| `people` | Name, position, mobile, state, term dates, confidentiality acknowledgement date. One row per person, linked to the Supabase user |
| `memberships` | Access level, board member flag, guest end date, account owner flag |
| `committee_members` | Committee membership |
| `invitations` | Sent date, expiry, sent by, status, delivery result |
| `recovery_codes` | One-way hashes of each person's codes, used date |
| (Supabase) `auth.mfa_factors` | Each person's authenticator apps and SMS numbers, managed by Supabase |
| `sign_in_attempts` | Failure counts for lockout (short retention) |
| `reset_requests` | "I cannot use my authenticator" requests, identity check notes, approver |
| `security_events` | Permanent account event log (section 14) |
| `access_reviews` | Quarterly review results |
| `known_devices` | Browsers seen per person, for new device notices |

All in a schema protected by Row Level Security. Recovery codes, sign-in attempts and reset requests are readable only by server functions.

---

## 16. Server functions

Privileged actions run only on the server, using the Supabase service key, which never reaches the browser.

| Function | Who can call it | Checks |
|---|---|---|
| `invite-person`, `resend-invitation`, `cancel-invitation` | Admin group | Fresh code, valid email, not already active |
| `sign-in` | Anyone | CAPTCHA, lockout counts (section 6.3) |
| `redeem-recovery-code` | Person part way through sign-in | Password already verified, code valid and unused |
| `request-mfa-help` | Person part way through sign-in | Rate limited, notifies administrators |
| `reset-mfa` | Admin group | Fresh code, identity check recorded, second approver for senior accounts, not themselves |
| `change-access` | Admin group | Fresh code, not own role, last owner protection |
| `suspend-person`, `restore-person`, `remove-person` | Admin group | Fresh code, not themselves, last owner protection |
| `sign-out-everywhere` | Admin group, or the person for themselves | |
| `send-auth-email` | Supabase Send Email hook only | Signed request from Supabase |
| `daily-account-checks` | Scheduler only | Section 11 scheduled checks |

Every function writes to `security_events`.

---

## 17. Screens to add to the prototype

So these flows can be tested before building, the prototype will gain:

1. Sign-in: wrong password message, lockout message, "Use a recovery code", "I cannot use my authenticator", shared computer option.
2. Forgot password and reset password pages, including expired and used links.
3. Invitation acceptance: create password, set up authenticator (QR code and key), save recovery codes, confidentiality acknowledgement, check details.
4. My account: profile, Security (password, authenticators, recovery codes, sessions), notification preferences.
5. Inactivity warning dialog and the signed-out page.
6. People: the full state list, filters, every action in section 12, reset two-step verification with identity check, second-approver request, security history per person.
7. Remove access confirmation listing everything that will happen.
8. Audit log Security filter.
9. A preview page of every account email.

---

## 18. Test plan for this area

Before launch, each of these is tested in the prototype (flow and wording) and then against the real build (security):

**Access control**
- A signed-in user without two-step verification gets no data from any table or file, called directly with the API, not just through the screens.
- Every access level reads and changes only what the permission matrix allows, tested by direct API calls.
- A role change takes effect on the next request without signing out.
- A removed or suspended person's existing session stops working within one minute.
- Signed file links expire and cannot be reused after removal.
- Nobody can change their own access level, and the last account owner cannot be removed.

**Accounts**
- Invitation: accept, expired link, reused link, already active, bounced email, stopping half way and resuming.
- Password: reset for real and unknown addresses (same response), expired and reused links, weak and leaked passwords, change password ends other sessions.
- Two-step: set up with app, set up with SMS, add the other as backup, sign in with each, SMS code expiry and resend limits, change mobile number needs a fresh code and sends an email, remove (not the last), lost phone with recovery code, lost phone without, senior account reset needs second approver, reset ends sessions.
- Lockout after 5 failures, unlock by administrator, notification sent.
- Email change confirmed at both addresses, cancelled half way.
- Inactivity warning and sign-out; maximum session length; shared computer mode.
- Guest access expiry.

**Email**
- Every account email arrives from the Initiative's domain, passes SPF, DKIM and DMARC, contains no governance content, and its link survives an email scanner opening it first.

**Records**
- Every event in section 14 appears in the audit log with the right person, actor and details.

**Independent check**
- The penetration test in the security plan specifically covers sign-in, recovery, administrator functions and Row Level Security bypass attempts.

---

## 19. Build order

1. **Build spike** (small test project on Pro): prove the three **Verify in build spike** items, SMS codes through Twilio to an Australian mobile, the Send Email hook with Resend, and the `aal2` restrictive policy on tables and storage.
2. Database tables, Row Level Security and the restrictive two-step policy, with automated tests.
3. Invitation and first sign-in flow.
4. Sign-in, lockout, forgot and change password.
5. Two-step management, recovery codes, administrator reset with second approver.
6. Sessions, inactivity, step-up checks, sign out everywhere.
7. People management, offboarding, scheduled checks, access review.
8. Account emails.
9. Security events and audit log views.
10. Full test plan (section 18), then penetration test.
