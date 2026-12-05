# AGENTS.md: Balcão

Central de chamados: API (Express + Prisma + Postgres), worker de triagem e front (React + Vite).
Este arquivo é o índice. O detalhe está nos arquivos citados no fim.

## Ambiente (Node 22+ e Docker)
- Subir tudo, na raiz: `npm start`. Instala dependências com `npm ci`, sobe um Postgres só desta cópia,
  migra, roda a seed (idempotente) e sobe API, worker e front. Imprime URLs, banco e pasta de anexos.
- Rodar `npm start` de novo é seguro: reaproveita o que já está no ar.
- Derrubar esta cópia: `npm stop`. Não afeta outras cópias. Nunca use `kill -9` em processo que não é seu.
- Outra cópia isolada (portas, banco, anexos e worker próprios): `git worktree add ../outra && cd ../outra && npm start`.
- Descartar uma cópia de vez (o `npm stop` preserva os dados): `npm stop`, depois `docker volume rm balcao-<id>_pgdata`
  (`<id>` = nome da cópia impresso pelo `npm start`) e, se for worktree, `git worktree remove ../outra` na cópia principal.
- Estado e logs da cópia ficam em `.balcao/` (logs em `.balcao/logs/`, criados pelo `npm start`).
- A IA roda em modo fake por padrão, sem chave.

## Contas da seed
| Papel | E-mail | Senha |
|---|---|---|
| admin | admin@balcao.dev | Admin@123 |
| atendente | agente@balcao.dev | Agente@123 |
| cliente | cliente@balcao.dev | Cliente@123 |

## Provar que não quebrou
- `npm run gates`: roda tudo e termina com uma linha `REGRA arquivo` por violação. Precisa passar.
- O hook `.githooks/pre-commit` roda os mesmos gates e bloqueia o commit.
- Contrato da API: `cd blackbox && npm ci && API_URL=<API> npm test`, com `<API>` = URL da API impressa pelo `npm start`.
- Testes unitários (sem banco, ao lado do código em `api/src/**/*.test.ts`): `npm --prefix api test`.

## Regras de camada (os gates barram)
- `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/` (G4).
  A rota recebe serviço pronto; a montagem fica em `api/src/main.ts`.
- `api/src/services/` não importa express, multer nem `api/src/http/`, nem só tipo (G6).
  Erro de negócio: `AppError` de `api/src/services/errors.ts`.
- `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` (G5).
  Endereço e porta fixos também só nessas pastas (R1).
- `openai` só em `api/src/integrations/` (G7). Nada em `web/` importa de `api/` (G8).
- `api/src/domain/` não importa outras camadas nem pacotes (R2).
- Sem `any` e sem import ou variável sem uso (G2); sem ciclo (G9); sem arquivo, export ou dependência sem uso (G10).
- Não vale esconder: nada de `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`,
  nem tirar arquivo das ferramentas. Corrija o código.

## Cuidados que já custaram caro (ver `docs/incidentes.md`)
- Dependências: use `npm ci`. Ao adicionar ou remover pacote, confira o diff do `package-lock.json`.
- Mexeu em configuração de gate? Edite com o editor (não com `sed`) e rode as duas suítes abaixo.
  As duas exigem `git status` limpo e precisam terminar com tudo `barrada`:
  `bash kit-gates/verificar.sh . "npm run gates"` e `bash harness/verificar.sh . "npm run gates"`.

## Onde está o detalhe
- `README.md`: como rodar, cada gate e sua ferramenta, decisões e problemas comuns.
- `docs/incidentes.md`: erros de agentes e a mudança no harness que impede cada um.
- `harness/violacoes/`: violações de exemplo, inclusive das regras próprias R1 e R2
  (aplique uma regra com `bash harness/verificar.sh . "npm run gates" R1`).
- Configuração dos gates: `scripts/gates.mjs`, `eslint.config.mjs`, `.dependency-cruiser.cjs`, `knip.json`.
- Subida e derrubada: `scripts/start.mjs`, `scripts/stop.mjs`, `docker-compose.yml`.
