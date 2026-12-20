import { MongoMemoryServer } from 'mongodb-memory-server-core'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'

export async function localMongo({ persistent = false } = {}) {
  const instance = { ip: '127.0.0.1', args: ['--nounixsocket'] }
  if (persistent) {
    instance.dbPath = resolve('.data/mongo')
    await mkdir(instance.dbPath, { recursive: true })
  }
  return MongoMemoryServer.create({ instance })
}
