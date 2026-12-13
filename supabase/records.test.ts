import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'

// Minimal stand-ins for what Supabase provides: the API roles, auth.users, auth.uid() and auth.jwt()
// (as Supabase defines it).
const SUPABASE_STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable
    as $$ select coalesce(nullif(current_setting('request.jwt.claim', true), ''), nullif(current_setting('request.jwt.claims', true), ''))::jsonb $$;
  grant usage on schema auth, public to anon, authenticated;
`

const USER_A = '00000000-0000-0000-0000-00000000000a'
const USER_B = '00000000-0000-0000-0000-00000000000b'
const CLAUDE = 'claude-client'
const migrationsDir = fileURLToPath(new URL('./migrations/', import.meta.url))

let pg: PGlite

async function applyMigrations() {
  for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    await pg.exec(readFileSync(migrationsDir + file, 'utf8'))
  }
}

/** Runs `sql` as `user`: signed in to the app, or through another app (OAuth) with its `client`. */
async function asUser<T>(user: string, sql: string, params: unknown[] = [], client?: string): Promise<T[]> {
  const claims = { sub: user, role: 'authenticated', ...(client && { client_id: client }) }
  await pg.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)`, [
    user,
    JSON.stringify(claims),
  ])
  await pg.exec('set role authenticated')
  try {
    return (await pg.query<T>(sql, params)).rows
  } finally {
    await pg.exec('reset role')
  }
}

const push = (user: string, items: object[], client?: string) =>
  asUser(user, 'select public.push_task_records($1::jsonb)', [JSON.stringify(items)], client)

interface Row {
  collection: string
  id: string
  data: { text: string }
  updated_at: number | string
  deleted: boolean
  rev: number | string
}

const records = (user: string, client?: string) =>
  asUser<Row>(user, 'select collection, id, data, updated_at, deleted, rev from public.task_records order by rev', [], client)

const bullet = (text: string, updatedAt: number, deleted = false, id = 'e1') => ({
  collection: 'entries',
  id,
  data: { text },
  updated_at: updatedAt,
  deleted,
})

beforeAll(async () => {
  pg = new PGlite()
  await pg.exec(SUPABASE_STUBS)
  await pg.exec(`insert into auth.users values ('${USER_A}'), ('${USER_B}')`)
  await applyMigrations()
})

describe('task_records migration', () => {
  it('stores pushed records for the logged-in user', async () => {
    await push(USER_A, [bullet('pagar o IPVA', 1000)])
    expect(await records(USER_A)).toEqual([expect.objectContaining({ id: 'e1', data: { text: 'pagar o IPVA' } })])
  })

  it('ignores a push older than the stored version', async () => {
    const [before] = await records(USER_A)
    await push(USER_A, [bullet('velho', 500)])
    const [after] = await records(USER_A)
    expect(after.data.text).toBe('pagar o IPVA')
    expect(Number(after.rev)).toBe(Number(before.rev))
  })

  it('applies a newer push and gives it a higher rev', async () => {
    const [before] = await records(USER_A)
    await push(USER_A, [bullet('pago', 2000, true)])
    const [after] = await records(USER_A)
    expect(after).toMatchObject({ data: { text: 'pago' }, deleted: true })
    expect(Number(after.rev)).toBeGreaterThan(Number(before.rev))
  })

  it('keeps each user’s records private', async () => {
    await push(USER_B, [bullet('do outro', 1000)])
    expect(await records(USER_B)).toEqual([expect.objectContaining({ data: { text: 'do outro' } })])
    expect((await records(USER_A))[0].data.text).toBe('pago')
  })

  it('rejects pushes without a logged-in user', async () => {
    await pg.exec('set role anon')
    try {
      await expect(pg.query('select public.push_task_records($1::jsonb)', ['[]'])).rejects.toThrow()
    } finally {
      await pg.exec('reset role')
    }
  })

  it('can run again', async () => {
    await applyMigrations()
    expect(await records(USER_A)).toHaveLength(1)
  })
})

describe('another app (the Claude connector of NoneFit or NoneCash)', () => {
  it('reads all of the user’s own records, and only theirs', async () => {
    await push(USER_A, [{ collection: 'reflections', id: 'day:2026-12-13', data: {}, updated_at: 1, deleted: false }])
    const rows = await records(USER_A, CLAUDE)
    expect(rows.map((r) => r.collection).sort()).toEqual(['entries', 'reflections'])
  })

  it('adds, changes and deletes nothing', async () => {
    await expect(
      asUser(USER_A, `insert into public.task_records (collection, id, data, updated_at) values ('entries', 'e2', '{}', 1)`, [], CLAUDE),
    ).rejects.toThrow()
    // A push of a newer version of a record that exists is an update: refused.
    await expect(push(USER_A, [bullet('mudado', 9999)], CLAUDE)).rejects.toThrow()
    await asUser(USER_A, `update public.task_records set deleted = false where id = 'e1'`, [], CLAUDE)
    await asUser(USER_A, `delete from public.task_records where id = 'e1'`, [], CLAUDE)
    expect((await records(USER_A)).find((r) => r.id === 'e1')).toMatchObject({ deleted: true, data: { text: 'pago' } })
  })
})
