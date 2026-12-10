import { describe, expect, it } from 'vitest';
import {
  diferenciaPago,
  importeALiquidar,
  porcentajeObservado,
  totalPagado,
  type IntegranteCierre,
} from '../cierres';

function integrante(overrides: Partial<IntegranteCierre> = {}): IntegranteCierre {
  return {
    id: 'i-1',
    cierreId: 'c-1',
    integranteId: 'p-1',
    categorias: { servicios: true, productos: false },
    base: { amount: '1000.00', currency: 'ARS' },
    comision: { amount: '500.00', currency: 'ARS' },
    propina: { amount: '100.00', currency: 'ARS' },
    coincide: true,
    motivo: null,
    efectivo: { amount: '1600.00', currency: 'ARS' },
    transferencia: { amount: '0.00', currency: 'ARS' },
    ...overrides,
  };
}

describe('porcentajeObservado', () => {
  it('calcula el porcentaje comision/base', () => {
    expect(
      porcentajeObservado({ amount: '1000.00', currency: 'ARS' }, { amount: '500.00', currency: 'ARS' })
    ).toBe(50);
  });

  it('devuelve null cuando la base es cero', () => {
    expect(
      porcentajeObservado({ amount: '0.00', currency: 'ARS' }, { amount: '500.00', currency: 'ARS' })
    ).toBeNull();
  });
});

describe('importeALiquidar', () => {
  it('es base + comision + propina', () => {
    expect(importeALiquidar(integrante())).toBe(160000n);
  });
});

describe('totalPagado', () => {
  it('es efectivo + transferencia', () => {
    expect(
      totalPagado(
        integrante({
          efectivo: { amount: '1000.00', currency: 'ARS' },
          transferencia: { amount: '600.00', currency: 'ARS' },
        })
      )
    ).toBe(160000n);
  });
});

describe('diferenciaPago', () => {
  it('es cero cuando lo pagado coincide con lo liquidable', () => {
    expect(diferenciaPago(integrante())).toBe(0n);
  });

  it('es positiva cuando se paga de menos', () => {
    expect(diferenciaPago(integrante({ efectivo: { amount: '1500.00', currency: 'ARS' } }))).toBe(10000n);
  });

  it('es negativa cuando se paga de mas', () => {
    expect(diferenciaPago(integrante({ efectivo: { amount: '1700.00', currency: 'ARS' } }))).toBe(-10000n);
  });
});
