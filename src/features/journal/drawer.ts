/** A flick faster than this (pixels per millisecond) opens or closes the drawer whatever how far it went. */
export const FLICK = 0.3

/**
 * Where a drawer pulled by hand goes when let go: open (1) or closed (0). A flick goes its way;
 * otherwise it goes to whichever end is nearer.
 */
export function drawerTarget(progress: number, velocity: number): 0 | 1 {
  if (velocity > FLICK) return 1
  if (velocity < -FLICK) return 0
  return progress >= 0.5 ? 1 : 0
}
