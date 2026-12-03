/**
 * Minimal class-name joiner.
 *
 * Deliberately dependency-free: the project installs no `clsx`/`tailwind-merge`,
 * and the primitives only need conditional joining — not conflict resolution,
 * because variant styles are written as mutually exclusive branches.
 */
export type ClassValue =
  | string
  | number
  | null
  | undefined
  | false
  | ClassValue[]
  | Record<string, boolean | null | undefined>

export function cn(...inputs: ClassValue[]): string {
  const out: string[] = []

  const walk = (value: ClassValue): void => {
    if (!value) return
    if (typeof value === 'string' || typeof value === 'number') {
      out.push(String(value))
      return
    }
    if (Array.isArray(value)) {
      for (const item of value) walk(item)
      return
    }
    for (const [key, enabled] of Object.entries(value)) {
      if (enabled) out.push(key)
    }
  }

  for (const input of inputs) walk(input)
  return out.join(' ')
}
