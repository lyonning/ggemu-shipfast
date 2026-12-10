import { Link, createFileRoute } from '@tanstack/react-router'

import { SiteLayout } from '#/components/site-layout'
import { SERIES_COLLECTIONS } from '#/lib/collections'
import { getSeriesIndexData, type Locale } from '#/lib/ggemu'
import { normalizeLocale } from '#/lib/i18n'
import { getLocalizedSeoLinks, getSeoOrigin } from '#/lib/seo'

const copy: Record<
  Locale,
  { title: string; description: string; intro: string; gamesCount: string }
> = {
  'zh-CN': {
    title: '游戏系列',
    description:
      '按系列逛游戏：宝可梦、马里奥、塞尔达、拳皇、合金弹头……每个经典系列的全部作品，一页集齐。',
    intro:
      '有些游戏不是一款，是一整个童年。挑一个系列，从第一作开始，把当年的冒险补完。',
    gamesCount: '款游戏',
  },
  en: {
    title: 'Game Series',
    description:
      'Browse by series: Pokémon, Mario, Zelda, The King of Fighters, Metal Slug — every entry of each classic series on one page.',
    intro:
      'Some games are not just one game, they are a whole childhood. Pick a series and finish the adventure from the first entry.',
    gamesCount: 'games',
  },
  ja: {
    title: 'ゲームシリーズ',
    description:
      'シリーズで探す：ポケモン、マリオ、ゼルダ、KOF、メタルスラッグ——名作シリーズの全作品を一ページに。',
    intro:
      'ゲームは一本ではなく、少年時代そのもの。シリーズを選んで、最初の作品から冒険を完結させよう。',
    gamesCount: '本',
  },
}

export const Route = createFileRoute('/$locale/series')({
  loader: async ({ params }) => {
    const [seoOrigin, data] = await Promise.all([
      getSeoOrigin(),
      getSeriesIndexData(),
    ])

    return { ...data, locale: normalizeLocale(params.locale), seoOrigin }
  },
  head: ({ loaderData, params }) => {
    const locale = normalizeLocale(params.locale)
    const t = copy[locale]

    return {
      links: loaderData?.seoOrigin
        ? getLocalizedSeoLinks({
            locale,
            origin: loaderData.seoOrigin,
            path: '/series',
          })
        : undefined,
      meta: [
        { title: `${t.title} | RetroPlay SEA` },
        { name: 'description', content: t.description },
      ],
    }
  },
  component: SeriesIndexPage,
})

function SeriesIndexPage() {
  const data = Route.useLoaderData()
  const lang = data.locale
  const t = copy[lang]
  const defById = new Map(SERIES_COLLECTIONS.map((def) => [def.id, def]))

  return (
    <SiteLayout locale={lang}>
      <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <h1 className="text-3xl font-semibold text-base-content">{t.title}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-base-content/70">
          {t.intro}
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {data.entries.map((entry) => {
            const def = defById.get(entry.id)
            if (!def) return null
            const cover =
              entry.topGame?.game_cover_thumb ?? entry.topGame?.game_cover

            return (
              <Link
                className="group relative overflow-hidden rounded-xl border border-base-300 bg-base-200 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-lg"
                key={entry.id}
                params={{ collectionId: entry.id, locale: lang }}
                to="/$locale/platform/$collectionId"
              >
                <figure className="relative aspect-[16/9] bg-base-300">
                  {cover ? (
                    <img
                      alt={def.title[lang]}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      loading="lazy"
                      src={cover}
                    />
                  ) : null}
                  <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                  <span className="absolute inset-x-0 bottom-0 p-3">
                    <span className="block text-base font-semibold leading-snug text-white">
                      {def.title[lang]}
                    </span>
                    <span className="mt-0.5 block text-xs text-white/80">
                      {entry.total} {t.gamesCount}
                    </span>
                  </span>
                </figure>
              </Link>
            )
          })}
        </div>
      </section>
    </SiteLayout>
  )
}
