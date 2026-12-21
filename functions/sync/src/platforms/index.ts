import { politeClient, type Fetch } from '../http.ts'
import type { Platforms } from '../worker.ts'
import { codeforces, CODEFORCES_INTERVAL_MS } from './codeforces.ts'
import { leetcode, LEETCODE_INTERVAL_MS } from './leetcode.ts'

/** The real platforms, each with its own request spacing. */
export function livePlatforms(fetch: Fetch = globalThis.fetch): Platforms {
  return {
    leetcode: leetcode(politeClient(fetch, LEETCODE_INTERVAL_MS)),
    codeforces: codeforces(politeClient(fetch, CODEFORCES_INTERVAL_MS)),
  }
}
