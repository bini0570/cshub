export type Language = 'en' | 'am';
export type ThemePreference = 'system' | 'dark' | 'light';

export interface BankAccount {
  bankId?: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
}

export interface CampaignConfig {
  targetAmount: number;
  minDonation: number;
  maxDonation: number;
  accounts: BankAccount[];
  currency: string;
  photoUrl?: string | null;
}

export interface TierGroup {
  amount: number;
  donors: number;
  revenue: number;
}

export interface LiveTierRow {
  key: string;
  amount: number | null; // null for "Other"
  isOther: boolean;
  donors: number;
  revenue: number;
}
