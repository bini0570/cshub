export interface ParsedReceipt {
  amount: number;
  txRef: string;
  provider: string;
  rawExcerpt: string;
}

function detectProvider(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes('telebirr') || lower.includes('ethio telecom')) return 'Telebirr';
  if (lower.includes('cbe birr') || lower.includes('cbebirr')) return 'CBE Birr';
  if (lower.includes('commercial bank') || /\bcbe\b/i.test(text) || /\bft\d{2}[a-z0-9]{6,}/i.test(text)) {
    return 'CBE';
  }
  if (lower.includes('awash')) return 'Awash';
  if (lower.includes('abyssinia') || /\bboa\b/i.test(text)) return 'Abyssinia';
  if (lower.includes('dashen') || lower.includes('amole')) return 'Dashen';
  if (lower.includes('m-pesa') || lower.includes('mpesa') || lower.includes('safaricom')) return 'M-Pesa';
  if (lower.includes('zemen')) return 'Zemen';
  if (lower.includes('coop') || lower.includes('oromia')) return 'Coopbank';
  if (lower.includes('hibret')) return 'Hibret';
  return 'Bank / Wallet';
}

function parseNumberToken(raw: string): number | null {
  const clean = raw.replace(/,/g, '').trim();
  const num = Number(clean);
  if (!Number.isFinite(num) || num <= 0 || num > 100_000_000) return null;
  return num;
}

function extractAmount(text: string): number | null {
  const normalized = text.replace(/\s+/g, ' ');

  // 1) Strongly prioritize explicit transfer/payment/received phrases (avoids "balance is ...")
  const actionPatterns = [
    /(?:transferred|sent|paid|received|deposited|debited|credited|amount|total)\s*(?:with|of|is|:)?\s*(?:etb|birr|br\.?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
    /(?:transferred|sent|paid|received|deposited|debited|credited|amount|total)\s*(?:with|of|is|:)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:etb|birr|br\.?)/i,
  ];
  for (const re of actionPatterns) {
    const m = normalized.match(re);
    if (m?.[1]) {
      const val = parseNumberToken(m[1]);
      if (val !== null) return Math.round(val);
    }
  }

  // 2) Fallback: find currency-tagged amounts while skipping phrases mentioning "balance" or "fee"
  const currencyRegex =
    /(?:(?:etb|birr|br\.?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)|([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:etb|birr|br\.?))/gi;
  let match: RegExpExecArray | null;
  const candidates: number[] = [];

  while ((match = currencyRegex.exec(normalized)) !== null) {
    const rawNum = match[1] ?? match[2];
    const startIdx = Math.max(0, match.index - 26);
    const context = normalized.slice(startIdx, match.index).toLowerCase();
    if (context.includes('balance') || context.includes('fee') || context.includes('charge') || context.includes('vat')) {
      continue;
    }
    const val = parseNumberToken(rawNum);
    if (val !== null) {
      candidates.push(Math.round(val));
    }
  }

  if (candidates.length > 0) {
    return candidates[0];
  }
  return null;
}

function stableHash(input: string): string {
  // Deterministic FNV-1a 64-bit style hex hash so identical SMS/receipts cannot be double-counted
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `HASH-${(h1 >>> 0).toString(16).toUpperCase().padStart(8, '0')}${(h2 >>> 0)
    .toString(16)
    .toUpperCase()
    .padStart(8, '0')}`;
}

function extractTxRef(text: string): string {
  const normalized = text.replace(/\s+/g, ' ');
  const patterns = [
    /(?:transaction\s*(?:number|no\.?|id)|txn\s*(?:id|no\.?)|ref(?:erence)?\s*(?:no\.?|number|id)?|receipt\s*(?:no\.?|number)|id)\s*(?:is|:|#)?\s*([A-Z0-9][A-Z0-9\-_]{5,28})/i,
    /\b(FT\d{2}[A-Z0-9]{6,14})\b/i,
    /\b(CG[A-Z0-9]{6,14})\b/i,
    /\b(TT\d{4}[A-Z0-9]{4,12})\b/i,
    /\b(TXN[A-Z0-9]{5,18})\b/i,
  ];
  for (const re of patterns) {
    const m = normalized.match(re);
    if (m?.[1] && !/^(is|number|receipt|birr|etb)$/i.test(m[1])) {
      return m[1].toUpperCase();
    }
  }
  return stableHash(normalized.toLowerCase().trim());
}

/** Parse raw text from an SMS, PDF, or OCR screenshot scan. */
export function parseReceiptText(text: string): ParsedReceipt | null {
  const cleaned = text.trim();
  if (cleaned.length < 4) return null;

  const amount = extractAmount(cleaned);
  if (amount === null || amount <= 0) return null;

  return {
    amount,
    txRef: extractTxRef(cleaned),
    provider: detectProvider(cleaned),
    rawExcerpt: cleaned.replace(/\s+/g, ' ').slice(0, 220),
  };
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
