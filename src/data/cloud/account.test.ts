import { describe, expect, it, vi } from 'vitest'
import {
  createAccountStore,
  describeError,
  readBackendConfig,
  type Backend,
  type User,
} from './account.ts'

const rohit: User = { id: 'u1', email: 'rohit@example.com' }

function fakeBackend(overrides: Partial<Backend> = {}): Backend {
  return {
    getUser: async () => null,
    signIn: async () => rohit,
    signUp: async () => rohit,
    signOut: async () => {},
    requestPasswordReset: async () => null,
    resetPassword: async () => null,
    records: { page: async () => [], applyChange: async () => {} },
    ...overrides,
  }
}

describe('account store', () => {
  it('is off when the build has no backend', async () => {
    const store = createAccountStore(null)
    await store.getState().start()
    expect(store.getState().state).toEqual({ status: 'off' })
  })

  it('restores a session on start', async () => {
    const store = createAccountStore(async () => fakeBackend({ getUser: async () => rohit }))
    expect(store.getState().state.status).toBe('checking')

    await store.getState().start()

    expect(store.getState().state).toEqual({ status: 'signedIn', user: rohit })
  })

  it('falls back to this browser when the backend can’t be reached', async () => {
    const store = createAccountStore(async () => {
      throw new Error('offline')
    })
    await store.getState().start()
    expect(store.getState().state).toEqual({ status: 'signedOut' })
  })

  it('signs in, trimming the email', async () => {
    const signIn = vi.fn<Backend['signIn']>(async () => rohit)
    const store = createAccountStore(async () => fakeBackend({ signIn }))
    await store.getState().start()

    const error = await store.getState().signIn('  rohit@example.com ', 'correct horse')

    expect(error).toBeNull()
    expect(signIn).toHaveBeenCalledWith('rohit@example.com', 'correct horse')
    expect(store.getState().state).toEqual({ status: 'signedIn', user: rohit })
  })

  it('returns a message and stays signed out when sign-in fails', async () => {
    const store = createAccountStore(async () =>
      fakeBackend({
        signIn: async () => ({ message: 'That email and password don’t match an account.' }),
      }),
    )
    await store.getState().start()

    expect(await store.getState().signIn('a@b.co', 'wrong')).toBe(
      'That email and password don’t match an account.',
    )
    expect(store.getState().state.status).toBe('signedOut')
  })

  it('signs out', async () => {
    const store = createAccountStore(async () => fakeBackend({ getUser: async () => rohit }))
    await store.getState().start()
    await store.getState().signOut()
    expect(store.getState().state).toEqual({ status: 'signedOut' })
  })
})

describe('describeError', () => {
  it.each([
    [{ code: 'INVALID_EMAIL_OR_PASSWORD' }, 'That email and password don’t match an account.'],
    [
      { code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL' },
      'There’s already an account with this email. Sign in instead.',
    ],
    [{ code: 'PASSWORD_TOO_SHORT' }, 'Use at least 10 characters.'],
    [
      { code: 'over_request_rate_limit', retryAfter: 42 },
      'Too many attempts. Try again in 42 seconds.',
    ],
    [{ status: 0 }, 'Can’t reach the server. Check your connection and try again.'],
    [{ message: 'Something specific' }, 'Something specific'],
    [{}, 'Something went wrong. Try again.'],
  ])('%j', (error, message) => {
    expect(describeError(error)).toBe(message)
  })
})

describe('readBackendConfig', () => {
  it('needs both the URL and the key', () => {
    expect(
      readBackendConfig({
        AMPLIFY_BACKEND_URL: 'https://b.example',
        AMPLIFY_BACKEND_PUBLISHABLE_KEY: ' hpk ',
      }),
    ).toEqual({
      url: 'https://b.example',
      key: 'hpk',
    })
    expect(readBackendConfig({ AMPLIFY_BACKEND_URL: 'https://b.example' })).toBeNull()
    expect(readBackendConfig({})).toBeNull()
  })
})
