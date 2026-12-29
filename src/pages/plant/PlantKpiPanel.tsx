import { yuzde } from '../../utils/sayi';
import { Card } from '../../components/ui/Card';
import { fmt, SON_YIL } from './plantTypes';
import { BarChart3, Trophy, TrendingUp, TrendingDown } from 'lucide-react';

interface PlantKpiPanelProps {
  totalValue: number;
  yoyChange: number | null;
  selectedProvince: string | null;
  topCity: string;
  topCityValue: number;
  productCount: number;
  currentBirim: string;
  selectedYear: number;
  cagr5Year: number;
  yieldTrend: number | null;
  forecast: number;
  /** Aynı kaydın nihai değeri; varsa tahminin yerini alıyor. */
  nihaiToplam?: number | null;
  /** Tahminin coğrafi kapsamı: il, bölge ya da illerin toplamı. */
  kapsam: string;
  growthDriver: string;
}

export default function PlantKpiPanel({
  totalValue, yoyChange, selectedProvince, topCity, topCityValue, productCount,
  currentBirim, selectedYear, cagr5Year, yieldTrend, forecast, nihaiToplam = null, kapsam, growthDriver,
}: PlantKpiPanelProps) {
  return (
    <>
      {/* ─── KPI Kartları ─── */}
      <div className="kpi-grid">
        <div className="kpi-card large">
          <div className="kpi-header"><span className="kpi-title">{currentBirim.startsWith('kg') ? 'ORTALAMA VERİM' : (selectedProvince ? 'İL TOPLAMI' : 'İLLER TOPLAMI')}</span></div>
          <div className="kpi-value">{fmt(totalValue)}</div>
          <div className="kpi-subtitle">{currentBirim} ({selectedYear})</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-header">
            <span className="kpi-title">YILLIK DEĞİŞİM</span>
            {yoyChange !== null && <div className={`kpi-icon ${yoyChange >= 0 ? 'green' : 'red'}`}>{yoyChange >= 0 ? <TrendingUp size={18} aria-hidden="true" /> : <TrendingDown size={18} aria-hidden="true" />}</div>}
          </div>
          <div className="kpi-value" style={yoyChange === null ? undefined : { color: yoyChange >= 0 ? '#22c55e' : '#ef4444' }}>
            {yoyChange === null ? '—' : yuzde(yoyChange, 1, true)}
          </div>
          <div className="kpi-subtitle">{yoyChange === null ? 'Karşılaştırılabilir önceki yıl yok' : `${selectedYear - 1} yılına göre`}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-header"><span className="kpi-title">LİDER İL</span><div className="kpi-icon green"><Trophy size={18} aria-hidden="true" /></div></div>
          <div className="kpi-value" style={{ fontSize: '1.1rem' }}>{topCity}</div>
          <div className="kpi-subtitle">{fmt(topCityValue)} {currentBirim}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-header"><span className="kpi-title">ÜRÜN SAYISI</span><div className="kpi-icon blue"><BarChart3 size={18} aria-hidden="true" /></div></div>
          <div className="kpi-value">{productCount}</div>
          <div className="kpi-subtitle">Seçili ürün</div>
        </div>
      </div>

      {/* Degrade zemin + cam karolar kaldırıldı; ortak `.hero-ozet` düzeni. */}
      <Card className="hero-ozet" aralik="normal">
        <h3 className="ui-card-title hero-ozet-baslik">Tarım içgörü özeti</h3>
        <div className="hero-ozet-izgara">
          {[
            { etiket: '5 yıllık BBO', deger: yuzde(cagr5Year, 1, true), alt: 'Yıllık bileşik büyüme' },
            { etiket: 'Verimlilik trendi', deger: yieldTrend === null ? '—' : yuzde(yieldTrend, 1, true), alt: yieldTrend === null ? 'Verim verisi yok' : `${SON_YIL - 2}–${SON_YIL} verim değişimi` },
            /* Tahmin her zaman serinin SON yılından sonrası için hesaplanıyor;
               etiket seçili yıla bağlıyken geçmiş yılda yanlış yıl yazıyordu. */
            nihaiToplam !== null
              ? { etiket: `${SON_YIL + 1} nihai`, deger: fmt(nihaiToplam), alt: 'TÜİK, Türkiye geneli' }
              : { etiket: `Tahmin ${SON_YIL + 1}`, deger: forecast > 0 ? fmt(forecast) : '—', alt: `Seçili ürünler için tahmin (${kapsam}); doğrusal trend, TÜİK verisi değil` },
            { etiket: 'Değişimin kaynağı', deger: growthDriver, alt: `${SON_YIL - 5}–${SON_YIL}, net` },
          ].map((o) => (
            <div className="hero-ozet-oge" key={o.etiket}>
              <div className="hero-ozet-etiket">{o.etiket}</div>
              <div className="hero-ozet-deger">{o.deger}</div>
              <div className="hero-ozet-alt">{o.alt}</div>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
