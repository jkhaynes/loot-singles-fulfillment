import { useContext } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { BottomActionSlotContext } from './bottomActionSlot'

/** Puts a page's main button above the bottom menu. */
export function BottomAction({ children }: { children: ReactNode }) {
  const slot = useContext(BottomActionSlotContext)
  return slot ? createPortal(children, slot) : children
}
