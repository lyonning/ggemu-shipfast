import { createFileRoute } from '@tanstack/react-router'

import {
  FC_CARTRIDGES_ID,
  PLATFORM_COLLECTIONS,
  THEME_COLLECTIONS,
} from '#/lib/collections'
import { fetchGameDeals } from '#/lib/game-deals.server'
import { DEFAULT_DEAL_REGION } from '#/lib/game-deals-region'
import type { BlogPost, Locale } from '#/lib/ggemu'
import { getApprovedGameIds } from '#/lib/game-policy'
import { PRODUCTION_SITE_ORIGIN } from '#/lib/seo'

const SITEMAP_COLLECTION_IDS = [
  ...PLATFORM_COLLECTIONS.map((collection) => collection.id),
  ...THEME_COLLECTIONS.map((collection) => collection.id),
  FC_CARTRIDGES_ID,
]

const GGEMU_API_BASE_URL = 'https://ggemu.com'
const SITEMAP_PAGE_SIZE = 100
const SITEMAP_MAX_PAGES = 50
const SITEMAP_CACHE_TTL_MS = 1000 * 60 * 60
const locales = ['zh-CN', 'en', 'ja'] as const satisfies ReadonlyArray<Locale>

let sitemapCache: {
  expiresAt: number
  xml: string
} | null = null

type SitemapEntry = {
  locale: Locale
  loc: string
  path: string
  changefreq?: 'daily' | 'weekly'
  lastmod?: string
  priority?: number
}

type BlogPostSearchResponse = {
  success: true
  blogPosts: Array<BlogPost>
  pagination: {
    pages: number
  }
}

export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: async () => {
        const xml = await getSitemapXml(PRODUCTION_SITE_ORIGIN)

        return new Response(xml, {
          headers: {
            'Cache-Control': 'public, max-age=300, s-maxage=3600',
            'Content-Type': 'application/xml; charset=utf-8',
          },
        })
      },
    },
  },
})

async function getSitemapXml(origin: string) {
  if (sitemapCache && sitemapCache.expiresAt > Date.now()) {
    return sitemapCache.xml
  }

  const gameIds = getSitemapGameIds()
  let blogPosts: Array<BlogPost> = []
  const dealsPromise = fetchGameDeals('en', DEFAULT_DEAL_REGION).catch(() => null)

  try {
    blogPosts = await fetchSitemapBlogPosts()
  } catch {
    if (sitemapCache) {
      return sitemapCache.xml
    }
  }

  const dealsResult = await dealsPromise

  const entries = buildSitemapEntries(
    origin,
    gameIds,
    blogPosts,
    dealsResult?.deals.map((deal) => deal.steamAppId) ?? [],
    dealsResult?.updatedAt,
  )
  const xml = buildSitemapXml(entries)

  sitemapCache = {
    expiresAt: Date.now() + SITEMAP_CACHE_TTL_MS,
    xml,
  }

  return xml
}

// Game URLs come straight from the approved list: the whitelist IDs are the
// route IDs, and the catalog behind them was already filtered to playable,
// non-GCoin games when the list was generated. Fetching every game's detail
// from the upstream API here would exceed the Worker's subrequest limit and
// silently truncate the sitemap.
function getSitemapGameIds() {
  return [...new Set(getApprovedGameIds())]
}

async function fetchSitemapBlogPosts() {
  const firstPage = await fetchBlogPostsPage(1)
  const pageCount = Math.min(firstPage.pagination.pages, SITEMAP_MAX_PAGES)
  const blogPosts = [...firstPage.blogPosts]

  for (let page = 2; page <= pageCount; page += 1) {
    const result = await fetchBlogPostsPage(page)
    blogPosts.push(...result.blogPosts)
  }

  return dedupeBlogPosts(blogPosts)
}

async function fetchBlogPostsPage(page: number) {
  const params = new URLSearchParams({
    limit: String(SITEMAP_PAGE_SIZE),
    page: String(page),
  })

  const response = await fetch(`${GGEMU_API_BASE_URL}/api/blog-posts?${params}`)

  if (!response.ok) {
    throw new Error(`GGEMU blog sitemap request failed with ${response.status}`)
  }

  return response.json() as Promise<BlogPostSearchResponse>
}

function dedupeBlogPosts(blogPosts: Array<BlogPost>) {
  return dedupeByRouteId(blogPosts, getBlogPostRouteId)
}

function dedupeByRouteId<T>(items: Array<T>, getRouteId: (item: T) => string) {
  const seen = new Set<string>()

  return items.filter((item) => {
    const id = getRouteId(item)

    if (!id || seen.has(id)) {
      return false
    }

    seen.add(id)
    return true
  })
}

function getBlogPostRouteId(blogPost: BlogPost) {
  return blogPost.slug?.trim() || blogPost._id?.trim() || ''
}

function buildSitemapEntries(
  origin: string,
  gameIds: Array<string>,
  blogPosts: Array<BlogPost>,
  dealSteamAppIds: Array<number>,
  dealsUpdatedAt?: string,
) {
  const entries: Array<SitemapEntry> = []

  for (const locale of locales) {
    entries.push({
      locale,
      loc: toAbsoluteLocalizedUrl(origin, locale, '/deals'),
      path: '/deals',
      changefreq: 'daily',
      priority: 0.8,
    })
    entries.push({
      locale,
      loc: toAbsoluteLocalizedUrl(origin, locale, '/'),
      path: '/',
      changefreq: 'daily',
      priority: 1,
    })
    entries.push({
      locale,
      loc: toAbsoluteLocalizedUrl(origin, locale, '/about'),
      path: '/about',
      changefreq: 'weekly',
      priority: 0.4,
    })
    entries.push({
      locale,
      loc: toAbsoluteLocalizedUrl(origin, locale, '/privacy-policy'),
      path: '/privacy-policy',
      changefreq: 'weekly',
      priority: 0.3,
    })
    entries.push({
      locale,
      loc: toAbsoluteLocalizedUrl(origin, locale, '/terms-of-service'),
      path: '/terms-of-service',
      changefreq: 'weekly',
      priority: 0.3,
    })
    entries.push({
      locale,
      loc: toAbsoluteLocalizedUrl(origin, locale, '/blog'),
      path: '/blog',
      changefreq: 'weekly',
      priority: 0.7,
    })
    entries.push({
      locale,
      loc: toAbsoluteLocalizedUrl(origin, locale, '/rankings'),
      path: '/rankings',
      changefreq: 'daily',
      priority: 0.8,
    })
    entries.push({
      locale,
      loc: toAbsoluteLocalizedUrl(origin, locale, '/series'),
      path: '/series',
      changefreq: 'weekly',
      priority: 0.8,
    })
    entries.push({
      locale,
      loc: toAbsoluteLocalizedUrl(origin, locale, '/two-player'),
      path: '/two-player',
      changefreq: 'weekly',
      priority: 0.8,
    })
    entries.push({
      locale,
      loc: toAbsoluteLocalizedUrl(origin, locale, '/wishlist'),
      path: '/wishlist',
      changefreq: 'weekly',
      priority: 0.5,
    })

    for (const collectionId of SITEMAP_COLLECTION_IDS) {
      const path = `/platform/${collectionId}`

      entries.push({
        locale,
        loc: toAbsoluteLocalizedUrl(origin, locale, path),
        path,
        changefreq: 'weekly',
        priority: 0.7,
      })
    }

    for (const id of gameIds) {
      const gameId = encodeURIComponent(id)
      const path = `/games/${gameId}`

      entries.push({
        locale,
        loc: toAbsoluteLocalizedUrl(origin, locale, path),
        path,
        changefreq: 'weekly',
        priority: 0.8,
      })
    }

    for (const steamAppId of dealSteamAppIds) {
      const path = `/deals/steam/${steamAppId}`

      entries.push({
        locale,
        loc: toAbsoluteLocalizedUrl(origin, locale, path),
        path,
        changefreq: 'daily',
        lastmod: dealsUpdatedAt,
        priority: 0.7,
      })
    }

    for (const blogPost of blogPosts) {
      const blogPostId = encodeURIComponent(getBlogPostRouteId(blogPost))
      const path = `/blog/${blogPostId}`

      entries.push({
        locale,
        loc: toAbsoluteLocalizedUrl(origin, locale, path),
        path,
        changefreq: 'weekly',
        lastmod: blogPost.updated_at || blogPost.created_at,
        priority: 0.6,
      })
    }
  }

  return entries
}

function toAbsoluteLocalizedUrl(origin: string, locale: Locale, path: string) {
  return path === '/' ? `${origin}/${locale}` : `${origin}/${locale}${path}`
}

function buildSitemapXml(entries: Array<SitemapEntry>) {
  const urls = entries.map(
    (entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>${formatSitemapAlternateLinks(entry)}${formatOptionalTag('lastmod', entry.lastmod)}${formatOptionalTag('changefreq', entry.changefreq)}${formatOptionalTag('priority', entry.priority)}
  </url>`,
  )

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>
`
}

function formatSitemapAlternateLinks(entry: SitemapEntry) {
  const origin = new URL(entry.loc).origin
  const links = [
    ...locales.map((locale) => ({
      href: toAbsoluteLocalizedUrl(origin, locale, entry.path),
      hrefLang: locale,
    })),
    {
      href: toAbsoluteLocalizedUrl(origin, 'en', entry.path),
      hrefLang: 'x-default',
    },
  ]

  return links
    .map(
      (link) => `
    <xhtml:link rel="alternate" hreflang="${escapeXml(link.hrefLang)}" href="${escapeXml(link.href)}" />`,
    )
    .join('')
}

function formatOptionalTag(name: string, value: string | number | undefined) {
  if (value === undefined) {
    return ''
  }

  return `
    <${name}>${escapeXml(String(value))}</${name}>`
}

function escapeXml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}
