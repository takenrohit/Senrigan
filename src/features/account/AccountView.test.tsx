import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  accountStore,
  type AccountStore,
  type Backend,
  type Provider,
} from '../../data/cloud/account.ts'
import { fakeBackend, rohit } from '../../test/fakeBackend.ts'
import { AccountView } from './AccountView.tsx'

const initial = accountStore.getState()
const google: Provider = { id: 'google', name: 'Google' }
const github: Provider = { id: 'github', name: 'GitHub' }

function signedOutWith(overrides: Partial<Backend> = {}, store: Partial<AccountStore> = {}) {
  const backend = fakeBackend(overrides)
  act(() => accountStore.setState({ state: { status: 'signedOut' }, backend, ...store }))
  render(<AccountView />)
  return { backend, user: userEvent.setup() }
}

describe('AccountView', () => {
  afterEach(() => {
    act(() => accountStore.setState(initial, true))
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

  it('offers no provider buttons when the backend has none', () => {
    signedOutWith()
    expect(screen.queryByRole('button', { name: /Continue with/ })).not.toBeInTheDocument()
  })

  it('continues with a provider', async () => {
    const continueWith = vi.fn<AccountStore['continueWith']>(async () => null)
    const { user } = signedOutWith({}, { providers: [google, github], continueWith })

    await user.click(screen.getByRole('button', { name: 'Continue with GitHub' }))

    expect(continueWith).toHaveBeenCalledWith('github')
    expect(screen.getByRole('button', { name: 'Opening GitHub…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled()
  })

  it('explains when a provider can’t be opened', async () => {
    const { user } = signedOutWith(
      {},
      {
        providers: [google],
        continueWith: async () => 'That sign-in option isn’t set up on this site.',
      },
    )

    await user.click(screen.getByRole('button', { name: 'Continue with Google' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That sign-in option isn’t set up on this site.',
    )
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeEnabled()
  })

  it('hides the providers while resetting a password', async () => {
    const { user } = signedOutWith({}, { providers: [google] })
    await user.click(screen.getByRole('button', { name: 'Forgot password?' }))
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument()
  })

  it('shows linked providers and links another', async () => {
    const link = vi.fn<AccountStore['link']>(async () => null)
    act(() =>
      accountStore.setState({
        state: { status: 'signedIn', user: rohit },
        backend: fakeBackend(),
        providers: [google, github],
        linked: ['google'],
        link,
      }),
    )
    render(<AccountView />)
    const user = userEvent.setup()

    const methods = screen.getByRole('region', { name: 'Sign-in methods' })
    expect(methods).toHaveTextContent('GoogleLinked')
    expect(screen.queryByRole('button', { name: 'Link Google' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Link GitHub' }))

    expect(link).toHaveBeenCalledWith('github')
    expect(screen.getByRole('button', { name: 'Opening GitHub…' })).toBeDisabled()
  })
})
