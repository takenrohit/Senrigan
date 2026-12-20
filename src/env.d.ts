interface ImportMetaEnv {
  /** Set by Amplify on every deployment with a backend, and by `aws amplifygen3 local run`. */
  readonly AMPLIFY_BACKEND_URL?: string
  /** Safe to ship to the browser: access is decided by row-level security, not by this key. */
  readonly AMPLIFY_BACKEND_PUBLISHABLE_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
