/** Pro bitkisel sayfalarının hesapları — sorgudan ayrı, test edilebilir. */
import { num, type Row } from '../../services/d1';

const deger = (r: Row, yil: number) => num(r[`sum_y${yil}`]);
const topla = (satirlar: Row[], unsur: string, yil: number) =>
  satirlar.reduce((a, r) => (r.unsur === unsur ? a + deger(r, yil) : a), 0);

export type VerimBirimi = 'kg/dekar' | 'kg/ağaç';
const AGAC = 'Meyve Veren Yaşta Ağaç Sayısı';

/**
 * Ürünün verim paydası. TÜİK tanımı: ağaçta meyve veren ağaç, tarlada hasat
 * edilen alan, bağ ve çilek gibi ağaçsız meyvede meyvelik alanı. 2025'te
 * verimi yayımlanan bütün ürünlerde ölçüldü, sapma %2'nin altında.
 */
function payda(satirlar: Row[], yil: number): { unsur: string; birim: VerimBirimi } | null {
  if (topla(satirlar, AGAC, yil) > 0) return { unsur: AGAC, birim: 'kg/ağaç' };
  for (const unsur of ['Hasat Edilen Alan', 'Toplu Meyveliklerin Alanı']) {
    if (topla(satirlar, unsur, yil) > 0) return { unsur, birim: 'kg/dekar' };
  }
  return null;
}

/**
 * Ağırlıklı verim: toplam üretim ÷ toplam payda. İl verimlerini toplamak ya da
 * düz ortalamak Türkiye rakamını vermiyor. Seçimde iki birim karışıksa null.
 */
export function verim(satirlar: Row[], yil: number): { deger: number; birim: VerimBirimi } | null {
  const urunler = new Map<string, Row[]>();
  for (const r of satirlar) {
    const k = String(r.urun ?? '');
    urunler.set(k, [...(urunler.get(k) ?? []), r]);
  }
  let uretim = 0; let bolen = 0; let birim: VerimBirimi | null = null;
  for (const s of urunler.values()) {
    const p = payda(s, yil); const u = topla(s, 'Üretim', yil);
    if (!p || u <= 0) continue;
    if (birim && birim !== p.birim) return null;
    birim = p.birim; uretim += u; bolen += topla(s, p.unsur, yil);
  }
  return birim && bolen > 0 ? { deger: (uretim * 1000) / bolen, birim } : null;
}

/**
 * Türkiye değeri: ürünün ülke satırı; o yıl boşsa yayımlanmış il rakamlarının
 * toplamı. Tahmin değil, ama ülke rakamı da değil: hangi ürünlerde kullanıldığı
 * `ilToplamiOlanlar` ile ekrana yazılıyor. 2025'te 24 üründe böyle (elma, portakal…).
 */
export function ulkeDegeri(ulke: Row[], iller: Row[], yil: number): number {
  const urunToplami = (satirlar: Row[]) => {
    const h = new Map<string, number>();
    for (const r of satirlar) h.set(String(r.urun ?? ''), (h.get(String(r.urun ?? '')) ?? 0) + deger(r, yil));
    return h;
  };
  const u = urunToplami(ulke); const i = urunToplami(iller);
  return [...new Set([...u.keys(), ...i.keys()])].reduce((t, k) => t + (u.get(k) || i.get(k) || 0), 0);
}

/** Ülke satırı boş olup il toplamı kullanılan ürünler. */
export const ilToplamiOlanlar = (ulke: Row[], iller: Row[], yil: number): string[] =>
  [...new Set(iller.filter((r) => deger(r, yil) > 0).map((r) => String(r.urun ?? '')))]
    .filter((u) => !ulke.some((r) => r.urun === u && deger(r, yil) > 0));

/** Seçimden verisi `ILK` yıldan sonra başlayan ürünler: ürün → ilk dolu yıl. */
export function sonradanBaslayan(satirlar: Row[], unsur: string, yillar: number[]): [string, number][] {
  const sirali = [...yillar].sort((a, b) => a - b);
  return [...new Set(satirlar.map((r) => String(r.urun ?? '')))].flatMap((u): [string, number][] => {
    const s = satirlar.filter((r) => r.urun === u);
    const ilk = sirali.find((y) => olcu(s, unsur, y) > 0);
    return ilk !== undefined && ilk > sirali[0] ? [[u, ilk]] : [];
  });
}

/** Göstergenin o satır kümesindeki değeri: verim ağırlıklı, diğerleri toplam. */
export const olcu = (satirlar: Row[], unsur: string, yil: number): number =>
  unsur === 'Verim' ? verim(satirlar, yil)?.deger ?? 0 : topla(satirlar, unsur, yil);

/** Satırları anahtara göre gruplayıp göstergeyi hesaplar; büyükten küçüğe. */
export function grupla(satirlar: Row[], anahtar: string, unsur: string, yil: number): [string, number][] {
  const h = new Map<string, Row[]>();
  for (const r of satirlar) {
    const k = String(r[anahtar] ?? '');
    const s = h.get(k); if (s) s.push(r); else h.set(k, [r]);
  }
  return [...h].map(([k, s]): [string, number] => [k, olcu(s, unsur, yil)])
    .filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
}

export type Ayrisim = { alanEtkisi: number; verimEtkisi: number; etkilesim: number; uretimDegisimi: number };

/**
 * Üretim değişimini alan ve verim etkisine böler; üçü TON ve toplamları değişime
 * eşit. Verim burada ekilen alan başına ton — yayımlanan kg/dekar kullanılınca
 * sonuç kilogram çıkıyor, eksende "ton" yazıyordu.
 */
export function ayristir(
  once: { uretim: number; alan: number }, sonra: { uretim: number; alan: number },
): Ayrisim {
  const uretimDegisimi = sonra.uretim - once.uretim;
  if (!(once.alan > 0 && sonra.alan > 0 && once.uretim > 0 && sonra.uretim > 0)) {
    return { alanEtkisi: 0, verimEtkisi: 0, etkilesim: uretimDegisimi, uretimDegisimi };
  }
  const v0 = once.uretim / once.alan; const dv = sonra.uretim / sonra.alan - v0;
  const da = sonra.alan - once.alan;
  return { alanEtkisi: da * v0, verimEtkisi: dv * once.alan, etkilesim: da * dv, uretimDegisimi };
}

/** Son beş yılın NET değişimi ve kaynağı. Yön yazılıyor: düşüş "büyüme" diye anılmıyor. */
export function degisimKaynagi(yillar: Partial<Ayrisim>[]): string {
  const son = yillar.slice(-5);
  const net = (k: keyof Ayrisim) => son.reduce((a, d) => a + (d[k] ?? 0), 0);
  const degisim = net('uretimDegisimi');
  if (!son.length || Math.abs(degisim) < 0.01) return 'Belirgin değişim yok';
  const yon = degisim > 0 ? 'Üretim arttı' : 'Üretim azaldı';
  const alan = Math.abs(net('alanEtkisi')); const v = Math.abs(net('verimEtkisi'));
  if (alan < 0.01 && v < 0.01) return yon;
  if (alan > v * 1.5) return `${yon}, ağırlıkla alan`;
  if (v > alan * 1.5) return `${yon}, ağırlıkla verim`;
  return `${yon}, alan ve verim birlikte`;
}
