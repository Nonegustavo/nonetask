import { describe, expect, it } from 'vitest'
import { addBullet, configFor, handle, pageText, readPages, shiftMonth, type Backend, type NewRecord, type RecordQuery, type Row } from './mcp.ts'
import { publishableKey, supabaseBackend } from './supabase.ts'

// Synthetic data only.
const NOW = new Date('2026-12-14T15:00:00Z') // 12:00 of a Monday in Brasília

function fakeBackend(rows: Row[] = [], reflections: Row[] = [], settings: Row[] = [], collections: Row[] = []) {
  const added: NewRecord[] = []
  const queries: RecordQuery[] = []
  const backend: Backend = {
    async user(token) {
      return token === 'good' ? { id: 'u1' } : undefined
    },
    async records(_token, query) {
      queries.push(query)
      const source =
        query.collection === 'reflections' ? reflections : query.collection === 'settings' ? settings : query.collection === 'collections' ? collections : [...rows, ...added]
      const list = source.filter((row) => {
        const d = row.data
        if (query.log && d.log !== query.log) return false
        if (query.from && String(d.date) < query.from) return false
        if (query.to && String(d.date) > query.to) return false
        if (query.months && !query.months.includes(String(d.month))) return false
        if (query.fromMonth && String(d.month) < query.fromMonth) return false
        if (query.ids && !query.ids.includes(row.id)) return false
        if (query.openTasks && (d.type !== 'task' || d.status !== 'open')) return false
        return true
      })
      return list.slice(query.offset, query.offset + query.limit)
    },
    async add(_token, records) {
      if (records.some((r) => added.some((a) => a.id === r.id))) return false
      added.push(...records)
      return true
    },
  }
  return { backend, added, queries }
}

const entry = (id: string, data: Record<string, unknown>): Row => ({ id, data: { type: 'task', status: 'open', order: 0, migrationCount: 0, ...data } })
const text = (result: { content: { text: string }[] }) => result.content.map((c) => c.text).join('\n')

const PAGE: Row[] = [
  entry('a', { log: 'daily', date: '2026-12-14', text: 'Comprar pão', order: 0 }),
  entry('b', { log: 'daily', date: '2026-12-14', text: 'Reunião', type: 'event', time: '15:00', order: 1 }),
  entry('c', { log: 'daily', date: '2026-12-14', text: 'Levar o carro', status: 'done', priority: true, order: 2 }),
  entry('d', { log: 'daily', date: '2026-12-14', text: 'Pauta', type: 'note', parentId: 'b', order: 0 }),
  entry('e', { log: 'daily', date: '2026-12-13', text: 'Pagar o IPVA', status: 'migrated', order: 0 }),
  entry('f', { log: 'monthly', month: '2026-12', text: 'Renovar o seguro', migrationCount: 2, order: 0 }),
  entry('g', { log: 'future', month: '2027-02', text: 'Viagem', type: 'event', order: 0 }),
  entry('h', { log: 'monthly', month: '2027-02', text: 'Comprar as malas', order: 1 }),
  entry('i', { log: 'daily', date: '2027-02-10', text: 'Embarque', type: 'event', time: '07:00', order: 0 }),
]

describe('pages', () => {
  it('writes a page in the app’s order, with its signs and the bullets under their parents', () => {
    expect(pageText(PAGE.filter((row) => row.data.date === '2026-12-14') as never)).toEqual([
      '• Comprar pão',
      '○ 15:00 Reunião',
      '  – Pauta',
      '× * Levar o carro (feita)',
    ])
  })

  it('says what became of a task, and of an event only that it was called off', () => {
    const lines = pageText([
      entry('t', { text: 'Pagar a conta', status: 'cancelled', order: 0 }),
      entry('e', { text: 'Jantar', type: 'event', time: '20:00', status: 'cancelled', order: 1 }),
      entry('f', { text: 'Treino', type: 'event', status: 'done', order: 2 }),
      entry('n', { text: 'Lembrete', type: 'note', status: 'cancelled', order: 3 }),
    ] as never)
    expect(lines).toEqual(['• Pagar a conta (cancelada)', '○ 20:00 Jantar (cancelado)', '○ Treino', '– Lembrete'])
  })

  it('moves months across the year', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2027-01', -1)).toBe('2026-12')
  })
})

describe('ler_paginas', () => {
  it('reads today’s page, the month’s list and the reflection by default', async () => {
    const { backend } = fakeBackend(PAGE, [{ id: 'day:2026-12-14', data: { text: 'Dia corrido.' } }])
    const result = text(await readPages({}, 'good', backend, NOW))
    expect(result).toContain('Hoje é segunda, 14/12/2026')
    expect(result).toContain('## segunda, 14/12/2026 (hoje)\n• Comprar pão')
    expect(result).toContain('Reflexão: Dia corrido.')
    expect(result).toContain('## Mês de dezembro de 2026\n• Renovar o seguro (migrada 2×)')
    expect(result).not.toContain('Viagem')
  })

  it('reads a period and the months ahead, each month’s list and then its dated bullets', async () => {
    const { backend } = fakeBackend(PAGE)
    const result = text(await readPages({ de: '2026-12-13', ate: '2026-12-15', mes: false, futuro: true }, 'good', backend, NOW))
    expect(result).toContain('## domingo, 13/12/2026\n> Pagar o IPVA (migrada)')
    expect(result).toContain('## terça, 15/12/2026\n(página em branco)')
    expect(result).toContain('fevereiro de 2027:\n  ○ Viagem\n  • Comprar as malas\n  dia 10: ○ 07:00 Embarque')
    expect(result).not.toContain('Renovar o seguro')
    expect(result).not.toContain('janeiro de 2027:')
  })

  it('lists every open task with its page', async () => {
    const { backend } = fakeBackend(PAGE)
    const result = text(await readPages({ mes: false, abertas: true }, 'good', backend, NOW))
    expect(result).toContain('## Tarefas abertas (3)\nmês de dezembro de 2026: • Renovar o seguro (migrada 2×)\n14/12/2026: • Comprar pão\nmês de fevereiro de 2027: • Comprar as malas')
  })

  it('lists a collection’s open tasks by the collection’s name, after the dated ones', async () => {
    const rows = [
      ...PAGE,
      entry('c1', { log: 'collection', collection: 'livros', text: 'Comprar Duna' }),
      entry('c2', { log: 'collection', collection: 'sumida', text: 'Sem coleção' }),
    ]
    const { backend } = fakeBackend(rows, [], [], [{ id: 'livros', data: { title: 'Leituras', order: 0 } }])
    const result = text(await readPages({ mes: false, abertas: true }, 'good', backend, NOW))
    expect(result).toContain('## Tarefas abertas (5)')
    expect(result).toContain('mês de fevereiro de 2027: • Comprar as malas\ncoleção Leituras: • Comprar Duna\ncoleção sem nome: • Sem coleção')
    expect(result).not.toContain('?:')
  })

  it('shows the signifiers added in Ajustes, their meaning and the link to a NoneNote note', async () => {
    const rows = [entry('n', { log: 'daily', date: '2026-12-14', text: 'Gravar o vídeo', priority: true, marks: ['#'], note: { id: 'x', title: 'Roteiro' } })]
    const settings = [{ id: 'settings', data: { signifiers: [{ symbol: '*', meaning: 'Urgente' }, { symbol: '#', meaning: 'Ideia de vídeo' }] } }]
    const { backend } = fakeBackend(rows, [], settings)
    const result = text(await readPages({}, 'good', backend, NOW))
    expect(result).toContain('Modificadores: * Urgente, ! inspiração, # Ideia de vídeo.')
    expect(result).toContain('• *# Gravar o vídeo [veio da nota "Roteiro" do NoneNote]')
  })

  it('refuses a backwards or too long period', async () => {
    const { backend } = fakeBackend()
    expect((await readPages({ de: '2026-12-14', ate: '2026-12-01' }, 'good', backend, NOW)).isError).toBe(true)
    expect((await readPages({ de: '2026-01-01', ate: '2026-12-01' }, 'good', backend, NOW)).isError).toBe(true)
    expect((await readPages({ de: '14/12/2026' }, 'good', backend, NOW)).isError).toBe(true)
  })
})

describe('criar_registro', () => {
  it('adds an open task at the end of today’s page, as the app would', async () => {
    const { backend, added } = fakeBackend(PAGE)
    const result = await addBullet({ texto: '  Ligar para   o banco ' }, 'good', backend, NOW)
    expect(text(result)).toContain('Anotado: Tarefa "Ligar para o banco", na página de segunda, 14/12/2026 (hoje)')
    expect(added).toEqual([
      {
        collection: 'entries',
        id: expect.stringMatching(/^claude-[0-9a-f]{24}$/),
        data: { type: 'task', text: 'Ligar para o banco', log: 'daily', date: '2026-12-14', status: 'open', order: 3, migrationCount: 0 },
      },
    ])
  })

  it('schedules an event on a day, a task in this month’s list and one for a month ahead', async () => {
    const { backend, added } = fakeBackend(PAGE)
    await addBullet({ texto: 'Dentista', tipo: 'evento', dia: '2026-12-18', hora: '09:30', prioridade: true }, 'good', backend, NOW)
    await addBullet({ texto: 'Revisar o orçamento', mes: '2026-12' }, 'good', backend, NOW)
    await addBullet({ texto: 'Declarar o IR', mes: '2027-03' }, 'good', backend, NOW)
    expect(added.map((r) => r.data)).toEqual([
      expect.objectContaining({ type: 'event', log: 'daily', date: '2026-12-18', time: '09:30', priority: true, order: 0 }),
      expect.objectContaining({ type: 'task', log: 'monthly', month: '2026-12', order: 1 }),
      expect.objectContaining({ type: 'task', log: 'monthly', month: '2027-03', order: 0 }),
    ])
  })

  it('adds nothing twice for the same call', async () => {
    const { backend, added } = fakeBackend()
    await addBullet({ texto: 'Ligar para o banco' }, 'good', backend, NOW)
    expect(text(await addBullet({ texto: 'Ligar para o banco' }, 'good', backend, NOW))).toContain('Já estava anotado')
    expect(added).toHaveLength(1)
  })

  it('refuses a past month, a day too far, a bad time and a day with a month', async () => {
    const { backend, added } = fakeBackend()
    for (const args of [
      { texto: 'x', mes: '2026-11' },
      { texto: 'x', dia: '2028-01-01' },
      { texto: 'x', dia: '2026-10-01' },
      { texto: 'x', hora: '25:00' },
      { texto: 'x', dia: '2026-12-15', mes: '2026-12' },
      { texto: 'x', tipo: 'lembrete' },
      { texto: '   ' },
    ]) {
      expect((await addBullet(args, 'good', backend, NOW)).isError).toBe(true)
    }
    expect(added).toEqual([])
  })
})

describe('the protocol', () => {
  const config = configFor('https://ref.supabase.co')
  const post = (body: unknown, token = 'good') =>
    new Request(config.resource, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

  it('starts the sign-in without a token', async () => {
    const response = await handle(new Request(config.resource, { method: 'POST' }), config, fakeBackend().backend)
    expect(response.status).toBe(401)
    expect(response.headers.get('WWW-Authenticate')).toContain('oauth-protected-resource')
  })

  it('serves the protected resource metadata', async () => {
    const response = await handle(new Request(`${config.resource}/.well-known/oauth-protected-resource`), config, fakeBackend().backend)
    expect(await response.json()).toMatchObject({ resource: 'https://ref.supabase.co/functions/v1/nonetask-mcp', resource_name: 'NoneTask' })
  })

  it('lists the two tools and runs one', async () => {
    const { backend } = fakeBackend(PAGE)
    const list = (await (await handle(post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }), config, backend)).json()) as { result: { tools: { name: string }[] } }
    expect(list.result.tools.map((t) => t.name)).toEqual(['ler_paginas', 'criar_registro'])
    const call = (await (
      await handle(post({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'ler_paginas', arguments: {} } }), config, backend, () => NOW)
    ).json()) as { result: { content: { text: string }[] } }
    expect(call.result.content[0].text).toContain('Comprar pão')
  })

  it('refuses a token Auth refuses', async () => {
    expect((await handle(post({ jsonrpc: '2.0', id: 1, method: 'ping' }, 'bad'), config, fakeBackend().backend)).status).toBe(401)
  })
})

describe('supabaseBackend', () => {
  it('filters the bullets by log, days and months with the user’s token', async () => {
    const urls: string[] = []
    const fetcher = (async (url: string, init?: RequestInit) => {
      urls.push(url)
      expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer tok')
      return new Response('[{"id":"a","data":{"text":"oi"}}]', { status: 200 })
    }) as typeof fetch
    const backend = supabaseBackend('https://ref.supabase.co/', 'pk', fetcher)
    const rows = await backend.records('tok', { collection: 'entries', log: 'daily', from: '2026-12-01', to: '2026-12-14', offset: 0, limit: 10 })
    expect(rows).toEqual([{ id: 'a', data: { text: 'oi' } }])
    const query = decodeURIComponent(urls[0])
    expect(query).toContain('/rest/v1/task_records?')
    expect(query).toContain('data->>log=eq.daily')
    expect(query).toContain('data->>date=gte.2026-12-01')
    expect(query).toContain('data->>date=lte.2026-12-14')
    await backend.records('tok', { collection: 'entries', months: ['2026-12', '2027-01'], offset: 0, limit: 10 })
    expect(decodeURIComponent(urls[1])).toContain('data->>month=in.(2026-12,2027-01)')
    await backend.records('tok', { collection: 'entries', openTasks: true, offset: 0, limit: 10 })
    expect(decodeURIComponent(urls[2])).toContain('data->>type=eq.task&data->>status=eq.open')
  })

  it('takes the publishable key from the function’s environment', () => {
    expect(publishableKey((name) => (name === 'SUPABASE_PUBLISHABLE_KEYS' ? '{"default":"pk"}' : undefined))).toBe('pk')
    expect(publishableKey((name) => (name === 'SUPABASE_ANON_KEY' ? 'anon' : undefined))).toBe('anon')
  })
})
