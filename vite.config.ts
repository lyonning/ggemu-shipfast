import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import tailwindcss from '@tailwindcss/vite'
import { cloudflare } from '@cloudflare/vite-plugin'
import viteReact from '@vitejs/plugin-react'

function cloudflareWorkersClientShim() {
  const moduleId = '\0cloudflare-workers-client-shim'

  return {
    name: 'cloudflare-workers-client-shim',
    enforce: 'pre' as const,
    resolveId(id: string) {
      if (
        id === 'cloudflare:workers' &&
        this.environment?.name !== 'ssr'
      ) {
        return moduleId
      }
    },
    load(id: string) {
      if (id === moduleId) {
        return 'export const env = {}'
      }
    },
  }
}

const config = defineConfig({
  // Unique per build; src/server.ts folds it into the edge-cache key so a
  // deploy never replays HTML rendered by a previous build.
  define: { __BUILD_ID__: JSON.stringify(new Date().toISOString()) },
  resolve: { tsconfigPaths: true },
  plugins: [
    cloudflareWorkersClientShim(),
    cloudflare({ viteEnvironment: { name: 'ssr' } }),
    tanstackStart(),
    tailwindcss(),
    viteReact(),
  ],
})

export default config
