import type { Stroke } from '../../db/types'

// Taken from NoneNote's drawings (the same strokes), for the covers of the collections and the drawings of the attachments.

/** A drawing's own page, in its units: the screen scales it to fit (square, as a collection's cover). */
export const PAGE = { width: 1000, height: 1000 } as const

/** The pen's colors; the first is the ink of the page (it follows light or dark). */
export const PEN_COLORS = ['ink', '#dc2626', '#2563eb', '#16a34a', '#d97706', '#7c3aed'] as const
export const PEN_WIDTHS = [3, 6, 12, 24] as const

/** The color to paint a stroke with: 'ink' is the page's text color. */
export const strokeColor = (color: string): string => (color === 'ink' ? 'var(--ink)' : color)

/** An SVG path through the points, smoothed by curving from one midpoint to the next. */
export function strokePath(points: number[]): string {
  const n = points.length / 2
  if (n === 0) return ''
  const x = (i: number) => points[i * 2]
  const y = (i: number) => points[i * 2 + 1]
  // A tap is a dot: a line of no length, drawn round by the stroke's cap.
  if (n === 1) return `M${x(0)} ${y(0)}l0 0`
  if (n === 2) return `M${x(0)} ${y(0)}L${x(1)} ${y(1)}`
  let d = `M${x(0)} ${y(0)}`
  for (let i = 1; i < n - 1; i++) {
    const mx = Math.round((x(i) + x(i + 1)) / 2)
    const my = Math.round((y(i) + y(i + 1)) / 2)
    d += `Q${x(i)} ${y(i)} ${mx} ${my}`
  }
  return `${d}L${x(n - 1)} ${y(n - 1)}`
}

/** Adds a point to a stroke unless it is too close to the last one (keeps drawings small). */
export function addPoint(points: number[], x: number, y: number, minGap = 2): number[] {
  const px = Math.round(x)
  const py = Math.round(y)
  const n = points.length
  if (n >= 2 && Math.hypot(points[n - 2] - px, points[n - 1] - py) < minGap) return points
  return [...points, px, py]
}

/** The SVG path of a stroke: its free line, or the line, rectangle or ellipse between its two corners. */
export function shapePath(stroke: Stroke): string {
  const p = stroke.points
  if (!stroke.shape || p.length < 4) return strokePath(p)
  const [x0, y0, x1, y1] = p
  if (stroke.shape === 'line') return `M${x0} ${y0}L${x1} ${y1}`
  if (stroke.shape === 'rect') return `M${x0} ${y0}H${x1}V${y1}H${x0}Z`
  const rx = Math.abs(x1 - x0) / 2
  const ry = Math.abs(y1 - y0) / 2
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`
}

/** The points a stroke runs through, a shape's outline included (closed for a rectangle or an ellipse). */
function outline(stroke: Stroke): number[] {
  const p = stroke.points
  if (!stroke.shape || p.length < 4) return p
  const [x0, y0, x1, y1] = p
  if (stroke.shape === 'line') return [x0, y0, x1, y1]
  if (stroke.shape === 'rect') return [x0, y0, x1, y0, x1, y1, x0, y1, x0, y0]
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  const rx = Math.abs(x1 - x0) / 2
  const ry = Math.abs(y1 - y0) / 2
  const out: number[] = []
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * Math.PI * 2
    out.push(cx + rx * Math.cos(a), cy + ry * Math.sin(a))
  }
  return out
}

/** Whether a finger at (x, y) takes hold of the stroke to move it: on its line, or inside a rectangle or an ellipse. */
export function grabs(stroke: Stroke, x: number, y: number, radius: number): boolean {
  if (touches(stroke, x, y, radius)) return true
  if ((stroke.shape !== 'rect' && stroke.shape !== 'ellipse') || stroke.points.length < 4) return false
  const [x0, y0, x1, y1] = stroke.points
  const inBox = x >= Math.min(x0, x1) && x <= Math.max(x0, x1) && y >= Math.min(y0, y1) && y <= Math.max(y0, y1)
  if (stroke.shape === 'rect' || !inBox) return inBox
  const rx = Math.abs(x1 - x0) / 2
  const ry = Math.abs(y1 - y0) / 2
  if (rx === 0 || ry === 0) return false
  return ((x - (x0 + x1) / 2) / rx) ** 2 + ((y - (y0 + y1) / 2) / ry) ** 2 <= 1
}

/** The stroke moved by (dx, dy), on whole units. */
export function moveStroke(stroke: Stroke, dx: number, dy: number): Stroke {
  return { ...stroke, points: stroke.points.map((v, i) => Math.round(v + (i % 2 === 0 ? dx : dy))) }
}

/** Whether the eraser at (x, y), of this radius, touches the stroke. */
export function touches(stroke: Stroke, x: number, y: number, radius: number): boolean {
  const reach = radius + stroke.width / 2
  const p = outline(stroke)
  if (p.length === 2) return Math.hypot(p[0] - x, p[1] - y) <= reach
  for (let i = 0; i + 3 < p.length; i += 2) {
    if (distanceToSegment(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= reach) return true
  }
  return false
}

function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const length = dx * dx + dy * dy
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}
