import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

// Local dashboard only. Resolve the download with the signed-in user's API access.
export function fragmentDownloads(api) {
  const handler = async (req, res, next) => {
    const match = /^\/local-3d\/(\d+)\/fragment(?:\?version=([1-9]\d{0,9}))?$/.exec(req.url)
    if (!match) return next()
    const fail = code => { res.statusCode = code; res.end() }
    if (req.method !== 'GET') return fail(405)
    if (!req.headers.authorization?.startsWith('Bearer ')) return fail(401)
    const abort = new AbortController()
    res.on('close', () => abort.abort())
    try {
      const lookup = await fetch(`${api}/web-export/${match[1]}/frag-url${match[2]?'?version='+match[2]:''}`, {
        headers: { Authorization: req.headers.authorization }, redirect: 'error', signal: abort.signal,
      })
      if (!lookup.ok) return fail(lookup.status)
      const { downloadUrl } = await lookup.json()
      const url = new URL(downloadUrl)
      if (url.protocol !== 'https:' || !/\.(r2\.cloudflarestorage\.com|backblazeb2\.com)$/.test(url.hostname)) return fail(502)
      const file = await fetch(url, { redirect: 'error', signal: abort.signal })
      if (!file.ok || !file.body) return fail(502)
      res.setHeader('Content-Type', 'application/octet-stream')
      res.setHeader('Cache-Control', 'private, no-store')
      await pipeline(Readable.fromWeb(file.body), res)
    } catch {
      if (!res.headersSent && !res.destroyed) fail(502)
      else if (!res.destroyed) res.destroy()
    }
  }
  return { name: 'local-fragment-download', configurePreviewServer(server) { server.middlewares.use(handler) }, configureServer(server) { server.middlewares.use(handler) } }
}

