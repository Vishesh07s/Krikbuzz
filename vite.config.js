import { defineConfig } from 'vite'

const target = process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3000'

export default defineConfig({
  root: 'client',
  server: {
    proxy: {
      '/api': target,
      '/ws': { target, ws: true }
    }
  }
})
