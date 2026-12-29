import { useQuery, useQueries } from '@tanstack/react-query';
import { BITKISEL_KARTLAR, type BitkiselKart } from './kartlar';
import { apiTaban } from '../../../utils/apiTaban';

/**
 * Bitkisel kartların veri kaynağı: `bitkisel/uretim-detay-yillik`.
 *
 * Uç ürün adı listesi alıyor ve YILLIK TOPLAMI döndürüyor; ayırıcı '|' çünkü
 * bazı ürün adlarında virgül var ("Buğday, Durum Buğdayı Hariç") ve virgülle
 * birleştirilen bir liste sunucuda ad ortasından bölünüp sessizce hiçbir şey
 * eşleştirmiyor.
 */

const API_BASE = apiTaban(import.meta.env.VITE_TARPOVIZYON_BASIC_API as string | undefined);

export type YilDeger = { yil: number; deger: number; urun_sayisi?: number };

/**
 * KISMİ YIL AYIKLAMA — bu olmadan ekran yanlış okunuyordu.
 *
 * TÜİK grubun ürünlerini farklı zamanlarda yayımlıyor: 2025'te tahıl
 * grubundan yalnızca çeltik girilmişti ve grup toplamı 38 milyon tondan
 * 998 bine düşüp "▼%97" gibi görünüyordu. Uç artık o yıl kaç ürünün veri
 * verdiğini de döndürüyor; serinin en çok ürün gördüğü sayı "tam yıl"ın
 * ölçüsü, ondan az ürünlü yıllar kırpılıyor.
 */
export function tamYillar(veri: YilDeger[]): YilDeger[] {
  const enCok = Math.max(0, ...veri.map((d) => Number(d.urun_sayisi) || 0));
  if (!enCok) return veri;
  return veri.filter((d) => (Number(d.urun_sayisi) || 0) >= enCok);
}

/**
 * `birim` yalnızca Verim'de dolu geliyor: ağaç meyvelerinde Kg/Ağaç, tarla ve
 * bağ/bahçe ürünlerinde Kg/Dekar. Grup iki birimi birden içeriyorsa (meyveler
 * kartı: 19 ağaç + 5 alan ürünü) uç birim null ve BOŞ seri döndürüyor —
 * ağaç başına verimle dekar başına verim ortalanamaz, blok hiç çizilmiyor.
 */
export async function uretimYillikBirimli(
  urunler: string[], unsur: string,
): Promise<{ veri: YilDeger[]; birim: string | null }> {
  const url = new URL(`${API_BASE}/api/bitkisel/uretim-detay-yillik`);
  url.searchParams.set('urunler', urunler.join('|'));
  url.searchParams.set('unsur', unsur);
  const r = await fetch(url.toString());
  if (!r.ok) throw new Error(`bitkisel üretim ucu hata: ${r.status}`);
  const gelen = await r.json();
  return { veri: tamYillar(gelen.data ?? []), birim: gelen.birim ?? null };
}

export async function uretimYillik(urunler: string[], unsur: string): Promise<YilDeger[]> {
  return (await uretimYillikBirimli(urunler, unsur)).veri;
}

/** Altı kartın grup toplamı — iniş sayfası için. */
export function useBitkiselKartlar() {
  const sorgular = useQueries({
    queries: BITKISEL_KARTLAR.map((k) => ({
      queryKey: ['tvb-bitkisel-kart', k.id],
      queryFn: () => uretimYillik(k.urunler, 'Üretim'),
      staleTime: 5 * 60 * 1000,
    })),
  });
  return {
    yukleniyor: sorgular.some((s) => s.isLoading),
    seriler: BITKISEL_KARTLAR.map((k, i) => ({ kart: k, veri: sorgular[i].data ?? [] })),
  };
}

/** Bir kartın grup içi ürün kırılımı — detay sayfası için. */
export function useGrupParcalari(kart: BitkiselKart | undefined) {
  const sorgular = useQueries({
    queries: (kart?.parcalar ?? []).map((p) => ({
      queryKey: ['tvb-bitkisel-parca', kart?.id, p.label],
      queryFn: () => uretimYillik(p.urunler, 'Üretim'),
      staleTime: 5 * 60 * 1000,
    })),
  });
  return {
    yukleniyor: sorgular.some((s) => s.isLoading),
    parcalar: (kart?.parcalar ?? []).map((p, i) => ({ label: p.label, veri: sorgular[i]?.data ?? [] })),
  };
}

/** Grup toplamı için ekilen alan ve verim — bitkisele özgü bloklar. */
export function useAlanVerim(kart: BitkiselKart | undefined) {
  const alan = useQuery({
    enabled: !!kart,
    queryKey: ['tvb-bitkisel-alan', kart?.id],
    queryFn: () => uretimYillik(kart!.urunler, 'Ekilen Alan'),
  });
  const verim = useQuery({
    enabled: !!kart,
    queryKey: ['tvb-bitkisel-verim', kart?.id],
    queryFn: () => uretimYillikBirimli(kart!.urunler, 'Verim'),
  });
  return { alan: alan.data ?? [], verim: verim.data?.veri ?? [], verimBirim: verim.data?.birim ?? null };
}

/**
 * NİHAİ VARSA TAHMİN DÜŞER.
 *
 * D1 aynı yılın hem tahminini hem nihai rakamını tutuyor (geçmiş silinmiyor).
 * Nihai yayımlandıktan sonra tahmini göstermek, aşılmış bir rakamı güncelmiş
 * gibi sunmak olur; bu yüzden kural tek yerde, bütün bülten okumalarında.
 */
export function gecerliBulten<T extends { yil: number; tahmin: number }>(satirlar: T[]): T[] {
  const kesinYillar = new Set(satirlar.filter((x) => !x.tahmin).map((x) => x.yil));
  return satirlar.filter((x) => !x.tahmin || !kesinYillar.has(x.yil));
}

/**
 * Ürün kırılımını GRUP TOPLAMINA tamamlar.
 *
 * Kartlar grubun bütün ürünlerini saymıyor (darı, kaplıca, karabuğday…).
 * Kalan gösterilmezse yüzdeler sayılanların toplamına göre çıkar ve hepsi
 * olduğundan büyük görünür. Kırılım toplamı AŞIYORSA kapsamlar uyuşmuyor
 * demektir; yanlış yüzde yerine null dönüyor ve blok çizilmiyor.
 */
export function kirilimiTamamla(
  urunler: { name: string; value: number }[], grupToplami: number,
): { name: string; value: number }[] | null {
  if (!urunler.length || !(grupToplami > 0)) return null;
  const kalan = grupToplami - urunler.reduce((a, u) => a + u.value, 0);
  if (kalan < -1) return null;
  return kalan > 1 ? [...urunler, { name: 'Listelenmeyen diğer ürünler', value: kalan }] : urunler;
}

/** Bülten grup serisi: gerçekleşme + tahmin (ayrı işaretli). */
export function useBultenSerisi(bulten: { dosya: string; grup: string } | undefined) {
  return useQuery({
    enabled: !!bulten,
    queryKey: ['tvb-bitkisel-bulten', bulten?.dosya, bulten?.grup],
    queryFn: async (): Promise<{ yil: number; deger: number; tahmin: number }[]> => {
      const url = new URL(`${API_BASE}/api/bitkisel/bulten-grup`);
      url.searchParams.set('dosya', bulten!.dosya);
      url.searchParams.set('grup', bulten!.grup);
      url.searchParams.set('limit', '200');
      const r = await fetch(url.toString());
      if (!r.ok) return [];
      return gecerliBulten(((await r.json()).data ?? []).map((x: Record<string, unknown>) => ({
        yil: Number(x.yil), deger: Number(x.deger), tahmin: Number(x.tahmin),
      })));
    },
  });
}

/**
 * Bültenin ürün kırılımı (`dosya = urun:<kart>`), yalnız nihai satırlar.
 *
 * Buğday, arpa, domates, elma gibi ürünler ayrıntı tablosunda alt türlere
 * bölünmüş; bülten yalnız toplamlarını veriyor. Ayrıntı tablosu yeni yıla
 * ulaşana kadar grup içi sıralamanın güncel hâli buradan geliyor.
 */
export function useBultenUrunleri(kartId: string | undefined) {
  return useQuery({
    enabled: !!kartId,
    queryKey: ['tvb-bitkisel-bulten-urun', kartId],
    queryFn: async (): Promise<{ yil: number; urunler: { name: string; value: number }[] } | null> => {
      const url = new URL(`${API_BASE}/api/bitkisel/bulten-grup`);
      url.searchParams.set('dosya', `urun:${kartId}`);
      url.searchParams.set('tahmin', '0');
      const r = await fetch(url.toString());
      if (!r.ok) return null;
      const satirlar = ((await r.json()).data ?? []) as Record<string, unknown>[];
      if (!satirlar.length) return null;
      const yil = Math.max(...satirlar.map((x) => Number(x.yil)));
      return {
        yil,
        urunler: satirlar.filter((x) => Number(x.yil) === yil && Number(x.deger) > 0)
          .map((x) => ({ name: String(x.grup), value: Number(x.deger) })),
      };
    },
  });
}

export type BultenSatiri = { yil: number; deger: number; tahmin: number };

export type BultenOzeti = { yil: number; deger: number; oncekiDeger?: number; tahminMi: boolean };

/**
 * Tüm kartların EN YENİ bülten rakamı — nihai ya da tahmin, işaretiyle.
 * Bülten eşlemesi olmayan kartlar (baklagiller, endüstriyel) listede yok;
 * kartlarında tahmin satırı da görünmüyor.
 */
export function useTumBultenler(): Record<string, BultenOzeti> {
  const kartlar = BITKISEL_KARTLAR.filter((k) => k.bulten);
  const sorgular = useQueries({
    queries: kartlar.map((k) => ({
      queryKey: ['tvb-bitkisel-bulten', k.bulten!.dosya, k.bulten!.grup],
      queryFn: async (): Promise<BultenSatiri[]> => {
        const url = new URL(`${API_BASE}/api/bitkisel/bulten-grup`);
        url.searchParams.set('dosya', k.bulten!.dosya);
        url.searchParams.set('grup', k.bulten!.grup);
        url.searchParams.set('limit', '200');
        const r = await fetch(url.toString());
        if (!r.ok) return [];
        return ((await r.json()).data ?? []).map((x: Record<string, unknown>) => ({
          yil: Number(x.yil), deger: Number(x.deger), tahmin: Number(x.tahmin),
        }));
      },
      staleTime: 5 * 60 * 1000,
    })),
  });

  const cikti: Record<string, BultenOzeti> = {};
  kartlar.forEach((k, i) => {
    const satir: BultenSatiri[] = gecerliBulten(sorgular[i].data ?? []);
    const t = [...satir].sort((a, b) => b.yil - a.yil)[0];
    if (!t) return;
    const onceki = satir.find((x) => !x.tahmin && x.yil === t.yil - 1);
    cikti[k.id] = { yil: t.yil, deger: t.deger, oncekiDeger: onceki?.deger, tahminMi: Boolean(t.tahmin) };
  });
  return cikti;
}
