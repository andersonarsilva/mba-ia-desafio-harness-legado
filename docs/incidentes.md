# Registro de incidentes

Erros reais cometidos por agentes enquanto o harness do Balcão era instalado. Cada entrada traz o que aconteceu, a mudança no harness (gate, hook, script ou documento) que impede a repetição e o commit dessa mudança. Para conferir um commit: `git show --stat <hash>`.

Agente usado: Claude Code (Claude Opus 5.5).

## 1. Regra R1 configurada sem pegar porta numérica

- **O que aconteceu**: ao escrever a R1 (sem porta fixa fora de `config/`), o agente usou o seletor `Literal[value=/^(4000|5173|5432)$/]`. O esquery só aplica regex a valores do tipo string, então a porta numérica de `api/src/main.ts` (`process.env.PORT || 4000`) passava sem aviso. Os gates continuavam verdes para exatamente o caso que a regra existia para barrar. O erro foi percebido ao conferir, linha a linha, a saída da primeira rodada.
- **Mudança no harness**: o seletor passou a olhar o texto do literal (`Literal[raw=...]`), e a suíte versionada `harness/violacoes/` ganhou o exemplo `R1-b-porta-fixa-na-api`, que planta `export const PORTA_PADRAO = 4000`. Se a regra regredir, `bash harness/verificar.sh . "npm run gates" R1` acusa `NÃO BARRADA`. O `AGENTS.md` e o README mandam rodar essa suíte sempre que a configuração de um gate mudar.
- **Commit**: `fe439dd`

## 2. Edição com `sed` corrompeu a configuração do ESLint

- **O que aconteceu**: para ajustar o seletor da R1, o agente editou `eslint.config.mjs` com `sed`. As aspas do padrão substituído fecharam a string JavaScript no meio, e o arquivo deixou de carregar. A checagem rápida que o agente rodou em seguida (`npx eslint ... | grep R1`) não imprimiu nada, o que parecia "nenhuma violação". O erro só apareceu ao abrir o arquivo.
- **Mudança no harness**: o `AGENTS.md` passou a orientar que configuração de gate se edita com o editor, nunca com `sed`, e que depois as duas suítes (`kit-gates/verificar.sh` e `harness/verificar.sh`) precisam terminar com tudo `barrada`. Uma proteção do `scripts/gates.mjs` também cobre esse caso: uma ferramenta que sai com erro sem reportar violações reconhecíveis vira uma linha de violação (`G2 (eslint) falhou ao executar: ...`). Os gates nunca passam em silêncio.
- **Commit**: `a8f9371`

## 3. `npm uninstall` reescreveu o lockfile da api

- **O que aconteceu**: para tirar o `lodash` (dependência sem uso, G10), o agente rodou `npm uninstall lodash` em `api/`. O npm 11 aproveitou para regravar metadados de dezenas de pacotes sem relação com a remoção (acrescentou `"peer": true`). O `package-lock.json` saiu do comando com mais linhas do que antes, quando remover um pacote só deveria tirar linhas. O arquivo ficou na árvore de trabalho, pronto para entrar no commit, e o erro só foi notado pelo `git diff --stat` fora do esperado. O agente restaurou o lockfile e removeu apenas as 7 linhas do `lodash`. Com isso, o `npm ci` continuou aceitando o arquivo e o diff ficou mínimo.
- **Mudança no harness**: o `AGENTS.md` passou a dizer "use `npm ci`. Ao adicionar ou remover pacote, confira o diff do `package-lock.json`". O `npm start` instala só com `npm ci`, que falha se o lockfile não bater com o `package.json`, então um lockfile inconsistente aparece já na subida.
- **Commit**: `a8f9371`
