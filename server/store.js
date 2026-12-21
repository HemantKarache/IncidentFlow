import { MongoClient } from 'mongodb'
import { ApiError, changeFor, conflict, createIncident } from './domain.js'

export async function connect(url, name) {
  const client = new MongoClient(url, { serverSelectionTimeoutMS: 5000 })
  try {
    await client.connect()
    const db = client.db(name)
    await db.collection('incidents').createIndex({ updatedAt: -1, _id: -1 })
    return { db, close: () => client.close() }
  } catch (error) {
    await client.close()
    throw error
  }
}

export function incidentStore(db) {
  const incidents = db.collection('incidents')
  async function get(id) {
    const current = await incidents.findOne({ _id: id })
    if (!current) throw new ApiError(404, 'Incident not found.')
    return current
  }

  async function list() {
    return incidents
      .find(
        {},
        {
          projection: { history: 0, rootCause: 0, resolution: 0 },
        },
      )
      .sort({ updatedAt: -1, _id: -1 })
      .toArray()
  }

  async function create(input, actor) {
    const data = createIncident(input)
    data.history[0].actor = actor
    const counter = await db
      .collection('counters')
      .findOneAndUpdate(
        { _id: 'incidents' },
        { $inc: { value: 1 } },
        { upsert: true, returnDocument: 'after' },
      )
    const document = { _id: 1000 + counter.value, ...data }
    await incidents.insertOne(document)
    return document
  }

  async function update(id, input, actor) {
    const current = await get(id)
    const { changes, event } = changeFor(current, input)
    event.actor = actor
    // A second writer may have won after get(). Check the version again in MongoDB.
    const result = await incidents.findOneAndUpdate(
      { _id: id, version: current.version },
      { $set: changes, $push: { history: event }, $inc: { version: 1 } },
      { returnDocument: 'after' },
    )
    if (!result) throw conflict()
    return result
  }

  return { list, get, create, update }
}
