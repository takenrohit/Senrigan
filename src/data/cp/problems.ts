export const platforms = ['leetcode', 'codeforces', 'codechef'] as const
export type Platform = (typeof platforms)[number]

export const platformNames: Record<Platform, string> = {
  leetcode: 'LeetCode',
  codeforces: 'Codeforces',
  codechef: 'CodeChef',
}

/**
 * A problem on a platform. LeetCode slugs are the title slug (`two-sum`),
 * Codeforces slugs are contest and index (`1950-A`), CodeChef slugs are the
 * problem code (`FLOW001`).
 */
export interface ProblemRef {
  platform: Platform
  slug: string
}

export function problemKey({ platform, slug }: ProblemRef): string {
  return `${platform}:${slug}`
}

/** The same rule as the `platform_handles.handle` check in the database. */
export const HANDLE_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/

function hostOf(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\./, '')
}

/** Reads a problem from a pasted link. Returns null for anything that isn't one. */
export function parseProblemLink(text: string): ProblemRef | null {
  const input = text.trim()
  if (!input || /\s/.test(input)) return null
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`)
  } catch {
    return null
  }
  const host = hostOf(url)
  const parts = url.pathname.split('/').filter(Boolean)

  if (host === 'leetcode.com' || host === 'leetcode.cn') {
    // /problems/two-sum/, /problems/two-sum/description/, /contest/…/problems/two-sum/
    const slug = parts[parts.indexOf('problems') + 1]
    return parts.includes('problems') && slug && /^[a-z0-9-]{1,200}$/i.test(slug)
      ? { platform: 'leetcode', slug: slug.toLowerCase() }
      : null
  }

  if (host === 'codeforces.com' || host.endsWith('.codeforces.com')) {
    // /problemset/problem/1950/A or /contest/1950/problem/A
    const [contest, index] =
      parts[0] === 'problemset' && parts[1] === 'problem'
        ? [parts[2], parts[3]]
        : parts[0] === 'contest' && parts[2] === 'problem'
          ? [parts[1], parts[3]]
          : []
    return contest && index && /^\d{1,6}$/.test(contest) && /^[a-z]\d?$/i.test(index)
      ? { platform: 'codeforces', slug: `${contest}-${index.toUpperCase()}` }
      : null
  }

  if (host === 'codechef.com') {
    // /problems/FLOW001 or /START100A/problems/FLOW001
    const code = parts[parts.indexOf('problems') + 1]
    return parts.includes('problems') && code && /^[a-z0-9_]{1,50}$/i.test(code)
      ? { platform: 'codechef', slug: code.toUpperCase() }
      : null
  }

  return null
}

export function problemUrl({ platform, slug }: ProblemRef): string {
  switch (platform) {
    case 'leetcode':
      return `https://leetcode.com/problems/${slug}/`
    case 'codeforces': {
      const [contest, index] = slug.split('-')
      return `https://codeforces.com/problemset/problem/${contest}/${index}`
    }
    case 'codechef':
      return `https://www.codechef.com/problems/${slug}`
  }
}

/** A title to show until the problem's details have been fetched. */
export function fallbackTitle({ platform, slug }: ProblemRef): string {
  if (platform === 'leetcode') {
    return slug
      .split('-')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ')
  }
  return platform === 'codeforces' ? slug.replace('-', '') : slug
}

export function profileUrl(platform: Platform, handle: string): string {
  const name = encodeURIComponent(handle)
  switch (platform) {
    case 'leetcode':
      return `https://leetcode.com/u/${name}/`
    case 'codeforces':
      return `https://codeforces.com/profile/${name}`
    case 'codechef':
      return `https://www.codechef.com/users/${name}`
  }
}
