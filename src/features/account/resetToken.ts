/** The password-reset email links back to the site with `?token=` in the query string. */
export function resetToken(): string | null {
  return new URLSearchParams(window.location.search).get('token')
}

export function clearResetToken(): void {
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`)
}
