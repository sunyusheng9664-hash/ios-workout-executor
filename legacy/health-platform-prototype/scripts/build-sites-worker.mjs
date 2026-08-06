import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(scriptDir, '..')
const distRoot = path.join(projectRoot, 'dist')
const serverDir = path.join(distRoot, 'server')

const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
}

async function collectFiles(dir, prefix = '') {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []

  for (const entry of entries) {
    if (entry.name === 'server') continue
    const absolutePath = path.join(dir, entry.name)
    const relativePath = path.join(prefix, entry.name).replaceAll(path.sep, '/')

    if (entry.isDirectory()) {
      files.push(...await collectFiles(absolutePath, relativePath))
      continue
    }

    const body = await readFile(absolutePath)
    const routePath = `/${relativePath}`
    files.push({
      path: routePath,
      mime: mimeTypes[path.extname(entry.name)] || 'application/octet-stream',
      body: body.toString('base64'),
    })
  }

  return files
}

const files = await collectFiles(distRoot)
const workerSource = `const files = new Map(${JSON.stringify(files.map((file) => [file.path, {
  mime: file.mime,
  body: file.body,
}]))})

function decodeBase64(value) {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

function responseForFile(file, requestPath) {
  const headers = new Headers({
    'Content-Type': file.mime,
    'Cache-Control': file.mime.includes('text/html') ? 'no-store' : 'public, max-age=31536000, immutable',
  })
  return new Response(decodeBase64(file.body), { status: 200, headers })
}

function readOnlyApiResponse() {
  return new Response(JSON.stringify({
    error: 'This published site is read-only. Use the local app to save health records.',
  }), {
    status: 503,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

export default {
  async fetch(request) {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/')) return readOnlyApiResponse()

    const normalizedPath = url.pathname === '/' ? '/index.html' : url.pathname
    const file = files.get(normalizedPath) || files.get('/index.html')
    if (!file) return new Response('Not found', { status: 404 })
    return responseForFile(file, normalizedPath)
  },
}
`

await mkdir(serverDir, { recursive: true })
await writeFile(path.join(serverDir, 'index.js'), workerSource, 'utf8')
