import { SON_YIL } from '../plant/plantTypes';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { fetchAgg, num, type Row } from '../../services/d1';
import { fetchIlTekil, ilceIlAnahtari } from '../../services/bitkiselIl';
import { grupla, olcu } from '../plant/bitkiselHesap';

const R = 'tuik/bitkisel-uretim';
// Toplam/ülke satırları (eski sorgulardaki NOT IN listeleri).
const TOPLAM_IL = ['TOPLAM', 'Toplam', 'TÜRKİYE', 'Türkiye'];
const TOPLAM_ILCE = ['TOPLAM', 'Toplam'];
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { getRegionByProvince } from '../../utils/productionCategories';
import type {
  ProvincialData,
  DistrictData,
  YearlyTrendData,
  RegionalSummary,
  AggregatedMetrics,
} from './provincialPlantUtils';
import {
  YEARS,
  DEFAULT_PRODUCTS,
  REGION_COLORS,
  DEFAULT_METRICS,
} from './provincialPlantUtils';

export interface ProvincialPlantData {
  pageRef: React.RefObject<HTMLDivElement | null>;
  loading: boolean;
  activeTab: string;
  setActiveTab: (v: string) => void;
  selectedYear: string;
  setSelectedYear: (v: string) => void;
  selectedProducts: string[];
  setSelectedProducts: (v: string[]) => void;
  selectedUnsur: string;
  setSelectedUnsur: (v: string) => void;
  selectedRegion: string;
  setSelectedRegion: (v: string) => void;
  selectedProvince: string | null;
  setSelectedProvince: (v: string | null) => void;
  yearRange: [number, number];
  setYearRange: (v: [number, number]) => void;
  productList: string[];
  provincialData: ProvincialData[];
  districtData: DistrictData[];
  yearlyTrendData: YearlyTrendData[];
  regionalSummary: RegionalSummary[];
  metrics: AggregatedMetrics;
  celiskiler: string[];
  filteredProvincialData: ProvincialData[];
  top10Provinces: ProvincialData[];
  exportToExcel: () => void;
  exportToPDF: () => Promise<void>;
}

const buyume = (simdi: number, once: number): number => (once > 0 ? ((simdi - once) / once) * 100 : 0);

export function useProvincialPlantData(): ProvincialPlantData {
  const pageRef = useRef<HTMLDivElement>(null);

  const [selectedYear, setSelectedYear] = useState(`y${SON_YIL}`);
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [selectedUnsur, setSelectedUnsur] = useState('Üretim');
  const [selectedRegion, setSelectedRegion] = useState('Tümü');
  const [selectedProvince, setSelectedProvince] = useState<string | null>(null);
  const [yearRange, setYearRange] = useState<[number, number]>([2019, 2024]);

  const [productList, setProductList] = useState<string[]>([]);
  const [provincialData, setProvincialData] = useState<ProvincialData[]>([]);
  const [districtData, setDistrictData] = useState<DistrictData[]>([]);
  const [yearlyTrendData, setYearlyTrendData] = useState<YearlyTrendData[]>([]);
  const [regionalSummary, setRegionalSummary] = useState<RegionalSummary[]>([]);
  const [metrics, setMetrics] = useState<AggregatedMetrics>(DEFAULT_METRICS);

  const [loading, setLoading] = useState(false);
  const [celiskiler, setCeliskiler] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState('overview');

  // Load product list from database
  useEffect(() => {
    const loadProducts = async () => {
      try {
        // HAVING total_production > 0 ve NOT IN (…) süzgeçleri istemcide.
        const satirlar = (await fetchIlTekil([2024], { where: { unsur: 'Üretim' } })).satirlar.filter((r) => !TOPLAM_IL.includes(String(r.yer ?? '')));
        const urunToplam = new Map<string, number>();
        for (const r of satirlar) {
          const u = String(r.urun ?? '');
          urunToplam.set(u, (urunToplam.get(u) ?? 0) + num(r.sum_y2024));
        }
        const products = [...urunToplam.entries()]
          .filter(([, v]) => v > 0)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 50)
          .map(([u]) => u);

        setProductList(products);

        const defaultSelection = DEFAULT_PRODUCTS.filter(p => products.includes(p));
        if (defaultSelection.length > 0) {
          setSelectedProducts(defaultSelection);
        } else if (products.length > 0) {
          setSelectedProducts(products.slice(0, Math.min(3, products.length)));
        }
      } catch (error) {
        console.error('Ürün listesi yüklenirken hata:', error);
        setProductList([]);
      }
    };

    loadProducts();
  }, []);

  // Data Loading Functions
  const loadProvincialData = useCallback(async () => {
    if (selectedProducts.length === 0) {
      setProvincialData([]);
      setRegionalSummary([]);
      setMetrics(DEFAULT_METRICS);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const yil = Number(selectedYear.slice(1));
      const { satirlar, celiskiler: c } = await fetchIlTekil([yil, yil - 1], { whereIn: { urun: selectedProducts } });
      setCeliskiler(c);
      const ilRows = satirlar.filter((r) => !TOPLAM_IL.includes(String(r.yer ?? '')))
        .map((r): Row => ({ ...r, bolge: getRegionByProvince(String(r.yer ?? '')) || 'Diğer' }));
      const ilSirali = grupla(ilRows, 'yer', selectedUnsur, yil);
      // Verimde pay yok: verimler toplanamaz.
      const total = olcu(ilRows, selectedUnsur, yil);
      const oncekiToplam = olcu(ilRows, selectedUnsur, yil - 1);

      const processed: ProvincialData[] = ilSirali.map(([province, currentVal], idx) => {
        const kendi = ilRows.filter((r) => r.yer === province);
        const urunler = grupla(kendi, 'urun', selectedUnsur, yil);
        return {
          province,
          region: String(kendi[0].bolge),
          totalProduction: currentVal,
          growthRate: buyume(currentVal, olcu(kendi, selectedUnsur, yil - 1)),
          dominantProduct: urunler[0]?.[0] ?? 'Bilinmiyor',
          productAmounts: Object.fromEntries(urunler),
          marketShare: selectedUnsur === 'Verim' ? 0 : (currentVal / total) * 100,
          rank: idx + 1,
        };
      });

      setProvincialData(processed);

      // Regional Summary
      const regions: RegionalSummary[] = grupla(ilRows, 'bolge', selectedUnsur, yil).map(([region, deger]) => {
        const adet = processed.filter((x) => x.region === region).length;
        return {
          region,
          totalProduction: deger,
          provinceCount: adet,
          averagePerProvince: selectedUnsur === 'Verim' ? deger : deger / adet,
          growthRate: buyume(deger, olcu(ilRows.filter((r) => r.bolge === region), selectedUnsur, yil - 1)),
          color: REGION_COLORS[region] || '#64748b',
        };
      });

      setRegionalSummary(regions);

      // Metrics
      const leader = processed[0]?.province || '';
      const fastest = processed.reduce((max, p) => p.growthRate > max.growthRate ? p : max, processed[0] || { growthRate: 0, province: '' });

      setMetrics({
        totalProduction: total,
        leaderProvince: leader,
        fastestGrowing: fastest?.province || '',
        activeProvinces: processed.length,
        avgGrowthRate: buyume(total, oncekiToplam)
      });

    } catch (error) {
      console.error('Error loading provincial data:', error);
    } finally {
      setLoading(false);
    }
  }, [selectedYear, selectedProducts, selectedUnsur]);

  const loadDistrictData = useCallback(async () => {
    if (!selectedProvince || selectedProducts.length === 0) {
      setDistrictData([]);
      return;
    }

    setLoading(true);
    try {
      const yil = Number(selectedYear.slice(1));
      const rows = (await fetchAgg(R, {
        groupBy: ['yer', 'unsur', 'urun'], sum: [`y${yil}`, `y${yil - 1}`],
        where: { duzeykod: 4, ili: ilceIlAnahtari(selectedProvince) },
        whereIn: { urun: selectedProducts },
      })).filter((r) => String(r.yer ?? '') !== '' && !TOPLAM_ILCE.includes(String(r.yer)));
      const provinceTotal = olcu(rows, selectedUnsur, yil);

      const processed: DistrictData[] = grupla(rows, 'yer', selectedUnsur, yil).map(([district, currentVal]) => {
        const kendi = rows.filter((r) => r.yer === district);
        const growth = buyume(currentVal, olcu(kendi, selectedUnsur, yil - 1));
        return {
          district,
          province: selectedProvince,
          totalProduction: currentVal,
          provinceShare: selectedUnsur === 'Verim' ? 0 : (currentVal / provinceTotal) * 100,
          dominantProduct: grupla(kendi, 'urun', selectedUnsur, yil)[0]?.[0] ?? 'Bilinmiyor',
          growthRate: growth,
          trend: growth > 2 ? 'increasing' : growth < -2 ? 'decreasing' : 'stable',
        };
      });

      setDistrictData(processed);
    } catch (error) {
      console.error('Error loading district data:', error);
    } finally {
      setLoading(false);
    }
  }, [selectedProvince, selectedYear, selectedProducts, selectedUnsur]);

  const loadYearlyTrend = useCallback(async () => {
    if (selectedProducts.length === 0) {
      setYearlyTrendData([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const satirlar = (await fetchIlTekil(YEARS.map(Number), { whereIn: { urun: selectedProducts } })).satirlar.filter((r) => !TOPLAM_IL.includes(String(r.yer ?? '')));
      {
        const trendData: YearlyTrendData[] = YEARS.map(year => ({
          year,
          value: olcu(satirlar, selectedUnsur, Number(year)),
        }));

        setYearlyTrendData(trendData);
      }
    } catch (error) {
      console.error('Error loading yearly trend:', error);
    } finally {
      setLoading(false);
    }
  }, [selectedProducts, selectedUnsur]);

  // Effects
  useEffect(() => {
    loadProvincialData();
  }, [loadProvincialData]);

  useEffect(() => {
    loadDistrictData();
  }, [loadDistrictData]);

  useEffect(() => {
    if (activeTab === 'trends') {
      loadYearlyTrend();
    }
  }, [activeTab, loadYearlyTrend]);

  // Export Functions
  const exportToExcel = () => {
    const ws = XLSX.utils.json_to_sheet(provincialData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'İl Bitkisel Üretim');
    XLSX.writeFile(wb, `il-bitkisel-uretim-${selectedYear}.xlsx`);
  };

  const exportToPDF = async () => {
    if (!pageRef.current) return;
    const canvas = await html2canvas(pageRef.current);
    const imgData = canvas.toDataURL('image/png');
    const pdf = new jsPDF('p', 'mm', 'a4');
    const imgWidth = 210;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;
    pdf.addImage(imgData, 'PNG', 0, 0, imgWidth, imgHeight);
    pdf.save(`il-bitkisel-uretim-${selectedYear}.pdf`);
  };

  // Filtered Data
  const filteredProvincialData = useMemo(() => {
    let filtered = provincialData;
    if (selectedRegion !== 'Tümü') {
      filtered = filtered.filter(p => p.region === selectedRegion);
    }
    return filtered;
  }, [provincialData, selectedRegion]);

  const top10Provinces = useMemo(() => filteredProvincialData.slice(0, 10), [filteredProvincialData]);

  return {
    pageRef,
    loading,
    activeTab,
    setActiveTab,
    selectedYear,
    setSelectedYear,
    selectedProducts,
    setSelectedProducts,
    selectedUnsur,
    setSelectedUnsur,
    selectedRegion,
    setSelectedRegion,
    selectedProvince,
    setSelectedProvince,
    yearRange,
    setYearRange,
    productList,
    provincialData,
    districtData,
    yearlyTrendData,
    regionalSummary,
    metrics,
    celiskiler,
    filteredProvincialData,
    top10Provinces,
    exportToExcel,
    exportToPDF,
  };
}
