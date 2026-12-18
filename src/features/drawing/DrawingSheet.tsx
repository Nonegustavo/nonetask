import { Circle, Eraser, Grip, Images, Move, Pencil, RectangleHorizontal, Redo2, Slash, Square, Trash2, Undo2, X } from 'lucide-react'
import { useRef, useState, type ComponentType, type PointerEvent } from 'react'
import { Button, IconButton, cx } from '../../components/ui'
import type { Drawing, Stroke } from '../../db/types'
import { PAGE, PEN_COLORS, PEN_WIDTHS, addPoint, grabs, moveStroke, shapePath, strokeColor, touches } from './drawing'
import { FullScreen } from '../../components/FullScreen'

type Shape = NonNullable<Stroke['shape']>
type Tool = 'pen' | Shape | 'move' | 'eraser'

/** The tools at the bottom, in order: those that draw take the chosen color and thickness. */
const TOOLS: { tool: Tool; label: string; icon: typeof Pencil }[] = [
  { tool: 'pen', label: 'Caneta', icon: Pencil },
  { tool: 'line', label: 'Linha', icon: Slash },
  { tool: 'rect', label: 'Retângulo', icon: RectangleHorizontal },
  { tool: 'ellipse', label: 'Elipse', icon: Circle },
  { tool: 'move', label: 'Mover', icon: Move },
  { tool: 'eraser', label: 'Borracha', icon: Eraser },
]
const draws = (tool: Tool) => tool !== 'move' && tool !== 'eraser'

/** A list of drawings to pick one from (the attachments' library), opened over the sheet. */
export type DrawingLibrary = ComponentType<{ onPick: (drawing: Drawing) => void; onClose: () => void }>

/**
 * Drawing with a finger or a pen, on a page of its own: colors, thickness, lines, rectangles and
 * ellipses, moving what was drawn, an eraser that takes whole lines, undo and redo. With a library,
 * a drawing of the attachments can be brought in to start from. Saved as lines (small, and it can be changed later), not as a picture. The
 * same as NoneNote's, for a collection's cover and the drawings of the attachments.
 */
export function DrawingSheet({ drawing, label = 'Desenho', library: Library, onSave, onClose }: { drawing?: Drawing; label?: string; library?: DrawingLibrary; onSave: (drawing: Drawing) => void; onClose: () => void }) {
  const [strokes, setStrokes] = useState<Stroke[]>(drawing?.strokes ?? [])
  const [undone, setUndone] = useState<Stroke[][]>([])
  const [history, setHistory] = useState<Stroke[][]>([])
  const [tool, setTool] = useState<Tool>('pen')
  const [color, setColor] = useState<string>(PEN_COLORS[0])
  const [width, setWidth] = useState<number>(PEN_WIDTHS[1])
  const [background, setBackground] = useState<Drawing['background']>(drawing?.background ?? 'dots')
  const [live, setLive] = useState<Stroke>()
  const svg = useRef<SVGSVGElement>(null)
  const pointer = useRef<number>(undefined)
  const erasedThisMove = useRef(false)
  // The stroke being moved: which one, where the finger took it, and the drawing before the move.
  const moving = useRef<{ index: number; x: number; y: number; before: Stroke[]; moved: boolean }>(undefined)
  const [picking, setPicking] = useState(false)

  const commit = (next: Stroke[]) => {
    setHistory((h) => [...h, strokes])
    setUndone([])
    setStrokes(next)
  }

  const at = (event: PointerEvent): [number, number] => {
    const box = svg.current!.getBoundingClientRect()
    return [((event.clientX - box.left) / box.width) * PAGE.width, ((event.clientY - box.top) / box.height) * PAGE.height]
  }

  const erase = (x: number, y: number) => {
    const kept = strokes.filter((stroke) => !touches(stroke, x, y, 14))
    if (kept.length === strokes.length) return
    if (!erasedThisMove.current) setHistory((h) => [...h, strokes])
    erasedThisMove.current = true
    setUndone([])
    setStrokes(kept)
  }

  const down = (event: PointerEvent<SVGSVGElement>) => {
    if (pointer.current !== undefined) return
    pointer.current = event.pointerId
    event.currentTarget.setPointerCapture(event.pointerId)
    const [x, y] = at(event)
    if (tool === 'eraser') {
      erasedThisMove.current = false
      erase(x, y)
    } else if (tool === 'move') {
      // The topmost line under the finger, a little generous so a thin one is easy to take.
      let index = -1
      for (let i = strokes.length - 1; i >= 0; i--) {
        if (grabs(strokes[i], x, y, 24)) {
          index = i
          break
        }
      }
      moving.current = index < 0 ? undefined : { index, x, y, before: strokes, moved: false }
    } else if (tool !== 'pen') {
      setLive({ color, width, shape: tool, points: [Math.round(x), Math.round(y), Math.round(x), Math.round(y)] })
    } else {
      // A pen presses lighter or harder; a finger draws at the chosen thickness.
      setLive({ color, width, points: addPoint([], x, y) })
    }
  }

  const move = (event: PointerEvent<SVGSVGElement>) => {
    if (event.pointerId !== pointer.current) return
    const samples = 'getCoalescedEvents' in event.nativeEvent ? event.nativeEvent.getCoalescedEvents() : []
    const points = samples.length > 0 ? samples : [event.nativeEvent]
    if (tool === 'eraser') {
      for (const sample of points) erase(...at(sample as unknown as PointerEvent))
      return
    }
    if (tool === 'move') {
      const grip = moving.current
      if (!grip) return
      const [x, y] = at(event)
      grip.moved = true
      setStrokes(grip.before.map((stroke, i) => (i === grip.index ? moveStroke(stroke, x - grip.x, y - grip.y) : stroke)))
      return
    }
    if (tool !== 'pen') {
      const [x, y] = at(event)
      setLive((current) => (current ? { ...current, points: [current.points[0], current.points[1], Math.round(x), Math.round(y)] } : current))
      return
    }
    setLive((current) => {
      if (!current) return current
      let next = current.points
      for (const sample of points) next = addPoint(next, ...at(sample as unknown as PointerEvent))
      return next === current.points ? current : { ...current, points: next }
    })
  }

  const up = (event: PointerEvent<SVGSVGElement>) => {
    if (event.pointerId !== pointer.current) return
    pointer.current = undefined
    const grip = moving.current
    moving.current = undefined
    if (grip?.moved) {
      setHistory((h) => [...h, grip.before])
      setUndone([])
    }
    // A shape of no size (a tap) is left out.
    const flat = live?.shape && live.points[0] === live.points[2] && live.points[1] === live.points[3]
    if (live && live.points.length > 0 && !flat) commit([...strokes, live])
    setLive(undefined)
  }

  const undo = () => {
    const previous = history.at(-1)
    if (!previous) return
    setHistory((h) => h.slice(0, -1))
    setUndone((u) => [...u, strokes])
    setStrokes(previous)
  }
  const redo = () => {
    const next = undone.at(-1)
    if (!next) return
    setUndone((u) => u.slice(0, -1))
    setHistory((h) => [...h, strokes])
    setStrokes(next)
  }

  return (
    <FullScreen label={label} onClose={onClose}>
      <header className="flex items-center justify-between gap-2 px-2 pt-[max(env(safe-area-inset-top),0.5rem)] pb-1">
        <IconButton label="Fechar sem salvar" onClick={onClose}>
          <X size={22} />
        </IconButton>
        <div className="flex items-center gap-1">
          <IconButton label="Desfazer" onClick={undo} disabled={history.length === 0}>
            <Undo2 size={20} />
          </IconButton>
          <IconButton label="Refazer" onClick={redo} disabled={undone.length === 0}>
            <Redo2 size={20} />
          </IconButton>
          <IconButton label="Limpar tudo" onClick={() => strokes.length > 0 && commit([])} disabled={strokes.length === 0}>
            <Trash2 size={20} />
          </IconButton>
          {Library && (
            <IconButton label="Usar um desenho dos anexos" onClick={() => setPicking(true)}>
              <Images size={20} />
            </IconButton>
          )}
          <IconButton label={background === 'dots' ? 'Papel liso' : 'Papel pontilhado'} onClick={() => setBackground(background === 'dots' ? 'plain' : 'dots')}>
            {background === 'dots' ? <Square size={20} /> : <Grip size={20} />}
          </IconButton>
        </div>
        <Button variant="primary" size="sm" onClick={() => onSave({ strokes, background })}>
          Salvar
        </Button>
      </header>

      <div className="flex min-h-0 flex-1 items-center justify-center px-3">
        <svg
          ref={svg}
          viewBox={`0 0 ${PAGE.width} ${PAGE.height}`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          className="max-h-full max-w-full touch-none rounded-lg border border-line bg-[var(--paper)] select-none"
          style={{ aspectRatio: `${PAGE.width} / ${PAGE.height}` }}
          role="img"
          aria-label="Folha de desenho"
        >
          {background === 'dots' && (
            <>
              <defs>
                <pattern id="drawing-dots" width="40" height="40" patternUnits="userSpaceOnUse">
                  <circle cx="20" cy="20" r="2" fill="var(--dot)" />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#drawing-dots)" />
            </>
          )}
          {[...strokes, ...(live ? [live] : [])].map((stroke, index) => (
            <path key={index} d={shapePath(stroke)} fill="none" stroke={strokeColor(stroke.color)} strokeWidth={stroke.width} strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </svg>
      </div>

      <footer className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 px-3 pt-2 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
        <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Cor">
          {PEN_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={draws(tool) && color === c}
              aria-label={c === 'ink' ? 'Tinta' : `Cor ${c}`}
              onClick={() => {
                setColor(c)
                if (!draws(tool)) setTool('pen')
              }}
              className={cx('size-8 rounded-full border-2 transition active:scale-90', draws(tool) && color === c ? 'border-accent-ink scale-110' : 'border-transparent')}
            >
              <span className="block size-full rounded-full border border-line" style={{ background: strokeColor(c) }} />
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Espessura">
          {PEN_WIDTHS.map((w) => (
            <button
              key={w}
              type="button"
              role="radio"
              aria-checked={width === w}
              aria-label={`Espessura ${w}`}
              onClick={() => {
                setWidth(w)
                if (!draws(tool)) setTool('pen')
              }}
              className={cx('flex size-9 items-center justify-center rounded-xl transition', width === w && draws(tool) ? 'bg-surface-2' : '')}
            >
              <span className="rounded-full bg-ink" style={{ width: Math.max(4, w / 1.5), height: Math.max(4, w / 1.5) }} />
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Ferramenta">
          {TOOLS.map(({ tool: t, label: name, icon: Icon }) => (
            <IconButton key={t} label={name} role="radio" aria-checked={tool === t} onClick={() => setTool(t)} className={cx(tool === t && 'bg-surface-2 text-accent-ink')}>
              <Icon size={20} />
            </IconButton>
          ))}
        </div>
      </footer>
      {Library && picking && (
        <Library
          onClose={() => setPicking(false)}
          onPick={(picked) => {
            // Brought in as one step, so Desfazer goes back to what was there.
            commit(picked.strokes)
            setBackground(picked.background ?? 'dots')
            setPicking(false)
          }}
        />
      )}
    </FullScreen>
  )
}
