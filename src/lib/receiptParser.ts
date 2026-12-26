/**
 * Client-side text extraction and file fingerprinting only.
 * All transaction verification rules execute silently on the server Worker.
 */

export async function computeFileHash(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Lazy-loaded PDF text extraction via pdfjs-dist */
export async function extractTextFromPdf(
  file: File,
  onProgress?: (pct: number) => void
): Promise<string> {
  onProgress?.(10);
  const [pdfjs, workerMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
  onProgress?.(25);

  const buffer = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: buffer }).promise;
  const pageCount = Math.min(pdf.numPages, 5);
  const parts: string[] = [];

  for (let i = 1; i <= pageCount; i++) {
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
}

/** Lazy-loaded screenshot OCR via tesseract.js */
export async function extractTextFromImage(
  file: File,
  onProgress?: (pct: number) => void
): Promise<string> {
  onProgress?.(5);
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(20 + Math.round(m.progress * 75));
      } else if (m.status === 'loading tesseract core' || m.status === 'loading language traineddata') {
        onProgress?.(15);
      }
    },
  });

  try {
    const url = URL.createObjectURL(file);
    try {
      const {
        data: { text },
      } = await worker.recognize(url);
      onProgress?.(98);
      return text.trim();
    } finally {
      URL.revokeObjectURL(url);
    }
  } finally {
    await worker.terminate();
  }
}
