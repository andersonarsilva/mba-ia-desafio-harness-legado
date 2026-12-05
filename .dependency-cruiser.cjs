/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'G4',
      comment: 'A camada HTTP não fala com o banco: nada em api/src/http/ importa @prisma/client nem api/src/repositories/.',
      severity: 'error',
      from: { path: '^api/src/http/' },
      to: { path: ['^api/src/repositories/', '(^|/)(node_modules/)?(@prisma/client|\\.prisma/client)(/|$)'] },
    },
    {
      name: 'G6',
      comment: 'Serviços não conhecem o transporte: nada em api/src/services/ importa express, multer ou api/src/http/ (nem só tipo).',
      severity: 'error',
      from: { path: '^api/src/services/' },
      to: {
        path: [
          '^api/src/http/',
          '(^|/)(node_modules/)?(@types/)?(express|express-serve-static-core|multer)(/|$)',
        ],
      },
    },
    {
      name: 'G7',
      comment: 'O SDK da OpenAI só é usado dentro de api/src/integrations/.',
      severity: 'error',
      from: { path: '^(api|web)/', pathNot: '^api/src/integrations/' },
      to: { path: '(^|/)(node_modules/)?openai(/|$)' },
    },
    {
      name: 'G8',
      comment: 'O front não importa arquivos da API, nem só tipo.',
      severity: 'error',
      from: { path: '^web/' },
      to: { path: '^api/' },
    },
    {
      name: 'G9',
      comment: 'Sem imports circulares em api/src/ e web/src/.',
      severity: 'error',
      from: { path: '^(api|web)/src/' },
      to: { circular: true },
    },
    {
      name: 'R2',
      comment: 'O domínio é puro: api/src/domain/ não importa outras camadas nem pacotes.',
      severity: 'error',
      from: { path: '^api/src/domain/' },
      to: { pathNot: '^api/src/domain/' },
    },
  ],
  options: {
    tsPreCompilationDeps: true,
    detectProcessBuiltinModuleCalls: true,
    doNotFollow: { path: 'node_modules' },
    moduleSystems: ['cjs', 'es6', 'tsd'],
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.tsx', '.d.ts', '.mts', '.cts', '.js', '.mjs', '.cjs', '.jsx', '.json'],
      mainFields: ['types', 'typings', 'main', 'module'],
    },
  },
}
