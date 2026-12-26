import type { LiveTierRow, TierGroup, VerifiedDonation } from '../types';

export const MIN_DONATION = 50;
export const MAX_DONATION = 2000;
export const FIXED_TIERS = [50, 100, 200, 300, 400, 500, 700, 1000, 1500, 2000] as const;

const TIER_SET = new Set<number>(FIXED_TIERS);

/**
 * Builds the 11 live donation rows (50..2,000 + Other).
 * Starts at all zeros when no donations exist yet.
 * Any verified donation matching a listed tier adds to that tier;
 * any other amount (e.g. 150, 250, 3500) adds to "Other".
 */
export function buildLiveTierRows(groups: TierGroup[]): {
  rows: LiveTierRow[];
  totalDonors: number;
  totalRevenue: number;
} {
  const byAmount = new Map<number, { donors: number; revenue: number }>();
  for (const amt of FIXED_TIERS) {
    byAmount.set(amt, { donors: 0, revenue: 0 });
  }
  let otherDonors = 0;
  let otherRevenue = 0;

  for (const g of groups) {
    const amt = Math.round(Number(g.amount));
    const donors = Math.max(0, Math.round(Number(g.donors)));
    const revenue = Math.max(0, Math.round(Number(g.revenue)));
    if (amt <= 0 || donors <= 0) continue;

    if (TIER_SET.has(amt)) {
      const cur = byAmount.get(amt)!;
      cur.donors += donors;
      cur.revenue += revenue;
    } else {
      otherDonors += donors;
      otherRevenue += revenue;
    }
  }

  const rows: LiveTierRow[] = FIXED_TIERS.map((amt) => {
    const cur = byAmount.get(amt)!;
    return {
      key: `tier-${amt}`,
      amount: amt,
      isOther: false,
      donors: cur.donors,
      revenue: cur.revenue,
    };
  });

  rows.push({
    key: 'tier-other',
    amount: null,
    isOther: true,
    donors: otherDonors,
    revenue: otherRevenue,
  });

  const totalDonors = rows.reduce((s, r) => s + r.donors, 0);
  const totalRevenue = rows.reduce((s, r) => s + r.revenue, 0);

  return { rows, totalDonors, totalRevenue };
}

/** Build TierGroup[] from a flat local donations array (used in offline/localStorage mode). */
export function groupDonationsLocally(donations: VerifiedDonation[]): TierGroup[] {
  const map = new Map<number, { donors: number; revenue: number }>();
  for (const d of donations) {
    const amt = Math.round(Number(d.amount));
    if (amt <= 0) continue;
    const prev = map.get(amt) ?? { donors: 0, revenue: 0 };
    prev.donors += 1;
    prev.revenue += amt;
    map.set(amt, prev);
  }
  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([amount, stats]) => ({ amount, donors: stats.donors, revenue: stats.revenue }));
}
