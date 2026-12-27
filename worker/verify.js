/**
 * Server-side silent transaction verification engine.
 * All validation rules live strictly in the Worker — never exposed in the client bundle or error responses.
 */

const PROVIDERS = [
  { name: 'Telebirr', patterns: [/\btelebirr\b/i, /\bethio\s*telecom\b/i, /ethiotelecom\.et/i, /ቴሌብር/u, /ኢትዮ\s*ቴሌኮም/u] },
  { name: 'CBE Birr', patterns: [/\bcbe\s*birr\b/i, /\bcbebirr\b/i, /cbebirr\.com\.et/i] },
  { name: 'CBE', patterns: [/commercial\s+bank\s+of\s+ethiopia/i, /\bcbe\b/i, /apps\.cbe\.com\.et/i, /transactioninfo\.cbe\.gov\.et/i, /\bcbe\.(?:com|gov)\.et\b/i, /ንግድ\s*ባንክ/u] },
  { name: 'Awash', patterns: [/\bawash\s*(?:bank|birr|pay|international)?\b/i, /awashbank\.com/i, /አዋሽ\s*(?:ባንክ|ብር)?/u] },
  { name: 'Abyssinia', patterns: [/bank\s+of\s+abyssinia/i, /\babyssinia\b/i, /\bboa\b/i, /bankofabyssinia\.com/i, /አቢሲኒያ/u] },
  { name: 'Dashen', patterns: [/\bdashen\s*(?:bank|superapp)?\b/i, /\bamole\b/i, /dashenbanksc\.com/i, /dashensuperapp\.com/i, /ዳሽን\s*ባንክ/u] },
  { name: 'M-Pesa', patterns: [/\bm-?pesa\b/i, /\bsafaricom\b/i, /mpesa\.et/i, /safaricom\.et/i, /ኤም-?ፔሳ/u] },
  { name: 'Zemen', patterns: [/\bzemen\s*(?:bank)?\b/i, /ዘመን\s*ባንክ/u] },
  { name: 'Coopbank', patterns: [/cooperative\s+bank\s+of\s+oromia/i, /\bcoopbank\b/i, /\bcoop\s*bank\b/i, /\bcbo\b/i, /\bebirr\b/i, /coopbankoromia\.com\.et/i] },
  { name: 'Hibret', patterns: [/\bhibret\s*(?:bank)?\b/i, /\bunited\s+bank\b/i, /ህብረት\s*ባንክ/u] },
  { name: 'Wegagen', patterns: [/\bwegagen\b/i, /wegagenbanksc\.com/i, /ወጋገን/u] },
  { name: 'Nib', patterns: [/\bnib\s*(?:international|bank)\b/i, /ንብ\s*(?:ኢንተርናሽናል|ባንክ)/u] },
  { name: 'Abay', patterns: [/\babay\s*bank\b/i, /abaymobile\.com/i, /አባይ\s*ባንክ/u] },
  { name: 'Bunna', patterns: [/\bbunna\s*bank\b/i, /ቡና\s*ባንክ/u] },
  { name: 'Oromia Bank', patterns: [/\boromia\s*(?:international\s*)?bank\b/i, /\boib\b/i] },
  { name: 'Amhara Bank', patterns: [/\bamhara\s*bank\b/i, /amharabank\.com/i, /አማራ\s*ባንክ/u] },
  { name: 'Enat', patterns: [/\benat\s*bank\b/i, /እናት\s*ባንክ/u] },
  { name: 'Berhan', patterns: [/\bb[ei]rhan\s*(?:international\s*)?bank\b/i, /ብርሃን\s*ባንክ/u] },
  { name: 'Lion', patterns: [/\blion\s*(?:international\s*)?bank\b/i, /\banbessa\s*bank\b/i, /አንበሳ\s*ባንክ/u] },
  { name: 'Siinqee', patterns: [/\bsi+nqee\b/i, /siinqeebank\.com/i, /ሲንቄ/u] },
  { name: 'Hijra', patterns: [/\bhijra\s*bank\b/i] },
  { name: 'ZamZam', patterns: [/\bzamzam\b/i] },
  { name: 'Ahadu', patterns: [/\bahadu\s*bank\b/i] },
  { name: 'Tsehay', patterns: [/\btsehay\s*bank\b/i] },
  { name: 'Gadaa', patterns: [/\bgadaa?\s*bank\b/i] },
  { name: 'Rammis', patterns: [/\brammis\s*bank\b/i] },
  { name: 'Global Bank', patterns: [/\bglobal\s+bank\s+ethiopia\b/i] },
  { name: 'Shabelle', patterns: [/\bshabelle\s*bank\b/i] },
  { name: 'Tsedey', patterns: [/\btsedey\s*bank\b/i] },
  { name: 'Siket', patterns: [/\bsiket\s*bank\b/i] },
  { name: 'Yaya', patterns: [/\byaya\s*wallet\b/i] },
  { name: 'HelloCash', patterns: [/\bhello\s*cash\b/i] },
  { name: 'Kacha', patterns: [/\bkacha\b/i] },
  { name: 'Chapa', patterns: [/\bchapa\b/i] },
  { name: 'SantimPay', patterns: [/\bsantim\s*pay\b/i] },
  { name: 'ArifPay', patterns: [/\barif\s*pay\b/i] },
];

const OFFICIAL_RECEIPT_HOSTS = [
  'transactioninfo.ethiotelecom.et',
  'receipt.ethiotelecom.et',
  'apps.cbe.com.et',
  'mbreciept.cbe.com.et',
  'mbreceipt.cbe.com.et',
  'mb.cbe.com.et',
  'cbepay1.cbe.com.et',
  'transactioninfo.cbe.gov.et',
  'cbebirr.com.et',
  'cs.bankofabyssinia.com',
  'awashpay.awashbank.com',
  'receipts.dashenbanksc.com',
  'receipt.dashensuperapp.com',
  'api.dashensuperapp.com',
  'share.zemenbank.com',
  'transinfo.wegagenbanksc.com.et',
  'receipts.siinqeebank.com',
  'receipt.ebirr.com',
  'abaymobile.com.et',
  'receipt.amharabank.com.et',
  'transaction.amharabank.com.et',
  'm-pesabusiness.safaricom.et',
  'checkout.chapa.co',
  'receipt.chapa.co',
];

const PHISHING_HOST_RE =
  /(tele-?b[i1l]rr|eth[i1l]otelecom|cbe[-.]|cbepay|cbebirr|awash[-.]|awashbank|abyssinia[-.]|abyssiniabank|boa[-.]|dashen[-.]|dashenbank|dashensuperapp|m-?pesa|zemen[-.]|coopbank|wegagen|siinqee|ebirr|abaymobile|amharabank|chapa[-.]|xn--)/i;

// Core unconditional rejection phrases (failed / reversed / OTP / fake / test)
const NEGATIVE_PATTERNS = [
  /\bfailed\b/i,
  /\bunsuccessful\b/i,
  /\bdeclined\b/i,
  /\bcancel(?:led|ed|lation)\b/i,
  /\brevers(?:ed|al|e|ing)\b/i,
  /\brevert(?:ed|ing)?\b/i,
  /\brefund(?:ed|s|ing)?\b/i,
  /\bstatus\s*[:-]?\s*(?:pending|processing|failed|cancelled|reversed|void)\b/i,
  /\btransaction\s+(?:is\s+)?(?:pending|processing|failed|cancelled|reversed|scheduled)\b/i,
  /\bscheduled\s+(?:transfer|payment|transaction)\b/i,
  /\binsufficient\b/i,
  /\bnot\s+completed\b/i,
  /\bcould\s+not\b/i,
  /\bunable\s+to\b/i,
  /\brejected\b/i,
  /\bexpired\b/i,
  /\bvoid(?:ed)?\s+(?:transaction|receipt|payment)?\b/i,
  /\binvalid\b/i,
  /\bbounced\b/i,
  /\bchargeback\b/i,
  /\bnot\s+successful\b/i,
  /\bpayment\s+request\b/i,
  /\brequest(?:ed)?\s+money\b/i,
  /\bbill\s+reminder\b/i,
  /\byou\s+(?:have\s+)?(?:bought|purchased|recharged)\s+(?:etb|birr)?\s*[\d.,]*\s*(?:airtime|package|bundle)\b/i,
  /\b(?:data|voice|sms)\s+bundle\b/i,
  /\botp\b/i,
  /\bverification\s+code\b/i,
  /\bone[\s-]+time\s+(?:password|pin|code)\b/i,
  /\b(?:your\s+)?(?:pin|passcode|2fa)\s+(?:is|code)\b/i,
  /\bdo\s+not\s+share\s+(?:your\s+)?(?:otp|pin|code|password)\b/i,
  /\bloan\s+reminder\b/i,
  /\b(?:fake|dummy|sample|template|simulated|mock|demo|draft|proforma)\b/i,
  /\btest\s+(?:sms|receipt|message|tx|transaction|payment|transfer|donation)\b/i,
  // Amharic negative / failure / OTP signals
  /አልተሳካም/u,
  /ተሰርዟል/u,
  /ተመልሷል/u,
  /በቂ\s*ቀሪ\s*ሂሳብ\s*የለም/u,
  /የማረጋገጫ\s*ኮድ/u,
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
  /\bconfirmed\./i,
  /ተላልፏል/u,
  /ልከዋል/u,
  /ከፍለዋል/u,
  /ተቀንሷል/u,
  /ተገብቷል/u,
  /ደርሶታል/u,
];

// Independent confirmation signals (no duplicate phrases from ACTION_PATTERNS)
const CONFIRMATION_PATTERNS = [
  /thank\s+you\s+for\s+(?:using|banking|choosing)/i,
  /transaction\s*(?:number|no\.?|id)/i,
  /\btxn\s*(?:id|no\.?)/i,
  /\btrx\s*(?:id|no\.?)/i,
  /\binvoice\s*(?:no\.?|number)/i,
  /\bref(?:erence)?\s*(?:no\.?|number|id)/i,
  /\breceipt\s*(?:no\.?|number|id)/i,
  /\bstatus\s*[:-]?\s*completed\b/i,
  /\bpayment\s+date\b/i,
  /\btransaction\s+date\b/i,
  /\bofficial\s+receipt\b/i,
  /የግብይት\s*ቁጥር/u,
  /የደረሰኝ\s*ቁጥር/u,
  /ስለተጠቀሙ\s*እናመሰግናለን/u,
];

// Independent receipt detail-line signals (no duplicate phrases from ACTION_PATTERNS)
const DETAIL_LINE_PATTERNS = [
  /(?:current|new|available)\s+(?:e-?money\s+|m-?pesa\s+|telebirr\s+)?(?:account\s+)?balance/i,
  /service\s+(?:fee|charge)/i,
  /transfer\s+(?:fee|charge)/i,
  /\bvat\b/i,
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
  /ቀሪ\s*ሂሳብ/u,
  /አገልግሎት\s*ክፍያ/u,
];

const COMMON_STOP_WORDS = new Set([
  'mr', 'ms', 'mrs', 'dr', 'ato', 'wro', 'w/ro', 'w/t', 'eng', 'prof', 'the', 'and', 'for', 'plc', 'ltd',
]);

const DUMMY_REF_WORDS = new Set([
  'TEST', 'FAKE', 'DUMMY', 'SAMPLE', 'EXAMPLE', 'NONE', 'NULL', 'NUMBER', 'RECEIPT',
  'TRANSACTION', 'COMPLETED', 'SUCCESS', 'AMOUNT', 'BIRR', 'ETB', 'REFERENCE', 'STATUS', 'VOID',
]);

const MONTH_MAP = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
  apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
  aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
};

const BANK_STOP_WORDS = new Set([
  'bank', 'of', 'the', 'ethiopia', 'international', 'commercial', 'cooperative', 'sc', 'birr', 'pay', 'money',
]);

const CONFUSABLE_MAP = {
  '\u0430': 'a', '\u0435': 'e', '\u043E': 'o', '\u0440': 'p', '\u0441': 'c', '\u0445': 'x', '\u0456': 'i',
  '\u0410': 'A', '\u0415': 'E', '\u041E': 'O', '\u0420': 'P', '\u0421': 'C', '\u0425': 'X', '\u0406': 'I',
};

function foldConfusables(str) {
  return str.replace(/[\u0430\u0435\u043E\u0440\u0441\u0445\u0456\u0410\u0415\u041E\u0420\u0421\u0425\u0406]/g, (ch) => CONFUSABLE_MAP[ch] || ch);
}

function sanitizeText(raw) {
  // Normalize NFKC (folds fullwidth ASCII like ｆａｉｌｅｄ -> failed), strip format/control chars except \n and \t
  let text = String(raw || '')
    .normalize('NFKC')
    .replace(/[\p{Cf}\u034F\u180E\u3164\uFE00-\uFE0F]/gu, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\r\n?/g, '\n');

  text = foldConfusables(text);

  // Mild amount OCR spacing cleanup (applied uniformly; never trust client source flag)
  text = text
    .replace(/(\d)\s*,\s*(\d{3})\b/g, '$1,$2')
    .replace(/(\d)\s*\.\s*(\d{2})\b/g, '$1.$2');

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

const CORPORATE_APEX_HOSTS = new Set([
  'dashenbanksc.com',
  'www.dashenbanksc.com',
  'coopbankoromia.com.et',
  'www.coopbankoromia.com.et',
  'mpesa.et',
  'safaricom.et',
  'www.safaricom.et',
  'cbe.com.et',
  'www.cbe.com.et',
  'ethiotelecom.et',
  'www.ethiotelecom.et',
  'bankofabyssinia.com',
  'www.bankofabyssinia.com',
  'awashbank.com',
  'www.awashbank.com',
  'zemenbank.com',
  'www.zemenbank.com',
  'wegagenbanksc.com.et',
  'www.wegagenbanksc.com.et',
  'amharabank.com.et',
  'www.amharabank.com.et',
  'siinqeebank.com',
  'www.siinqeebank.com',
]);

function checkOfficialUrls(text) {
  const urlMatches = text.match(/https?:\/\/[^\s<>"')]+/gi) || [];
  let hasOfficialUrl = false;
  const officialHosts = [];
  const urlRefs = [];

  for (const rawUrl of urlMatches) {
    let parsed;
    try {
      parsed = new URL(rawUrl.replace(/[.,;]+$/, ''));
    } catch {
      continue;
    }
    const host = parsed.hostname.toLowerCase();
    // Reject HTTP downgrade or deceptive userinfo (https://ethiotelecom.et@evil.com)
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      if (PHISHING_HOST_RE.test(host) || parsed.username) {
        return { ok: false, hasOfficialUrl: false, officialHosts: [], urlRefIds: [], urlRefs: [] };
      }
      continue;
    }

    const isOfficial = OFFICIAL_RECEIPT_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
    if (!isOfficial) {
      // Allow legitimate corporate apex marketing links passively (no score boost, no phishing false-positive)
      if (CORPORATE_APEX_HOSTS.has(host)) {
        continue;
      }
      if (PHISHING_HOST_RE.test(host)) {
        return { ok: false, hasOfficialUrl: false, officialHosts: [], urlRefIds: [], urlRefs: [] };
      }
      continue;
    }

    hasOfficialUrl = true;
    officialHosts.push(host);

    // Check specific multi-segment receipt routes BEFORE generic /receipt/ or bare root segment
    const pathMatch =
      parsed.pathname.match(/\/receipt\/generate\/([A-Z0-9_-]{8,32})\/?$/i) ||
      parsed.pathname.match(/\/generate\/([A-Z0-9_-]{8,32})\/?$/i) ||
      parsed.pathname.match(/\/info\/([A-Z0-9_-]{10,32})\/?$/i) ||
      parsed.pathname.match(/\/ft\/([A-Z0-9_-]{12,32})(?:\/pdf)?\/?$/i) ||
      parsed.pathname.match(/\/(?:coopay|wegagen|siinqee)\/([A-Z0-9_-]{8,32})\/?$/i) ||
      parsed.pathname.match(/\/receipt\/([A-Z0-9_-]{6,32})\/?$/i) ||
      parsed.pathname.match(/^\/([A-Z0-9_-]{10,32})\/?$/i);
    // Keep any digit-bearing token (even tampered ones with 000000/234567) so Layer 8 rejects mismatches;
    // ignore pure-alpha route words like /personal-banking or /transactions.
    if (pathMatch?.[1] && /\d/.test(pathMatch[1])) {
      urlRefs.push({ host, id: canonicalizeRef(pathMatch[1]) });
    }

    const wantedParams = new Set(['id', 'tid', 'ref', 'trx', 'trxno', 'txref', 'receiptid']);
    for (const [k, v] of parsed.searchParams.entries()) {
      if (wantedParams.has(k.toLowerCase()) && /^[A-Z0-9_-]{6,32}$/i.test(v) && /\d/.test(v)) {
        urlRefs.push({ host, id: canonicalizeRef(v) });
      }
    }
  }

  return {
    ok: true,
    hasOfficialUrl,
    officialHosts,
    urlRefIds: urlRefs.map((r) => r.id),
    urlRefs,
  };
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
  const cur = '(?:etb|birr|br\\.?|ብር)';

  // Guard against multi-transfer spoofing (e.g. "transferred ETB 50000 to Stranger... transferred ETB 1 to Campaign")
  const transferEvents = Array.from(
    flat.matchAll(
      new RegExp(`(?:transferred|sent|deposited|debited)\\s+(?:with\\s+|of\\s+|an\\s+amount\\s+of\\s+|amount\\s*:?\\s*)?(?:${cur}\\s*)?([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?!\\d|\\.\\d)`, 'gi')
    )
  ).map((m) => parseNumberStrict(m[1])).filter((v) => v !== null);
  if (new Set(transferEvents).size > 1) {
    return { ok: false, amount: null };
  }

  // Reject explicit non-ETB currency in labeled payment/transfer amounts
  const foreignTransferRe =
    /(?:settled\s+amount|(?:transfer|payment|donation|txn|transaction)\s+amount|transferred|sent|paid|deposited|debited|credited|received)\s*[:-]?\s*(?:with\s+|of\s+|an\s+amount\s+of\s+)?(?:(?:usd|eur|gbp|kes|sar|aed|cad)\s*[0-9]|[0-9][0-9,]*(?:\.[0-9]{1,2})?\s*(?:usd|eur|gbp|kes|sar|aed|cad)\b)/i;
  if (foreignTransferRe.test(flat)) {
    return { ok: false, amount: null };
  }

  let transferred = null;
  let totalPaid = null;
  let serviceFee = null;

  // 1) Explicit primary transfer/settled phrases requiring ETB/Birr/Br/ብር
  const primaryPatterns = [
    new RegExp(`settled\\s+amount\\s*[:\\-]?\\s*${cur}\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?!\\d|\\.\\d)`, 'i'),
    new RegExp(`settled\\s+amount\\s*[:\\-]?\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?!\\d|\\.\\d)\\s*${cur}`, 'i'),
    new RegExp(`(?:transfer|payment|donation|txn|transaction)\\s+amount\\s*[:\\-]?\\s*${cur}\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?!\\d|\\.\\d)`, 'i'),
    new RegExp(`(?:transfer|payment|donation|txn|transaction)\\s+amount\\s*[:\\-]?\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?!\\d|\\.\\d)\\s*${cur}`, 'i'),
    new RegExp(`(?:you\\s+have\\s+)?(?:transferred|sent|deposited|debited|credited|received|(?<!total\\s)(?<!total\\samount\\s)paid)\\s+(?:with\\s+|of\\s+|an\\s+amount\\s+of\\s+|amount\\s*:?\\s*)?${cur}\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?!\\d|\\.\\d)`, 'i'),
    new RegExp(`(?:you\\s+have\\s+)?(?:transferred|sent|deposited|debited|credited|received|(?<!total\\s)(?<!total\\samount\\s)paid)\\s+(?:with\\s+|of\\s+|an\\s+amount\\s+of\\s+|amount\\s*:?\\s*)?([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?!\\d|\\.\\d)\\s*${cur}`, 'i'),
    // Amharic phrasing: "500.00 ብር ... ተላልፏል / ልከዋል / ከፍለዋል"
    /([0-9][0-9,]*(?:\.[0-9]{1,2})?)(?!\d|\.\d)\s*ብር/u,
  ];
  for (let i = 0; i < primaryPatterns.length; i++) {
    const re = primaryPatterns[i];
    const m = flat.match(re);
    if (m?.[1]) {
      // For the bare Amharic "ብር" pattern (last), ensure it is not preceded by balance/fee labels
      if (i === primaryPatterns.length - 1) {
        const before = flat.slice(Math.max(0, m.index - 28), m.index);
        if (/(ቀሪ\s*ሂሳብ|አገልግሎት\s*ክፍያ|balance|fee|charge|vat)/i.test(before)) continue;
      }
      const val = parseNumberStrict(m[1]);
      if (val !== null) {
        transferred = val;
        break;
      }
    }
  }

  // 2) Extract Total Paid / Debited (anti-tamper cross-consistency check vs transferred amount)
  const totalRe = new RegExp(
    `total\\s+(?:paid|debited|amount\\s+paid|amount\\s+debited)(?:\\s+amount)?(?:\\s+is)?\\s*[:\\-]?\\s*(?:${cur}\\s*)?([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?!\\d|\\.\\d)`,
    'i'
  );
  const totalMatch = flat.match(totalRe);
  if (totalMatch?.[1]) {
    const val = parseNumberStrict(totalMatch[1]);
    if (val !== null) totalPaid = val;
  }

  // 3) Sum optional fees/charges/VAT/disaster levy
  const feeRe = new RegExp(
    `(?:service|transfer|transaction|bank)\\s+(?:fee|charge)\\s*(?:is|:|\\-)?\\s*(?:${cur}\\s*)?([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?!\\d|\\.\\d)|\\b(?:commission|vat|disaster\\s+recovery)\\s*(?:is|:|\\-|\\(\\d+%\\))?\\s*(?:${cur}\\s*)?([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?!\\d|\\.\\d)`,
    'gi'
  );
  let feeTotal = 0;
  let foundFee = false;
  let fm;
  while ((fm = feeRe.exec(flat)) !== null) {
    const feeVal = Number((fm[1] || fm[2] || '').replace(/,/g, ''));
    if (Number.isFinite(feeVal) && feeVal >= 0 && feeVal < 1_000_000) {
      feeTotal += feeVal;
      foundFee = true;
    }
  }
  if (foundFee) serviceFee = feeTotal;

  // 4) Line-aware fallback currency-tagged amount while skipping balances, fees, taxes, limits
  if (transferred === null) {
    const curRe = new RegExp(
      `(?:${cur}\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?!\\d|\\.\\d)|([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?!\\d|\\.\\d)\\s*${cur})`,
      'gi'
    );
    for (const line of text.split('\n')) {
      if (/(balance|new\s+balance|remaining|fee|charge|vat|tax|excise|stamp|commission|discount|cashback|reward|limit|bonus|total\s+paid|total\s+debited|total\s+amount|ቀሪ\s*ሂሳብ)/i.test(line)) {
        continue;
      }
      curRe.lastIndex = 0;
      const m = curRe.exec(line);
      if (m) {
        const val = parseNumberStrict(m[1] || m[2]);
        if (val !== null) {
          transferred = val;
          break;
        }
      }
    }
  }

  // Cross-check: totalPaid must reconcile with transferred + fees
  if (transferred !== null && totalPaid !== null) {
    if (totalPaid + 0.01 < transferred) {
      return { ok: false, amount: null };
    }
    if (serviceFee !== null) {
      if (totalPaid + 0.5 < transferred + serviceFee) {
        return { ok: false, amount: null };
      }
      const maxWithVat = transferred + serviceFee * 1.35 + 15;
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

function canonicalizeRef(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function isValidRefToken(token) {
  const t = canonicalizeRef(token);
  if (t.length < 6 || t.length > 32) return false;
  if (DUMMY_REF_WORDS.has(t)) return false;
  if (!/\d{2}/.test(t.replace(/[^0-9]/g, ''))) return false;
  if (/^(.)\1+$/.test(t)) return false;
  if (/^(.{2})\1{2,}$/.test(t)) return false; // Reject ABABABAB
  if (/(012345|123456|234567|987654|654321|000000)/.test(t)) return false;
  if (/^(?:TEST|FAKE|DEMO|MOCK|SAMPLE|DUMMY|VOID)\d*/i.test(t)) return false;
  if (/^(?:09|07|2519|2517)\d{8}$/.test(t)) return false;
  if (/^20[12]\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/.test(t)) return false;
  // Guard English words ending with a year or year-month (e.g. CENTRAL2026, DETAILS26, CHQ202601)
  if (/^[A-Z]{4,}20[23]\d(?:0[1-9]|1[0-2])?$/.test(t)) return false;
  return true;
}

function normalizeUrlRefForHost(rawId, host = '') {
  const id = canonicalizeRef(rawId);
  const h = host.toLowerCase();
  // Strip account suffix/prefix on URL-only tokens so text+ref and URL-only receipts share identical tx_ref & dedup hash
  if (h.includes('cbe.') && !h.includes('cbepay1')) {
    const m = id.match(/^(FT\d{2}[A-Z0-9]{6,10})\d{8}$/);
    if (m) return m[1];
  }
  if (h.includes('bankofabyssinia.')) {
    const m = id.match(/^(FT\d{2}[A-Z0-9]{6,12})\d{5}$/);
    if (m) return m[1];
  }
  if (h.includes('zemenbank.')) {
    const m = id.match(/^\d{8}(\d{3}IBET[A-Z0-9]{6,12})$/);
    if (m) return m[1];
  }
  return id;
}

function extractTxRef(text, urlRefs) {
  const flat = text.replace(/\s+/g, ' ');
  const labeledRe =
    /\b(?:transaction\s*(?:number|no\.?|id|reference)|transfer\s+reference|txn\s*(?:id|no\.?)|trx\s*(?:id|no\.?)|trans\s*(?:id|no\.?)|tx\s*ref\.?|ft\s*ref\.?|invoice\s*(?:no\.?|number)|ref(?:erence)?\.?\s*(?:no\.?|number|id)?|receipt\s*(?:no\.?|number|id)|ft\s*(?:no\.?|number|id)|የግብይት\s*ቁጥር|ማጣቀሻ\s*ቁጥር)\s*(?:is\s*:?|is|:|#|-)?\s*([A-Z0-9][A-Z0-9\-_]{5,30})/gi;
  for (const m of flat.matchAll(labeledRe)) {
    if (m?.[1] && isValidRefToken(m[1])) {
      return normalizeUrlRefForHost(m[1]);
    }
  }

  // Known 2026/2027 Ethiopian bank / mobile-money transaction ID prefixes (specific formats first)
  const prefixPatterns = [
    /\b(FT\d{2}[A-Z0-9]{8})(?=\d{8}\b)/i, // CBE URL-only {FT12}{last8}
    /\b(FT\d{2}[A-Z0-9]{6,10})(?=\d{5}\b)/i, // BoA URL-only {FT10-14}{last5}
    /\b(FT\d{2}[A-Z0-9]{6,14})\b/i,
    /\b(B\d{2}[A-Z0-9]{10,16})\b/i, // Dashen 16-char FT Ref (e.g. B22WDTI...)
    /\b(\d{3}IBET[A-Z0-9]{6,12})\b/i, // Zemen 16-char ref
    /\b((?:SLK|MP)[A-Z0-9]{6,14})\b/i, // M-Pesa Ethiopia SLK/MP refs
    /\b([T-Z][A-L][1-9A-Z][A-Z0-9]{7})\b/i, // M-Pesa 10-char code (2025-2031, days 1-9 & A-Z)
    /\b(TXN[A-Z0-9]{5,18})\b/i,
    /\b(TT\d{4}[A-Z0-9]{4,14})\b/i,
    /\b(BOA[A-Z0-9]{6,16})\b/i,
    /\b(AW\d{2}[A-Z0-9]{5,14})\b/i,
    /\b(CH\d{2}[A-Z0-9]{5,14})\b/i,
    /\b(DA\d{2}[A-Z0-9]{5,14})\b/i,
    /\b((?:DET|CHQ|DAB|DJA|DEL|ADQ|DTS|CBK|DLK|DT)[A-Z0-9]{6,12})\b/i, // Telebirr / CBE Birr
    /\b((?:CB|CE|CF|CG|CI|CJ|CK|CL|DB|DC|DD|DE|DF|DG|DH|DI|DJ|DK|DL|DS)[A-Z0-9]{6,12})\b/i,
  ];
  for (const re of prefixPatterns) {
    for (const m of flat.matchAll(new RegExp(re.source, 'gi'))) {
      if (m?.[1] && isValidRefToken(m[1])) {
        const tok = canonicalizeRef(m[1]);
        // Avoid generic English words + 2-digit suffix like DELIVER26, DETAILS26, CENTRAL26
        if (/^[A-Z]{5,}\d{2}$/.test(tok)) continue;
        return tok;
      }
    }
  }

  const refs = Array.isArray(urlRefs) ? urlRefs : [];
  for (const entry of refs) {
    const rawId = typeof entry === 'string' ? entry : entry?.id;
    const host = typeof entry === 'string' ? '' : entry?.host || '';
    if (rawId && isValidRefToken(rawId)) {
      return normalizeUrlRefForHost(rawId, host);
    }
  }

  return null;
}

// Exact Ethiopian Calendar -> Gregorian UTC ms conversion (JDN formula, offset 1723856)
function ethiopianToGregorianMs(ecYear, ecMonth, ecDay) {
  if (ecMonth < 1 || ecMonth > 13 || ecDay < 1) return null;
  const maxDay = ecMonth === 13 ? (ecYear % 4 === 3 ? 6 : 5) : 30;
  if (ecDay > maxDay) return null;
  const jdn = 1723856 + 365 + 365 * (ecYear - 1) + Math.floor(ecYear / 4) + 30 * (ecMonth - 1) + ecDay;
  // JDN -> Gregorian calendar date (Fliegel-Van Flandern)
  let l = jdn + 68569;
  const n = Math.floor((4 * l) / 146097);
  l -= Math.floor((146097 * n + 3) / 4);
  const i = Math.floor((4000 * (l + 1)) / 1461001);
  l -= Math.floor((1461 * i) / 4) - 31;
  const j = Math.floor((80 * l) / 2447);
  const day = l - Math.floor((2447 * j) / 80);
  l = Math.floor(j / 11);
  const month = j + 2 - 12 * l;
  const year = 100 * (n - 49) + i + l;
  return Date.UTC(year, month - 1, day);
}

function validateDates(text) {
  const nowMs = Date.now();
  const maxFutureMs = nowMs + 2 * 86_400_000;
  const maxPastMs = nowMs - 90 * 86_400_000;

  const checkCandidate = (year, month, day, allowEthiopian) => {
    // Exact Gregorian check
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const dt = new Date(Date.UTC(year, month - 1, day));
      if (
        dt.getUTCFullYear() === year &&
        dt.getUTCMonth() === month - 1 &&
        dt.getUTCDate() === day
      ) {
        const ts = dt.getTime();
        if (ts <= maxFutureMs && ts >= maxPastMs) {
          return { ok: true, dateKey: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` };
        }
      }
    }
    // Exact Ethiopian Calendar check (ONLY for numeric dates, never English month names)
    if (allowEthiopian && year >= 2010 && year <= 2035) {
      const ecMs = ethiopianToGregorianMs(year, month, day);
      if (ecMs !== null && ecMs <= maxFutureMs && ecMs >= maxPastMs) {
        const gDt = new Date(ecMs);
        return {
          ok: true,
          dateKey: `${gDt.getUTCFullYear()}-${String(gDt.getUTCMonth() + 1).padStart(2, '0')}-${String(gDt.getUTCDate()).padStart(2, '0')}`,
        };
      }
    }
    return { ok: false, dateKey: null };
  };

  const extractCandidates = (segment) => {
    const out = [];
    // YYYY-MM-DD or YYYY/MM/DD
    for (const m of segment.matchAll(/\b(20\d{2})[/\-.](0?[1-9]|1[0-3])[/\-.](0?[1-9]|[12]\d|3[01])\b/g)) {
      out.push(checkCandidate(Number(m[1]), Number(m[2]), Number(m[3]), true));
    }
    // DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY (or MM/DD/YYYY when second field > 12)
    for (const m of segment.matchAll(/\b(0?[1-9]|[12]\d|3[01])[/\-.](0?[1-9]|[12]\d|3[01])[/\-.](20\d{2})\b/g)) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      const yr = Number(m[3]);
      if (b > 12 && a <= 12) {
        out.push(checkCandidate(yr, a, b, true));
      } else if (b <= 13) {
        out.push(checkCandidate(yr, b, a, true));
      }
    }
    // DD/MM/YY (e.g. M-Pesa 26/12/26)
    for (const m of segment.matchAll(/\b(0?[1-9]|[12]\d|3[01])[/-](0?[1-9]|1[0-3])[/-](\d{2})\b/g)) {
      const yr = 2000 + Number(m[3]);
      out.push(checkCandidate(yr, Number(m[2]), Number(m[1]), true));
    }
    // DD Mon YYYY / DD-Mon-YYYY / DD/Mon/YYYY
    for (const m of segment.matchAll(/\b(0?[1-9]|[12]\d|3[01])[\s\-/]+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)[\s\-/,]+(20\d{2})\b/gi)) {
      const mon = MONTH_MAP[m[2].toLowerCase()];
      if (mon) out.push(checkCandidate(Number(m[3]), mon, Number(m[1]), false));
    }
    // Mon DD, YYYY
    for (const m of segment.matchAll(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)[\s-]+(0?[1-9]|[12]\d|3[01])\s*,?\s*(20\d{2})\b/gi)) {
      const mon = MONTH_MAP[m[1].toLowerCase()];
      if (mon) out.push(checkCandidate(Number(m[3]), mon, Number(m[2]), false));
    }
    return out;
  };

  // Prioritize labeled transaction/payment dates so old account-opened footers don't cause false rejections
  const labeledLines = text
    .split('\n')
    .filter((l) => /(?:payment|transaction|txn|transfer|receipt|date|on\s+\d)/i.test(l) && !/opened|created|issued\s+since|member\s+since/i.test(l));

  const labeledCandidates = labeledLines.flatMap(extractCandidates);
  if (labeledCandidates.length > 0) {
    const valid = labeledCandidates.find((c) => c.ok);
    if (valid) return { ok: true, foundAnyDate: true, dateKey: valid.dateKey };
    return { ok: false, foundAnyDate: true, dateKey: null };
  }

  const allCandidates = extractCandidates(text);
  if (allCandidates.length > 0) {
    const valid = allCandidates.find((c) => c.ok);
    if (valid) return { ok: true, foundAnyDate: true, dateKey: valid.dateKey };
    return { ok: false, foundAnyDate: true, dateKey: null };
  }

  return { ok: true, foundAnyDate: false, dateKey: null };
}

function normalizePhoneVariants(digits) {
  const set = new Set([digits]);
  if (digits.startsWith('09') && digits.length === 10) {
    set.add(`251${digits.slice(1)}`);
    set.add(digits.slice(1));
  } else if (digits.startsWith('2519') && digits.length === 12) {
    set.add(`0${digits.slice(3)}`);
    set.add(digits.slice(3));
  } else if (digits.startsWith('07') && digits.length === 10) {
    set.add(`251${digits.slice(1)}`);
    set.add(digits.slice(1));
  } else if (digits.startsWith('2517') && digits.length === 12) {
    set.add(`0${digits.slice(3)}`);
    set.add(digits.slice(3));
  } else if (/^[97]\d{8}$/.test(digits)) {
    set.add(`0${digits}`);
    set.add(`251${digits}`);
  }
  return Array.from(set);
}

function stripSenderClauses(text) {
  return text
    .replace(/^\s*(?:[a-z0-9 &/.'-]{2,26}:\s*)?dear\s+(?:mr\.?|ms\.?|mrs\.?|dr\.?|ato|w\/ro)?\s*(?:(?!\byou\s+have\b)[^\n,!?]){2,45}[,!?]?/gimu, ' ')
    .replace(/^\s*(?:[^\n:]{1,22}:\s*)?ውድ\s+(?:[^\n,!?።ለ(]){1,24}[,!?]?/gmu, ' ')
    .replace(/^\s*(?:payer(?:\s+name)?|sender(?:\s+name)?|from(?:\s+account)?)\s*[:-].*$/gimu, ' ')
    .replace(/\bfrom\s+(?:account|acc|acct|a\/c)\s*(?:no\.?|number)?\s*[:-]?\s*[0-9*xX•·.-]{4,24}/gi, ' ');
}

function matchesAccountNumber(searchText, accountNumber) {
  const storedDigits = String(accountNumber || '').replace(/\D/g, '');
  if (storedDigits.length < 4) return false;

  const textCompactDigits = searchText.replace(/[\s\-()]/g, '');
  const variants = normalizePhoneVariants(storedDigits);

  // 1) Full account number or Ethiopian phone variant appears directly
  for (const v of variants) {
    if (textCompactDigits.includes(v)) return true;
  }

  const last4 = storedDigits.slice(-4);
  const last6 = storedDigits.length >= 6 ? storedDigits.slice(-6) : null;

  // 2) Masked pattern match: e.g. 1000****6789, 2519XXXX5678, ****6789
  const maskedRe = new RegExp(`(?:\\b\\d{2,4}[*xX•·.]{2,10}|[*xX•·.]{3,10})\\s*${last4}\\b`);
  if (maskedRe.test(searchText)) return true;

  // 3) Last 6 or last 4 digits paired right after an explicit recipient/account cue (with strict word boundary)
  const tailPattern = last6 ? `(?:${last6}|${last4})` : last4;
  const cueRe = new RegExp(
    `(?<!from\\s)(?:\\bto\\b|\\baccount\\b|\\bacc\\b|\\bacct\\b|\\ba\\/c\\b|\\bcredited\\s+party\\b|\\bbeneficiary\\b|\\breceiver\\b|\\bphone\\b)[^\\n\\d]{0,24}(?:\\b|\\*)${tailPattern}\\b`,
    'i'
  );
  if (cueRe.test(searchText)) return true;

  return false;
}

function normalizeNameText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesAccountName(searchSpace, accountName) {
  const normText = ` ${normalizeNameText(searchSpace)} `;
  const rawTokens = normalizeNameText(accountName)
    .split(' ')
    .filter((tok) => tok.length >= 3 && !COMMON_STOP_WORDS.has(tok));

  if (rawTokens.length === 0) return false;
  const matched = rawTokens.filter((tok) => normText.includes(` ${tok} `));

  if (rawTokens.length === 1) {
    const solo = rawTokens[0];
    if (matched.length !== 1 || solo.length < 4) return false;
    const soloCue = new RegExp(
      `(?:(?:^|[\\s,:])(?:to|credited\\s+party(?:\\s+name)?|beneficiary|receiver|payee|ለ)\\s*[:-]?\\s*)${solo}(?=$|[\\s,.;:!?()])`,
      'iu'
    );
    return soloCue.test(searchSpace);
  }

  // Require at least 2 matching tokens for multi-token names (prevents common first-name spoofing)
  return matched.length >= 2;
}

function nameAppearsInRecipientClause(searchSpace, accountName) {
  const rawTokens = normalizeNameText(accountName)
    .split(' ')
    .filter((tok) => tok.length >= 3 && !COMMON_STOP_WORDS.has(tok));
  if (rawTokens.length === 0) return false;
  const cueMatches = searchSpace.matchAll(
    /(?:(?<=^|[\s,:])(?:to|credited\s+party(?:\s+name)?|beneficiary(?:\s+name)?|receiver(?:\s+name)?|payee|ለ)\s*[:-]?\s*)([^\n.;!?]{1,64})/giu
  );
  for (const m of cueMatches) {
    const clause = ` ${normalizeNameText(m[1])} `;
    const hits = rawTokens.filter((tok) => clause.includes(` ${tok} `));
    if (rawTokens.length === 1 ? hits.length >= 1 : hits.length >= 2) {
      return true;
    }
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
  const searchSpace = stripSenderClauses(text);

  for (const acc of accounts) {
    const numOk = matchesAccountNumber(searchSpace, acc.accountNumber);
    if (numOk) return true;

    const nameOk = matchesAccountName(searchSpace, acc.accountName);
    if (nameOk) {
      if (nameAppearsInRecipientClause(searchSpace, acc.accountName)) return true;
      if (bankMatchesText(text, acc.bankName)) return true;
    }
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
 * Returns { ok: true, amount, txRef, provider, contentHash }
 * or { ok: false } without ever leaking which check failed.
 */
export async function verifyTransaction({ rawText, accounts }) {
  // Layer 1: Raw input integrity & minimum entropy
  if (typeof rawText !== 'string') return { ok: false };
  const text = sanitizeText(rawText);
  if (text.length < 30 || text.length > 8000) return { ok: false };

  const words = text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  const uniqueWords = new Set(words.map((w) => w.toLowerCase()));
  if (words.length < 6 || uniqueWords.size < 5) return { ok: false };
  if (!/[\p{L}]/u.test(text) || !/\d/.test(text)) return { ok: false };

  // Layer 2: Negative / non-payment / failed / OTP / fake text blocker
  // Strip generic trailing security disclaimers ("Do not share your OTP with anyone") so real bank receipts aren't falsely blocked,
  // while still rejecting actual OTP SMS ("Your OTP is 482910").
  const negCheckText = text.replace(/\b(?:do\s+not|never)\s+share\s+(?:your\s+)?(?:otp|pin|code|password)(?:\s+with\s+anyone)?\.?/gi, ' ');
  if (NEGATIVE_PATTERNS.some((re) => re.test(negCheckText))) return { ok: false };

  // Layer 3: Official Ethiopian bank / mobile-money provider recognition
  const provider = detectProvider(text);
  if (!provider) return { ok: false };

  // Layer 4: Official receipt URL integrity & anti-phishing host check
  const urlCheck = checkOfficialUrls(text);
  if (!urlCheck.ok) return { ok: false };

  // Layer 5: Structural receipt authenticity signals (deduplicated independent categories)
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

  // Layer 7: Genuine canonical transaction reference ID (no synthetic fallback)
  const txRef = extractTxRef(text, urlCheck.urlRefs);
  if (!txRef) return { ok: false };

  // Layer 8: Strict host-paired URL receipt ID <-> text Transaction Ref cross-consistency check
  if (urlCheck.urlRefs.length > 0) {
    const matchesAnyUrlId = urlCheck.urlRefs.some(({ host, id }) => {
      if (id === txRef) return true;
      const isCbe = host.includes('cbe.') && !host.includes('cbepay1');
      const isBoa = host.includes('bankofabyssinia.');
      const isZemen = host.includes('zemenbank.');
      const isWegagen = host.includes('wegagenbank');
      const isAbay = host.includes('abaymobile.');

      // CBE: apps.cbe.com.et/?id={FT}{last8} or mbreciept.cbe.com.et/{FT}-{last8} (payer OR payee last 8 digits)
      if (isCbe && id.startsWith(txRef) && /^\d{8}$/.test(id.slice(txRef.length))) {
        return true;
      }
      // BoA: cs.bankofabyssinia.com/slip/?trx={FT}{last5}
      if (isBoa && id.startsWith(txRef) && /^\d{5}$/.test(id.slice(txRef.length))) {
        return true;
      }
      // Zemen: share.zemenbank.com/ft/{payerLast8}{ref16}
      if (isZemen && id.endsWith(txRef) && /^\d{8}$/.test(id.slice(0, id.length - txRef.length))) {
        return true;
      }
      // Wegagen: ref prefix inside extended share id
      if (isWegagen && id.startsWith(txRef) && id.length - txRef.length >= 4 && id.length - txRef.length <= 16) {
        return true;
      }
      // Abay: ref prefix inside extended share token
      if (isAbay && id.startsWith(txRef) && id.length - txRef.length >= 4 && id.length - txRef.length <= 16) {
        return true;
      }
      return false;
    });
    if (!matchesAnyUrlId) return { ok: false };
  }

  // Layer 9: Exact G.C. + E.C. date validity & 90-day freshness window (consistent regardless of client source)
  const dateCheck = validateDates(text);
  if (!dateCheck.ok) return { ok: false };
  if (!dateCheck.foundAnyDate && signalScore < 3) {
    return { ok: false };
  }

  // Layer 10: Recipient verification against campaign's saved bank accounts
  if (!matchesCampaignRecipient(text, accounts)) {
    return { ok: false };
  }

  // Layer 11 key: Structured canonical fingerprint (immune to whitespace, punctuation, trailing text)
  const contentHash = await sha256Hex(
    `${provider}|${txRef}|${amountCheck.amount}|${dateCheck.dateKey ?? 'nodate'}`
  );

  return {
    ok: true,
    amount: amountCheck.amount,
    txRef,
    provider,
    contentHash,
  };
}
