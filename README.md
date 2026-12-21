# IncidentFlow

IncidentFlow is a MERN app for engineering teams that work in shifts. The incident board shows who owns each issue and which deadlines are close. The next engineer can open the timeline to see what the team has tried or copy a shift handoff covering every active incident.

[Run locally](#run-locally) · [Try the workflow](#try-the-workflow) · [Architecture](#architecture) · [API](#api) · [Tests](#tests) · [Code0 development record](#code0-development-record)

![Active incident board showing a critical API latency issue, an unassigned payment incident at risk and overdue work](docs/dashboard.png)

In the example above, **INC-1015** has no owner and only **26 minutes** left before its four-hour deadline. **INC-1014** was updated three hours ago and has been open for four hours and forty minutes. It is already overdue. Posting an update leaves the deadline unchanged.

[Incident timeline](docs/detail.png) · [Shift handoff](docs/handoff.png) · [Service insights](docs/insights.png) · [Mobile board](docs/mobile.png)

## Run locally

Use **Node.js 24**, npm and Git. The project declares Node.js 22.12 or later.

```sh
git clone https://github.com/HemantKarache/IncidentFlow.git
cd IncidentFlow
npm ci
npm run demo
```

Open <http://127.0.0.1:4100>. Press **Ctrl+C** in the terminal to stop the demo.

- The first run downloads a MongoDB binary for your platform. The demo starts a local MongoDB process and serves the React client and API together. No database account, API key or `.env` file is required.
- A fresh database starts with 16 fictional incidents. Changes persist under `.data/mongo`. Run one demo process per project directory. The demo ignores `MONGODB_URI`.
- The screenshots show the 16 sample incidents at a fixed time, with six still active. This illustrates all three service level agreement (SLA) states. Counts and ages will change as you use the app.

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

Keep credentials out of Git. Run `npm run seed` to add the sample data if desired. The seed script skips an initialised database. Start development with `npm run dev`.

For a compiled build against the configured database, run `npm run build` followed by `npm start`. The server binds to `127.0.0.1` in both modes. The demo and database tests download MongoDB on first use. If downloads are blocked, you can still use a configured database for the app and run the unit tests separately.

</details>

## Try the workflow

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

| Priority | Resolution target | At risk from |
| --- | ---: | ---: |
| P1 Critical | 1 hour | 48 min |
| P2 High | 4 hours | 3 h 12 min |
| P3 Medium | 12 hours | 9 h 36 min |
| P4 Low | 24 hours | 19 h 12 min |

The [SLA calculation](client/metrics.js) compares elapsed milliseconds against these demo targets. **On track** means below 80%, **At risk** starts at 80% and **Overdue** starts at 100%. The display uses completed minutes. For example, a P1 at 59 minutes and 59 seconds still reads `59m · At risk`. One shared clock updates on board refresh, normally every 30 seconds.

**Shift handoff** freezes the last refreshed data when the dialog opens. The cards and copied text share one snapshot. It counts active, P1, P2 and unassigned incidents, then lists active incidents by priority and most recent update within each priority. With no active incidents, all four counts are zero. Reopen the dialog to take a fresh snapshot.

**Dashboard metrics** cover all incidents regardless of filters. **Critical** counts active P1 incidents. **Avg. resolution** is the total time from creation to latest closure across currently resolved incidents, divided by the number of those incidents. Reopening removes a record from the average until the team resolves it again.

**Insights** groups reports and latest closures by local calendar day over seven days. Select a service to open its incidents.

## Architecture

```mermaid
flowchart LR
    UI["React board and editor"] -->|"JSON requests"| API["Node.js and Express"]
    API -->|"Validate commands"| Rules["Zod and workflow rules"]
    API -->|"Read and write"| Store["MongoDB driver"]
    Store -->|"Conditional update"| DB[("MongoDB")]
```

Vite serves the React client through the same HTTP server during development. Express serves the compiled assets in production mode. The board refreshes in the background while an open editor keeps the version it loaded.

| Source | Responsibility |
| --- | --- |
| [Workflow](shared/workflow.js) | Services, priorities and the five allowed status changes |
| [Board](client/Board.jsx), [overview](client/Overview.jsx), [metrics](client/metrics.js) | Search, filters, pagination, service insights and time calculations |
| [App](client/main.jsx), [editor](client/Editor.jsx), [API client](client/api.js) | Refresh, handoff, forms, timeline and conflict recovery |
| [Routes](server/app.js), [domain](server/domain.js), [store](server/store.js) | HTTP responses, validation, transitions and database writes |
| [Startup](server/start.js), [local database](server/local.js), [samples](server/sample.js) | Server modes, demo database and repeat-safe seeding |

### Data model and concurrent edits

MongoDB stores the current state and its timeline together in each `incidents` document. The document includes the numeric ID, title, service, priority, owner, description, status, timestamps, latest note, root cause, resolution, version and `history` array. A separate `counters` document reserves readable incident numbers. A failed insert after reservation can leave a gap.

Suppose two engineers open version 3 and each submits a note. Both may pass an initial version check. The database write also matches the incident ID **and version 3**. The first write changes the fields, appends one event and increments the version to 4 in a single operation. The second write matches nothing, so the API returns **409 Conflict**. Only the saved note appears in the timeline.

## API

Use the numeric ID in the URL, for example `/api/incidents/1015` for `INC-1015`. Send writes as `application/json`.

| Method | Path | Result |
| --- | --- | --- |
| GET | `/api/incidents` | 200 · newest updates first, without history, root cause or resolution |
| GET | `/api/incidents/:id` | 200 · one incident with its full timeline |
| POST | `/api/incidents` | 201 · a new open incident at version 1 |
| PATCH | `/api/incidents/:id` | 200 · the updated record and its new version |

<details>
<summary>Example requests, workflow rules and errors</summary>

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

Errors contain an `error` string. Common responses include 400 for malformed JSON or IDs, 404 for an unknown record, 409 for a stale version, 413 for an oversized body, 415 for the wrong content type and 422 for invalid fields or transitions. There is no delete endpoint.

</details>

## Tests

```sh
npm run format:check
npm test
npm run build
npm audit
```

At [PR #3](https://github.com/HemantKarache/IncidentFlow/pull/3), all **26 tests** passed locally. Formatting and the production build passed, and the dependency audit reported zero known vulnerabilities at that time. [GitHub Actions](.github/workflows/checks.yml) runs formatting, tests and the build on pushes and pull requests.

| Command | Coverage |
| --- | --- |
| `npm run test:unit` | 22 tests for validation, transitions, handoff counts, ordering, timing boundaries and edge cases |
| `npm run test:db` | 4 HTTP tests against an isolated MongoDB process, including repeat seeding and competing writes |
| `npm test` | Both suites above. The demo database stays untouched. |

The optional [Playwright test](test/browser.e2e.js) runs separately. It covers the incident lifecycle, two-tab conflict recovery, a filtered handoff and mobile navigation. Use a compatible Chromium executable via `CHROMIUM_PATH` or install the headless browser first.

```sh
npx playwright install chromium --only-shell
npm run test:browser
```

## Code0 development record

I used the Code0 extension in VS Code for three tasks. OpenAI Codex also helped with the [initial implementation](https://github.com/HemantKarache/IncidentFlow/commit/353d182), tests, subsequent reviews, documentation and screenshots.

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

- **Keep the demo local** and use fictional data. Owners are text labels. A shared deployment needs sign-in, verified authors and team-level permissions.
- **Filtering and pagination run in the browser.** Each timeline grows inside its incident document. Larger deployments would need server-side queries and a retention policy.
- **SLA warnings appear on the board.** The demo targets are defined in code. Service-specific policies, external alert ingestion and automatic paging are future work.
