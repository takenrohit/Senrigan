import type { Backend, User } from '../data/cloud/account.ts'
import { memoryCpApi } from './memoryCpApi.ts'

export const rohit: User = { id: 'u1', email: 'rohit@example.com' }

/** A signed-out backend with no sign-in providers; override what a test needs. */
export function fakeBackend(overrides: Partial<Backend> = {}): Backend {
  return {
    getUser: async () => null,
    signIn: async () => rohit,
    signUp: async () => rohit,
    signOut: async () => {},
    requestPasswordReset: async () => null,
    resetPassword: async () => null,
    providers: async () => [],
    linkedProviders: async () => [],
    socialSignIn: async () => ({ url: 'https://provider.example/authorize' }),
    linkProvider: async () => ({ url: 'https://provider.example/authorize' }),
    records: { page: async () => [], applyChange: async () => {} },
    cp: memoryCpApi(),
    ...overrides,
  }
}
