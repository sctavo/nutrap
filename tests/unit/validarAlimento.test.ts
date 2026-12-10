/**
 * Ingreso manual de alimentos — HU-1.02
 * Caso: TC-FUNC-04 (análisis de valores límite)
 */
import { validarAlimento, leerNumero, KCAL_MAX_REGISTRO } from '../../src/domain/validarAlimento';

const VALIDO = { nombre: 'Pechuga de pollo 100 g', kcal: '165', proteina: '31', carbohidratos: '0', grasas: '3,6' };

describe('TC-FUNC-04 · validarAlimento', () => {
  it('acepta el caso válido del plan', () => {
    expect(validarAlimento(VALIDO)).toEqual({
      ok: true,
      valor: { nombre: 'Pechuga de pollo 100 g', calorias: 165, proteina: 31, carbohidratos: 0, grasas: 3.6 },
    });
  });

  test.each<[string, Partial<typeof VALIDO>, keyof typeof VALIDO]>([
    ['nombre vacío', { nombre: '   ' }, 'nombre'],
    ['nombre de más de 80 caracteres', { nombre: 'x'.repeat(81) }, 'nombre'],
    ['kcal vacías', { kcal: '' }, 'kcal'],
    ['kcal = -1', { kcal: '-1' }, 'kcal'],
    ['proteína = -0,1', { proteina: '-0,1' }, 'proteina'],
    ['kcal = "abc"', { kcal: 'abc' }, 'kcal'],
    ['kcal = 5.001 (sobre el límite)', { kcal: '5001' }, 'kcal'],
    ['grasas = 1.001 g', { grasas: '1001' }, 'grasas'],
  ])('rechaza %s', (_n, cambio, campo) => {
    const r = validarAlimento({ ...VALIDO, ...cambio });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores[campo]).toBeTruthy();
  });

  test.each<[string, Partial<typeof VALIDO>, number]>([
    ['coma decimal: "12,5" = 12,5', { kcal: '12,5' }, 12.5],
    ['punto decimal: "12.5" = 12,5', { kcal: '12.5' }, 12.5],
    ['5.000 kcal (límite exacto)', { kcal: '5000' }, KCAL_MAX_REGISTRO],
    ['0 kcal (agua o té)', { kcal: '0' }, 0],
  ])('acepta %s', (_n, cambio, kcal) => {
    const r = validarAlimento({ ...VALIDO, ...cambio });
    expect(r.ok && r.valor.calorias).toBe(kcal);
  });

  it('los macros vacíos cuentan como 0 g', () => {
    const r = validarAlimento({ nombre: 'Agua', kcal: '0', proteina: '', carbohidratos: '', grasas: '' });
    expect(r).toEqual({ ok: true, valor: { nombre: 'Agua', calorias: 0, proteina: 0, carbohidratos: 0, grasas: 0 } });
  });

  it('informa todos los campos con error a la vez', () => {
    const r = validarAlimento({ nombre: '', kcal: 'abc', proteina: '-1', carbohidratos: '0', grasas: '0' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errores).sort()).toEqual(['kcal', 'nombre', 'proteina']);
  });
});

describe('leerNumero', () => {
  it('redondea a 1 decimal', () => {
    expect(leerNumero('3,66', { obligatorio: true, max: 100, unidad: 'g' })).toBe(3.7);
  });
});
