import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'

interface PaletteStore {
  open: boolean
  setOpen(open: boolean): void
  toggle(): void
}

export const paletteStore = createStore<PaletteStore>()((set, get) => ({
  open: false,
  setOpen: (open) => set({ open }),
  toggle: () => set({ open: !get().open }),
}))

export function usePalette<T>(selector: (state: PaletteStore) => T): T {
  return useStore(paletteStore, selector)
}
