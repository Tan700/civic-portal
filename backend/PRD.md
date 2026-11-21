# PRD 2 of 3: Backend and API

Owner: Partner · Build tool: Antigravity · v0.1 · 20 Nov 2026

Companion documents: PRD 1 (Web Portal) and PRD 3 (Mobile App). The parent product PRD defines the business rules. Items marked **TBD** are not yet decided by the client, so build them as configuration, never as hard-coded values.

## 0. How to use this in Antigravity

- Work inside `/backend`. Save this document as `/backend/PRD.md`.
- Add a project rules file for the agent (check Antigravity's docs for the exact feature name): follow `PRD.md`, the contract is the source of truth, every endpoint needs validation and a permission test, no secrets in code, run lint, type-check and tests before finishing a task.
- **Phase 0 comes first and unblocks the other two people.** Produce `/contracts/openapi.yaml` and the database schema, and get founder review before building features. The portal and the app build against a mock generated from that file.
- Do not give the agent the whole PRD as one task. Work phase by phase (section 14), plan first, then build.
- Any change to the contract goes through a pull request that the portal and app owners approve.

**Kickoff prompt (paste first):**

> You are building the backend for a municipal civic complaint management platform. Read /backend/PRD.md fully. Do Phase 0 only: write /contracts/openapi.yaml covering every endpoint in section 8 with request, response and error schemas and the roles allowed per endpoint, and write the database schema as a Prisma schema with migrations. Do not write feature code yet. Give me a short plan first.

## 1. Context

Residents report problems on WhatsApp through a bot that already exists. This backend is the system of record. It serves the web portal (ward officers, department heads, zone officers, commissioner, admins) and the Android app (field officers and ward officers). It owns the complaint lifecycle, hierarchy and permissions, SLA and escalation, evidence verification, integrity flags, notifications and the audit trail.

## 2. Stack

- Node.js with TypeScript in strict mode. Fastify or Express (keep consistent with the existing bot if it can share code).
- PostgreSQL with Prisma. PostGIS extension for distance and radius queries.
- Contract-first: `openapi.yaml` is the source of truth. Validate requests and responses against it (zod or ajv) and generate types for the clients.
- Background jobs with `pg-boss` (Postgres-based, no extra Redis for the MVP).
- Private object storage behind an interface: local folder or MinIO in development, S3-compatible store in production. Never public URLs. Issue short-lived signed URLs.
- Push notifications through Firebase Cloud Messaging.
- Server-sent events endpoint for live portal updates.
- Tests with Vitest and Supertest against a real test database.
- Docker Compose for local development: API, Postgres with PostGIS, MinIO.

## 3. Multi-tenancy

The client has not decided between one corporation and many. Add `tenant_id` to every business table and to every query from day one. Run a single tenant in the MVP. No cross-tenant access is ever allowed, and a test must prove it.

## 4. Organisation, roles and scope

- Org structure is a tree of `org_nodes` with a configurable type per level (for example corporation, zone, ward). Five or more levels are expected. Store a materialised path or use `ltree` so subtree queries are fast.
- Departments are a second dimension: a department head sees complaints of their department across the wards they are authorised for.
- Roles (extendable): SUPER\_ADMIN, COMMISSIONER, ZONE\_OFFICER, DEPARTMENT\_HEAD, WARD\_OFFICER, FIELD\_OFFICER, AUDITOR (read-only). Level and role display names come from configuration.
- A user has one or more assignments (role plus org node, plus department where relevant). Visibility is the subtree of the node, filtered by department when it applies.
- All visibility filtering happens in one central data-access layer, not scattered across handlers. Every list and detail endpoint goes through it.
- Field officers see open complaints of their ward and their own assigned complaints. Whether they see every ward complaint is **TBD**, so make it a setting.
- Separation of duties: the user who resolved a complaint can never approve it. Enforced in the backend.

## 5. Complaint lifecycle

Statuses (confirm the final set with the client, but keep transitions validated from a config table):

SUBMITTED, SEEN, ASSIGNED, IN\_PROGRESS, RESOLVED\_PENDING\_APPROVAL, RESOLVED, ON\_HOLD, REOPENED, REJECTED, CLOSED\_FAKE, CLOSED\_DUPLICATE, CLOSED\_NOT\_IN\_JURISDICTION.

| From | To | Who | Rules |
| --- | --- | --- | --- |
| SUBMITTED | SEEN | Ward officer or higher in scope | Records who and when |
| SUBMITTED or SEEN | ASSIGNED | Ward officer | Assignee must be a field officer of the same ward |
| ASSIGNED | IN\_PROGRESS | Assigned field officer | Requires successful on-site check-in |
| IN\_PROGRESS | RESOLVED\_PENDING\_APPROVAL | Assigned field officer | Requires valid before and after evidence |
| RESOLVED\_PENDING\_APPROVAL | RESOLVED | Ward officer, not the resolver | Approval recorded |
| RESOLVED\_PENDING\_APPROVAL | REOPENED | Ward officer or higher | Reason required, assignee set back to ward queue |
| any open | ON\_HOLD | Ward officer | Reason from fixed list, maximum duration |
| any open | CLOSED\_FAKE, CLOSED\_DUPLICATE, CLOSED\_NOT\_IN\_JURISDICTION | Ward officer proposes | Reason mandatory, second approver where configured |
| RESOLVED or CLOSED\_\* | REOPENED | Ward officer or higher, or citizen via bot | Reason required |
| any open | forwarded to another ward | Ward officer | Reason mandatory, forward limit, receiving ward may reject back to a zone officer |

Invalid transitions are rejected with a clear error and logged. Every transition appends to an immutable history.

## 6. Data model (logical)

`tenants`, `org_nodes`, `departments`, `users`, `user_assignments`, `devices` (user, device fingerprint, status PENDING/APPROVED/REVOKED, integrity verdict, last seen), `categories`, `subtypes` (stable code, English and Marathi labels, department, priority, active), `complaints` (number, citizen reference, category, subtype, description, address text, landmark, location geography point, ward node, current status, current owner, priority, original created time, source), `complaint_attachments` (kind: CITIZEN\_PHOTO, BEFORE\_PHOTO, AFTER\_PHOTO, AUDIT\_PHOTO, storage key, SHA-256, perceptual hash, GPS lat and lon, GPS accuracy, mock flag, device ID, captured time on device, received time on server), `complaint_events` (append-only timeline: actor, role, action, from and to status, reason, device, location, metadata), `assignments`, `forwards` (from ward, to ward, reason, outcome), `holds`, `sla_policies`, `sla_timers` (stage, started, due, paused total, breached time), `escalation_rules` and `escalation_events`, `integrity_flags` (type, severity, subject user, complaint, evidence refs, status, reviewer, note), `audits` (sampled complaint, auditor, due, result), `notifications` (channel, template, language, status), `message_delivery` (WhatsApp message ID, sent, delivered, read, failed), `templates`, `config_settings` (key, value, changed by, approved by), `config_change_requests`, `audit_log`, `idempotency_keys`, `reports`.

Rules: store stable codes, never display labels. Coordinates are never inferred. Ward is never guessed without an authoritative boundary dataset. `audit_log` and `complaint_events` allow inserts only; block update and delete with database triggers.

## 7. Authentication and sessions

- Officers log in with phone number plus OTP. SMS provider is **TBD**, so put it behind an interface with a development stub that logs the code.
- Short-lived access tokens, rotating refresh tokens, session timeout, revocation on role change or deactivation.
- Rate limiting and lockout on OTP request and verify.
- Mobile app logins require a registered, approved device (section 10).
- Portal tokens and app tokens are distinct types so a stolen token cannot cross over.
- Alert and flag when one account logs in from two devices.

## 8. API (version prefix `/api/v1`)

Every endpoint states which roles may call it, validates input, returns consistent errors (code, message, request ID), and writes an event or audit entry for mutations. Mutating endpoints accept an `Idempotency-Key`.

**Auth and identity:** `POST /auth/otp/request`, `POST /auth/otp/verify`, `POST /auth/refresh`, `POST /auth/logout`, `GET /me`, `PATCH /me/preferences` (language), `POST /devices/register`.

**Complaints (read):** `GET /complaints` (filters: ward, type, subtype, status, SLA state, priority, assignee, date, search), `GET /complaints/{id}`, `GET /complaints/{id}/timeline`, `GET /complaints/{id}/evidence` (signed URLs).

**Complaints (actions):** `POST /complaints/{id}/seen`, `/assign`, `/accept` (if self-accept enabled), `/checkin`, `/resolve`, `/cannot-resolve`, `/review` (approve or reject), `/forward`, `/forward/respond`, `/hold`, `/resume`, `/close`, `/close/approve`, `/reopen`, `/escalate`.

**Evidence:** `POST /complaints/{id}/evidence` (multipart: image, kind, GPS, accuracy, mock flag, device integrity token, device capture time, client SHA-256).

**Analytics:** `GET /analytics/overview`, `/analytics/ageing`, `/analytics/ward-league`, `/analytics/officers`, `/analytics/hotspots`, `/analytics/sla`. Every figure supports a drill-down filter that returns the complaint list behind it.

**Integrity:** `GET /flags`, `GET /flags/{id}`, `POST /flags/{id}/resolve`, `GET /audits`, `POST /audits/{id}/result`.

**Admin:** CRUD for `/admin/org-nodes`, `/admin/users`, `/admin/assignments`, `/admin/categories`, `/admin/subtypes`, `/admin/sla-policies`, `/admin/escalation-rules`, `/admin/templates`, `/admin/settings` (via change requests needing a second approver), `/admin/devices` (approve, revoke).

**Reports:** `POST /reports` (async), `GET /reports/{id}`, `GET /reports/{id}/download`.

**Audit and live:** `GET /audit-log`, `GET /events/stream` (server-sent events scoped to the user).

**Bot integration (service-to-service, signed):** `POST /integrations/bot/complaints` (create), `POST /integrations/bot/message-status` (WhatsApp sent, delivered, read), `POST /integrations/bot/citizen-confirmation` (citizen says fixed or not fixed). Outbound webhooks to the bot: `complaint.status_changed`, `complaint.resolved`, `complaint.closed`, signed with HMAC and a timestamp, retried safely.

## 9. SLA and escalation engine

- SLA policy per subtype: acknowledge time, resolve time, priority, clock start (at submission or at assignment, **TBD**), pause during hold (**TBD**), calendar (24x7 or working hours, **TBD**). All values are data, none are code.
- Total complaint age always runs from original creation. Forwarding never resets the clock (enforced, to be confirmed with the client). Time spent per ward is tracked separately.
- Escalation rules form a ladder: after N hours past a stage, notify a role at a given level. The ladder is **TBD** and configurable per tenant.
- A scheduled job runs every minute, marks near-breach and breach, creates escalation events, and notifies by push, in-app and (where relevant) WhatsApp. It must be idempotent.
- Nobody can switch off escalation for a single complaint.

## 10. Evidence and integrity checks

The backend, not the app, decides whether evidence is valid. All thresholds below are configurable settings with defaults to confirm with the client.

**On check-in and resolve**

- Server time is the only time of record. Device capture time is stored as secondary data.
- Geofence: distance between GPS fix and complaint location must be within a radius (default 100 metres, **TBD**) using PostGIS.
- GPS accuracy must be better than a threshold, otherwise ask for a retry.
- Reject uploads with a mock-location flag, or flag them, per setting.
- Verify the device integrity token server-side (Google Play Integrity). Rooted or tampered devices are blocked or flagged per setting.
- Validate files by real file signature and size. Compute SHA-256 and a perceptual hash. Compare against all stored photos and flag exact or near duplicates (Hamming distance threshold configurable).
- Require a minimum time between check-in and resolve (default **TBD**).
- Before and after photos both required for RESOLVED\_PENDING\_APPROVAL.

**Complaint-level checks**

- Duplicate detection: same subtype within a set distance and time window links the new complaint to the original.
- Impossible travel: successive check-ins by one officer implying an impossible speed produce a flag.
- Rapid or uniform approvals by a ward officer, high fake-closure rate, high cannot-resolve rate, repeated forwarding of the same complaint produce flags.
- Citizen answers Not fixed after resolution: reopen the complaint and add a flag against the resolver's record.
- Random audit sampling: a scheduled job selects a configurable percentage of resolved complaints for physical verification by someone outside the original ward, with higher sampling for flagged officers.

**Principle:** flags are signals for human review. The system never penalises anyone automatically. Each flag stores the evidence that produced it so a reviewer can judge it fairly.

## 11. Notifications and outbox

- Use a transactional outbox: commit the business change first, then deliver. A failed push or WhatsApp send never loses or duplicates a state change.
- Push events: new complaint in ward, assignment, review requested, rejected, reopened, escalation, SLA warning.
- Citizen messages (through the bot): seen, assigned, resolved with after photo and note, closed with reason, reopened. Localised to the citizen's language.
- Store WhatsApp delivered and read receipts per message. Read receipts only exist when the citizen has them enabled, so SLA logic must never depend on them.
- Push messages are localised to each officer's language.

## 12. Security and privacy

- Server-side role and scope checks on every endpoint. A test must prove ward A cannot read, change or infer anything about ward B.
- Input validation on all inputs, parameterised queries, output encoding, CORS locked to known origins, security headers.
- Secrets in environment variables or a secret manager, never in code. Redact phone numbers, coordinates, tokens and signed URLs from logs.
- Citizen phone numbers are masked by default and revealed only where the role allows, with access logged.
- Officers' data is limited to what the process needs. Location is stored only at check-in, photo and resolution moments.
- Configuration changes (SLA, escalation ladder, geofence, roles) need a second approver and are logged.
- Retention and deletion periods for photos and location are configuration (**TBD**).
- Backups, health checks, structured logs with request IDs, and a clear separation of environments.
- Exports and report downloads are logged.

## 13. Testing requirements

- Unit tests for state transitions, SLA maths, geofence, duplicate and flag rules.
- Integration tests for every endpoint including permission failures.
- Negative isolation tests: cross-ward, cross-department, cross-tenant.
- Idempotency tests: repeated requests and webhook retries produce one result.
- Evidence tests: out-of-radius, mock flag, reused photo, wrong file type, oversize file.
- SLA job tests with a controllable clock.
- Load test on list and analytics endpoints with 100,000 seeded complaints.

## 14. Phases (give the agent one at a time)

- **Phase 0:** OpenAPI contract and database schema, reviewed by the founder. Seed script with realistic fictional data.
- **Phase 1:** auth, OTP, devices, org tree, roles and scope layer, audit log.
- **Phase 2:** complaint read APIs, lifecycle actions, timeline, forwarding, hold, closure, reopen.
- **Phase 3:** evidence upload, integrity checks, flags, duplicate detection, audits.
- **Phase 4:** SLA engine, escalation, notifications and outbox, bot integration, live events.
- **Phase 5:** analytics, reports, admin configuration with change approval.
- **Phase 6:** hardening, load test, backups, deployment notes, security review.

## 15. Acceptance criteria

1. The OpenAPI file validates, and every implemented endpoint matches it.
2. Ward isolation, department scope and tenant isolation are proven by automated tests.
3. The resolver cannot approve their own resolution, and invalid transitions are rejected.
4. Forwarding never resets total complaint age, and the forward limit works.
5. Resolution without valid check-in, before photo, after photo and geofence is rejected or flagged per setting.
6. Reused photos, mock location, and impossible travel create flags with evidence attached.
7. SLA and escalation jobs are idempotent and covered by tests with a controlled clock.
8. Webhook and API retries never create duplicate complaints, events or messages.
9. `complaint_events` and `audit_log` cannot be updated or deleted, even by an admin.
10. A failed notification never rolls back or duplicates a business change.
11. All thresholds listed as TBD are configurable without code changes.
12. The system starts with one command through Docker Compose and passes the full test suite.

## 16. Out of scope

The WhatsApp bot itself, UI of any kind, public API, payments, automatic ward detection from coordinates without an authoritative boundary dataset, AI-based decisions. Any AI image comparison, if added later, is only a reviewer aid and never approves or rejects on its own.
