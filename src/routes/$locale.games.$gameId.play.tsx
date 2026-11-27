import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { useEffect, useState } from 'react'

import { EmbeddedGamePlayer } from '#/components/embedded-game-player'
import { LocalGamePlayer } from '#/components/local-game-player'
import { getGameDetail } from '#/lib/ggemu'
import { isApprovedGameId } from '#/lib/game-policy'
import { normalizeLocale } from '#/lib/i18n'
import { siteConfig } from '#/lib/site-config'
import { useCurrentSiteTheme } from '#/lib/use-site-theme'

const pspCrossOriginIsolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Permissions-Policy': 'cross-origin-isolated=(self "https://ggemu.com")',
} as const

const noindexHeaders = {
  'X-Robots-Tag': 'noindex, nofollow',
} as const

export const Route = createFileRoute('/$locale/games/$gameId/play')({
  beforeLoad: ({ location, params }) => {
    if (!isApprovedGameId(params.gameId)) throw notFound()
    if (!location.searchStr) {
      return
    }

    throw redirect({
      params,
      replace: true,
      to: '/$locale/games/$gameId/play',
    })
  },
  loader: ({ params }) => getGameDetail({ data: { id: params.gameId } }),
  headers: ({ loaderData }) => ({
    ...noindexHeaders,
    ...(loaderData && isPspGame(loaderData) ? pspCrossOriginIsolationHeaders : {}),
  }),
  component: LocalizedPlayGamePage,
})

function LocalizedPlayGamePage() {
  const game = Route.useLoaderData()
  const { gameId, locale } = Route.useParams()
  const lang = normalizeLocale(locale)
  const embedId = encodeURIComponent(game.url_slug || game._id || gameId)
  const refcode = encodeURIComponent(siteConfig.GGEMU_REFCODE)
  const isPsp = isPspGame(game)
  const theme = useCurrentSiteTheme()
  const embedSrc = `https://ggemu.com/${lang}/game/${embedId}?${buildEmbedSearch(refcode, isPsp, theme)}`
  // Games with a locally mirrored ROM (Phase 2) play in our own
  // EmulatorJS player by default; the GGEMU iframe stays one tap away.
  const [playerMode, setPlayerMode] = useState<'local' | 'embed'>('local')
  const localRom = game.local_rom
  // Self-hosted HTML5 builds play from our own host by default (no GGEMU
  // device gate); the GGEMU iframe stays one tap away as a fallback.
  const localHtml5 = game.local_html5

  // Pin the page while playing: if the document can scroll on a phone, the
  // player controls at the top can slide out of view mid-game.
  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [])

  useEffect(() => {
    return () => {
      if (!isPsp || !window.crossOriginIsolated) {
        return
      }

      window.setTimeout(() => {
        const url = new URL(window.location.href)

        url.searchParams.delete('isolated')
        window.location.href = url.toString()
      }, 0)
    }
  }, [isPsp])

  return (
    <main className="fixed inset-0 overflow-hidden bg-black">
      {localRom && playerMode === 'local' ? (
        <LocalGamePlayer
          className="h-full"
          core={localRom.core}
          gameId={game.url_slug || game._id || gameId}
          gameName={game.name ?? 'Retro game'}
          locale={lang}
          onSwitchToEmbed={() => setPlayerMode('embed')}
          romUrl={localRom.url}
        />
      ) : localHtml5 && playerMode === 'local' ? (
        <EmbeddedGamePlayer
          allow="autoplay; gamepad; fullscreen; pointer-lock; keyboard-lock"
          className="h-full"
          gameId={game.url_slug || game._id || gameId}
          locale={lang}
          onSwitchToEmbed={() => setPlayerMode('embed')}
          playerType="html5"
          src={localHtml5.url}
          title={game.name ?? 'Retro game'}
        />
      ) : (
        <EmbeddedGamePlayer
          allow={
            isPsp
              ? 'autoplay; gamepad; fullscreen; cross-origin-isolated'
              : 'autoplay; gamepad; fullscreen'
          }
          className="h-full"
          gameId={game.url_slug || game._id || gameId}
          playerType="game"
          locale={lang}
          src={embedSrc}
          title={game.name ?? 'Retro game'}
        />
      )}
    </main>
  )
}

function buildEmbedSearch(refcode: string, isPsp: boolean, theme: string) {
  const params = new URLSearchParams({
    r: refcode,
    embed: '1',
    theme,
  })

  if (isPsp) {
    params.set('isolated', '1')
    params.set('autoplay', '1')
  }

  return params.toString()
}

function isPspGame(game: {
  platform?: string
  platform_slug?: string
  platformSlug?: string
  url_slug?: string
}) {
  return [game.platform, game.platform_slug, game.platformSlug, game.url_slug].some((value) =>
    isPspPlatform(value),
  )
}

function isPspPlatform(value: string | undefined) {
  const platform = value?.trim().toLowerCase()

  return (
    platform === 'psp' ||
    platform === 'playstation portable' ||
    platform?.includes('-psp-') ||
    platform?.endsWith('-psp')
  )
}
