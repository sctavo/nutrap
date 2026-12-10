// ESLint (flat config) — reglas recomendadas de Expo (TC-AUTO-05, RNF-12)
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'functions/*', 'coverage/*', '.expo/*'],
  },
]);
