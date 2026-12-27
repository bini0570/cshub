/**
 * Client-side text extraction and file fingerprinting only.
 * All transaction verification rules execute silently on the server Worker.
 */

export class ReceiptNetworkError extends Error {
  constructor(message = 'Connection error') {
    super(message);
    this.name = 'ReceiptNetworkError';
  }
}

export async function computeBufferHash(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Lazy-loaded PDF text extraction via pdfjs-dist with cleanup & abort handling */
export async function extractTextFromPdf(
  buffer: ArrayBuffer,
  onProgress?: (pct: number) => void,
  signal?: AbortSignal
): Promise<string> {
  onProgress?.(10);
  let pdfjs;
  let workerMod;
  try {
    [pdfjs, workerMod] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);
  } catch {
    throw new ReceiptNetworkError();
  }
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
  onProgress?.(25);

  const loadingTask = pdfjs.getDocument({ data: buffer.slice(0) });
  const onAbort = () => {
    void loadingTask.destroy();
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const pdf = await loadingTask.promise;
    const pageCount = Math.min(pdf.numPages, 5);
    const parts: string[] = [];

    for (let i = 1; i <= pageCount; i++) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ');
      parts.push(pageText);
      onProgress?.(25 + Math.round((i / pageCount) * 65));
    }

    onProgress?.(95);
    return parts.join('\n').trim();
  } finally {
    signal?.removeEventListener('abort', onAbort);
    await loadingTask.destroy().catch(() => {});
  }
}

/** Downscales oversized phone screenshots to max 1800px longest side before OCR */
async function downscaleImageForOcr(file: File): Promise<Blob | string> {
  const MAX_EDGE = 1800;
  if (typeof createImageBitmap !== 'function') {
    return URL.createObjectURL(file);
  }
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = bitmap;
    const maxDim = Math.max(width, height);
    const scale = maxDim > MAX_EDGE ? MAX_EDGE / maxDim : 1;
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    if (scale === 1) {
      return URL.createObjectURL(file);
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return URL.createObjectURL(file);
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
    );
    return blob ?? URL.createObjectURL(file);
  } finally {
    bitmap.close();
  }
}

/** Lazy-loaded screenshot OCR via tesseract.js with downscaling, timeout & cancellation */
export async function extractTextFromImage(
  file: File,
  onProgress?: (pct: number) => void,
  signal?: AbortSignal
): Promise<string> {
  onProgress?.(5);
  let createWorker;
  try {
    ({ createWorker } = await import('tesseract.js'));
  } catch {
    throw new ReceiptNetworkError();
  }
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const source = await downscaleImageForOcr(file);
  const revokeNeeded = typeof source === 'string';
  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  let timedOut = false;

  const timer = window.setTimeout(() => {
    timedOut = true;
    if (worker) void worker.terminate().catch(() => {});
  }, 30_000);

  const onAbort = () => {
    if (worker) void worker.terminate().catch(() => {});
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    try {
      worker = await createWorker('eng', 1, {
        logger: (m) => {
          if (signal?.aborted) return;
          if (m.status === 'recognizing text' && typeof m.progress === 'number') {
            onProgress?.(20 + Math.round(m.progress * 75));
          } else if (m.status === 'loading tesseract core' || m.status === 'loading language traineddata') {
            onProgress?.(15);
          }
        },
      });
    } catch {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      throw new ReceiptNetworkError();
    }

    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (timedOut) throw new ReceiptNetworkError();

    const {
      data: { text },
    } = await worker.recognize(source);
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    onProgress?.(98);
    return text.trim();
  } catch (err) {
    if (timedOut) throw new ReceiptNetworkError();
    throw err;
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
    if (worker) await worker.terminate().catch(() => {});
    if (revokeNeeded) URL.revokeObjectURL(source);
  }
}
