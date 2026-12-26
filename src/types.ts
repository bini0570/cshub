export type Language = 'en' | 'am';
export type ThemePreference = 'system' | 'dark' | 'light';

export interface BankAccount {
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
}

export interface VerifiedDonation {
  id: string | number;
  txRef: string;
  amount: number;
  provider: string;
  source: 'sms' | 'image' | 'pdf';
  createdAt: string;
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
