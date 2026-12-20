import { useState, type FormEvent } from 'react'
import { MIN_PASSWORD_LENGTH, useAccount, type Provider } from '../../data/cloud/account.ts'
import { Button } from '../../ui/Button.tsx'
import { Page } from '../../ui/Page.tsx'
import styles from './AccountView.module.css'
import { Field } from './Field.tsx'
import { clearResetToken, resetToken } from './resetToken.ts'

type Mode = 'signIn' | 'signUp' | 'forgot'

export function AccountView() {
  const state = useAccount((store) => store.state)
  const [token, setToken] = useState(resetToken)

  if (state.status === 'off') {
    return (
      <Page title="Account">
        <p className={styles.note}>
          Sync isn’t set up for this site, so everything is saved in this browser.
        </p>
      </Page>
    )
  }

  if (state.status === 'checking') return <Page title="Account" />

  if (token) {
    return (
      <Page title="Choose a new password">
        <ResetPassword
          token={token}
          onDone={() => {
            clearResetToken()
            setToken(null)
          }}
        />
      </Page>
    )
  }

  if (state.status === 'signedIn') return <SignedIn email={state.user.email} />

  return (
    <Page
      title="Account"
      description="Sign in to keep your tasks, goals and time in sync across devices."
    >
      <SignInForm />
    </Page>
  )
}

function SignedIn({ email }: { email: string }) {
  const signOut = useAccount((store) => store.signOut)
  const [busy, setBusy] = useState(false)

  return (
    <Page title="Account">
      <section className={styles.card}>
        <p className={styles.email}>{email}</p>
        <p className={styles.note}>
          Your tasks, goals and time are saved to this account and appear on every device you sign
          in on.
        </p>
        <div className={styles.actions}>
          <Button
            disabled={busy}
            onClick={() => {
              setBusy(true)
              void signOut().finally(() => setBusy(false))
            }}
          >
            {busy ? 'Signing out…' : 'Sign out'}
          </Button>
        </div>
        <p className={styles.hint}>
          Signed out, Senrigan goes back to the copy saved in this browser.
        </p>
      </section>
      <SignInMethods />
    </Page>
  )
}

/** Lets someone who signed in one way add the other providers, so any of them opens the same account. */
function SignInMethods() {
  const providers = useAccount((store) => store.providers)
  const linked = useAccount((store) => store.linked)
  const link = useAccount((store) => store.link)
  const [leavingFor, setLeavingFor] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (providers.length === 0) return null

  async function start(provider: Provider) {
    setError(null)
    setLeavingFor(provider.id)
    // On success the browser is already on its way to the provider.
    const failure = await link(provider.id)
    if (failure) {
      setError(failure)
      setLeavingFor(null)
    }
  }

  return (
    <section className={styles.card} aria-labelledby="sign-in-methods">
      <h2 className={styles.title} id="sign-in-methods">
        Sign-in methods
      </h2>
      <ul className={styles.methods}>
        {providers.map((provider) => (
          <li key={provider.id}>
            <span>{provider.name}</span>
            {linked.includes(provider.id) ? (
              <span className={styles.linked}>Linked</span>
            ) : (
              <Button size="sm" disabled={leavingFor !== null} onClick={() => void start(provider)}>
                {leavingFor === provider.id ? `Opening ${provider.name}…` : `Link ${provider.name}`}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <p className={styles.hint}>A linked account must use the same email address as this one.</p>
    </section>
  )
}

const titles: Record<Mode, string> = {
  signIn: 'Sign in',
  signUp: 'Create an account',
  forgot: 'Reset your password',
}

function SignInForm() {
  const signIn = useAccount((store) => store.signIn)
  const signUp = useAccount((store) => store.signUp)
  const requestReset = useAccount((store) => store.requestPasswordReset)
  const providers = useAccount((store) => store.providers)
  const continueWith = useAccount((store) => store.continueWith)
  const [mode, setMode] = useState<Mode>('signIn')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [leavingFor, setLeavingFor] = useState<string | null>(null)

  async function continueAt(provider: Provider) {
    setError(null)
    setLeavingFor(provider.id)
    // On success the browser is already on its way to the provider.
    const failure = await continueWith(provider.id)
    if (failure) {
      setError(failure)
      setLeavingFor(null)
    }
  }

  function switchTo(next: Mode) {
    setMode(next)
    setError(null)
    setSent(false)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    if (mode === 'forgot') {
      // The backend adds ?token=… to this address; App opens the account page when it sees one.
      const redirectTo = `${window.location.origin}/`
      const failure = await requestReset(email, redirectTo)
      if (failure) setError(failure)
      else setSent(true)
    } else {
      setError(await (mode === 'signIn' ? signIn : signUp)(email, password))
    }
    setBusy(false)
  }

  return (
    <form
      className={styles.card}
      onSubmit={(event) => void submit(event)}
      aria-label={titles[mode]}
    >
      <h2 className={styles.title}>{titles[mode]}</h2>

      {mode !== 'forgot' && providers.length > 0 && (
        <>
          <div className={styles.providers}>
            {providers.map((provider) => (
              <Button
                key={provider.id}
                disabled={busy || leavingFor !== null}
                onClick={() => void continueAt(provider)}
              >
                {leavingFor === provider.id
                  ? `Opening ${provider.name}…`
                  : `Continue with ${provider.name}`}
              </Button>
            ))}
          </div>
          <p className={styles.or}>or with email</p>
        </>
      )}

      <Field
        label="Email"
        type="email"
        autoComplete="email"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />

      {mode !== 'forgot' && (
        <Field
          label="Password"
          type="password"
          autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'}
          required
          minLength={mode === 'signUp' ? MIN_PASSWORD_LENGTH : undefined}
          hint={mode === 'signUp' ? `At least ${MIN_PASSWORD_LENGTH} characters.` : undefined}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      )}

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {sent && (
        <output className={styles.note}>
          If there’s an account for {email}, a reset link is on its way. It works for an hour.
        </output>
      )}

      <div className={styles.actions}>
        <Button type="submit" variant="primary" disabled={busy || leavingFor !== null}>
          {busy
            ? 'One moment…'
            : mode === 'signIn'
              ? 'Sign in'
              : mode === 'signUp'
                ? 'Create account'
                : 'Send reset link'}
        </Button>
        {mode === 'signIn' && (
          <Button variant="ghost" onClick={() => switchTo('forgot')}>
            Forgot password?
          </Button>
        )}
      </div>

      <p className={styles.switch}>
        {mode === 'signIn' ? (
          <>
            New here?{' '}
            <button type="button" onClick={() => switchTo('signUp')}>
              Create an account
            </button>
          </>
        ) : (
          <>
            Have an account?{' '}
            <button type="button" onClick={() => switchTo('signIn')}>
              Sign in
            </button>
          </>
        )}
      </p>
    </form>
  )
}

function ResetPassword({ token, onDone }: { token: string; onDone(): void }) {
  const resetPassword = useAccount((store) => store.resetPassword)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    const failure = await resetPassword(token, password)
    setBusy(false)
    if (failure) setError(failure)
    else setDone(true)
  }

  if (done) {
    return (
      <section className={styles.card}>
        <output className={styles.note}>
          Your password is changed, and you’re signed out everywhere else. Sign in with the new one.
        </output>
        <div className={styles.actions}>
          <Button variant="primary" onClick={onDone}>
            Sign in
          </Button>
        </div>
      </section>
    )
  }

  return (
    <form className={styles.card} onSubmit={(event) => void submit(event)}>
      <Field
        label="New password"
        type="password"
        autoComplete="new-password"
        required
        minLength={MIN_PASSWORD_LENGTH}
        hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? 'One moment…' : 'Save password'}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
