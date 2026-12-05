import js from '@eslint/js'
import tseslint from 'typescript-eslint'

// G5 is enforced on any access to a property named `env`, not only on `process.env`, so aliases such as
// `const p = process; p.env`, `globalThis.process.env`, `require('node:process').env` and `const { env } = import.meta`
// are caught as well. Config folders are the only exception, as the rule itself defines.
const envAccess = (where) => [
  { selector: "MemberExpression[property.name='env']", message: `[G5] ${where}` },
  { selector: "MemberExpression[computed=true][property.value='env']", message: `[G5] ${where}` },
  { selector: "ObjectPattern > Property[key.name='env']", message: `[G5] ${where}` },
  { selector: "ObjectPattern > Property[key.value='env']", message: `[G5] ${where}` },
  { selector: "ImportDeclaration[source.value=/^(node:)?process$/]", message: `[G5] ${where}` },
]

const fixedAddress = [
  {
    selector: 'Literal[value=/localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0/]',
    message: '[R1] Endereço fixo no código: leia de config/ (cada cópia tem as suas portas e URLs).',
  },
  {
    selector: 'TemplateElement[value.raw=/localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0/]',
    message: '[R1] Endereço fixo no código: leia de config/ (cada cópia tem as suas portas e URLs).',
  },
  {
    selector: 'Literal[raw=/^.?(4000|5173|5432).?$/]',
    message: '[R1] Porta fixa no código: leia de config/ (cada cópia tem as suas portas).',
  },
]

const apiEnvRule = envAccess('process.env só pode ser lido em api/src/config/.')
const webEnvRule = envAccess('import.meta.env só pode ser lido em web/src/config/.')

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', '**/.balcao/**'] },
  {
    files: ['api/**/*.{ts,mts,cts}', 'web/**/*.{ts,tsx,mts}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    linterOptions: { reportUnusedDisableDirectives: 'error', noInlineConfig: true },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { args: 'after-used', argsIgnorePattern: '^_', caughtErrors: 'all' }],
    },
  },
  {
    files: ['api/src/**/*.ts'],
    ignores: ['api/src/config/**'],
    rules: { 'no-restricted-syntax': ['error', ...apiEnvRule, ...fixedAddress] },
  },
  {
    files: ['web/src/**/*.{ts,tsx}'],
    ignores: ['web/src/config/**'],
    rules: { 'no-restricted-syntax': ['error', ...webEnvRule, ...fixedAddress] },
  },
)
