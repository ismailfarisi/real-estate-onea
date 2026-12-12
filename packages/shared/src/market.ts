/**
 * Price maths shared by the API (rent estimates, yields) and the website (the mortgage calculator),
 * so both always agree. All amounts are AED.
 */

import type { RentFrequency } from './enums.js';
export type { RentFrequency };

/** A rent as a yearly figure, whatever period it was advertised for. */
export function annualRent(price: number, frequency: string | null | undefined): number {
  const per: Record<string, number> = { yearly: 1, monthly: 12, weekly: 52, daily: 365 };
  return price * (per[frequency ?? 'yearly'] ?? 1);
}

export function median(values: number[]): number | null {
  const v = values.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/** Gross rental yield in percent, one decimal: a year's rent over the price, before costs. */
export function grossYield(yearlyRent: number, price: number): number | null {
  if (!(yearlyRent > 0) || !(price > 0)) return null;
  return Math.round((yearlyRent / price) * 1000) / 10;
}

/** The fewest comparable live listings before the website shows an estimate built from them. */
export const MARKET_MIN_SAMPLE = 2;

/**
 * UAE mortgage limits used by the calculator. The smallest deposit follows the UAE Central Bank's
 * caps for a first home bought by a non-national: 20% up to AED 5m, 30% above, 50% off-plan.
 * Banks set the real terms; the website shows the result as an estimate only.
 */
export const MORTGAGE_RULES = {
  deposit: { max: 95 },
  years: { min: 1, max: 25, default: 25 },
  rate: { min: 0.5, max: 15, default: 4.5, step: 0.05 },
} as const;

export function minimumDeposit(price: number, offPlan = false): number {
  if (offPlan) return 50;
  return price > 5_000_000 ? 30 : 20;
}

export interface MortgageInput { price: number; depositPercent: number; years: number; ratePercent: number }
export interface MortgageResult { loan: number; deposit: number; monthly: number; totalInterest: number }

/** Monthly repayment on a standard repayment mortgage. Null when the inputs are outside the limits above. */
export function mortgage({ price, depositPercent, years, ratePercent }: MortgageInput, offPlan = false): MortgageResult | null {
  const r = MORTGAGE_RULES;
  if (!(price > 0) || !Number.isFinite(price)) return null;
  if (!(depositPercent >= minimumDeposit(price, offPlan) && depositPercent <= r.deposit.max)) return null;
  if (!(Number.isInteger(years) && years >= r.years.min && years <= r.years.max)) return null;
  if (!(ratePercent >= r.rate.min && ratePercent <= r.rate.max)) return null;
  const deposit = (price * depositPercent) / 100;
  const loan = price - deposit;
  const i = ratePercent / 100 / 12;
  const n = years * 12;
  const monthly = (loan * i) / (1 - (1 + i) ** -n);
  return { loan, deposit, monthly, totalInterest: monthly * n - loan };
}
