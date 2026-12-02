#!/usr/bin/env node
/**
 * `tr_kisi_basi_uretim_tuketim` — kişi başı ÜRETİM sütunlarını otomatik türetir.
 *
 * ─── NEDEN ──────────────────────────────────────────────────────────────────
 * Tablo öksüzdü: hiçbir iş yazmıyordu ve 2023'te donmuştu. Genel Bakış'taki
 * "kişi başı üretim–tüketim" sinyalleri onu okuyor.
 *
 * ─── KAYNAKLAR (tanım ölçüldü, 2026-12-02) ──────────────────────────────────
 *   nufus_kisi                      ← TÜİK SDMX DF_ADNKS_T30, ADNKS (yıl sonu)
 *   toplam_sut_uretimi              ← tr_hayvansal_urun_uretimi.cig_sut_uretimi (ton)
 *   sut_uretimi_kg_kisi             = süt ton × 1000 / nüfus
 *   yumurta_uretimi_adet_kisi       = yumurta milyon adet × 1e6 / nüfus
 *   tavuk_eti_uretim_kg_kisi        = kanatlı eti ton × 1000 / nüfus
 *   kisi_basina_bal_uretimi_kg_kisi = bal ton × 1000 / nüfus
 *
 * Mevcut satırlar bu formülle yeniden üretildi: 2011 süt 201,49 ↔ tabloda
 * 201,5; nüfus 2011 74.724.269 ↔ ADNKS birebir. Yani tablo zaten bu iki
 * kaynağın elle hesaplanmış bir kopyasıydı.
 *
 * `tr_hayvansal_urun_uretimi` de kendi kaynaklarından otomatik tazeleniyor
 * (`hayvansal-ozet-turet.mjs`); bu betik o adımdan SONRA çalışmalı.
 *
 * ─── TÜKETİM SÜTUNLARI YAZILMIYOR ───────────────────────────────────────────
 * Süt, yumurta ve tavuk eti tüketiminin otomatik bir kaynağı yok (TEPGE ve
 * sektör birliklerinin PDF raporları). Var olan değerlere dokunulmuyor; yeni
 * yılın satırında NULL kalıyorlar. Ekran, her ürün için üretim VE tüketimin
 * birlikte dolu olduğu son yılı kullanıyor — tüketimi boş bir yıl "tüketim 0"
 * diye okunmuyor.
 *
 * ─── TOLERANS ───────────────────────────────────────────────────────────────
 * Eski satırlar yuvarlanmış (201,5 kg; 173 adet). %0,5'in altındaki fark
 * yuvarlama sayılıyor; daha kaba değer daha hassas olanın üstüne yazılmıyor.
 *
 * Kullanım:
 *   node scripts/kisi-basi-turet.mjs          # yalnız rapor
 *   node scripts/kisi-basi-turet.mjs --yaz    # yaz, sonra D1'den geri okuyup doğrula
 */

import { damgaSql } from './lib/damga.mjs';

const yaz = process.argv.includes('--yaz');
const TABLO = 'tr_kisi_basi_uretim_tuketim';
const ORAN_TOLERANS = 0.005;

/*
 * D1 ERİŞİMİ — CI'da REST (CLOUDFLARE_* secret'ları), yerelde wrangler.
 * `hayvansal-ozet-turet.mjs` ile aynı sürücü.
 */
const rest = Boolean(process.env.CLOUDFLARE_API_TOKEN
  && process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_D1_DATABASE_ID);
const WRANGLER = 'wrangler@4.131.2'; // package.json ile aynı

async function d1(sql) {
  if (rest) {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}`
      + `/d1/database/${process.env.CLOUDFLARE_D1_DATABASE_ID}/query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql }),
    });
    const b = await r.json().catch(() => null);
    if (!r.ok || !b?.success) throw new Error(`D1 hatası (HTTP ${r.status}): ${JSON.stringify(b?.errors ?? b)}`);
    return b.result;
  }
  const { execFileSync } = await import('node:child_process');
  const cikti = execFileSync('npx',
    ['--yes', WRANGLER, 'd1', 'execute', 'tarpovizyon-basic', '--remote', '--json', '--command', sql],
    { cwd: 'workers/tarpovizyon-api', encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, LANG: 'en_US.UTF-8' } });
  return JSON.parse(cikti.slice(cikti.indexOf('[')));
}
const sorgu = async (sql) => (await d1(sql))[0]?.results ?? [];

/* ─── Nüfus: TÜİK SDMX ───────────────────────────────────────────────────── */

const AKIS = 'DF_ADNKS_T30';
const AKIS_SURUM = '1.1';

async function nufus() {
  const anahtar = process.env.TUIK_API_KEY;
  if (!anahtar) throw new Error('TUIK_API_KEY gerekli.');
  const tr = await fetch('https://giris.tuik.gov.tr/realms/web/protocol/openid-connect/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'password', client_id: 'nsi-ws-consumer', api_key: anahtar }),
  });
  if (!tr.ok) throw new Error(`TÜİK token alınamadı (HTTP ${tr.status})`);
  const { access_token: token } = await tr.json();

  // Accept-Language şart: başlıksız istekte servis "languageTag1" ile 500 döner.
  const r = await fetch(`https://nsiws.tuik.gov.tr/rest/data/TR,${AKIS},${AKIS_SURUM}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.sdmx.data+csv;version=1.0.0', 'Accept-Language': 'tr' },
    signal: AbortSignal.timeout(120_000),
  });
  if (!r.ok) throw new Error(`${AKIS} indirilemedi (HTTP ${r.status})`);
  const [baslik, ...satirlar] = (await r.text()).trim().split('\n');
  const k = baslik.split(',');
  const i = (ad) => { const x = k.indexOf(ad); if (x < 0) throw new Error(`${AKIS}: ${ad} sütunu yok`); return x; };
  const [iYer, iGos, iYil, iDeg] = ['IKAMET_YERI', 'ADNKS_GOSTERGE', 'TIME_PERIOD', 'OBS_VALUE'].map(i);

  /*
   * Ülke toplamı satırı: IKAMET_YERI `TR` ya da `_T`. İl satırları da aynı
   * akışta; ülke toplamı her yıl en büyük değer olduğu için bunu da
   * doğruluyoruz — kod değişirse il nüfusunu ülke nüfusu diye yazmayalım.
   */
  const yil = new Map();
  const enBuyuk = new Map();
  for (const s of satirlar) {
    const c = s.split(',');
    if (c[iGos] !== 'NUFUS') continue;
    const y = Number(c[iYil]);
    const v = Number(c[iDeg]);
    if (!Number.isFinite(y) || !Number.isFinite(v)) continue;
    enBuyuk.set(y, Math.max(enBuyuk.get(y) ?? 0, v));
    if (c[iYer] === 'TR' || c[iYer] === '_T') {
      if (yil.has(y) && yil.get(y) !== v) throw new Error(`${AKIS} ${y}: TR ve _T farklı (${yil.get(y)} ↔ ${v})`);
      yil.set(y, v);
    }
  }
  for (const [y, v] of yil) {
    if (v !== enBuyuk.get(y)) throw new Error(`${AKIS} ${y}: ülke toplamı (${v}) en büyük değer değil — kod anlamı değişmiş olabilir`);
  }
  if (!yil.size) throw new Error(`${AKIS}: ülke toplamı satırı bulunamadı`);
  return yil;
}

/* ─── Hedef değerler ─────────────────────────────────────────────────────── */

const yuvarla = (v, b = 2) => Math.round(v * 10 ** b) / 10 ** b;

async function kaynaklar() {
  const [nf, ozet] = await Promise.all([
    nufus(),
    sorgu('SELECT yil, cig_sut_uretimi, yumurta_milyon_adet, kanatli_eti_ton, bal_uretimi FROM tr_hayvansal_urun_uretimi'),
  ]);
  const k = new Map();
  for (const r of ozet) {
    const y = Number(String(r.yil).slice(0, 4));
    const p = nf.get(y);
    const sut = Number(r.cig_sut_uretimi);
    const yum = Number(r.yumurta_milyon_adet);
    const tav = Number(r.kanatli_eti_ton);
    const bal = r.bal_uretimi === null ? NaN : Number(r.bal_uretimi);
    // Süt, yumurta, tavuk üçü de yoksa satır anlamsız; bal elle girildiği için isteğe bağlı.
    if (!p || !(sut > 0) || !(yum > 0) || !(tav > 0)) continue;
    k.set(y, {
      nufus_kisi: p,
      toplam_sut_uretimi: Math.round(sut),
      sut_uretimi_kg_kisi: yuvarla((sut * 1000) / p),
      yumurta_uretimi_adet_kisi: yuvarla((yum * 1e6) / p),
      tavuk_eti_uretim_kg_kisi: yuvarla((tav * 1000) / p, 3),
      kisi_basina_bal_uretimi_kg_kisi: bal > 0 ? yuvarla((bal * 1000) / p, 3) : null,
    });
  }
  return k;
}

const farkli = (eski, yeni) => {
  if (yeni === null) return false;                 // kaynakta yok — var olana dokunma
  if (eski === null || eski === undefined) return true;
  const e = Number(eski);
  if (e === 0) return yeni !== 0;
  return Math.abs(e - yeni) / Math.abs(e) >= ORAN_TOLERANS;
};
const sql = (v) => (v === null ? 'NULL' : String(v));

async function fark(kaynak) {
  const mevcut = await sorgu(`SELECT * FROM ${TABLO}`);
  const ilkYil = Math.min(...mevcut.map((r) => Number(r.yil)));
  const ifadeler = [];
  const degisim = [];
  const var_ = new Set();
  for (const r of mevcut) {
    const y = Number(r.yil);
    var_.add(y);
    const hedef = kaynak.get(y);
    if (!hedef) continue;
    const set = [];
    for (const [sutun, v] of Object.entries(hedef)) {
      if (!farkli(r[sutun], v)) continue;
      set.push(`${sutun} = ${sql(v)}`);
      degisim.push({ yil: y, sutun, eski: r[sutun], yeni: v });
    }
    if (set.length) ifadeler.push(`UPDATE ${TABLO} SET ${set.join(', ')} WHERE id = ${Number(r.id)};`);
  }
  /* Yeni yıllar — tablonun başladığı yıldan geriye uzatılmıyor. */
  for (const [y, v] of [...kaynak].sort((a, b) => a[0] - b[0])) {
    if (var_.has(y) || y < ilkYil) continue;
    const sutunlar = Object.keys(v);
    ifadeler.push(`INSERT INTO ${TABLO} (yil, ${sutunlar.join(', ')}) VALUES (${y}, ${sutunlar.map((s) => sql(v[s])).join(', ')});`);
    degisim.push({ yil: y, sutun: 'YENİ SATIR', eski: null, yeni: JSON.stringify(v) });
  }
  return { ifadeler, degisim };
}

const kaynak = await kaynaklar();
console.log(`Kaynak yılları: ${[...kaynak.keys()].sort().join(', ')}`);
const { ifadeler, degisim } = await fark(kaynak);
console.log(`${TABLO}: ${degisim.length} değişiklik (${ifadeler.length} ifade).`);
for (const d of degisim) console.log(`  ${d.yil}  ${d.sutun.padEnd(32)} ${d.eski ?? '—'} → ${d.yeni}`);

if (!ifadeler.length) { console.log('Değişiklik yok.'); process.exit(0); }
if (!yaz) { console.log('\n--yaz verilmedi, yazılmadı.'); process.exit(0); }

/* Damga SONDA: veri yazıldıktan sonra önbellek tazelensin. */
await d1([...ifadeler, damgaSql([TABLO])].join('\n'));

/* Doğrulama: fark yeniden hesaplanıyor ve sıfır olmalı. */
const sonra = await fark(kaynak);
console.log(`\nDoğrulama: kalan fark ${sonra.degisim.length}.`);
if (sonra.degisim.length) {
  console.error('HATA: yazmadan sonra fark kalmış — yazma etkisiz olmuş olabilir.');
  process.exit(1);
}
console.log(`Yazıldı ve doğrulandı: ${degisim.length} değişiklik.`);
