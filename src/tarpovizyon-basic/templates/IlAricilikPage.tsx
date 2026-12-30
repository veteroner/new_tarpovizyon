import { useQuery } from '@tanstack/react-query';
import { fetchRows } from '../api';
import { KpiCard } from '../charts/KpiCard';
import { TurkeyProvinceMap } from '../charts/TurkeyProvinceMap';
import { RankingBlock } from '../charts/RankingBlock';
import { RankedTable } from '../charts/RankedTable';
import { ARICILIK_ROUTE, ARICILIK_YILI, ARICILIK_KAYNAK, validateAricilikSnapshot } from '../../utils/aricilikResmi';

export type IlAricilikPageConfig = { title: string };
const exact = new Intl.NumberFormat('tr-TR', {maximumFractionDigits: 2});

export function IlAricilikPage({ config }: { config: IlAricilikPageConfig }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['tvb-il-aricilik-resmi', ARICILIK_YILI],
    queryFn: async () => validateAricilikSnapshot(await fetchRows(ARICILIK_ROUTE, { yil: ARICILIK_YILI, limit: '82' })),
  });
  const rows = data?.provinces ?? [];
  const national = data?.national;
  const mapValues = Object.fromEntries(rows.map(r => [r.il, r.bal_uretimi_ton]));
  const items = rows.map(r => ({ name: r.il, value: r.bal_uretimi_ton }));
  const kovanItems = rows.map(r => ({ name: r.il, value: r.toplam_kovan }));
  const ariciItems = rows.map(r => ({ name: r.il, value: r.isletme_sayisi }));
  return (
    <div className="tvb-page">
      <div className="tvb-page__banner">{config.title}</div>
      {isLoading && <p>Arıcılık verileri yükleniyor…</p>}
      {isError && <p role="alert">Resmî arıcılık verisi doğrulanamadı; sayısal gösterimler yayınlanmıyor.</p>}
      {national && <>
        <div className="tvb-page__controls">
          <KpiCard label="Bal Üretimi" value={exact.format(national.bal_uretimi_ton)} suffix="Ton" period={ARICILIK_YILI} />
          <KpiCard label="Kovan Varlığı" value={exact.format(national.toplam_kovan)} suffix="Adet" period={ARICILIK_YILI} />
          <KpiCard label="Arıcılık İşletmesi Sayısı" value={exact.format(national.isletme_sayisi)} suffix="Adet" period={ARICILIK_YILI} />
          <KpiCard label="Balmumu Üretimi" value={exact.format(national.balmumu_uretimi_ton)} suffix="Ton" period={ARICILIK_YILI} />
        </div>
        <p>Kaynak: <a href={ARICILIK_KAYNAK}>TÜİK / TAGEM, 2025</a>. İl üretimleri ton düzeyinde yuvarlandığı için toplamları ülke toplamından küçük miktarlarda farklı olabilir.</p>
        <div className="tvb-section">
          <h3>İllere Göre Bal Üretimi (Ton, {ARICILIK_YILI})</h3>
          <TurkeyProvinceMap values={mapValues} birim="Ton" />
        </div>
        <div className="tvb-section"><RankingBlock items={items} /></div>
        <div className="tvb-section">
          <h3>İllere Göre Kovan Varlığı ({ARICILIK_YILI})</h3>
          <RankedTable items={kovanItems} nameLabel="İl" valueLabel="Kovan (Adet)" />
        </div>
        <div className="tvb-section">
          <h3>İllere Göre Arıcılık İşletmesi Sayısı ({ARICILIK_YILI})</h3>
          <RankedTable items={ariciItems} nameLabel="İl" valueLabel="İşletme Sayısı (Adet)" />
        </div>
      </>}
    </div>
  );
}
