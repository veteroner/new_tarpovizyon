#!/usr/bin/env node
/**
 * `makro_tarim_disticaret` — yıllık tarımsal dış ticaret (milyar $) TÜİK'ten.
 *
 * ─── NEDEN ──────────────────────────────────────────────────────────────────
 * Tablo öksüzdü: hiçbir iş yazmıyordu ve 2024'te donmuştu. Genel Bakış'taki
 * ticaret sinyali ve Makro Özet grafiği onu okuyor.
 *
 * ─── TANIM: GTİP FASIL 01–24, GENEL TİCARET SİSTEMİ ─────────────────────────
 * Kaynağı belgelenmemişti; tanım ÖLÇÜLDÜ (2026-12-02). Qlik'teki Genel Ticaret
 * uygulamasından fasıl 01–24 (canlı hayvanlar … tütün) toplamı, tablodaki
 * 2018–2024 değerleriyle birebir tutuyor:
 *
 *     yıl    tablo ihr/ith    TÜİK 01–24 ihr/ith
 *     2018   19,28 / 14,41    19,28 / 14,41
 *     2022   29,89 / 23,21    29,87 / 23,21
 *     2024   32,56 / 21,72    32,54 / 21,71
 *
 * 2013–2017 ise başka bir tanımla girilmiş (2013: 16,98 ↔ 18,28). Seri tek
 * kaynağa taşındığı için o yıllar da bu tanımla yeniden yazılıyor — aksi
 * halde 2017→2018 arasında tanım değişikliğinden gelen sahte bir sıçrama
 * kalırdı.
 *
 * Başka kaynaklar başka rakam veriyor ve bu bir hata değil, kapsam farkı:
 * TİM'in "tarım sektörü" (orman ürünleri, su ürünleri, işlenmiş ürünler dahil)
 * 2025 için ~36,4 milyar $ diyor.
 *
 * ─── FASIL ALANI, TARIFE6 DEĞİL ─────────────────────────────────────────────
 * İlk ölçüm `Left(TARIFE6, 2)` ile yapıldı ve yanlıştı: TARIFE6 sayı olarak
 * tutuluyor, baştaki sıfır düşüyor (010121 → 10121 → "10"). 01–09 fasılları
 * başka fasıllara karışıyordu. Qlik'in kendi `FASIL` alanı kullanılıyor.
 *
 * ─── YALNIZ TAMAMLANMIŞ YILLAR ──────────────────────────────────────────────
 * 12 ayı yayımlanmamış yılın toplamı yıllık rakam gibi görünürdü; yazılmıyor.
 *
 * Kullanım:
 *   node scripts/tuik-disticaret/tarim-yillik.mjs          # yalnız rapor
 *   node scripts/tuik-disticaret/tarim-yillik.mjs --yaz    # yaz + geri okuyup doğrula
 */

import { qlikOturum, APP_GENEL_TR } from './qlik.mjs';
import { MOTOR } from './motor.mjs';
import { sorgu, dosyaCalistir, n } from './d1.mjs';
import { damgaSql } from '../lib/damga.mjs';

const YAZ = process.argv.includes('--yaz');
const TABLO = 'makro_tarim_disticaret';
const FASIL_ILK = 1;
const FASIL_SON = 24;
/** Tablo 2 ondalık tutuyor; bunun altındaki fark yuvarlama. */
const TOLERANS = 0.005;

/** TÜİK'ten yıl → { ihr, ith } (milyar $), yalnız 12 ayı tam yıllar. */
async function tuik() {
  const o = await qlikOturum();
  try {
    await o.sayfa.addScriptTag({ content: MOTOR });
    return await o.calis(async (appId) => {
      const app = await window.__appAc(appId);
      const { satirlar } = await window.__hiperkup(
        app, ['YIL', 'IHRITH', 'FASIL'], ['Sum(DOLAR)', 'Count(distinct AY)'],
      );
      return satirlar;
    }, APP_GENEL_TR);
  } finally {
    await o.kapat();
  }
}

function topla(satirlar) {
  const yil = new Map();
  for (const [y, yon, fasil, dolar, ay] of satirlar) {
    const f = Number(fasil);
    if (!(f >= FASIL_ILK && f <= FASIL_SON)) continue;
    const anahtar = Number(y);
    if (!yil.has(anahtar)) yil.set(anahtar, { ihr: 0, ith: 0, ay: 0 });
    const k = yil.get(anahtar);
    if (/^[İI]hracat$/.test(yon)) k.ihr += Number(dolar) || 0;
    else if (/^[İI]thalat$/.test(yon)) k.ith += Number(dolar) || 0;
    else throw new Error(`Beklenmeyen IHRITH değeri: ${yon}`);
    k.ay = Math.max(k.ay, Number(ay) || 0);
  }
  const sonuc = new Map();
  for (const [y, k] of yil) {
    if (k.ay !== 12) continue;
    sonuc.set(y, {
      ihracat_milyar_usd: Math.round(k.ihr / 1e7) / 100,
      ithalat_milyar_usd: Math.round(k.ith / 1e7) / 100,
    });
  }
  return sonuc;
}

async function fark(kaynak) {
  const mevcut = await sorgu(`SELECT id, yil, ihracat_milyar_usd, ithalat_milyar_usd FROM ${TABLO}`);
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
      const eski = r[sutun] === null ? null : Number(r[sutun]);
      if (eski !== null && Math.abs(eski - v) < TOLERANS) continue;
      set.push(`${sutun} = ${n(v)}`);
      degisim.push({ yil: y, sutun, eski, yeni: v });
    }
    if (set.length) ifadeler.push(`UPDATE ${TABLO} SET ${set.join(', ')} WHERE id = ${Number(r.id)};`);
  }
  for (const [y, v] of [...kaynak].sort((a, b) => a[0] - b[0])) {
    if (var_.has(y)) continue;
    ifadeler.push(`INSERT INTO ${TABLO} (yil, ihracat_milyar_usd, ithalat_milyar_usd) `
      + `VALUES (${y}, ${n(v.ihracat_milyar_usd)}, ${n(v.ithalat_milyar_usd)});`);
    degisim.push({ yil: y, sutun: 'YENİ SATIR', eski: null, yeni: `${v.ihracat_milyar_usd} / ${v.ithalat_milyar_usd}` });
  }
  return { ifadeler, degisim };
}

const kaynak = topla(await tuik());
if (!kaynak.size) throw new Error('TÜİK\'ten tamamlanmış hiçbir yıl gelmedi — Qlik yanıtı değişmiş olabilir.');
console.log(`TÜİK fasıl ${FASIL_ILK}–${FASIL_SON}, tamamlanmış yıllar: ${[...kaynak.keys()].sort().join(', ')}`);

const { ifadeler, degisim } = await fark(kaynak);
console.log(`${TABLO}: ${degisim.length} değişiklik.`);
for (const d of degisim) console.log(`  ${d.yil}  ${d.sutun.padEnd(20)} ${d.eski ?? '—'} → ${d.yeni}`);

if (!ifadeler.length) { console.log('Değişiklik yok.'); process.exit(0); }
if (!YAZ) { console.log('\n--yaz verilmedi, yazılmadı.'); process.exit(0); }

/* Damga SONDA: veri yazıldıktan sonra önbellek tazelensin. */
await dosyaCalistir([...ifadeler, damgaSql([TABLO])].join('\n'));

/* Doğrulama: fark yeniden hesaplanıyor, sıfır olmalı. */
const sonra = await fark(kaynak);
if (sonra.degisim.length) {
  console.error(`HATA: yazmadan sonra ${sonra.degisim.length} fark kalmış — yazma etkisiz olmuş olabilir.`);
  process.exit(1);
}
console.log(`Yazıldı ve doğrulandı: ${degisim.length} değişiklik.`);
