import { createIncident, changeFor } from './domain.js'

// Rows are oldest first. Times are minutes before the seed runs.
const fixtures = [
  [
    'Mobile login session expired early',
    'Authentication',
    'P3',
    'Dev Shah',
    8580,
    8540,
    'Android users were asked to log in again after five minutes.',
    'Aligned token expiry with the web client.',
    'A duration was read in seconds instead of minutes.',
  ],
  [
    'Invoice download returning 404',
    'Payments',
    'P3',
    'Maya Chen',
    7410,
    7358,
    'Invoices from last month were unavailable.',
    'Restored the invoice storage path.',
    'An old bucket prefix was removed.',
  ],
  [
    'Search results slow to render',
    'Web App',
    'P4',
    'Ari Singh',
    6720,
    6650,
    'Typing into search blocked the main thread.',
    'Debounced the search input.',
    'Each keystroke triggered a full list render.',
  ],
  [
    'Webhook delivery retries',
    'Notifications',
    'P2',
    'Maya Chen',
    6560,
    6538,
    'Several subscribers reported duplicate events.',
    'Restored the previous retry interval.',
    'The new timeout was shorter than normal response times.',
  ],
  [
    'Read replica lag above threshold',
    'Database',
    'P2',
    'Dev Shah',
    4680,
    4626,
    'Reports showed transactions with a delay.',
    'Paused the weekly backfill.',
    'Backfill jobs were saturating the replica.',
  ],
  [
    'Stale inventory on product pages',
    'Web App',
    'P3',
    'Noah Park',
    3520,
    3426,
    'The catalog displayed yesterday’s stock counts.',
    'Invalidated the affected pages.',
    'A cache key omitted the region.',
  ],
  [
    'Slow requests in EU region',
    'API Gateway',
    'P2',
    'Ari Singh',
    3100,
    3076,
    'Customers in Frankfurt saw increased latency.',
    'Rerouted traffic to healthy instances.',
    'A pool contained two unhealthy nodes.',
  ],
  [
    'Invalid redirect after sign-in',
    'Authentication',
    'P3',
    'Maya Chen',
    1840,
    1808,
    'A redirect lost the original page path.',
    'Recovered the return path from the session.',
    'The redirect URL was double encoded.',
  ],
  [
    'Image uploads timing out',
    'Web App',
    'P3',
    'Noah Park',
    470,
    420,
    'Image uploads larger than 5 MB timed out.',
    'Updated the upload timeout.',
    'The proxy timeout was too low.',
  ],
  [
    'Nightly backup running late',
    'Database',
    'P4',
    'Dev Shah',
    385,
    244,
    'Backup is still running after the maintenance window.',
    'Checking disk throughput on the backup host.',
  ],
  [
    'Email delivery delays',
    'Notifications',
    'P3',
    'Maya Chen',
    211,
    141,
    'Receipt emails are delayed by up to 15 minutes.',
    'Increased worker capacity. Queue depth is falling.',
    null,
    true,
  ],
  [
    'Dashboard assets failing to load',
    'Web App',
    'P3',
    'Noah Park',
    145,
    96,
    'The dashboard showed blank sections after a deployment.',
    'Purged the outdated assets and verified a fresh load.',
    'The CDN retained an old manifest.',
  ],
  [
    'Elevated database connections',
    'Database',
    'P2',
    'Dev Shah',
    120,
    54,
    'Pool utilization exceeded 90% for ten minutes.',
    'Tracing long-running queries from the reporting job.',
  ],
  [
    'Login failures on mobile',
    'Authentication',
    'P2',
    'Ari Singh',
    80,
    29,
    'Some mobile clients cannot refresh their sessions.',
    'Rolled back the latest token change. Watching sign-in success.',
    null,
    true,
  ],
  [
    'Delayed payment confirmations',
    'Payments',
    'P2',
    '',
    14,
    14,
    'Customers see a pending payment after checkout. Verify callback delivery with the provider.',
  ],
  [
    'Increased latency on API gateway',
    'API Gateway',
    'P1',
    'Maya Chen',
    32,
    3,
    'Checkout and account requests are taking more than 4 seconds. The increase started after the last gateway release.',
    'Isolated the spike to the new gateway pool. Comparing p95 latency with the previous release.',
  ],
]

export async function seedIfEmpty(db) {
  const incidents = db.collection('incidents')
  if (
    (await incidents.findOne({})) ||
    (await db.collection('counters').findOne({ _id: 'incidents' }))
  )
    return false
  const now = Date.now()
  const data = fixtures.map(
    ([title, service, priority, owner, age, last, description, note, cause, monitoring], i) => {
      const item = createIncident(
        { title, service, priority, owner, description },
        new Date(now - age * 60000),
      )
      const steps = cause ? 3 : monitoring ? 2 : note ? 1 : 0
      const destinations = ['Investigating', 'Monitoring', 'Resolved']
      for (let step = 1; step <= steps; step++) {
        const at = new Date(now - 60000 * (age - ((age - last) * step) / steps))
        const text =
          step === steps
            ? note
            : step === 1
              ? 'Reviewing the affected requests.'
              : 'Fix applied. Checking for recurrence.'
        const action = {
          kind: 'transition',
          version: item.version,
          to: destinations[step - 1],
          text,
        }
        if (step === 3) action.rootCause = cause
        const { event, changes } = changeFor(item, action, at)
        Object.assign(item, changes)
        item.version++
        item.history.push(event)
      }
      return { _id: 1001 + i, ...item }
    },
  )
  await db.collection('counters').insertOne({ _id: 'incidents', value: data.length })
  await incidents.insertMany(data)
  return true
}
