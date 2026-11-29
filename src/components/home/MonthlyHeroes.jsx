import { lazy, Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { monthLabel, useHeroMonth } from '../../lib/monthlyHeroes'
import { supabase } from '../../lib/supabase'
import './monthlyHeroes.css'

// Fetch the pixel artwork only when there are actual recipients to display.
const FramedAvatar = lazy(() => import('../../portal/FramedAvatar'))

export default function MonthlyHeroes() {
  const { t, i18n } = useTranslation('home')
  const { data } = useHeroMonth(supabase, 'current_monthly_heroes', 'public')
  if (!data?.heroes.length) return null
  return (
    <Suspense fallback={null}>
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 md:py-16" aria-labelledby="monthly-heroes-title">
        <div className="monthly-honours">
          <header>
            <time dateTime={data.month}>{monthLabel(data.month, i18n.language)}</time>
            <h2 id="monthly-heroes-title">{t('monthlyHeroes.title', { count: data.heroes.length })}</h2>
          </header>
          <ul>{data.heroes.map((hero, i) => (
            <li key={`${hero.name}-${i}`}>
              <FramedAvatar name={hero.name} photoUrl={hero.photo_url} frame="motm" size={88} />
              <bdi>{hero.name}</bdi>
            </li>
          ))}</ul>
        </div>
      </section>
    </Suspense>
  )
}
