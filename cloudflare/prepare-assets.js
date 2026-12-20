import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'

// Keep the Vercel homepage intact. Only the staging copy omits Speed Insights.
const source = new URL('../public/', import.meta.url)
const output = new URL('./dist/public/', import.meta.url)
const home = await readFile(new URL('index.html', source), 'utf8')
const staging = home
  .replace(/<script>[^<]*\/_vercel\/speed-insights\/script\.js[^<]*<\/script>/, '')
  .replace('<title lang="zh-Hant">', '<title lang="zh-Hant">[Staging] ')
if (staging.includes('/_vercel/')) throw new Error('Unexpected Vercel script in staging assets')

await rm(output, { recursive:true, force:true })
await mkdir(output, { recursive:true })
await cp(source, output, { recursive:true })
await writeFile(new URL('index.html', output), staging)
await writeFile(new URL('_headers', output), '/*\n  X-Robots-Tag: noindex, nofollow\n')
