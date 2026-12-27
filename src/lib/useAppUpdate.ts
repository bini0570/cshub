import { useCallback, useEffect, useRef, useState } from 'react';

interface VersionManifest {
  version: string;
  assets?: string[];
  totalBytes?: number;
}

const CHECK_INTERVAL_MS = 30_000;

/**
 * Detects new deploys via /version.json (no silent auto-reload).
 * When an update is found, shows a blocking Update modal.
 * Tapping Update streams & caches every real asset with live 1–100% progress, then reloads.
 */
export function useAppUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(false);
  const manifestRef = useRef<VersionManifest | null>(null);
  const checkingRef = useRef(false);

  const checkForUpdate = useCallback(async () => {
    if (!import.meta.env.PROD) return;
    if (checkingRef.current || updateAvailable || isUpdating) return;
    if (!navigator.onLine) return;

    checkingRef.current = true;
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as VersionManifest;
      if (data.version && data.version !== __APP_VERSION__) {
        manifestRef.current = data;
        setUpdateAvailable(true);
      }
    } catch {
      // Offline or transient failure — keep waiting quietly
    } finally {
      checkingRef.current = false;
    }
  }, [updateAvailable, isUpdating]);

  useEffect(() => {
    if (!import.meta.env.PROD) return;

    void checkForUpdate();

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate();
      }
    };
    const onFocus = () => void checkForUpdate();
    const onOnline = () => void checkForUpdate();

    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate();
      }
    }, CHECK_INTERVAL_MS);

    let swCleanup: (() => void) | undefined;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => {
          if (!reg) return;
          if (reg.waiting && navigator.serviceWorker.controller) {
            void checkForUpdate();
          }
          const onFound = () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                void checkForUpdate();
              }
            });
          };
          reg.addEventListener('updatefound', onFound);
          swCleanup = () => reg.removeEventListener('updatefound', onFound);
        })
        .catch(() => {});
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      window.clearInterval(timer);
      swCleanup?.();
    };
  }, [checkForUpdate]);

  const applyUpdate = useCallback(async () => {
    if (isUpdating) return;
    setError(false);
    setIsUpdating(true);
    setProgress(1);

    try {
      // Refresh manifest right before download so asset list is guaranteed current
      let manifest = manifestRef.current;
      try {
        const freshRes = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (freshRes.ok) {
          manifest = (await freshRes.json()) as VersionManifest;
          manifestRef.current = manifest;
        }
      } catch {
        // Fallback to previously fetched manifest
      }

      const version = manifest?.version ?? `v-${Date.now().toString(36)}`;
      const cacheName = `fundflow-${version}`;
      const rawAssets = manifest?.assets && manifest.assets.length > 0 ? manifest.assets : ['/index.html'];
      const urls = Array.from(new Set(['/', ...rawAssets]));

      // Track real download bytes (or file completion ratio when Content-Length is unavailable)
      const cache = 'caches' in window ? await caches.open(cacheName) : null;
      const estimatedTotal = Math.max(1, manifest?.totalBytes ?? 0);
      let downloadedBytes = 0;
      let completedFiles = 0;

      const updatePct = (ratio: number) => {
        const pct = Math.max(1, Math.min(94, Math.round(1 + ratio * 93)));
        setProgress((prev) => (pct > prev ? pct : prev));
      };

      for (const url of urls) {
        const fetchUrl = url === '/' || url === '/index.html' ? `${url}?v=${version}` : url;
        const res = await fetch(fetchUrl, { cache: 'no-store' });
        if (!res.ok) {
          throw new Error(`Failed to fetch ${url}`);
        }

        const contentType = res.headers.get('content-type') || 'application/octet-stream';
        if (res.body) {
          const reader = res.body.getReader();
          const chunks: Uint8Array[] = [];
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              chunks.push(value);
              downloadedBytes += value.byteLength;
              const byteRatio =
                estimatedTotal > 1 ? Math.min(0.98, downloadedBytes / estimatedTotal) : 0;
              const fileRatio = completedFiles / urls.length;
              updatePct(Math.max(byteRatio, fileRatio));
            }
          }

          if (cache) {
            const blob = new Blob(chunks as BlobPart[], { type: contentType });
            await cache.put(
              url,
              new Response(blob, {
                status: 200,
                headers: { 'Content-Type': contentType },
              })
            );
          }
        } else {
          const blob = await res.blob();
          downloadedBytes += blob.size;
          if (cache) {
            await cache.put(
              url,
              new Response(blob, {
                status: 200,
                headers: { 'Content-Type': contentType },
              })
            );
          }
        }

        completedFiles += 1;
        const byteRatio =
          estimatedTotal > 1 ? Math.min(0.99, downloadedBytes / estimatedTotal) : 0;
        const fileRatio = completedFiles / urls.length;
        updatePct(Math.max(byteRatio, fileRatio));
      }

      // Clean old caches & activate latest service worker
      setProgress(96);
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => k !== cacheName).map((k) => caches.delete(k)));
      }

      setProgress(98);
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          const waitForController = () =>
            new Promise<void>((resolve) => {
              if (!navigator.serviceWorker.controller) {
                resolve();
                return;
              }
              const timer = window.setTimeout(resolve, 2000);
              navigator.serviceWorker.addEventListener(
                'controllerchange',
                () => {
                  window.clearTimeout(timer);
                  resolve();
                },
                { once: true }
              );
            });

          await reg.update().catch(() => {});
          if (reg.waiting) {
            const changed = waitForController();
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            await changed;
          } else if (reg.installing) {
            const worker = reg.installing;
            const changed = waitForController();
            await new Promise<void>((resolve) => {
              const timeout = window.setTimeout(resolve, 1800);
              worker.addEventListener('statechange', () => {
                if (worker.state === 'installed' || worker.state === 'activated') {
                  window.clearTimeout(timeout);
                  if (worker.state === 'installed') {
                    worker.postMessage({ type: 'SKIP_WAITING' });
                  }
                  resolve();
                }
              });
            });
            await changed;
          }
        }
      }

      setProgress(100);
      await new Promise((r) => window.setTimeout(r, 150));
      window.location.reload();
    } catch {
      setError(true);
      setIsUpdating(false);
      setProgress(0);
    }
  }, [isUpdating]);

  return { updateAvailable, isUpdating, progress, error, applyUpdate };
}
