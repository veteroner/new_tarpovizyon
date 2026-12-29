import { describe, expect, it } from 'vitest';
import { gecerliBulten, kirilimiTamamla } from '../useBitkiselKartlar';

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

describe('kirilimiTamamla', () => {
  /* Bülten 58007, 2026 tahıllar: kalan = kaplıca + darı + kuş yemi + sorgum + karabuğday. */
  const tahil = [24750000, 10000000, 8125000, 1100000, 304260, 240010, 306070]
    .map((value, i) => ({ name: `u${i}`, value }));

  it('eksik ürünleri kalan olarak ekler, toplam grup toplamını verir', () => {
    const r = kirilimiTamamla(tahil, 44837493)!;
    expect(r.at(-1)).toEqual({ name: 'Listelenmeyen diğer ürünler', value: 2150 + 4510 + 3065 + 18 + 2410 });
    expect(r.reduce((a, x) => a + x.value, 0)).toBe(44837493);
  });

  it('kırılım toplamı aşıyorsa yüzde üretmez', () => {
    expect(kirilimiTamamla(tahil, 40000000)).toBeNull();
  });
});
