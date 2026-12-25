'use client';

import { useId, useState } from 'react';
import { minimumDeposit, mortgage, MORTGAGE_RULES } from '@re/shared';
import { money } from '@/lib/format';
import { useI18n } from '@/lib/i18n/client';

/**
 * Mortgage calculator: the buyer sets the deposit, the term and the interest rate; the monthly
 * repayment, loan and total interest update as they type. The minimum deposit follows UAE Central
 * Bank limits (20%, 30% above AED 5m, 50% off-plan), so an impossible loan is never shown.
 */
export function MortgageCalc({ price, offPlan = false, children }: { price: number; offPlan?: boolean; children?: React.ReactNode }) {
  const i = useI18n();
  const { t } = i;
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
    !Number.isFinite(d) || d < min ? t('The deposit has to be at least {min}% of the price for this home.', { min })
    : d > MORTGAGE_RULES.deposit.max ? t('A deposit above {max}% leaves no loan to work out.', { max: MORTGAGE_RULES.deposit.max })
    : !Number.isFinite(r) || r < MORTGAGE_RULES.rate.min || r > MORTGAGE_RULES.rate.max ? t('Enter a rate between {min}% and {max}%.', { min: MORTGAGE_RULES.rate.min, max: MORTGAGE_RULES.rate.max })
    : null;

  return (
    <div className="calc">
      <div className="calc-inputs">
        <label className="field" htmlFor={`${id}-dep`}>
          <span>{t('Deposit')} <b>{Number.isFinite(d) ? money((price * Math.max(0, d)) / 100, i) : ''}</b></span>
          <div className="pair">
            <input id={`${id}-dep-range`} type="range" min={min} max={MORTGAGE_RULES.deposit.max} step={1} value={Math.min(Math.max(d || min, min), MORTGAGE_RULES.deposit.max)} onChange={(e) => setDeposit(e.target.value)} aria-label={t('Deposit percentage slider')} />
            <span className="unit"><input id={`${id}-dep`} type="number" inputMode="decimal" min={min} max={MORTGAGE_RULES.deposit.max} step={1} value={deposit} onChange={(e) => setDeposit(e.target.value)} />%</span>
          </div>
        </label>
        <label className="field">
          <span>{t('Loan term')}</span>
          <select value={years} onChange={(e) => setYears(e.target.value)}>
            {Array.from({ length: MORTGAGE_RULES.years.max - MORTGAGE_RULES.years.min + 1 }, (_, k) => MORTGAGE_RULES.years.max - k).map((n) => (
              <option key={n} value={n}>{i.tn(n, '{n} year', '{n} years')}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t('Interest rate')}</span>
          <span className="unit"><input type="number" inputMode="decimal" min={MORTGAGE_RULES.rate.min} max={MORTGAGE_RULES.rate.max} step={MORTGAGE_RULES.rate.step} value={rate} onChange={(e) => setRate(e.target.value)} />{t('% a year')}</span>
        </label>
      </div>

      <div className="calc-out" aria-live="polite">
        {result && !problem ? (
          <>
            <div className="big"><span>{t('Monthly repayment')}</span><b>{money(result.monthly, i)}</b></div>
            <dl>
              <div><dt>{t('Loan')}</dt><dd>{money(result.loan, i)}</dd></div>
              <div><dt>{t('Deposit')}</dt><dd>{money(result.deposit, i)}</dd></div>
              <div><dt>{t('Total interest')}</dt><dd>{money(result.totalInterest, i)}</dd></div>
            </dl>
          </>
        ) : (
          <p className="note err" role="alert">{problem ?? t('Check the figures above.')}</p>
        )}
        <small className="muted">{t('An estimate only, not an offer. Fees such as the Land Department\'s 4% transfer fee are not included, and your bank sets the real rate.')}</small>
      </div>

      {children ? (
        <details className="preapproval">
          <summary className="btn">{t('Get pre-approved')}</summary>
          <p className="muted">{t('Tell us a little about yourself and our mortgage partner will call you about a pre-approval before you make an offer.')}</p>
          {children}
        </details>
      ) : null}
    </div>
  );
}
