# NoneTask: guia para quem mexe no código

Bullet journal pessoal de um usuário só, em português do Brasil, irmão do NoneFit e do NoneCash (mesmo jeito de montar, mesmo projeto do Supabase, tabela própria). O [README.md](README.md) explica a instalação.

## Comandos

- `npm run typecheck`, `npm run lint` e `npm test`: rodar os três antes de qualquer commit.
- `npm run build:android`: gera a versão do app Android e copia para `android/`.

## Publicar

- Cada push na `main` publica o site e a versão que o app Android baixa sozinho. Nada vai para a `main`, para o Supabase (SQL, funções) ou para o celular sem o dono pedir.
- Mensagens de commit em português: uma frase dizendo o que mudou para quem usa.
- O repositório é público: nenhum dado pessoal real em teste, exemplo ou commit. Testes usam dados inventados.

## Dados

- **Local-first.** Tudo é gravado no IndexedDB (Dexie, `src/db`) e sincronizado depois. Gravar sempre por `save`, `patch`, `mutate`, `remove` e `restore` de `src/db/repo.ts`, ou pelas funções de `src/features/journal/store.ts`. Apagar é lógico (`deleted: 1`).
- **Anotações** (`entries`): cada uma vive num dia (`log: 'daily'`, `date`), na lista de um mês (`monthly`, `month`) ou no futuro (`future`, `month`). Filhas apontam para a mãe (`parentId`) na mesma página.
- **Migrar é copiar:** a cópia nasce aberta na página nova (`originId`, `migratedFromId`, `migrationCount + 1`) e a original fica marcada `migrated` (ou `scheduled` quando vai para o futuro). A lógica pura fica em `src/features/journal/logic.ts`, com testes.
- **Tabela sincronizada nova:** entra em `SYNCED_TABLES` e ganha uma versão nova do Dexie em `src/db/schema.ts`. O esquema só ganha coisas.

## Servidor (Supabase)

- A tabela é `task_records`, com a função `push_task_records`. Chaves secretas ficam só nos segredos das funções.
- SQL novo é um arquivo em `supabase/migrations`, que pode rodar de novo sem estragar, com teste em `supabase/records.test.ts` (pglite) e o passo no README. Aplicar e publicar função são feitos à mão, com o OK do dono.
- Tokens de conectores de outros apps (OAuth, `client_id`) só leem `task_records`: as regras restritivas do banco barram inserir, mudar e apagar.

## Android

- `applicationId` `io.github.nonegustavo.nonetask` e esquema `nonetask://`; plugins próprios em `android/app/src/main/java/io/github/nonegustavo/nonetask/`.
- **`native-level.json`:** um teste falha quando os fontes nativos mudam sem esse arquivo ser atualizado. Se o código web passou a depender do nativo novo, subir `level`; senão, só `node scripts/native-hash.mjs --write`.
