import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'

// Keep the rollback build intact while omitting Vercel's endpoint from the Worker.
const source = new URL('../public/', import.meta.url)
const output = new URL('./dist/public/', import.meta.url)
const home = await readFile(new URL('index.html', source), 'utf8')
const html = home.replace(/<script>[^<]*\/_vercel\/speed-insights\/script\.js[^<]*<\/script>/, '')
if (html.includes('/_vercel/')) throw new Error('Unexpected Vercel script in Worker assets')

await rm(output, { recursive:true, force:true })
await mkdir(output, { recursive:true })
await cp(source, output, { recursive:true })
await writeFile(new URL('index.html', output), html)
await writeFile(new URL('_headers', output), '/*\n  X-Game-Host: cloudflare\n')
