// The NoneTask connector's side of MCP: Streamable HTTP with plain JSON answers and no sessions, behind
// OAuth (Supabase Auth's OAuth 2.1 server, the same project as NoneFit and NoneCash). The Supabase calls
// come in as `Backend`, so the tests run all of this without Deno or the network. Claude reads the pages
// of the journal (the days, the months' lists, the months ahead, the open tasks, the signifiers and the
// reflections) and adds bullets, as new
// records only: the database's rules (supabase/migrations/20261214000000_claude_adds_bullets.sql) let its
// token do nothing else.
import { dayIn, dayText, isClock, isDayKey, shiftDay } from './dates.ts'

/** The newest MCP version first; an `initialize` asking for another one gets the first. */
export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

/** What Claude asks Supabase Auth for. Scopes don't limit the database (the RLS does): one it accepts. */
export const SCOPE = 'email'

export interface McpConfig {
  /** The connector's address, as added in Claude: https://<ref>.supabase.co/functions/v1/nonetask-mcp */
  resource: string
  /** Supabase Auth's issuer: https://<ref>.supabase.co/auth/v1 */
  authorizationServer: string
}

export const configFor = (supabaseUrl: string): McpConfig => {
  const base = supabaseUrl.replace(/\/+$/, '')
  return { resource: `${base}/functions/v1/nonetask-mcp`, authorizationServer: `${base}/auth/v1` }
}

/** A record as the app keeps it: its id and its data. */
export interface Row<T = Record<string, unknown>> {
  id: string
  data: T
}

/** Records of one collection, not deleted. */
export interface RecordQuery {
  collection: 'entries' | 'reflections' | 'settings' | 'collections'
  /** Bullets of one log only: daily, monthly or future. */
  log?: 'daily' | 'monthly' | 'future'
  /** Bullets of the days `from`–`to` (data.date). */
  from?: string
  to?: string
  /** Bullets of these months (data.month). */
  months?: string[]
  /** Bullets of this month and the ones after it. */
  fromMonth?: string
  ids?: string[]
  /** Only the tasks still open. */
  openTasks?: boolean
  offset: number
  limit: number
}

export interface NewRecord {
  collection: 'entries'
  id: string
  data: Record<string, unknown>
}

/** The project's API, called with the user's own token. */
export interface Backend {
  /** The user the token belongs to; undefined when Supabase Auth refuses it. Throws when Auth can't be reached. */
  user(token: string): Promise<{ id: string } | undefined>
  records(token: string, query: RecordQuery): Promise<Row[]>
  /** Adds the records as new ones; false when their ids are there already (the same call twice). */
  add(token: string, records: NewRecord[], updatedAt: number): Promise<boolean>
}

/** The database refused a write by its rules: the connector's SQL isn't applied yet. */
export class RefusedWrite extends Error {}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Expose-Headers': 'www-authenticate, mcp-session-id',
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', ...headers } })

const metadataUrl = (config: McpConfig) => `${config.resource}/.well-known/oauth-protected-resource`

/** RFC 9728: where Claude learns which authorization server signs it in. */
export const protectedResource = (config: McpConfig) => ({
  resource: config.resource,
  authorization_servers: [config.authorizationServer],
  scopes_supported: [SCOPE],
  bearer_methods_supported: ['header'],
  resource_name: 'NoneTask',
})

function unauthorized(config: McpConfig, invalid: boolean): Response {
  const challenge = [
    ...(invalid ? ['error="invalid_token"', 'error_description="O acesso venceu ou foi revogado."'] : []),
    `resource_metadata="${metadataUrl(config)}"`,
    `scope="${SCOPE}"`,
  ]
  return json(
    { error: invalid ? 'invalid_token' : 'unauthorized', error_description: 'Entre com a sua conta do NoneTask.' },
    401,
    { 'WWW-Authenticate': `Bearer ${challenge.join(', ')}` },
  )
}

const bearer = (req: Request): string | undefined => /^Bearer\s+(\S+)\s*$/i.exec(req.headers.get('Authorization') ?? '')?.[1]

interface ToolResult {
  content: { type: 'text'; text: string }[]
  isError?: boolean
}

const toolError = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true })
const toolText = (...texts: string[]): ToolResult => ({ content: texts.map((text) => ({ type: 'text' as const, text })) })

const RETRY = 'Não foi possível ler os dados no servidor do app. Tente de novo em instantes.'

const MONTH_PATTERN = '^\\d{4}-(0[1-9]|1[0-2])$'
const DAY_PATTERN = '^\\d{4}-\\d{2}-\\d{2}$'
const CLOCK_PATTERN = '^([01]\\d|2[0-3]):[0-5]\\d$'

export const isMonthKey = (value: string): boolean => /^\d{4}-(0[1-9]|1[0-2])$/.test(value)

/** `month` moved by `months` (back when negative). */
export function shiftMonth(month: string, months: number): string {
  const [year, m] = month.split('-').map(Number)
  const index = year * 12 + (m - 1) + months
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

/** "dezembro de 2026" */
export const monthLabel = (month: string): string => `${MONTHS[Number(month.slice(5, 7)) - 1]} de ${month.slice(0, 4)}`

/** "domingo, 13/12/2026" */
export const dayLabel = (day: string): string => `${WEEKDAYS[new Date(`${day}T12:00:00Z`).getUTCDay()]}, ${dayText(day)}`

// --- Reading the pages -----------------------------------------------------------------------------

/** A bullet as the app keeps it (src/db/types.ts, Entry). */
export interface EntryData {
  type?: string
  text?: string
  log?: string
  date?: string
  month?: string
  /** The collection of a collection's bullet (its id). */
  collection?: string
  status?: string
  priority?: boolean
  inspiration?: boolean
  time?: string
  /** Other signifiers, by their symbol. */
  marks?: unknown
  /** The NoneNote note the bullet was sent from. */
  note?: { id?: unknown; title?: unknown }
  parentId?: string
  order?: number
  migrationCount?: number
}

/** The signifiers written before a bullet, in the app's order: * and ! first, then the ones added in Ajustes. */
export function marksOf(data: EntryData): string {
  const extra = Array.isArray(data.marks) ? data.marks.filter((m): m is string => typeof m === 'string' && m !== '*' && m !== '!') : []
  return `${data.priority ? '*' : ''}${data.inspiration ? '!' : ''}${extra.join('')}`
}

/** The signifiers and what each one means, as set in the app's Ajustes. */
export function legendOf(settings: Record<string, unknown> | undefined): string {
  const meanings = new Map<string, string>([
    ['*', 'prioridade'],
    ['!', 'inspiração'],
  ])
  const saved = Array.isArray(settings?.signifiers) ? (settings.signifiers as unknown[]) : []
  for (const item of saved) {
    if (!item || typeof item !== 'object') continue
    const { symbol, meaning } = item as Record<string, unknown>
    if (typeof symbol !== 'string' || !symbol || symbol.length > 8) continue
    const text = typeof meaning === 'string' ? meaning.replace(/\s+/g, ' ').trim().slice(0, 60) : ''
    meanings.set(symbol, text || meanings.get(symbol) || symbol)
  }
  return [...meanings].map(([symbol, meaning]) => `${symbol} ${meaning}`).join(', ')
}

const SIGNS: Record<string, string> = { done: '×', migrated: '>', scheduled: '<' }

/** What became of a task, in words. */
const BECAME: Record<string, string> = {
  done: ' (feita)',
  migrated: ' (migrada)',
  scheduled: ' (agendada para um mês à frente)',
  cancelled: ' (cancelada)',
}

/** One bullet as a line of the page: its sign, its marks, its time and text, and what became of it. */
export function bulletLine(entry: Row<EntryData>, depth: number): string {
  const { data } = entry
  const sign = data.type === 'event' ? '○' : data.type === 'note' ? '–' : (SIGNS[data.status ?? ''] ?? '•')
  const marks = marksOf(data)
  // Of an event, only that it was called off: it must not read as one still to come.
  const status = data.type === 'task' ? (BECAME[data.status ?? ''] ?? '') : data.type === 'event' && data.status === 'cancelled' ? ' (cancelado)' : ''
  const carried = data.type === 'task' && data.status === 'open' && (data.migrationCount ?? 0) > 0 ? ` (migrada ${data.migrationCount}×)` : ''
  const title = typeof data.note?.title === 'string' ? data.note.title.replace(/\s+/g, ' ').trim().slice(0, 80) : ''
  const note = data.note ? (title ? ` [veio da nota "${title}" do NoneNote]` : ' [veio de uma nota do NoneNote]') : ''
  return `${'  '.repeat(depth)}${sign} ${marks ? `${marks} ` : ''}${data.time ? `${data.time} ` : ''}${data.text ?? ''}${status}${carried}${note}`
}

/** A page's bullets in the app's order: each one after its parent, children in their order. */
export function pageText(entries: Row<EntryData>[]): string[] {
  const ids = new Set(entries.map((e) => e.id))
  const byOrder = (a: Row<EntryData>, b: Row<EntryData>) => (a.data.order ?? 0) - (b.data.order ?? 0) || a.id.localeCompare(b.id)
  const children = new Map<string | undefined, Row<EntryData>[]>()
  for (const entry of entries) {
    const parent = entry.data.parentId && ids.has(entry.data.parentId) ? entry.data.parentId : undefined
    children.set(parent, [...(children.get(parent) ?? []), entry])
  }
  const lines: string[] = []
  const walk = (parent: string | undefined, depth: number) => {
    for (const entry of [...(children.get(parent) ?? [])].sort(byOrder)) {
      lines.push(bulletLine(entry, depth))
      if (depth < 20) walk(entry.id, depth + 1)
    }
  }
  walk(undefined, 0)
  return lines
}

/** A bullet of a month's own list: the monthly log, or the older future log (now the same list). */
const isMonthList = (row: Row): boolean => row.data.log === 'monthly' || row.data.log === 'future'

/** The most days one answer brings, and the most text. */
export const MAX_DAYS = 62
export const PAGE_CHARS = 50_000
const CHUNK = 500

async function all(token: string, backend: Backend, query: Omit<RecordQuery, 'offset' | 'limit'>): Promise<Row[]> {
  const rows: Row[] = []
  for (let offset = 0; ; offset += CHUNK) {
    const page = await backend.records(token, { ...query, offset, limit: CHUNK })
    rows.push(...page)
    if (page.length < CHUNK) return rows
  }
}

export const READ_TOOL = {
  name: 'ler_paginas',
  title: 'Ler páginas',
  description:
    'Lê o bullet journal do usuário no app NoneTask: as páginas dos dias (o que anotou, as tarefas e o que foi feito), a lista de tarefas de cada mês, os próximos 12 meses (a lista de cada mês e o que já tem dia marcado neles), todas as tarefas ainda abertas em qualquer página, e as reflexões de cada dia e mês. Sinais: • tarefa, × feita, > migrada, < agendada para um mês à frente, ○ evento, – nota; antes do sinal vêm os modificadores (* prioridade, ! inspiração e os que ele criou; a resposta traz o significado de cada um). Recuo = item dentro do de cima. [veio da nota …] = enviado de uma nota do NoneNote. Os treinos, hábitos e contas que o app mostra vêm do NoneFit e do NoneCash e não estão aqui.',
  inputSchema: {
    type: 'object',
    properties: {
      de: { type: 'string', pattern: DAY_PATTERN, description: 'O primeiro dia, AAAA-MM-DD. Sem ele, hoje no horário de Brasília.' },
      ate: { type: 'string', pattern: DAY_PATTERN, description: `O último dia, AAAA-MM-DD, até ${MAX_DAYS} dias depois de "de". Sem ele, o mesmo dia de "de".` },
      mes: { type: 'boolean', default: true, description: 'Trazer também a lista de tarefas dos meses do período.' },
      futuro: { type: 'boolean', default: false, description: 'Trazer também os próximos 12 meses: a lista de cada mês e os itens com dia marcado neles.' },
      abertas: { type: 'boolean', default: false, description: 'Trazer também todas as tarefas ainda abertas, de qualquer dia ou mês, com a página de cada uma.' },
    },
    additionalProperties: false,
  },
  annotations: { title: 'Ler páginas', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}

export async function readPages(args: unknown, token: string, backend: Backend, now: Date): Promise<ToolResult> {
  const input = (args ?? {}) as Record<string, unknown>
  for (const value of [input.de, input.ate]) {
    if (value !== undefined && (typeof value !== 'string' || !isDayKey(value))) return toolError('As datas vão no formato AAAA-MM-DD, como 2026-12-14.')
  }
  for (const value of [input.mes, input.futuro, input.abertas]) {
    if (value !== undefined && typeof value !== 'boolean') return toolError('mes, futuro e abertas são true ou false.')
  }
  const today = dayIn(now)
  const from = (input.de as string | undefined) ?? (input.ate as string | undefined) ?? today
  const to = (input.ate as string | undefined) ?? from
  if (from > to) return toolError(`O período começa (${dayText(from)}) depois de acabar (${dayText(to)}).`)
  if (shiftDay(from, MAX_DAYS - 1) < to) return toolError(`São no máximo ${MAX_DAYS} dias por vez; peça o resto em outra chamada.`)
  const withMonth = input.mes !== false
  const withFuture = input.futuro === true
  const withOpen = input.abertas === true

  const days: string[] = []
  for (let day = from; day <= to; day = shiftDay(day, 1)) days.push(day)
  const months = [...new Set(days.map((day) => day.slice(0, 7)))]
  const current = today.slice(0, 7)
  const ahead = Array.from({ length: 12 }, (_, i) => shiftMonth(current, i + 1))

  let daily: Row[], monthly: Row[], futureLists: Row[], futureDays: Row[], open: Row[], reflections: Row[], settings: Row[], collections: Row[]
  try {
    ;[daily, monthly, futureLists, futureDays, open, reflections, settings, collections] = await Promise.all([
      all(token, backend, { collection: 'entries', log: 'daily', from, to }),
      // A month's list is what was written for it, the older future log's bullets included.
      withMonth ? all(token, backend, { collection: 'entries', months }) : Promise.resolve([]),
      withFuture ? all(token, backend, { collection: 'entries', months: ahead }) : Promise.resolve([]),
      withFuture ? all(token, backend, { collection: 'entries', log: 'daily', from: `${ahead[0]}-01`, to: `${ahead.at(-1)}-31` }) : Promise.resolve([]),
      withOpen ? all(token, backend, { collection: 'entries', openTasks: true }) : Promise.resolve([]),
      all(token, backend, { collection: 'reflections', ids: [...days.map((day) => `day:${day}`), ...(withMonth ? months.map((month) => `month:${month}`) : [])] }),
      all(token, backend, { collection: 'settings', ids: ['settings'] }),
      // The names of the collections, for their open tasks.
      withOpen ? all(token, backend, { collection: 'collections' }) : Promise.resolve([]),
    ])
  } catch (error) {
    console.error('nonetask-mcp: read failed', error instanceof Error ? error.message : error)
    return toolError(RETRY)
  }

  const reflection = (id: string) => {
    const text = String(reflections.find((row) => row.id === id)?.data.text ?? '').trim()
    return text ? [`Reflexão: ${text}`] : []
  }
  const sections: string[][] = []
  for (const day of days) {
    const entries = daily.filter((row) => row.data.date === day) as Row<EntryData>[]
    const lines = [...pageText(entries), ...reflection(`day:${day}`)]
    sections.push([`## ${dayLabel(day)}${day === today ? ' (hoje)' : ''}`, ...(lines.length ? lines : ['(página em branco)'])])
  }
  if (withMonth) {
    for (const month of months) {
      const entries = monthly.filter((row) => row.data.month === month && isMonthList(row)) as Row<EntryData>[]
      const lines = [...pageText(entries), ...reflection(`month:${month}`)]
      sections.push([`## Mês de ${monthLabel(month)}`, ...(lines.length ? lines : ['(nenhuma tarefa do mês)'])])
    }
  }
  if (withFuture) {
    const lines = ahead.flatMap((month) => {
      const list = pageText(futureLists.filter((row) => row.data.month === month && isMonthList(row)) as Row<EntryData>[])
      const dated = (futureDays.filter((row) => String(row.data.date ?? '').startsWith(month)) as Row<EntryData>[])
        .sort((a, b) => String(a.data.date).localeCompare(String(b.data.date)) || String(a.data.time ?? '').localeCompare(String(b.data.time ?? '')) || (a.data.order ?? 0) - (b.data.order ?? 0))
        .map((row) => `dia ${String(row.data.date).slice(8, 10)}: ${bulletLine(row, 0)}`)
      return list.length || dated.length ? [`${monthLabel(month)}:`, ...[...list, ...dated].map((line) => `  ${line}`)] : []
    })
    sections.push(['## Próximos 12 meses (a lista de cada mês, depois o que tem dia marcado)', ...(lines.length ? lines : ['(nada anotado para os meses à frente)'])])
  }
  if (withOpen) {
    // A collection's tasks have no day or month: they come after the dated ones, by the collection's name.
    const titles = new Map(collections.map((row) => [row.id, String(row.data.title ?? '').trim()]))
    const collectionName = (row: Row<EntryData>) => titles.get(String(row.data.collection ?? '')) || 'sem nome'
    const where = (row: Row<EntryData>) =>
      row.data.log === 'daily' ? String(row.data.date ?? '') : row.data.log === 'collection' ? collectionName(row) : String(row.data.month ?? '')
    const label = (row: Row<EntryData>) =>
      row.data.log === 'collection'
        ? `coleção ${collectionName(row)}`
        : row.data.log === 'daily' && isDayKey(where(row))
          ? dayText(where(row))
          : isMonthKey(where(row))
            ? `mês de ${monthLabel(where(row))}`
            : '?'
    const rows = (open as Row<EntryData>[])
      .filter((row) => row.data.type === 'task' && row.data.status === 'open')
      .sort(
        (a, b) =>
          Number(a.data.log === 'collection') - Number(b.data.log === 'collection') ||
          where(a).localeCompare(where(b)) ||
          (a.data.order ?? 0) - (b.data.order ?? 0),
      )
    sections.push([`## Tarefas abertas (${rows.length})`, ...(rows.length ? rows.map((row) => `${label(row)}: ${bulletLine(row, 0)}`) : ['(nenhuma tarefa aberta)'])])
  }

  const legend = `Modificadores: ${legendOf(settings.find((row) => row.id === 'settings')?.data)}.`
  const lead = `NoneTask, ${from === to ? dayText(from) : `de ${dayText(from)} a ${dayText(to)}`}. Hoje é ${dayLabel(today)} no horário de Brasília. ${legend}`
  let text = [lead, ...sections.map((section) => section.join('\n'))].join('\n\n')
  if (text.length > PAGE_CHARS) text = `${text.slice(0, PAGE_CHARS)}\n\n(Resposta cortada: peça um período menor.)`
  return toolText(text)
}

// --- Adding a bullet -------------------------------------------------------------------------------

const TYPES: Record<string, string> = { tarefa: 'task', evento: 'event', nota: 'note' }
const TYPE_NAMES: Record<string, string> = { task: 'Tarefa', event: 'Evento', note: 'Nota' }
export const MAX_DAYS_BACK = 31
export const MAX_DAYS_AHEAD = 366
export const MAX_MONTHS_AHEAD = 24

export const ADD_TOOL = {
  name: 'criar_registro',
  title: 'Criar ou agendar no NoneTask',
  description:
    'Anota uma tarefa, um evento ou uma nota no bullet journal do usuário (app NoneTask), como a anotação rápida do app: na página de um dia, ou na lista de tarefas de um mês (o atual ou um mês à frente). Use quando ele pedir para anotar, lembrar, agendar ou planejar algo. Sem dia nem mês, vai para a página de hoje. Depois, conte onde ficou. Concluir, editar, migrar ou apagar é no app.',
  inputSchema: {
    type: 'object',
    properties: {
      texto: { type: 'string', minLength: 1, maxLength: 300, description: 'O que anotar, curto, como numa lista: "Ligar para o banco".' },
      tipo: { type: 'string', enum: Object.keys(TYPES), default: 'tarefa', description: 'tarefa (•), evento (○) ou nota (–).' },
      dia: { type: 'string', pattern: DAY_PATTERN, description: `O dia, AAAA-MM-DD, para pôr na página desse dia. De ${MAX_DAYS_BACK} dias atrás até ${MAX_DAYS_AHEAD} à frente.` },
      mes: {
        type: 'string',
        pattern: MONTH_PATTERN,
        description: `Sem dia: o mês, AAAA-MM, para pôr na lista de tarefas desse mês (o atual ou até ${MAX_MONTHS_AHEAD} à frente). No app, os meses à frente aparecem na página Futuro.`,
      },
      hora: { type: 'string', pattern: CLOCK_PATTERN, description: 'A hora, HH:MM, de um evento ou de uma tarefa com horário.' },
      prioridade: { type: 'boolean', default: false, description: 'Marca com * (importante).' },
    },
    required: ['texto'],
    additionalProperties: false,
  },
  annotations: { title: 'Criar ou agendar no NoneTask', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
}

/** An id from the call itself, so the same call sent twice finds its bullet there and adds nothing. */
async function idOf(parts: unknown[]): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(parts))))
  return `claude-${[...bytes.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('')}`
}

export async function addBullet(args: unknown, token: string, backend: Backend, now: Date): Promise<ToolResult> {
  const input = (args ?? {}) as Record<string, unknown>
  const text = typeof input.texto === 'string' ? input.texto.replace(/\s+/g, ' ').trim() : ''
  if (!text || text.length > 300) return toolError('O texto vai como texto, de 1 a 300 letras.')
  const typeName = input.tipo ?? 'tarefa'
  if (typeof typeName !== 'string' || !TYPES[typeName]) return toolError(`O tipo é um destes: ${Object.keys(TYPES).join(', ')}.`)
  const type = TYPES[typeName]
  if (input.hora !== undefined && (typeof input.hora !== 'string' || !isClock(input.hora))) return toolError('A hora vai no formato HH:MM, como 07:30.')
  if (input.prioridade !== undefined && typeof input.prioridade !== 'boolean') return toolError('prioridade é true ou false.')
  if (input.dia !== undefined && input.mes !== undefined) return toolError('Diga o dia ou o mês, não os dois.')

  const today = dayIn(now)
  const current = today.slice(0, 7)
  let place: { log: 'daily'; date: string } | { log: 'monthly'; month: string }
  if (input.mes !== undefined) {
    const month = input.mes
    if (typeof month !== 'string' || !isMonthKey(month)) return toolError('O mês vai no formato AAAA-MM, como 2027-01.')
    if (month < current) return toolError(`${monthLabel(month)} já passou. Para um dia que passou, use dia.`)
    if (month > shiftMonth(current, MAX_MONTHS_AHEAD)) return toolError(`Só dá para guardar até ${MAX_MONTHS_AHEAD} meses à frente.`)
    // A month ahead is that month's own list, as the app keeps it now.
    place = { log: 'monthly', month }
  } else {
    const day = input.dia ?? today
    if (typeof day !== 'string' || !isDayKey(day)) return toolError('O dia vai no formato AAAA-MM-DD, como 2026-12-14.')
    if (day < shiftDay(today, -MAX_DAYS_BACK)) return toolError(`Só dá para anotar até ${MAX_DAYS_BACK} dias atrás; o resto vai pelo app.`)
    if (day > shiftDay(today, MAX_DAYS_AHEAD)) return toolError(`Só dá para anotar até ${MAX_DAYS_AHEAD} dias à frente; para depois, use o mês.`)
    place = { log: 'daily', date: day }
  }

  // At the end of the page, after its last bullet, as the app adds one.
  let siblings: Row[]
  try {
    siblings =
      place.log === 'daily'
        ? await all(token, backend, { collection: 'entries', log: 'daily', from: place.date, to: place.date })
        : (await all(token, backend, { collection: 'entries', months: [place.month] })).filter(isMonthList)
  } catch (error) {
    console.error('nonetask-mcp: read before add failed', error instanceof Error ? error.message : error)
    return toolError(RETRY)
  }
  const top = siblings.filter((row) => !row.data.parentId)
  const order = top.reduce((max, row) => Math.max(max, Number(row.data.order) || 0), -1) + 1

  const priority = input.prioridade === true
  const time = input.hora as string | undefined
  const id = await idOf([place, type, text, time, priority])
  const data: Record<string, unknown> = {
    type,
    text,
    ...place,
    status: 'open',
    order,
    migrationCount: 0,
    ...(priority && { priority: true }),
    ...(time && { time }),
  }

  let fresh: boolean
  try {
    fresh = await backend.add(token, [{ collection: 'entries', id, data }], now.getTime())
  } catch (error) {
    console.error('nonetask-mcp: write failed', error instanceof Error ? error.message : error)
    if (error instanceof RefusedWrite) return toolError('O servidor do app não deixou anotar: falta aplicar no Supabase o SQL do conector do NoneTask (veja o README do app).')
    return toolError('Não foi possível anotar no servidor do app. Tente de novo em instantes: o que já tiver sido gravado não se repete.')
  }
  const where =
    place.log === 'daily'
      ? `na página de ${dayLabel(place.date)}${place.date === today ? ' (hoje)' : ''}`
      : place.month === current
        ? `na lista de tarefas de ${monthLabel(place.month)}`
        : `na lista de tarefas de ${monthLabel(place.month)} (no app, na página Futuro)`
  const what = `${TYPE_NAMES[type]} "${text}"${time ? ` às ${time}` : ''}${priority ? ', com prioridade' : ''}, ${where}`
  return toolText(fresh ? `Anotado: ${what}. Aparece no app na próxima sincronização.` : `Já estava anotado: ${what}. Nada foi repetido.`)
}

const TOOLS = [READ_TOOL, ADD_TOOL]

const RUNS: Record<string, (args: unknown, token: string, backend: Backend, now: Date) => Promise<ToolResult>> = {
  [READ_TOOL.name]: readPages,
  [ADD_TOOL.name]: addBullet,
}

// --- JSON-RPC --------------------------------------------------------------------------------------

type Id = string | number | null

interface Message {
  jsonrpc?: unknown
  id?: unknown
  method?: unknown
  params?: unknown
}

const rpcError = (id: Id, code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } })
const rpcResult = (id: Id, result: unknown) => ({ jsonrpc: '2.0', id, result })

export const INSTRUCTIONS =
  'Dados do NoneTask, o bullet journal pessoal do usuário: as páginas dos dias, a lista de tarefas de cada mês e os meses à frente. Para saber o que ele tem para fazer, o que anotou ou fez num dia, leia com ler_paginas (abertas: true traz todas as tarefas ainda abertas). Quando ele pedir para anotar, lembrar, agendar ou planejar algo no NoneTask, use criar_registro.'

async function answer(message: Message, token: string, backend: Backend, now: Date): Promise<object | undefined> {
  const isRequest = typeof message.id === 'string' || typeof message.id === 'number'
  if (message.jsonrpc !== '2.0' || (typeof message.method !== 'string' && !isRequest)) return rpcError(isRequest ? (message.id as Id) : null, -32600, 'Invalid Request')
  if (typeof message.method !== 'string' || !isRequest) return undefined
  const id = message.id as Id
  const params = (message.params ?? {}) as Record<string, unknown>
  switch (message.method) {
    case 'initialize': {
      const asked = params.protocolVersion
      return rpcResult(id, {
        protocolVersion: typeof asked === 'string' && PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'nonetask', title: 'NoneTask', version: '1.0.0' },
        instructions: INSTRUCTIONS,
      })
    }
    case 'ping':
      return rpcResult(id, {})
    case 'tools/list':
      return rpcResult(id, { tools: TOOLS })
    case 'tools/call': {
      const run = typeof params.name === 'string' && Object.prototype.hasOwnProperty.call(RUNS, params.name) ? RUNS[params.name] : undefined
      if (!run) return rpcError(id, -32602, `Unknown tool: ${String(params.name)}`)
      return rpcResult(id, await run(params.arguments, token, backend, now))
    }
    case 'resources/list':
      return rpcResult(id, { resources: [] })
    case 'resources/templates/list':
      return rpcResult(id, { resourceTemplates: [] })
    case 'prompts/list':
      return rpcResult(id, { prompts: [] })
    default:
      return rpcError(id, -32601, `Method not found: ${message.method}`)
  }
}

/** The function's whole HTTP side: the resource metadata, the sign-in check and the MCP endpoint. */
export async function handle(req: Request, config: McpConfig, backend: Backend, now: () => Date = () => new Date()): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  const { pathname } = new URL(req.url)
  if (pathname.includes('/.well-known/oauth-protected-resource')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return json({ error: 'Use GET.' }, 405, { Allow: 'GET, OPTIONS' })
    return json(protectedResource(config))
  }
  const token = bearer(req)
  if (!token) return unauthorized(config, false)
  let user: { id: string } | undefined
  try {
    user = await backend.user(token)
  } catch (error) {
    console.error('nonetask-mcp: auth check failed', error instanceof Error ? error.message : error)
    return json({ error: 'Não foi possível conferir o login no Supabase.' }, 503)
  }
  if (!user) return unauthorized(config, true)
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405, { Allow: 'POST, OPTIONS' })
  const version = req.headers.get('MCP-Protocol-Version')
  if (version && !PROTOCOL_VERSIONS.includes(version)) return json(rpcError(null, -32600, `Unsupported MCP-Protocol-Version: ${version}`), 400)
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return json(rpcError(null, -32700, 'Parse error'), 400)
  }
  const at = now()
  if (Array.isArray(body)) {
    if (body.length === 0) return json(rpcError(null, -32600, 'Invalid Request'), 400)
    const answers = (await Promise.all(body.map((m) => answer(m as Message, token, backend, at)))).filter((a) => a !== undefined)
    return answers.length > 0 ? json(answers) : new Response(null, { status: 202, headers: CORS })
  }
  if (typeof body !== 'object' || body === null) return json(rpcError(null, -32600, 'Invalid Request'), 400)
  const result = await answer(body as Message, token, backend, at)
  return result ? json(result) : new Response(null, { status: 202, headers: CORS })
}
