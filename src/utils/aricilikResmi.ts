// TÜİK / TAGEM 2025, verified 81 province records and independently published TR aggregate.
export const ARICILIK_YILI = '2025';
export const ARICILIK_KAYNAK = 'https://arastirma.tarimorman.gov.tr/aricilik/Link/2/Aricilik-Istatistikleri';
export const ARICILIK_ROUTE = 'il/aricilik-resmi-yillik';

type Row = Record<string, unknown>;
export type AricilikRow = {
  il: string; il_kodu: string; yil: string;
  isletme_sayisi: number; toplam_kovan: number;
  bal_uretimi_ton: number; balmumu_uretimi_ton: number; bal_verimi_kg: number;
};
const alanlar = ['isletme_sayisi','toplam_kovan','bal_uretimi_ton','balmumu_uretimi_ton','bal_verimi_kg'] as const;
export type AricilikSnapshot = { national: AricilikRow; provinces: AricilikRow[]; year: string };
export function validateAricilikSnapshot(rows: Row[], year = ARICILIK_YILI): AricilikSnapshot {
  // Explicit year, nationally comparable annual data; no default 0, coercion or legacy fallback.
  if (rows.length !== 82) throw new Error('Arıcılık veri kapsamı eksik veya yinelenmiş');
  const codes = new Set<string>();
  const names = new Set<string>();
  const parsed = rows.map(r => {
    if (String(r.yil) !== year || r.kaynak_url !== ARICILIK_KAYNAK) throw new Error('Arıcılık yılı veya kaynağı uyumsuz');
    if (typeof r.il_kodu !== 'string' || !/^(TR|0[1-9]|[1-7][0-9]|8[01])$/.test(r.il_kodu) || codes.has(r.il_kodu)
        || typeof r.il !== 'string' || !r.il.trim() || names.has(r.il)) throw new Error('Arıcılık il kaydı geçersiz');
    codes.add(r.il_kodu); names.add(r.il);
    for (const k of alanlar) {
      const v = r[k];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw new Error('Arıcılık ölçümü eksik veya geçersiz: '+k);
      if ((k === 'isletme_sayisi' || k === 'toplam_kovan') && !Number.isInteger(v)) throw new Error('Adet ölçümü tam sayı değil');
    }
    return { ...r, yil: year } as AricilikRow;
  });
  const national = parsed.find(r => r.il_kodu === 'TR');
  const provinces = parsed.filter(r => r.il_kodu !== 'TR');
  if (!national || provinces.length !== 81) throw new Error('Türkiye ve 81 il verisi gerekli');
  const sum = (k: typeof alanlar[number]) => provinces.reduce((n,r) => n+r[k],0);
  if (sum('isletme_sayisi') !== national.isletme_sayisi || sum('toplam_kovan') !== national.toplam_kovan)
    throw new Error('Arıcılık sayım toplamı uyumsuz');
  // Official 2025 provinces are displayed in whole tonnes: +2t honey; +1t wax after summing.
  // Acceptance of another year requires independently published rounding tolerances and national row.
  const expectedHoneyDelta = year === '2025' ? 2 : undefined;
  const expectedWaxDelta = year === '2025' ? 1 : undefined;
  if (sum('bal_uretimi_ton') - national.bal_uretimi_ton !== expectedHoneyDelta ||
      sum('balmumu_uretimi_ton') - national.balmumu_uretimi_ton !== expectedWaxDelta)
    throw new Error('Arıcılık üretim toplamı uzlaşmadı');
  if (year === '2025' && (national.isletme_sayisi !== 96646 || national.toplam_kovan !== 8817155 ||
      national.bal_uretimi_ton !== 97253 || national.balmumu_uretimi_ton !== 3258 || national.bal_verimi_kg !== 11.03))
    throw new Error('Resmi Türkiye toplamı değişik');
  return { national, provinces, year };
}
