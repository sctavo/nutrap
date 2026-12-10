/**
 * Copia la lógica de dominio de la app (src/domain y src/types/models.ts) a
 * functions/src/compartido, para que las Cloud Functions validen con
 * EXACTAMENTE las mismas reglas que la app. Se ejecuta antes de compilar.
 * No edites functions/src/compartido: se sobrescribe en cada build.
 */
const fs = require('fs');
const path = require('path');

const raiz = path.resolve(__dirname, '..', '..');
const destino = path.resolve(__dirname, '..', 'src', 'compartido');

fs.rmSync(destino, { recursive: true, force: true });
fs.mkdirSync(path.join(destino, 'domain'), { recursive: true });
fs.mkdirSync(path.join(destino, 'types'), { recursive: true });

for (const archivo of fs.readdirSync(path.join(raiz, 'src', 'domain'))) {
  if (archivo.endsWith('.ts'))
    fs.copyFileSync(path.join(raiz, 'src', 'domain', archivo), path.join(destino, 'domain', archivo));
}
fs.copyFileSync(path.join(raiz, 'src', 'types', 'models.ts'), path.join(destino, 'types', 'models.ts'));
console.log('Dominio copiado a functions/src/compartido');
