import { useQuery } from '@tanstack/react-query';
import { KpiCard } from '../charts/KpiCard';
import { formatNumber } from '../charts/kpiBicim';
import { YearlyChart } from '../charts/YearlyChart';
import { TradeTrendSection } from '../charts/TradeTrendSection';
import { apiTaban } from '../../utils/apiTaban';

export type CropSectorPageConfig = {
  title: string;
  /** Botanical variety names in bitkisel_tr_uretim_detay to sum for this sector's production series. */
  productionUrunler: string[];
  /** ana_urun name(s) in bitkisel_tr_dis_ticaret for the trade sub-section. */
  tradeUrunler: string[];
  /** Overrides the "Üretim" label. Needed for processed-product pages (İncir Kuru,
   *  Zeytinyağı) whose production series is actually the RAW crop's tonnage — TÜİK
   *  has no separate dried/oil production figure — so the generic "Üretim" label
   *  would misrepresent fresh-fig/olive tonnage as dried-fig/oil output. */
  productionLabel?: string;
};

const API_BASE = apiTaban(import.meta.env.VITE_TARPOVIZYON_BASIC_API as string | undefined);

type YearRow = { yil: number; deger: number; urun_sayisi?: number };
/** `birim` yalnızca Verim'de dolu: ağaç meyvelerinde Kg/Ağaç, tarlada Kg/Dekar. */
type DetaySonuc = { rows: YearRow[]; birim: string | null };

/**
 * Sondaki KISMİ yılı atar: sayfa birden çok ürünü topluyorsa ve yeni yıl yalnız
 * bazılarında varsa toplam çökmüş gibi görünürdü. Yalnız SONDAN bakılıyor;
 * geçmişte az ürünlü yıllar (sonradan ayrılan çeşitler) seride kalıyor.
 */
function kismiSonYiliAt(rows: YearRow[]): YearRow[] {
  const r = [...rows];
  while (r.length > 1 && (r[r.length - 1].urun_sayisi ?? 0) < (r[r.length - 2].urun_sayisi ?? 0)) r.pop();
  return r;
}

async function fetchDetayYillik(urunler: string[], unsur: string): Promise<DetaySonuc> {
  const url = new URL(`${API_BASE}/api/bitkisel/uretim-detay-yillik`);
  // '|' delimiter, not ',' — several variety names contain commas
  // (e.g. "Buğday, Durum Buğdayı Hariç"); a comma-joined list would be
  // re-split mid-name by the API and silently match nothing.
  url.searchParams.set('urunler', urunler.join('|'));
  url.searchParams.set('unsur', unsur);
  const res = await fetch(url.toString());
  const json = await res.json();
  return { rows: kismiSonYiliAt(json.data ?? []), birim: json.birim ?? null };
}

function latestNonZero(rows: YearRow[]): { value: number | null; pct: number | null; yil?: string } {
  for (let i = rows.length - 1; i >= 1; i--) {
    const v = rows[i].deger;
    if (Number.isFinite(v) && v !== 0) {
      const p = rows[i - 1].deger;
      const pct = Number.isFinite(p) && p !== 0 ? ((v - p) / p) * 100 : null;
      return { value: v, pct, yil: String(rows[i].yil) };
    }
  }
  return { value: null, pct: null };
}

export function CropSectorPage({ config }: { config: CropSectorPageConfig }) {
  const { title, productionUrunler, tradeUrunler, productionLabel = 'Üretim' } = config;

  const { data: uretim, isLoading: l1 } = useQuery({
    queryKey: ['tvb-crop-uretim', productionUrunler],
    queryFn: () => fetchDetayYillik(productionUrunler, 'Üretim'),
  });
  const { data: alan, isLoading: l2 } = useQuery({
    queryKey: ['tvb-crop-alan', productionUrunler],
    queryFn: () => fetchDetayYillik(productionUrunler, 'Ekilen Alan'),
  });
  const { data: verim, isLoading: l3 } = useQuery({
    queryKey: ['tvb-crop-verim', productionUrunler],
    queryFn: () => fetchDetayYillik(productionUrunler, 'Verim'),
  });

  const isLoading = l1 || l2 || l3;
  const uretimRows = uretim?.rows ?? [];
  const alanRows = alan?.rows ?? [];
  const verimRows = verim?.rows ?? [];
  // Ağaç meyvelerinde verim ağaç başına ölçülüyor; birim sabit yazılırsa
  // (eskiden "Kg/Dekar") elma 71 Kg/Ağaç yerine 71 Kg/Dekar diye okunuyordu.
  const verimBirim = verim?.birim ?? 'Kg/Dekar';
  const alanByYear = new Map(alanRows.map((r) => [r.yil, r.deger]));
  const verimByYear = new Map(verimRows.map((r) => [r.yil, r.deger]));
  const merged = uretimRows.map((r) => ({
    yil: r.yil,
    uretim_ton: r.deger,
    ekilen_alan_da: alanByYear.get(r.yil) ?? null,
    verim_kg_da: verimByYear.get(r.yil) ?? null,
  }));

  const kpi1 = latestNonZero(uretimRows);
  const kpi2 = latestNonZero(alanRows);
  const kpi3 = latestNonZero(verimRows);
  const hasAlan = alanRows.length > 0;
  // Karışık birimli gruplarda uç boş seri döndürüyor (ağaç başına verimle
  // dekar başına verim ortalanamaz), o yüzden kart da grafik serisi de düşüyor.
  const hasVerim = verimRows.length > 0;

  return (
    <div className="tvb-page">
      <div className="tvb-page__banner">{title}</div>

      {isLoading && <p className="tvb-status">Yükleniyor…</p>}

      {!isLoading && (
        <>
          <div className="tvb-page__controls">
            <KpiCard label={`${productionLabel} Miktarı`} value={formatNumber(kpi1.value)} suffix="Ton" period={kpi1.yil} changePct={kpi1.pct} />
            {hasAlan && <KpiCard label="Ekilen Alan" value={formatNumber(kpi2.value)} suffix="Dekar" period={kpi2.yil} changePct={kpi2.pct} />}
            {hasVerim && <KpiCard label="Verim" value={formatNumber(kpi3.value)} suffix={verimBirim} period={kpi3.yil} changePct={kpi3.pct} />}
          </div>

          {merged.length > 0 && (
            <div className="tvb-section">
              {/* Üretim + ekilen alan share the left axis (both large quantities,
                  zero-based bars); verim (kg/dekar veya kg/ağaç, ~onlar-yüzler)
                  rides the right axis so it isn't flattened against the
                  millions on the left. */}
              <YearlyChart
                data={merged as unknown as Record<string, number | string>[]}
                xKey="yil"
                series={[
                  { key: 'uretim_ton', label: `${productionLabel} (Ton)`, type: 'bar' },
                  ...(hasAlan ? [{ key: 'ekilen_alan_da', label: 'Ekilen Alan (Dekar)', type: 'bar' as const }] : []),
                  ...(hasVerim ? [{ key: 'verim_kg_da', label: `Verim (${verimBirim})`, type: 'line' as const, axis: 'right' as const }] : []),
                ]}
              />
            </div>
          )}

          {tradeUrunler.length > 0 && <TradeTrendSection title="Dış Ticaret" urunler={tradeUrunler} modul="bitkisel" />}
        </>
      )}
    </div>
  );
}
