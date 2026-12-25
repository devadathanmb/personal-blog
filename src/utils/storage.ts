/**
 * Browser storage that never throws. Reading `localStorage` at all is an error
 * when a visitor blocks site data, and writing fails when it is full, so every
 * caller has to work without it anyway.
 */
function safeStorage(open: () => Storage) {
  return {
    get(key: string): string | null {
      try {
        return open().getItem(key)
      } catch {
        return null
      }
    },
    set(key: string, value: string): void {
      try {
        open().setItem(key, value)
      } catch {
        // Nothing to do: the value just isn't remembered.
      }
    },
    remove(key: string): void {
      try {
        open().removeItem(key)
      } catch {
        // Nothing was stored in the first place.
      }
    },
  }
}

/** Kept between visits. */
export const local = safeStorage(() => localStorage)
/** Kept until the tab closes. */
export const session = safeStorage(() => sessionStorage)
