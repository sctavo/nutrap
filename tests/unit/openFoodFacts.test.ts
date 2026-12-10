/**
 * Adapter y cliente de Open Food Facts
 * Casos: TC-FUNC-02 (mapeo del yogur del plan) y TC-INTEG-07 (errores, timeout, reintentos)
 * La red se simula reemplazando fetch; no se hacen peticiones reales.
 */
import {
  mapDtoToAlimento,
  fetchProductByBarcode,
  CatalogoNoDisponibleError,
} from '../../src/services/openFoodFactsService';
import type { OpenFoodFactsDTO } from '../../src/types/food';

const YOGUR: OpenFoodFactsDTO = {
  code: '7802222222221',
  status: 1,
  status_verbose: 'product found',
  product: {
    product_name: 'Yogur natural 125 g',
    nutriments: { 'energy-kcal_100g': 75, proteins_100g: 4.5, carbohydrates_100g: 6.5, fat_100g: 3.5 },
  },
};

const respuesta = (status: number, body?: unknown, jsonRoto = false) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => {
    if (jsonRoto) throw new SyntaxError('JSON malformado');
    return body;
  },
});

let fetchMock: jest.Mock;
beforeEach(() => {
  fetchMock = jest.fn();
  (globalThis as any).fetch = fetchMock;
});
afterEach(() => {
  jest.useRealTimers();
});

describe('TC-FUNC-02 · mapDtoToAlimento', () => {
  it('convierte el DTO del yogur conservando los decimales', () => {
    expect(mapDtoToAlimento(YOGUR)).toEqual({
      id: '7802222222221',
      nombre: 'Yogur natural 125 g',
      calorias: 75,
      proteina: 4.5,
      carbohidratos: 6.5,
      grasas: 3.5,
      fuente: 'OpenFoodFacts',
    });
  });
  it('status 0 (no encontrado) → null', () => {
    expect(mapDtoToAlimento({ code: 'x', status: 0, status_verbose: 'product not found' })).toBeNull();
  });
  it('datos ausentes, negativos o de tipo incorrecto nunca producen NaN', () => {
    const a = mapDtoToAlimento({
      code: 'x',
      status: 1,
      status_verbose: '',
      product: { nutriments: { 'energy-kcal_100g': 'abc' as any, proteins_100g: -3 } },
    })!;
    expect(a).toEqual(
      expect.objectContaining({ nombre: 'Alimento sin nombre', calorias: 0, proteina: 0, carbohidratos: 0, grasas: 0 }),
    );
  });
  it('usa el nombre en español si existe y acepta números como texto', () => {
    const a = mapDtoToAlimento({
      code: 'x',
      status: 1,
      status_verbose: '',
      product: { product_name: 'Yogurt', product_name_es: 'Yogur', nutriments: { 'energy-kcal': '120' as any } },
    })!;
    expect(a.nombre).toBe('Yogur');
    expect(a.calorias).toBe(120);
  });
});

describe('TC-INTEG-07 · fetchProductByBarcode', () => {
  it('respuesta 200 válida → alimento', async () => {
    fetchMock.mockResolvedValue(respuesta(200, YOGUR));
    await expect(fetchProductByBarcode('7802222222221')).resolves.toEqual(expect.objectContaining({ calorias: 75 }));
  });

  it('HTTP 404 → null (producto inexistente, sin reintentar)', async () => {
    fetchMock.mockResolvedValue(respuesta(404));
    await expect(fetchProductByBarcode('7809998887777')).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('JSON malformado → CatalogoNoDisponibleError', async () => {
    fetchMock.mockResolvedValue(respuesta(200, null, true));
    await expect(fetchProductByBarcode('1')).rejects.toBeInstanceOf(CatalogoNoDisponibleError);
  });

  it('sin red → CatalogoNoDisponibleError sin reintentar', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    await expect(fetchProductByBarcode('1')).rejects.toThrow('Sin conexión');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('timeout (abort) → CatalogoNoDisponibleError', async () => {
    fetchMock.mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    await expect(fetchProductByBarcode('1')).rejects.toThrow('Timeout');
  });

  it('otro error HTTP (400) → CatalogoNoDisponibleError', async () => {
    fetchMock.mockResolvedValue(respuesta(400));
    await expect(fetchProductByBarcode('1')).rejects.toBeInstanceOf(CatalogoNoDisponibleError);
  });

  it('HTTP 500 reintenta con espera exponencial (1 s, 2 s) y luego falla', async () => {
    jest.useFakeTimers();
    fetchMock.mockResolvedValue(respuesta(500));
    const promesa = fetchProductByBarcode('1');
    const resultado = expect(promesa).rejects.toThrow('HTTP 500');
    await jest.advanceTimersByTimeAsync(999);
    expect(fetchMock).toHaveBeenCalledTimes(1); // todavía esperando el 1er reintento
    await jest.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(2000);
    expect(fetchMock).toHaveBeenCalledTimes(3); // 1 intento + 2 reintentos, y se detiene
    await resultado;
  });

  it('HTTP 429 seguido de 200 → se recupera en el reintento', async () => {
    jest.useFakeTimers();
    fetchMock.mockResolvedValueOnce(respuesta(429)).mockResolvedValueOnce(respuesta(200, YOGUR));
    const promesa = fetchProductByBarcode('7802222222221');
    await jest.advanceTimersByTimeAsync(1000);
    await expect(promesa).resolves.toEqual(expect.objectContaining({ nombre: 'Yogur natural 125 g' }));
  });
});
