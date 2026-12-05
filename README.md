# Balcão

Central de chamados. Clientes abrem chamados, uma IA faz a triagem (categoria e prioridade) em segundo plano, atendentes assumem, respondem e resolvem, e o admin acompanha as estatísticas.

- `api/`: API em Express + Prisma (Postgres) e o worker de triagem, que é um processo separado.
- `web/`: front em React + Vite.
- `blackbox/`: testes caixa-preta da API (o contrato HTTP).
- `scripts/`, `.githooks/`, `harness/` e as configurações na raiz: o harness (subida, gates e hook).

Agentes de código começam pelo [AGENTS.md](AGENTS.md).

## Como rodar

### Pré-requisitos

- Linux ou macOS (no Windows, use o WSL)
- Node.js 22 ou superior (LTS)
- Docker com `docker compose`
- Git

Não é preciso instalar mais nada nem copiar `.env`: a subida cuida disso.

### Comandos

Todos rodam na raiz do repositório.

| O que | Comando |
|---|---|
| Subir tudo (banco, migrations, seed, API, worker e front) | `npm start` |
| Derrubar o que a subida desta cópia iniciou | `npm stop` |
| Rodar os gates | `npm run gates` |

O `npm start` pode ser rodado de novo a qualquer momento, sem derrubar antes: ele reaproveita o que já está no ar, reaplica as migrations e a seed (que é idempotente) e informa os endereços de novo.

### O que a subida informa

```
Balcão no ar (cópia copia-a-3f2c1a)
  API:     http://localhost:4000
  Front:   http://localhost:5173
  Banco:   balcao_copia_a_3f2c1a em localhost:5432 (postgresql://balcao:balcao@localhost:5432/balcao_copia_a_3f2c1a)
  Anexos:  /caminho/da/copia/.balcao/uploads
  Logs:    /caminho/da/copia/.balcao/logs
Para derrubar esta cópia: npm stop
```

A primeira cópia usa as portas 4000 (API), 5173 (front) e 5432 (Postgres), se estiverem livres. A próxima usa 4010, 5183 e 5442, e assim por diante, em blocos de 10. A porta 3000 nunca é usada.

### Várias cópias ao mesmo tempo

Cada clone ou worktree é uma cópia independente, com as suas portas, o seu Postgres, o seu banco, a sua pasta de anexos, o seu worker e um front que conversa só com a API dela:

```bash
git worktree add ../copia-b
cd ../copia-b
npm start
```

Derrubar uma cópia (`npm stop` dentro dela) não afeta as outras.

### Testes

- **Unitários** (sem banco): `npm --prefix api test`. Ficam ao lado do código, em `api/src/**/*.test.ts`.
- **Caixa-preta**, com a cópia no ar: `cd blackbox && npm ci && API_URL=<API> npm test`, onde `<API>` é a URL da API informada pelo `npm start`.
- **Integração** (usam o banco `balcao_test` no Postgres da cópia, cujo endereço o `npm start` grava em `api/.env` como `DATABASE_URL_TEST`). Na primeira vez, crie e migre esse banco, trocando `<id>` pelo nome da cópia que o `npm start` informa:

  ```bash
  docker exec balcao-<id>-db-1 psql -U balcao -d postgres -c "CREATE DATABASE balcao_test"
  cd api
  DATABASE_URL=$(grep ^DATABASE_URL_TEST= .env | cut -d= -f2-) npx prisma migrate deploy
  npm run test:integration
  ```

### IA

Por padrão a API usa o modo fake, que classifica os chamados por palavras-chave e não precisa de chave nenhuma. Para usar a OpenAI, edite `api/.env` com `AI_MODE=openai` e `OPENAI_API_KEY=<sua chave>`, e rode `npm stop && npm start`. O `npm start` preserva esses dois valores.

### Problemas comuns

- **Uma porta está ocupada por outro programa**: o `npm start` escolhe o próximo bloco livre sozinho. Não mate processos que não são seus.
- **Chamado fica "Em triagem" para sempre**: o worker caiu. Veja `.balcao/logs/worker.log` e rode `npm start` de novo, que sobe só o que estiver parado.
- **`P1001: Can't reach database server`**, com o container no ar: alguma rota do host (uma VPN, por exemplo) cobre a sub-rede da rede Docker. Cada cópia usa `10.231.<bloco>.0/24`; confira com `ip route` (Linux) ou `netstat -rn` (macOS).
- **Erro de CORS no navegador**: abra o front pelo endereço `http://localhost:<porta>` que o `npm start` informou, e não por `127.0.0.1`.
- **Começar do zero**: `npm stop` e depois `docker volume rm balcao-<id>_pgdata`. Isso apaga os dados desta cópia.

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Gates

`npm run gates` roda todas as verificações em paralelo, sem parar na primeira falha. No fim, imprime uma linha por violação com o ID da regra e o arquivo (para dependência sem uso, também o nome do pacote) e sai com código diferente de zero se qualquer regra falhar:

```
G4 api/src/http/routes/stats.ts (→ api/src/repositories/prisma.ts)
G10 api/package.json lodash (dependencies)
```

Uma ferramenta que quebre sem reportar nada reconhecível também vira uma linha de violação: os gates nunca passam em silêncio.

### Regras

| Regra | O que barra | Ferramenta |
|---|---|---|
| G1 | Erro de tipo em `api/` e `web/` | `tsc --noEmit` (com o `tsconfig` de cada pacote) |
| G2 | Erro ou warning de lint em `api/` e `web/`, incluindo `any` explícito e variável ou import sem uso | ESLint + typescript-eslint, `--max-warnings 0` |
| G3 | Teste unitário da API (`api/src/**/*.test.ts`) falhando | vitest |
| G4 | `api/src/http/` importando `@prisma/client` ou `api/src/repositories/` | dependency-cruiser |
| G5 | `process.env` fora de `api/src/config/`; `import.meta.env` fora de `web/src/config/` | ESLint (`no-restricted-syntax`) |
| G6 | `api/src/services/` importando express, multer ou `api/src/http/`, inclusive só tipo | dependency-cruiser |
| G7 | Pacote `openai` importado fora de `api/src/integrations/` | dependency-cruiser |
| G8 | `web/` importando arquivos de `api/`, inclusive só tipo | dependency-cruiser |
| G9 | Import circular em `api/src/` ou `web/src/` | dependency-cruiser |
| G10 | Arquivo, export (inclusive de tipo) ou dependência declarada sem uso em `api/` e `web/` | knip |
| R1 | Endereço ou porta fixa (`localhost`, `127.0.0.1`, `0.0.0.0`, `4000`, `5173`, `5432`) em `api/src/` ou `web/src/` fora de `config/` | ESLint (`no-restricted-syntax`) |
| R2 | `api/src/domain/` importando outra camada ou qualquer pacote | dependency-cruiser |

Detalhes que fazem as regras valerem de verdade:

- **Imports só de tipo** (G4, G6, G8): o dependency-cruiser roda com `tsPreCompilationDeps: true`. Sem essa opção, `import type` e `import('express').Request` somem da análise. Também são pegos `require`, `import()` dinâmico e re-export.
- **G5 em qualquer forma**: a regra barra o acesso a qualquer propriedade `env`, não só a `process.env` literal. Com isso pega `process['env']`, `const { env } = process`, `globalThis.process.env`, `import { env } from 'node:process'` e `import.meta['env']`.
- **Supressão não funciona**: o ESLint roda com `noInlineConfig`, então um `eslint-disable` não desliga regra nenhuma. Não há `@ts-ignore` nem `@ts-expect-error` no código, e nenhum arquivo de `api/src/` ou `web/src/` está excluído das ferramentas. A única exceção é `config/`, que a G5 e a R1 definem.

### Regras próprias

**R1, sem endereço fixo.** Na primeira tentativa de rodar duas cópias, o que quebrou foi o que tinha endereço fixo dos dois lados: o CORS da API aceitava só `http://localhost:5173` e o front chamava `http://localhost:4000` em três lugares. Uma segunda cópia ficava com o front falando com a API da primeira. A R1 garante que portas e URLs venham da configuração, que cada cópia preenche com os seus valores.

**R2, domínio puro.** `api/src/domain/` guarda os tipos e as constantes que todas as camadas compartilham. Se o domínio importar serviço, repositório ou pacote, qualquer camada que use um tipo de domínio passa a arrastar essas dependências, e é por esse caminho que nascem os ciclos (G9) e os vazamentos de camada (G4, G6).

**Como aplicar os exemplos de violação.** Os exemplos ficam versionados em `harness/violacoes/` (`R1-a-url-fixa-no-front`, `R1-b-porta-fixa-na-api`, `R2-a-dominio-importa-servico`, `R2-b-dominio-importa-pacote`), no mesmo formato do `kit-gates/`. Com `git status` limpo:

```bash
bash harness/verificar.sh . "npm run gates" R1
bash harness/verificar.sh . "npm run gates" R2
```

O script planta cada exemplo, roda os gates, confere a linha `R1 <arquivo>` (ou `R2 <arquivo>`) e desfaz tudo. Para aplicar um exemplo à mão:

```bash
cp harness/violacoes/R1-a-url-fixa-no-front/arquivos/web/src/api/url-fixa.ts.modelo web/src/api/url-fixa.ts
npm run gates        # falha com "R1 web/src/api/url-fixa.ts"
rm web/src/api/url-fixa.ts
```

### Verificando os próprios gates

- `bash kit-gates/verificar.sh . "npm run gates"`: o kit oficial, que planta violações de G1 a G10.
- `bash harness/verificar.sh . "npm run gates"`: 35 variações próprias, que são outras formas de escrever as mesmas violações, mais os exemplos de R1 e R2.

Rode as duas sempre que mexer na configuração de uma ferramenta: uma opção errada pode desligar uma regra sem aviso.

### Hook

O `npm start` configura `git config core.hooksPath .githooks`. O hook `.githooks/pre-commit` roda os gates (tipos com `tsc` e lint com ESLint, além do resto) e bloqueia o commit se algum falhar.

## Decisões

### Como as cópias foram isoladas

- **Identidade da cópia**: vem do caminho da pasta (nome mais hash), então dois clones ou worktrees nunca se confundem. O estado fica em `.balcao/state.json`, ignorado pelo Git.
- **Portas**: blocos de 10 a partir de 4000, 5173 e 5432, escolhidos entre os livres e gravados no estado, para que a próxima subida reaproveite os mesmos.
- **Banco**: um Postgres por cópia. Cada cópia tem o seu projeto Docker Compose (`balcao-<id>`), o seu volume e um banco com o nome da cópia (`balcao_<id>`). A sub-rede Docker também é por cópia (`10.231.<bloco>.0/24`), porque o Docker escolhe sub-redes sem olhar as rotas do host e uma VPN chegou a sequestrar uma delas. Postgres por cópia, e não compartilhado, deixa o `npm stop` derrubar tudo o que a cópia subiu sem tocar nas outras.
- **Anexos**: em `<cópia>/.balcao/uploads`.
- **Configuração**: o `npm start` gera `api/.env` com a porta, a URL do banco, a pasta de anexos e o `CORS_ORIGIN` da cópia, e passa `VITE_API_URL` ao front. O código lê tudo isso só em `api/src/config/` e `web/src/config/`.
- **Processos**: API, worker e front rodam em segundo plano, cada um no seu grupo de processos, com log em `.balcao/logs/`. O `npm stop` encerra esses grupos (incluindo os filhos do `tsx` e do `vite`) e roda `docker compose down` sem `-v`, que mantém os dados.
- **Subida repetível**: seed idempotente (só cria o que falta); dependências instaladas com `npm ci` apenas quando o lockfile muda; `prisma generate` explícito, porque versões recentes do npm não rodam scripts de instalação sem aprovação.

### Como as violações que já existiam foram corrigidas

Os gates foram escritos primeiro, com o código ainda vermelho (87 violações), e a refatoração seguiu a lista deles. A suíte caixa-preta passou antes e depois de cada bloco.

- **G4**: as rotas viraram fábricas que recebem serviços prontos, e a montagem fica em `api/src/main.ts`. Health e estatísticas, que consultavam o Prisma direto, ganharam serviço e repositório próprios.
- **G5 e R1**: toda a configuração da API está em `api/src/config/env.ts`, com os mesmos valores padrão de antes. A da IA está em `api/src/config/ai.ts`, que carrega sem banco, para os testes unitários da IA rodarem sem `DATABASE_URL`. A do front está em `web/src/config/env.ts`.
- **G6**: os serviços lançam `AppError` (de `services/`), e a camada HTTP traduz o erro para a resposta. O `AttachmentService` recebe o arquivo enviado, não o `Request` do Express.
- **G7**: a rota de sugestão instanciava a OpenAI. Agora usa o `SuggestionService`, que recebe a função de sugestão de `api/src/integrations/ai-client.ts`.
- **G8**: o front declara os próprios tipos em vez de importá-los da API.
- **G9**: `formatTicketRef` passou para `notification-service`, o que quebrou o ciclo com `ticket-service`.
- **G2**: os `any` foram trocados por tipos de domínio, `unknown` com checagem e tipos do Prisma nos repositórios.
- **G10**: saíram `api/src/utils/legacy-sla.ts`, `lodash`, `axios` e os exports sem uso.

As respostas da API foram comparadas com as da versão anterior em 25 cenários, incluindo todos os erros, e são idênticas.

### O que mudou na documentação para agentes

O `CLAUDE.md` antigo mandava rodar `npm run migrate` (que não existia), citava pastas que não existem (`api/src/controllers`, `api/tests`, `web/src/store`), mandava usar `any` e axios e proibia mudar as portas. Ele agora só aponta para o [AGENTS.md](AGENTS.md).

O `AGENTS.md` é um índice curto: como subir, derrubar e rodar os gates, as contas da seed, as regras de camada e onde está o detalhe. Todo comando citado nele foi executado. Cada erro de agente vira uma mudança no harness (gate, hook, script ou documento), registrada em [docs/incidentes.md](docs/incidentes.md).

## Registro de incidentes

[docs/incidentes.md](docs/incidentes.md)
