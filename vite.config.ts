import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

function collectAssets(distDir: string): string[] {
  const skip = new Set(['_headers', 'sw.js', 'version.json'])
  const urls: string[] = []

  const walk = (dir: string, prefix = '') => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full, rel)
      } else if (!skip.has(rel)) {
        // Keep only core app shell JS/CSS in the update manifest (skip lazy OCR/PDF .js/.mjs bundles)
        if (
          prefix === 'assets' &&
          (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) &&
          !entry.name.startsWith('index-')
        ) {
          continue
        }
        urls.push(`/${rel}`)
      }
    }
  }

  walk(distDir)
  return urls.sort()
}

function autoUpdateManifestPlugin(): Plugin {
  return {
    name: 'fundflow-auto-update',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(process.cwd(), 'dist')
      const assets = collectAssets(distDir)

      const hash = crypto.createHash('sha256')
      let totalBytes = 0
      for (const url of assets) {
        const filePath = path.join(distDir, url.slice(1))
        if (fs.existsSync(filePath)) {
          const buf = fs.readFileSync(filePath)
          totalBytes += buf.byteLength
          hash.update(url)
          hash.update(buf)
        }
      }
      const version = hash.digest('hex').slice(0, 10)

      // Stamp deterministic content-hash version into entry JS bundle so __APP_VERSION__ matches version.json
      const assetsDir = path.join(distDir, 'assets')
      if (fs.existsSync(assetsDir)) {
        for (const name of fs.readdirSync(assetsDir)) {
          if (name.startsWith('index-') && name.endsWith('.js')) {
            const p = path.join(assetsDir, name)
            const content = fs.readFileSync(p, 'utf-8')
            if (content.includes('__FUNDFLOW_RUNTIME__')) {
              fs.writeFileSync(p, content.replace(/__FUNDFLOW_RUNTIME__/g, version), 'utf-8')
            }
          }
        }
      }

      fs.writeFileSync(
        path.join(distDir, 'version.json'),
        JSON.stringify({ version, assets, totalBytes }),
        'utf-8'
      )

      const swPath = path.join(distDir, 'sw.js')
      if (fs.existsSync(swPath)) {
        const swContent = fs.readFileSync(swPath, 'utf-8')
        fs.writeFileSync(
          swPath,
          swContent.replace(/__CACHE_VERSION__/g, `fundflow-${version}`),
          'utf-8'
        )
      }
    },
  }
}

export default defineConfig({
  plugins: [react(), autoUpdateManifestPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify('__FUNDFLOW_RUNTIME__'),
  },
})
