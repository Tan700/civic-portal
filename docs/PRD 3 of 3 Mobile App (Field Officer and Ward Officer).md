# PRD 3 of 3: Mobile App (Field Officer and Ward Officer)

Owner: Hired developer · Build tool: Antigravity · v0.1 · 20 Nov 2026

Companion documents: PRD 1 (Web Portal) and PRD 2 (Backend). The API contract is the source of truth for data. Items marked **TBD** are not yet decided by the client, so build them as settings from the server, never as hard-coded values.

## 0. How to use this in Antigravity

- Work inside `/app`. Save this document as `/app/PRD.md`.
- Add a project rules file for the agent (check Antigravity's docs for the exact feature name): follow `PRD.md`, never edit `/contracts`, generate the API client from the contract, add no package without a stated reason, run analyzer and tests before finishing a task.
- Do not give the agent the whole PRD as one task. Work phase by phase (section 13): plan first, review, then build.
- Until the backend is ready, use the mock API generated from `/contracts/openapi.yaml` (Prism). The camera, GPS and offline features must be tested on a real Android phone, not only the emulator.

**Kickoff prompt (paste first):**

> You are building an Android app in Flutter for municipal field officers and ward officers to handle civic complaints. Read /app/PRD.md fully. Build only inside /app. Visual direction is calm, minimal, premium and government-grade: light theme, restrained colour, generous spacing, large tap targets, readable in sunlight. No gradients, no glow, no neon, no emojis, no stock illustrations. Start with Phase 0 only. Before writing code, give me a short plan listing the folder structure, packages and design tokens you will implement.

## 1. Context

Residents report civic problems through a WhatsApp bot. When a complaint is created in a ward, the ward officer and the field officers of that ward are alerted in this app. The ward officer assigns it, the field officer goes to the site, checks in, takes before and after photos, and submits. The ward officer reviews and approves in the app. The backend decides whether evidence is valid. This app captures evidence honestly and clearly, and must work for people outdoors, on basic phones and weak networks.

## 2. Users and roles

One app, role-based screens. The server tells the app which role the user has.

| Role | What they do in the app |
| --- | --- |
| Field officer | See ward complaints and own assignments, check in on site, capture before and after photos, submit resolution, report cannot resolve |
| Ward officer | See ward overview, assign and reassign, review resolutions with evidence, approve, reject or reopen, forward to another ward, see field officer workload |

Whether field officers can see every open complaint of the ward or only assigned ones is **TBD**. Read it from a server setting. Higher levels (zone, commissioner) use the portal.

## 3. Design direction

Same visual identity as the portal, adapted for mobile.

**Principles:** one primary colour, colour used only for meaning, large readable type, one clear primary action per screen, quiet motion, and every important screen usable one-handed outdoors.

**Design tokens** (implement as a Flutter `ThemeExtension` and `ThemeData`; widgets use tokens only, never raw colours)

| Token | Value | Use |
| --- | --- | --- |
| `bg` | #F6F7F9 | Screen background |
| `surface` | #FFFFFF | Cards, sheets |
| `border` | #E2E5EA | 1px hairlines |
| `text` | #0F1B2D | Primary text |
| `textMuted` | #5B6676 | Secondary text |
| `primary` | #12355B | Primary buttons, app bar accents, active tab |
| `primarySubtle` | #E8EEF5 | Selected items |
| `success` | #1F7A4D | Resolved, on time |
| `warning` | #B7791F | Near breach, on hold |
| `danger` | #B42318 | Breached, errors |
| `info` | #1D5FA8 | Informational |

**Typography:** Inter for Latin and Noto Sans Devanagari for Marathi, bundled with the app. Body 16sp minimum, titles 20 to 24sp, weights 400, 500, 600. Tabular figures for IDs and times. Layouts must survive 30 percent longer Marathi strings and large system font sizes.

**Shape and spacing:** 8px base grid, cards with 1px border and 12px radius, buttons 52dp high with 8px radius, minimum touch target 48dp, no elevation shadows except bottom sheets. Icons: Lucide-style outline icons, 1.5px stroke.

**Motion:** 150 to 200ms, no bounce, respect system reduced motion.

**Branding:** app name, logo and primary colour are configuration so the product can be reused by any corporation. Ship with a neutral placeholder mark. Do not use the National Emblem or any corporation's logo or name unless the client supplies authorised assets.

**Do not:** dark neon, gradients, glass effects, emoji in UI, stock illustrations, clutter, tiny text, icon-only buttons without labels for core actions.

**Accessibility:** TalkBack labels on every control, contrast at least 4.5:1, support for system font scaling, clear error text, never colour alone to convey status.

## 4. Tech stack and rules

- Flutter (stable channel) with Dart null safety. Android first. iOS is not in the MVP (**TBD** with client).
- State management with Riverpod. Navigation with `go_router`.
- API client generated from `/contracts/openapi.yaml`. Never hand-write API models.
- Local database with `drift` (SQLite) for the offline queue and cached lists.
- Camera with the `camera` package (live camera only). Location with `geolocator`, using the mock-location flag it exposes.
- Device integrity with Google Play Integrity through a maintained plugin. Verify the token on the server, never trust a result computed only on the device.
- Push with Firebase Cloud Messaging. Secure storage with `flutter_secure_storage` for tokens.
- Localisation with Flutter `intl` and ARB files: English and Marathi at launch, no inline strings.
- Tests: unit, widget and integration tests. Lints enforced.
- The app never decides permissions. It shows what the API allows, and the server enforces everything.

## 5. Login and device binding

- Phone number plus OTP. Show clear errors, a resend timer and a rate-limit message.
- On first login the app registers the device. The account is bound to that device. A new device shows a pending-approval screen until a ward officer or admin approves it in the portal.
- Tokens in secure storage. Session expires after inactivity (duration from server). Sign out clears local data except queued uploads that are still unsent (warn the user).
- Optional biometric or screen-lock re-entry after the app has been in the background (**TBD**).
- Language chosen at first launch and changeable in Profile. Stored on the profile and used for push messages.

## 6. Navigation

**Field officer (bottom navigation):** Tasks, Map, History, Profile.

**Ward officer (bottom navigation):** Overview, Review, Complaints, Team, Profile.

## 7. Screens: field officer

**7.1 Tasks.** Segments: New in my ward, Assigned to me, In progress, Done. Each card shows ID, type and subtype, locality, SLA chip with countdown, priority and distance from the officer. Pull to refresh. Works offline from cache with a clear last-updated time.

**7.2 Task detail.** Citizen photo, description, address and landmark, small map, SLA chip, timeline of what has happened, and one primary action that changes with state: Accept (if self-accept is on), Navigate, Check in, Continue, Submit.

**7.3 Navigate.** Opens the phone's maps app with the complaint location. No custom turn-by-turn.

**7.4 Check in.** Shows distance to the complaint and GPS accuracy. The Check in button unlocks inside the required radius (value from server, default **TBD**). If outside the radius, show how far and offer Retry. If GPS is weak, show guidance (move outdoors, wait) rather than a vague error.

**7.5 Capture flow (the core screen).**

1. Before photo: live camera preview with a framing hint. No gallery button anywhere. On capture, the app records GPS fix, accuracy, mock-location flag, device time, a SHA-256 of the image bytes and the integrity token, then stores the photo in app-private storage.
2. Work note: short optional text, voice input optional (**TBD**).
3. After photo: same capture rules. Show the before photo as a small reference.
4. Review: before and after side by side, location and time shown, Submit button.
5. Submit: uploads immediately with all metadata. On success, the local photo files are deleted and nothing is left in the phone gallery.

The app shows the user what it is recording ('Photo location recorded, accuracy 8 m') so honest officers see they are verified and nothing feels hidden.

**7.6 Cannot resolve.** Reason from a fixed list, a short note, and a photo of the obstruction. The task returns to the ward officer.

**7.7 History.** Completed tasks with outcome (approved, rejected with reason, reopened).

**7.8 Map.** Tasks as markers coloured by SLA state, with clustering. Uses a light basemap and a maps SDK or tiles provider chosen by the client (**TBD**).

## 8. Screens: ward officer

**8.1 Overview.** Counts: New, Near breach, Awaiting my review, Forwarded in and out. Each count opens a filtered list. A short list of the most urgent complaints.

**8.2 Review queue.** Cards with before and after photos, GPS distance between the resolution and the complaint, time on site, and chips for location, device and integrity status. Opening a card shows full-screen photos with pinch zoom and a before and after slider. Actions: Approve, Reject (reason required), Reopen (reason required). The resolver cannot approve their own work. If the logged-in officer was the resolver, show a clear message and no approve action.

**8.3 Complaints.** Ward complaint list with the same filters as the portal in a mobile-friendly form. Complaint detail shows the full timeline.

**8.4 Assign and reassign.** Search the ward's field officers with workload counts and last-seen time. Confirm with a short summary of what the citizen will be told.

**8.5 Forward.** Choose target ward, mandatory reason, show the forward count and limit, and state that the SLA clock continues from the original submission.

**8.6 Team.** Field officers of the ward with open tasks, completed today and flags count, shown as information, not as verdicts.

## 9. Integrity on the device

The backend makes the decisions. The app makes sure it collects honest, complete evidence and never gives a way around the rules.

- Camera only through the in-app live camera. No gallery or file picker for evidence. Block screenshots on the capture screen.
- Each evidence photo carries: GPS latitude and longitude, accuracy, mock-location flag, device capture time, SHA-256, device ID and the integrity token.
- The app never trusts the device clock for anything the server decides, and sends it only as secondary data.
- Block capture if location services are off, with a clear prompt to turn them on.
- If a genuine problem blocks the rules (site inaccessible, weak GPS indoors, no network), the officer can add a note and photo and continue. The submission is marked for review. The officer must never feel trapped by a rule when the work is real.
- Detect and report rooted or tampered devices through the integrity token. What happens (block or flag) is a server setting.
- Do not store photos in the gallery. Keep them in app-private storage until uploaded, then delete them.
- Never log photos, coordinates, tokens or phone numbers.

## 10. Offline and weak network

- Cached lists and task details available offline.
- Check-in, evidence and submissions are queued in the local database when offline and sent automatically when back online, with retry and exponential backoff. Uploads must be resumable.
- The queue is visible: a small banner and a Pending uploads screen showing each item's state.
- The server records its own receive time. The original capture time is stored as secondary data. The server may reject or flag queued evidence if it is too old (limit from server, **TBD**).
- Compress images before upload (target long edge about 1600px, quality about 80, configurable). The app should work acceptably on slow mobile data and on low-end Android phones.

## 11. Notifications and deep links

- Push events: new complaint in ward, assignment, review requested, rejected, reopened, SLA warning, escalation.
- Each push opens the exact screen (task detail or review item). Messages arrive in the officer's language.
- In-app notification list with read and unread state.
- Ask for permissions (camera, location, notifications) with a short plain explanation in the user's language before the system prompt, and handle denial gracefully with a path to settings.

## 12. Multilingual

English and Marathi at launch, additional languages **TBD**. All text from ARB files. Server labels (categories, statuses, reasons) arrive in the user's language. Officer and citizen free text is shown as written. Test every screen at large font size in both languages.

## 13. Phases (give the agent one at a time)

- **Phase 0:** project setup, design tokens and theme, base widgets, localisation, navigation shell, mock API client.
- **Phase 1:** login, OTP, device registration and pending approval, profile and language switch.
- **Phase 2:** field officer task list and task detail, offline cache, map screen, push and deep links.
- **Phase 3:** check-in and capture flow with live camera, GPS metadata and submit.
- **Phase 4:** offline queue, resumable uploads, integrity token and device checks, cannot-resolve flow.
- **Phase 5:** ward officer screens: overview, review queue, assign, forward, team.
- **Phase 6:** accessibility, Marathi QA, low-end device performance, signing, release build and internal testing track.

## 14. Testing requirements

- Widget tests for each screen state: loading, empty, error, offline.
- Test that the capture screen has no gallery access and blocks screenshots.
- Tests for the mock-location flag being sent and for out-of-radius check-in.
- Offline queue tests: submit offline, kill the app, reopen, upload completes once.
- Role tests: field officer cannot see review actions, resolver cannot approve own work.
- Real-device tests on at least one low-end Android phone and one recent phone.
- Localisation tests with large fonts in English and Marathi.

## 15. Acceptance criteria

1. The app runs on Android 8 and above, in English and Marathi, with no hard-coded strings.
2. A field officer can log in on an approved device, see ward complaints, check in on site, capture before and after photos, and submit, with all metadata attached.
3. There is no way to attach evidence from the gallery or file system.
4. Check-in works only inside the server-provided radius, and the app explains clearly when it fails.
5. Submissions made offline upload exactly once when the network returns.
6. A ward officer can review before and after evidence, approve, reject or reopen, assign and forward, and cannot approve a complaint they resolved themselves.
7. Push messages open the correct screen and arrive in the user's language.
8. No photos remain on the phone after a successful upload.
9. Core screens pass TalkBack checks, and layouts hold at large font size.
10. The look is clean, official and modern, with no neon, gradients or decoration, and matches the portal's tokens.

## 16. Out of scope

iOS, citizen-facing features, analytics dashboards, commissioner or zone views, custom turn-by-turn navigation, AI-based decisions. Any AI comparison of before and after photos is a reviewer aid done on the server, never in this app and never an automatic decision.
