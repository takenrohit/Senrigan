import { useCallback, type RefCallback } from 'react'
import { prefersReducedMotion } from '../lib/motion.ts'
import styles from './Spotlight.module.css'

/** Class for the element that hosts the light. It should fill its area edge to edge. */
export const spotlightClass = styles.spotlight

/**
 * A faint light that follows the pointer behind translucent cards. Position
 * updates go straight to CSS variables once per frame, so React never
 * re-renders for it. Does nothing on touch screens or with reduced motion.
 */
export function useSpotlight<T extends HTMLElement>(enabled: boolean): RefCallback<T> {
  return useCallback(
    (element: T | null) => {
      if (!element || !enabled || prefersReducedMotion()) return
      if (!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) return

      let frame = 0
      let x = 0
      let y = 0
      const paint = () => {
        frame = 0
        const rect = element.getBoundingClientRect()
        element.style.setProperty('--spot-x', `${x - rect.left}px`)
        element.style.setProperty('--spot-y', `${y - rect.top}px`)
      }
      const schedule = () => {
        if (!frame) frame = requestAnimationFrame(paint)
      }
      const move = (event: PointerEvent) => {
        x = event.clientX
        y = event.clientY
        element.dataset.lit = ''
        schedule()
      }
      const leave = () => {
        delete element.dataset.lit
      }

      element.addEventListener('pointermove', move)
      element.addEventListener('pointerleave', leave)
      window.addEventListener('scroll', schedule, { passive: true })
      return () => {
        cancelAnimationFrame(frame)
        element.removeEventListener('pointermove', move)
        element.removeEventListener('pointerleave', leave)
        window.removeEventListener('scroll', schedule)
        delete element.dataset.lit
      }
    },
    [enabled],
  )
}
