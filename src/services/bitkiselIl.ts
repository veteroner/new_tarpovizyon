/**
 * `tuik/bitkisel-uretim` il satırları — TEKİL okuma.
 *
 * Tabloda yedi sebzenin (domates, hıyar, sivri ve çarliston biber, acur) il
 * üretim satırı iki kez kayıtlı: 444 fazla satır, dolu her sütunda birebir aynı.
 * Doğrudan `sum` 2005–2024'ü iki katına çıkarıyor, 2025'i yarıya düşmüş gösteriyordu.
 *
 * Kural: tam anahtarda (il × gösterge × birim × ürün kodu) dolu değerlerin en
 * küçüğü ile en büyüğü AYNIYSA satır kopyadır, tek değer okunur. Farklıysa hangisinin
 * doğru olduğu bilinemez: değer boş bırakılır ve `celiskiler`e yazılır, seçilmez.
 */
import { fetchAgg, num, type Row } from './d1';

const ANAHTAR = ['yer', 'yerkod', 'unsur', 'birim', 'urun', 'urunkod'];

export type TekilSonuc = { satirlar: Row[]; celiskiler: string[] };

/** `min_yN`/`max_yN` çiftlerini `sum_yN` adına indirger. */
export function tekillestir(ham: Row[], yillar: number[]): TekilSonuc {
  const celiskiler: string[] = [];
  const satirlar = ham.map((r) => {
    const s: Row = Object.fromEntries(ANAHTAR.map((k) => [k, r[k] ?? null]));
    for (const y of yillar) {
      const enAz = r[`min_y${y}`]; const enCok = r[`max_y${y}`];
      const ayni = enAz == null || enCok == null || num(enAz) === num(enCok);
      s[`sum_y${y}`] = ayni ? enCok ?? null : null;
      if (!ayni) celiskiler.push(`${r.yer} · ${r.urun} · ${r.unsur} · ${y}`);
    }
    return s;
  });
  return { satirlar, celiskiler };
}

export async function fetchIlTekil(
  yillar: number[], q: { where?: Record<string, string | number>; whereIn?: Record<string, string[]> },
): Promise<TekilSonuc> {
  const sutunlar = yillar.map((y) => `y${y}`);
  const ham = await fetchAgg('tuik/bitkisel-uretim', {
    groupBy: ANAHTAR, min: sutunlar, max: sutunlar, where: { ...q.where, duzeykod: 3 }, whereIn: q.whereIn,
  });
  return tekillestir(ham, yillar);
}

/** Çelişki varsa kullanıcıya gösterilecek cümle; yoksa null. */
export const celiskiNotu = (c: string[]): string | null => (c.length
  ? `Kaynakta çelişen ${c.length} kayıt toplama katılmadı: ${c.slice(0, 3).join('; ')}${c.length > 3 ? '…' : ''}.`
  : null);

/** İlçe satırlarındaki `ili` yazımı: 'Diyarbakır' → 'DIYARBAKIR', 'İzmir' → 'İZMIR'. */
export const ilceIlAnahtari = (il: string): string => il.toUpperCase();
