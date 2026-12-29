import { Link } from 'react-router-dom';
import { yuzde } from '../../../utils/sayi';
import { BolumKategorileri } from '../../charts/BolumKategorileri';
import { useBitkiselKartlar, useTumBultenler, type BultenOzeti, type YilDeger } from './useBitkiselKartlar';
import type { BitkiselKart } from './kartlar';

/**
 * Bitkisel üretimin iniş sayfası — yalnızca kartlar.
 *
 * Hayvancılıktaki mantığın aynısı: giren kişi önce "durum ne" sorusunun
 * cevabını görüyor, kartlara basınca detaya iniyor, en altta da "başka ne var"
 * cevaplanıyor. Fark, kartların ÜRÜN değil ÜRÜN GRUBU olması — gerekçesi
 * `kartlar.ts` başında.
 */

const sayi = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });

/** Sıfır olmayan son yıl — TÜİK cari yılı boş satırla açabiliyor. */
function sonDolu(veri: YilDeger[]) {
  for (let i = veri.length - 1; i >= 0; i--) {
    if (Number.isFinite(veri[i].deger) && veri[i].deger > 0) return { son: veri[i], onceki: veri[i - 1] };
  }
  return { son: undefined, onceki: undefined };
}

function Kart({ kart, veri, bulten }: {
  kart: BitkiselKart;
  veri: YilDeger[];
  /** TÜİK bülteninin grup toplamı (nihai ya da tahmin) — ayrı satırda. */
  bulten?: BultenOzeti;
}) {
  const { son, onceki } = sonDolu(veri);
  /* Ürün toplamı o yıla zaten ulaştıysa bülten satırı tekrar olur. */
  const ek = bulten && (!son || bulten.yil > son.yil) ? bulten : undefined;
  const degisim = son && onceki && onceki.deger !== 0
    ? ((son.deger - onceki.deger) / onceki.deger) * 100 : null;
  const artan = degisim !== null && degisim >= 0;

  return (
    <Link to={`/tarpovizyon-basic/bitkisel-genel/uretim-ozeti/${kart.id}`} className="tvb-kart">
      <span className="tvb-kart__ad">{kart.label}</span>
      {/*
        * Yıl DEĞERİN YANINDA, ayrı satırda değil. Kartlar farklı yıllarda
        * olabiliyor (2025'i tamamlanan grup 2025, diğerleri 2024) — yani yıl
        * gerekli bilgi; ama tek başına bir satırda başıboş duruyordu.
        */}
      <span className="tvb-kart__deger">
        {son ? sayi.format(son.deger) : '—'}<small> ton</small>
        {son && <small className="tvb-kart__yil"> · {son.yil}</small>}
      </span>
      {degisim !== null && (
        <span className={`tvb-kart__degisim ${artan ? 'tvb-kart__degisim--artan' : 'tvb-kart__degisim--azalan'}`}>
          {artan ? '▲' : '▼'} {yuzde(Math.abs(degisim), 1)} <small>geçen yıla göre</small>
        </span>
      )}
      {/*
        * BÜLTEN AYRI SATIRDA. Ana rakam kartın sayılan ürünlerinin toplamı;
        * bülten TÜİK'in grup toplamı, kapsamı daha geniş. İkisini aynı künyeye
        * koymak kapsamları karıştırırdı. Tahmin ise adıyla anılıyor —
        * olmamış bir üretimi olmuş gibi göstermemek için.
        */}
      {ek && (
        <span className="tvb-kart__tahmin">
          {ek.tahminMi ? `${ek.yil} tahmini` : `${ek.yil} nihai (TÜİK grup toplamı)`}: {sayi.format(ek.deger)} ton
          {Number.isFinite(ek.oncekiDeger) && (ek.oncekiDeger as number) > 0 && (
            <span className={ek.deger >= (ek.oncekiDeger as number) ? 'tvb-kart__degisim--artan' : 'tvb-kart__degisim--azalan'}>
              {' '}{ek.deger >= (ek.oncekiDeger as number) ? '▲' : '▼'}
              {' '}{yuzde(Math.abs(((ek.deger - (ek.oncekiDeger as number)) / (ek.oncekiDeger as number)) * 100), 1)}
            </span>
          )}
        </span>
      )}
      <span className="tvb-kart__donem">{kart.parcalar.length} ürün</span>
    </Link>
  );
}

export function BitkiselOzetPage() {
  const { yukleniyor, seriler } = useBitkiselKartlar();
  const bultenler = useTumBultenler();

  return (
    <div className="tvb-page">
      <div className="tvb-page__banner tvb-page__banner--orange">Bitkisel Üretim — Türkiye</div>
      {yukleniyor
        ? <p className="tvb-status">Yükleniyor…</p>
        : (
          <div className="tvb-section">
            <h3>Ürün Grupları</h3>
            <div className="tvb-kartlar">
              {seriler.map(({ kart, veri }) => (
                <Kart key={kart.id} kart={kart} veri={veri} bulten={bultenler[kart.id]} />
              ))}
            </div>
          </div>
        )}
      <BolumKategorileri bolumYolu="bitkisel-genel" />
    </div>
  );
}
