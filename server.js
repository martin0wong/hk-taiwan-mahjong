import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { command } from './lib/rooms.js'
import { MissingRoomStorage } from './lib/store.js'

const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp3': 'audio/mpeg' }

async function handleRoom(req, res) {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'POST') return res.writeHead(405, { Allow: 'POST' }).end('{}')

  let input
  try {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > 4096) throw new Error()
      chunks.push(chunk)
    }
    input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return res.writeHead(400).end('{"error":"invalid"}')
  }

  try {
    const data = await command(input)
    res.writeHead(data.error ? 400 : 200).end(JSON.stringify(data))
  } catch (error) {
    console.error('Room service failure', error.name)
    const reason = error instanceof MissingRoomStorage ? 'storage_unconfigured' : 'busy'
    res.writeHead(503).end(JSON.stringify({ error: reason }))
  }
}

export function server() {
  return createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname
    if (path === '/api/room') return handleRoom(req, res)
    const file = path === '/' ? 'index.html' : path.slice(1)
    const type = types[extname(file)]
    if (type && /^[a-z0-9.-]+$/i.test(file)) {
      try {
        const bytes = await readFile(new URL('./public/' + file, import.meta.url))
        res.writeHead(200, { 'Content-Type': type }).end(bytes)
        return
      } catch { /* missing asset */ }
    }
    res.writeHead(404).end()
  })
}

if (import.meta.main) {
  const port = Number(process.env.PORT || 3000)
  server().listen(port, () => console.log(`Mahjong table at http://localhost:${port}`))
}
