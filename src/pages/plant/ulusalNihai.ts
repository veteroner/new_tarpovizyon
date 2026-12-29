/**
 * TÜİK nihai bülteninin ULUSAL rakamları — Pro bitkisel sayfaları için.
 *
 * Pro sayfaları `tuik/bitkisel-uretim` geniş tablosunu okuyor; orada son sütun
 * SON_YIL. Bülten bir sonraki yılın üretimini yalnız Türkiye geneli yayımlıyor:
 * il, ilçe, alan, verim ve bazı ürünlerde alt tür YOK. Bu yüzden iki kaynak
 * aynı grafikte birleştirilmiyor, ulusal rakam ayrı bölümde duruyor.
 */
import { useEffect, useState } from 'react';
import { fetchAgg, fetchRows, num, type Row } from '../../services/d1';
import { SON_YIL } from './plantTypes';

/** Bültenin aranan yılı: geniş tablonun bir sonrası. Tablo yetişince bölüm kendiliğinden kapanır. */
export const NIHAI_YIL = SON_YIL + 1;

export type BultenGrubu = { dosya: string; grup: string; etiket: string };

type UstUrun = { dosya: string; grup: string; /** Kapsam bire bir aynı mı, yoksa alt türlerin toplamı mı? */ tam: boolean };

const ust = (dosya: string, grup: string, urunler: string[], tam = false): [string, UstUrun][] =>
  urunler.map((u) => [u, { dosya, grup, tam }]);

/** Bültenin alt tür vermediği ürünler ve bağlı oldukları bülten satırı. */
export const UST_URUN: Record<string, UstUrun> = Object.fromEntries([
  ...ust('urun:tahillar', 'Buğday', ['Buğday, Durum Buğdayı Hariç', 'Durum Buğdayı']),
  ...ust('urun:tahillar', 'Arpa', ['Arpa (Diğer)', 'Arpa (Biralık)']),
  ...ust('urun:tahillar', 'Mısır', ['Mısır'], true),
  ...ust('urun:tahillar', 'Çeltik', ['Çeltik'], true),
  ...ust('urun:yagli-tohumlar', 'Ayçiçeği', ['Ayçiçeği Tohumu (Yağlık)', 'Ayçiçeği Tohumu (Çerezlik)']),
  ...ust('urun:sebzeler', 'Domates', ['Domates (Sofralık)', 'Domates (Salçalık)']),
  ...ust('urun:sebzeler', 'Hıyar', ['Hıyar (Sofralık)', 'Hıyar (Turşuluk)']),
  ...ust('urun:meyveler', 'Elma', ['Elma (Golden)', 'Elma (Starking)', 'Elma (Granny Smith)', 'Elma (Amasya)', 'Diğer Elmalar']),
  ...ust('urun:meyveler', 'Portakal', ['Portakal (Washington)', 'Portakal (Yafa)', 'Diğer Portakallar']),
  ...ust('urun:meyveler', 'Mandalina', ['Mandalina (Satsuma)', 'Mandalina (Klemantin)', 'Mandalina (King)', 'Mandalina (Diğer)']),
  ...ust('urun:meyveler', 'Üzüm', ['Sofralık Üzüm, Çekirdekli', 'Sofralık Üzüm, Çekirdeksiz',
    'Kurutmalık Üzüm, Çekirdekli', 'Kurutmalık Üzüm, Çekirdeksiz', 'Şaraplık Üzümler']),
  ...ust('urun:meyveler', 'Zeytin', ['Sofralık Zeytinler', 'Yağlık Zeytinler (Zeytinyağı Üretimi İçin)']),
]);

export type NihaiSatir = {
  etiket: string;
  deger: number;
  onceki?: number;
  /** Alt türler bir arada verilmişse: bu satırın kapsadığı seçili ürünler. */
  altTurler?: string[];
};

export type NihaiSonuc = {
  gruplar: NihaiSatir[];
  urunler: NihaiSatir[];
  yayimlanmayan: string[];
  /** Seçimin TAMAMI için aynı kapsamda nihai değer varsa toplamı; yoksa null. */
  secimToplami: number | null;
};

const bul = (satirlar: Row[], dosya: string, grup: string, yil: number) => {
  // Aynı yılın tahmini de tabloda duruyor; yalnız nihai (tahmin=0) sayılıyor.
  const r = satirlar.find((x) => x.dosya === dosya && String(x.grup).trim() === grup
    && num(x.yil) === yil && num(x.tahmin) === 0);
  return r ? num(r.deger) : undefined;
};

/** Seçili ürünleri nihai kayda bağlar; karşılığı olmayanı uydurmaz, listeler. */
export function nihaiEslestir(
  bulten: Row[], detay: Row[], secili: string[], gruplar: BultenGrubu[] = [], yil = NIHAI_YIL,
): NihaiSonuc {
  const urunDegeri = (urun: string, y: number) => {
    const r = detay.find((x) => x.urun === urun && num(x.yil) === y);
    return r ? num(r.deger) : undefined;
  };
  const urunler: NihaiSatir[] = [];
  const yayimlanmayan: string[] = [];
  const ustler = new Map<string, NihaiSatir>();
  let toplam: number | null = secili.length ? 0 : null;

  for (const urun of secili) {
    const u = UST_URUN[urun];
    const deger = u ? bul(bulten, u.dosya, u.grup, yil) : urunDegeri(urun, yil);
    if (deger === undefined) { yayimlanmayan.push(urun); toplam = null; continue; }
    if (u && !u.tam) {
      toplam = null;
      const varolan = ustler.get(u.grup);
      if (varolan) { varolan.altTurler!.push(urun); continue; }
      const satir = { etiket: u.grup, deger, onceki: bul(bulten, u.dosya, u.grup, yil - 1), altTurler: [urun] };
      ustler.set(u.grup, satir);
      urunler.push(satir);
      continue;
    }
    if (toplam !== null) toplam += deger;
    urunler.push({ etiket: urun, deger, onceki: u ? bul(bulten, u.dosya, u.grup, yil - 1) : urunDegeri(urun, yil - 1) });
  }

  return {
    gruplar: gruplar.flatMap((g) => {
      const deger = bul(bulten, g.dosya, g.grup, yil);
      return deger === undefined ? [] : [{ etiket: g.etiket, deger, onceki: bul(bulten, g.dosya, g.grup, yil - 1) }];
    }),
    urunler, yayimlanmayan, secimToplami: toplam,
  };
}

/** Değeri olan en son yıl. */
export function sonDoluYil(satir: Row | undefined, yillar: number[]): number | null {
  return [...yillar].sort((a, b) => b - a).find((y) => num(satir?.[`sum_y${y}`]) > 0) ?? null;
}

export function useUlusalNihai(secili: string[], gruplar?: BultenGrubu[]): NihaiSonuc | null {
  const [ham, setHam] = useState<{ bulten: Row[]; detay: Row[] } | null>(null);
  useEffect(() => {
    let iptal = false;
    Promise.all([
      fetchRows('bitkisel/bulten-grup', { tahmin: 0, limit: 1000 }),
      ...[NIHAI_YIL, NIHAI_YIL - 1].map((yil) =>
        fetchRows('bitkisel/uretim-detay', { unsur: 'Üretim', yil, limit: 2000 })),
    ]).then(([bulten, ...detay]) => { if (!iptal) setHam({ bulten, detay: detay.flat() }); })
      .catch((e) => console.error('Ulusal nihai üretim yüklenirken hata:', e));
    return () => { iptal = true; };
  }, []);
  return ham ? nihaiEslestir(ham.bulten, ham.detay, secili, gruplar) : null;
}

export type SonYillar = { etiket: string; yil: number | null }[];

const ALAN_UNSURLARI = ['Ekilen Alan', 'Toplu Meyveliklerin Alanı'];

/**
 * Seçili ürünler için il/ilçe/alan/verimde veri bulunan son yıl.
 *
 * Elle yazılmıyor: ilçe ÜRETİMİ il üretiminden bir yıl geride kalabiliyor
 * (2025'te öyleydi) ve sabit bir "son yıl 2025" etiketi orada yanlış olurdu.
 */
export function useSonYillar(secili: string[]): SonYillar {
  const [sonuc, setSonuc] = useState<{ anahtar: string; yillar: SonYillar }>({ anahtar: '', yillar: [] });
  const anahtar = JSON.stringify(secili);
  useEffect(() => {
    const urun = JSON.parse(anahtar) as string[];
    if (!urun.length) return;
    let iptal = false;
    const yillar = Array.from({ length: 6 }, (_, i) => SON_YIL - i);
    const oku = (duzeykod: number) => fetchAgg('tuik/bitkisel-uretim', {
      groupBy: ['unsur'], sum: yillar.map((y) => `y${y}`), where: { duzeykod }, whereIn: { urun },
    });
    Promise.all([oku(3), oku(4)]).then(([il, ilce]) => {
      if (iptal) return;
      const y = (satirlar: Row[], unsurlar: string[]) => unsurlar
        .map((u) => sonDoluYil(satirlar.find((r) => r.unsur === u), yillar))
        .reduce<number | null>((a, b) => (b !== null && (a === null || b > a) ? b : a), null);
      setSonuc({ anahtar, yillar: [
        { etiket: 'İl üretimi', yil: y(il, ['Üretim']) },
        { etiket: 'İlçe üretimi', yil: y(ilce, ['Üretim']) },
        { etiket: 'Alan', yil: y(il, ALAN_UNSURLARI) },
        { etiket: 'Verim', yil: y(il, ['Verim']) },
      ] });
    }).catch((e) => console.error('Son veri yılları yüklenirken hata:', e));
    return () => { iptal = true; };
  }, [anahtar]);
  // Seçim değişince eski ürünün yılları bir an bile gösterilmiyor.
  return sonuc.anahtar === anahtar ? sonuc.yillar : [];
}
