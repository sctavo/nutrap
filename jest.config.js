/**
 * Jest — pruebas unitarias del dominio (TC-AUTO-01)
 * Ejecutar: npm test      (con cobertura: npm run test:cobertura)
 * Las pruebas de reglas de Firestore usan otra configuración: jest.reglas.config.js
 */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests/unit'],
  transform: { '^.+\\.(t|j)sx?$': '@swc/jest' },
  collectCoverageFrom: ['src/domain/**/*.ts', 'src/services/openFoodFactsService.ts'],
  coverageThreshold: { global: { branches: 80, functions: 80, lines: 80, statements: 80 } },
};
