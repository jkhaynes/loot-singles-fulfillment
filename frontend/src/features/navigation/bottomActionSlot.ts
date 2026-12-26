import { createContext } from 'react'

/** Where a page's main button goes on a phone: above the bottom menu, within reach of a thumb. */
export const BottomActionSlotContext = createContext<HTMLElement | null>(null)
