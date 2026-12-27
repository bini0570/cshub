export interface EthiopianBank {
  id: string;
  name: string;
  shortName: string;
  logo: string;
  accountHint: string;
}

export const TOP_ETHIOPIAN_BANKS: readonly EthiopianBank[] = [
  {
    id: 'telebirr',
    name: 'Telebirr',
    shortName: 'Telebirr',
    logo: '/banks/telebirr.png',
    accountHint: '09XXXXXXXX',
  },
  {
    id: 'cbe',
    name: 'Commercial Bank of Ethiopia',
    shortName: 'CBE',
    logo: '/banks/cbe.png',
    accountHint: '1000XXXXXXXXX',
  },
  {
    id: 'boa',
    name: 'Bank of Abyssinia',
    shortName: 'Abyssinia',
    logo: '/banks/boa.svg',
    accountHint: 'XXXXXXXXX',
  },
  {
    id: 'awash',
    name: 'Awash Bank',
    shortName: 'Awash',
    logo: '/banks/awash.svg',
    accountHint: '013XXXXXXXXXX',
  },
  {
    id: 'dashen',
    name: 'Dashen Bank',
    shortName: 'Dashen',
    logo: '/banks/dashen.svg',
    accountHint: '5XXXXXXXXXXXX',
  },
  {
    id: 'coopbank',
    name: 'Cooperative Bank of Oromia',
    shortName: 'Coopbank',
    logo: '/banks/coopbank.svg',
    accountHint: '100XXXXXXXXXX',
  },
  {
    id: 'zemen',
    name: 'Zemen Bank',
    shortName: 'Zemen',
    logo: '/banks/zemen.svg',
    accountHint: '103XXXXXXXXXX',
  },
  {
    id: 'wegagen',
    name: 'Wegagen Bank',
    shortName: 'Wegagen',
    logo: '/banks/wegagen.svg',
    accountHint: '0XXXXXXXXXXXX',
  },
  {
    id: 'nib',
    name: 'Nib International Bank',
    shortName: 'Nib',
    logo: '/banks/nib.svg',
    accountHint: '700XXXXXXXXXX',
  },
  {
    id: 'abay',
    name: 'Abay Bank',
    shortName: 'Abay',
    logo: '/banks/abay.svg',
    accountHint: 'XXXXXXXXXXXXX',
  },
] as const;

export function getBankById(id?: string): EthiopianBank | undefined {
  if (!id) return undefined;
  return TOP_ETHIOPIAN_BANKS.find((b) => b.id === id);
}

/** Matches either explicit bankId or legacy free-text bankName to its official logo */
export function resolveBank(bankId?: string, bankName?: string): EthiopianBank | undefined {
  const byId = getBankById(bankId);
  if (byId) return byId;

  const q = String(bankName || '').trim().toLowerCase();
  if (!q) return undefined;
  if (q.includes('telebirr') || q.includes('ethio telecom') || q.includes('ethiotelecom')) return getBankById('telebirr');
  if (q.includes('cbe') || q.includes('commercial bank')) return getBankById('cbe');
  if (q.includes('abyssinia') || q === 'boa') return getBankById('boa');
  if (q.includes('awash')) return getBankById('awash');
  if (q.includes('dashen') || q.includes('amole')) return getBankById('dashen');
  if (q.includes('coop') || q.includes('cooperative bank') || q.includes('cbo') || q.includes('ebirr')) return getBankById('coopbank');
  if (q.includes('zemen')) return getBankById('zemen');
  if (q.includes('wegagen')) return getBankById('wegagen');
  if (q.includes('nib')) return getBankById('nib');
  if (q.includes('abay')) return getBankById('abay');
  return undefined;
}
