import { loadEnvFile } from 'node:process'
import { existsSync } from 'node:fs'
import { defineConfig } from 'vite'
import { api } from './server/api.ts'

if (existsSync('.env')) loadEnvFile('.env')
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  plugins: [{
    name: 'eventcheck-local-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/api/')) void api(req, res)
        else next()
      })
    },
  }],
})
