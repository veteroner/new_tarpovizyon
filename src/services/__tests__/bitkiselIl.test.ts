import { describe, expect, it } from 'vitest';
import { celiskiNotu, ilceIlAnahtari, tekillestir } from '../bitkiselIl';

const r = (ek: Record<string, number | null>) => ({ yer: 'Adana', yerkod: 1, unsur: 'Üretim', birim: 'Ton', urun: 'Domates (Sofralık)', urunkod: '01', ...ek });

describe('tekillestir', () => {
  it('birebir kopyayı tek değer okur (Adana domates 2024: 115.285)', () => {
    const s = tekillestir([r({ min_y2024: 115285, max_y2024: 115285 })], [2024]);
    expect(s.satirlar[0].sum_y2024).toBe(115285);
    expect(s.celiskiler).toEqual([]);
  });
  it('çelişen satırı seçmez: boş bırakır ve bildirir', () => {
    const s = tekillestir([r({ min_y2024: 100, max_y2024: 115285 })], [2024]);
    expect(s.satirlar[0].sum_y2024).toBeNull();
    expect(celiskiNotu(s.celiskiler)).toContain('Adana · Domates (Sofralık) · Üretim · 2024');
  });
  it('sıfır ile dolu değer de çelişkidir', () => {
    expect(tekillestir([r({ min_y2024: 0, max_y2024: 5 })], [2024]).celiskiler).toHaveLength(1);
  });
  it('yayımlanmamış yıl boş kalır', () => {
    expect(tekillestir([r({ min_y2025: null, max_y2025: null })], [2025]).satirlar[0].sum_y2025).toBeNull();
  });
});

it('ilçe anahtarı tablodaki yazıma uyar', () => {
  expect(['Diyarbakır', 'İzmir', 'Iğdır'].map(ilceIlAnahtari)).toEqual(['DIYARBAKIR', 'İZMIR', 'IĞDIR']);
});
