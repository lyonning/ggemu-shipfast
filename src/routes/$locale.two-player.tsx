import { createFileRoute } from '@tanstack/react-router'

import { SiteLayout } from '#/components/site-layout'
import { SimpleGameCard, formatPlays } from '#/components/simple-game-card'
import { getTwoPlayerPageData, type Locale } from '#/lib/ggemu'
import { normalizeLocale } from '#/lib/i18n'
import { getLocalizedSeoLinks, getSeoOrigin } from '#/lib/seo'

const copy: Record<
  Locale,
  {
    title: string
    description: string
    intro: string
    phonePadTitle: string
    phonePadIntro: string
    phonePadSteps: Array<string>
    allTitle: string
    gamesCount: string
  }
> = {
  'zh-CN': {
    title: '双人游戏',
    description:
      '两个人一起玩的经典游戏合集：街机对战、双人闯关、同屏合作。支持手机当手柄，第二台手机扫码就能当 P2。',
    intro:
      '一个人玩是回忆，两个人玩才是当年。这一页全是能双人同屏的经典——对战、合作、轮流上，叫上朋友开一局。',
    phonePadTitle: '手机当手柄，双人不用抢键盘',
    phonePadIntro:
      '下面这些游戏在本站本地运行，支持 PhonePad：第二台手机扫个码，就变成 P2 的手柄。',
    phonePadSteps: [
      '打开游戏，进入游玩页',
      '点右上角「手机手柄」，出示二维码',
      '朋友用手机扫码，自动认领 P2，立刻开打',
    ],
    allTitle: '全部双人游戏',
    gamesCount: '款游戏',
  },
  en: {
    title: 'Two-Player Games',
    description:
      'Classic games for two: arcade versus, co-op brawlers and same-screen multiplayer. With PhonePad, a second phone becomes the P2 controller by scanning a QR code.',
    intro:
      'Solo is nostalgia; two players is how it really was. Every game here supports two players on one screen — versus, co-op, or taking turns.',
    phonePadTitle: 'Phone as gamepad — no fighting over the keyboard',
    phonePadIntro:
      'These games run locally on RetroPlay and support PhonePad: scan the QR code with a second phone and it becomes the P2 controller.',
    phonePadSteps: [
      'Open a game and enter the play page',
      'Tap the PhonePad button to show the QR code',
      'Your friend scans it, claims P2 automatically, and you play',
    ],
    allTitle: 'All two-player games',
    gamesCount: 'games',
  },
  ja: {
    title: '2人プレイゲーム',
    description:
      '2人で遊べる名作コレクション：アーケード対戦、協力ベルトスクロール、同画面マルチ。PhonePadで2台目のスマホがQRコードでP2コントローラーに。',
    intro:
      '一人で遊ぶのは思い出、二人で遊ぶのが当時そのもの。このページはすべて2人同画面対応——対戦、協力、交代でどうぞ。',
    phonePadTitle: 'スマホがゲームパッドに、キーボードの取り合いなし',
    phonePadIntro:
      '以下のゲームは当サイトでローカル実行され、PhonePad対応：2台目のスマホでQRコードを読むだけでP2コントローラーになります。',
    phonePadSteps: [
      'ゲームを開いてプレイ画面へ',
      '右上のPhonePadボタンでQRコードを表示',
      '友達がスキャンすれば自動でP2を確保、すぐ対戦開始',
    ],
    allTitle: '2人プレイゲーム一覧',
    gamesCount: '本',
  },
}

export const Route = createFileRoute('/$locale/two-player')({
  loader: async ({ params }) => {
    const [seoOrigin, data] = await Promise.all([
      getSeoOrigin(),
      getTwoPlayerPageData(),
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
            path: '/two-player',
          })
        : undefined,
      meta: [
        { title: `${t.title} | RetroPlay SEA` },
        { name: 'description', content: t.description },
      ],
    }
  },
  component: TwoPlayerPage,
})

function TwoPlayerPage() {
  const data = Route.useLoaderData()
  const lang = data.locale
  const t = copy[lang]

  return (
    <SiteLayout locale={lang}>
      <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <h1 className="text-3xl font-semibold text-base-content">{t.title}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-base-content/70">
          {t.intro}
        </p>
        <p className="mt-2 text-xs text-base-content/55">
          {data.total} {t.gamesCount}
        </p>

        <div className="mt-6 rounded-2xl border border-base-300 bg-base-200/60 p-4 sm:p-5">
          <h2 className="text-lg font-semibold text-base-content">
            {t.phonePadTitle}
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-base-content/70">
            {t.phonePadIntro}
          </p>
          <ol className="mt-3 flex flex-col gap-1.5 text-sm text-base-content/80 sm:flex-row sm:gap-6">
            {t.phonePadSteps.map((step, index) => (
              <li className="flex items-center gap-2" key={step}>
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-content">
                  {index + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-2 sm:gap-4 lg:grid-cols-5">
          {data.phonePad.map((game) => (
            <SimpleGameCard
              game={game}
              key={game._id ?? game.url_slug}
              lang={lang}
              subline={formatPlays(game.plays_count, lang)}
            />
          ))}
        </div>

        <h2 className="mt-10 text-xl font-semibold text-base-content">
          {t.allTitle}
        </h2>
        <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-4 lg:grid-cols-5">
          {data.games.map((game) => (
            <SimpleGameCard
              game={game}
              key={game._id ?? game.url_slug}
              lang={lang}
              subline={formatPlays(game.plays_count, lang)}
            />
          ))}
        </div>
      </section>
    </SiteLayout>
  )
}
