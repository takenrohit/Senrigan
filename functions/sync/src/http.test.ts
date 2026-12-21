import { describe, expect, it } from 'vitest'
import { HttpError, politeClient } from './http.ts'

describe('politeClient', () => {
  it('spaces requests out, one at a time', async () => {
    let clock = 0
    const sentAt: number[] = []
    const client = politeClient(
      async () => {
        sentAt.push(clock)
        return new Response('{}')
      },
      2_000,
      async (ms) => {
        clock += ms
      },
      () => clock,
    )

    await Promise.all([client.json('https://a.example/1'), client.json('https://a.example/2')])
    clock += 500
    await client.json('https://a.example/3')

    expect(sentAt).toEqual([0, 2_000, 4_000])
  })

  it('reports the status of a failed request, and keeps going after it', async () => {
    let calls = 0
    const client = politeClient(
      async () => (++calls === 1 ? new Response('busy', { status: 503 }) : new Response('[1]')),
      0,
    )

    const failed = await client.json('https://a.example/').catch((error: unknown) => error)
    expect(failed).toBeInstanceOf(HttpError)
    expect((failed as HttpError).status).toBe(503)
    expect(await client.json('https://a.example/')).toEqual([1])
  })
})
