import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { api } from './api.ts'

const port = Number(process.env.PORT ?? 4173)
const types = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8' }
const index = new URL('../dist/index.html', import.meta.url)
await readFile(index).catch(() => {
  console.error('Build the workbench with pnpm build before starting it.')
  process.exit(1)
})

createServer(async (req, res) => {
  if (req.url?.startsWith('/api/')) return api(req, res)
  const url = (req.url ?? '').split('?')[0]
  const asset = url.match(/^\/assets\/[\w.-]+\.(js|css)$/)
  if (req.method !== 'GET' || (url !== '/' && !asset)) { res.writeHead(404).end(); return }
  try {
    const data = await readFile(asset ? new URL('../dist' + url, import.meta.url) : index)
    res.writeHead(200, { 'Content-Type': types[(asset?.[1] ?? 'html') as keyof typeof types],
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
    }).end(data)
  } catch { res.writeHead(404).end() }
}).listen(port, '127.0.0.1', () => console.log('EventCheck → http://127.0.0.1:' + port))
