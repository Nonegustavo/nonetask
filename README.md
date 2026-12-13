# NoneTask

Bullet journal pessoal: anotar o dia em listas rápidas, cuidar do mês e guardar o que é para depois, no celular (Android) e no computador. É irmão do [NoneFit](https://github.com/Nonegustavo/fitness) e do [NoneCash](https://github.com/Nonegustavo/nonecash) e usa o mesmo projeto do Supabase e a mesma conta, com uma tabela só dele.

## Como funciona

- **Hoje:** a página do dia. Cada linha é uma anotação rápida: `. ` ou nada para tarefa, `o ` para evento, `- ` para nota, `* ` para importante, `! ` para ideia, e um horário opcional (`14:30`, `9h`). Tocar no sinal da tarefa marca como feita.
- **Revisão:** o que ficou aberto em dias ou meses que passaram, e o que estava guardado para este mês, aparece um de cada vez: já fiz, não vale mais, ou levar para hoje, amanhã, este mês ou um mês à frente. Levar uma tarefa copia ela para a página nova e marca a antiga com `>` (ou `<` quando vai para o futuro). Tarefa levada muitas vezes ganha uma marca de adiada.
- **Mês:** o calendário do mês com os eventos de cada dia e a lista de tarefas do mês.
- **Futuro:** os próximos 12 meses, para guardar o que é para depois.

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

1. No Supabase, abra **SQL Editor**, cole o conteúdo de [`supabase/migrations/20261213000000_task_records.sql`](supabase/migrations/20261213000000_task_records.sql) e rode. Ele cria a tabela, as regras (cada usuário só vê os próprios registros, e os conectores dos outros apps só leem) e a função de envio. Pode ser rodado de novo sem estragar nada.
2. Crie o arquivo `.env.local` na raiz (modelo em [`.env.example`](.env.example)) com a URL do projeto e a **publishable key**, as mesmas do NoneFit:

   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

3. Abra **Ajustes** e entre com a mesma conta do NoneFit.

A publishable key pode ficar dentro do app: quem protege os dados é o login e as regras do banco.

## Site (GitHub Pages)

Cada push na `main` publica o site em https://nonegustavo.github.io/nonetask/ e a versão que o app Android baixa sozinho ([`.github/workflows/pages.yml`](.github/workflows/pages.yml)). Para ligar:

1. Com o repositório público, em **Settings → Pages**, escolha **GitHub Actions** como origem.
2. Em **Settings → Secrets and variables → Actions → Variables**, crie `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` com os mesmos valores do `.env.local`.

## App Android

O app é o mesmo código web dentro do Capacitor (`android/`), com um atalho no ícone para anotar direto no dia.

1. `npm run build:android`
2. Abra `android/` no Android Studio, ou rode `./gradlew assembleDebug` em `android/` com o Java do Android Studio.
3. Instale o APK pelo cabo (`adb install -r app/build/outputs/apk/debug/app-debug.apk`).

Depois disso, mudanças só no código web chegam ao celular sozinhas pelo site. Mudança no código nativo, no manifesto ou numa dependência `@capacitor/*` precisa de um APK novo.

## Ainda por vir

Widget do dia no Android, lembretes no horário da anotação, rotinas, coleções (listas soltas) e o conector do Claude.
