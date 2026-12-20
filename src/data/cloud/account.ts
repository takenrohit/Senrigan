import type { BackendClient } from '@aws-amplifygen3/backend-client-js'
import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { amplifyCpApi, type CpApi } from '../cp/cpApi.ts'
import type { RecordsApi } from './cloudRepository.ts'

export interface User {
  id: string
  email: string
}

/** A sign-in provider the backend has turned on, such as Google or GitHub. */
export interface Provider {
  id: string
  name: string
}

export type AccountState =
  /** No backend is configured for this build, so everything stays in the browser. */
  | { status: 'off' }
  | { status: 'checking' }
  | { status: 'signedOut' }
  | { status: 'signedIn'; user: User }

/** Where to send the browser to continue at a provider. */
export interface Redirect {
  url: string
}

/** The parts of the backend client Senrigan uses, so tests can stand in for it. */
export interface Backend {
  getUser(): Promise<User | null>
  signIn(email: string, password: string): Promise<Failure | User>
  signUp(email: string, password: string): Promise<Failure | User>
  signOut(): Promise<void>
  requestPasswordReset(email: string, redirectTo: string): Promise<Failure | null>
  resetPassword(token: string, password: string): Promise<Failure | null>
  /** Providers in the order the backend lists them. Empty when none are configured. */
  providers(): Promise<Provider[]>
  /** Ids of the providers linked to the signed-in account. */
  linkedProviders(): Promise<string[]>
  socialSignIn(provider: string, callbackURL: string): Promise<Failure | Redirect>
  linkProvider(provider: string, callbackURL: string): Promise<Failure | Redirect>
  records: RecordsApi
  cp: CpApi
}

export interface Failure {
  message: string
}

export function isFailure(value: unknown): value is Failure {
  return (
    typeof value === 'object' &&
    value !== null &&
    'message' in value &&
    !('id' in value) &&
    !('url' in value)
  )
}

export interface AccountStore {
  state: AccountState
  backend: Backend | null
  providers: Provider[]
  /** Providers linked to the signed-in account; empty when signed out. */
  linked: string[]
  start(): Promise<void>
  signIn(email: string, password: string): Promise<string | null>
  signUp(email: string, password: string): Promise<string | null>
  signOut(): Promise<void>
  requestPasswordReset(email: string, redirectTo: string): Promise<string | null>
  resetPassword(token: string, password: string): Promise<string | null>
  /** Leaves for the provider's sign-in page. Resolves with a message only if that fails. */
  continueWith(provider: string): Promise<string | null>
  /** Leaves for the provider to link it to the signed-in account. */
  link(provider: string): Promise<string | null>
}

export const MIN_PASSWORD_LENGTH = 10

/** Turns the backend's error codes into sentences people can act on. */
export function describeError(error: {
  code?: string
  status?: number
  message?: string
  retryAfter?: number
}): string {
  switch (error.code) {
    case 'INVALID_EMAIL_OR_PASSWORD':
      return 'That email and password don’t match an account.'
    case 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL':
    case 'USER_ALREADY_EXISTS':
      return 'There’s already an account with this email. Sign in instead.'
    case 'PASSWORD_TOO_SHORT':
      return `Use at least ${MIN_PASSWORD_LENGTH} characters.`
    case 'PASSWORD_TOO_LONG':
      return 'That password is too long.'
    case 'INVALID_EMAIL':
      return 'That doesn’t look like an email address.'
    case 'INVALID_TOKEN':
      return 'This reset link has expired or was already used. Ask for a new one.'
    case 'account_not_linked':
      return 'There’s already an account with this email. Sign in the way you did before, then link this provider on the Account page.'
    case 'email_does_not_match':
      return 'That account uses a different email address from yours, so it can’t be linked.'
    case 'account_already_linked_to_different_user':
      return 'That account is already linked to a different Senrigan account.'
    case 'unable_to_link_account':
      return 'That account couldn’t be linked. Its email address may not be verified yet.'
    case 'PROVIDER_NOT_FOUND':
      return 'That sign-in option isn’t set up on this site.'
    case 'over_request_rate_limit':
      return error.retryAfter
        ? `Too many attempts. Try again in ${error.retryAfter} seconds.`
        : 'Too many attempts. Try again in a minute.'
  }
  if (error.status === 0) return 'Can’t reach the server. Check your connection and try again.'
  return error.message || 'Something went wrong. Try again.'
}

function toUser(user: { id: string; email?: string | null } | null | undefined): User | null {
  return user ? { id: user.id, email: user.email ?? '' } : null
}

/** Adapts the Amplify client SDK to {@link Backend}. */
export function amplifyBackend(client: BackendClient): Backend {
  const auth = client.auth

  function redirect(result: { data: { url: string | null } | null; error: unknown }) {
    const { data, error } = result
    if (error || !data?.url) return { message: describeError(error ?? {}) }
    return { url: data.url }
  }

  return {
    async getUser() {
      const { data } = await auth.getSession()
      return toUser(data.session?.user)
    },

    async signIn(email, password) {
      const { data, error } = await auth.signIn.email({ email, password })
      if (error) return { message: describeError(error) }
      const user = toUser(data?.session?.user ?? data?.user)
      return user ?? { message: 'Sign-in needs a second step this app doesn’t support yet.' }
    },

    async signUp(email, password) {
      const { data, error } = await auth.signUp.email({ email, password })
      if (error) return { message: describeError(error) }
      const user = toUser(data.session?.user)
      return user ?? { message: 'Account created. Sign in to continue.' }
    },

    async signOut() {
      await auth.signOut()
    },

    async requestPasswordReset(email, redirectTo) {
      const { error } = await auth.requestPasswordReset({ email, redirectTo })
      return error ? { message: describeError(error) } : null
    },

    async resetPassword(token, password) {
      const { error } = await auth.resetPassword({ token, newPassword: password })
      return error ? { message: describeError(error) } : null
    },

    async providers() {
      const { data } = await auth.getMethods()
      return (data?.social ?? []).map(({ id, name }) => ({ id, name }))
    },

    async linkedProviders() {
      const { data } = await auth.listAccounts()
      // 'credential' is the email and password sign-in, not a provider.
      return (data?.accounts ?? [])
        .map((account) => account.providerId)
        .filter((id) => id !== 'credential')
    },

    socialSignIn: async (provider, callbackURL) =>
      redirect(await auth.signIn.social({ provider, callbackURL })),

    linkProvider: async (provider, callbackURL) =>
      redirect(await auth.linkAccount({ provider, callbackURL })),

    records: {
      async page(from, to) {
        const { data, error } = await client
          .from('records')
          .select('collection, id, data')
          .order('collection')
          .order('id')
          .range(from, to)
        if (error) throw new Error(error.message)
        return data ?? []
      },
      async applyChange(puts, deletes) {
        const { error } = await client.rpc('apply_change', { puts, deletes })
        if (error) throw new Error(error.message)
      },
    },

    cp: amplifyCpApi(client),
  }
}

export interface BackendConfig {
  url: string
  key: string
}

type BackendEnv = Pick<ImportMetaEnv, 'AMPLIFY_BACKEND_URL' | 'AMPLIFY_BACKEND_PUBLISHABLE_KEY'>

export function readBackendConfig(env: BackendEnv = import.meta.env): BackendConfig | null {
  const url = env.AMPLIFY_BACKEND_URL?.trim()
  const key = env.AMPLIFY_BACKEND_PUBLISHABLE_KEY?.trim()
  return url && key ? { url, key } : null
}

/** The SDK only loads when this build has a backend, so local-only builds don't carry it. */
async function connect(config: BackendConfig): Promise<Backend> {
  const { createClient } = await import('@aws-amplifygen3/backend-client-js')
  return amplifyBackend(createClient(config.url, config.key))
}

export interface Browser {
  /**
   * The page to come back to from a provider. The provider returns to the site's root page, and
   * the SDK then goes on to this page once the sign-in is finished.
   */
  here(): string
  leave(url: string): void
}

export const browser: Browser = {
  here: () => window.location.href,
  leave: (url) => window.location.assign(url),
}

export function createAccountStore(open: (() => Promise<Backend>) | null, nav: Browser = browser) {
  return createStore<AccountStore>()((set, get) => {
    async function enter(attempt: Promise<Failure | User>): Promise<string | null> {
      const result = await attempt
      if (isFailure(result)) return result.message
      set({ state: { status: 'signedIn', user: result } })
      void refreshLinked()
      return null
    }

    async function refreshLinked() {
      const current = get().backend
      if (!current || get().state.status !== 'signedIn') return
      set({ linked: await current.linkedProviders().catch(() => []) })
    }

    async function away(attempt: Promise<Failure | Redirect>): Promise<string | null> {
      const result = await attempt
      if (isFailure(result)) return result.message
      nav.leave(result.url)
      return null
    }

    function backend(): Backend {
      const current = get().backend
      if (!current) throw new Error('Sync is not set up for this site.')
      return current
    }

    return {
      state: open ? { status: 'checking' } : { status: 'off' },
      backend: null,
      providers: [],
      linked: [],

      async start() {
        if (!open || get().backend) return
        try {
          const connected = await open()
          set({ backend: connected })
          // Waits for a sign-in or link that a provider has just sent the browser back from.
          const [user, providers] = await Promise.all([
            connected.getUser(),
            connected.providers().catch(() => []),
          ])
          set({ state: user ? { status: 'signedIn', user } : { status: 'signedOut' }, providers })
          if (user) void refreshLinked()
        } catch {
          // The site still works from the browser's own storage.
          set({ state: { status: 'signedOut' } })
        }
      },

      signIn: (email, password) => enter(backend().signIn(email.trim(), password)),
      signUp: (email, password) => enter(backend().signUp(email.trim(), password)),

      async signOut() {
        await backend().signOut()
        set({ state: { status: 'signedOut' }, linked: [] })
      },

      async requestPasswordReset(email, redirectTo) {
        return (await backend().requestPasswordReset(email.trim(), redirectTo))?.message ?? null
      },

      async resetPassword(token, password) {
        return (await backend().resetPassword(token, password))?.message ?? null
      },

      continueWith: (provider) => away(backend().socialSignIn(provider, nav.here())),
      link: (provider) => away(backend().linkProvider(provider, nav.here())),
    }
  })
}

const config = readBackendConfig()

export const accountStore = createAccountStore(config ? () => connect(config) : null)

export function useAccount<T>(selector: (state: AccountStore) => T): T {
  return useStore(accountStore, selector)
}
