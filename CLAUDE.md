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
- **Anotações** (`entries`): cada uma vive num dia (`log: 'daily'`, `date`), ou na lista de um mês (`monthly`, `month`), inclusive meses à frente. O antigo `future` ainda pode existir nos dados e conta como a lista do mês dele (`isOn`). Filhas apontam para a mãe (`parentId`) na mesma página.
- **Migrar é copiar:** a cópia nasce aberta na página nova (`originId`, `migratedFromId`, `migrationCount + 1`) e a original fica marcada `migrated` (ou `scheduled` quando vai para um mês à frente). A lógica pura fica em `src/features/journal/logic.ts`, com testes.
- **Grade da página:** cada linha tem a altura de um quadrado do pontilhado (`--g`, `src/index.css`), os sinais ocupam um quadrado e o recuo anda um quadrado por nível. Linha nova usa `g-line`/`g-cell` para não sair da grade. Duas colunas numa folha só no computador (`lg:g-cols`): a primeira tem um número inteiro de quadrados, e o que está nela para dois quadrados antes da segunda (`lg:pr-[calc(var(--g)*2)]`), porque o último é a margem dos sinais da segunda.
- **Tabela sincronizada nova:** entra em `SYNCED_TABLES` e ganha uma versão nova do Dexie em `src/db/schema.ts`. O esquema só ganha coisas.

## Telas

- **O que rola.** No celular só o conteúdo rola, entre as barras (`data-scroller`, `src/lib/scroll.ts`), e a página em si nunca faz bounce: nada de barra `fixed` por cima do conteúdo, nem de `window.scrollTo`/`scrollY` (usar `scrollScreen`, `scrollTop` e `screenScroller`). No computador quem rola é a página.
- **Largura no computador.** O app ocupa a janela toda, sem largura máxima. Folha do caderno (o dia, o Futuro, uma coleção, um mês) pede `wide="full"` à `Page` e vai de um lado ao outro; tela de ler ou de ajustar (Revisão, Ajustes, Lixeira) fica na coluna do meio. No celular nada muda.
- **Endereço de uma página** (`src/features/journal/address.ts`): `pageAddress` diz onde cada página abre. `?linha=<id>` (ou `linha=reflexao`) abre já na linha, à vista e tingida por um instante, mesmo dobrada ou escondida; `?busca=<a busca>` põe o "‹ Busca" acima do título. Link de uma página para outra passa por `useWithSearch`, para esse caminho de volta não se perder. `/mes/AAAA-MM` (a lista e a reflexão de um mês que passou) não está em menu nenhum: só a busca e o "Aparece em" das coleções levam a ela.
- **Busca** (`src/features/search`): a lógica é pura e tem testes (`search.ts` acha, `rows.ts` diz o que cada linha mostra). O que foi pedido mora no endereço; como a lista estava (`session.ts`) vale até se ir para outra tela.
- **Voltar do Android** (`src/lib/back.ts`): fecha o que está aberto (`role="dialog"` ou `data-closes-on-back`, pelo Esc), senão segue o `back` da `Page`, senão vai para a primeira tela, e dela sai do app. No app Android a navegação sempre troca o endereço (não empilha histórico).

## Servidor (Supabase)

- A tabela é `task_records`, com a função `push_task_records`. Chaves secretas ficam só nos segredos das funções.
- SQL novo é um arquivo em `supabase/migrations`, que pode rodar de novo sem estragar, com teste em `supabase/records.test.ts` (pglite) e o passo no README. Aplicar e publicar função são feitos à mão, com o OK do dono.
- Tokens de conectores (OAuth, `client_id`) leem `task_records` e só acrescentam anotações abertas (`entries`, `status: 'open'`): as regras restritivas do banco barram o resto, mudar e apagar. O conector do NoneTask é a função `supabase/functions/nonetask-mcp` (lógica em `mcp.ts`, testada pelo vitest; `index.ts` só no Deno).
- **Outros apps na página do dia:** hábitos e treinos do NoneFit (`records`: `habits`, `habitLogs`, e `taskAgenda`, que o NoneFit publica) e contas do NoneCash (`cash_records`: `bills`, `billPayments`) ficam numa cópia local (`mirror`, `src/features/linked`), puxada a cada sincronização. Marcar um hábito ou pagar uma conta grava na cópia e numa fila (`outbox`), que vai pelo `push_records`/`push_cash_records` com os mesmos ids e formatos que os apps usam. Nunca vira anotação do NoneTask.

## Android

- `applicationId` `io.github.nonegustavo.nonetask` e esquema `nonetask://`; plugins próprios em `android/app/src/main/java/io/github/nonegustavo/nonetask/`.
- **`native-level.json`:** um teste falha quando os fontes nativos mudam sem esse arquivo ser atualizado. Se o código web passou a depender do nativo novo, subir `level`; senão, só `node scripts/native-hash.mjs --write`.
