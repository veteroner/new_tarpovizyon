import { describe, expect, it } from 'vitest';
import { gecerliBulten } from '../useBitkiselKartlar';

const s = (yil: number, deger: number, tahmin: number) => ({ yil, deger, tahmin });

describe('gecerliBulten', () => {
  it('nihai yayımlanan yılın tahminini düşürür', () => {
    const r = gecerliBulten([s(2025, 34228764.4, 0), s(2026, 41644720, 1), s(2026, 44837493, 0)]);
    expect(r).toEqual([s(2025, 34228764.4, 0), s(2026, 44837493, 0)]);
  });

  it('nihaisi olmayan yılın tahminini korur', () => {
    const v = [s(2026, 44837493, 0), s(2027, 40000000, 1)];
    expect(gecerliBulten(v)).toEqual(v);
  });
});
