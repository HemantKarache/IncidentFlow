# IncidentFlow

IncidentFlow is a MERN app for engineering teams that work in shifts. The incident board shows who owns each issue and which deadlines are close. The next engineer can open the timeline to see what the team has tried or copy a shift handoff covering every active incident.

[Run locally](#run-locally) · [Access](#sign-in-and-roles) · [Try the workflow](#try-the-workflow) · [SLA settings](#change-sla-targets) · [Architecture](#architecture) · [API](#api) · [Tests](#tests) · [Code0 development record](#code0-development-record)

![Active incident board showing a critical API latency issue, an unassigned payment incident at risk and overdue work](docs/dashboard.png)

In the example above, **INC-1015** has no owner and only **26 minutes** left before its four-hour deadline. **INC-1014** was updated three hours ago and has been open for four hours and forty minutes. It is already overdue. Posting an update leaves the deadline unchanged.

[Sign-in screen](docs/login.png) · [Incident timeline](docs/detail.png) · [Shift handoff](docs/handoff.png) · [Service insights](docs/insights.png) · [Mobile board](docs/mobile.png)

## Run locally

Use **Node.js 24**, npm and Git. The project declares Node.js 22.12 or later.

```sh
git clone https://github.com/HemantKarache/IncidentFlow.git
cd IncidentFlow
npm ci
npm run demo
```

Open <http://127.0.0.1:4100>. Select **Engineer** to fill in the demo credentials, then select **Sign in**. Press **Ctrl+C** in the terminal to stop the demo.

- The first run downloads a MongoDB binary for your platform. The demo starts a local MongoDB process and serves the React client and API together. No database account, API key or `.env` file is required.
- A fresh database starts with 16 fictional incidents. Changes persist under `.data/mongo`. Run one demo process per project directory. The demo ignores `MONGODB_URI`.
- The board screenshots show the 16 sample incidents at a fixed time, with six still active and the default targets in effect. This illustrates all three service level agreement (SLA) states. Counts and ages will change as you use the app.

<details>
<summary>Use your own MongoDB database or run a compiled build</summary>

Copy the example configuration and edit the private `.env` file before starting the server.

```sh
cp .env.example .env
```

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | Connection string for a local MongoDB instance or Atlas. Required outside demo mode. |
| `MONGODB_DB` | Dedicated database name. Defaults to `incidentflow`. |
| `PORT` | HTTP port. Defaults to `4100`. |

Keep credentials out of Git. Run `npm run seed` to add the sample incidents if desired. The seed script skips an initialised database. Before signing in for the first time, create an account in the configured database. Replace the email, role and display name as needed.

```sh
npm run user:add -- alex@example.com Engineer "Alex Kim"
npm run dev
```

The command accepts `Admin`, `Engineer` or `Viewer`. It generates a random password and displays it once. Save it privately and keep it out of screenshots. Reusing an email leaves the original account unchanged. You need write access to the configured database to create accounts. The application has no public registration or password reset flow.

For a compiled build against the configured database, run `npm run build` followed by `npm start`. The server binds to `127.0.0.1` in both modes. The demo and database tests download MongoDB on first use. If downloads are blocked, you can still use a configured database for the app and run the unit tests separately.

</details>

## Sign in and roles

The sign-in page offers three public sample accounts only in `npm run demo`. Choose one to fill the email and password fields, then sign in. The role comes from MongoDB. The API rejects a role supplied in the sign-in form.

| Role | Demo account | Incident access | SLA targets |
| --- | --- | --- | --- |
| Admin | Maya Chen | Read and change incidents | View and change |
| Engineer | Ari Singh | Read and change incidents | View |
| Viewer | Noah Park | Read incidents and timelines, explore Insights and copy handoffs | View |

Admins and engineers can create, assign, edit, comment, change status, resolve and reopen incidents. New timeline events record the signed-in display name. Older events keep their original text. An incident owner remains a separate, editable label.

To try read-only access, open the role menu in the top right, select **Sign out** and sign in as **Viewer**. The board shows **Read only**. Opening a ticket displays its timeline without editing controls. The server also checks every read and write. Save drafts before signing out because other tabs in the same browser session refresh too.

[![IncidentFlow sign-in page with email, password and the three local demo roles](docs/login.png)](docs/login.png)

## Try the workflow

Sign in as **Engineer** or **Admin**. These steps assume a fresh demo database.

1. Select **Active**, open **Filters** and choose **Unassigned** under **All owners**. Open *Delayed payment confirmations* and use **Edit** to assign it to an engineer.
2. Select **Start investigation** and record what you observed. Use **Post update** to add a timeline entry. After applying a fix, choose **Start monitoring**.
3. Choose **Resolve incident** and enter both the root cause and the verified resolution. Use **Reopen incident** to resume investigation. The earlier closure stays in the timeline.
4. Close the dialog, clear the owner filter and select one service. Refresh the board, then open **Shift handoff**. Compare the four counts with the text from **Copy handoff**. Active incidents from other services still appear.
5. To test a **conflicting update**, open the same active incident in two tabs. Type a note in each and submit the first. Submitting the second shows a conflict. Choose **Load latest version** to see the saved note and review your pending draft before retrying. Copy any unsaved input from other forms before reloading.

| Investigation timeline | Shift handoff |
| --- | --- |
| [![Gateway investigation with a timeline of actions](docs/detail.png)](docs/detail.png) | [![Handoff showing six active incidents, one P1, three P2 and one unassigned](docs/handoff.png)](docs/handoff.png) |

### How the board measures time

**Age** measures elapsed time since the original report. **Updated** shows how recently someone changed the record. Changing priority applies the new target to the original age. Reopening includes time spent closed. Resolved rows have no age or SLA indicator.

| Priority | Default resolution target | At risk from |
| --- | ---: | ---: |
| P1 Critical | 1 hour | 48 min |
| P2 High | 4 hours | 3 h 12 min |
| P3 Medium | 12 hours | 9 h 36 min |
| P4 Low | 24 hours | 19 h 12 min |

The [SLA calculation](client/metrics.js) compares elapsed milliseconds against the current targets. **On track** means below 80%, **At risk** starts at 80% and **Overdue** starts at 100%. The display uses completed minutes. With the defaults, a P1 at 59 minutes and 59 seconds still reads `59m · At risk`. One shared clock updates on board refresh, normally every 30 seconds.

**Shift handoff** freezes the last refreshed data when the dialog opens. The cards and copied text share one snapshot. It counts active, P1, P2 and unassigned incidents, then lists active incidents by priority and most recent update within each priority. With no active incidents, all four counts are zero. Reopen the dialog to take a fresh snapshot.

**Dashboard metrics** cover all incidents regardless of filters. **Critical** counts active P1 incidents. **Avg. resolution** is the total time from creation to latest closure across currently resolved incidents, divided by the number of those incidents. Reopening removes a record from the average until the team resolves it again.

**Insights** groups reports and latest closures by local calendar day over seven days. Select a service to open its incidents.

### Change SLA targets

Everyone can see the current targets in **Quick guide**. Only an **Admin** can change them. One set of targets applies to every service.

1. Sign in as **Admin** and open **SLA settings** using the gear beside the account menu.
2. Enter whole hours from **1 to 168**. Each priority must have at least as much time as the one above it. Equal targets are allowed.
3. Try changing P2 from 4 to 6 hours. **At risk from** moves from 3h 12m to 4h 48m. In the dashboard example, INC-1015 would move from **At risk** to **On track** at the same age of 3h 34m.
4. Select **Save changes** and then **Done**. Active incidents on your board recalculate immediately. Other users see the change on their next refresh, normally within 30 seconds.
5. To go back, choose **Restore defaults** and **Save changes**. **Cancel** discards unsaved edits, including a pending reset.

[Desktop settings](docs/sla-settings.png) · [Mobile settings](docs/sla-settings-mobile.png)

## Architecture

```mermaid
flowchart LR
    UI["React sign-in and board"] -->|"JSON requests"| API["Node.js and Express"]
    API -->|"Check account and role"| Access["Session and permissions"]
    Access -->|"Look up account"| DB[("MongoDB")]
    API -->|"Validate commands"| Rules["Zod and workflow rules"]
    API -->|"Read and write"| Store["MongoDB driver"]
    Store -->|"Conditional update"| DB
```

Vite serves the React client through the same HTTP server during development. Express serves the compiled assets in production mode. The board refreshes in the background while an open editor keeps the version it loaded.

| Source | Responsibility |
| --- | --- |
| [Sign-in](client/Access.jsx), [permissions](shared/access.js), [sessions](server/auth.js), [accounts](server/accounts.js) | Sign-in form, role checks, session expiry and account storage |
| [SLA settings](client/SlaSettings.jsx), [target rules](shared/sla.js), [settings API](server/sla.js) | Preview thresholds, validate hours and save team targets |
| [Workflow](shared/workflow.js) | Services, priorities and the five allowed status changes |
| [Board](client/Board.jsx), [overview](client/Overview.jsx), [metrics](client/metrics.js) | Search, filters, pagination, service insights and time calculations |
| [App](client/main.jsx), [editor](client/Editor.jsx), [API client](client/api.js) | Refresh, handoff, forms, timeline and conflict recovery |
| [Routes](server/app.js), [domain](server/domain.js), [store](server/store.js) | HTTP responses, validation, transitions and database writes |
| [Startup](server/start.js), [local database](server/local.js), [samples](server/sample.js) | Server modes, demo database and repeat-safe seeding |

### Accounts and sessions

MongoDB stores configured accounts in `users` and local fixtures in `demoUsers`. Each record has a normalised email as its unique ID, a display name, a role, a random salt and a password hash. The server uses Node's asynchronous scrypt with N = 32768, r = 8 and p = 3. Demo mode offers only fictional credentials and ignores the configured database.

On successful sign-in Express sets an opaque, random session ID in an `HttpOnly`, `SameSite=Strict` cookie scoped to `/api`. The server sets `Secure` for HTTPS requests. Sessions live in one server process and end after eight hours, on sign-out or on restart. Each authenticated request looks up the current account. Reload the page after changing a role to refresh the controls. Five failed attempts on an email or twenty from an IP trigger a temporary limit within a one-minute window.

### Data model and concurrent edits

MongoDB stores the current state and its timeline together in each `incidents` document. The document includes the numeric ID, title, service, priority, owner, description, status, timestamps, latest note, root cause, resolution, version and `history` array. A separate `counters` document reserves readable incident numbers. A failed insert after reservation can leave a gap.

Suppose two engineers open version 3 and each submits a note. Both may pass an initial version check. The database write also matches the incident ID **and version 3**. The first write changes the fields, appends one event and increments the version to 4 in a single operation. The second write matches nothing, so the API returns **409 Conflict**. Only the saved note appears in the timeline.

SLA targets have their own version. Before the first save the API returns the defaults at version 0. The first save creates one document in `settings` with `_id` set to `sla`. Later saves match its version and increment it. If two admins save the same version, only one succeeds. The other sees a conflict and can review their draft before choosing **Load latest settings** to replace it. Changing targets leaves incident timestamps, versions and timelines untouched.

## API

Sign in with a JSON body containing `email` and `password`. Keep the returned session cookie for subsequent calls. All incident and SLA endpoints require sign-in. Admins and engineers can write incidents. Only admins can write SLA targets.

Use the numeric ID in the URL, for example `/api/incidents/1015` for `INC-1015`. Send writes as `application/json`.

| Method | Path | Result |
| --- | --- | --- |
| GET | `/api/session` | 200 · current user or null, plus a list of public sample accounts in demo mode only |
| POST | `/api/session` | 200 · sign in, set cookie and return the user profile |
| DELETE | `/api/session` | 200 · sign out, revoke the session and clear the cookie |
| GET | `/api/settings/sla` | 200 · target hours and version, plus the last editor and save time after the first save |
| PUT | `/api/settings/sla` | 200 · replace all four targets as Admin and return the new settings |
| GET | `/api/incidents` | 200 · newest updates first, without history, root cause or resolution |
| GET | `/api/incidents/:id` | 200 · one incident with its full timeline |
| POST | `/api/incidents` | 201 · a new open incident at version 1 |
| PATCH | `/api/incidents/:id` | 200 · the updated record and its new version |

<details>
<summary>Example requests, workflow rules and errors</summary>

Read `GET /api/settings/sla` first. Send only its current `version` and the desired `hours` to `PUT /api/settings/sla`. This example assumes the initial defaults.

```json
{
  "version": 0,
  "hours": { "P1": 1, "P2": 6, "P3": 12, "P4": 24 }
}
```

The server sets `updatedBy` and `updatedAt`. An expired session returns 401, an Engineer or Viewer write returns 403, a stale version returns 409 and invalid targets return 422.

Create an incident with `POST /api/incidents`. Use an empty owner string for unassigned work.

```json
{
  "title": "Checkout requests time out",
  "service": "Payments",
  "priority": "P1",
  "owner": "Ada",
  "description": "Customers see a timeout after submitting payment."
}
```

Use the returned `_id` in the PATCH URL and the latest `version` in the body. This example starts an investigation on a newly created record.

```json
{
  "kind": "transition",
  "version": 1,
  "to": "Investigating",
  "text": "Comparing latency before and after the latest release."
}
```

- `edit` requires a complete `fields` object with the same five fields as creation.
- `note` requires non-blank `text`.
- `transition` requires `to` and `text`. The normal path is Open → Investigating → Monitoring → Resolved. Monitoring and Resolved can also return to Investigating. Closing requires `rootCause` and uses `text` as the resolution. Reopen a resolved incident before editing or adding notes.

Errors contain an `error` string. Sign-in errors include 401 for invalid credentials or an expired session, 403 for a forbidden operation and 429 for too many attempts. Common responses include 400 for malformed JSON or IDs, 404 for an unknown record, 409 for a stale version, 413 for an oversized body, 415 for the wrong content type and 422 for invalid fields or transitions. Incidents cannot be deleted.

</details>

## Tests

```sh
npm run format:check
npm test
npm run build
npm audit
```

[GitHub Actions](.github/workflows/checks.yml) runs formatting, tests and the build on pushes and pull requests.

| Command | Coverage |
| --- | --- |
| `npm run test:unit` | 24 tests for validation, transitions, handoff counts, ordering and timing boundaries with default and custom targets |
| `npm run test:db` | 15 HTTP and database tests covering accounts, sessions, roles, rate limits, incident workflows, SLA settings and competing writes |
| `npm test` | 39 tests across the two suites. The demo database stays untouched. |

The optional [Playwright test](test/browser.e2e.js) runs separately. It covers sign-in errors, all three demo roles, the incident lifecycle, author names, two-tab conflict recovery and sign-out, a filtered handoff and mobile navigation. It also checks the Admin settings form, stale edits in a second tab, recalculation and restoring defaults. Use a compatible Chromium executable via `CHROMIUM_PATH` or install the headless browser first.

```sh
npx playwright install chromium --only-shell
npm run test:browser
```

## Code0 development record

I used the Code0 extension in VS Code for three tasks. OpenAI Codex helped with the [initial implementation](https://github.com/HemantKarache/IncidentFlow/commit/353d182), tests, subsequent reviews, documentation and screenshots. Codex also helped implement sign-in, role checks, configurable SLA targets and related tests in a separate project copy.

### 1. Trace the MongoDB audit findings · [PR #1](https://github.com/HemantKarache/IncidentFlow/pull/1)

- **Code0 traced two paths** to the MongoDB driver. The application uses it directly and the local test server also depends on it. Code0 suggested checking for fixes within the existing major versions and outlined regression tests.
- **I checked the installed versions** with `npm ls` and reviewed the audit output. I upgraded `mongodb` to 7.10.1 and the development dependency `mongodb-memory-server-core` to 12.1.0. I pinned the local database binary to 7.0.50.
- **All nine tests passed** and the audit cleared. I learned to check the driver, test helper and database binary separately because each has its own version.

### 2. Make handoff counts match the clipboard · [PR #2](https://github.com/HemantKarache/IncidentFlow/pull/2)

- **Code0 analysed the handoff flow** and helped implement the summary calculations, React cards and regression tests.
- **I found an incorrect test expectation.** A generated test expected one unassigned incident, but two active records in its sample data had empty owners. I corrected the expected count, removed a temporary debug file and checked the revised card layout. In my browser session the cards and copied text agreed on five active incidents, zero P1, three P2 and one unassigned.
- **All 17 tests passed.** Capturing the counts and text together prevents a background refresh from changing one while the user copies the other.

### 3. Separate incident age from recent activity · [PR #3](https://github.com/HemantKarache/IncidentFlow/pull/3)

- **Code0 reviewed the board** and proposed using the original report time, current priority and fixed timestamps for testing. It identified the 80% and 100% boundaries to test.
- **Codex helped implement the feature** and nine tests in a separate project copy. I applied the changes locally and ran the checks. I verified the active, resolved and service-filtered views and checked the mobile layout in Chrome. Placing age under the incident title kept **Updated** visible.
- **All 26 tests passed.** Rounding an age to the nearest minute can make a ticket appear to have reached its deadline early. Comparing exact milliseconds and displaying completed minutes keeps the label consistent.

## Limits and next steps

- **Keep the demo local** and use fictional data. Anyone who opens it can try every role. The configured app supports one team. A shared deployment would need HTTPS, managed account recovery, team isolation and shared storage for sessions and sign-in limits. Signing out or reaching session expiry can discard unsaved drafts.
- **Filtering and pagination run in the browser.** Each timeline grows inside its incident document. Larger deployments would need server-side queries and a retention policy.
- **SLA warnings appear on the board.** The team shares four configurable targets. Warning thresholds stay at 80% and 100%. Service-specific targets, external alert ingestion and automatic paging are future work.
