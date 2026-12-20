import { useMemo, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { prefersReducedMotion } from '../lib/motion.ts'

export const routes = ['overview', 'tasks', 'goals', 'cp', 'import', 'account'] as const

export type Route = (typeof routes)[number]

export interface Location {
  route: Route
  params: URLSearchParams
}

export function parseHash(hash: string): Location {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?', 2)
  const route = routes.find((candidate) => candidate === path) ?? 'overview'
  return { route, params: new URLSearchParams(query) }
}

export function hrefFor(route: Route, params?: Record<string, string>): string {
  const query = new URLSearchParams(params).toString()
  return query ? `#/${route}?${query}` : `#/${route}`
}

export function navigate(route: Route, params?: Record<string, string>): void {
  const next = hrefFor(route, params)
  if (next !== window.location.hash) window.location.hash = next
}

const listeners = new Set<() => void>()

function notify() {
  for (const listener of listeners) listener()
}

function onHashChange() {
  if (!document.startViewTransition || prefersReducedMotion()) {
    notify()
    return
  }
  const transition = document.startViewTransition(() => flushSync(notify))
  // A quick second navigation skips the first transition, which rejects `ready`; that's expected.
  transition.ready.catch(() => {})
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener('hashchange', onHashChange)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener('hashchange', onHashChange)
  }
}

export function useLocation(): Location {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  return useMemo(() => parseHash(hash), [hash])
}
