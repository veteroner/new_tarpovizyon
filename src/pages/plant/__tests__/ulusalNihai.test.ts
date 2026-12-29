import { describe, expect, it } from 'vitest';
import { nihaiEslestir, sonDoluYil } from '../ulusalNihai';

const b = (dosya: string, grup: string, yil: number, deger: number, tahmin = 0) => ({ dosya, grup, yil, deger, tahmin });
/* Bülten 58007 değerleri. */
const bulten = [
  b('tahillar', 'Tahıllar', 2026, 41644720, 1), b('tahillar', 'Tahıllar', 2026, 44837493), b('tahillar', 'Tahıllar', 2025, 34228764.4),
  b('urun:tahillar', 'Buğday', 2026, 24750000), b('urun:tahillar', 'Buğday', 2025, 17950000),
  b('urun:tahillar', 'Mısır', 2026, 8125000), b('urun:tahillar', 'Mısır', 2025, 8500000),
];
const detay = [{ urun: 'Nohut, Kuru', yil: 2026, deger: 540000 }, { urun: 'Yulaf', yil: 2026, deger: 304260 }];

describe('nihaiEslestir', () => {
  it('grupta tahmini değil nihai satırı alır', () => {
    const r = nihaiEslestir(bulten, detay, [], [{ dosya: 'tahillar', grup: 'Tahıllar', etiket: 'Tüm tahıllar' }], 2026);
    expect(r.gruplar).toEqual([{ etiket: 'Tüm tahıllar', deger: 44837493, onceki: 34228764.4 }]);
  });

  it('yalnız tahmin varsa nihai saymaz', () => {
    const r = nihaiEslestir([bulten[0]], [], [], [{ dosya: 'tahillar', grup: 'Tahıllar', etiket: 'x' }], 2026);
    expect(r.gruplar).toEqual([]);
  });

  it('alt türleri tek üst satırda toplar ve tahmini gizletmez', () => {
    const r = nihaiEslestir(bulten, detay, ['Buğday, Durum Buğdayı Hariç', 'Durum Buğdayı'], [], 2026);
    expect(r.urunler).toHaveLength(1);
    expect(r.urunler[0]).toMatchObject({ etiket: 'Buğday', deger: 24750000, altTurler: ['Buğday, Durum Buğdayı Hariç', 'Durum Buğdayı'] });
    expect(r.secimToplami).toBeNull();
  });

  it('seçimin tamamı bire bir eşleşirse toplam verir', () => {
    expect(nihaiEslestir(bulten, detay, ['Mısır', 'Nohut, Kuru'], [], 2026).secimToplami).toBe(8665000);
  });

  it('karşılığı olmayan ürünü uydurmaz', () => {
    const r = nihaiEslestir(bulten, detay, ['Yulaf', 'Mahlut'], [], 2026);
    expect(r.yayimlanmayan).toEqual(['Mahlut']);
    expect(r.secimToplami).toBeNull();
  });
});

it('sonDoluYil boş son yılı atlar', () => {
  expect(sonDoluYil({ sum_y2025: null, sum_y2024: 5 }, [2025, 2024])).toBe(2024);
});
