import { describe, expect, it } from 'vitest';
import { esCantidadValida } from '../arqueos';

describe('esCantidadValida', () => {
  it('acepta cero y enteros positivos', () => {
    expect(esCantidadValida(0)).toBe(true);
    expect(esCantidadValida(5)).toBe(true);
  });

  it('rechaza negativos y decimales', () => {
    expect(esCantidadValida(-1)).toBe(false);
    expect(esCantidadValida(1.5)).toBe(false);
  });
});
