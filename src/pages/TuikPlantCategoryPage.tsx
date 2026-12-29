import { celiskiNotu } from '../services/bitkiselIl';
import { usePlantData } from './plant/usePlantData';
import PlantFilters from './plant/PlantFilters';
import PlantKpiPanel from './plant/PlantKpiPanel';
import PlantMainCharts from './plant/PlantMainCharts';
import PlantAnalysisCharts from './plant/PlantAnalysisCharts';
import UlusalNihaiBolumu from './plant/UlusalNihaiBolumu';
import { useSonYillar, useUlusalNihai } from './plant/ulusalNihai';

export type { TuikPlantCategoryPageProps } from './plant/plantTypes';
import type { TuikPlantCategoryPageProps } from './plant/plantTypes';

export default function TuikPlantCategoryPage(props: TuikPlantCategoryPageProps) {
  const { title, subtitle, icon, extraSection } = props;
  const data = usePlantData(props);
  const nihai = useUlusalNihai(data.selectedProducts, props.bultenGruplari);
  const sonYillar = useSonYillar(data.selectedProducts);
  /* Trend tahmini yalnız AYNI kayıt için nihai değer varsa gizleniyor: ulusal
     üretim ve seçimin tamamı. İl/bölge veya alan seçiliyken nihai değer yok. */
  const nihaiToplam = data.selectedUnsur === 'Üretim' && !data.selectedRegion && !data.selectedProvince
    ? nihai?.secimToplami ?? null : null;

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>{icon}{title}</h1>
        <p className="page-subtitle">{subtitle}</p>
      </div>

      {/* Filtreler */}
      <PlantFilters
        productList={data.productList}
        selectedProducts={data.selectedProducts}
        setSelectedProducts={data.setSelectedProducts}
        filteredUnsurOptions={data.filteredUnsurOptions}
        selectedUnsur={data.selectedUnsur}
        setSelectedUnsur={data.setSelectedUnsur}
        selectedYear={data.selectedYear}
        setSelectedYear={data.setSelectedYear}
        selectedRegion={data.selectedRegion}
        setSelectedRegion={data.setSelectedRegion}
        selectedProvince={data.selectedProvince}
        setSelectedProvince={data.setSelectedProvince}
        provinceList={data.provinceList}
      />

      <UlusalNihaiBolumu nihai={nihai} sonYillar={sonYillar} />

      {data.loading ? (
        <div className="loading">
          <div className="loading-spinner" />
          <p>Veriler yükleniyor...</p>
        </div>
      ) : (
        <>
          {celiskiNotu(data.celiskiler) && <p className="tv-uyari-satir">{celiskiNotu(data.celiskiler)}</p>}
          {data.sonradan.length > 0 && (
            <p className="tv-uyari-satir">
              Seri başlangıcı: {data.sonradan.map(([u, y]) => `${u} ${y}`).join(' · ')}. O yıllarda yıllık değişim hesaplanmıyor.
            </p>
          )}
          <PlantKpiPanel
            totalValue={data.totalValue}
            yoyChange={data.yoyChange}
            selectedProvince={data.selectedProvince || null}
            topCity={data.topCity}
            topCityValue={data.topCityValue}
            productCount={data.productCount}
            currentBirim={data.currentBirim}
            selectedYear={data.selectedYear}
            cagr5Year={data.cagr5Year}
            yieldTrend={data.yieldTrend}
            forecast={data.forecast}
            nihaiToplam={nihaiToplam}
            kapsam={data.selectedProvince || data.selectedRegion || 'iller toplamı'}
            growthDriver={data.growthDriver}
          />
          <PlantMainCharts
            yearlyData={data.yearlyData}
            cityData={data.cityData}
            regionData={data.regionData}
            productCompareData={data.productCompareData}
            selectedUnsur={data.selectedUnsur}
            currentBirim={data.currentBirim}
            selectedYear={data.selectedYear}
          />
          <PlantAnalysisCharts
            scatterData={data.scatterData}
            districtData={data.districtData}
            cityData={data.cityData}
            radarData={data.radarData}
            yieldTrendData={data.yieldTrendData}
            selectedProvince={data.selectedProvince}
            setSelectedProvince={data.setSelectedProvince}
            selectedUnsur={data.selectedUnsur}
            currentBirim={data.currentBirim}
            selectedYear={data.selectedYear}
            radarYears={data.radarYears}
            verimBirimi={data.verimBirimi}
          />
          {extraSection}
        </>
      )}
    </div>
  );
}
