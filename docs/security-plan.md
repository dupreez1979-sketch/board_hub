# The Initiative Hub Security Plan

**Organisation:** National Children's Theatre Initiative (the Initiative)
**System:** the Initiative Hub, the private online workspace of the National Children's Theatre Initiative, made up of modules (Governance, Fund, and others later)
**Status:** Draft v0.1, December 2026
**Owner:** Company Secretary (to be confirmed)

---

## 1. Purpose and scope

The Initiative Hub will store and share the Initiative's governance information, including board papers, minutes, resolutions, registers, conflict of interest declarations and personal information about directors. This plan sets out how the system will protect that information and how it supports the Initiative's obligations under:

- the **Privacy Act 1988 (Cth)** and the **Australian Privacy Principles (APPs)**, including the **Notifiable Data Breaches (NDB) scheme**
- the **ACNC Governance Standards** and record-keeping obligations under the **ACNC Act 2012**

The plan covers the web application, the database, file storage, authentication, hosting, source code and the people and processes around them.

## 2. Architecture summary

| Layer | Service | Notes |
|---|---|---|
| Front end | React, Vite and TypeScript | Static files only. Holds no secrets. |
| Hosting | Netlify | HTTPS only, security headers, preview deploys for review |
| Database | Supabase Postgres (Sydney region) | Row Level Security on every table |
| Authentication | Supabase Auth (Pro plan) | Invite only, mandatory MFA by authenticator app only (no SMS). Full detail in `docs/auth-plan.md` |
| File storage | Supabase Storage (private buckets) | Access through short-lived signed links only |
| Server logic | Supabase Edge Functions or Netlify Functions | The only place privileged keys are used |
| Email | Resend, from `childrenstheatre.com.au` (subdomain to be set) | Sent only from server functions. Messages carry a prompt to sign in, never governance content |
| Source code | GitHub (private repository) | Branch protection, dependency alerts |
| Investment Fund module | Same stack, separate `fund` schema and buckets | Walled off from the Governance module. Full detail in `docs/investment-fund-plan.md` |

## 3. Key assumptions

These come from decisions already made and shape the controls below.

1. **Directors use personal devices and personal email addresses.** The Initiative cannot manage or lock down these devices, so the system cannot rely on device security. Identity checks, session limits and download controls carry more of the load.
2. **Directors can view and download board papers.** Downloads are allowed but are watermarked, logged and limited to what each person's role permits.
3. **Data stays in Australia** wherever the service allows it (see section 9).

## 4. Authentication (who can get in)

| Control | Detail |
|---|---|
| Invite only | Public sign-up disabled. Only an Administrator can invite a user. Invitations expire after 72 hours. |
| Mandatory MFA | Every user must enrol an authenticator app (TOTP) before they can see any data. Enforced in the database through the session's assurance level, not just in the app. |
| Recovery | One-time recovery codes issued at MFA enrolment. Lost access is reset by an Administrator after identity is confirmed by phone or video call, never by email alone. |
| Passwords | Minimum 12 characters. Checked against known leaked passwords. |
| Brute force protection | Rate limiting and temporary lockout after repeated failed attempts. |
| Session timeout | Signed out after 30 minutes of inactivity, with a warning shown first. Maximum session length of 12 hours. |
| Step-up check | Re-confirm MFA before sensitive actions: changing roles, exporting registers or bulk downloads. |
| Session control | Users can see their active sessions and sign out of all devices. Administrators can revoke all sessions for a user immediately. |

**Why this matters with personal email:** a director's personal email account is outside the Initiative's control and could be compromised. Mandatory MFA means a stolen email account or password alone is not enough to get into the Initiative Hub, and password resets cannot bypass MFA.

## 5. Authorisation (what each person can see and do)

### 5.1 Roles (initial set, to be confirmed with the UI design)

| Role | Summary |
|---|---|
| Chair | Full read access to board material. Approves minutes and agendas. |
| Director | Read and download board material for meetings and committees they belong to. Votes on resolutions. |
| Company Secretary | Prepares meetings and board packs, manages registers, records minutes. |
| Committee Member | Access limited to their committee's material. |
| Observer | Read only access to specific items they are invited to. No downloads by default. |
| Administrator | Manages user accounts and settings. Does not automatically see confidential board papers. |

### 5.2 Rules

- **Least privilege:** each person gets only the access their role needs.
- **Row Level Security (RLS)** is turned on for every table. The database checks the user's role on every request, so data is protected even if the app's screens were bypassed.
- **Committee and meeting level access:** papers are visible only to the members of the relevant board or committee meeting.
- **Conflicts of interest:** when a director declares a conflict on an agenda item, the related papers and minutes for that item are hidden from them automatically, supporting ACNC Governance Standard 5.
- **Separation of duties:** user administration and access to confidential content are separate permissions.
- **Default deny:** anything not explicitly allowed is refused.

## 5a. Modules

The Initiative Hub is one sign-in with separate modules. Each module is walled off from the others in the database, file storage and screens. A person only sees the modules they have been granted.

| Module | For | Colour (sidebar band, module label, browser tab) |
|---|---|---|
| Governance | The Board: meetings, board packs, minutes, resolutions, registers, documents | Navy `#073b4c` (the current look) |
| Fund | The Children's Theatre Investment Fund and the Children's Theatre Advisory Council | Deep plum `#3f2366`, with brand plum `#9b5de5` as its accent |
| Later modules | For example a Social Theatre Advisory Group | A colour from the brand palette not used for status |

Rules every module follows, so new ones can be added without reworking security:
- **A module is a row in a module registry** (id, name, colour, icon, database schema, storage buckets). Access is a grant of that module to a person (`core.module_grants`), with roles inside the module held separately.
- **Own schema, own buckets, own policies.** Every table in a module's schema carries restrictive policies requiring two-step sign-in (aal2) and `has_module('<module>')`. No foreign keys or views join two modules.
- **Data crosses modules only through named server functions** that copy a fixed, reviewed snapshot. The Fund to Governance bridge in `docs/investment-fund-plan.md` is the pattern.
- **Colour tells you where you are, never what to do.** Each module has its own sidebar colour, a module label beside the page title and its name in the browser tab ("Fund · The Initiative Hub"). The pink action colour and the status colours (red, amber, green, blue) mean the same in every module.
- **People with more than one module** get a switcher under the logo. People with one module never see the others named anywhere, including in emails, search and notifications.
- **Emails name the module, never the content:** "Something is ready for you in the Fund module of the Initiative Hub."

The Initiative also has a separate stakeholder site called the Portal, used to share documents externally. The Initiative Hub is internal only and is not connected to the Portal.

## 6. Data protection

| Control | Detail |
|---|---|
| Encryption in transit | HTTPS (TLS 1.2 or higher) everywhere, with HSTS. |
| Encryption at rest | Provided by Supabase for the database, backups and file storage. |
| Private storage | No file has a public web address. Each view or download uses a signed link that expires within 5 minutes. |
| Download controls | Each download is watermarked with the director's name, date and time, and recorded in the audit log. |
| Email notifications | Emails contain no confidential content, only a prompt to sign in. This protects against compromised personal inboxes. |
| Minimal personal data | Collect only what is needed for governance purposes (APP 3). |
| Backups | Daily backups plus point-in-time recovery (requires a paid Supabase plan). Restores are tested every six months. |

## 7. Keys, secrets and infrastructure

- The Supabase **service role key** is never placed in front end code or GitHub. It is used only in server functions.
- The browser only receives the **publishable key**, which can do nothing that RLS does not allow.
- All secrets are stored in Netlify and Supabase environment settings.
- The **Resend API key** is held the same way and used only in server functions. Email is sent from a verified Initiative domain with SPF, DKIM and DMARC set up, so directors can trust that a message is genuine.
- **Security headers** on Netlify: Content Security Policy, HSTS, X-Frame-Options (deny), X-Content-Type-Options, Referrer-Policy and Permissions-Policy.
- **GitHub:** private repository, protected main branch, changes go through pull requests, Dependabot alerts enabled, secret scanning enabled.
- **Admin accounts** on GitHub, Netlify and Supabase all require MFA and are limited to named people.

## 8. Audit and monitoring

- **Audit log** records sign-ins, views, downloads, edits, deletions, role changes and exports, with who, what and when. Entries cannot be edited or deleted, including by Administrators.
- **Sign-in history** visible to each user and to Administrators.
- **Alerts** for unusual activity, such as sign-ins from a new country, many failed attempts, or unusually high download volumes.
- **Supabase security advisor** run before every release.

## 9. Australian Privacy Act compliance

The Initiative may fall under the small business exemption depending on annual turnover, but the Initiative Hub will be built to comply with the APPs regardless, as good practice and to protect directors.

| Obligation | How the Initiative Hub supports it |
|---|---|
| APP 1: Open and transparent management | A privacy notice inside the Initiative Hub explains what personal information is held and why. |
| APP 3: Collection | Only information needed for governance is collected. |
| APP 5: Notification | Directors see a collection notice when they first sign in. |
| APP 6: Use and disclosure | Information is used only for the Initiative's governance purposes. |
| APP 8: Cross-border disclosure | Supabase is hosted in the Sydney region. Netlify serves only the application code, not governance data. Email is sent through Resend, which processes recipient names and addresses overseas. This is limited to contact details and a sign-in prompt, and will be recorded and assessed along with any other overseas processing by providers. |
| APP 10 and 13: Quality and correction | Directors can view and update their own profile information. |
| APP 11: Security and destruction | The controls in this plan. Personal information is de-identified or destroyed when no longer needed, subject to the retention rules in section 10. |
| APP 12: Access | Directors can view and export their own personal information. |
| Notifiable Data Breaches scheme | Incident response plan (section 12) includes assessing a suspected breach within 30 days and notifying the OAIC and affected people where required. |

## 10. ACNC Governance Standards and record keeping

| Requirement | How the Initiative Hub supports it |
|---|---|
| Standard 2: Accountability to members | Secure record of meetings, minutes and resolutions that can be produced when required. |
| Standard 3: Compliance with Australian laws | Supports privacy compliance and reliable records. |
| Standard 4: Suitability of responsible people | Stores director declarations and confirmation that each director is not disqualified, with review reminders. |
| Standard 5: Duties of responsible people | Register of interests, conflict of interest declarations per meeting and agenda item, automatic exclusion from conflicted items, and minutes recording declarations. |
| Record keeping (ACNC Act) | Governance records retained for at least 7 years. Records cannot be permanently deleted inside the retention period. Archived records stay read only and searchable. |
| Responsible persons details | Director details kept accurate so ACNC Register updates can be made promptly. |

## 11. People and process

- **Onboarding:** invitation, MFA enrolment, acceptance of the acceptable use and confidentiality terms, and a short device security checklist (screen lock, up to date software, no shared device accounts).
- **Offboarding:** a single "deactivate" action removes access and revokes all sessions on the day a director's term ends. Their historical records are kept for the retention period.
- **Quarterly access review:** a report of who has access to what, confirmed by the Chair or Company Secretary.
- **Guidance for personal devices:** directors are asked to delete downloaded papers when no longer needed and not to forward them. Watermarking supports this.

## 12. Incident response

1. **Contain:** revoke the affected user's sessions, reset their access and disable compromised keys.
2. **Assess:** use the audit log to work out what was accessed. Decide within 30 days whether it is an eligible data breach under the NDB scheme.
3. **Notify:** where required, notify the OAIC and affected individuals, and consider whether the ACNC should be informed.
4. **Review:** record what happened and update this plan.

Contacts, responsibilities and a checklist will be added to a separate incident response document.

## 13. Testing and assurance

- Automated tests for every access rule (for example, an Observer cannot see confidential items and a conflicted director cannot see a conflicted item). These run on every change.
- Supabase security advisor and dependency checks before each release.
- An independent penetration test before real governance data is loaded.
- Annual review of this plan, or sooner after any incident or major change.

## 14. Open questions

- Confirm the final list of roles and what each can do (to be settled during the UI design).
- Confirm session timeout periods with the board.
- Confirm whether Observers may ever download papers.
- Confirm who will hold the Administrator role, and that it is separate from the Company Secretary where possible.
- Decide on a budget for the paid Supabase plan and the penetration test.
