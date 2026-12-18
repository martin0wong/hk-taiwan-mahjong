import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import handler from './api/room.js'

const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp3': 'audio/mpeg' }

export function server() {
  return createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname
    if (path === '/api/room') return handler(req, res)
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
