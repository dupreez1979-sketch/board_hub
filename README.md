# The Initiative Hub

Governance portal for the board of the National Children's Theatre Initiative.

This stage is a clickable prototype of the user interface. All data is fictional sample data held in the browser. Nothing is sent to a server, and email, downloads, uploads and sign in are simulated.

## Run it

```bash
npm install
```

```bash
npm run dev
```

## What is here

- `src/pages` holds one file per area: dashboard, meetings, agenda and minutes editor, board pack reader, actions and decisions, circular resolutions, documents and signatures, people, interests, committees, annual work plan, settings and audit log.
- `src/store.ts` holds the prototype data store and the rules (stages, permissions, voting, pack building).
- `src/seed.ts` holds the sample data.
- `docs/security-plan.md` is the security plan for the real build (Supabase, Netlify, Australian Privacy Act, ACNC Governance Standards).

The brand display font is licensed and is not stored in this repository. Place `CharlieKingdom.woff` in `public/fonts/` locally.

## Design approach

The Initiative Hub uses a quiet, working version of the Initiative brand, agreed after reviewing the first prototype.

- The brand shows in the navy sidebar, the logo, the sign-in screen and the board pack cover. The display font (Charlie Kingdom) is used only there.
- Working screens use Inter in sentence case, a white surface, thin borders and no offset shadows.
- Pink is reserved for the one main action on a page and the current page marker.
- Status colours have one meaning each: red is a problem, amber is draft or waiting, green is done, blue is in progress.
- Text on colour must meet the 4.5 to 1 contrast standard.
