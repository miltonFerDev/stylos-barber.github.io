import { describe, expect, it } from 'vitest';
import { monthBounds, monthPeriodCode } from '../periods';

describe('monthPeriodCode', () => {
  it('devuelve YYYY-MM de una fecha ISO', () => {
    expect(monthPeriodCode('2026-12-01T00:00:00.000Z')).toBe('2026-12');
    expect(monthPeriodCode('2026-01-15')).toBe('2026-01');
  });
});

describe('monthBounds', () => {
  it('calcula primer y ultimo dia del mes', () => {
    expect(monthBounds('2026-12-01T12:00:00.000Z')).toEqual({ startsOn: '2026-12-01', endsOn: '2026-12-31' });
    expect(monthBounds('2026-11-05')).toEqual({ startsOn: '2026-11-01', endsOn: '2026-11-30' });
  });

  it('maneja febrero bisiesto', () => {
    expect(monthBounds('2028-02-10')).toEqual({ startsOn: '2028-02-01', endsOn: '2028-02-29' });
    expect(monthBounds('2027-02-10')).toEqual({ startsOn: '2027-02-01', endsOn: '2027-02-28' });
  });
});
