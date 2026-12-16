import { command } from '../lib/rooms.js'
import { MissingRoomStorage } from '../lib/store.js'

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'POST') {
    res.writeHead(405).end('{}')
    return
  }
  let input
  try {
    input = req.body
    if (input === undefined) {
      req.setEncoding('utf8')
      let raw = ''
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 4096) throw new Error()
      }
      input = JSON.parse(raw)
    }
    if (JSON.stringify(input).length > 4096) throw new Error()
  } catch {
    res.writeHead(400).end('{"error":"invalid"}')
    return
  }
  try {
    const data = await command(input)
    res.writeHead(data.error ? 400 : 200).end(JSON.stringify(data))
  } catch (error) {
    if (error instanceof MissingRoomStorage) {
      console.error('Room service failure', error.message)
      res.writeHead(503).end('{"error":"storage_unconfigured"}')
      return
    }
    console.error('Room service failure', error.name)
    res.writeHead(503).end('{"error":"busy"}')
  }
}
