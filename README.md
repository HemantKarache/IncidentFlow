# IncidentFlow

A small MERN incident tracker for the engineer taking over the next shift. It answers three questions quickly. What is broken? Who owns it? What was the last action?

An engineer can investigate a reported issue, record progress, monitor a fix and document the cause before closing it. If two tabs edit the same incident, the older editor sees a conflict instead of silently overwriting newer work.

![Incident dashboard showing active issues, priorities, owners and resolution metrics](docs/dashboard.png)

## Run the local demo

Use Node.js 24 with npm. The project also declares a minimum Node version of 22.12. Run these commands in the directory containing `package.json`.

```sh
npm ci
npm run demo
```

Open [http://127.0.0.1:4100](http://127.0.0.1:4100). Stop with Control+C. The first run needs internet access to download the MongoDB binary matching your platform. No database signup, API keys or separate frontend command are needed.

The demo starts a real local MongoDB process, seeds 16 fictional incidents on an empty database and stores changes under `.data/mongo`. The demo ignores any external MongoDB URI. Start only one demo process in the same directory at a time.

## Try the workflow

1. Open **Delayed payment confirmations**. Assign an owner with **Edit**.
2. Start investigating. Record what you observed, then add a timeline update.
3. Start monitoring with a note about the fix. If the symptom returns, resume investigation.
4. Resolve the incident with its root cause and the verified fix. Reopen it to see the previous resolution in the timeline.
5. Filter to a single service and open **Shift handoff**. The summary includes every active incident, ordered by priority and then recent activity. Copy it for the next responder.
6. Open the same active incident in two tabs. Add a note in one tab, then try the other. Select **Load latest version** to review the first note. The pending note draft remains editable. For other forms, copy your input before reloading.

[Incident details](docs/detail.png) · [Service insights](docs/insights.png) · [Mobile layout](docs/mobile.png)

## Design and trade-offs

- **React and Vite** render the dashboard, filters, timeline, charts and dialogs. The board polls every 30 seconds. Details keep the version the user opened, so typing is uninterrupted.
- **Node.js and Express** serve the client and JSON API on the same origin. Zod checks request shapes, lengths and allowed fields. Only the API can change status, timestamps, version or history.
- **MongoDB** stores one document per incident. The native driver updates fields, appends one event and increments the version in a single conditional write. A separate counter provides readable incident numbers. Gaps are possible if a creation fails after reserving a number.
- **The workflow** allows Open → Investigating → Monitoring → Resolved. Monitoring can return to Investigating. Reopening a resolved issue starts another investigation and preserves earlier events. Closing requires a root cause and resolution. There is deliberately no delete endpoint.
- **Metrics** cover all reports, independent of filters. Critical counts active P1 incidents. Average resolution measures creation to final closure among currently resolved incidents. Reopening removes a report from that calculation until it is resolved again. The seven-day view groups reporting and latest closure by local calendar day.

### A concurrent edit

Two editors read version 3. Both send a note with that version. MongoDB allows only the first write matching the ID and version 3 to run. It saves the note and increments the version to 4. The second request returns HTTP 409, allowing its author to review and retry. An earlier version check alone would leave a gap between the read and write.

### Code map

| Path | Responsibility |
| --- | --- |
| `shared/workflow.js` | Service catalog, priorities and allowed transitions |
| `client/main.jsx`, `Board.jsx`, `Overview.jsx` | Fetching, filters, pagination, dashboard and service insights |
| `client/Editor.jsx`, `ui.jsx` | Forms, timeline, conflicts and shared controls |
| `client/api.js`, `metrics.js` | Fetch wrapper, duration calculations and shift summary |
| `server/app.js`, `domain.js`, `store.js` | HTTP routes, validation, business rules and database operations |
| `server/start.js`, `local.js`, `sample.js` | Boot, embedded database process and fixtures |
| `test/` | Unit, HTTP integration and browser coverage |

### API

| Method and path | Purpose | Success |
| --- | --- | --- |
| GET `/api/incidents` | Updated first, without full history | 200 |
| GET `/api/incidents/:id` | One incident with its timeline | 200 |
| POST `/api/incidents` | Create an open incident | 201 |
| PATCH `/api/incidents/:id` | Apply a versioned edit, note or transition | 200 |

Pass the numeric part of the incident number for `:id`. Writes require `Content-Type: application/json`. Responses for failures contain an `error` string. Common statuses include 400 for malformed JSON or IDs, 404 for a missing incident, 409 for a stale version, 413 for oversized requests, 415 for unsupported media and 422 for invalid fields or transitions.

Example creation payload

```json
{
  "title": "Checkout requests time out",
  "service": "Payments",
  "priority": "P1",
  "owner": "Ada",
  "description": "Customers see a timeout after submitting payment."
}
```

Use the version returned by the API for each subsequent change. An edit takes a complete `fields` object in the same shape as a creation payload.

```json
{
  "kind": "transition",
  "version": 1,
  "to": "Investigating",
  "text": "Comparing latency before and after the latest release."
}
```

## Use a separate MongoDB database

For a local MongoDB installation or your own Atlas database, copy the example and set `MONGODB_URI` and `MONGODB_DB` in the private `.env` file. Choose a dedicated database. The default port is 4100. Keep credentials out of Git.

```sh
cp .env.example .env
# Configure .env before running the next commands.
npm run seed
npm run dev
```

Seeding is optional. It skips an initialized database. For a compiled local build with the configured database, run `npm run build` and then `npm start`. The server listens on loopback in both modes.

## Verification

```sh
npm run format:check
npm test
npm run build
```

`npm test` runs the Node test runner with pure unit tests and HTTP tests against an isolated MongoDB instance. It does not use the demo database. Run `npm run test:unit` for the offline subset after installing dependencies, or `npm run test:db` for the API tests. GitHub Actions is configured to check formatting, tests and the production build.

The optional browser test uses a fresh database. It exercises creation, assignment, two-tab recovery, monitoring, closing, reopening, filtering, handoff and a narrow viewport.

```sh
npx playwright install chromium --only-shell
npm run test:browser
```

If a compatible Chromium is already installed, set `CHROMIUM_PATH` to its executable instead of downloading another browser.

## Known limits

- This is a loopback-only demonstration for trusted users. Owners are labels. There are no accounts, permissions, verified authors or production access controls. Do not expose the server publicly or enter sensitive incident data.
- The list loads all summaries for local filtering. Large deployments would need server-side pagination and an event retention strategy. The embedded history grows with each update.
- A handoff is a snapshot of the last refreshed board. Refresh before creating one. There is no external alert ingestion, paging or notification service.
- The first demo and database test runs require the MongoDB download. If that is blocked, use a configured MongoDB database for the app and run the unit tests separately.

## AI-assisted development

OpenAI Codex assisted with the initial design, implementation, testing and documentation. The automated checks in this repository can be rerun independently.

### Code0 in VS Code

Pending hands-on use of the Code0 extension. No Code0 activity is claimed in this version.

| Development task | What Code0 contributed | What I verified independently | Outcome or commit |
| --- | --- | --- | --- |
