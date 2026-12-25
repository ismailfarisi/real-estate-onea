import { getI18n } from '@/lib/i18n/server';

/** "Describe the home you want": one line of plain words instead of filters. Works without scripts. */
export async function DescribeBox({ value }: { value?: string }) {
  const { t, href } = await getI18n();
  return (
    <form className="describe" action={href('/find')} method="get" role="search" aria-label={t('Describe the home you want')}>
      <label>
        <span>{t('Or describe it in your own words')}</span>
        <input type="search" name="q" defaultValue={value} dir="auto" required minLength={2} maxLength={300} placeholder={t('2 bedrooms near the beach, under 2 million, with a balcony')} />
      </label>
      <button className="btn arrow" type="submit">{t('Find homes')}</button>
    </form>
  );
}
