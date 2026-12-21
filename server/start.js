import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import express from 'express'
import { seedDemoAccounts } from './accounts.js'
import { createApp } from './app.js'
import { connect } from './store.js'
import { seedIfEmpty } from './sample.js'

if (existsSync('.env')) process.loadEnvFile()
const production = process.argv.includes('--production')
const demo = process.argv.includes('--demo')
const port = Number(process.env.PORT || 4100)
let local, connection, vite, server

async function start() {
  if (!demo && !process.env.MONGODB_URI) {
    throw new Error('Set MONGODB_URI in .env or use npm run demo.')
  }
  if (demo) {
    console.log('Starting local MongoDB. The first run downloads the MongoDB binary.')
    const { localMongo } = await import('./local.js')
    local = await localMongo({ persistent: true })
  }
  connection = await connect(
    demo ? local.getUri() : process.env.MONGODB_URI,
    demo ? 'incidentflow_demo' : process.env.MONGODB_DB || 'incidentflow',
  )
  if (demo) {
    await seedIfEmpty(connection.db)
    await seedDemoAccounts(connection.db)
  }
  const app = createApp(connection.db, { demo })
  server = createServer(app)
  if (production) {
    if (!existsSync('dist/index.html')) throw new Error('Run npm run build before npm start.')
    app.use(express.static('dist'))
  } else {
    const { createServer: createVite } = await import('vite')
    vite = await createVite({ server: { middlewareMode: true, hmr: { server } } })
    app.use(vite.middlewares)
  }
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
  console.log('IncidentFlow is ready at http://127.0.0.1:' + port)
}

async function stop() {
  server?.close()
  await vite?.close()
  await connection?.close()
  await local?.stop()
}
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, async () => {
    await stop()
    process.exit(0)
  })
}
try {
  await start()
} catch (error) {
  console.error(
    error.name === 'Error' ? error.message : 'Startup failed: ' + (error.code || error.name),
  )
  console.error('Check the database, available port and setup instructions in README.md.')
  await stop()
  process.exitCode = 1
}
