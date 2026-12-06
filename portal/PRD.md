# PRD 1 of 3: Web Portal (UI/UX)

Owner: Founder · Build tool: Antigravity · v0.1 · 20 Nov 2026

Companion documents: PRD 2 (Backend) and PRD 3 (Mobile App). The parent product PRD defines the business rules. If this document and the API contract disagree on data, the contract wins.

## 0. How to use this in Antigravity

- Create `/portal` in the shared repo and save this document as `/portal/PRD.md`.
- Add a project rules file for the agent (check Antigravity's docs for the exact feature name) with these rules: follow `PRD.md`, never edit `/contracts`, add no dependency without a stated reason, run lint, type-check and tests before finishing a task.
- Do not paste the whole PRD as one task. Work phase by phase (section 12). For each phase, ask the agent for a plan first, review it, then let it build.
- Until the backend is ready, run the mock API generated from `/contracts/openapi.yaml` (Prism). Never hand-write API types: generate the client from the contract.

**Kickoff prompt (paste first):**

> You are building the web portal for a municipal civic complaint management platform. Read /portal/PRD.md fully. Build only inside /portal. Visual direction is calm, minimal, premium and government-grade: light theme, restrained colour, generous whitespace, precise typography. No gradients, no glow, no neon, no glassmorphism, no emojis, no stock illustrations. Start with Phase 0 only. Before writing code, give me a short plan listing the folder structure, libraries and the design tokens you will implement.

## 1. Context

A municipal corporation receives civic complaints from residents on WhatsApp. Ward officers, department heads, zone officers and the commissioner use this portal to triage, assign, forward, escalate, review and close complaints, and to watch performance and integrity. Field officers work in the mobile app, and ward officers also review there. This portal must feel like serious public infrastructure software: trustworthy, quiet and fast.

## 2. Users

| Role | What they do in the portal |
| --- | --- |
| Commissioner / senior officer | City-wide picture, escalations, league tables, integrity flags, reports |
| Zone officer | Same for their zone, arbitration of forwarding disputes |
| Department head | Complaints of their department across authorised wards |
| Ward officer | Triage, assign, forward, hold, close, review resolutions, watch SLA |
| Auditor (read-only) | Browse complaints, flags, audit log, run audit checks |
| Super admin | Org tree, users, catalogue, SLA, escalation, templates, devices, configuration |

The hierarchy has five or more levels and the level names differ per corporation, so never hard-code role or level names. Read them from the API.

## 3. Design direction

**Feel:** a modern government office rendered in software. Light, ordered, confident. Futuristic through precision and speed, not through effects.

**Principles**

1. Content first. Every pixel carries information or whitespace, never decoration.
2. One primary colour. Colour is used for meaning (status, SLA, severity), not ornament.
3. Density with calm. Data-dense tables, but generous spacing and clear hierarchy.
4. Every number is traceable. Clicking a figure opens the complaints behind it.
5. Quiet motion. Only to explain change.

**Signature details (the restrained futuristic layer)**

- Command palette (Ctrl or Cmd + K): jump to a complaint by ID, a ward, an officer or a screen.
- Live data: counters and lists update through server-sent events, with a subtle one-second highlight on change and a small Live indicator showing last update time.
- Evidence comparison: before and after photos side by side with a draggable slider and verification chips (Location verified, Device verified, Time on site).
- Split-pane inbox: list on the left, detail on the right on wide screens.
- Keyboard shortcuts for common actions, shown in tooltips.
- Map with a muted light basemap, clustering, thin ward boundaries and SLA-coloured markers.
- Sticky table headers, column chooser and saved views.

**Design tokens** (implement as CSS variables and Tailwind theme; every component uses tokens, never raw hex)

| Token | Value | Use |
| --- | --- | --- |
| `--bg` | #F6F7F9 | App background |
| `--surface` | #FFFFFF | Cards, tables, panels |
| `--border` | #E2E5EA | 1px hairlines |
| `--text` | #0F1B2D | Primary text |
| `--text-muted` | #5B6676 | Secondary text |
| `--primary` | #12355B | Buttons, links, active nav, header band |
| `--primary-hover` | #0D2A4A | Hover |
| `--primary-subtle` | #E8EEF5 | Selected rows, soft fills |
| `--success` | #1F7A4D | Resolved, on time |
| `--warning` | #B7791F | Near breach, on hold |
| `--danger` | #B42318 | Breached, fake flag, errors |
| `--info` | #1D5FA8 | Informational chips |

Configurable branding: corporation name, logo and primary colour come from configuration. Ship with a neutral placeholder mark. Do not use the National Emblem, any corporation's logo or name, or imitations, unless the client supplies authorised assets.

**Typography:** Inter for Latin, Noto Sans Devanagari for Marathi, both loaded locally or from the font provider with a fallback stack. Scale 12, 14, 16, 20, 24, 32. Weights 400, 500, 600 only. Tabular numerals for all figures and IDs. Marathi text runs longer: every layout must survive 30 percent longer strings without truncation of critical labels.

**Layout:** 4px base grid (use multiples of 8 for layout). Left sidebar 232px, collapsible to 64px. Top bar 56px with breadcrumb, global search, language switch, notifications, user menu. Content max width 1440px. Cards have a 1px border, 10px radius and no shadow. Inputs and buttons use a 6px radius and 40px height. Popovers and menus use one soft shadow level.

**Motion:** 150 to 200ms ease-out. No bounce, parallax or looping animation. Respect reduced motion.

**Icons:** Lucide, 1.5px stroke, 16 or 20px.

**Charts:** restrained. Bars, lines and sparklines with direct labels. One hue ramp plus status colours. No 3D, no pies beyond three slices, no gradients.

**Do not:** dark neon, purple or cyan glow, gradient backgrounds, glassmorphism, emoji in UI, stock illustrations, marketing hero sections, lorem ipsum, centred-everything layouts, inconsistent spacing.

**Accessibility:** WCAG 2.1 AA minimum, full keyboard operation, visible 2px focus ring in `--primary`, text contrast at least 4.5:1, labelled controls, reduced-motion support. Follow Indian government web guideline principles where applicable (confirm exact requirements with the client).

## 4. Tech stack and rules

- Next.js (App Router) with TypeScript in strict mode, Tailwind CSS, shadcn/ui components restyled entirely to the tokens above (it must not look like default shadcn).
- TanStack Table for data tables, TanStack Query for data fetching, Recharts for charts, MapLibre GL for maps.
- i18n with `next-intl` (or equivalent). English and Marathi at launch. All strings live in translation files, never inline.
- API client generated from `/contracts/openapi.yaml` (orval or openapi-typescript). Never hand-write request or response types.
- Auth tokens in secure HTTP-only cookies. No tokens in local storage.
- Tests: Vitest for units, Playwright for end-to-end flows, axe for accessibility checks.
- The UI never decides permissions. It hides or disables actions based on what the API returns, and the server enforces everything.

## 5. Navigation

Sidebar groups: Overview, Complaints (Inbox, Review queue, All complaints), Monitoring (SLA monitor, Map, Performance), Integrity (Flags, Audits), Reports, Administration (Organisation, Users, Devices, Catalogue, SLA and escalation, Templates, Settings), Audit log. Items appear only if the role allows them.

## 6. Screens

**6.1 Login.** Split layout. Left: solid primary panel with logo, corporation name in both languages and one short line of text. Right: phone number, OTP step, language switch. No illustrations. Clear error text, rate-limit message, and a link for access help.

**6.2 Dashboard (role-aware).**

- Commissioner or zone: KPI row (Open, Past SLA, Escalated, Resolved today, Reopen rate, Citizen-confirmed resolution rate), each with value, change versus last week and a sparkline. Below: ageing buckets (0-1, 1-3, 3-7, 7-15, 15+ days), ward league table, hotspot map, escalation inbox, integrity flags summary, category breakdown.
- Ward officer: New, Near breach, Awaiting my review, Forwarded in and out, field officer workload strip.
- Department head: department queues by type and ward.
- Every figure is clickable and opens the filtered complaint list.

**6.3 Complaint inbox.** Filter bar (ward, type, subtype, status, SLA state, priority, date, assignee), saved views, search by ID. Table columns: ID, type and subtype, ward, status chip, SLA chip with countdown, assignee, age, last update. Row click opens the split-pane detail. Bulk assign for ward officers.

**6.4 Complaint detail (the hero screen).**

- Header: ID, status chip, SLA chip with countdown and total age, priority, current owner, and a sticky permissioned action bar.
- Left: unified timeline from citizen submission to closure. Each event shows who, when, from which role, and verification markers. Includes message delivery and read status of notifications sent to the citizen.
- Centre: citizen photo, issue details, and the evidence comparison (before and after with slider).
- Right: mini map with complaint pin and resolution pin, distance between them, citizen contact shown only as the role allows (masked by default), SLA and escalation history, forward history.
- A forwarded complaint always shows original submission time and time spent per ward.

**6.5 Action dialogs**

- Assign: searchable field officer list with current workload counts.
- Forward: target ward, mandatory reason, shows the forward count and limit, and states that the SLA clock continues from the original submission.
- Hold: reason from a fixed list, expected resume date, shows the maximum hold duration.
- Close: type (Fake, Duplicate, Not in jurisdiction), mandatory reason, notice if second approval is required.
- Reject resolution: reason required.
- Escalate: target level and reason.
- Each dialog states what will happen to the citizen (which message they receive).

**6.6 Resolution review queue.** Cards or rows with before and after photos, GPS distance, time on site, device and integrity chips, and approve, reject and reopen actions. Show a note when the logged-in user is not allowed to approve a complaint they resolved themselves.

**6.7 SLA monitor.** Three lists: Near breach, Breached, Escalated. Shows level currently holding the complaint and time at each level.

**6.8 Map.** Complaint markers coloured by SLA state, clusters, ward boundary layer, filter panel, heat layer toggle for repeat locations.

**6.9 Performance.** Ward league table, officer scorecards (ward and field), workload, resolution time, reopen rate, fake-closure rate, audit pass rate, review-time distribution. Always present as signals with context, never as verdicts.

**6.10 Integrity console.** Flags table with severity, type, officer, complaint, status. Detail drawer shows the evidence behind the flag. Actions: dismiss with note, confirm, request audit. The portal offers no punitive action.

**6.11 Audits.** List of sampled complaints for physical re-verification, assignee, due date, result form with photo upload.

**6.12 Reports.** Pick report type, scope, date range, language and format (PDF or Excel). Generated asynchronously. List of past reports with status and download.

**6.13 Administration**

- Organisation: tree view to add, rename, move and deactivate nodes with configurable level names.
- Users: invite by phone, assign role and node, deactivate, see last login.
- Devices: approve or revoke field and ward devices.
- Catalogue: categories and subtypes with English and Marathi labels, active toggle, department mapping and priority.
- SLA and escalation: SLA policy table and ladder editor. Changes go through a second-approver flow and are logged.
- Templates: message templates per language and event.
- Settings: geofence radius, minimum time on site, hold limits, forward limit, audit sampling percentage. Each change shows who approved it.

**6.14 Audit log.** Filter by actor, entity, action and date, with export. Read-only, with no edit or delete anywhere.

## 7. Multilingual behaviour

- Language switch in the top bar and login screen, saved to the user profile.
- Dates as dd/MM/yyyy, Western digits by default (Devanagari digits optional, **TBD**).
- Catalogue and status labels come from the API in the user's language.
- Citizen and officer free text is shown exactly as written, with no silent translation.
- Reports and exports render Marathi correctly.

## 8. States

Every screen needs: skeleton loading, empty state (one line and one action), error state with retry and a request ID, 403 page, 404 page, session-expired dialog, offline banner, and optimistic updates only where safe.

## 9. Mock and seed data

Use realistic, fictional data: 3 zones, 8 wards with invented names, 12 categories with subtypes, 60 complaints across all statuses and SLA states, bilingual labels, sample before and after photos, flags and audits. Never use a real corporation's name, real people or real phone numbers.

## 10. Performance

First load under 2 seconds on a normal broadband connection, tables virtualised past 200 rows, route-level code splitting, images lazy-loaded, map loaded only on demand.

## 11. Out of scope

Citizen-facing portal, WhatsApp bot, dark theme (MVP), billing, public API.

## 12. Phases (give the agent one at a time)

- **Phase 0:** design tokens, base components, layout shell, i18n, login screens, auth on mock API.
- **Phase 1:** inbox and complaint detail (read-only), command palette.
- **Phase 2:** actions: assign, forward, hold, close, review, escalate.
- **Phase 3:** dashboards, SLA monitor, map, live updates.
- **Phase 4:** performance, integrity console, audits, audit log.
- **Phase 5:** administration screens and reports.
- **Phase 6:** accessibility pass, Marathi QA, performance, end-to-end tests, bug fixing.

## 13. Acceptance criteria

1. Every screen uses only design tokens and passes an automated check for no raw hex values.
2. The whole UI works in English and Marathi, with no hard-coded strings and no clipped labels.
3. Every action is hidden or disabled by API permissions, and a forbidden call shows a clear message.
4. Complaint detail shows the full timeline, evidence comparison, SLA countdown, total age and forward history.
5. Keyboard-only use works across inbox, detail, dialogs and command palette.
6. axe reports no serious or critical issues on core screens.
7. Playwright covers login, inbox filtering, assign, forward, close, review and language switch.
8. A reviewer unfamiliar with the project describes the look as clean, official and modern, with no neon, no gradients and no decoration.
