import { useEffect, useState } from 'react'
import { addDays, parseISODate, todayISO, type ISODate } from './dates.ts'

/** Today's date, updated at midnight so "days left" labels stay right in a tab left open. */
export function useToday(): ISODate {
  const [today, setToday] = useState(todayISO)

  useEffect(() => {
    const midnight = parseISODate(addDays(today, 1)).getTime()
    const timer = setTimeout(() => setToday(todayISO()), midnight - Date.now() + 500)
    return () => clearTimeout(timer)
  }, [today])

  return today
}
