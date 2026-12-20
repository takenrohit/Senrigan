import { describe, expect, it, vi } from 'vitest'
import { fakeBackend, rohit } from '../../test/fakeBackend.ts'
import {
  createAccountStore,
  describeError,
  readBackendConfig,
  type Backend,
  type Browser,
} from './account.ts'

function fakeBrowser() {
  return {
    here: () => 'https://senrigan.in/#/cp',
    leave: vi.fn<Browser['leave']>(),
  } satisfies Browser
}

describe('account store', () => {
  it('is off when the build has no backend', async () => {
    const store = createAccountStore(null)
    await store.getState().start()
    expect(store.getState().state).toEqual({ status: 'off' })
  })

  it('restores a session on start', async () => {
    const store = createAccountStore(
      async () => fakeBackend({ getUser: async () => rohit }),
      fakeBrowser(),
    )
    expect(store.getState().state.status).toBe('checking')

    await store.getState().start()

    expect(store.getState().state).toEqual({ status: 'signedIn', user: rohit })
  })

  it('falls back to this browser when the backend can’t be reached', async () => {
    const store = createAccountStore(async () => {
      throw new Error('offline')
    }, fakeBrowser())
    await store.getState().start()
    expect(store.getState().state).toEqual({ status: 'signedOut' })
  })

  it('signs in, trimming the email', async () => {
    const signIn = vi.fn<Backend['signIn']>(async () => rohit)
    const store = createAccountStore(async () => fakeBackend({ signIn }), fakeBrowser())
    await store.getState().start()

    const error = await store.getState().signIn('  rohit@example.com ', 'correct horse')

    expect(error).toBeNull()
    expect(signIn).toHaveBeenCalledWith('rohit@example.com', 'correct horse')
    expect(store.getState().state).toEqual({ status: 'signedIn', user: rohit })
  })

  it('returns a message and stays signed out when sign-in fails', async () => {
    const store = createAccountStore(
      async () =>
        fakeBackend({
          signIn: async () => ({ message: 'That email and password don’t match an account.' }),
        }),
      fakeBrowser(),
    )
    await store.getState().start()

    expect(await store.getState().signIn('a@b.co', 'wrong')).toBe(
      'That email and password don’t match an account.',
    )
    expect(store.getState().state.status).toBe('signedOut')
  })

  it('signs out', async () => {
    const store = createAccountStore(
      async () => fakeBackend({ getUser: async () => rohit }),
      fakeBrowser(),
    )
    await store.getState().start()
    await store.getState().signOut()
    expect(store.getState().state).toEqual({ status: 'signedOut' })
  })
})

describe('sign-in providers', () => {
  const google = { id: 'google', name: 'Google' }
  const github = { id: 'github', name: 'GitHub' }

  it('lists the providers the backend has turned on', async () => {
    const store = createAccountStore(
      async () => fakeBackend({ providers: async () => [google, github] }),
      fakeBrowser(),
    )
    await store.getState().start()
    expect(store.getState().providers).toEqual([google, github])
  })

  it('still starts when the provider list can’t be read', async () => {
    const store = createAccountStore(
      async () =>
        fakeBackend({
          getUser: async () => rohit,
          providers: () => Promise.reject(new Error('offline')),
        }),
      fakeBrowser(),
    )
    await store.getState().start()
    expect(store.getState().state.status).toBe('signedIn')
    expect(store.getState().providers).toEqual([])
  })

  it('sends the browser to the provider, to come back to this page', async () => {
    const socialSignIn = vi.fn<Backend['socialSignIn']>(async () => ({
      url: 'https://accounts.google.com/o/oauth2/auth?x=1',
    }))
    const nav = fakeBrowser()
    const store = createAccountStore(async () => fakeBackend({ socialSignIn }), nav)
    await store.getState().start()

    expect(await store.getState().continueWith('google')).toBeNull()

    expect(socialSignIn).toHaveBeenCalledWith('google', 'https://senrigan.in/#/cp')
    expect(nav.leave).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/auth?x=1')
  })

  it('stays put and explains when the provider can’t be reached', async () => {
    const nav = fakeBrowser()
    const store = createAccountStore(
      async () =>
        fakeBackend({
          socialSignIn: async () => ({ message: 'That sign-in option isn’t set up on this site.' }),
        }),
      nav,
    )
    await store.getState().start()

    expect(await store.getState().continueWith('github')).toBe(
      'That sign-in option isn’t set up on this site.',
    )
    expect(nav.leave).not.toHaveBeenCalled()
  })

  it('links a provider to the signed-in account', async () => {
    const linkProvider = vi.fn<Backend['linkProvider']>(async () => ({
      url: 'https://github.com/login/oauth/authorize?x=1',
    }))
    const nav = fakeBrowser()
    const store = createAccountStore(
      async () => fakeBackend({ getUser: async () => rohit, linkProvider }),
      nav,
    )
    await store.getState().start()

    expect(await store.getState().link('github')).toBeNull()

    expect(linkProvider).toHaveBeenCalledWith('github', 'https://senrigan.in/#/cp')
    expect(nav.leave).toHaveBeenCalledWith('https://github.com/login/oauth/authorize?x=1')
  })

  it('loads the linked providers once signed in, and clears them on sign-out', async () => {
    const store = createAccountStore(
      async () =>
        fakeBackend({ getUser: async () => rohit, linkedProviders: async () => ['github'] }),
      fakeBrowser(),
    )
    await store.getState().start()
    await vi.waitFor(() => expect(store.getState().linked).toEqual(['github']))

    await store.getState().signOut()
    expect(store.getState().linked).toEqual([])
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
