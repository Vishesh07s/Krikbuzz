import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { defineConfig } from 'vite'

const target = process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3000'

export default defineConfig({
  root: 'client',
  plugins: [{
    name: 'offline-shell',
    apply: 'build',
    generateBundle(_, bundle) {
      const worker = readFileSync('client/src/service-worker.js', 'utf8')
      const assets = Object.keys(bundle).filter(name => name.startsWith('assets/'))
      const files = ['manifest.webmanifest', 'icons/krikbuzz-192.png', 'icons/krikbuzz-512.png']
      const urls = ['/', ...[...files, ...assets].map(name => '/' + name)]
      const hash = createHash('sha256').update(worker).update(JSON.stringify(urls))
      hash.update(readFileSync('client/index.html'))
      for (const file of files) hash.update(readFileSync('client/public/' + file))
      const name = 'krikbuzz-shell-' + hash.digest('hex').slice(0, 16)
      const source = 'const cacheName = ' + JSON.stringify(name) + '\nconst urls = ' + JSON.stringify(urls) + '\n' + worker
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    }
  }],
  server: {
    proxy: {
      '/api': target,
      '/ws': { target, ws: true }
    }
  }
})
