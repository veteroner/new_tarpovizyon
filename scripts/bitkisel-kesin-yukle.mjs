#!/usr/bin/env node
/**
 * TÜİK "Bitkisel Üretim İstatistikleri" (NİHAİ) bülteni → D1.
 *
 *   node scripts/bitkisel-kesin-yukle.mjs --bulten 58007 --api     # yerel kuru çalıştırma
 *   node scripts/bitkisel-kesin-yukle.mjs --bulten 58007           # CI, kuru
 *   node scripts/bitkisel-kesin-yukle.mjs --bulten 58007 --yaz     # yedekle, yaz, doğrula
 *
 * `bitkisel-bulten.mjs` TAHMİN bültenini yükler ve ikinci yılı hep tahmin=1
 * işaretler; nihai bülten onunla yüklenemez. Bu betik dosyaları kendisi indirir.
 *
 * ─── NE YAZILIR ─────────────────────────────────────────────────────────────
 * 1) bitkisel_bulten_grup — grup toplamları, tahmin=0. Aynı yılın tahmin=1
 *    satırları SİLİNMEZ; arayüz nihai varken tahmini göstermez.
 * 2) bitkisel_bulten_grup, dosya='urun:<kart>' — kartların ürün kırılımı.
 *    Buğday, arpa, ayçiçeği, elma… D1 ayrıntı tablosunda alt türlere bölünmüş;
 *    bülten yalnız toplamı veriyor. Toplamı alt türe yazmak ya da bölmek
 *    uydurma olurdu, bu yüzden ürün toplamı kendi yerinde duruyor.
 * 3) bitkisel_tr_uretim_detay — yalnız BİREBİR aynı ürünler, yalnız Üretim.
 *    Alan ve verim bültende yok; yazılmaz.
 *
 * ─── KANIT ──────────────────────────────────────────────────────────────────
 * Her ayrıntı eşlemesi önceki yılın değeriyle sınanıyor: bülten = D1 (yuvarlama
 * payı 0,5 ton). Tek istisna TÜİK'in "(r)" ile revize ettiğini söylediği
 * hücreler: orada önceki yıl da revize değere çekiliyor (verimiyle birlikte).
 * Hedef yılda FARKLI bir değer zaten varsa betik hiçbir şey yazmadan durur.
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import * as XLSX from 'xlsx';
import { damgaSql } from './lib/damga.mjs';

const arg = process.argv.slice(2);
const deger = (a, v) => { const i = arg.indexOf(a); return i >= 0 ? arg[i + 1] : v; };
const BULTEN = deger('--bulten', '');
const YEDEK = deger('--yedek', 'yedek');
const YAZ = arg.includes('--yaz');
const API = arg.includes('--api');
if (!/^\d+$/.test(BULTEN)) throw new Error('--bulten <numara> zorunlu');
if (YAZ && API) throw new Error('--api yalnız okur; --yaz ile kullanılamaz');

const PORTAL = 'https://veriportali.tuik.gov.tr';
const GRUP = 'bitkisel_bulten_grup';
const DETAY = 'bitkisel_tr_uretim_detay';

/* ─── Eşlemeler: bülten adı → D1 adı (yalnız birebir aynı ürün) ──────────── */

const DETAY_ESLEME = {
  tahillar: {
    'Çavdar': 'Çavdar', 'Yulaf': 'Yulaf', 'Kaplıca': 'Kaplıca', 'Darı': 'Darı', 'Kuş yemi': 'Kuş Yemi',
    'Tritikale': 'Triticale', 'Sorgum': 'Sorgum', 'Karabuğday': 'Kara Buğday',
    'Patates': 'Patates (Tatlı Patates Hariç)', 'Bezelye': 'Bezelye, Kuru', 'Nohut': 'Nohut, Kuru',
    'Fasulye (kuru)': 'Fasulye, Kuru', 'Mercimek (kırmızı)': 'Mercimek, Kuru (Kırmızı)',
    'Mercimek (yeşil)': 'Mercimek, Kuru (Yeşil)', 'Börülce': 'Börülce, Kuru', 'Burçak (dane)': 'Burçak (Dane)',
    'Mürdümük (culbant)': 'Mürdümük', 'Tatlı patates': 'Tatlı Patates', 'Yer elması': 'Yer Elması',
    'Salep bitkisi': 'Salep', 'Soya': 'Soya Fasulyesi', 'Yer fıstığı': 'Yerfıstığı, Kabuklu',
    'Susam': 'Susam Tohumu', 'Aspir': 'Aspir Tohumu', 'Kolza (kanola)': 'Kanola Veya Kolza Tohumu',
    'Keten (tohum)': 'Keten Tohumu', 'Kenevir (tohum)': 'Kenevir Tohumu', 'Haşhaş (tohum)': 'Haşhaş Tohumu',
    'Tütün': 'Tütün, İşlenmemiş', 'Şeker pancarı': 'Şeker Pancarı', 'Şeker kamışı': 'Şeker Kamışı',
    'Pamuk (kütlü)': 'Pamuk, Çırçırlanmamış (Kütlü)', 'Keten (lif)': 'Keten, Lif', 'Kenevir (lif)': 'Kenevir, Lif',
    'Buy': 'Buy (Çemen Otu)', 'Acı bakla': 'Acı Bakla (İnsan Tüketimi İçin)', 'Şerbetçi otu': 'Şerbetçiotu Kozalağı',
    'Yonca (tohum)': 'Yonca Tohumu', 'Korunga (tohum)': 'Korunga Tohumu', 'Çim tohumu': 'Çim Tohumu',
    'Oğul otu (melissa)': 'Oğul Otu (Melisa)', 'Ada çayı': 'Adaçayı', 'Gül (yağlık)': 'Gül, Yağlık',
    'Lavanta': 'Lavanta', 'Elit (şeker pancarı tohumu)': 'Şeker Pancarı Tohumları',
  },
  sebzeler: {
    'Soğan (taze)': 'Soğan (Taze)', 'Soğan (kuru)': 'Soğan (Kuru)', 'Sarımsak (taze)': 'Sarımsak (Taze)',
    'Sarımsak (kuru)': 'Sarımsak (Kuru)', 'Pırasa': 'Pırasa', 'Havuç': 'Havuç', 'Şalgam': 'Şalgam',
    'Pancar (kırmızı)': 'Kırmızı Pancar', 'Kereviz (kök)': 'Kereviz (Kök)', 'Turp (bayır)': 'Turp (Bayır)',
    'Turp (kırmızı)': 'Turp (Kırmızı)', 'Turp (beyaz)': 'Turp (Beyaz)', 'Acur': 'Acur',
    'Biber (salçalık, kapya)': 'Biber (Salçalık, Kapya)', 'Biber (dolmalık)': 'Biber (Dolmalık)',
    'Biber (sivri)': 'Biber (Sivri)', 'Biber (çarliston)': 'Biber (Çarliston)', 'Bamya': 'Bamya',
    'Patlıcan': 'Patlıcan', 'Kabak (sakız)': 'Kabak (Sakız)', 'Bal kabağı': 'Bal Kabağı',
    'Kabak (çerezlik)': 'Kabak (Çerezlik)', 'Bezelye (taze)': 'Bezelye, Taze', 'Fasulye (taze)': 'Fasulye, Taze',
    'Börülce (taze)': 'Börülce, Taze', 'Bakla (taze)': 'Bakla, Taze', 'Barbunya fasulye (taze)': 'Barbunya, Taze',
    'Kavun': 'Kavun', 'Karpuz': 'Karpuz', 'Pepino': 'Pepino', 'Kudret narı': 'Kudret Narı',
    'Karnabahar': 'Karnabahar', 'Brokoli': 'Brokoli', 'Lahana (beyaz)': 'Lahana (Beyaz)',
    'Lahana (kırmızı)': 'Lahana (Kırmızı)', 'Lahana (Brüksel)': 'Lahana (Brüksel)',
    'Lahana (kara yaprak)': 'Lahana (Kara Yaprak)', 'Marul (kıvırcık)': 'Marul (Kıvırcık)',
    'Marul (göbekli)': 'Marul (Göbekli)', 'Marul (aysberg)': 'Marul (İceberg)', 'Enginar': 'Enginar',
    'Kereviz (sap)': 'Kereviz (Sap)', 'Ispanak': 'Ispanak', 'Pazı': 'Pazı', 'Semizotu': 'Semizotu',
    'Maydanoz': 'Maydanoz', 'Roka': 'Roka', 'Tere': 'Tere', 'Nane': 'Nane', 'Dereotu': 'Dereotu',
    'Kuşkonmaz': 'Kuşkonmaz', 'Mantar (kültür)': 'Mantar (Kültür)',
  },
  meyveler: {
    'Muz': 'Muz, Plantain Ve Benzerleri', 'İncir': 'İncir (Yaş)', 'Kivi': 'Kivi', 'Avokado': 'Avokado',
    'Limon': 'Limon Ve Misket Limonu', 'Greyfurt (altıntop)': 'Greyfurt (Altıntop)', 'Turunç': 'Turunç',
    'Armut': 'Armut', 'Ayva': 'Ayva', 'Yenidünya': 'Yenidünya (Malta Eriği)', 'Muşmula': 'Muşmula',
    'Şeftali': 'Şeftali', 'Nektarin': 'Nektarin', 'Erik': 'Erik', 'Kayısı': 'Kayısı', 'Zerdali': 'Zerdali',
    'Kiraz': 'Kiraz', 'Vişne': 'Vişne', 'Kızılcık': 'Kızılcık', 'İğde': 'İğde', 'Hünnap': 'Hünnap',
    'Çilek': 'Çilek', 'Ahududu': 'Ahududu', 'Dut': 'Dut', 'Nar': 'Nar',
    'Trabzon hurması': 'Trabzon Hurması (Cennet Elması)', 'Keçiboynuzu': 'Keçiboynuzu (Harnup)',
    'Böğürtlen': 'Böğürtlen', 'Maviyemiş': 'Maviyemiş', 'Badem': 'Badem', 'Fındık': 'Fındık', 'Ceviz': 'Ceviz',
    'Kestane': 'Kestane', 'Antep fıstığı': 'Şam Fıstığı (Antep Fıstığı)',
    'Kırmızıbiber': 'Biber, Kuru, İşlenmemiş', 'Anason': 'Anason, İşlenmemiş', 'Kimyon': 'Kimyon, İşlenmemiş',
    'Kekik': 'Kekik, İşlenmemiş', 'Çörek otu': 'Çörek Otu Tohumu', 'Rezene': 'Rezene, İşlenmemiş',
    'Kişniş': 'Kişniş, İşlenmemiş', 'Süpürge otu': 'Süpürge Otu, İşlenmemiş',
    'Kapari (gebere otu)': 'Kapari, İşlenmemiş', 'Çay (yaş çay)': 'Çay Yaprakları',
  },
};

/*
 * BİLEREK AYRINTIYA YAZILMAYANLAR. Mısır ve çeltik birebir eşleşiyor, ama
 * "Türkiye Toplam Bitkisel Üretim" sayfası onları buğday ve arpayla TOPLUYOR.
 * O ikisinin alt tür kırılımı yayımlanmadan yalnız mısır+çeltik yazılırsa
 * kısmi yılı süzmeyen eski uygulama sürümleri toplamı 9 milyon ton gösterir.
 */
const BEKLETILEN = ['Mısır (dane)', 'Çeltik'];

/** Kart kırılımı: kart kimliği → { dosya, görünen ad → toplanacak bülten satırları }. */
const KART_URUN = {
  tahillar: { dosya: 'tahillar', urun: {
    'Buğday': ['Buğday'], 'Arpa': ['Arpa'], 'Mısır': ['Mısır (dane)'], 'Çeltik': ['Çeltik'],
    'Yulaf': ['Yulaf'], 'Çavdar': ['Çavdar'], 'Tritikale': ['Tritikale'] } },
  'yagli-tohumlar': { dosya: 'tahillar', urun: {
    'Ayçiçeği': ['Ayçiçeği'], 'Soya': ['Soya'], 'Kolza (Kanola)': ['Kolza (kanola)'], 'Aspir': ['Aspir'],
    'Yer fıstığı': ['Yer fıstığı'], 'Susam': ['Susam'] } },
  meyveler: { dosya: 'meyveler', urun: {
    'Üzüm': ['Üzüm'], 'Elma': ['Elma'], 'Portakal': ['Portakal'], 'Mandalina': ['Mandalina'], 'Limon': ['Limon'],
    'Greyfurt': ['Greyfurt (altıntop)'], 'Zeytin': ['Zeytin'], 'Fındık': ['Fındık'], 'Antep Fıstığı': ['Antep fıstığı'],
    'Ceviz': ['Ceviz'], 'Badem': ['Badem'], 'Kayısı': ['Kayısı'], 'Şeftali': ['Şeftali'], 'Kiraz': ['Kiraz'],
    'Armut': ['Armut'], 'Nar': ['Nar'], 'İncir': ['İncir'], 'Muz': ['Muz'], 'Çilek': ['Çilek'] } },
  sebzeler: { dosya: 'sebzeler', urun: {
    'Domates': ['Domates'], 'Karpuz': ['Karpuz'],
    'Biber': ['Biber (salçalık, kapya)', 'Biber (dolmalık)', 'Biber (sivri)', 'Biber (çarliston)'],
    'Hıyar': ['Hıyar'], 'Kavun': ['Kavun'], 'Soğan (Kuru)': ['Soğan (kuru)'], 'Sarımsak': ['Sarımsak (kuru)'] } },
};

/* ─── D1: CI'da REST, yerel kuru çalıştırmada herkese açık okuma ucu ─────── */

async function d1(sql) {
  const { CLOUDFLARE_API_TOKEN: t, CLOUDFLARE_ACCOUNT_ID: h, CLOUDFLARE_D1_DATABASE_ID: v } = process.env;
  if (!t || !h || !v) throw new Error('CLOUDFLARE_* ortam değişkenleri yok (yerelde --api kullan)');
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${h}/d1/database/${v}/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sql }),
    signal: AbortSignal.timeout(60_000),
  });
  const b = await r.json().catch(() => null);
  if (!r.ok || !b?.success) throw new Error(`D1 hatası (HTTP ${r.status}): ${JSON.stringify(b?.errors ?? b)}`);
  return b.result;
}

const UC = 'https://tarpovizyon-api.veteroner.workers.dev/api/';
async function tablo(ad) {
  if (!API) return (await d1(`SELECT * FROM ${ad} ORDER BY id`))[0].results;
  const r = await fetch(`${UC}${ad === GRUP ? 'bitkisel/bulten-grup' : 'bitkisel/uretim-detay'}`);
  if (!r.ok) throw new Error(`${ad}: HTTP ${r.status}`);
  return (await r.json()).data;
}

/* ─── TÜİK bülteni ───────────────────────────────────────────────────────── */

const BASLIK = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
  'X-Requested-With': 'XMLHttpRequest', Referer: `${PORTAL}/tr/press/${BULTEN}`,
};
const bekle = (ms) => new Promise((c) => { setTimeout(c, ms); });

async function indir(yol, ikili) {
  let hata;
  for (let i = 0; i < 4; i += 1) {
    if (i) await bekle(8000);
    try {
      const r = await fetch(PORTAL + yol, { headers: BASLIK, signal: AbortSignal.timeout(30_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      if (!ikili) return await r.json();
      const b = Buffer.from(await r.arrayBuffer());
      // Hız sınırında Excel yerine HTML dönüyor; imza bunu yakalıyor (XLS ya da XLSX).
      if (!/^(d0cf11e0|504b0304)/.test(b.subarray(0, 4).toString('hex'))) throw new Error('Excel değil (hız sınırı?)');
      return b;
    } catch (e) { hata = e; }
  }
  throw new Error(`${yol}: ${hata?.message}`);
}

const temizAd = (ham) => String(ham).split(/\r?\n/)[0].split(/\s*-\s+/)[0]
  .replace(/\s*\(\d\)\s*$/, '').replace(/\s+/g, ' ').trim();

function tabloOku(b) {
  const wb = XLSX.read(b, { type: 'buffer' });
  const r = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, blankrows: false });
  const h = r.findIndex((s) => s.filter((c) => /^20\d{2}$/.test(String(c ?? '').trim())).length === 2);
  if (h < 0) throw new Error('yıl başlığı bulunamadı');
  const [i0, i1] = r[h].map((c, i) => [c, i]).filter(([c]) => /^20\d{2}$/.test(String(c ?? '').trim())).map(([, i]) => i);
  const satir = [];
  for (const s of r.slice(h + 1)) {
    if (typeof s[i0] !== 'number' || typeof s[i1] !== 'number') continue;
    satir.push({ ad: temizAd(s[0]), ham: String(s[0]), grupMu: !/^\s/.test(String(s[0])),
      once: s[i0], son: s[i1], revize: String(s[i0 + 1] ?? '').includes('(r)') });
  }
  return { yil0: Number(r[h][i0]), yil1: Number(r[h][i1]), satir };
}

const { data: basin } = await indir(`/api/tr/press/${BULTEN}`);
if (basin.title !== 'Bitkisel Üretim İstatistikleri') {
  throw new Error(`Bülten ${BULTEN}: "${basin.title}" — nihai bülten değil, durduruldu`);
}
const YIL = Number(basin.period);
console.log(`Bülten ${BULTEN}: ${basin.title}, ${basin.period} (yayım ${basin.date.slice(0, 10)})`);

const kaynak = {};
for (const [dosya, re] of [['tahillar', /^Tahıllar/], ['sebzeler', /^Sebze/], ['meyveler', /^Meyve/]]) {
  const t = basin.tables.find((x) => re.test(x.title));
  if (!t) throw new Error(`${dosya} tablosu bültende yok`);
  kaynak[dosya] = tabloOku(await indir(t.url, true));
  const { yil0, yil1, satir } = kaynak[dosya];
  if (yil1 !== YIL || yil0 !== YIL - 1) throw new Error(`${dosya}: yıllar ${yil0}/${yil1}, beklenen ${YIL - 1}/${YIL}`);
  // Kapsam denetimi: grupların toplamı bültenin kendi "Toplam" satırını vermeli.
  const gruplar = satir.filter((s) => s.grupMu);
  const toplam = gruplar.find((s) => s.ad === 'Toplam');
  for (const alan of ['once', 'son']) {
    const t2 = gruplar.filter((s) => s !== toplam).reduce((a, s) => a + s[alan], 0);
    if (!toplam || Math.abs(t2 - toplam[alan]) > 1) throw new Error(`${dosya} ${alan}: gruplar ${t2} ≠ Toplam ${toplam?.[alan]}`);
  }
  console.log(`  ${dosya}: ${satir.length} satır, ${gruplar.length} grup, ${YIL} toplam ${toplam.son} t (gruplar toplamı tutuyor)`);
  await bekle(6500);
}

const bul = (dosya, ad) => {
  const x = kaynak[dosya].satir.filter((s) => s.ad === ad);
  if (x.length !== 1) throw new Error(`${dosya}: "${ad}" ${x.length} satırda — tablo düzeni değişmiş`);
  return x[0];
};

/* ─── Plan ───────────────────────────────────────────────────────────────── */

const esit = (a, b) => Math.abs(a - b) <= Math.max(1e-6, Math.abs(b) * 1e-9);
const q = (v) => `'${String(v).replace(/'/g, "''")}'`;
const tekrar = (satirlar, anahtar) => {
  const g = new Set();
  return satirlar.map(anahtar).filter((a) => g.size === g.add(a).size);
};

function planla(grup, detay) {
  const p = { grup: [], detay: [], revizyon: [], cakisma: [], red: [], ayni: 0 };

  /* 1–2) Bülten tablosu */
  const kesin = new Map(grup.filter((r) => !Number(r.tahmin)).map((r) => [`${r.dosya}|${r.grup}|${r.yil}`, Number(r.deger)]));
  const koy = (dosya, ad, yil, v) => {
    const eski = kesin.get(`${dosya}|${ad}|${yil}`);
    if (eski === undefined) p.grup.push({ dosya, grup: ad, yil, deger: v });
    else if (esit(eski, v)) p.ayni += 1;
    else p.cakisma.push(`${GRUP} ${dosya}/${ad} ${yil}: D1 ${eski} ≠ TÜİK ${v}`);
  };
  /* Mevcut grup adlarında sondaki boşluk korunmuş; aynı ada yazmak için eşliyoruz. */
  const mevcutAd = new Map(grup.map((r) => [`${r.dosya}|${r.grup.replace(/\s+/g, ' ').trim()}`, r.grup]));
  for (const [dosya, { satir }] of Object.entries(kaynak)) {
    for (const s of satir.filter((x) => x.grupMu)) {
      const ad = mevcutAd.get(`${dosya}|${s.ad}`);
      if (!ad) { p.cakisma.push(`${GRUP}: "${s.ad}" (${dosya}) D1'de yok — grup kapsamı değişmiş olabilir`); continue; }
      koy(dosya, ad, YIL - 1, s.once);
      koy(dosya, ad, YIL, s.son);
    }
  }
  for (const [kart, { dosya, urun }] of Object.entries(KART_URUN)) {
    for (const [ad, parcalar] of Object.entries(urun)) {
      const s = parcalar.map((x) => bul(dosya, x));
      koy(`urun:${kart}`, ad, YIL - 1, s.reduce((a, x) => a + x.once, 0));
      koy(`urun:${kart}`, ad, YIL, s.reduce((a, x) => a + x.son, 0));
    }
  }

  /* 3) Ayrıntı tablosu */
  const D = new Map(detay.map((r) => [`${r.urun}|${r.unsur}|${r.yil}`, Number(r.deger)]));
  for (const [dosya, esleme] of Object.entries(DETAY_ESLEME)) {
    for (const [bAd, urun] of Object.entries(esleme)) {
      const s = bul(dosya, bAd);
      const once = D.get(`${urun}|Üretim|${YIL - 1}`);
      if (once === undefined) { p.red.push(`${urun}: D1'de ${YIL - 1} yok`); continue; }
      // Yuvarlama payı: D1'in bazı satırları tam sayıya yuvarlanmış.
      const tutuyor = esit(once, s.once) || Math.abs(once - s.once) <= 0.5;
      if (!tutuyor && !s.revize) { p.red.push(`${urun}: ${YIL - 1} D1 ${once} ≠ TÜİK ${s.once}, (r) işareti yok`); continue; }
      const hedef = D.get(`${urun}|Üretim|${YIL}`);
      if (hedef === undefined) p.detay.push({ urun, deger: s.son });
      else if (esit(hedef, s.son)) p.ayni += 1;
      else { p.cakisma.push(`${DETAY} ${urun} ${YIL}: D1 ${hedef} ≠ TÜİK ${s.son}`); continue; }
      if (!tutuyor) {
        const verim = D.get(`${urun}|Verim|${YIL - 1}`);
        p.revizyon.push({ urun, eski: once, yeni: s.once, verimEski: verim,
          verimYeni: verim === undefined ? undefined : Number((verim * s.once / once).toFixed(6)) });
      }
    }
  }
  return p;
}

const oku = async () => {
  const [grup, detay] = await Promise.all([tablo(GRUP), tablo(DETAY)]);
  const t = [...tekrar(detay, (r) => `${r.urun}|${r.unsur}|${r.yil}`),
    ...tekrar(grup, (r) => `${r.dosya}|${r.grup}|${r.yil}|${r.tahmin}`)];
  if (t.length) throw new Error(`Yinelenen anahtar: ${t.slice(0, 5).join('; ')}`);
  return { grup, detay };
};

const once = await oku();
const plan = planla(once.grup, once.detay);
console.log(`\nD1: ${GRUP} ${once.grup.length} satır, ${DETAY} ${once.detay.length} satır, yinelenen anahtar yok`);
console.log(`Plan: ${plan.grup.length} bülten satırı + ${plan.detay.length} ürün satırı eklenecek, `
  + `${plan.revizyon.length} ürünün ${YIL - 1} değeri revize edilecek; zaten aynı ${plan.ayni}, çakışma ${plan.cakisma.length}, red ${plan.red.length}`);
for (const g of plan.grup.filter((x) => !x.dosya.startsWith('urun:'))) {
  const t = once.grup.find((r) => r.dosya === g.dosya && r.grup === g.grup && Number(r.yil) === g.yil && Number(r.tahmin));
  console.log(`  + ${g.dosya}/${g.grup.trim()} ${g.yil}: ${g.deger}${t ? ` (tahmin ${t.deger})` : ''}`);
}
for (const g of plan.grup.filter((x) => x.dosya.startsWith('urun:') && x.yil === YIL)) console.log(`  + ${g.dosya}/${g.grup}: ${g.deger}`);
for (const r of plan.detay) console.log(`  + ${r.urun} ${YIL}: ${r.deger}`);
for (const r of plan.revizyon) console.log(`  ~ ${r.urun} ${YIL - 1}: ${r.eski} → ${r.yeni} (r)${r.verimEski === undefined ? '' : `, verim ${r.verimEski} → ${r.verimYeni}`}`);
for (const r of plan.red) console.log(`  ✗ ${r}`);
for (const r of plan.cakisma) console.log(`  ! ${r}`);
console.log(`  bekletilen (bilerek): ${BEKLETILEN.join(', ')}`);
if (plan.cakisma.length) throw new Error('Çakışma var, hiçbir şey yazılmadı.');

const isSayisi = plan.grup.length + plan.detay.length + plan.revizyon.length;
if (!YAZ) { console.log('\nKuru çalıştırma: D1\'e yazılmadı.'); process.exit(0); }
if (!isSayisi) { console.log('\nD1 zaten güncel, yazılacak satır yok.'); process.exit(0); }

/* ─── Yedek → yaz → geri oku ─────────────────────────────────────────────── */

mkdirSync(YEDEK, { recursive: true });
for (const [ad, satir] of [[GRUP, once.grup], [DETAY, once.detay]]) {
  writeFileSync(`${YEDEK}/${ad}.json`, JSON.stringify(satir));
  console.log(`Yedek: ${YEDEK}/${ad}.json (${satir.length} satır)`);
}

const parcala = (bas, satir) => {
  const o = [];
  for (let i = 0; i < satir.length; i += 50) o.push(`${bas} VALUES ${satir.slice(i, i + 50).join(', ')};`);
  return o;
};
const ifadeler = [
  ...parcala(`INSERT INTO ${GRUP} (dosya, grup, yil, deger, tahmin, bulten)`,
    plan.grup.map((g) => `(${q(g.dosya)}, ${q(g.grup)}, ${g.yil}, ${g.deger}, 0, ${q(BULTEN)})`)),
  ...parcala(`INSERT INTO ${DETAY} (urun, unsur, yil, deger)`,
    plan.detay.map((r) => `(${q(r.urun)}, 'Üretim', ${YIL}, ${r.deger})`)),
  ...plan.revizyon.flatMap((r) => [
    `UPDATE ${DETAY} SET deger = ${r.yeni} WHERE urun = ${q(r.urun)} AND unsur = 'Üretim' AND yil = ${YIL - 1};`,
    ...(r.verimYeni === undefined ? [] : [`UPDATE ${DETAY} SET deger = ${r.verimYeni} WHERE urun = ${q(r.urun)} AND unsur = 'Verim' AND yil = ${YIL - 1};`]),
  ]),
  // Damga en sonda: veri girmeden önbellek tazelenmesin.
  damgaSql([GRUP, DETAY]),
];
await d1(ifadeler.join('\n'));

const sonra = await oku();
const kalan = planla(sonra.grup, sonra.detay);
if (kalan.grup.length + kalan.detay.length + kalan.revizyon.length + kalan.cakisma.length) {
  throw new Error('Yazım sonrası fark sıfır değil — yedekten kontrol et.');
}
// Hedef dışı satırlar birebir aynı kalmalı.
const degisen = new Set(plan.revizyon.flatMap((r) => [`${r.urun}|Üretim|${YIL - 1}`, `${r.urun}|Verim|${YIL - 1}`]));
for (const [ad, a, b, ek] of [[GRUP, once.grup, sonra.grup, plan.grup.length], [DETAY, once.detay, sonra.detay, plan.detay.length]]) {
  const m = new Map(b.map((r) => [r.id, JSON.stringify(r)]));
  const bozuk = a.filter((r) => m.get(r.id) !== JSON.stringify(r) && !degisen.has(`${r.urun}|${r.unsur}|${r.yil}`));
  if (b.length !== a.length + ek || bozuk.length) throw new Error(`${ad}: beklenmeyen değişiklik (${bozuk.length} satır, ${a.length}+${ek} ↔ ${b.length})`);
  console.log(`✓ ${ad}: ${a.length} → ${b.length} satır, hedef dışı satırlar değişmedi`);
}
console.log('✓ Geri okuma: fark sıfır.');
