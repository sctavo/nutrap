/**
 * Jest — reglas de seguridad de Firestore (TC-INTEG-05, TC-AUTO-02)
 * Requiere el emulador de Firestore en localhost:8080:
 *   docker-compose up -d   o   npx firebase emulators:exec --only firestore "npm run test:reglas"
 */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests/reglas'],
  transform: { '^.+\\.(t|j)sx?$': '@swc/jest' },
  testTimeout: 20000,
};
