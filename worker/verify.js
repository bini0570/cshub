/**
 * Server-side silent transaction verification engine.
 * All validation rules live strictly in the Worker — never exposed in the client bundle or error responses.
 */

const PROVIDERS = [
  { name: 'Telebirr', patterns: [/\btelebirr\b/i, /\bethio\s*telecom\b/i, /ethiotelecom\.et/i, /e-?money\s+account/i] },
  { name: 'CBE Birr', patterns: [/\bcbe\s*birr\b/i, /\bcbebirr\b/i] },
  { name: 'CBE', patterns: [/commercial\s+bank\s+of\s+ethiopia/i, /\bcbe\b/i, /apps\.cbe\.com\.et/i, /\bcbe\.com\.et\b/i] },
  { name: 'Awash', patterns: [/\bawash\s*(?:bank|birr|international)?\b/i, /awashbank\.com/i] },
  { name: 'Abyssinia', patterns: [/bank\s+of\s+abyssinia/i, /\babyssinia\b/i, /\bboa\b/i, /bankofabyssinia\.com/i] },
  { name: 'Dashen', patterns: [/\bdashen\s*(?:bank)?\b/i, /\bamole\b/i, /dashenbanksc\.com/i] },
  { name: 'M-Pesa', patterns: [/\bm-?pesa\b/i, /\bsafaricom\b/i] },
  { name: 'Zemen', patterns: [/\bzemen\s*(?:bank)?\b/i] },
  { name: 'Coopbank', patterns: [/cooperative\s+bank\s+of\s+oromia/i, /\bcoopbank\b/i, /\bcoop\s*bank\b/i, /\bebirr\b/i] },
  { name: 'Hibret', patterns: [/\bhibret\s*(?:bank)?\b/i] },
  { name: 'Wegagen', patterns: [/\bwegagen\b/i] },
  { name: 'Nib', patterns: [/\bnib\s*(?:international|bank)\b/i] },
  { name: 'Abay', patterns: [/\babay\s*bank\b/i] },
  { name: 'Bunna', patterns: [/\bbunna\s*bank\b/i] },
  { name: 'Oromia Bank', patterns: [/\boromia\s*bank\b/i] },
  { name: 'Amhara Bank', patterns: [/\bamhara\s*bank\b/i] },
  { name: 'Enat', patterns: [/\benat\s*bank\b/i] },
  { name: 'Berhan', patterns: [/\bberhan\s*bank\b/i] },
  { name: 'Lion', patterns: [/\blion\s*(?:international\s*)?bank\b/i] },
  { name: 'Siinqee', patterns: [/\bsiinqee\b/i] },
  { name: 'Hijra', patterns: [/\bhijra\s*bank\b/i] },
  { name: 'ZamZam', patterns: [/\bzamzam\b/i] },
  { name: 'Ahadu', patterns: [/\bahadu\s*bank\b/i] },
  { name: 'Tsehay', patterns: [/\btsehay\s*bank\b/i] },
  { name: 'Kacha', patterns: [/\bkacha\b/i] },
  { name: 'Chapa', patterns: [/\bchapa\b/i] },
  { name: 'SantimPay', patterns: [/\bsantim\s*pay\b/i] },
  { name: 'ArifPay', patterns: [/\barif\s*pay\b/i] },
];

const OFFICIAL_RECEIPT_HOSTS = [
  'transactioninfo.ethiotelecom.et',
  'ethiotelecom.et',
  'apps.cbe.com.et',
  'www.cbe.com.et',
  'cbe.com.et',
  'cs.bankofabyssinia.com',
  'bankofabyssinia.com',
  'awashpay.awashbank.com',
  'awashbank.com',
  'dashenbanksc.com',
  'receipt.dashensuperapp.com',
  'chapa.co',
  'checkout.chapa.co',
];

const NEGATIVE_PATTERNS = [
  /\bfailed\b/i,
  /\bunsuccessful\b/i,
  /\bdeclined\b/i,
  /\bcancel(?:led|ed)\b/i,
  /\breversed\b/i,
  /\brefund(?:ed)?\b/i,
  /\bpending\b/i,
  /\bprocessing\b/i,
  /\binsufficient\b/i,
  /\bnot\s+completed\b/i,
  /\bcould\s+not\b/i,
  /\bunable\s+to\b/i,
  /\brejected\b/i,
  /\bexpired\b/i,
  /\bvoid(?:ed)?\b/i,
  /\binvalid\b/i,
  /\bbounced\b/i,
  /\bchargeback\b/i,
  /\bnot\s+successful\b/i,
  /\bpayment\s+request\b/i,
  /\brequest(?:ed)?\s+money\b/i,
  /\bdue\s+date\b/i,
  /\bbill\s+reminder\b/i,
  /\bairtime\b/i,
  /\brecharge\b/i,
  /\btop-?\s*up\b/i,
  /\bdata\s+bundle\b/i,
  /\bvoice\s+bundle\b/i,
  /\botp\b/i,
  /\bverification\s+code\b/i,
  /\bone[\s-]+time\s+password\b/i,
  /\bdo\s+not\s+share\b/i,
  /\bloan\s+reminder\b/i,
  /\b(?:fake|dummy|sample|template|simulated|mock|demo|draft)\b/i,
  /\btest\s+(?:sms|receipt|message|tx|transaction|payment)\b/i,
];

const ACTION_PATTERNS = [
  /\btransferred\b/i,
  /\btransfer\s+(?:completed|successful|confirmed)\b/i,
  /\bsent\b/i,
  /\bpaid\b/i,
  /\bdebited\b/i,
  /\bcredited\b/i,
  /\bdeposited\b/i,
  /\breceived\b/i,
  /\bsettled\s+amount\b/i,
  /\btotal\s+paid\b/i,
  /\bpayment\s+(?:successful|completed|confirmed)\b/i,
  /\btransaction\s+(?:successful|completed)\b/i,
];

const CONFIRMATION_PATTERNS = [
  /thank\s+you\s+for\s+(?:using|banking|choosing)/i,
  /transaction\s*(?:number|no\.?|id)/i,
  /\btxn\s*(?:id|no\.?)/i,
  /\binvoice\s*(?:no\.?|number)/i,
  /\bref(?:erence)?\s*(?:no\.?|number|id)/i,
  /\breceipt\s*(?:no\.?|number|id)/i,
  /\bstatus\s*[:\-]?\s*completed\b/i,
  /\bsuccessful(?:ly)?\b/i,
  /\bcompleted\b/i,
  /\bpayment\s+date\b/i,
  /\btransaction\s+date\b/i,
  /\bofficial\s+receipt\b/i,
];

const DETAIL_LINE_PATTERNS = [
  /current\s+(?:e-?money\s+)?(?:account\s+)?balance/i,
  /available\s+balance/i,
  /service\s+(?:fee|charge)/i,
  /\bvat\b/i,
  /total\s+paid/i,
  /payer\s+name/i,
  /credited\s+party/i,
  /beneficiary/i,
  /account\s*(?:no\.?|number)/i,
  /e-?money\s+account/i,
  /\bsender\b/i,
  /\breceiver\b/i,
  /\bpayee\b/i,
  /\bfrom\s+account\b/i,
  /\bto\s+account\b/i,
];

const COMMON_STOP_WORDS = new Set([
  'mr', 'ms', 'mrs', 'dr', 'ato', 'wro', 'w/ro', 'w/t', 'eng', 'prof', 'the', 'and', 'for', 'plc', 'ltd',
]);

const DUMMY_REF_WORDS = new Set([
  'TEST', 'FAKE', 'DUMMY', 'SAMPLE', 'EXAMPLE', 'NONE', 'NULL', 'NUMBER', 'RECEIPT',
  'TRANSACTION', 'COMPLETED', 'SUCCESS', 'AMOUNT', 'BIRR', 'ETB', 'REFERENCE', 'STATUS',
]);

const MONTH_MAP = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
  apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
  aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
};

const BANK_STOP_WORDS = new Set(['bank', 'of', 'the', 'ethiopia', 'international', 'commercial', 'cooperative', 'sc', 's.c', 'birr', 'pay', 'money']);

function sanitizeText(raw, source) {
  // Remove invisible / zero-width / bidi characters used to evade duplicate/keyword checks
  let text = String(raw || '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\r\n?/g, '\n');

  // Mild OCR cleanup only for scanned screenshot text
  if (source === 'image') {
    text = text
      .replace(/\bET[B8]\b/gi, 'ETB')
      .replace(/(\d)\s*,\s*(\d{3})/g, '$1,$2')
      .replace(/(\d)\s+\.\s*(\d{2})\b/g, '$1.$2');
  }

  return text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

function detectProvider(text) {
  for (const p of PROVIDERS) {
    if (p.patterns.some((re) => re.test(text))) {
      return p.name;
    }
  }
  return null;
}

function checkOfficialUrls(text) {
  const urlMatches = text.match(/https?:\/\/[^\s<>"')]+/gi) || [];
  let hasOfficialUrl = false;
  const urlRefIds = [];

  for (const rawUrl of urlMatches) {
    let parsed;
    try {
      parsed = new URL(rawUrl.replace(/[.,;]+$/, ''));
    } catch {
      continue;
    }
    const host = parsed.hostname.toLowerCase();
    const isOfficial = OFFICIAL_RECEIPT_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
    if (!isOfficial) {
      // Catch phishing lookalike domains masquerading as Ethiopian bank/wallet receipt links
      if (/(telebirr|eth[il1]otelecom|cbe[-.]|awash[-.]|abyssinia[-.]|dashen[-.]|mpesa[-.])/i.test(host)) {
        return { ok: false, hasOfficialUrl: false, urlRefIds: [] };
      }
      continue;
    }

    hasOfficialUrl = true;
    const tbMatch = parsed.pathname.match(/\/receipt\/([A-Z0-9]{6,20})/i);
    if (tbMatch?.[1]) urlRefIds.push(tbMatch[1].toUpperCase());
    const idParam = parsed.searchParams.get('id') || parsed.searchParams.get('ref') || parsed.searchParams.get('trx');
    if (idParam && /^[A-Z0-9]{6,32}$/i.test(idParam)) {
      urlRefIds.push(idParam.toUpperCase());
    }
  }

  return { ok: true, hasOfficialUrl, urlRefIds };
}

function parseNumberStrict(raw) {
  const clean = String(raw || '').replace(/,/g, '').trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(clean)) return null;
  const num = Number(clean);
  if (!Number.isFinite(num) || num < 1 || num > 50_000_000) return null;
  return num;
}

function extractAmounts(text) {
  const flat = text.replace(/\s+/g, ' ');
  let transferred = null;
  let totalPaid = null;
  let serviceFee = null;

  // 1) Explicit primary transfer/settled phrases (check Settled / Transfer Amount BEFORE verbs)
  const primaryPatterns = [
    /settled\s+amount\s*[:\-]?\s*(?:etb|birr|br\.?)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:etb|birr|br\.?)?/i,
    /(?:transfer|payment|donation|txn|transaction)\s+amount\s*[:\-]?\s*(?:etb|birr|br\.?)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
    /(?:you\s+have\s+)?(?:transferred|sent|deposited|debited|credited|received|(?<!total\s)paid)\s+(?:with\s+|of\s+|an\s+amount\s+of\s+|amount\s*:?\s*)?(?:etb|birr|br\.?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
    /(?:you\s+have\s+)?(?:transferred|sent|deposited|debited|credited|received|(?<!total\s)paid)\s+(?:with\s+|of\s+|an\s+amount\s+of\s+|amount\s*:?\s*)?([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:etb|birr|br\.?)/i,
  ];
  for (const re of primaryPatterns) {
    const m = flat.match(re);
    if (m?.[1]) {
      const val = parseNumberStrict(m[1]);
      if (val !== null) {
        transferred = val;
        break;
      }
    }
  }

  // 2) Extract Total Paid (for anti-tamper cross-consistency check vs transferred amount)
  const totalPatterns = [
    /total\s+(?:paid|debited|amount\s+paid|amount\s+debited)(?:\s+amount)?\s*[:\-]?\s*(?:etb|birr|br\.?)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
  ];
  for (const re of totalPatterns) {
    const m = flat.match(re);
    if (m?.[1]) {
      const val = parseNumberStrict(m[1]);
      if (val !== null) {
        totalPaid = val;
        break;
      }
    }
  }

  // 3) Extract optional service fee (allows 0.00)
  const feeMatch = flat.match(
    /service\s+(?:fee|charge)\s*(?:is|:|\-)?\s*(?:etb|birr|br\.?)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i
  );
  if (feeMatch?.[1]) {
    const feeVal = Number(feeMatch[1].replace(/,/g, ''));
    if (Number.isFinite(feeVal) && feeVal >= 0 && feeVal < 1_000_000) {
      serviceFee = feeVal;
    }
  }

  // 4) Fallback currency-tagged amount while skipping balance / fee / charge / vat / commission / reward
  if (transferred === null) {
    const curRe = /(?:(?:etb|birr|br\.?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)|([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:etb|birr|br\.?))/gi;
    let m;
    while ((m = curRe.exec(flat)) !== null) {
      const rawNum = m[1] || m[2];
      const ctx = flat.slice(Math.max(0, m.index - 32), m.index).toLowerCase();
      if (/(balance|fee|charge|vat|stamp|commission|discount|cashback|reward|limit|bonus|total\s+paid)/.test(ctx)) {
        continue;
      }
      const val = parseNumberStrict(rawNum);
      if (val !== null) {
        transferred = val;
        break;
      }
    }
  }

  // Cross-check: if both explicit transferred & totalPaid exist, totalPaid cannot be smaller than transferred,
  // nor wildly larger than plausible bank fees (plus VAT on fee).
  if (transferred !== null && totalPaid !== null) {
    if (totalPaid + 0.01 < transferred) {
      return { ok: false, amount: null };
    }
    if (serviceFee !== null) {
      if (totalPaid + 0.5 < transferred + serviceFee) {
        return { ok: false, amount: null };
      }
      const maxWithVat = transferred + serviceFee * 1.25 + 10;
      if (totalPaid > maxWithVat) {
        return { ok: false, amount: null };
      }
    } else {
      const maxPlausibleTotal = transferred * 1.15 + 50;
      if (totalPaid > maxPlausibleTotal) {
        return { ok: false, amount: null };
      }
    }
  }

  if (transferred === null) {
    return { ok: false, amount: null };
  }

  return { ok: true, amount: Math.round(transferred) };
}

function isValidRefToken(token) {
  const t = String(token || '').toUpperCase().replace(/[^A-Z0-9\-_]/g, '');
  if (t.length < 6 || t.length > 32) return false;
  if (DUMMY_REF_WORDS.has(t)) return false;
  if (!/\d{2}/.test(t.replace(/[^0-9]/g, ''))) return false; // Must have >= 2 digits
  if (/^(.)\1+$/.test(t)) return false; // Reject AAAAAAAA / 11111111
  if (/^(012345|123456|234567|987654|654321)/.test(t)) return false; // Reject sequential fake IDs
  if (/^(?:TEST|FAKE|DEMO|MOCK)\d*/i.test(t)) return false;
  if (/^(?:09|07|2519|2517)\d{8}$/.test(t)) return false; // Reject raw Ethiopian phone numbers
  if (/^20[12]\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/.test(t)) return false; // Reject plain YYYYMMDD dates
  return true;
}

function extractTxRef(text, urlRefIds) {
  const flat = text.replace(/\s+/g, ' ');
  const labeledPatterns = [
    /(?:transaction\s*(?:number|no\.?|id)|txn\s*(?:id|no\.?)|invoice\s*(?:no\.?|number)|ref(?:erence)?\s*(?:no\.?|number|id)|receipt\s*(?:no\.?|number|id)|ft\s*(?:no\.?|number|id))\s*(?:is|:|#|-)?\s*([A-Z0-9][A-Z0-9\-_]{5,30})/i,
  ];
  for (const re of labeledPatterns) {
    const m = flat.match(re);
    if (m?.[1] && isValidRefToken(m[1])) {
      return m[1].toUpperCase();
    }
  }

  // Known Ethiopian bank / mobile-money transaction ID prefixes
  const prefixPatterns = [
    /\b(FT\d{2}[A-Z0-9]{6,14})\b/i,
    /\b(CG[A-Z0-9]{6,14})\b/i,
    /\b(CI[A-Z0-9]{6,14})\b/i,
    /\b(DC[A-Z0-9]{6,14})\b/i,
    /\b(DD[A-Z0-9]{6,14})\b/i,
    /\b(DA[A-Z0-9]{6,14})\b/i,
    /\b(TT\d{4}[A-Z0-9]{4,14})\b/i,
    /\b(TXN[A-Z0-9]{5,18})\b/i,
    /\b(MP[A-Z0-9]{6,16})\b/i,
    /\b(AW[A-Z0-9]{6,16})\b/i,
    /\b(BOA[A-Z0-9]{6,16})\b/i,
    /\b(CH[A-Z0-9]{6,16})\b/i,
  ];
  for (const re of prefixPatterns) {
    const m = flat.match(re);
    if (m?.[1] && isValidRefToken(m[1])) {
      return m[1].toUpperCase();
    }
  }

  // Official receipt URL ref ID fallback
  for (const id of urlRefIds) {
    if (isValidRefToken(id)) return id;
  }

  return null;
}

function validateDates(text) {
  const nowMs = Date.now();
  const maxFutureMs = nowMs + 2 * 86_400_000; // +2 days grace for timezone differences
  const maxPastMs = nowMs - 90 * 86_400_000; // 90-day freshness window
  const ethiopianYearNow = new Date(nowMs).getUTCFullYear() - 8; // approx E.C. year (2018-2019 in Dec 2026)

  const checkYMD = (year, month, day) => {
    if (month < 1 || month > 12 || day < 1 || day > 31) return 'invalid';
    // Accept valid Ethiopian Calendar year (e.g. 2018/2019 E.C.) without treating it as 2019 G.C.
    if (year >= ethiopianYearNow - 1 && year <= ethiopianYearNow + 1) {
      return month <= 13 && day <= 30 ? 'ok' : 'invalid';
    }
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (
      dt.getUTCFullYear() !== year ||
      dt.getUTCMonth() !== month - 1 ||
      dt.getUTCDate() !== day
    ) {
      return 'invalid';
    }
    const ts = dt.getTime();
    if (ts > maxFutureMs || ts < maxPastMs) return 'out_of_range';
    return 'ok';
  };

  let foundAnyDate = false;

  // YYYY-MM-DD or YYYY/MM/DD
  for (const m of text.matchAll(/\b(20\d{2})[/\-](0?[1-9]|1[0-3])[/\-](0?[1-9]|[12]\d|3[01])\b/g)) {
    foundAnyDate = true;
    if (checkYMD(Number(m[1]), Number(m[2]), Number(m[3])) !== 'ok') {
      return { ok: false, foundAnyDate: true };
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  for (const m of text.matchAll(/\b(0?[1-9]|[12]\d|3[01])[/\-](0?[1-9]|1[0-3])[/\-](20\d{2})\b/g)) {
    foundAnyDate = true;
    if (checkYMD(Number(m[3]), Number(m[2]), Number(m[1])) !== 'ok') {
      return { ok: false, foundAnyDate: true };
    }
  }

  // DD Mon YYYY (e.g. 26 Dec 2026)
  for (const m of text.matchAll(/\b(0?[1-9]|[12]\d|3[01])\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*,?\s*(20\d{2})\b/gi)) {
    const mon = MONTH_MAP[m[2].toLowerCase()];
    if (!mon) continue;
    foundAnyDate = true;
    if (checkYMD(Number(m[3]), mon, Number(m[1])) !== 'ok') {
      return { ok: false, foundAnyDate: true };
    }
  }

  // Mon DD, YYYY (e.g. Dec 26, 2026)
  for (const m of text.matchAll(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(0?[1-9]|[12]\d|3[01])\s*,?\s*(20\d{2})\b/gi)) {
    const mon = MONTH_MAP[m[1].toLowerCase()];
    if (!mon) continue;
    foundAnyDate = true;
    if (checkYMD(Number(m[3]), mon, Number(m[2])) !== 'ok') {
      return { ok: false, foundAnyDate: true };
    }
  }

  return { ok: true, foundAnyDate };
}

function normalizePhoneVariants(digits) {
  const set = new Set([digits]);
  if (digits.startsWith('09') && digits.length === 10) {
    set.add(`251${digits.slice(1)}`);
  } else if (digits.startsWith('2519') && digits.length === 12) {
    set.add(`0${digits.slice(3)}`);
  } else if (digits.startsWith('07') && digits.length === 10) {
    set.add(`251${digits.slice(1)}`);
  } else if (digits.startsWith('2517') && digits.length === 12) {
    set.add(`0${digits.slice(3)}`);
  }
  return Array.from(set);
}

function matchesAccountNumber(text, accountNumber) {
  const storedDigits = String(accountNumber || '').replace(/\D/g, '');
  if (storedDigits.length < 4) return false;

  const textCompactDigits = text.replace(/[\s\-()]/g, '');
  const variants = normalizePhoneVariants(storedDigits);

  // 1) Full account number or Ethiopian phone variant appears directly
  for (const v of variants) {
    if (textCompactDigits.includes(v)) return true;
  }

  // 2) Masked pattern match: e.g. 1000****6789, 2519XXXX5678, ****6789
  const last4 = storedDigits.slice(-4);
  const last6 = storedDigits.length >= 6 ? storedDigits.slice(-6) : null;
  if (last6 && textCompactDigits.includes(last6)) return true;

  const maskedRe = new RegExp(`(?:[\\d]{2,4}[*xX•·.]{2,10}|[*xX•·.]{3,10})\\s*${last4}\\b`);
  if (maskedRe.test(text)) return true;

  // 3) Last 4 digits paired right after an explicit recipient/account cue
  const cueRe = new RegExp(`(?:to|account|acc|acct|a\\/c|credited\\s+party|beneficiary|receiver|phone)\\D{0,24}${last4}\\b`, 'i');
  if (cueRe.test(text)) return true;

  return false;
}

function normalizeNameText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesAccountName(text, accountName) {
  const isIncoming = /\byou\s+have\s+received\b|\bcredited\s+to\s+your\b/i.test(text);
  // Strip "Dear <sender>" greeting on outgoing receipts so sender can't impersonate campaign name
  const searchSpace = isIncoming
    ? text
    : text.replace(/^\s*dear\s+[^\n,.!?]{2,50}[,.!?]?/i, ' ');

  const normText = ` ${normalizeNameText(searchSpace)} `;
  const rawTokens = normalizeNameText(accountName)
    .split(' ')
    .filter((tok) => tok.length >= 3 && !COMMON_STOP_WORDS.has(tok));

  if (rawTokens.length === 0) return false;

  const matched = rawTokens.filter((tok) => normText.includes(` ${tok} `));

  if (rawTokens.length === 1) {
    return matched.length === 1;
  }
  // Full 2+ token name match (or first+last)
  if (matched.length >= 2) return true;

  // Single strong first-name match right after explicit recipient marker
  const first = rawTokens[0];
  if (first.length >= 4) {
    const recipientCue = new RegExp(`(?:\\bto\\b|credited\\s+party(?:\\s+name)?|beneficiary|receiver|payee)\\s*[:\\-]?\\s*(?:mr\\.?|ms\\.?|dr\\.?|ato|w\\/ro)?\\s*${first}\\b`, 'iu');
    if (recipientCue.test(searchSpace)) return true;
  }

  return false;
}

function bankMatchesText(text, bankName) {
  const tokens = normalizeNameText(bankName)
    .split(' ')
    .filter((tok) => tok.length >= 3 && !BANK_STOP_WORDS.has(tok));
  if (tokens.length === 0) return false;
  const norm = ` ${normalizeNameText(text)} `;
  return tokens.some((tok) => norm.includes(` ${tok} `));
}

function matchesCampaignRecipient(text, accounts) {
  if (!Array.isArray(accounts) || accounts.length === 0) return false;

  for (const acc of accounts) {
    const numOk = matchesAccountNumber(text, acc.accountNumber);
    const nameOk = matchesAccountName(text, acc.accountName);
    if (numOk || nameOk) {
      return true;
    }
    // Note: if bank name alone appears without matching name/number, DO NOT pass!
    void bankMatchesText;
  }
  return false;
}

export async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Runs all silent verification layers strictly on the server.
 * Returns { ok: true, amount, txRef, provider, contentHash, rawExcerpt }
 * or { ok: false } without ever leaking which check failed.
 */
export async function verifyTransaction({ rawText, source, accounts }) {
  // Layer 1: Raw input integrity & minimum entropy
  if (typeof rawText !== 'string') return { ok: false };
  const text = sanitizeText(rawText, source);
  if (text.length < 30 || text.length > 8000) return { ok: false };

  const words = text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  const uniqueWords = new Set(words.map((w) => w.toLowerCase()));
  if (words.length < 6 || uniqueWords.size < 5) return { ok: false };
  if (!/[\p{L}]/u.test(text) || !/\d/.test(text)) return { ok: false };

  // Layer 2: Negative / non-payment / failed / OTP / fake text blocker
  if (NEGATIVE_PATTERNS.some((re) => re.test(text))) return { ok: false };

  // Layer 3: Official Ethiopian bank / mobile-money provider recognition
  const provider = detectProvider(text);
  if (!provider) return { ok: false };

  // Layer 4: Official receipt URL integrity & anti-phishing host check
  const urlCheck = checkOfficialUrls(text);
  if (!urlCheck.ok) return { ok: false };

  // Layer 5: Structural receipt authenticity signals (must hit >= 2 layers, >= 3 if date missing on SMS)
  const hasAction = ACTION_PATTERNS.some((re) => re.test(text));
  const hasConfirmation = CONFIRMATION_PATTERNS.some((re) => re.test(text));
  const hasDetails = DETAIL_LINE_PATTERNS.some((re) => re.test(text));
  const signalScore =
    (hasAction ? 1 : 0) +
    (hasConfirmation ? 1 : 0) +
    (hasDetails ? 1 : 0) +
    (urlCheck.hasOfficialUrl ? 1 : 0);

  if (!hasAction || signalScore < 2) return { ok: false };

  // Layer 6: Strict amount extraction & anti-tamper cross-consistency (transferred vs total paid)
  const amountCheck = extractAmounts(text);
  if (!amountCheck.ok || !amountCheck.amount) return { ok: false };

  // Layer 7: Genuine transaction reference ID (no synthetic fallback allowed)
  const txRef = extractTxRef(text, urlCheck.urlRefIds);
  if (!txRef) return { ok: false };

  // Layer 8: URL receipt ID <-> text Transaction Ref cross-consistency check
  if (urlCheck.urlRefIds.length > 0) {
    const matchesAnyUrlId = urlCheck.urlRefIds.some(
      (id) => id === txRef || id.startsWith(txRef) || txRef.startsWith(id)
    );
    if (!matchesAnyUrlId) return { ok: false };
  }

  // Layer 9: Date calendar validity & freshness window (not future, not > 90 days old, E.C. aware)
  const dateCheck = validateDates(text);
  if (!dateCheck.ok) return { ok: false };
  if (source === 'sms' && !dateCheck.foundAnyDate && signalScore < 3) {
    return { ok: false };
  }

  // Layer 10: Recipient verification against campaign's saved bank accounts
  if (!matchesCampaignRecipient(text, accounts)) {
    return { ok: false };
  }

  // Canonical content hash for Layer 11 (duplicate replay detection)
  const canonical = normalizeNameText(text);
  const contentHash = await sha256Hex(`${amountCheck.amount}|${canonical}`);

  return {
    ok: true,
    amount: amountCheck.amount,
    txRef,
    provider,
    contentHash,
    rawExcerpt: text.replace(/\s+/g, ' ').slice(0, 220),
  };
}
