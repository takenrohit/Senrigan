import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { accountStore, type Backend, type User } from '../../data/cloud/account.ts'
import { AccountView } from './AccountView.tsx'

const rohit: User = { id: 'u1', email: 'rohit@example.com' }

function signedOutWith(overrides: Partial<Backend> = {}) {
  const backend: Backend = {
    getUser: async () => null,
    signIn: async () => rohit,
    signUp: async () => rohit,
    signOut: async () => {},
    requestPasswordReset: async () => null,
    resetPassword: async () => null,
    records: { page: async () => [], applyChange: async () => {} },
    ...overrides,
  }
  act(() => accountStore.setState({ state: { status: 'signedOut' }, backend }))
  render(<AccountView />)
  return { backend, user: userEvent.setup() }
}

describe('AccountView', () => {
  afterEach(() => {
    act(() => accountStore.setState({ state: { status: 'off' }, backend: null }))
    window.history.replaceState(null, '', '/')
  })

  it('says sync is off when the site has no backend', () => {
    render(<AccountView />)
    expect(screen.getByText(/Sync isn’t set up for this site/)).toBeInTheDocument()
  })

  it('signs in and shows the account', async () => {
    const signIn = vi.fn<Backend['signIn']>(async () => rohit)
    const { user } = signedOutWith({ signIn })

    await user.type(screen.getByLabelText('Email'), 'rohit@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct horse battery')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(signIn).toHaveBeenCalledWith('rohit@example.com', 'correct horse battery')
    expect(await screen.findByText('rohit@example.com')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
  })

  it('shows why sign-in failed', async () => {
    const { user } = signedOutWith({
      signIn: async () => ({ message: 'That email and password don’t match an account.' }),
    })

    await user.type(screen.getByLabelText('Email'), 'rohit@example.com')
    await user.type(screen.getByLabelText('Password'), 'nope nope nope')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That email and password don’t match an account.',
    )
  })

  it('creates an account', async () => {
    const signUp = vi.fn<Backend['signUp']>(async () => rohit)
    const { user } = signedOutWith({ signUp })

    await user.click(screen.getByRole('button', { name: 'Create an account' }))
    expect(screen.getByText('At least 10 characters.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Email'), 'new@example.com')
    await user.type(screen.getByLabelText('Password'), 'a long passphrase')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(signUp).toHaveBeenCalledWith('new@example.com', 'a long passphrase')
  })

  it('sends a reset link back to this site', async () => {
    const requestPasswordReset = vi.fn<Backend['requestPasswordReset']>(async () => null)
    const { user } = signedOutWith({ requestPasswordReset })

    await user.click(screen.getByRole('button', { name: 'Forgot password?' }))
    await user.type(screen.getByLabelText('Email'), 'rohit@example.com')
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))

    expect(requestPasswordReset).toHaveBeenCalledWith(
      'rohit@example.com',
      `${window.location.origin}/`,
    )
    expect(await screen.findByText(/a reset link is on its way/)).toBeInTheDocument()
  })

  it('sets a new password from the emailed link', async () => {
    window.history.replaceState(null, '', '/?token=abc123#/account')
    const resetPassword = vi.fn<Backend['resetPassword']>(async () => null)
    const { user } = signedOutWith({ resetPassword })

    await user.type(screen.getByLabelText('New password'), 'another long one')
    await user.click(screen.getByRole('button', { name: 'Save password' }))

    expect(resetPassword).toHaveBeenCalledWith('abc123', 'another long one')
    await user.click(await screen.findByRole('button', { name: 'Sign in' }))
    expect(window.location.search).toBe('')
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
  })
})
