import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const BUILD_VERSION = Date.now().toString(36)

function autoUpdateManifestPlugin(): Plugin {
  return {
    name: 'fundflow-auto-update',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(process.cwd(), 'dist')
      // Emit fresh version.json so open tabs & installed PWAs auto-detect new deploys
      fs.writeFileSync(
        path.join(distDir, 'version.json'),
        JSON.stringify({ version: BUILD_VERSION }),
        'utf-8'
      )
      // Stamp unique cache version into dist/sw.js on every build
      const swPath = path.join(distDir, 'sw.js')
      if (fs.existsSync(swPath)) {
        const swContent = fs.readFileSync(swPath, 'utf-8')
        fs.writeFileSync(
          swPath,
          swContent.replace(/__CACHE_VERSION__/g, `fundflow-${BUILD_VERSION}`),
          'utf-8'
        )
      }
    },
  }
}

export default defineConfig({
  plugins: [react(), autoUpdateManifestPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(BUILD_VERSION),
  },
})
