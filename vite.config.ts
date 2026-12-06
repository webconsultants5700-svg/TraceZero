import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'tracezero-vite-env-import-fix',
      enforce: 'pre',

      configureServer(server) {
        server.middlewares.use((request, _response, next) => {
          const req = request as typeof request & { url?: string }

          if (req.url) {
            const [pathname, ...queryParts] = req.url.split('?')

            if (pathname === '/node_modules/vite/dist/client/env.mjs') {
              const query = queryParts.join('?')
              req.url = `${pathname}?import${query ? `&${query}` : ''}`
            }
          }

          next()
        })
      },
    },
  ],

  server: {
    port: 5183,
    strictPort: true,
  },

  preview: {
    port: 4183,
    strictPort: true,
  },

  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 1400,
  },

  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    reporters: ['default'],
  },
})
