'use client';

import { useId, useState } from 'react';
import { minimumDeposit, mortgage, MORTGAGE_RULES } from '@re/shared';
import { aedNumber } from '@/lib/format';

/**
 * Mortgage calculator: the buyer sets the deposit, the term and the interest rate; the monthly
 * repayment, loan and total interest update as they type. The minimum deposit follows UAE Central
 * Bank limits (20%, 30% above AED 5m, 50% off-plan), so an impossible loan is never shown.
 */
export function MortgageCalc({ price, offPlan = false, children }: { price: number; offPlan?: boolean; children?: React.ReactNode }) {
  const id = useId();
  const min = minimumDeposit(price, offPlan);
  const [deposit, setDeposit] = useState(String(min));
  const [years, setYears] = useState(String(MORTGAGE_RULES.years.default));
  const [rate, setRate] = useState(String(MORTGAGE_RULES.rate.default));

  const d = Number(deposit);
  const y = Number(years);
  const r = Number(rate);
  const result = mortgage({ price, depositPercent: d, years: y, ratePercent: r }, offPlan);
  const problem =
    !Number.isFinite(d) || d < min ? `The deposit has to be at least ${min}% of the price for this home.`
    : d > MORTGAGE_RULES.deposit.max ? `A deposit above ${MORTGAGE_RULES.deposit.max}% leaves no loan to work out.`
    : !Number.isFinite(r) || r < MORTGAGE_RULES.rate.min || r > MORTGAGE_RULES.rate.max ? `Enter a rate between ${MORTGAGE_RULES.rate.min}% and ${MORTGAGE_RULES.rate.max}%.`
    : null;

  return (
    <div className="calc">
      <div className="calc-inputs">
        <label className="field" htmlFor={`${id}-dep`}>
          <span>Deposit <b>{Number.isFinite(d) ? `AED ${aedNumber((price * Math.max(0, d)) / 100)}` : ''}</b></span>
          <div className="pair">
            <input id={`${id}-dep-range`} type="range" min={min} max={MORTGAGE_RULES.deposit.max} step={1} value={Math.min(Math.max(d || min, min), MORTGAGE_RULES.deposit.max)} onChange={(e) => setDeposit(e.target.value)} aria-label="Deposit percentage slider" />
            <span className="unit"><input id={`${id}-dep`} type="number" inputMode="decimal" min={min} max={MORTGAGE_RULES.deposit.max} step={1} value={deposit} onChange={(e) => setDeposit(e.target.value)} />%</span>
          </div>
        </label>
        <label className="field">
          <span>Loan term</span>
          <select value={years} onChange={(e) => setYears(e.target.value)}>
            {Array.from({ length: MORTGAGE_RULES.years.max - MORTGAGE_RULES.years.min + 1 }, (_, k) => MORTGAGE_RULES.years.max - k).map((n) => (
              <option key={n} value={n}>{n} year{n === 1 ? '' : 's'}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Interest rate</span>
          <span className="unit"><input type="number" inputMode="decimal" min={MORTGAGE_RULES.rate.min} max={MORTGAGE_RULES.rate.max} step={MORTGAGE_RULES.rate.step} value={rate} onChange={(e) => setRate(e.target.value)} />% a year</span>
        </label>
      </div>

      <div className="calc-out" aria-live="polite">
        {result && !problem ? (
          <>
            <div className="big"><span>Monthly repayment</span><b>AED {aedNumber(result.monthly)}</b></div>
            <dl>
              <div><dt>Loan</dt><dd>AED {aedNumber(result.loan)}</dd></div>
              <div><dt>Deposit</dt><dd>AED {aedNumber(result.deposit)}</dd></div>
              <div><dt>Total interest</dt><dd>AED {aedNumber(result.totalInterest)}</dd></div>
            </dl>
          </>
        ) : (
          <p className="note err" role="alert">{problem ?? 'Check the figures above.'}</p>
        )}
        <small className="muted">An estimate only, not an offer. Fees such as the Land Department&apos;s 4% transfer fee are not included, and your bank sets the real rate.</small>
      </div>

      {children ? (
        <details className="preapproval">
          <summary className="btn">Get pre-approved</summary>
          <p className="muted">Tell us a little about yourself and our mortgage partner will call you about a pre-approval before you make an offer.</p>
          {children}
        </details>
      ) : null}
    </div>
  );
}
