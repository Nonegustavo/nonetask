# NoneTask

Bullet journal pessoal: anotar o dia em listas rápidas, cuidar do mês e guardar o que é para depois, no celular (Android) e no computador. É irmão do [NoneFit](https://github.com/Nonegustavo/fitness) e do [NoneCash](https://github.com/Nonegustavo/nonecash) e usa o mesmo projeto do Supabase e a mesma conta, com uma tabela só dele.

## Como funciona

- **Hoje:** a página do dia, sobre o pontilhado, e deslizando para o lado passa para o dia anterior ou o seguinte. Cada linha é uma anotação rápida: o sinal antes da caixa diz o tipo (tocar troca entre tarefa, evento e nota), ou se digita `. `, `o `, `- `; um evento ganha um campo de hora à parte. Os modificadores (`*` prioridade, `!` inspiração e os criados nos Ajustes) ficam na coluna antes do sinal: tocar no espaço vazio ali põe um, ou se digita o símbolo no começo da linha. Tocar no sinal da tarefa marca como feita.
- **Dos outros apps:** os treinos do dia e os hábitos do NoneFit, e as contas do NoneCash que vencem no dia, aparecem no topo da página, cada linha com o ícone do app de onde vem logo depois do sinal. No computador a página do dia tem duas colunas: as anotações do dia ficam na primeira, e o que vem dos outros apps sempre à vista na segunda. Marcar um hábito ou pagar uma conta ali marca também no app dele, e o que for marcado lá aparece aqui na próxima sincronização. Treinos só se leem (o NoneFit publica a agenda quando é aberto), e conta em débito automático ou no crédito se paga sozinha no NoneCash.
- **Repetir:** uma tarefa ou evento do dia pode se repetir todo dia, nos dias úteis (sem os feriados nacionais), em dias da semana ou todo mês. A cópia de cada dia aparece na página quando o dia chega (ou quando se abre um dia à frente), e a que ficar aberta não vai para a Revisão.
- **Lembretes:** no app do Android, tarefa e evento com hora tocam uma notificação na hora, ou alguns minutos antes (Ajustes > Lembretes). O celular guarda os da próxima semana, então tocam mesmo com o app fechado. Se a economia de bateria do celular segurar os lembretes (eles chegam juntos, horas depois), a mesma tela mostra o botão **Liberar**; no Xiaomi, mostra também o atalho para ligar o Início automático e deixar a Economia de bateria em Sem restrições.
- **Busca:** a lupa no alto de Hoje, Futuro, Revisão e Coleções (no computador, o menu ou Ctrl+K em qualquer tela) procura nas anotações, nas reflexões, nos nomes das coleções, nos anexos (o nome e o que foi dito nos áudios) e nos links, sem ligar para acentos. Uma letra errada passa quando nada tem a palavra como foi escrita, e uma data ("15/12", "março", "ontem") leva à página dela. Os filtros (abertas, concluídas, os sinais, eventos, notas, reflexões e período) se juntam entre si e com as palavras, e sozinhos listam tudo o que pegam. Uma anotação migrada ou que se repete aparece uma vez só, com as outras datas a um toque. Tocar no texto abre a página já na linha, e voltar acha a lista como estava; tocar no sinal abre as ações ali mesmo. No computador a página do resultado abre ao lado da lista, para ler e escrever: as setas passam pelos resultados, Enter abre a página inteira e Esc volta.
- **Revisão:** o que ficou aberto em dias ou meses que passaram aparece um de cada vez: já fiz, não vale mais, ou levar para hoje, amanhã, este mês ou um mês à frente. Levar uma tarefa copia ela para a página nova e marca a antiga com `>` (ou `<` quando vai para o futuro). Tarefa levada muitas vezes ganha uma marca de adiada. Embaixo ficam a reflexão do dia e, no fim e no começo do mês, a do mês, cada uma com uma pergunta para começar (dá para trocar a pergunta, mudar a lista ou desligar nos Ajustes).
- **Futuro:** este mês e os próximos 12, lidos dos próprios meses: a lista de cada mês e depois o que já tem dia marcado. No computador são duas colunas, alinhadas mês a mês: o nome do mês e a lista dele na primeira, o que tem dia marcado na segunda.
- **Meses que passaram:** a lista e a reflexão de cada um ficam numa página só dele, que a busca abre (pelo nome do mês ou por algo escrito nele).

## Rodar no computador

Precisa do Node 24 ou mais novo.

```bash
npm install
npm run dev
```

O app abre em http://localhost:5173.

- `npm test`: testes da lógica, da sincronização e do SQL do Supabase
- `npm run typecheck` e `npm run lint`: tipos e regras dos hooks
- `npm run build:pages`: gera o site em `dist/`
- `npm run build:android`: gera a versão do app Android e copia para `android/`

## Sincronização (Supabase)

O NoneTask usa o projeto do Supabase do NoneFit, com a mesma conta. Os dados ficam na tabela `task_records`, separada das do NoneFit e do NoneCash.

1. No Supabase, abra **SQL Editor**, cole o conteúdo de [`supabase/migrations/20261213000000_task_records.sql`](supabase/migrations/20261213000000_task_records.sql) e rode. Ele cria a tabela, as regras (cada usuário só vê os próprios registros, e os conectores do Claude só leem) e a função de envio. Pode ser rodado de novo sem estragar nada.
2. Crie o arquivo `.env.local` na raiz (modelo em [`.env.example`](.env.example)) com a URL do projeto e a **publishable key**, as mesmas do NoneFit:

   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

3. Abra **Ajustes** e entre com a mesma conta do NoneFit.

A publishable key pode ficar dentro do app: quem protege os dados é o login e as regras do banco.

## Conector do Claude

O Claude lê as páginas (dias, listas dos meses, os próximos meses, as tarefas abertas, o significado dos modificadores e as reflexões) e anota tarefas, eventos e notas, num dia, no mês ou num mês à frente, pela função [`supabase/functions/nonetask-mcp`](supabase/functions/nonetask-mcp/mcp.ts). Ela entra com o OAuth do próprio Supabase e usa o token do usuário: as regras do banco deixam o Claude ler tudo e só acrescentar anotações abertas, sem mudar nem apagar nada.

1. No **SQL Editor** do Supabase, rode [`supabase/migrations/20261214000000_claude_adds_bullets.sql`](supabase/migrations/20261214000000_claude_adds_bullets.sql) (pode rodar de novo).
2. Publique a função (o id do projeto é o `xxxx` de `https://xxxx.supabase.co`):

   ```bash
   npx supabase login
   npx supabase functions deploy nonetask-mcp --remote=xxxx --no-verify-jwt --use-api
   ```

3. No Claude, em **Configurações → Conectores → Adicionar conector personalizado**, use `https://xxxx.supabase.co/functions/v1/nonetask-mcp`.

A tela de autorização é a do NoneFit: ao conectar, a aprovação abre no NoneFit.

## Site (GitHub Pages)

Cada push na `main` publica o site em https://nonegustavo.github.io/nonetask/ e a versão que o app Android baixa sozinho ([`.github/workflows/pages.yml`](.github/workflows/pages.yml)). Para ligar:

1. Com o repositório público, em **Settings → Pages**, escolha **GitHub Actions** como origem.
2. Em **Settings → Secrets and variables → Actions → Variables**, crie `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` com os mesmos valores do `.env.local`.

## App Android

O app é o mesmo código web dentro do Capacitor (`android/`), com um atalho no ícone para anotar direto no dia e um widget para a tela inicial com a página de hoje e um botão de anotar (o app manda a semana à frente, então o widget vira o dia sozinho).

1. `npm run build:android`
2. Abra `android/` no Android Studio, ou rode `./gradlew assembleDebug` em `android/` com o Java do Android Studio.
3. Instale o APK pelo cabo (`adb install -r app/build/outputs/apk/debug/app-debug.apk`).

Depois disso, mudanças só no código web chegam ao celular sozinhas pelo site. Mudança no código nativo, no manifesto ou numa dependência `@capacitor/*` precisa de um APK novo.

## Ainda por vir

Coleções (listas soltas).
