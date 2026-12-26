import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const BUILD_VERSION = Date.now().toString(36)

function collectAssets(distDir: string): string[] {
  const skip = new Set(['_headers', 'sw.js', 'version.json'])
  const urls: string[] = []

  const walk = (dir: string, prefix = '') => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full, rel)
      } else if (
        !skip.has(rel) &&
        !entry.name.startsWith('pdf.worker') &&
        !entry.name.startsWith('pdf-') &&
        !entry.name.startsWith('src-')
      ) {
        urls.push(`/${rel}`)
      }
    }
  }

  walk(distDir)
  return urls
}

function autoUpdateManifestPlugin(): Plugin {
  return {
    name: 'fundflow-auto-update',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(process.cwd(), 'dist')
      const assets = collectAssets(distDir)

      // Emit version.json with real built asset list & total byte size for genuine 1–100% update progress
      const totalBytes = assets.reduce((sum, url) => {
        const filePath = path.join(distDir, url.slice(1))
        return sum + (fs.existsSync(filePath) ? fs.statSync(filePath).size : 0)
      }, 0)

      fs.writeFileSync(
        path.join(distDir, 'version.json'),
        JSON.stringify({ version: BUILD_VERSION, assets, totalBytes }),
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
