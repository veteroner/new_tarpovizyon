import { describe, expect, it } from 'vitest';
import { ayristir, degisimKaynagi, grupla, ilToplamiOlanlar, sonradanBaslayan, ulkeDegeri, verim } from '../bitkiselHesap';
import { TURKEY_REGIONS } from '../plantTypes';

const s = (yer: string, urun: string, unsur: string, v: number) => ({ yer, urun, unsur, sum_y2025: v });
const BU = 'Buğday, Durum Buğdayı Hariç';

describe('verim', () => {
  it('TÜİK ülke verimini verir (buğday 2025: 246,87 kg/dekar)', () => {
    const v = verim([s('TR', BU, 'Üretim', 14187000), s('TR', BU, 'Hasat Edilen Alan', 57467269)], 2025)!;
    expect(v.birim).toBe('kg/dekar');
    expect(v.deger).toBeCloseTo(246.87, 1);
  });

  it('il verimlerini toplamaz, ağırlıklandırır', () => {
    const r = [s('A', BU, 'Üretim', 100), s('A', BU, 'Hasat Edilen Alan', 1000), s('B', BU, 'Üretim', 900), s('B', BU, 'Hasat Edilen Alan', 3000)];
    expect(verim(r, 2025)!.deger).toBe(250);
    expect(grupla(r, 'yer', 'Verim', 2025)).toEqual([['B', 300], ['A', 100]]);
  });

  it('kg/ağaç ile kg/dekarı karıştırmaz', () => {
    const agac = [s('A', 'Kiraz', 'Üretim', 10), s('A', 'Kiraz', 'Meyve Veren Yaşta Ağaç Sayısı', 1000)];
    expect(verim(agac, 2025)).toEqual({ deger: 10, birim: 'kg/ağaç' });
    expect(verim([...agac, s('A', BU, 'Üretim', 1), s('A', BU, 'Hasat Edilen Alan', 1)], 2025)).toBeNull();
  });
});

it('ayrışım ton cinsinden ve toplamı değişime eşit', () => {
  const r = ayristir({ uretim: 16400000, alan: 56906052 }, { uretim: 14187000, alan: 57924327 });
  expect(r.alanEtkisi + r.verimEtkisi + r.etkilesim).toBeCloseTo(-2213000, 3);
  expect(r.alanEtkisi).toBeGreaterThan(0);
  expect(degisimKaynagi([r])).toBe('Üretim azaldı, ağırlıkla verim');
});

it('bölgeler 81 ili birer kez içerir', () => {
  const iller = Object.values(TURKEY_REGIONS).flat();
  expect(iller).toHaveLength(81);
  expect(new Set(iller).size).toBe(81);
});

it('ülke satırı boşsa illerin toplamı kullanılır, doluysa dokunulmaz', () => {
  const ulke = [{ urun: 'Elma', sum_y2025: null }, { urun: 'Kiraz', sum_y2025: 213300 }];
  const iller = [{ yer: 'A', urun: 'Elma', sum_y2025: 10 }, { yer: 'B', urun: 'Elma', sum_y2025: 5 }, { yer: 'A', urun: 'Kiraz', sum_y2025: 1 }];
  expect(ulkeDegeri(ulke, iller, 2025)).toBe(213315);
  expect(ilToplamiOlanlar(ulke, iller, 2025)).toEqual(['Elma']);
});

it('serisi sonradan başlayan ürünü bulur', () => {
  const r = [{ urun: 'Domates', unsur: 'Üretim', sum_y2004: 0, sum_y2005: 7 }, { urun: 'Biber', unsur: 'Üretim', sum_y2004: 1, sum_y2005: 1 }];
  expect(sonradanBaslayan(r, 'Üretim', [2005, 2004])).toEqual([['Domates', 2005]]);
});
