import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from './motion.ts'

/**
 * Eases a list of numbers to new values over `duration` ms. Lists of a
 * different length, and reduced motion, switch on the next frame instead.
 * Pass a memoised array: a new array starts a new animation.
 */
export function useTween(target: readonly number[], duration = 450): readonly number[] {
  const [values, setValues] = useState(target)
  const shown = useRef(values)

  useEffect(() => {
    shown.current = values
  })

  useEffect(() => {
    const origin = shown.current
    if (origin === target) return
    const animate = !prefersReducedMotion() && origin.length === target.length
    const started = performance.now()

    let frame = requestAnimationFrame(function tick(now) {
      const progress = animate ? Math.min(1, (now - started) / duration) : 1
      const eased = 1 - (1 - progress) ** 3
      setValues(
        progress === 1
          ? target
          : target.map((value, i) => {
              const from = origin[i] ?? value
              return from + (value - from) * eased
            }),
      )
      if (progress < 1) frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [target, duration])

  return values
}
