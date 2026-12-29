import { sayi, yuzde } from '../../utils/sayi';
import { pct, SON_YIL } from './plantTypes';
import { NIHAI_YIL, type NihaiSatir, type NihaiSonuc, type SonYillar } from './ulusalNihai';

function Satir({ s }: { s: NihaiSatir }) {
  const degisim = s.onceki ? pct(s.deger, s.onceki) : null;
  return (
    <div className="table-row">
      <div className="table-info">
        <div className="table-name">{s.etiket}{s.altTurler ? ' (tüm alt türler)' : ''}</div>
        <div className="table-subtext">
          {degisim !== null ? `${NIHAI_YIL - 1} yılına göre ${yuzde(degisim, 1, true)}` : `${NIHAI_YIL - 1} karşılaştırması yok`}
          {s.altTurler && ` · ${s.altTurler.join(', ')}: alt türde son yıl ${SON_YIL}`}
        </div>
      </div>
      <div className="table-value green">{sayi(s.deger, 0)} ton</div>
    </div>
  );
}

/** Nihai bültenin ulusal rakamları. Filtredeki yıl ve bölgeden BAĞIMSIZ — başlıkta yazıyor. */
export default function UlusalNihaiBolumu({ nihai, sonYillar }: { nihai: NihaiSonuc | null; sonYillar: SonYillar }) {
  if (!nihai || (!nihai.gruplar.length && !nihai.urunler.length)) return null;
  return (
    <section className="data-table" aria-label={`${NIHAI_YIL} nihai üretim, Türkiye geneli`} style={{ marginBottom: 20 }}>
      <h3 className="data-table-title">{NIHAI_YIL} nihai üretim — Türkiye geneli</h3>
      {nihai.gruplar.map((s) => <Satir key={`g-${s.etiket}`} s={s} />)}
      {nihai.urunler.length > 0 && nihai.gruplar.length > 0 && (
        <p className="table-subtext" style={{ margin: '12px 0 4px' }}>Seçili ürünler</p>
      )}
      {nihai.urunler.map((s) => <Satir key={`u-${s.etiket}`} s={s} />)}
      {nihai.yayimlanmayan.length > 0 && (
        <p className="tv-uyari-satir">Bültende {NIHAI_YIL} değeri yok: {nihai.yayimlanmayan.join(', ')}.</p>
      )}
      <p className="tv-uyari-satir">
        Kaynak: TÜİK Bitkisel Üretim İstatistikleri, nihai. Yıl ve bölge filtresi bu bölümü değiştirmez.
        {sonYillar.length > 0 && (
          <> Seçili ürünlerde son veri yılı: {sonYillar.map((s) => `${s.etiket} ${s.yil ?? 'yok'}`).join(' · ')}.</>
        )}
      </p>
    </section>
  );
}
