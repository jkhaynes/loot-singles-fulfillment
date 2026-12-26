import { createContext, useContext } from 'react'

/** How much work is waiting, as the navigation shows it. Null until known. */
export interface WorkCounts {
  readyToPick: number | null
  waitingToBePacked: number | null
  /** Ask again after doing something that changes the numbers without leaving the page. */
  refresh: () => void
}

export const WorkCountsContext = createContext<WorkCounts>({
  readyToPick: null,
  waitingToBePacked: null,
  refresh: () => {},
})

export const useWorkCounts = () => useContext(WorkCountsContext)
