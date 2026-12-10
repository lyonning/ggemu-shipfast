import { createServerFn } from '@tanstack/react-start'
import { PRODUCTION_SITE_ORIGIN } from './seo'
import { hasApprovedGames, isApprovedGame, isApprovedGameId } from './game-policy'
import catalogSnapshot from '../../config/catalog-snapshot.json'
import fcCartridges from '../../config/fc-cartridges.json'
import localRoms from '../../config/local-roms.json'
import localHtml5 from '../../config/local-html5.json'
import localKeywords from '../../config/local-keywords.json'
import localGames from '../../config/local-games.json'
import heroOverrides from '../../config/hero-overrides.json'
import rankingsData from '../../config/rankings-data.json'
import { SERIES_COLLECTIONS, getCollectionDef } from './collections'

const API_BASE_URL = 'https://ggemu.com'

// Local catalog snapshot (config/catalog-snapshot.json, refreshed daily by
// scripts/snapshot-catalog.mjs). It is the fallback when the GGEMU API is
// unreachable, and it records which covers are mirrored on our own assets
// host so pages can serve those instead of GGEMU's storage.
type SnapshotGame = PublicGame & { _approved_id?: string; local_cover?: boolean }

const LOCAL_COVER_BASE = 'https://assets.1231533.com/covers'
const LOCAL_COVER_THUMB_BASE = 'https://assets.1231533.com/covers-480'
const snapshotGames = catalogSnapshot as Array<SnapshotGame>
const snapshotByApprovedId = new Map<string, SnapshotGame>()
for (const game of snapshotGames) {
  if (game._approved_id) snapshotByApprovedId.set(game._approved_id, game)
  if (game.url_slug) snapshotByApprovedId.set(game.url_slug, game)
  if (game._id) snapshotByApprovedId.set(game._id, game)
}

// Local-only games (config/local-games.json): titles that exist only on
// RetroPlay (e.g. open-licensed HTML5 reskins) and have no upstream GGEMU
// entry. They live in their own config so the upstream-driven snapshot
// refresh and catalog sync cannot wipe them; the approval gate in
// game-policy.ts still applies to them like any other game.
const localGamesList = localGames as Array<SnapshotGame>
const localGameById = new Map<string, SnapshotGame>()
for (const game of localGamesList) {
  if (game._approved_id) localGameById.set(game._approved_id, game)
  if (game.url_slug) localGameById.set(game.url_slug, game)
  if (game._id) localGameById.set(game._id, game)
}

function stripSnapshotFields(game: SnapshotGame): PublicGame {
  const { _approved_id, local_cover, ...rest } = game
  return rest
}

function withLocalCover<T extends PublicGame>(game: T): T {
  if (!game._id) return game
  const snapshot = snapshotByApprovedId.get(game._id)
    ?? (game.url_slug ? snapshotByApprovedId.get(game.url_slug) : undefined)
  if (snapshot?.local_cover) {
    return {
      ...game,
      game_cover: `${LOCAL_COVER_BASE}/${game._id}.jpg`,
      // 480px-wide variant for list/card contexts (mobile data saver);
      // detail pages and the hero keep the full-size cover.
      game_cover_thumb: `${LOCAL_COVER_THUMB_BASE}/${game._id}.jpg`,
    }
  }
  return game
}

// Local keyword aliases (config/local-keywords.json, keyed by approved id
// or url_slug): names upstream GGEMU data lacks, e.g. Knights of Valour 2
// Plus carries no 三国战纪 in its upstream keywords, so searching 三国战纪
// finds only the first game and the sequel is also missing from the 三国
// theme page. Applied to both catalog paths (live upstream + snapshot
// fallback) so a daily snapshot refresh cannot wipe it.
const localKeywordsById = localKeywords as Record<string, string>

function withLocalKeywords<T extends PublicGame>(game: T): T {
  const alias =
    localKeywordsById[game.url_slug ?? ''] ??
    (game._id ? localKeywordsById[game._id] : undefined)
  if (!alias) return game
  return { ...game, keywords: [game.keywords, alias].filter(Boolean).join(', ') }
}

function getSnapshotCatalog(): Array<PublicGame> {
  const localOnly = localGamesList.filter((game) => isApprovedGame(game))
  return dedupeGames(
    [...snapshotGames, ...localOnly].map((game) => withLocalKeywords(withLocalCover(stripSnapshotFields(game)))),
  )
}

function getSnapshotGame(id: string): PublicGame | null {
  const local = localGameById.get(id)
  if (local) return withLocalCover(stripSnapshotFields(local))
  const snapshot = snapshotByApprovedId.get(id)
  return snapshot ? withLocalCover(stripSnapshotFields(snapshot)) : null
}

// Phase 2 local ROMs (config/local-roms.json, produced by the migration
// scripts): games whose ROM file is mirrored in our own R2 bucket and can
// be played with the self-hosted EmulatorJS player instead of the GGEMU
// iframe. The registry is keyed by approved game id.
const LOCAL_ROM_BASE = 'https://roms.1231533.com'
const localRomByApprovedId = localRoms as Record<string, { id: string; ext: string; file?: string; core?: string }>

// EmulatorJS core per platform (names follow EmulatorJS 4.2).
const CORE_BY_PLATFORM: Record<string, string> = {
  'Famicom': 'nes',
  'Super Famicom': 'snes',
  'Game Boy': 'gb',
  'Game Boy Color': 'gb',
  'Game Boy Advance': 'gba',
  'Genesis': 'segaMD',
  'Master System': 'segaMS',
  'Game Gear': 'segaGG',
  'Sega CD': 'segaCD',
  'Nintendo 64': 'n64',
  'Nintendo DS': 'nds',
  'Arcade': 'arcade',
  'PC Engine': 'pce',
}

function withLocalRom(game: PublicGame, approvedId: string): PublicGame {
  const entry = localRomByApprovedId[approvedId]
    ?? (game.url_slug ? localRomByApprovedId[game.url_slug] : undefined)
    ?? (game._id ? localRomByApprovedId[game._id] : undefined)
  if (!entry) return game
  // An entry may pin its own EmulatorJS core when the platform default
  // cannot run the game (Guardians / Denjin Makai II black-screens in
  // the bundled FBNeo build but runs in mame2003_plus).
  const core = entry.core ?? (game.platform ? CORE_BY_PLATFORM[game.platform] : undefined)
  if (!core) return game
  // Arcade entries carry an explicit file name: FBNeo identifies the
  // romset by the ZIP's file name (e.g. kof97.zip), so those ROMs are
  // served under their romset name instead of game.zip.
  const fileName = entry.file ?? `game.${entry.ext}`
  return {
    ...game,
    local_rom: { url: `${LOCAL_ROM_BASE}/${entry.id}/${fileName}`, core },
  }
}

// Self-hosted HTML5 games (config/local-html5.json): games whose web build
// is mirrored in our own R2 bucket and played from our own host instead of
// the GGEMU iframe — e.g. ports GGEMU marks PC-only although the build
// itself ships touch controls. The registry is keyed by approved game id,
// and each entry names the directory under LOCAL_HTML5_BASE that holds the
// game's static files; the URL names index.html explicitly because the
// R2 host does not resolve directory index documents.
const LOCAL_HTML5_BASE = 'https://roms.1231533.com/html5'
const localHtml5ByApprovedId = localHtml5 as Record<
  string,
  { dir: string; v?: string; java_server?: string }
>

function withLocalHtml5(game: PublicGame, approvedId: string): PublicGame {
  const entry = localHtml5ByApprovedId[approvedId]
    ?? (game.url_slug ? localHtml5ByApprovedId[game.url_slug] : undefined)
    ?? (game._id ? localHtml5ByApprovedId[game._id] : undefined)
  if (!entry) return game
  return {
    ...game,
    // The ?v= tag busts handset heuristic caching of the shell page when a
    // mirrored file changes (the R2 host sends no Cache-Control); bump it
    // whenever a game's index.html is re-uploaded with a fix. An entry may
    // carry its own tag; the shared default is the original Vice City one.
    local_html5: {
      url: `${LOCAL_HTML5_BASE}/${entry.dir}/index.html?v=${entry.v ?? '20261117b'}`,
      // Set when the web build is a client for a self-hosted game server
      // that Java Edition players can also join directly (Minecraft).
      ...(entry.java_server ? { java_server: entry.java_server } : {}),
    },
  }
}
const PAGE_SIZE = 20
const MAX_PAGE_SIZE = 100
const NON_GCOIN_GAME = '0'

export type Locale = 'zh-CN' | 'en' | 'ja'
export type GameSearchSort =
  | 'newest'
  | 'popular'
  | 'oldest'
  | 'name_asc'
  | 'likes'
  | 'plays_count'
  | 'views'
  | 'likes_count'
  | 'views_count'

export type PublicGame = {
  _id?: string
  url_slug?: string
  name?: string
  description?: string
  how_to_play?: string
  developer?: string
  released_year?: string
  keywords?: string
  platform?: string
  platform_slug?: string
  platformSlug?: string
  categories?: Array<string>
  languages?: Array<string>
  players?: number
  play_online?: number
  play_device?: number
  downloadable?: number
  is_gcoin_game?: number
  game_cover?: string
  game_cover_thumb?: string
  game_video?: string
  local_rom?: { url: string; core: string }
  local_html5?: { url: string; java_server?: string }
  likes_count?: number
  comments_count?: number
  views_count?: number
  plays_count?: number
}

export type Pagination = {
  total: number
  page: number
  limit: number
  pages: number
}

export type GameSearchResult = {
  games: Array<PublicGame>
  pagination: Pagination
}

export type PublicLiveRoom = {
  roomId: string
  game: {
    _id: string
    slug: string
    url_slug: string
    name: string
    game_cover: string
    platform: string
  }
}

export type LiveRoomSearchResult = {
  rooms: Array<PublicLiveRoom>
  pagination: Pagination
}

export type FilterOption = {
  name: string
  slug?: string
  href?: string
  count?: number
}

export type GameFilterOptions = {
  platforms: Array<FilterOption>
  categories: Array<FilterOption>
}

export type GameDetailPageData = {
  canonicalUrl: string
  game: PublicGame
}

export type RelatedGamesData = {
  relatedByCategory: Array<PublicGame>
  relatedByDeveloper: Array<PublicGame>
}

export type BlogPost = {
  _id?: string
  title?: string
  slug?: string
  href?: string
  cover_image_url?: string
  comments_count?: number
  excerpt?: string
  content?: string
  created_at?: string
  updated_at?: string
}

export type BlogPostSearchResult = {
  blogPosts: Array<BlogPost>
  pagination: Pagination
}

export type BlogPostDetailPageData = {
  blogPost: BlogPost
  canonicalUrl: string
}

type GameSearchPayload = {
  query?: string
  locale?: Locale
  page?: number
  limit?: number
  platform?: string
  category?: string
  sort?: GameSearchSort
}

type GameDetailPayload = {
  id: string
  locale?: Locale
}

type LiveRoomSearchPayload = {
  page?: number
  limit?: number
}

type RandomGamePayload = {
  platform?: string
}

type RelatedGamesPayload = {
  category?: string
  currentId: string
  developer?: string
}

type BlogPostSearchPayload = {
  keyword?: string
  page?: number
  limit?: number
  includeContent?: boolean
}

type BlogPostDetailPayload = {
  id: string
  locale?: Locale
}

type FilterOptionResponse = {
  success: true
  data: Array<FilterOption>
}

type GameDetailResponse = {
  success: true
  data: PublicGame
}

type GameSearchResponse = {
  success: true
  data: Array<PublicGame>
  pagination: Pagination
}

type LiveRoomSearchResponse = {
  success: true
  count: number
  items: Array<PublicLiveRoom>
  pagination: Pagination
}

type RandomGame = Pick<PublicGame, '_id' | 'url_slug'>

type BlogPostSearchResponse = {
  success: true
  blogPosts: Array<BlogPost>
  pagination: Pagination
}

type BlogPostDetailResponse = {
  success: true
  blogPost: BlogPost
}

function normalizePage(page: unknown) {
  const parsed = Number(page)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1
}

function normalizeLimit(limit: unknown) {
  const parsed = Number(limit)

  if (!Number.isInteger(parsed) || parsed <= 0) {
    return PAGE_SIZE
  }

  return Math.min(parsed, MAX_PAGE_SIZE)
}

function normalizeLocale(locale: unknown): Locale {
  return locale === 'en' || locale === 'ja' ? locale : 'zh-CN'
}

function normalizeSort(sort: unknown): GameSearchSort {
  if (
    sort === 'popular' ||
    sort === 'oldest' ||
    sort === 'name_asc' ||
    sort === 'likes' ||
    sort === 'plays_count' ||
    sort === 'views' ||
    sort === 'likes_count' ||
    sort === 'views_count'
  ) {
    return sort
  }

  return 'newest'
}

function addOptionalParam(
  params: URLSearchParams,
  key: string,
  value: string | undefined,
) {
  const trimmed = value?.trim()

  if (trimmed) {
    params.set(key, trimmed)
  }
}

async function fetchJson<T>(path: string, params: URLSearchParams) {
  const query = params.toString()
  const response = await fetch(`${API_BASE_URL}${path}${query ? `?${query}` : ''}`)

  if (!response.ok) {
    throw new Error(`GGEMU API request failed with ${response.status}`)
  }

  return response.json() as Promise<T>
}

const APPROVED_CATALOG_TTL_MS = 60_000
const APPROVED_CATALOG_PAGE_SIZE = 100
let approvedCatalogCache: { expiresAt: number; games: Array<PublicGame> } | null = null

async function fetchApprovedCatalogPage(page: number) {
  const params = new URLSearchParams({
    is_gcoin_game: NON_GCOIN_GAME,
    limit: String(APPROVED_CATALOG_PAGE_SIZE),
    page: String(page),
    play_online: '1',
    sort: 'newest',
  })

  // Retry transient upstream failures so one flaky page cannot drop games.
  let lastError: unknown
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await fetchJson<GameSearchResponse>('/api/games/search', params)
    } catch (error) {
      lastError = error
    }
  }
  throw lastError
}

let approvedCatalogBuild: Promise<Array<PublicGame>> | null = null

async function getApprovedCatalog() {
  if (!hasApprovedGames()) return []
  if (approvedCatalogCache && approvedCatalogCache.expiresAt > Date.now()) {
    return approvedCatalogCache.games
  }

  // Share one in-flight build between concurrent callers (e.g. a detail page
  // loading several game lists at once), so their subrequests never stack up
  // into parallel catalog builds.
  if (!approvedCatalogBuild) {
    approvedCatalogBuild = buildApprovedCatalog().finally(() => {
      approvedCatalogBuild = null
    })
  }

  try {
    return await approvedCatalogBuild
  } catch (error) {
    // Serve the last good catalog rather than failing the page outright.
    if (approvedCatalogCache) return approvedCatalogCache.games
    // No live build and no cache (e.g. upstream down after a restart):
    // fall back to the local snapshot so the catalog keeps working.
    if (snapshotGames.length > 0) return getSnapshotCatalog()
    throw error
  }
}

async function buildApprovedCatalog() {
  // Page through the upstream search API instead of fetching every game's
  // detail: a full build takes ~18 subrequests, while one detail fetch per
  // approved game exceeds the Worker's subrequest limit and silently
  // truncates the catalog to the first few dozen games.
  const games: Array<PublicGame> = []
  let page = 1
  let pageCount = 1
  while (page <= pageCount) {
    const result = await fetchApprovedCatalogPage(page)
    games.push(...result.data.filter((game) => isApprovedGame(game)))
    pageCount = result.pagination.pages
    page += 1
  }

  const upstreamGames = dedupeGames(games).map((game) => withLocalKeywords(withLocalCover(game)))
  const localOnly = localGamesList
    .filter((game) => isApprovedGame(game))
    .map((game) => withLocalKeywords(withLocalCover(stripSnapshotFields(game))))
  approvedCatalogCache = {
    expiresAt: Date.now() + APPROVED_CATALOG_TTL_MS,
    games: dedupeGames([...upstreamGames, ...localOnly]),
  }
  return approvedCatalogCache.games
}

async function fetchGames(params: URLSearchParams) {
  const page = normalizePage(params.get('page'))
  const limit = normalizeLimit(params.get('limit'))
  const query = (params.get('query') ?? '').trim().toLowerCase()
  const platform = (params.get('platform') ?? '').trim().toLowerCase()
  const category = (params.get('category') ?? '').trim().toLowerCase()
  const sort = params.get('sort') ?? 'newest'

  const games = (await getApprovedCatalog()).filter((game) => {
    if (game.play_online === 0 || game.is_gcoin_game === 1) return false
    if (query && ![game.name, game.description, game.keywords, game.developer].some(
      (value) => value?.toLowerCase().includes(query),
    )) return false
    if (platform && ![game.platform, game.platform_slug, game.platformSlug].some(
      (value) => value?.toLowerCase() === platform,
    )) return false
    if (category && !game.categories?.some((value) => value.toLowerCase() === category)) return false
    return true
  })
  const getNumber = (game: PublicGame, key: 'plays_count' | 'views_count' | 'likes_count') => game[key] ?? 0
  games.sort((a, b) => {
    if (sort === 'name_asc') return (a.name ?? '').localeCompare(b.name ?? '')
    if (sort === 'popular' || sort === 'plays_count') return getNumber(b, 'plays_count') - getNumber(a, 'plays_count')
    if (sort === 'views' || sort === 'views_count') return getNumber(b, 'views_count') - getNumber(a, 'views_count')
    if (sort === 'likes' || sort === 'likes_count') return getNumber(b, 'likes_count') - getNumber(a, 'likes_count')
    return 0
  })
  if (sort === 'oldest') games.reverse()
  const total = games.length
  return {
    games: games.slice((page - 1) * limit, page * limit),
    pagination: { total, page, limit, pages: Math.ceil(total / limit) },
  } satisfies GameSearchResult
}

function getGameId(game: PublicGame) {
  return game.url_slug?.trim() || game._id?.trim() || ''
}

function getAbsoluteGameUrl(origin: string, locale: Locale, game: PublicGame, fallbackId: string) {
  const id = encodeURIComponent(getGameId(game) || fallbackId)

  return `${origin}/${locale}/games/${id}`
}

function getBlogPostId(blogPost: BlogPost) {
  return blogPost.slug?.trim() || blogPost._id?.trim() || ''
}

function getAbsoluteBlogPostUrl(
  origin: string,
  locale: Locale,
  blogPost: BlogPost,
  fallbackId: string,
) {
  const id = encodeURIComponent(getBlogPostId(blogPost) || fallbackId)

  return `${origin}/${locale}/blog/${id}`
}

function isSameGame(game: PublicGame, id: string) {
  return getGameId(game) === id
}

function dedupeGames(games: Array<PublicGame>) {
  const seen = new Set<string>()

  return games.filter((game) => {
    const id = getGameId(game)

    if (!id || seen.has(id)) {
      return false
    }

    seen.add(id)
    return true
  })
}

function normalizeFilterOptions(options: Array<FilterOption>) {
  const seen = new Set<string>()

  return options.filter((option) => {
    const name = option.name?.trim()

    if (!name || seen.has(name)) {
      return false
    }

    seen.add(name)
    return true
  })
}

function normalizePlatformKey(value: string | undefined) {
  return value?.trim().toLowerCase() ?? ''
}

function getHrefLastSegment(href: string | undefined) {
  const cleaned = href?.trim().split(/[?#]/)[0]?.replace(/\/+$/, '')

  return cleaned?.split('/').pop()
}

function resolvePlatformName(value: string, platforms: Array<FilterOption>) {
  const key = normalizePlatformKey(value)
  const matched = platforms.find((platform) => {
    return [
      platform.name,
      platform.slug,
      getHrefLastSegment(platform.href),
    ].some((candidate) => normalizePlatformKey(candidate) === key)
  })

  return matched?.name?.trim() || value
}

function parseRandomPlatforms(value: string | undefined, platforms: Array<FilterOption>) {
  const seen = new Set<string>()
  const resolved = value
    ?.split(',')
    .map((platform) => platform.trim())
    .filter(Boolean)
    .map((platform) => resolvePlatformName(platform, platforms)) ?? []

  return resolved.filter((platform) => {
    const key = normalizePlatformKey(platform)

    if (!key || seen.has(key)) {
      return false
    }

    seen.add(key)
    return true
  })
}

function pickRandomItem<T>(items: Array<T>) {
  return items[Math.floor(Math.random() * items.length)]
}

function pickRandomPlatform(value: string | undefined, platforms: Array<FilterOption>) {
  const resolvedPlatforms = parseRandomPlatforms(value, platforms)

  return resolvedPlatforms.length > 0 ? pickRandomItem(resolvedPlatforms) : undefined
}

function isOnlinePlayableGame(game: PublicGame) {
  return game.play_online === 1 && (game.play_device === 0 || game.play_device === 2)
}

function toRandomGame(game: PublicGame): RandomGame {
  return {
    _id: game._id,
    url_slug: game.url_slug,
  }
}

async function fetchRandomPlayableGame(platform: string | undefined) {
  const games = (await getApprovedCatalog()).filter(
    (game) => isOnlinePlayableGame(game)
      && game.is_gcoin_game !== 1
      && (!platform || normalizePlatformKey(game.platform) === normalizePlatformKey(platform)),
  )
  return games.length > 0 ? toRandomGame(pickRandomItem(games)) : null
}

async function fetchRelatedGames({
  category,
  currentId,
  developer,
}: {
  category?: string
  currentId: string
  developer?: string
}) {
  const categoryParams = new URLSearchParams({
    is_gcoin_game: NON_GCOIN_GAME,
    limit: '8',
    page: '1',
    play_online: '1',
    sort: 'popular',
  })
  const developerParams = new URLSearchParams({
    is_gcoin_game: NON_GCOIN_GAME,
    limit: '8',
    page: '1',
    play_online: '1',
    sort: 'popular',
  })

  addOptionalParam(categoryParams, 'category', category)
  addOptionalParam(developerParams, 'query', developer)

  const [categoryResult, developerResult] = await Promise.all([
    category ? fetchGames(categoryParams).catch(() => null) : null,
    developer ? fetchGames(developerParams).catch(() => null) : null,
  ])

  const relatedByCategory = dedupeGames(categoryResult?.games ?? [])
    .filter((game) => !isSameGame(game, currentId))
    .slice(0, 6)
  const relatedByDeveloper = dedupeGames(developerResult?.games ?? [])
    .filter((game) => !isSameGame(game, currentId))
    .filter((game) => game.developer?.trim() === developer?.trim())
    .slice(0, 6)

  return { relatedByCategory, relatedByDeveloper }
}

async function fetchBlogPosts(params: URLSearchParams) {
  const result = await fetchJson<BlogPostSearchResponse>('/api/blog-posts', params)

  return {
    blogPosts: result.blogPosts,
    pagination: result.pagination,
  } satisfies BlogPostSearchResult
}

export const searchGames = createServerFn({ method: 'GET' })
  .validator((payload: GameSearchPayload) => ({
    query: payload.query ?? '',
    locale: normalizeLocale(payload.locale),
    page: normalizePage(payload.page),
    limit: normalizeLimit(payload.limit),
    platform: payload.platform ?? '',
    category: payload.category ?? '',
    sort: normalizeSort(payload.sort),
  }))
  .handler(async ({ data }) => {
    const params = new URLSearchParams({
      is_gcoin_game: NON_GCOIN_GAME,
      page: String(data.page),
      limit: String(data.limit),
      play_online: '1',
    })

    addOptionalParam(params, 'query', data.query)
    addOptionalParam(params, 'platform', data.platform)
    addOptionalParam(params, 'category', data.category)
    addOptionalParam(params, 'sort', data.sort)

    return fetchGames(params)
  })

export const searchLiveRooms = createServerFn({ method: 'GET' })
  .validator((payload: LiveRoomSearchPayload) => ({
    page: normalizePage(payload.page),
    limit: normalizeLimit(payload.limit),
  }))
  .handler(async ({ data }) => {
    if (!hasApprovedGames()) return { rooms: [], pagination: { total: 0, page: data.page, limit: data.limit, pages: 0 } } satisfies LiveRoomSearchResult
    const result = await fetchJson<LiveRoomSearchResponse>(
      '/api/live/rooms',
      new URLSearchParams({
        page: String(data.page),
        limit: String(data.limit),
      }),
    )

    return {
      rooms: result.items.filter((room) => isApprovedGame(room.game)),
      pagination: { ...result.pagination, total: result.items.filter((room) => isApprovedGame(room.game)).length, pages: 1 },
    } satisfies LiveRoomSearchResult
  })

export const getGameFilterOptions = createServerFn({ method: 'GET' })
  .handler(async () => {
    if (!hasApprovedGames()) return { platforms: [], categories: [] } satisfies GameFilterOptions
    try {
      const emptyParams = new URLSearchParams()
      const [platformsResult, genresResult] = await Promise.all([
        fetchJson<FilterOptionResponse>('/api/games/platforms', emptyParams),
        fetchJson<FilterOptionResponse>('/api/games/genres', emptyParams),
      ])

      return {
        platforms: normalizeFilterOptions(platformsResult.data),
        categories: normalizeFilterOptions(genresResult.data),
      } satisfies GameFilterOptions
    } catch {
      // Upstream unreachable: derive the filter lists from the local snapshot.
      const platformCounts = new Map<string, number>()
      const categoryCounts = new Map<string, number>()
      for (const game of snapshotGames) {
        if (game.platform) {
          platformCounts.set(game.platform, (platformCounts.get(game.platform) ?? 0) + 1)
        }
        for (const category of game.categories ?? []) {
          categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1)
        }
      }
      const toOptions = (counts: Map<string, number>) =>
        [...counts.entries()]
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count)
      return {
        platforms: toOptions(platformCounts),
        categories: toOptions(categoryCounts),
      } satisfies GameFilterOptions
    }
  })

export const getRandomPlayableGame = createServerFn({ method: 'GET' })
  .validator((payload: RandomGamePayload) => ({
    platform: payload.platform?.trim(),
  }))
  .handler(async ({ data }) => {
    if (!hasApprovedGames()) return null
    const platforms = (await getApprovedCatalog())
      .map((game) => ({ name: game.platform?.trim() ?? '' }))
      .filter((game) => game.name)
    const platform = pickRandomPlatform(data.platform, platforms)
    return fetchRandomPlayableGame(platform)
  })

async function fetchGameDetailOrSnapshot(id: string) {
  // Snapshot first: the local catalog snapshot (refreshed daily by the
  // catalog sync) covers every approved game, and serving from it keeps
  // detail/play pages fast — the live upstream detail call can take
  // several seconds or hang, which timed out play pages in production.
  // The live call remains for games missing from the snapshot.
  const snapshot = getSnapshotGame(id)
  if (snapshot) return snapshot
  const params = new URLSearchParams({ id })
  const result = await fetchJson<GameDetailResponse>('/api/game/detail', params)
  return result.data
}

export const getGameDetail = createServerFn({ method: 'GET' })
  .validator((payload: GameDetailPayload) => ({
    id: payload.id,
  }))
  .handler(async ({ data }) => {
    if (!isApprovedGameId(data.id)) throw new Response('Game not found', { status: 404 })
    const game = await fetchGameDetailOrSnapshot(data.id)
    if (!isApprovedGame(game)) throw new Response('Game not found', { status: 404 })
    return withLocalHtml5(withLocalRom(withLocalCover(game), data.id), data.id)
  })

export const getGameDetailPageData = createServerFn({ method: 'GET' })
  .validator((payload: GameDetailPayload) => ({
    id: payload.id,
    locale: normalizeLocale(payload.locale),
  }))
  .handler(async ({ data }) => {
    if (!isApprovedGameId(data.id)) throw new Response('Game not found', { status: 404 })
    const fetched = await fetchGameDetailOrSnapshot(data.id)
    if (!isApprovedGame(fetched)) throw new Response('Game not found', { status: 404 })
    const game = withLocalHtml5(withLocalRom(withLocalCover(fetched), data.id), data.id)
    const origin = PRODUCTION_SITE_ORIGIN

    return {
      canonicalUrl: getAbsoluteGameUrl(origin, data.locale, game, data.id),
      game,
    } satisfies GameDetailPageData
  })

export const getRelatedGamePageData = createServerFn({ method: 'GET' })
  .validator((payload: RelatedGamesPayload) => ({
    category: payload.category,
    currentId: payload.currentId,
    developer: payload.developer,
  }))
  .handler(async ({ data }) => {
    if (!hasApprovedGames()) return { relatedByCategory: [], relatedByDeveloper: [] } satisfies RelatedGamesData
    return fetchRelatedGames(data) satisfies Promise<RelatedGamesData>
  })

export const searchBlogPosts = createServerFn({ method: 'GET' })
  .validator((payload: BlogPostSearchPayload) => ({
    keyword: payload.keyword ?? '',
    page: normalizePage(payload.page),
    limit: normalizeLimit(payload.limit),
    includeContent: payload.includeContent ?? false,
  }))
  .handler(async ({ data }) => {
    const params = new URLSearchParams({
      page: String(data.page),
      limit: String(data.limit),
    })

    addOptionalParam(params, 'keyword', data.keyword)

    if (data.includeContent) {
      params.set('includeContent', '1')
    }

    return fetchBlogPosts(params)
  })

export const getBlogPostDetailPageData = createServerFn({ method: 'GET' })
  .validator((payload: BlogPostDetailPayload) => ({
    id: payload.id,
    locale: normalizeLocale(payload.locale),
  }))
  .handler(async ({ data }) => {
    const result = await fetchJson<BlogPostDetailResponse>(
      `/api/blog-posts/${encodeURIComponent(data.id)}`,
      new URLSearchParams(),
    )
    const origin = PRODUCTION_SITE_ORIGIN

    return {
      blogPost: result.blogPost,
      canonicalUrl: getAbsoluteBlogPostUrl(
        origin,
        data.locale,
        result.blogPost,
        data.id,
      ),
    } satisfies BlogPostDetailPageData
  })

// --- Tier-1 features: rankings, home rails, collections, cartridges -------
// Data comes from config/rankings-data.json (built daily by
// scripts/build-rankings.mjs from the catalog snapshot) and from the
// snapshot itself, so these pages never wait on the upstream API.

export type RankingBoard = 'latest' | 'popular' | 'rising'

export type RankingEntry = {
  game: PublicGame
  gain?: number
}

export type RankingsPageData = {
  board: RankingBoard
  generatedAt: string
  historyDays: number
  entries: Array<RankingEntry>
}

type RankingsDataFile = {
  generated_at: string
  history_days: number
  latest: Array<string>
  popular: Array<string>
  rising: Array<{ gain: number; id: string }>
}

const rankings = rankingsData as RankingsDataFile

export const getRankingsPageData = createServerFn({ method: 'GET' })
  .validator((payload: { board?: string }) => ({
    board: (payload.board === 'rising' || payload.board === 'latest'
      ? payload.board
      : 'popular') as RankingBoard,
  }))
  .handler(async ({ data }) => {
    const entries: Array<RankingEntry> = []

    if (data.board === 'rising') {
      for (const item of rankings.rising) {
        const game = getSnapshotGame(item.id)
        if (game) entries.push({ game, gain: item.gain })
      }
    } else {
      for (const id of rankings[data.board]) {
        const game = getSnapshotGame(id)
        if (game) entries.push({ game })
      }
    }

    return {
      board: data.board,
      entries,
      generatedAt: rankings.generated_at,
      historyDays: rankings.history_days,
    } satisfies RankingsPageData
  })

export type HomeRailsData = {
  hero: Array<PublicGame>
  latest: Array<PublicGame>
  mahjong: Array<PublicGame>
  popular: Array<PublicGame>
  rising: Array<RankingEntry>
}

// Owner-curated hero swaps (config/hero-overrides.json, keyed by the
// url_slug of a top-3 game): the mapped game takes its slot in the
// homepage hero carousel. Applied at read time, so a daily snapshot
// refresh cannot wipe it.
const heroReplacements = heroOverrides as Record<string, string>

export const getHomeRailsData = createServerFn({ method: 'GET' }).handler(
  async () => {
    const catalog = getSnapshotCatalog()
    const byPlays = [...catalog].sort(
      (a, b) => (b.plays_count ?? 0) - (a.plays_count ?? 0),
    )
    const rising: Array<RankingEntry> = []

    for (const item of rankings.rising.slice(0, 10)) {
      const game = getSnapshotGame(item.id)
      if (game) rising.push({ game, gain: item.gain })
    }

    const heroTop = byPlays.slice(0, 3)
    const hero = heroTop.map((game) => {
      const replacementId = heroReplacements[game.url_slug ?? '']
      if (!replacementId || heroTop.some((top) => top.url_slug === replacementId)) {
        return game
      }
      return byPlays.find((candidate) => candidate.url_slug === replacementId) ?? game
    })

    return {
      hero,
      latest: catalog.slice(0, 10),
      mahjong: matchThemeGames(catalog, 'mahjong').slice(0, 10),
      popular: byPlays.slice(0, 12),
      rising,
    } satisfies HomeRailsData
  },
)

// Theme matchers run over snapshot fields (name + keywords). They mirror
// the themes declared in lib/collections.ts.
function matchThemeGames(
  catalog: Array<PublicGame>,
  themeId: string,
): Array<PublicGame> {
  const nameOf = (game: PublicGame) => game.name ?? ''
  const textOf = (game: PublicGame) =>
    `${game.name ?? ''} ${game.keywords ?? ''}`

  const matchers: Record<string, (game: PublicGame) => boolean> = {
    kof: (game) =>
      nameOf(game).includes('拳皇') || /king of( the)? fighters/i.test(nameOf(game)),
    mahjong: (game) =>
      nameOf(game).includes('麻将') || /mahjong/i.test(nameOf(game)),
    mario: (game) => nameOf(game).includes('马里奥') || /mario/i.test(nameOf(game)),
    pokemon: (game) =>
      nameOf(game).includes('宝可梦') || /pok[eé]mon/i.test(nameOf(game)),
    'three-kingdoms': (game) => textOf(game).includes('三国'),
    zelda: (game) => nameOf(game).includes('塞尔达') || /zelda/i.test(nameOf(game)),
    sonic: (game) => nameOf(game).includes('索尼克') || /\bsonic\b/i.test(nameOf(game)),
    'street-fighter': (game) =>
      /街头霸王|街霸/.test(nameOf(game)) || /street fighter/i.test(nameOf(game)),
    'metal-slug': (game) =>
      nameOf(game).includes('合金弹头') || /metal slug/i.test(nameOf(game)),
    contra: (game) => nameOf(game).includes('魂斗罗') || /\bcontra\b/i.test(nameOf(game)),
    castlevania: (game) =>
      nameOf(game).includes('恶魔城') || /castlevania/i.test(nameOf(game)),
    'final-fantasy': (game) =>
      nameOf(game).includes('最终幻想') || /final fantasy/i.test(nameOf(game)),
    'mega-man': (game) =>
      nameOf(game).includes('洛克人') || /mega ?man|rockman/i.test(nameOf(game)),
    kirby: (game) => nameOf(game).includes('卡比') || /kirby/i.test(nameOf(game)),
    'resident-evil': (game) =>
      nameOf(game).includes('生化危机') || /resident evil/i.test(nameOf(game)),
    gta: (game) =>
      nameOf(game).includes('侠盗猎车') || /grand theft auto|\bgta\b/i.test(nameOf(game)),
    'dragon-quest': (game) =>
      nameOf(game).includes('勇者斗恶龙') || /dragon quest/i.test(nameOf(game)),
    bomberman: (game) =>
      nameOf(game).includes('炸弹人') || /bomberman/i.test(nameOf(game)),
    'donkey-kong': (game) =>
      nameOf(game).includes('大金刚') || /donkey kong/i.test(nameOf(game)),
    metroid: (game) =>
      nameOf(game).includes('银河战士') || /metroid/i.test(nameOf(game)),
    'double-dragon': (game) =>
      nameOf(game).includes('双截龙') || /double dragon/i.test(nameOf(game)),
    'yu-gi-oh': (game) =>
      nameOf(game).includes('游戏王') || /yu-gi-oh/i.test(nameOf(game)),
    naruto: (game) => nameOf(game).includes('火影忍者') || /naruto/i.test(nameOf(game)),
    'dragon-ball': (game) =>
      nameOf(game).includes('龙珠') || /dragon ?ball/i.test(nameOf(game)),
    'ace-attorney': (game) =>
      nameOf(game).includes('逆转裁判') || /ace attorney|phoenix wright/i.test(nameOf(game)),
    'metal-gear': (game) =>
      nameOf(game).includes('合金装备') || /metal gear/i.test(nameOf(game)),
  }

  const matcher = matchers[themeId]
  if (!matcher) return []

  return catalog
    .filter(matcher)
    .sort((a, b) => (b.plays_count ?? 0) - (a.plays_count ?? 0))
}

export type CollectionPageData = {
  games: Array<PublicGame>
  kind: 'platform' | 'theme'
  platformName?: string
  total: number
}

export const getCollectionPageData = createServerFn({ method: 'GET' })
  .validator((payload: { collectionId: string }) => ({
    collectionId: payload.collectionId,
  }))
  .handler(async ({ data }) => {
    const def = getCollectionDef(data.collectionId)
    if (!def) return null

    const catalog = getSnapshotCatalog()
    const games =
      def.kind === 'platform'
        ? catalog
            .filter((game) => game.platform === def.platformName)
            .sort((a, b) => (b.plays_count ?? 0) - (a.plays_count ?? 0))
        : matchThemeGames(catalog, def.id)

    return {
      games: games.slice(0, 240),
      kind: def.kind,
      platformName: def.platformName,
      total: games.length,
    } satisfies CollectionPageData
  })

export type SeriesIndexEntry = {
  id: string
  total: number
  topGame: PublicGame | null
}

// Series index (/series): every series collection with its game count
// and most-played cover, ordered by total plays across the series.
export const getSeriesIndexData = createServerFn({ method: 'GET' }).handler(
  async () => {
    const catalog = getSnapshotCatalog()
    const entries = SERIES_COLLECTIONS.map((def) => {
      const games = matchThemeGames(catalog, def.id)
      return {
        id: def.id,
        total: games.length,
        topGame: games[0] ?? null,
        plays: games.reduce((sum, game) => sum + (game.plays_count ?? 0), 0),
      }
    })
      .filter((entry) => entry.total > 0)
      .sort((a, b) => b.plays - a.plays)
      .map(({ plays: _plays, ...entry }) => entry)

    return { entries } satisfies { entries: Array<SeriesIndexEntry> }
  },
)

export type TwoPlayerPageData = {
  // Two-player games on the local player: PhonePad-ready (a second
  // phone can join as P2 by scanning the QR code).
  phonePad: Array<PublicGame>
  phonePadTotal: number
  games: Array<PublicGame>
  total: number
}

// Two-player collection (/two-player): every catalog game with
// players >= 2, with the locally hosted subset first because those
// support PhonePad (phone-as-gamepad) for the second player.
export const getTwoPlayerPageData = createServerFn({ method: 'GET' }).handler(
  async () => {
    const catalog = getSnapshotCatalog()
    const twoPlayer = catalog
      .filter((game) => (game.players ?? 1) >= 2)
      .sort((a, b) => (b.plays_count ?? 0) - (a.plays_count ?? 0))
      .map((game) =>
        withLocalRom(game, game.url_slug || game._id || ''),
      )
    const phonePad = twoPlayer.filter((game) => game.local_rom)

    return {
      phonePad: phonePad.slice(0, 40),
      phonePadTotal: phonePad.length,
      games: twoPlayer.slice(0, 120),
      total: twoPlayer.length,
    } satisfies TwoPlayerPageData
  },
)

export type CartridgeEntry = {
  developer: string
  game: PublicGame
  number: number
  tag: string
  year: string
}

export const getCartridgesPageData = createServerFn({ method: 'GET' }).handler(
  async () => {
    const entries: Array<CartridgeEntry> = []

    for (const cartridge of fcCartridges as Array<{
      approved_id: string
      developer?: string
      tag?: string
      year?: string
    }>) {
      const game = getSnapshotGame(cartridge.approved_id)
      if (!game) continue
      entries.push({
        developer: cartridge.developer ?? '',
        game,
        number: entries.length + 1,
        tag: cartridge.tag ?? '',
        year: cartridge.year ?? '',
      })
    }

    return { entries, total: entries.length }
  },
)
