export type Fetch = (url: string, init?: RequestInit) => Promise<Response>

/** A failed request, with the status the platform answered (0 when it couldn't be reached). */
export class HttpError extends Error {
  status: number
  body: string

  constructor(status: number, body: string, url: string) {
    super(
      status ? `HTTP ${status} from ${new URL(url).host}` : `No answer from ${new URL(url).host}`,
    )
    this.status = status
    this.body = body
  }
}

const TIMEOUT_MS = 20_000

/**
 * Makes requests to one platform at most once per `intervalMs`, one at a time,
 * so a sync stays inside the platform's published or polite limits.
 */
export function politeClient(
  fetch: Fetch,
  intervalMs: number,
  sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = () => Date.now(),
) {
  let queue: Promise<unknown> = Promise.resolve()
  let last = -Infinity

  async function send(url: string, init: RequestInit): Promise<unknown> {
    const wait = last + intervalMs - now()
    if (wait > 0) await sleep(wait)
    last = now()
    let response: Response
    try {
      response = await fetch(url, {
        ...init,
        headers: { 'user-agent': 'Senrigan problem tracker', ...init.headers },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch {
      throw new HttpError(0, '', url)
    }
    const body = await response.text()
    if (!response.ok) throw new HttpError(response.status, body.slice(0, 2000), url)
    return JSON.parse(body)
  }

  return {
    json(url: string, init: RequestInit = {}): Promise<unknown> {
      const result = queue.then(() => send(url, init))
      queue = result.catch(() => {})
      return result
    },
  }
}

export type PoliteClient = ReturnType<typeof politeClient>
