/* =====================================================================
 * SARGA HQ PRO EXTENSION v8.0 (sarga-hq-pro.js)
 * 44 Kurumsal Operasyon, Katalog, Finans, BI, Sağlık Probu, TOTP & Restore Modülü
 * sarga-hq-admin.html içinde sarga-bridge.js'den hemen önce yüklenir.
 * ===================================================================== */
(function () {
  'use strict';

  const PK = {
    BATCH_CFG: 'sarga_hq_batch_cfg_v8',
    PREORDERS: 'sarga_hq_preorders_v8',
    PIN_SPOTS: 'sarga_hq_pin_spots_v8',
    VEH_RULES: 'sarga_hq_veh_rules_v8',
    CR_BREAKS: 'sarga_hq_cr_breaks_v8',
    CMS_PRO: 'sarga_hq_cms_pro_v8',
    SMS_ESC: 'sarga_hq_sms_esc_v8',
    PROBE_CFG: 'sarga_hq_probe_cfg_v8',
    SLOW_Q: 'sarga_hq_slow_queries_v8',
    SMS_CRED: 'sarga_hq_sms_cred_v8',
    INCIDENTS: 'sarga_hq_incidents_v8',
    PRICE_FLOOR: 'sarga_hq_price_floor_v8',
    INFLUENCERS: 'sarga_hq_influencers_v8',
    PARTNER_REFS: 'sarga_hq_partner_refs_v8',
    BDAY_CFG: 'sarga_hq_bday_cfg_v8',
    SANCTIONS: 'sarga_hq_sanctions_v8',
    OPT_POOL: 'sarga_hq_opt_pool_v8',
    BRAND_MAP: 'sarga_hq_brand_map_v8',
    TOTP_CFG: 'sarga_hq_totp_cfg_v8',
    CANCEL_COST: 'sarga_hq_cancel_cost_v8',
    SILENT_CFG: 'sarga_hq_silent_cfg_v8'
  };

  function getCtx() { return window.__HQ || null; }

  const pState = {
    activeView: null,
    subTab: {
      orders: 'batch',
      fleet: 'gps',
      stores: 'floor',
      ops: 'health',
      marketing: 'bday',
      customers: 'sentiment',
      finance: 'recon'
    },
    probeStatus: { db: 'wait', auth: 'wait', storage: 'wait', map: 'wait', lastRun: 0, dbMs: 0, mapMs: 0 },
    checkoutErrors: { counts: {}, closedDistricts: {}, recent: [] },
    slowQueries: [],
    webpPreview: null,
    restoreParsed: null,
    batchCfg: null,
    preorders: null,
    pinSpots: null,
    vehRules: null,
    crBreaks: null,
    cmsPro: null,
    smsEsc: null,
    probeCfg: null,
    smsCred: null,
    incidents: null,
    priceFloor: null,
    influencers: null,
    partnerRefs: null,
    bdayCfg: null,
    sanctions: null,
    optPool: null,
    brandMap: null,
    totpCfg: null,
    cancelCost: null,
    silentCfg: null,
    lastSilentAlertTs: 0,
    lastEscAlertTs: 0
  };

  function initProState(H) {
    if (pState._inited) return;
    pState._inited = true;
    const lj = H.loadJSON;
    pState.batchCfg = lj(PK.BATCH_CFG, { enabled: false, maxDistMeters: 300, maxGroupSize: 3, sameStoreOnly: false });
    pState.preorders = lj(PK.PREORDERS, []);
    pState.pinSpots = lj(PK.PIN_SPOTS, [
      { id: 'ps_1', city: 'Balkanabat', label: '6. Kvartal 14. Bina (Arka Giriş)', lat: 39.5124, lng: 54.3692, hits: 3, fixed: true }
    ]);
    pState.vehRules = lj(PK.VEH_RULES, [
      { id: 'vr_1', name: '19L Damacana (3+ Adet)', keywords: 'damacana,19 l,19l,su 19', minQty: 3, vehicle: 'Araba', active: true },
      { id: 'vr_2', name: 'Nalbur / Boya / Çimento', keywords: 'boya,çimento,alçı,koli,nalbur', minQty: 1, vehicle: 'Araba', active: true }
    ]);
    pState.crBreaks = lj(PK.CR_BREAKS, {});
    pState.cmsPro = lj(PK.CMS_PRO, {
      nightHideEnabled: true, nightHideStart: 22, nightHideEnd: 8, nightHideSectors: ['hardware', 'florist'],
      wasteDeals: { enabled: true, startHour: 19, endHour: 23, discountPct: 50, title: 'Gün Sonu İsrafı Önle — Sürpriz Paket (%50)', stores: [] },
      weatherPromo: { enabled: true, mode: 'auto', rainCat: 'Çorba & Sıcak Yemek', rainBanner: 'Yağmurlu günde sıcacık çorba ve yemekler kapında!', hotCat: 'Soğuk İçecek & Dondurma', hotBanner: 'Sıcakta buz gibi içecekler 25 dk kapında!' }
    });
    pState.smsEsc = lj(PK.SMS_ESC, { enabled: false, adminPhones: '', onCriticalErr: true, onSilent45: true, onDelayed5m: true, webhookUrl: '', cooldownMin: 15, log: [] });
    pState.probeCfg = lj(PK.PROBE_CFG, { enabled: true, intervalMin: 30 });
    pState.slowQueries = lj(PK.SLOW_Q, []);
    pState.smsCred = lj(PK.SMS_CRED, { remaining: 2500, lowThreshold: 300, avgOtpSec: 4.2, sentToday: 0, logs: [] });
    pState.incidents = lj(PK.INCIDENTS, []);
    pState.priceFloor = lj(PK.PRICE_FLOOR, { enabled: true, minRatioPct: 30 });
    pState.influencers = lj(PK.INFLUENCERS, [
      { id: 'inf_1', name: 'Balkanabat Gurme', code: 'GURME10', pct: 10, commPct: 5, active: true }
    ]);
    pState.partnerRefs = lj(PK.PARTNER_REFS, []);
    pState.bdayCfg = lj(PK.BDAY_CFG, { enabled: true, bdayPct: 20, annivPct: 15, minOrder: 40, smsTpl: 'Doğum gününüz kutlu olsun! {{code}} koduyla %{{pct}} indirim sizi bekliyor.', birthdays: {} });
    pState.sanctions = lj(PK.SANCTIONS, []);
    pState.optPool = lj(PK.OPT_POOL, [
      { id: 'op_1', group: 'İçecek Seçimi', items: 'Ayran, Kola 330ml, Fanta 330ml, Su 0.5L', required: false },
      { id: 'op_2', group: 'Acı Seviyesi', items: 'Acısız, Orta Acı, Bol Acı', required: true },
      { id: 'op_3', group: 'Pişme Derecesi', items: 'Orta, İyi Pişmiş', required: false },
      { id: 'op_4', group: 'Ekstra Soslar', items: 'Sarımsaklı Sos, Ketçap, Mayonez, Acı Sos', required: false }
    ]);
    pState.brandMap = lj(PK.BRAND_MAP, {});
    pState.totpCfg = lj(PK.TOTP_CFG, { enabled: false, secret: '', recoveryCodes: [], usedCodes: [], issuer: 'Sarga HQ', verifiedAt: 0 });
    pState.cancelCost = lj(PK.CANCEL_COST, { courierTripCost: 6, apologyCouponCost: 12 });
    pState.silentCfg = lj(PK.SILENT_CFG, { enabled: true, startHour: 11, endHour: 22, minutes: 45 });
  }

  function haversineMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000, rad = d => d * Math.PI / 180;
    const dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // ===== REAL CRYPTO TOTP (RFC 6238 HMAC-SHA1) =====
  const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  function genBase32Secret(len) {
    const bytes = crypto.getRandomValues(new Uint8Array(len || 20));
    let out = '';
    for (let i = 0; i < bytes.length; i++) out += B32[bytes[i] & 31];
    return out;
  }
  function base32ToBytes(str) {
    const clean = String(str || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
    let bits = '', out = [];
    for (let i = 0; i < clean.length; i++) bits += B32.indexOf(clean[i]).toString(2).padStart(5, '0');
    for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
    return new Uint8Array(out);
  }
  async function computeTotpCode(secret, stepOffset) {
    const keyBytes = base32ToBytes(secret);
    const counter = Math.floor(Date.now() / 1000 / 30) + Number(stepOffset || 0);
    const buf = new ArrayBuffer(8);
    const view = new DataView(buf);
    view.setUint32(0, Math.floor(counter / 4294967296), false);
    view.setUint32(4, counter >>> 0, false);
    const cryptoKey = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, buf));
    const off = sig[sig.length - 1] & 0x0f;
    const code = (((sig[off] & 0x7f) << 24) | (sig[off + 1] << 16) | (sig[off + 2] << 8) | sig[off + 3]) % 1000000;
    return String(code).padStart(6, '0');
  }
  async function verifyTotpCode(secret, token) {
    const clean = String(token || '').replace(/\D/g, '');
    if (clean.length !== 6 || !secret) return false;
    for (const off of [-1, 0, 1]) {
      if ((await computeTotpCode(secret, off)) === clean) return true;
    }
    return false;
  }

  // ===== REAL AES-256-GCM DECRYPT FOR RESTORE WIZARD =====
  async function decryptHqJson(encObj, pass) {
    const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    const enc = new TextEncoder(), dec = new TextDecoder();
    const km = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: unb64(encObj.salt), iterations: 100000, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(encObj.iv) }, key, unb64(encObj.data));
    return JSON.parse(dec.decode(plain));
  }

  // ===== DETECTORS & ANALYZERS =====
  function getZombieOrders(H) {
    const now = Date.now();
    return H.cityOrders().filter(o => {
      if (!['preparing', 'onway'].includes(o.status)) return false;
      const lastTs = o.updated_at ? new Date(o.updated_at).getTime() : H.orderTs(o);
      return (now - lastTs) >= 25 * 60000;
    });
  }

  function checkSilentOutage(H) {
    const sc = pState.silentCfg || { enabled: true, startHour: 11, endHour: 22, minutes: 45 };
    if (!sc.enabled) return null;
    const hr = new Date().getHours();
    if (hr < Number(sc.startHour || 11) || hr >= Number(sc.endHour || 22)) return null;
    const ords = H.cityOrders();
    if (!ords.length) return null;
    const latest = Math.max(...ords.map(H.orderTs));
    const minsAgo = Math.round((Date.now() - latest) / 60000);
    if (minsAgo >= Number(sc.minutes || 45)) {
      return { minsAgo, city: H.st.activeCity, limit: Number(sc.minutes || 45) };
    }
    return null;
  }

  function findBatchSuggestions(H) {
    const cfg = pState.batchCfg || { enabled: false, maxDistMeters: 300, maxGroupSize: 3 };
    const pool = H.cityOrders().filter(o => ['new', 'accepted', 'preparing'].includes(o.status) && !o.courier_name);
    const groups = [], used = new Set();
    for (let i = 0; i < pool.length; i++) {
      if (used.has(pool[i].code)) continue;
      const base = pool[i], grp = [base];
      for (let j = i + 1; j < pool.length && grp.length < Number(cfg.maxGroupSize || 3); j++) {
        const cand = pool[j];
        if (used.has(cand.code)) continue;
        const sameStore = (base.store_id || base.storeId) === (cand.store_id || cand.storeId);
        let closeEnough = false;
        if (base.lat && base.lng && cand.lat && cand.lng) {
          closeEnough = haversineMeters(Number(base.lat), Number(base.lng), Number(cand.lat), Number(cand.lng)) <= Number(cfg.maxDistMeters || 300);
        } else if (base.district && cand.district && base.district === cand.district) {
          closeEnough = true;
        } else if (base.address && cand.address && String(base.address).slice(0, 14).toLowerCase() === String(cand.address).slice(0, 14).toLowerCase()) {
          closeEnough = true;
        }
        if ((sameStore && closeEnough) || (!cfg.sameStoreOnly && closeEnough)) {
          grp.push(cand);
        }
      }
      if (grp.length >= 2) {
        grp.forEach(x => used.add(x.code));
        groups.push({ id: 'bg_' + base.code, orders: grp, storeName: base.store_name || base.store_id, estSave: (grp.length - 1) * Number(H.st.pricing.courierBaseFee || 8) });
      }
    }
    return groups;
  }

  function detectMockGpsAndDeviations(H) {
    const alerts = [];
    const prevMap = pState._prevGps || {};
    pState._prevGps = prevMap;
    Object.values(H.st.courierTelemetry || {}).forEach(tm => {
      if (!tm || !tm.name || tm.lat === null || tm.lng === null) return;
      const prev = prevMap[tm.name];
      if (prev && prev.ts && tm.ts > prev.ts) {
        const dtMin = Math.max(0.1, (tm.ts - prev.ts) / 60000);
        const distM = haversineMeters(prev.lat, prev.lng, tm.lat, tm.lng);
        if (dtMin <= 2 && distM > 2500) {
          alerts.push({ level: 'danger', kind: 'Sahte GPS / İmkânsız Sıçrama', courier: tm.name, detail: Math.round(distM) + ' m / ' + dtMin.toFixed(1) + ' dk' });
        }
      }
      prevMap[tm.name] = { lat: tm.lat, lng: tm.lng, ts: tm.ts };
    });
    H.cityOrders().filter(o => o.status === 'delivered' && o.courier_name && o.lat && o.lng).slice(0, 80).forEach(o => {
      const tm = H.st.courierTelemetry && H.st.courierTelemetry[o.courier_name];
      if (o.delivery_lat && o.delivery_lng) {
        const d = haversineMeters(Number(o.lat), Number(o.lng), Number(o.delivery_lat), Number(o.delivery_lng));
        if (d > 450) alerts.push({ level: 'warn', kind: 'Adresten Uzak Teslimat', courier: o.courier_name, detail: '#' + o.code + ' adresinden ' + Math.round(d) + ' m uzakta kapatıldı' });
      } else if (tm && tm.lat && tm.lng && o.updated_at && Math.abs(Date.now() - new Date(o.updated_at).getTime()) < 15 * 60000) {
        const d = haversineMeters(Number(o.lat), Number(o.lng), Number(tm.lat), Number(tm.lng));
        if (d > 800) alerts.push({ level: 'warn', kind: 'Rota Sapması Şüphesi', courier: o.courier_name, detail: '#' + o.code + ' teslimatına ' + Math.round(d) + ' m mesafe' });
      }
    });
    return alerts;
  }

  function detectPriceFloorViolations(H) {
    const pf = pState.priceFloor || { enabled: true, minRatioPct: 30 };
    if (!pf.enabled) return [];
    const byCat = {};
    H.st.products.filter(p => !p.archived && Number(p.price || 0) > 0).forEach(p => {
      const c = String(p.cat || 'Genel').trim().toLowerCase();
      (byCat[c] = byCat[c] || []).push(Number(p.price));
    });
    const avgCat = {};
    Object.entries(byCat).forEach(([c, arr]) => {
      if (arr.length >= 2) avgCat[c] = arr.reduce((a, b) => a + b, 0) / arr.length;
    });
    const ratio = Number(pf.minRatioPct || 30) / 100;
    return H.st.products.filter(p => {
      if (p.archived || Number(p.price || 0) <= 0) return false;
      const avg = avgCat[String(p.cat || 'Genel').trim().toLowerCase()];
      return avg && Number(p.price) < (avg * ratio);
    }).map(p => {
      const avg = avgCat[String(p.cat || 'Genel').trim().toLowerCase()];
      return { p, avg: Math.round(avg), pct: Math.round((Number(p.price) / avg) * 100) };
    });
  }

  function detectBadCoordinates(H) {
    const dists = H.activeDistricts();
    const center = dists[0] || { lat: 39.5108, lng: 54.3671 };
    const bad = [];
    H.cityOrders().slice(0, 120).forEach(o => {
      if (o.lat === undefined && o.lng === undefined) return;
      const lat = Number(o.lat || 0), lng = Number(o.lng || 0);
      if (lat === 0 && lng === 0) {
        bad.push({ type: 'order', id: o.code, label: 'Sipariş #' + o.code + ' (' + (o.customer_name || '') + ')', addr: o.address || '—', reason: '0,0 Boş Koordinat', lat, lng });
      } else if (haversineMeters(center.lat, center.lng, lat, lng) > 35000) {
        bad.push({ type: 'order', id: o.code, label: 'Sipariş #' + o.code, addr: o.address || '—', reason: 'Şehir Sınırı Dışı (>35 km)', lat, lng });
      }
    });
    H.cityStores().forEach(s => {
      if (s.lat === undefined && s.lng === undefined) return;
      const lat = Number(s.lat || 0), lng = Number(s.lng || 0);
      if ((lat === 0 && lng === 0) || haversineMeters(center.lat, center.lng, lat, lng) > 35000) {
        bad.push({ type: 'store', id: s.id, label: 'Dükkan: ' + s.name, addr: s.city || '—', reason: (lat === 0 && lng === 0) ? '0,0 Koordinat' : 'Şehir Dışı', lat, lng });
      }
    });
    return bad;
  }

  function detectOutdatedDevices(H) {
    const targetVer = '3.2';
    const list = [];
    H.st.stores.forEach(s => {
      if (s.panel_version && !String(s.panel_version).includes('3.2') && !String(s.panel_version).includes('v8')) {
        list.push({ portal: 'store', id: s.id, name: s.name, ver: s.panel_version, lastPing: s.last_ping_at });
      }
    });
    return { targetVer, list };
  }

  function detectReconciliationGaps(H) {
    const delivs = H.cityOrders().filter(o => o.status === 'delivered');
    const payByCode = {};
    H.st.payouts.forEach(p => { if (p.order_code) payByCode[p.order_code] = p; });
    const gaps = [];
    delivs.forEach(o => {
      const p = payByCode[o.code];
      const tot = Number(o.total || 0);
      if (!p) {
        if (tot > 0) gaps.push({ kind: 'Eksik Hakediş Kaydı', code: o.code, storeId: o.store_id || o.storeId, orderTotal: tot, payGross: 0, diff: tot });
      } else {
        const diff = +(tot - Number(p.gross || 0)).toFixed(2);
        if (Math.abs(diff) >= 0.01) {
          gaps.push({ kind: 'Tutar Uyuşmazlığı', code: o.code, storeId: o.store_id || o.storeId, orderTotal: tot, payGross: Number(p.gross || 0), diff });
        }
      }
    });
    return gaps;
  }

  function findDuplicateProducts(H) {
    const byStore = {}, dupes = [];
    const norm = t => String(t || '').toLowerCase().replace(/[^a-z0-9çğıöşüýňžä]/gi, '').trim();
    H.st.products.filter(p => !p.archived).forEach(p => {
      const sid = p.store_id || p.storeId || 'x';
      const k = sid + '|' + norm(p.title);
      if (!norm(p.title)) return;
      (byStore[k] = byStore[k] || []).push(p);
    });
    Object.values(byStore).forEach(arr => {
      if (arr.length >= 2) dupes.push({ storeId: arr[0].store_id || arr[0].storeId, keep: arr[0], extras: arr.slice(1) });
    });
    return dupes;
  }

  function logIncident(H, title, rootCause, affectedOrders, status) {
    const rec = {
      id: 'inc_' + Date.now(),
      title: String(title || 'Kesinti'),
      rootCause: String(rootCause || 'İnceleniyor'),
      affected: Number(affectedOrders || 0),
      status: status || 'open',
      startTs: Date.now(),
      endTs: status === 'resolved' ? Date.now() : 0
    };
    pState.incidents.unshift(rec);
    pState.incidents = pState.incidents.slice(0, 150);
    H.saveJSON(PK.INCIDENTS, pState.incidents);
    H.bridgePublish('incident_log', pState.incidents);
    return rec;
  }

  function triggerSmsEscalation(H, reasonKey, message) {
    const cfg = pState.smsEsc;
    if (!cfg || !cfg.enabled) return;
    const now = Date.now(), cdMs = Math.max(5, Number(cfg.cooldownMin || 15)) * 60000;
    if ((now - pState.lastEscAlertTs) < cdMs) return;
    pState.lastEscAlertTs = now;
    const phones = String(cfg.adminPhones || '').split(',').map(x => x.trim()).filter(Boolean);
    const entry = { ts: now, reason: reasonKey, message, phones: phones.join(', ') || 'Tanımsız' };
    cfg.log = [entry, ...(cfg.log || [])].slice(0, 40);
    H.saveJSON(PK.SMS_ESC, cfg);
    H.bridgePublish('sms_escalation', cfg);
    if (cfg.webhookUrl && /^https?:\/\//i.test(cfg.webhookUrl)) {
      fetch(cfg.webhookUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entry) }).catch(() => {});
    }
    if (pState.smsCred && phones.length) {
      pState.smsCred.remaining = Math.max(0, Number(pState.smsCred.remaining || 0) - phones.length);
      pState.smsCred.sentToday = Number(pState.smsCred.sentToday || 0) + phones.length;
      H.saveJSON(PK.SMS_CRED, pState.smsCred);
    }
  }

  // ===== LIGHTWEIGHT SYNTHETIC HEALTH PROBE (15/30/60 MIN, PAUSES IN BACKGROUND) =====
  async function runHealthProbe(H, manual) {
    if (!manual && document.visibilityState === 'hidden') return;
    if (!navigator.onLine) {
      pState.probeStatus = { db: 'down', auth: 'down', storage: 'down', map: 'down', lastRun: Date.now(), dbMs: 0, mapMs: 0 };
      if (manual) H.render();
      return;
    }
    const client = await H.ensureSupabase();
    let db = 'down', auth = 'down', storage = 'down', map = 'ok', dbMs = 0, mapMs = 0;
    if (client) {
      const t0 = performance.now();
      try {
        const r = await client.from('sarga_config').select('key').limit(1);
        dbMs = Math.round(performance.now() - t0);
        db = (r && !r.error) ? (dbMs > 2500 ? 'slow' : 'ok') : 'down';
      } catch { db = 'down'; }
      try {
        const a = await client.auth.getSession();
        auth = (a && !a.error) ? 'ok' : 'slow';
      } catch { auth = 'down'; }
      try {
        const s = await client.storage.listBuckets();
        storage = (s && !s.error) ? 'ok' : 'slow';
      } catch { storage = 'slow'; }
    }
    const tm0 = performance.now();
    try {
      await fetch('https://tile.openstreetmap.org/0/0/0.png', { mode: 'no-cors', cache: 'no-store' });
      mapMs = Math.round(performance.now() - tm0);
      map = mapMs > 3000 ? 'slow' : 'ok';
    } catch { map = 'down'; }
    pState.probeStatus = { db, auth, storage, map, lastRun: Date.now(), dbMs, mapMs };
    if (db === 'down') {
      logIncident(H, 'Supabase DB Erişim Kesintisi', 'Sentetik sağlık probu başarısız', 0, 'open');
      triggerSmsEscalation(H, 'critical_err', 'ACİL: Sarga Supabase DB erişim hatası tespit edildi!');
    }
    if (manual) { H.toast('Sağlık probu tamamlandı (DB: ' + dbMs + ' ms)'); H.render(); }
  }

  async function pullBridgeProTelemetry(H) {
    const client = await H.ensureSupabase();
    if (!client || !navigator.onLine) return;
    try {
      const { data } = await client.from('sarga_config').select('*').in('key', ['checkout_errors', 'slow_queries', 'incident_log']);
      if (Array.isArray(data)) {
        data.forEach(r => {
          if (r.key === 'checkout_errors' && r.value) pState.checkoutErrors = r.value;
          else if (r.key === 'slow_queries' && Array.isArray(r.value)) {
            const seen = new Set(pState.slowQueries.map(x => x.id));
            pState.slowQueries = [...r.value.filter(x => x && !seen.has(x.id)), ...pState.slowQueries].slice(0, 60);
            H.saveJSON(PK.SLOW_Q, pState.slowQueries);
          } else if (r.key === 'incident_log' && Array.isArray(r.value) && r.value.length > pState.incidents.length) {
            pState.incidents = r.value.slice(0, 150);
            H.saveJSON(PK.INCIDENTS, pState.incidents);
          }
        });
      }
    } catch {}
  }

  // ===== PRE-ORDER 60-MIN AUTO DISPATCHER =====
  async function tickPreOrders(H) {
    const now = Date.now();
    let fired = 0;
    const client = await H.ensureSupabase();
    for (const po of (pState.preorders || [])) {
      if (po.dispatched || !po.deliverAt) continue;
      const targetTs = new Date(po.deliverAt).getTime();
      if (Number.isNaN(targetTs)) continue;
      if ((targetTs - now) <= 60 * 60000) {
        po.dispatched = true;
        po.dispatchedAt = now;
        const code = 'PRE-' + String(Date.now()).slice(-5);
        const sObj = H.storeById(po.storeId);
        const row = {
          code, store_id: po.storeId, store_name: sObj.name || po.storeId,
          status: 'new', customer_name: po.customerName, customer_phone: po.phone || '',
          address: po.address || 'Merkez', total: Number(po.total || 0),
          note: 'ÖN SİPARİŞ (Teslim: ' + po.deliverAt.replace('T', ' ') + ') • ' + (po.note || '')
        };
        if (client) await client.from('orders').insert([row]).catch(() => {});
        H.st.orders.unshift({ ...row, created_at: new Date().toISOString() });
        H.addAudit('Ön Sipariş Tetiklendi (60 dk önce)', '#' + code + ' • ' + po.customerName);
        fired++;
      }
    }
    if (fired) {
      H.saveJSON(PK.PREORDERS, pState.preorders);
      H.toast(fired + ' ileri tarihli ön sipariş mutfak ve kurye ekranına düşürüldü');
      H.render();
    }
  }

  // ===== PRINTABLES: MONTHLY OFFICIAL STATEMENT PDF & QR POSTER PDF =====
  function printMonthlyStoreStatement(H, storeId, ym) {
    const s = H.storeById(storeId); if (!s || !s.id) return;
    const ords = H.st.orders.filter(o => (o.store_id || o.storeId) === storeId && o.status !== 'cancelled' && new Date(H.orderTs(o)).toISOString().slice(0, 7) === ym);
    const gross = ords.reduce((a, o) => a + Number(o.total || 0), 0);
    const rate = H.getEffectiveStoreCommRate(s, gross);
    const comm = gross * rate / 100;
    const cpShare = ords.reduce((a, o) => a + Number(o.discount || 0), 0) * ((100 - Number(H.st.pricing.commissionSplitPct || 50)) / 100);
    const refunds = ords.reduce((a, o) => a + Number(o.refund_amount || o.refundAmount || 0), 0);
    const adFee = (H.st.finCfg && H.st.finCfg.freeLaunchMode) ? 0 : (s.is_featured ? 250 : 0);
    const net = Math.max(0, gross - comm - cpShare - refunds - adFee);
    H.openPrintDoc('Aylık Hesap Ekstresi — ' + s.name + ' (' + ym + ')',
      '<div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:14px;">' +
        '<div><h1>SARGA — Resmî Aylık İş Ortağı Hesap Ekstresi</h1><p style="margin:0;color:#475569;">Dönem: <b>' + H.esc(ym) + '</b> • Düzenlenme: ' + new Date().toLocaleDateString('tr-TR') + '</p></div>' +
        '<div style="text-align:right;"><b>' + H.esc(s.name) + '</b><br/>ID: #' + H.esc(s.id) + '<br/>' + H.esc(s.city || 'Balkanabat') + ' • ' + H.esc(s.phone || '') + '</div>' +
      '</div>' +
      '<table><thead><tr><th>Kalem Açıklaması</th><th class="num">Adet / Oran</th><th class="num">Tutar</th></tr></thead><tbody>' +
        '<tr><td>Brüt Sipariş Cirosu (İptaller Hariç)</td><td class="num">' + ords.length + ' sipariş</td><td class="num"><b>' + H.fmt(gross) + '</b></td></tr>' +
        '<tr><td>Platform Hizmet Komisyonu</td><td class="num">%' + rate + '</td><td class="num">-' + H.fmt(comm) + '</td></tr>' +
        '<tr><td>Kampanya / Kupon İş Ortağı Payı</td><td class="num">%' + (100 - Number(H.st.pricing.commissionSplitPct || 50)) + '</td><td class="num">-' + H.fmt(cpShare) + '</td></tr>' +
        '<tr><td>Sponsorlu Vitrin / Reklam Kesintisi</td><td class="num">' + (adFee ? 'Aktif' : 'Ücretsiz') + '</td><td class="num">-' + H.fmt(adFee) + '</td></tr>' +
        '<tr><td>Sipariş İadeleri</td><td class="num">—</td><td class="num">-' + H.fmt(refunds) + '</td></tr>' +
        '<tr class="tot"><td colspan="2">NET İŞ ORTAĞI HAKEDİŞİ</td><td class="num">' + H.fmt(net) + '</td></tr>' +
      '</tbody></table>' +
      '<p style="font-size:11px;color:#64748b;">Bu belge Sarga HQ Finans Merkezi tarafından otomatik oluşturulmuştur. Onay ve mutabakat için Sarga Destek hattına başvurabilirsiniz.</p>'
    );
  }

  function printStoreQrPoster(H, storeId, baseUrl) {
    const s = H.storeById(storeId); if (!s || !s.id) return;
    const url = (baseUrl || 'https://sarga.tm/').replace(/\/?$/, '/') + '?store=' + encodeURIComponent(s.id);
    const qrSrc = 'https://api.qrserver.com/v1/create-qr-code/?size=320x320&margin=10&data=' + encodeURIComponent(url);
    H.openPrintDoc('Sarga QR Poster — ' + s.name,
      '<div style="border:3px solid #11141c;border-radius:24px;padding:34px;text-align:center;max-width:520px;margin:20px auto;">' +
        '<div style="display:inline-block;background:#e63917;color:#fff;font-weight:900;font-size:13px;padding:6px 16px;border-radius:999px;letter-spacing:.08em;">SARGA ONLINE SİPARİŞ</div>' +
        '<h1 style="font-size:28px;margin:16px 0 6px;">' + H.esc(s.name) + '</h1>' +
        '<p style="color:#475569;font-size:14px;margin:0 0 20px;">Telefon kameranızla QR kodu okutun, menümüzü inceleyip anında sipariş verin!</p>' +
        '<div style="display:inline-block;padding:16px;border:2px solid #e2e8f0;border-radius:20px;background:#fff;">' +
          '<img src="' + qrSrc + '" width="260" height="260" alt="QR" style="display:block;" />' +
        '</div>' +
        '<div style="margin-top:16px;font-size:12px;font-weight:700;color:#0f172a;word-break:break-all;">' + H.esc(url) + '</div>' +
        '<div style="margin-top:14px;font-size:12px;color:#64748b;">' + H.esc(s.city || 'Balkanabat') + ' • Hızlı Teslimat • Sarga Güvencesiyle</div>' +
      '</div>'
    );
  }

  // ===== TAB PRO RENDERERS =====
  function renderOrdersPro(H) {
    const sub = pState.subTab.orders;
    const zombies = getZombieOrders(H);
    const silent = checkSilentOutage(H);
    const batches = findBatchSuggestions(H);
    const nav = '<div class="chips" style="margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--border);">' +
      [['batch', 'Sipariş Birleştirme (' + batches.length + ')'],
       ['zombies', 'Zombi & Kesinti Radarı (' + (zombies.length + (silent ? 1 : 0)) + ')'],
       ['preorders', 'İleri Tarihli Ön Sipariş (' + pState.preorders.filter(x => !x.dispatched).length + ')'],
       ['reroute', 'Sipariş Dükkan Devri (Re-Route)'],
       ['pins', 'Kara Nokta Adres Pinleri (' + pState.pinSpots.length + ')']].map(([k, l]) =>
        '<button type="button" class="chip' + (sub === k ? ' active' : '') + '" data-pro-sub="orders:' + k + '">' + l + '</button>'
      ).join('') + '</div>';

    if (sub === 'zombies') {
      const sc = pState.silentCfg;
      return nav +
        (silent ? '<div style="border:1.5px solid var(--danger);background:var(--danger-soft);color:var(--danger);border-radius:13px;padding:12px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;"><div><b>ACİL — SESSİZ SİPARİŞ KESİNTİSİ!</b><div>' + H.esc(silent.city) + ' genelinde son <b>' + silent.minsAgo + ' dakikadır</b> 0 sipariş geldi. Vitrin, sepet veya SMS OTP kontrol edilmelidir!</div></div><button type="button" class="btn del" data-pro-act="logSilentIncident">Olay Günlüğüne Kaydet</button></div>'
          : '<div class="switch-row"><div class="sw-info"><b>Sessiz Sipariş Kesintisi Dedektörü (' + sc.startHour + ':00–' + sc.endHour + ':00 arası ' + sc.minutes + ' dk = 0 sipariş)</b><span style="color:var(--fresh);">Şu an sipariş akışı normal veya yoğun saat dışında.</span></div><button type="button" class="btn ' + (sc.enabled ? 'ok' : 'del') + '" data-pro-act="togSilentDet">' + (sc.enabled ? 'Aktif' : 'Kapalı') + '</button></div>') +
        '<h3 class="panel-title" style="color:var(--danger);margin:10px 0 8px;">Zombi Siparişler (25+ Dk Güncelleme Almayanlar: ' + zombies.length + ')</h3>' +
        (zombies.length ? zombies.map(o => {
          const mins = Math.round((Date.now() - (o.updated_at ? new Date(o.updated_at).getTime() : H.orderTs(o))) / 60000);
          return '<div class="row-card" style="border-left:4px solid var(--danger);padding-left:10px;"><div><b>#' + H.esc(o.code) + '</b> • ' + H.esc(o.store_name || o.store_id) + ' <span class="badge danger">' + mins + ' dk takılı (' + H.esc(H.ST_LABELS[o.status] || o.status) + ')</span><div style="font-size:11.5px;color:var(--sub);">Müşteri: ' + H.esc(o.customer_name) + ' • Kurye: ' + H.esc(o.courier_name || 'Atanmadı') + '</div></div>' +
            '<div style="display:flex;gap:5px;"><button type="button" class="btn warn" data-pro-act="nudgeZombie" data-code="' + H.esc(o.code) + '">Dükkanı Uyar</button><button type="button" class="btn blue" data-view-order="' + H.esc(o.code) + '">Müdahale Et</button></div></div>';
        }).join('') : '<div class="empty" style="padding:16px;">25+ dakikadır takılı kalan zombi sipariş yok.</div>');
    }

    if (sub === 'preorders') {
      const defDt = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 16);
      return nav +
        '<p style="font-size:12px;color:var(--sub);margin-bottom:10px;">İftar, doğum günü pastası veya çiçek ön siparişleri teslimat saatinden <b>60 dk önce</b> otomatik mutfak ve kurye ekranına düşer.</p>' +
        '<div class="form-3" style="margin-bottom:8px;">' +
          '<div class="field"><label>Dükkan</label><select id="proPoStore">' + H.st.stores.map(s => '<option value="' + H.esc(s.id) + '">' + H.esc(s.name) + '</option>').join('') + '</select></div>' +
          '<div class="field"><label>Müşteri Adı & Tel *</label><input id="proPoCust" placeholder="Merdan A. (+993 65...)" /></div>' +
          '<div class="field"><label>Teslimat Tarih / Saati *</label><input id="proPoTime" type="datetime-local" value="' + defDt + '" /></div>' +
        '</div>' +
        '<div class="form-3" style="margin-bottom:10px;">' +
          '<div class="field"><label>Adres</label><input id="proPoAddr" placeholder="Merkez 6. Kvartal..." /></div>' +
          '<div class="field"><label>Tutar (m.)</label><input id="proPoTotal" type="number" value="120" /></div>' +
          '<div class="field"><label>Not (İftar / Pasta / Çiçek)</label><input id="proPoNote" placeholder="İftar saati sıcak teslim" /></div>' +
        '</div>' +
        '<button type="button" class="btn pri" data-pro-act="addPreorder" style="margin-bottom:12px;">+ İleri Tarihli Ön Sipariş Planla</button>' +
        (pState.preorders.length ? pState.preorders.map((po, i) => '<div class="row-card"><div><b>' + H.esc(po.customerName) + '</b> • ' + H.esc(H.storeById(po.storeId).name || po.storeId) + ' <span class="badge ' + (po.dispatched ? 'ok' : 'blue') + '">' + (po.dispatched ? 'Mutfağa Düştü ✓' : ('Planlı: ' + H.esc(po.deliverAt.replace('T', ' ')))) + '</span><div style="font-size:11.5px;color:var(--sub);">' + H.fmt(po.total) + ' • ' + H.esc(po.note || '') + '</div></div><div style="display:flex;gap:5px;">' + (!po.dispatched ? '<button type="button" class="btn ok" data-pro-act="firePreorderNow" data-idx="' + i + '">Şimdi Gönder</button>' : '') + '<button type="button" class="btn del" data-pro-act="delPreorder" data-idx="' + i + '">Sil</button></div></div>').join('') : '<div class="empty">Planlanmış ileri tarihli ön sipariş yok.</div>');
    }

    if (sub === 'reroute') {
      const openOrds = H.cityOrders().filter(o => ['new', 'accepted', 'preparing'].includes(o.status));
      const openStores = H.cityStores().filter(s => s.is_open !== false && !H.isStoreSuspended(s));
      return nav +
        '<p style="font-size:12px;color:var(--sub);margin-bottom:10px;">Aniden kapanan veya ürünü biten dükkanın açık siparişini iptal etmeden yakındaki açık yedek dükkana tek tıkla aktarın.</p>' +
        '<div class="form-3" style="margin-bottom:10px;">' +
          '<div class="field"><label>Aktarılacak Açık Sipariş</label><select id="proRrOrder">' + (openOrds.length ? openOrds.map(o => '<option value="' + H.esc(o.code) + '">#' + H.esc(o.code) + ' — ' + H.esc(o.store_name || o.store_id) + ' (' + H.fmt(o.total) + ')</option>').join('') : '<option value="">Açık sipariş yok</option>') + '</select></div>' +
          '<div class="field"><label>Hedef Yedek Dükkan</label><select id="proRrStore">' + openStores.map(s => '<option value="' + H.esc(s.id) + '">' + H.esc(s.name) + ' (' + H.esc(H.SEC_LABELS[s.store_type] || '') + ')</option>').join('') + '</select></div>' +
          '<div class="field" style="justify-content:flex-end;"><button type="button" class="btn pri" data-pro-act="execReroute">Siparişi Yedek Dükkana Devret</button></div>' +
        '</div>';
    }

    if (sub === 'pins') {
      return nav +
        '<p style="font-size:12px;color:var(--sub);margin-bottom:10px;">Kuryelerin sık sık "adres bulunamadı" işaretlediği bina ve kvartalların düzeltilmiş GPS koordinatlarını kalıcı önbelleğe kaydedin.</p>' +
        '<div class="form-3" style="margin-bottom:8px;">' +
          '<div class="field"><label>Bina / Kvartal Adı *</label><input id="proPinLbl" placeholder="Örn: 11. Kvartal 8. Bina Doğu Kapısı" /></div>' +
          '<div class="field"><label>Düzeltilmiş Enlem (Lat)</label><input id="proPinLat" type="number" step="0.0001" value="39.5140" /></div>' +
          '<div class="field"><label>Düzeltilmiş Boylam (Lng)</label><input id="proPinLng" type="number" step="0.0001" value="54.3710" /></div>' +
        '</div>' +
        '<button type="button" class="btn pri" data-pro-act="addPinSpot" style="margin-bottom:12px;">+ Düzeltilmiş GPS Pinini Kaydet & Yayınla</button>' +
        pState.pinSpots.map((p, i) => '<div class="row-card"><div><b>' + H.esc(p.label) + '</b> <span class="badge blue">' + H.esc(p.city) + '</span> <span class="badge ok">' + Number(p.lat).toFixed(4) + ', ' + Number(p.lng).toFixed(4) + '</span></div><button type="button" class="btn del" data-pro-act="delPinSpot" data-idx="' + i + '">Sil</button></div>').join('');
    }

    const bc = pState.batchCfg;
    const availCrs = H.st.couriers.filter(c => c.active !== false);
    return nav +
      '<div class="switch-row" style="border:1px solid ' + (bc.enabled ? 'var(--fresh)' : 'var(--border-hi)') + ';"><div class="sw-info"><b>Sipariş Birleştirme (Batching) Sihirbazı — Kontrollü Mod</b><span>Otomatik kontrolsüz birleştirme YAPILMAZ; açıkken yalnızca 300 m yakın / aynı dükkan siparişlerini önerir, siz tek tıkla onaylarsınız.</span></div><button type="button" class="btn ' + (bc.enabled ? 'ok' : 'del') + '" data-pro-act="togBatch">' + (bc.enabled ? 'Sihirbaz AÇIK' : 'Sihirbaz KAPALI') + '</button></div>' +
      '<div class="form-3" style="margin-bottom:10px;">' +
        '<div class="field"><label>Maks. Adres Mesafesi (Metre)</label><input id="proBtDist" type="number" min="100" max="1500" value="' + Number(bc.maxDistMeters || 300) + '" /></div>' +
        '<div class="field"><label>Kurye Başı Grup Limiti</label><input id="proBtMax" type="number" min="2" max="4" value="' + Number(bc.maxGroupSize || 3) + '" /></div>' +
        '<div class="field" style="justify-content:flex-end;"><button type="button" class="btn" data-pro-act="saveBatchCfg">Mesafe Kuralını Kaydet</button></div>' +
      '</div>' +
      (!bc.enabled ? '<div class="empty" style="padding:18px;">Birleştirme sihirbazı kapalı. Önerileri görmek için yukarıdan açabilirsiniz.</div>'
        : (batches.length ? batches.map((g, gi) =>
          '<div class="prof-diff-card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<div><b>' + g.orders.length + ' Siparişlik Grup Önerisi</b> <span class="badge ok">Tasarruf: ' + H.fmt(g.estSave) + '</span>' +
            '<div style="font-size:12px;color:var(--sub);margin-top:3px;">' + g.orders.map(o => '#' + H.esc(o.code) + ' (' + H.esc(o.address || o.store_name) + ')').join(' + ') + '</div></div>' +
            '<div style="display:flex;gap:6px;align-items:center;"><select id="proBtCr_' + gi + '" class="city-sel">' + availCrs.map(c => '<option value="' + H.esc(c.name) + '">' + H.esc(c.name) + ' (' + H.esc(c.vehicle) + ')</option>').join('') + '</select>' +
            '<button type="button" class="btn pri" data-pro-act="applyBatch" data-codes="' + H.esc(g.orders.map(o => o.code).join(',')) + '" data-gi="' + gi + '">Onayla & Tek Kuryeye Ata</button></div>' +
          '</div></div>'
        ).join('') : '<div class="empty" style="padding:18px;">Şu an 300 m içinde birleştirilebilecek atanmamış sipariş grubu yok.</div>'));
  }

  function renderFleetPro(H) {
    const sub = pState.subTab.fleet;
    const mockAlerts = detectMockGpsAndDeviations(H);
    const nav = '<div class="chips" style="margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--border);">' +
      [['gps', 'Sahte GPS & Rota Sapması (' + mockAlerts.length + ')'],
       ['veh', 'Hacim & Ağırlık Araç Kuralları (' + pState.vehRules.length + ')'],
       ['breaks', 'Çevrimdışı / Mola & Çağrı Reddi']].map(([k, l]) =>
        '<button type="button" class="chip' + (sub === k ? ' active' : '') + '" data-pro-sub="fleet:' + k + '">' + l + '</button>'
      ).join('') + '</div>';

    if (sub === 'veh') {
      return nav +
        '<div class="form-3" style="margin-bottom:8px;">' +
          '<div class="field"><label>Kural Adı *</label><input id="proVrName" placeholder="Örn: 3+ Damacana" /></div>' +
          '<div class="field"><label>Ürün Anahtar Kelimeleri (Virgülle) *</label><input id="proVrKw" placeholder="damacana,19l,boya" /></div>' +
          '<div class="form-2"><div class="field"><label>Min Adet</label><input id="proVrQty" type="number" min="1" value="3" /></div><div class="field"><label>Zorunlu Araç</label><select id="proVrVeh"><option>Araba</option><option>Motor</option></select></div></div>' +
        '</div>' +
        '<button type="button" class="btn pri" data-pro-act="addVehRule" style="margin-bottom:12px;">+ Araç Kuralı Ekle & Yayınla</button>' +
        pState.vehRules.map((r, i) => '<div class="row-card"><div><b>' + H.esc(r.name) + '</b> <span class="badge warn">' + r.minQty + '+ adet → ' + H.esc(r.vehicle) + '</span><div style="font-size:11.5px;color:var(--sub);">Kelimeler: ' + H.esc(r.keywords) + '</div></div><div style="display:flex;gap:5px;"><button type="button" class="btn ' + (r.active ? 'ok' : 'del') + '" data-pro-act="togVehRule" data-idx="' + i + '">' + (r.active ? 'Aktif' : 'Pasif') + '</button><button type="button" class="btn del" data-pro-act="delVehRule" data-idx="' + i + '">Sil</button></div></div>').join('');
    }

    if (sub === 'breaks') {
      return nav +
        '<div class="tbl-wrap"><table><thead><tr><th>Kurye</th><th>Çevrimdışı / Mola (Dk)</th><th>Reddedilen Çağrı</th><th>Red Oranı</th><th>Kayıt Ekle</th></tr></thead><tbody>' +
        H.st.couriers.map(c => {
          const b = pState.crBreaks[c.id] || { offMin: 0, rejects: 0 };
          const delivs = H.st.orders.filter(o => o.courier_name === c.name).length;
          const rejPct = (delivs + b.rejects) > 0 ? Math.round((b.rejects / (delivs + b.rejects)) * 100) : 0;
          return '<tr><td><b>' + H.esc(c.name) + '</b></td><td>' + b.offMin + ' dk</td><td>' + b.rejects + '</td><td><span class="badge ' + (rejPct >= 25 ? 'danger' : (rejPct >= 10 ? 'warn' : 'ok')) + '">%' + rejPct + '</span></td>' +
            '<td><div style="display:flex;gap:4px;"><button type="button" class="btn" data-pro-act="addCrOff" data-cid="' + H.esc(c.id) + '">+15 dk Mola</button><button type="button" class="btn warn" data-pro-act="addCrRej" data-cid="' + H.esc(c.id) + '">+1 Çağrı Red</button></div></td></tr>';
        }).join('') + '</tbody></table></div>';
    }

    return nav +
      '<p style="font-size:12px;color:var(--sub);margin-bottom:10px;">Kurye GPS sinyallerinde 1–2 dakikada 2.5 km üzeri imkânsız sıçramaları (Mock GPS) ve teslimat adresine yaklaşmadan kapatılan siparişleri otomatik yakalar.</p>' +
      (mockAlerts.length ? mockAlerts.map(a => '<div class="row-card"><div><span class="badge ' + a.level + '">' + H.esc(a.kind) + '</span> <b>' + H.esc(a.courier) + '</b><div style="font-size:12px;color:var(--sub);margin-top:2px;">' + H.esc(a.detail) + '</div></div><button type="button" class="btn del" data-rcmd-portal="courier" data-rcmd-id="' + H.esc(a.courier) + '" data-rcmd-act="force_logout" data-rcmd-lbl="' + H.esc(a.courier) + '">Oturumu Kapat</button></div>').join('') : '<div class="empty">Sahte GPS veya rota sapması tespit edilmedi.</div>');
  }

  function renderCmsPro(H) {
    const cp = pState.cmsPro;
    const wd = cp.wasteDeals || { enabled: true, startHour: 19, endHour: 23, discountPct: 50, title: '' };
    const wp = cp.weatherPromo || { enabled: true, mode: 'auto', rainCat: '', rainBanner: '', hotCat: '', hotBanner: '' };
    const secs = Object.entries(H.SEC_LABELS);
    return '<div class="grid-2-eq">' +
      '<div style="border:1px solid var(--border);border-radius:14px;padding:13px;display:flex;flex-direction:column;gap:8px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;"><h3 class="panel-title">Saat Bazlı Sektör Gizleme Şalteri</h3><button type="button" class="btn ' + (cp.nightHideEnabled ? 'ok' : 'del') + '" data-pro-act="togNightHide">' + (cp.nightHideEnabled ? 'Aktif' : 'Kapalı') + '</button></div>' +
        '<p style="font-size:11.5px;color:var(--sub);">Seçili sektörleri gece saatlerinde müşteri ana sayfasından otomatik gizler, sabah geri açar.</p>' +
        '<div class="form-2"><div class="field"><label>Gizleme Başlangıç Saati</label><input id="proNhStart" type="number" min="0" max="23" value="' + Number(cp.nightHideStart ?? 22) + '" /></div><div class="field"><label>Sabah Açılış Saati</label><input id="proNhEnd" type="number" min="0" max="23" value="' + Number(cp.nightHideEnd ?? 8) + '" /></div></div>' +
        '<div class="chips">' + secs.map(([k, l]) => '<label class="mod-chk"><input type="checkbox" data-pro-nh-sec="' + k + '"' + ((cp.nightHideSectors || []).includes(k) ? ' checked' : '') + ' /><span>' + H.esc(l) + '</span></label>').join('') + '</div>' +
      '</div>' +
      '<div style="border:1px solid var(--border);border-radius:14px;padding:13px;display:flex;flex-direction:column;gap:8px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;"><h3 class="panel-title">Gün Sonu "İsrafı Önle" Sürpriz Paket Vitrini</h3><button type="button" class="btn ' + (wd.enabled ? 'ok' : 'del') + '" data-pro-act="togWasteDeals">' + (wd.enabled ? 'Vitrin Açık' : 'Kapalı') + '</button></div>' +
        '<div class="field"><label>Vitrin Raf Başlığı</label><input id="proWdTitle" value="' + H.esc(wd.title || 'Gün Sonu İsrafı Önle — Sürpriz Paket') + '" /></div>' +
        '<div class="form-3"><div class="field"><label>Başlangıç Saati</label><input id="proWdStart" type="number" min="15" max="23" value="' + Number(wd.startHour || 19) + '" /></div><div class="field"><label>Bitiş Saati</label><input id="proWdEnd" type="number" min="16" max="24" value="' + Number(wd.endHour || 23) + '" /></div><div class="field"><label>İndirim (%)</label><input id="proWdPct" type="number" min="20" max="80" value="' + Number(wd.discountPct || 50) + '" /></div></div>' +
      '</div>' +
    '</div>' +
    '<div style="border:1px solid var(--border);border-radius:14px;padding:13px;margin-top:12px;display:flex;flex-direction:column;gap:8px;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;"><h3 class="panel-title">Hava Durumuna Duyarlı Vitrin & Kampanya Tetikleyici</h3><button type="button" class="btn ' + (wp.enabled ? 'ok' : 'del') + '" data-pro-act="togWeatherPromo">' + (wp.enabled ? 'Aktif' : 'Kapalı') + '</button></div>' +
      '<div class="form-3">' +
        '<div class="field"><label>Aktif Hava Modu</label><select id="proWpMode"><option value="auto"' + (wp.mode === 'auto' ? ' selected' : '') + '>Otomatik (Dükkan Yağış Modundan)</option><option value="rain"' + (wp.mode === 'rain' ? ' selected' : '') + '>Yağışlı / Soğuk (Çorba Üstte)</option><option value="hot"' + (wp.mode === 'hot' ? ' selected' : '') + '>Aşırı Sıcak (Soğuk İçecek Üstte)</option><option value="normal"' + (wp.mode === 'normal' ? ' selected' : '') + '>Normal</option></select></div>' +
        '<div class="field"><label>Yağışta Öne Çıkan Kategori</label><input id="proWpRainCat" value="' + H.esc(wp.rainCat) + '" /></div>' +
        '<div class="field"><label>Sıcakta Öne Çıkan Kategori</label><input id="proWpHotCat" value="' + H.esc(wp.hotCat) + '" /></div>' +
      '</div>' +
      '<div class="form-2"><div class="field"><label>Yağış Banner Metni</label><input id="proWpRainBn" value="' + H.esc(wp.rainBanner) + '" /></div><div class="field"><label>Sıcak Banner Metni</label><input id="proWpHotBn" value="' + H.esc(wp.hotBanner) + '" /></div></div>' +
      '<button type="button" class="btn pri" data-pro-act="saveCmsPro" style="width:fit-content;">Tüm Vitrin Kurallarını Müşteriye Yayınla</button>' +
    '</div>';
  }

  function renderStoresPro(H) {
    const sub = pState.subTab.stores;
    const floorHits = detectPriceFloorViolations(H);
    const dupes = findDuplicateProducts(H);
    const nav = '<div class="chips" style="margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--border);">' +
      [['floor', 'Fiyat Tabanı (' + floorHits.length + ') & Mükerrer (' + dupes.length + ')'],
       ['webp', 'Yüksek Kalite WebP Sıkıştırıcı'],
       ['templates', 'Bayram Menü & Ortak Opsiyon'],
       ['allergen', 'Alerjen Uyumu & Marka Raporu'],
       ['qr', 'QR Masa/Vitrin Poster (PDF)']].map(([k, l]) =>
        '<button type="button" class="chip' + (sub === k ? ' active' : '') + '" data-pro-sub="stores:' + k + '">' + l + '</button>'
      ).join('') + '</div>';

    if (sub === 'webp') {
      const pv = pState.webpPreview;
      return nav +
        '<p style="font-size:12px;color:var(--sub);margin-bottom:10px;">Görsel kaliteyi gözle görülür biçimde <b>kaybetmeden</b> (varsayılan <b>%90 Yüksek Kalite WebP</b>) dosya boyutunu %75–85 küçültür. İsterseniz kalite sürgüsünü %95–%100 yapıp yan yana karşılaştırabilirsiniz.</p>' +
        '<div class="form-3" style="margin-bottom:10px;">' +
          '<div class="field"><label>Görsel Dosyası Seç (JPG / PNG)</label><input id="proWebpFile" type="file" accept="image/*" /></div>' +
          '<div class="field"><label>WebP Kalite (Varsayılan %90 — Kayıpsız His)</label><input id="proWebpQ" type="range" min="75" max="100" value="' + (pv ? pv.q : 90) + '" /><small id="proWebpQLbl">%' + (pv ? pv.q : 90) + '</small></div>' +
          '<div class="field"><label>Maks. Genişlik (px)</label><select id="proWebpMaxW"><option value="1200"' + (!pv || pv.maxW === 1200 ? ' selected' : '') + '>1200 px (Keskin / HD)</option><option value="900"' + (pv && pv.maxW === 900 ? ' selected' : '') + '>900 px (Dengeli)</option><option value="1600"' + (pv && pv.maxW === 1600 ? ' selected' : '') + '>1600 px (Orijinale Yakın)</option></select></div>' +
        '</div>' +
        (pv ? '<div class="prof-diff-grid" style="margin-bottom:10px;">' +
          '<div class="prof-diff-box"><div class="prof-diff-lbl">Orijinal: ' + pv.origKb + ' KB (' + pv.origW + '×' + pv.origH + ')</div><img src="' + pv.origUrl + '" style="width:100%;max-height:210px;object-fit:contain;border-radius:8px;" /></div>' +
          '<div class="prof-diff-box is-new"><div class="prof-diff-lbl">WebP (%' + pv.q + '): ' + pv.newKb + ' KB (Tasarruf %' + pv.savePct + ')</div><img src="' + pv.newUrl + '" style="width:100%;max-height:210px;object-fit:contain;border-radius:8px;" /></div>' +
        '</div><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">' +
          '<a class="btn pri" href="' + pv.newUrl + '" download="' + H.esc(pv.fileName) + '">WebP İndir</a>' +
          '<button type="button" class="btn blue" data-pro-act="copyWebpUrl">Data URL Kopyala</button>' +
          '<select id="proWebpProdSel" class="city-sel">' + H.st.products.filter(p => !p.archived).slice(0, 60).map(p => '<option value="' + H.esc(p.id) + '">' + H.esc(p.title) + ' (' + H.esc(H.storeById(p.store_id).name || '') + ')</option>').join('') + '</select>' +
          '<button type="button" class="btn ok" data-pro-act="applyWebpProd">Seçili Ürüne Uygula</button>' +
        '</div>' : '<div class="empty" style="padding:18px;">Kalite karşılaştırması için yukarıdan bir fotoğraf seçin.</div>');
    }

    if (sub === 'templates') {
      return nav +
        '<div class="grid-2-eq">' +
          '<div style="border:1px solid var(--border);border-radius:13px;padding:12px;">' +
            '<h3 class="panel-title" style="margin-bottom:8px;">Bayram & Mevsimsel Hazır Menü Şablonları</h3>' +
            '<div class="field" style="margin-bottom:8px;"><label>Hedef Dükkan</label><select id="proTplStore">' + H.cityStores().map(s => '<option value="' + H.esc(s.id) + '">' + H.esc(s.name) + '</option>').join('') + '</select></div>' +
            [['ramazan', 'Ramazan İftar Menüsü (Mercimek Çorbası, Hurma+Su, İftar Pilavı, Güllaç)'],
             ['nevruz', 'Nevruz Bayramı Paketi (Semelek, Pişme, Bayram Pilavı, Çay Seti)'],
             ['yilbasi', 'Yılbaşı Aile Sepeti (Fırın Tavuk, Rus Salatası, Kola 2L, Pasta)']].map(([k, lbl]) =>
              '<div class="row-card"><div><b>' + H.esc(lbl.split('(')[0]) + '</b><div style="font-size:11px;color:var(--sub);">(' + H.esc(lbl.split('(')[1] || '') + '</div></div><button type="button" class="btn ok" data-pro-act="copySeasonMenu" data-tpl="' + k + '">Dükkana Kopyala</button></div>'
            ).join('') +
          '</div>' +
          '<div style="border:1px solid var(--border);border-radius:13px;padding:12px;">' +
            '<h3 class="panel-title" style="margin-bottom:8px;">Ortak Opsiyon & Ekstra Seçenek Havuzu</h3>' +
            '<div class="form-2" style="margin-bottom:7px;"><input id="proOptGrp" placeholder="Grup (ör. Sos Seçimi)" style="border:1px solid var(--border-hi);border-radius:9px;padding:6px 8px;background:var(--soft);" /><input id="proOptItems" placeholder="Seçenekler (virgülle)" style="border:1px solid var(--border-hi);border-radius:9px;padding:6px 8px;background:var(--soft);" /></div>' +
            '<button type="button" class="btn pri" data-pro-act="addOptPool" style="margin-bottom:8px;">+ Şablon Ekle & Yayınla</button>' +
            pState.optPool.map((op, i) => '<div class="row-card"><div><b>' + H.esc(op.group) + '</b><div style="font-size:11px;color:var(--sub);">' + H.esc(op.items) + '</div></div><button type="button" class="btn del" data-pro-act="delOptPool" data-idx="' + i + '">Sil</button></div>').join('') +
          '</div></div>';
    }

    if (sub === 'allergen') {
      const restIds = new Set(H.st.stores.filter(s => (s.store_type || 'restaurant') === 'restaurant').map(s => s.id));
      const noAllerg = H.st.products.filter(p => !p.archived && restIds.has(p.store_id || p.storeId) && (!p.allergens && !p.diet_tags && !/helal|vejetaryen|alerjen|glüten/i.test(String(p.desc || ''))));
      const brandStats = {};
      H.st.orders.filter(o => o.status !== 'cancelled').forEach(o => {
        (Array.isArray(o.items) ? o.items : []).forEach(it => {
          const prod = H.st.products.find(p => p.title === it.title);
          const br = (prod && pState.brandMap[prod.id]) || '';
          if (br) { if (!brandStats[br]) brandStats[br] = { cnt: 0, rev: 0 }; brandStats[br].cnt += Number(it.qty || 1); brandStats[br].rev += Number(it.price || 0) * Number(it.qty || 1); }
        });
      });
      return nav +
        '<div class="grid-2-eq">' +
          '<div><h3 class="panel-title" style="margin-bottom:8px;">Alerjen / Diyet Etiketi Eksik Restoran Ürünleri (' + noAllerg.length + ')</h3>' +
            (noAllerg.length ? noAllerg.slice(0, 15).map(p => '<div class="row-card"><div><b>' + H.esc(p.title) + '</b> <span class="badge">' + H.esc(H.storeById(p.store_id).name || '') + '</span></div><button type="button" class="btn warn" data-pro-act="reqAllergen" data-sid="' + H.esc(p.store_id) + '" data-title="' + H.esc(p.title) + '">Tamamlama İste</button></div>').join('') : '<div class="empty">Eksik alerjen etiketi yok.</div>') +
          '</div>' +
          '<div><h3 class="panel-title" style="margin-bottom:8px;">Marka / Üretici Etiketleme & Satış Raporu</h3>' +
            '<div class="form-2" style="margin-bottom:8px;"><select id="proBrProd" class="city-sel">' + H.st.products.filter(p => !p.archived).slice(0, 80).map(p => '<option value="' + H.esc(p.id) + '">' + H.esc(p.title) + '</option>').join('') + '</select><div style="display:flex;gap:5px;"><input id="proBrName" class="search-inp" placeholder="Marka (ör. Gezegen, Altyn)" /><button type="button" class="btn pri" data-pro-act="saveBrandTag">Ata</button></div></div>' +
            (Object.keys(brandStats).length ? Object.entries(brandStats).sort((a, b) => b[1].rev - a[1].rev).map(([b, v]) => '<div class="row-card"><b>' + H.esc(b) + '</b><span>' + v.cnt + ' adet • <b>' + H.fmt(v.rev) + '</b></span></div>').join('')
              : Object.entries(pState.brandMap).slice(0, 10).map(([pid, b]) => { const p = H.st.products.find(x => x.id === pid); return '<div class="row-card"><span>' + H.esc(p ? p.title : pid) + '</span><span class="badge blue">' + H.esc(b) + '</span></div>'; }).join('') || '<div class="empty" style="padding:14px;">Henüz marka etiketi atanmadı.</div>') +
          '</div></div>';
    }

    if (sub === 'qr') {
      return nav +
        '<p style="font-size:12px;color:var(--sub);margin-bottom:10px;">Her dükkanın kendi Sarga Online sayfasına yönlenen yüksek çözünürlüklü masa ve cam afişini tek tıkla PDF olarak yazdırın.</p>' +
        '<div class="form-3" style="margin-bottom:10px;">' +
          '<div class="field"><label>Dükkan Seçin</label><select id="proQrStore">' + H.st.stores.map(s => '<option value="' + H.esc(s.id) + '">' + H.esc(s.name) + ' (' + H.esc(s.city || '') + ')</option>').join('') + '</select></div>' +
          '<div class="field"><label>Sarga Online Ana Adresi</label><input id="proQrBase" value="https://sarga.tm/" /></div>' +
          '<div class="field" style="justify-content:flex-end;"><button type="button" class="btn pri" data-pro-act="printQrPoster">QR Poster PDF Oluştur</button></div>' +
        '</div>';
    }

    const pf = pState.priceFloor;
    return nav +
      '<div class="grid-2-eq">' +
        '<div><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;"><h3 class="panel-title">Aşırı Ucuz Yazım Hatası (Fiyat Tabanı)</h3><button type="button" class="btn ' + (pf.enabled ? 'ok' : 'del') + '" data-pro-act="togPriceFloor">' + (pf.enabled ? 'Aktif (<%' + pf.minRatioPct + ')' : 'Kapalı') + '</button></div>' +
          '<div style="display:flex;gap:6px;margin-bottom:10px;align-items:center;"><span style="font-size:12px;">Kategori ortalamasının en az %</span><input id="proPfPct" type="number" min="10" max="70" value="' + Number(pf.minRatioPct || 30) + '" style="width:65px;padding:4px 7px;border-radius:8px;border:1px solid var(--border-hi);background:var(--soft);" /><button type="button" class="btn" data-pro-act="savePriceFloor">Kaydet</button></div>' +
          (floorHits.length ? floorHits.map(x => '<div class="row-card"><div><b>' + H.esc(x.p.title) + '</b> <span class="badge danger">' + H.fmt(x.p.price) + ' (Ort: ' + H.fmt(x.avg) + ', %' + x.pct + ')</span><div style="font-size:11px;color:var(--sub);">' + H.esc(H.storeById(x.p.store_id).name || '') + '</div></div><button type="button" class="btn del" data-pro-act="lockFloorProd" data-pid="' + H.esc(x.p.id) + '">Yayından Kilitle</button></div>').join('') : '<div class="empty" style="padding:14px;">Fiyat tabanı ihlali tespit edilmedi.</div>') +
        '</div>' +
        '<div><h3 class="panel-title" style="margin-bottom:8px;">Mükerrer Ürün Birleştirici (' + dupes.length + ')</h3>' +
          '<p style="font-size:11.5px;color:var(--sub);margin-bottom:8px;">Aynı dükkanda iki kez açılmış ürünleri sipariş geçmişini bozmadan tek ana ürüne indirir (fazlalıkları arşivler).</p>' +
          (dupes.length ? dupes.map(d => '<div class="row-card"><div><b>' + H.esc(d.keep.title) + '</b> <span class="badge warn">' + (d.extras.length + 1) + ' kopya</span><div style="font-size:11px;color:var(--sub);">' + H.esc(H.storeById(d.storeId).name || '') + ' • Ana Fiyat: ' + H.fmt(d.keep.price) + '</div></div><button type="button" class="btn ok" data-pro-act="mergeDupeProd" data-ids="' + H.esc(d.extras.map(e => e.id).join(',')) + '">Birleştir & Temizle</button></div>').join('') : '<div class="empty" style="padding:14px;">Mükerrer ürün bulunmadı.</div>') +
        '</div></div>';
  }

  function renderFinancePro(H) {
    const gaps = detectReconciliationGaps(H);
    const curYm = new Date().toISOString().slice(0, 7);
    return '<div class="grid-2-eq">' +
      '<div style="border:1px solid var(--border);border-radius:14px;padding:13px;display:flex;flex-direction:column;gap:9px;">' +
        '<h3 class="panel-title">Resmî Aylık Dükkan Hesap Ekstresi (PDF)</h3>' +
        '<p style="font-size:12px;color:var(--sub);">Brüt satış, komisyon, kupon payı, reklam kesintisi ve net ödemeyi tek sayfa resmî hesap ekstresi olarak yazdırır.</p>' +
        '<div class="form-2">' +
          '<div class="field"><label>Dükkan</label><select id="proStmtStore">' + H.st.stores.map(s => '<option value="' + H.esc(s.id) + '">' + H.esc(s.name) + '</option>').join('') + '</select></div>' +
          '<div class="field"><label>Dönem (Ay)</label><input id="proStmtYm" type="month" value="' + curYm + '" /></div>' +
        '</div>' +
        '<button type="button" class="btn pri" data-pro-act="printMonthlyStmt" style="width:fit-content;">Aylık Ekstre PDF Oluştur</button>' +
      '</div>' +
      '<div style="border:1px solid ' + (gaps.length ? 'rgba(220,38,38,.4)' : 'var(--border)') + ';border-radius:14px;padding:13px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;"><h3 class="panel-title" style="color:' + (gaps.length ? 'var(--danger)' : 'var(--fresh)') + ';">Muhasebe Farkı (Reconciliation) Denetçisi (' + gaps.length + ')</h3>' +
          (gaps.length ? '<button type="button" class="btn ok" data-pro-act="fixAllRecon">Eksikleri Düzelt</button>' : '') +
        '</div>' +
        (gaps.length ? gaps.slice(0, 20).map(g => '<div class="row-card"><div><b>#' + H.esc(g.code) + '</b> • ' + H.esc(H.storeById(g.storeId).name || g.storeId) + ' <span class="badge danger">' + H.esc(g.kind) + '</span><div style="font-size:11.5px;color:var(--sub);">Sipariş: ' + H.fmt(g.orderTotal) + ' • Hakediş: ' + H.fmt(g.payGross) + ' • Fark: <b>' + H.fmt(g.diff) + '</b></div></div></div>').join('') : '<div class="empty" style="padding:16px;">Harika! orders ile payouts kayıtları kuruşu kuruşuna eşleşiyor.</div>') +
      '</div></div>';
  }

  function renderMarketingPro(H) {
    const sub = pState.subTab.marketing;
    const nav = '<div class="chips" style="margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--border);">' +
      [['bday', 'Doğum Günü & Yıldönümü Kuponu'],
       ['inf', 'Fenomen / Influencer Takibi (' + pState.influencers.length + ')'],
       ['pref', 'İş Ortağı Tavsiye Programı (' + pState.partnerRefs.length + ')']].map(([k, l]) =>
        '<button type="button" class="chip' + (sub === k ? ' active' : '') + '" data-pro-sub="marketing:' + k + '">' + l + '</button>'
      ).join('') + '</div>';

    if (sub === 'inf') {
      const ords = H.st.orders.filter(o => o.status !== 'cancelled');
      return nav +
        '<div class="form-3" style="margin-bottom:8px;">' +
          '<div class="field"><label>Fenomen / Ortak Adı *</label><input id="proInfName" placeholder="Örn: Balkanabat Foodie" /></div>' +
          '<div class="field"><label>Özel Kupon Kodu *</label><input id="proInfCode" placeholder="FOODIE10" style="text-transform:uppercase;" /></div>' +
          '<div class="form-2"><div class="field"><label>Müşteri İnd. (%)</label><input id="proInfPct" type="number" value="10" /></div><div class="field"><label>Fenomen Primi (%)</label><input id="proInfComm" type="number" value="5" /></div></div>' +
        '</div>' +
        '<button type="button" class="btn pri" data-pro-act="addInfluencer" style="margin-bottom:12px;">+ Fenomen & Kod Oluştur</button>' +
        '<div class="tbl-wrap"><table><thead><tr><th>Fenomen</th><th>Kod</th><th>Kullanım</th><th>Getirdiği Ciro</th><th>Hak Ettiği Prim</th><th>İşlem</th></tr></thead><tbody>' +
        pState.influencers.map((inf, i) => {
          const cp = H.st.coupons.find(c => String(c.code || '').toUpperCase() === inf.code.toUpperCase());
          const used = Number(cp ? cp.used_count : 0);
          const matchedOrds = ords.filter(o => String(o.coupon_code || o.note || '').toUpperCase().includes(inf.code.toUpperCase()));
          const rev = matchedOrds.length ? matchedOrds.reduce((a, o) => a + Number(o.total || 0), 0) : (used * 60);
          const prim = rev * (Number(inf.commPct || 5) / 100);
          return '<tr><td><b>' + H.esc(inf.name) + '</b></td><td><code>' + H.esc(inf.code) + '</code> (%' + inf.pct + ')</td><td>' + Math.max(used, matchedOrds.length) + '</td><td><b>' + H.fmt(rev) + '</b></td><td style="color:var(--fresh);font-weight:800;">' + H.fmt(prim) + ' (%' + inf.commPct + ')</td><td><button type="button" class="btn del" data-pro-act="delInfluencer" data-idx="' + i + '">Sil</button></td></tr>';
        }).join('') + '</tbody></table></div>';
    }

    if (sub === 'pref') {
      return nav +
        '<p style="font-size:12px;color:var(--sub);margin-bottom:10px;">Mevcut bir işletme başka bir dükkanı Sarga\'ya kazandırdığında ikisine de otomatik sponsorlu vitrin günü hediye edilir.</p>' +
        '<div class="form-3" style="margin-bottom:10px;">' +
          '<div class="field"><label>Tavsiye Eden Dükkan</label><select id="proPrFrom">' + H.st.stores.map(s => '<option value="' + H.esc(s.id) + '">' + H.esc(s.name) + '</option>').join('') + '</select></div>' +
          '<div class="field"><label>Kazandırılan Yeni Dükkan</label><select id="proPrTo">' + H.st.stores.map(s => '<option value="' + H.esc(s.id) + '">' + H.esc(s.name) + '</option>').join('') + '</select></div>' +
          '<div class="field"><label>Hediye Vitrin Günü (İkisine de)</label><input id="proPrDays" type="number" min="1" max="30" value="7" /></div>' +
        '</div>' +
        '<button type="button" class="btn pri" data-pro-act="addPartnerRef" style="margin-bottom:12px;">Tavsiyeyi Onayla & Sponsorlu Vitrin Tanımla</button>' +
        (pState.partnerRefs.length ? pState.partnerRefs.map((r, i) => '<div class="row-card"><div><b>' + H.esc(H.storeById(r.fromId).name || r.fromId) + '</b> → <b>' + H.esc(H.storeById(r.toId).name || r.toId) + '</b> <span class="badge ok">+' + r.days + ' Gün Vitrin</span> <small>' + H.fmtDate(r.ts) + '</small></div><button type="button" class="btn del" data-pro-act="delPartnerRef" data-idx="' + i + '">Sil</button></div>').join('') : '<div class="empty">Henüz iş ortağı tavsiyesi kaydedilmedi.</div>');
    }

    const bc = pState.bdayCfg;
    const custs = H.buildCustomers();
    return nav +
      '<div class="switch-row"><div class="sw-info"><b>Doğum Günü & Üyelik Yıldönümü Otomatik Kuponu</b><span>Kayıtlı müşteriye tek kullanımlık hediye kodu üretir ve SMS kuyruğuna alır</span></div><button type="button" class="btn ' + (bc.enabled ? 'ok' : 'del') + '" data-pro-act="togBday">' + (bc.enabled ? 'Aktif' : 'Kapalı') + '</button></div>' +
      '<div class="form-3" style="margin-bottom:8px;">' +
        '<div class="field"><label>Doğum Günü İndirimi (%)</label><input id="proBdPct" type="number" value="' + Number(bc.bdayPct || 20) + '" /></div>' +
        '<div class="field"><label>Yıldönümü İndirimi (%)</label><input id="proAnPct" type="number" value="' + Number(bc.annivPct || 15) + '" /></div>' +
        '<div class="field"><label>Min. Sepet (m.)</label><input id="proBdMin" type="number" value="' + Number(bc.minOrder || 40) + '" /></div>' +
      '</div>' +
      '<div class="field" style="margin-bottom:10px;"><label>SMS Şablonu</label><input id="proBdSms" value="' + H.esc(bc.smsTpl) + '" /></div>' +
      '<div style="display:flex;gap:6px;margin-bottom:12px;flex-wrap:wrap;"><button type="button" class="btn pri" data-pro-act="saveBdayCfg">Kuralları Kaydet</button><select id="proBdCustSel" class="city-sel">' + custs.slice(0, 40).map(c => '<option value="' + H.esc(c.phone) + '">' + H.esc(c.name) + ' (' + H.esc(c.phone) + ')</option>').join('') + '</select><button type="button" class="btn ok" data-pro-act="sendBdayCoupon">Seçili Müşteriye Hediye Kupon + SMS Gönder</button></div>';
  }

  function renderCustomersPro(H) {
    const sub = pState.subTab.customers;
    const nav = '<div class="chips" style="margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--border);">' +
      [['sentiment', 'Yorum Kelime Analizi & Şikâyet Bulutu'],
       ['sanctions', 'Kademeli & Süreli Kara Liste (Nakit Uyumlu) (' + pState.sanctions.length + ')']].map(([k, l]) =>
        '<button type="button" class="chip' + (sub === k ? ' active' : '') + '" data-pro-sub="customers:' + k + '">' + l + '</button>'
      ).join('') + '</div>';

    if (sub === 'sanctions') {
      return nav +
        '<p style="font-size:12px;color:var(--sub);margin-bottom:10px;">Şu an yalnızca nakit ödeme kullanıldığı için kademeli yaptırımlar nakit akışına özel çalışır: <b>Telefon Teyidi Zorunlu</b>, <b>Maks. Nakit Tutarı Limiti</b> veya <b>Geçici Süreli Duraklatma</b>.</p>' +
        '<div class="form-3" style="margin-bottom:8px;">' +
          '<div class="field"><label>Müşteri Telefonu *</label><input id="proSnPhone" placeholder="+993 65..." /></div>' +
          '<div class="field"><label>Yaptırım Kademesi</label><select id="proSnKind"><option value="phone_confirm">1. Kademe: Telefon Teyidi Zorunlu</option><option value="cash_cap">2. Kademe: Maks. Nakit Tutarı Limiti (m.)</option><option value="temp_pause">3. Kademe: Geçici Sipariş Duraklatma</option><option value="wallet_only">Opsiyonel (İleride): Sadece Cüzdan</option></select></div>' +
          '<div class="form-2"><div class="field"><label>Süre (Gün)</label><input id="proSnDays" type="number" min="1" max="90" value="15" /></div><div class="field"><label>Nakit Limiti (m.)</label><input id="proSnCap" type="number" min="20" value="100" /></div></div>' +
        '</div>' +
        '<button type="button" class="btn pri" data-pro-act="addSanction" style="margin-bottom:12px;">+ Kademeli Yaptırım Uygula & Yayınla</button>' +
        (pState.sanctions.length ? pState.sanctions.map((s, i) => {
          const leftD = Math.max(0, Math.ceil((s.untilTs - Date.now()) / 86400000));
          const lblMap = { phone_confirm: 'Telefon Teyidi Zorunlu', cash_cap: 'Maks. Nakit: ' + H.fmt(s.cashCap), temp_pause: 'Geçici Duraklatma', wallet_only: 'Sadece Cüzdan' };
          return '<div class="row-card"><div><b>' + H.esc(s.phone) + '</b> <span class="badge warn">' + (lblMap[s.kind] || s.kind) + '</span> <span class="badge blue">' + leftD + ' gün kaldı</span></div><button type="button" class="btn ok" data-pro-act="delSanction" data-idx="' + i + '">Kaldır</button></div>';
        }).join('') : '<div class="empty">Aktif kademeli yaptırım yok.</div>');
    }

    const negWords = ['soğuk', 'geç', 'yavaş', 'eksik', 'küçük', 'bayat', 'dökül', 'yanık', 'kötü', 'pahalı'];
    const posWords = ['sıcak', 'hızlı', 'taze', 'lezzet', 'bol', 'harika', 'mükemmel', 'süper', 'temiz'];
    const counts = {}, storeNeg = {};
    H.st.reviews.forEach(r => {
      const txt = String(r.comment || '').toLowerCase();
      [...negWords, ...posWords].forEach(w => {
        if (txt.includes(w)) {
          counts[w] = (counts[w] || 0) + 1;
          if (negWords.includes(w)) {
            const sn = H.storeById(r.store_id).name || r.store_id || 'Genel';
            storeNeg[sn] = (storeNeg[sn] || 0) + 1;
          }
        }
      });
    });
    return nav +
      '<div class="grid-2-eq">' +
        '<div><h3 class="panel-title" style="margin-bottom:8px;">Şikâyet & Olumlu Kelime Bulutu (' + H.st.reviews.length + ' yorum)</h3>' +
          '<div class="chips">' +
            negWords.map(w => '<span class="badge ' + (counts[w] ? 'danger' : '') + '">' + w + ': <b>' + (counts[w] || 0) + '</b></span>').join('') +
            posWords.map(w => '<span class="badge ' + (counts[w] ? 'ok' : '') + '">' + w + ': <b>' + (counts[w] || 0) + '</b></span>').join('') +
          '</div>' +
        '</div>' +
        '<div><h3 class="panel-title" style="margin-bottom:8px;">En Çok Olumsuz Kelime Alan Dükkanlar</h3>' +
          (Object.keys(storeNeg).length ? Object.entries(storeNeg).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([sn, c]) => '<div class="row-card"><b>' + H.esc(sn) + '</b><span class="badge danger">' + c + ' olumsuz ifade</span></div>').join('') : '<div class="empty" style="padding:14px;">Yorumlarda tekrarlayan şikâyet kelimesi yok.</div>') +
        '</div></div>';
  }

  function renderBIPro(H) {
    const ords = H.cityOrders(), valid = ords.filter(o => o.status !== 'cancelled');
    let sAcc = 0, sPrep = 0, sAss = 0, sWay = 0, sCnt = 0;
    valid.forEach(o => {
      const lc = H.st.lifecycles[o.code] || {}, t0 = H.orderTs(o);
      if (lc.accepted && lc.preparing && lc.onway && lc.delivered) {
        sAcc += Math.max(1, (lc.accepted - t0) / 60000);
        sPrep += Math.max(2, (lc.preparing - lc.accepted) / 60000);
        sAss += Math.max(1, (lc.onway - lc.preparing) / 60000);
        sWay += Math.max(3, (lc.delivered - lc.onway) / 60000);
        sCnt++;
      }
    });
    const avgStages = sCnt ? [sAcc / sCnt, sPrep / sCnt, sAss / sCnt, sWay / sCnt] : [3.2, 13.5, 4.1, 11.2];
    const totStage = Math.max(1, avgStages.reduce((a, b) => a + b, 0));

    const activeCrCap = Math.max(1, H.st.couriers.filter(c => c.active !== false).reduce((a, c) => a + Number(c.maxCap || 3), 0));
    const hrBuckets = [8, 10, 12, 14, 16, 18, 20, 22].map(h => {
      const dem = valid.filter(o => { const hr = new Date(H.orderTs(o)).getHours(); return hr >= h && hr < h + 2; }).length;
      return { lbl: h + ':00', dem, cap: activeCrCap, deficit: dem > activeCrCap };
    });

    const srchRows = (H.st.trendSearches || []).slice(0, 8).map(t => {
      const matched = valid.filter(o => (o.items || []).some(i => String(i.title || '').toLowerCase().includes(String(t.term || '').toLowerCase()))).length;
      const pct = Math.min(100, Math.round((matched / Math.max(1, Number(t.count || 1))) * 100));
      return { term: t.term, searches: Number(t.count || 0), orders: matched, pct };
    });

    const wk = 7 * 86400000, now = Date.now();
    const cityRows = Object.keys(H.CITIES).map(cn => {
      const sids = new Set(H.st.stores.filter(s => (s.city || '').toLowerCase() === cn.toLowerCase()).map(s => s.id));
      const cOrds = H.st.orders.filter(o => o.status !== 'cancelled' && (now - H.orderTs(o)) <= wk && (sids.has(o.store_id || o.storeId) || (o.city || '').toLowerCase() === cn.toLowerCase()));
      return { cn, cnt: cOrds.length, gmv: cOrds.reduce((a, o) => a + Number(o.total || 0), 0) };
    });
    const maxCityGmv = Math.max(1, ...cityRows.map(c => c.gmv));

    const cc = pState.cancelCost;
    const cancOrds = ords.filter(o => o.status === 'cancelled');
    const lostRev = cancOrds.reduce((a, o) => a + Number(o.total || 0), 0);
    const tripLoss = cancOrds.filter(o => !!o.courier_name).length * Number(cc.courierTripCost || 6);
    const couponLoss = cancOrds.length * Number(cc.apologyCouponCost || 12);
    const totalCancDmg = lostRev + tripLoss + couponLoss;

    const d12 = [], d23 = [];
    H.buildCustomers().forEach(c => {
      const tsArr = c.orders.filter(o => o.status !== 'cancelled').map(H.orderTs).sort((a, b) => a - b);
      if (tsArr.length >= 2) d12.push((tsArr[1] - tsArr[0]) / 86400000);
      if (tsArr.length >= 3) d23.push((tsArr[2] - tsArr[1]) / 86400000);
    });
    const avg12 = d12.length ? (d12.reduce((a, b) => a + b, 0) / d12.length).toFixed(1) : '—';
    const avg23 = d23.length ? (d23.reduce((a, b) => a + b, 0) / d23.length).toFixed(1) : '—';

    return '<div class="grid-2-eq">' +
      '<div class="panel"><div class="panel-head"><h3 class="panel-title">Teslimat Süresi 4 Aşamalı Darboğaz Analizi</h3><span class="badge blue">Ort. ' + totStage.toFixed(1) + ' dk</span></div>' +
        [['1. Dükkan Onayı', avgStages[0], '#2563eb'], ['2. Mutfak Hazırlık', avgStages[1], '#d97706'], ['3. Kurye Atama', avgStages[2], '#4f46e5'], ['4. Kurye Yol & Teslim', avgStages[3], '#059669']].map(([l, m, col]) => {
          const pct = Math.round((m / totStage) * 100);
          return '<div class="prog-row"><div class="prog-top"><span>' + l + '</span><span>' + m.toFixed(1) + ' dk (%' + pct + ')</span></div><div class="prog-bar"><div class="prog-fill" style="width:' + Math.max(4, pct) + '%;background:' + col + ';"></div></div></div>';
        }).join('') +
      '</div>' +
      '<div class="panel"><div class="panel-head"><h3 class="panel-title">Saatlik Kurye Arz–Talep Açık Grafiği</h3><span class="badge">Kapasite: ' + activeCrCap + ' paket</span></div>' +
        '<div style="display:grid;grid-template-columns:repeat(8,1fr);gap:6px;align-items:end;height:126px;padding-top:10px;">' +
          hrBuckets.map(b => {
            const hPct = Math.min(100, Math.round((b.dem / Math.max(activeCrCap, b.dem, 1)) * 100));
            return '<div class="bar-col"><span class="bar-val">' + b.dem + '</span><div class="bar-track"><div class="bar-fill" style="height:' + Math.max(8, hPct) + '%;background:' + (b.deficit ? 'var(--danger)' : 'var(--fresh)') + ';"></div></div><span class="bar-day">' + b.lbl + '</span></div>';
          }).join('') +
        '</div>' +
      '</div></div>' +
      '<div class="grid-2-eq">' +
        '<div class="panel"><div class="panel-head"><h3 class="panel-title">Şehirler Arası Haftalık Büyüme Kıyas Grafiği</h3></div>' +
          cityRows.map(c => '<div class="prog-row"><div class="prog-top"><span><b>' + H.esc(c.cn) + '</b> (' + c.cnt + ' sip.)</span><span>' + H.fmt(c.gmv) + '</span></div><div class="prog-bar"><div class="prog-fill" style="width:' + Math.max(4, Math.round((c.gmv / maxCityGmv) * 100)) + '%;"></div></div></div>').join('') +
        '</div>' +
        '<div class="panel"><div class="panel-head"><h3 class="panel-title">İptal Toplam Maliyeti & Tekrar Sipariş Aralığı</h3></div>' +
          '<div class="row-card"><span>İptal Edilen Sipariş Ciro Kaybı (' + cancOrds.length + ')</span><b style="color:var(--danger);">-' + H.fmt(lostRev) + '</b></div>' +
          '<div class="row-card"><span>Kurye Gidiş + Özür Kuponu Zararı</span><b style="color:var(--amber);">-' + H.fmt(tripLoss + couponLoss) + '</b></div>' +
          '<div class="row-card"><b>TOPLAM İPTAL ŞİRKET ZARARI</b><b style="color:var(--danger);font-size:15px;">-' + H.fmt(totalCancDmg) + '</b></div>' +
          '<div class="row-card" style="margin-top:6px;"><span>Tekrar Sipariş Aralığı (1.→2. / 2.→3. Sipariş)</span><span class="badge ok">' + avg12 + ' gün / ' + avg23 + ' gün</span></div>' +
        '</div></div>' +
      '<div class="panel"><div class="panel-head"><h3 class="panel-title">Arama Kelimesi → Sipariş Dönüşüm Raporu</h3></div>' +
        '<div class="tbl-wrap"><table><thead><tr><th>Aranan Kelime</th><th>Arama Sayısı</th><th>Siparişe Dönen</th><th>Dönüşüm Oranı</th></tr></thead><tbody>' +
        (srchRows.length ? srchRows.map(r => '<tr><td><b>' + H.esc(r.term) + '</b></td><td>' + r.searches + '</td><td>' + r.orders + '</td><td><span class="badge ' + (r.pct >= 15 ? 'ok' : (r.pct >= 5 ? 'warn' : 'danger')) + '">%' + r.pct + '</span></td></tr>').join('') : '<tr><td colspan="4" class="empty">Arama dönüşüm verisi birikiyor.</td></tr>') +
        '</tbody></table></div></div>';
  }

  function renderOpsPro(H) {
    const sub = pState.subTab.ops;
    const badCoords = detectBadCoordinates(H);
    const outdated = detectOutdatedDevices(H);
    const nav = '<div class="chips" style="margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--border);">' +
      [['health', 'Sağlık Probu, Yavaş Sorgu & Sepet Hunisi'],
       ['smsesc', 'SMS Eskalasyon & OTP Kredi'],
       ['incidents', 'Olay Günlüğü (' + pState.incidents.length + '/150) & Koordinat/Sürüm'],
       ['totp', 'Gerçek TOTP 2FA (RFC 6238)'],
       ['restore', 'AES-256 Yedek Geri Yükleme (Restore)']].map(([k, l]) =>
        '<button type="button" class="chip' + (sub === k ? ' active' : '') + '" data-pro-sub="ops:' + k + '">' + l + '</button>'
      ).join('') + '</div>';

    if (sub === 'smsesc') {
      const es = pState.smsEsc, cr = pState.smsCred;
      return nav +
        '<div class="grid-2-eq">' +
          '<div style="border:1px solid var(--border);border-radius:13px;padding:12px;display:flex;flex-direction:column;gap:8px;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;"><h3 class="panel-title">SMS Kritik Eskalasyon Köprüsü</h3><button type="button" class="btn ' + (es.enabled ? 'ok' : 'del') + '" data-pro-act="togSmsEsc">' + (es.enabled ? 'Aktif' : 'Kapalı') + '</button></div>' +
            '<div class="field"><label>Yönetici Telefonları (Virgülle)</label><input id="proEscPhones" value="' + H.esc(es.adminPhones) + '" placeholder="+993 65 11 22 33" /></div>' +
            '<div class="field"><label>SMS Gateway / Telegram Webhook URL (Opsiyonel)</label><input id="proEscWh" value="' + H.esc(es.webhookUrl || '') + '" placeholder="https://..." /></div>' +
            '<div class="chips"><label class="mod-chk"><input type="checkbox" id="proEscErr"' + (es.onCriticalErr ? ' checked' : '') + ' /><span>Kritik Hata</span></label><label class="mod-chk"><input type="checkbox" id="proEscSil"' + (es.onSilent45 ? ' checked' : '') + ' /><span>45 dk 0 Sipariş</span></label><label class="mod-chk"><input type="checkbox" id="proEscDel"' + (es.onDelayed5m ? ' checked' : '') + ' /><span>5+ dk Onaysız</span></label></div>' +
            '<div style="display:flex;gap:6px;"><button type="button" class="btn pri" data-pro-act="saveSmsEsc">Kaydet</button><button type="button" class="btn warn" data-pro-act="testSmsEsc">Test Eskalasyonu Gönder</button></div>' +
          '</div>' +
          '<div style="border:1px solid var(--border);border-radius:13px;padding:12px;display:flex;flex-direction:column;gap:8px;">' +
            '<h3 class="panel-title">SMS Gateway Kredi & OTP Hız İzleyici</h3>' +
            '<div class="kpi-grid" style="grid-template-columns:1fr 1fr;margin-bottom:4px;">' +
              '<div class="kpi" style="padding:9px;"><div class="kpi-lbl">Kalan SMS Kredisi</div><div class="kpi-val ' + (cr.remaining <= cr.lowThreshold ? 'danger' : 'fresh') + '">' + cr.remaining + '</div></div>' +
              '<div class="kpi" style="padding:9px;"><div class="kpi-lbl">Ort. OTP Ulaşım</div><div class="kpi-val blue">' + cr.avgOtpSec + ' sn</div></div>' +
            '</div>' +
            '<div class="form-2"><div class="field"><label>Kalan Kredi Güncelle</label><input id="proSmsRem" type="number" value="' + Number(cr.remaining || 0) + '" /></div><div class="field"><label>Kritik Alarm Eşiği</label><input id="proSmsLow" type="number" value="' + Number(cr.lowThreshold || 300) + '" /></div></div>' +
            '<button type="button" class="btn pri" data-pro-act="saveSmsCred" style="width:fit-content;">SMS Bakiyesini Kaydet</button>' +
          '</div></div>';
    }

    if (sub === 'incidents') {
      return nav +
        '<div style="padding:9px 12px;border-radius:11px;background:var(--soft);font-size:12px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">' +
          '<span><b>Arşiv Yeri & Kapasite:</b> Supabase <code>sarga_config (incident_log)</code> + yerel yedek • En son <b>150 olay</b> tutulur (~25 KB, siteyi yavaşlatmaz).</span>' +
          '<button type="button" class="btn" data-pro-act="exportIncCsv">CSV Arşiv İndir</button>' +
        '</div>' +
        '<div class="form-3" style="margin-bottom:8px;">' +
          '<input id="proIncTitle" placeholder="Kesinti / Olay Başlığı *" style="border:1px solid var(--border-hi);border-radius:9px;padding:7px 9px;background:var(--soft);" />' +
          '<input id="proIncCause" placeholder="Kök Neden" style="border:1px solid var(--border-hi);border-radius:9px;padding:7px 9px;background:var(--soft);" />' +
          '<div style="display:flex;gap:5px;"><input id="proIncAff" type="number" placeholder="Etkilenen Sip." value="0" style="width:110px;border:1px solid var(--border-hi);border-radius:9px;padding:7px 9px;background:var(--soft);" /><button type="button" class="btn pri" data-pro-act="addIncident">+ Kaydet</button></div>' +
        '</div>' +
        (pState.incidents.length ? pState.incidents.slice(0, 20).map((inc, i) => '<div class="row-card"><div><b>' + H.esc(inc.title) + '</b> <span class="badge ' + (inc.status === 'resolved' ? 'ok' : 'danger') + '">' + (inc.status === 'resolved' ? 'Çözüldü' : 'Açık') + '</span> <span class="badge">' + inc.affected + ' sip.</span><div style="font-size:11.5px;color:var(--sub);">Kök Neden: ' + H.esc(inc.rootCause) + ' • Başlangıç: ' + H.fmtDate(inc.startTs) + (inc.endTs ? (' • Bitiş: ' + H.fmtDate(inc.endTs)) : '') + '</div></div>' + (inc.status !== 'resolved' ? '<button type="button" class="btn ok" data-pro-act="closeIncident" data-idx="' + i + '">Çözüldü Kapat</button>' : '') + '</div>').join('') : '<div class="empty" style="padding:12px;">Henüz kesinti kaydı yok.</div>') +
        '<div class="grid-2-eq" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border);">' +
          '<div><h3 class="panel-title" style="margin-bottom:8px;">Harita Dışı / Bozuk Koordinatlar (' + badCoords.length + ')</h3>' +
            (badCoords.length ? badCoords.slice(0, 10).map(b => '<div class="row-card"><div><b>' + H.esc(b.label) + '</b> <span class="badge danger">' + H.esc(b.reason) + '</span><div style="font-size:11px;color:var(--sub);">' + H.esc(b.addr) + '</div></div><button type="button" class="btn ok" data-pro-act="fixBadCoord" data-type="' + b.type + '" data-id="' + H.esc(b.id) + '">Merkeze Düzelt</button></div>').join('') : '<div class="empty" style="padding:12px;">Bozuk koordinat tespit edilmedi.</div>') +
          '</div>' +
          '<div><h3 class="panel-title" style="margin-bottom:8px;">Eski Sürüm / Bayat Önbellek Cihazlar (' + outdated.list.length + ')</h3>' +
            (outdated.list.length ? outdated.list.map(d => '<div class="row-card"><div><b>' + H.esc(d.name) + '</b> <span class="badge warn">' + H.esc(d.ver) + '</span></div><button type="button" class="btn blue" data-rcmd-portal="store" data-rcmd-id="' + H.esc(d.id) + '" data-rcmd-act="clear_cache" data-rcmd-lbl="' + H.esc(d.name) + '">Zorunlu Yenile</button></div>').join('') : '<div class="empty" style="padding:12px;">Tüm aktif cihazlar güncel.</div>') +
          '</div></div>';
    }

    if (sub === 'totp') {
      const tc = pState.totpCfg;
      const otpUrl = tc.secret ? ('otpauth://totp/' + encodeURIComponent('Sarga HQ:' + (H.st.user?.email || 'admin@sarga.tm')) + '?secret=' + tc.secret + '&issuer=' + encodeURIComponent('Sarga HQ')) : '';
      const qrSrc = otpUrl ? ('https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=' + encodeURIComponent(otpUrl)) : '';
      return nav +
        '<p style="font-size:12px;color:var(--sub);margin-bottom:10px;">Google Authenticator / Authy uyumlu gerçek <b>RFC 6238 HMAC-SHA1 TOTP</b> altyapısı. Şifresiz geliştirme modunuzu etkilemez; canlıya geçerken tek şalterle aktif edebilirsiniz.</p>' +
        '<div class="grid-2-eq">' +
          '<div style="border:1px solid var(--border);border-radius:13px;padding:13px;display:flex;flex-direction:column;gap:9px;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;"><h3 class="panel-title">1. Authenticator Kurulumu</h3><button type="button" class="btn pri" data-pro-act="genTotpSecret">' + (tc.secret ? 'Yeni Anahtar Üret' : 'TOTP Anahtarı Oluştur') + '</button></div>' +
            (tc.secret ? '<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;"><img src="' + qrSrc + '" width="150" height="150" style="border-radius:12px;border:1px solid var(--border);background:#fff;padding:6px;" /><div style="flex:1;min-width:160px;"><div style="font-size:11px;color:var(--sub);">Manuel Gizli Anahtar (Base32):</div><code style="font-size:13px;font-weight:800;word-break:break-all;">' + H.esc(tc.secret) + '</code>' +
              '<div style="display:flex;gap:5px;margin-top:9px;"><input id="proTotpTestInp" maxlength="6" placeholder="6 haneli kod" style="width:120px;padding:6px 8px;border-radius:8px;border:1px solid var(--border-hi);background:var(--soft);" /><button type="button" class="btn ok" data-pro-act="verifyTotpTest">Kodu Doğrula</button></div>' +
              (tc.verifiedAt ? '<div style="font-size:11px;color:var(--fresh);margin-top:5px;">Doğrulandı ✓ (' + H.fmtDate(tc.verifiedAt) + ')</div>' : '') +
            '</div></div>' : '<div class="empty" style="padding:16px;">Başlamak için "TOTP Anahtarı Oluştur" butonuna tıklayın.</div>') +
          '</div>' +
          '<div style="border:1px solid var(--border);border-radius:13px;padding:13px;display:flex;flex-direction:column;gap:8px;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;"><h3 class="panel-title">2. Kurtarma Kodları & Canlı Şalter</h3><button type="button" class="btn ' + (tc.enabled ? 'ok' : 'warn') + '" data-pro-act="togTotpLive">' + (tc.enabled ? 'Canlıda Zorunlu: AÇIK' : 'Hazırlık Modu: KAPALI') + '</button></div>' +
            (tc.recoveryCodes && tc.recoveryCodes.length ? '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">' + tc.recoveryCodes.map(c => '<code style="padding:6px 8px;background:var(--soft);border-radius:8px;text-align:center;font-weight:800;">' + H.esc(c) + '</code>').join('') + '</div><button type="button" class="btn" data-pro-act="copyRecoveryCodes" style="width:fit-content;">Kurtarma Kodlarını Kopyala</button>' : '<div class="empty" style="padding:16px;">Anahtar oluşturulduğunda 8 adet tek kullanımlık kurtarma kodu burada listelenir.</div>') +
          '</div></div>';
    }

    if (sub === 'restore') {
      const rp = pState.restoreParsed;
      return nav +
        '<p style="font-size:12px;color:var(--sub);margin-bottom:10px;">Aldığınız şifreli <code>.enc.json</code> veya düz <code>.json</code> yedeğini seçip parolayla çözün, içeriğini önizleyerek istediğiniz ayarları güvenle geri yükleyin.</p>' +
        '<div class="form-3" style="margin-bottom:10px;">' +
          '<div class="field"><label>Yedek Dosyası (.enc.json / .json)</label><input id="proRestoreFile" type="file" accept=".json" /></div>' +
          '<div class="field"><label>AES-256 Şifre (Şifreliyse)</label><input id="proRestorePass" type="password" placeholder="Yedek parolası..." /></div>' +
          '<div class="field" style="justify-content:flex-end;"><button type="button" class="btn pri" data-pro-act="decryptBackup">Dosyayı Çöz & Önizle</button></div>' +
        '</div>' +
        (rp ? '<div style="border:1.5px solid var(--fresh);border-radius:14px;padding:13px;background:var(--fresh-soft);">' +
          '<b>Yedek Çözüldü ✓</b> • Tarih: ' + H.esc(rp.ts || '—') + ' • Dükkan: ' + (rp.stores ? rp.stores.length : 0) + ' • Ürün: ' + (rp.products ? rp.products.length : 0) + ' • Sipariş: ' + (rp.orders ? rp.orders.length : 0) +
          '<div class="chips" style="margin:10px 0;">' +
            '<label class="mod-chk"><input type="checkbox" id="proResFin" checked /><span>Finans Ayarları (finCfg)</span></label>' +
            '<label class="mod-chk"><input type="checkbox" id="proResMkt" checked /><span>Pazarlama (mktGrowth)</span></label>' +
            '<label class="mod-chk"><input type="checkbox" id="proResGuard" checked /><span>Koruma Kuralları (guardCfg)</span></label>' +
            '<label class="mod-chk"><input type="checkbox" id="proResRules" checked /><span>Otomasyon Kuralları</span></label>' +
          '</div>' +
          '<div style="display:flex;gap:6px;"><button type="button" class="btn pri" data-pro-act="execRestoreApply">Seçili Ayarları Geri Yükle</button><button type="button" class="btn" data-pro-act="downloadDecryptedJson">Çözülmüş JSON İndir</button></div>' +
        '</div>' : '<div class="empty" style="padding:16px;">Önizleme için yedek dosyasını seçip çözün.</div>');
    }

    const ps = pState.probeStatus, pc = pState.probeCfg, ce = pState.checkoutErrors || { counts: {}, closedDistricts: {}, recent: [] };
    const pill = s => s === 'ok' ? '<span class="badge ok">Sağlıklı</span>' : (s === 'slow' ? '<span class="badge warn">Yavaş</span>' : (s === 'down' ? '<span class="badge danger">Hata!</span>' : '<span class="badge">Bekliyor</span>'));
    return nav +
      '<div class="toolbar">' +
        '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;"><b>Sentetik Sağlık Probu (Siteyi Yüklemez):</b>' +
          '<select id="proProbeInt" class="city-sel"><option value="15"' + (pc.intervalMin === 15 ? ' selected' : '') + '>15 Dakikada Bir</option><option value="30"' + (pc.intervalMin === 30 ? ' selected' : '') + '>30 Dakikada Bir (Önerilen)</option><option value="60"' + (pc.intervalMin === 60 ? ' selected' : '') + '>60 Dakikada Bir</option><option value="0"' + (!pc.enabled ? ' selected' : '') + '>Yalnızca Manuel</option></select>' +
          '<button type="button" class="btn" data-pro-act="saveProbeCfg">Kaydet</button>' +
        '</div>' +
        '<button type="button" class="btn pri" data-pro-act="runProbeNow">Şimdi Test Et</button>' +
      '</div>' +
      '<div class="kpi-grid">' +
        '<div class="kpi"><div class="kpi-lbl">Supabase DB ' + pill(ps.db) + '</div><div class="kpi-val">' + (ps.dbMs ? ps.dbMs + ' ms' : '—') + '</div></div>' +
        '<div class="kpi"><div class="kpi-lbl">Supabase Auth ' + pill(ps.auth) + '</div><div class="kpi-val" style="font-size:15px;">' + (ps.lastRun ? H.fmtDate(ps.lastRun) : 'Test edilmedi') + '</div></div>' +
        '<div class="kpi"><div class="kpi-lbl">Storage ' + pill(ps.storage) + '</div><div class="kpi-val" style="font-size:15px;">Bucket & Yedek</div></div>' +
        '<div class="kpi"><div class="kpi-lbl">Harita (OSM) ' + pill(ps.map) + '</div><div class="kpi-val">' + (ps.mapMs ? ps.mapMs + ' ms' : '—') + '</div></div>' +
      '</div>' +
      '<div class="grid-2-eq">' +
        '<div style="border:1px solid var(--border);border-radius:13px;padding:12px;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;"><h3 class="panel-title">Sepet Onay Hata Hunisi (Spam Korumalı)</h3><button type="button" class="btn" data-pro-act="testCheckoutErr">Test Ekle</button></div>' +
          '<div class="chips" style="margin-bottom:8px;">' +
            [['stok_bitti', 'Stok Bitti'], ['bolge_kapali', 'Bölge Kapalı'], ['ag_koptu', 'Ağ Koptu'], ['min_sepet', 'Min. Sepet']].map(([k, l]) =>
              '<span class="badge ' + (ce.counts && ce.counts[k] ? 'danger' : '') + '">' + l + ': <b>' + Number((ce.counts && ce.counts[k]) || 0) + '</b></span>'
            ).join('') +
          '</div>' +
          '<b style="font-size:11.5px;color:var(--danger);">Bölge Kapalı Hatası Alınan Mahalleler:</b>' +
          (Object.keys(ce.closedDistricts || {}).length ? Object.entries(ce.closedDistricts).sort((a, b) => b[1] - a[1]).map(([d, c]) => '<div class="row-card" style="padding:5px 0;"><b>' + H.esc(d) + '</b><span class="badge danger">' + c + ' engellenen deneme</span></div>').join('') : '<div style="font-size:11.5px;color:var(--sub);margin:4px 0 8px;">Bölge kapalı hatası henüz kaydedilmedi.</div>') +
          (Array.isArray(ce.recent) && ce.recent.length ? ce.recent.slice(0, 5).map(r => '<div style="font-size:11px;color:var(--sub);padding:3px 0;border-top:1px dashed var(--border);"><b>' + H.esc(r.reason) + '</b>' + (r.district ? (' (' + H.esc(r.district) + ')') : '') + ' • ' + H.esc(r.net || '') + ' • ' + H.fmtDate(r.ts) + '</div>').join('') : '') +
        '</div>' +
        '<div style="border:1px solid var(--border);border-radius:13px;padding:12px;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;"><h3 class="panel-title">Yavaş Sorgu & Darboğaz Radarı (&gt;3 sn)</h3><button type="button" class="btn del" data-pro-act="clearSlowQ">Temizle</button></div>' +
          (pState.slowQueries.length ? pState.slowQueries.slice(0, 10).map(q => '<div class="row-card" style="padding:6px 0;"><div><span class="badge warn">' + H.esc(q.portal) + '</span> <code>' + H.esc(q.table) + '</code> <small>' + H.esc(q.net || '') + '</small></div><span class="badge danger">' + q.ms + ' ms</span></div>').join('') : '<div class="empty" style="padding:14px;">3 saniyeyi aşan yavaş Supabase isteği tespit edilmedi.</div>') +
        '</div></div>';
  }

  // ===== POST-RENDER DOM ENHANCER =====
  const TAB_PRO_CONFIG = {
    orders:    { chip: 'Batching, Zombi, Pre-Order & Devir', render: renderOrdersPro },
    fleet:     { chip: 'GPS Güvenlik, Araç Kuralı & Mola',   render: renderFleetPro },
    cms:       { chip: 'Gece Gizleme, İsrafı Önle & Hava',   render: renderCmsPro },
    stores:    { chip: 'Katalog Pro, Fiyat Tabanı, WebP & QR', render: renderStoresPro },
    finance:   { chip: 'Aylık Ekstre (PDF) & Muhasebe Farkı', render: renderFinancePro },
    marketing: { chip: 'Doğum Günü, Fenomen & İş Ortağı',     render: renderMarketingPro },
    customers: { chip: 'Yorum Kelime Analizi & Kademeli Ceza', render: renderCustomersPro },
    bi:        { chip: 'İleri BI Pro (6 Grafik & Analiz)',    render: renderBIPro },
    ops:       { chip: 'Sağlık Probu, Olay Günlüğü, TOTP & Restore', render: renderOpsPro }
  };

  function afterRender() {
    const H = getCtx();
    if (!H || !H.st || !H.st.user) return;
    initProState(H);

    const topRight = document.querySelector('.top-right');
    if (topRight) {
      const zCnt = getZombieOrders(H).length;
      const sil = checkSilentOutage(H);
      const mockCnt = detectMockGpsAndDeviations(H).length;
      const flCnt = detectPriceFloorViolations(H).length;
      const recCnt = detectReconciliationGaps(H).length;
      const badC = detectBadCoordinates(H).length;
      const totalPro = zCnt + (sil ? 1 : 0) + mockCnt + flCnt + recCnt + badC;
      if (totalPro > 0 && !document.getElementById('proTopWatchdogBtn')) {
        const b = document.createElement('button');
        b.type = 'button';
        b.id = 'proTopWatchdogBtn';
        b.className = 'btn ' + ((sil || zCnt || mockCnt) ? 'del' : 'warn');
        b.style.height = '33px';
        b.title = 'Zombi: ' + zCnt + ' • Kesinti: ' + (sil ? 1 : 0) + ' • MockGPS: ' + mockCnt + ' • FiyatTabanı: ' + flCnt + ' • Muhasebe: ' + recCnt;
        b.textContent = (sil ? '0 Sipariş Kesinti!' : ('Pro Uyarı: ' + totalPro));
        b.addEventListener('click', () => {
          if (sil || zCnt) { H.st.tab = 'orders'; pState.activeView = 'orders'; pState.subTab.orders = 'zombies'; }
          else if (mockCnt) { H.st.tab = 'fleet'; pState.activeView = 'fleet'; pState.subTab.fleet = 'gps'; }
          else if (flCnt) { H.st.tab = 'stores'; pState.activeView = 'stores'; pState.subTab.stores = 'floor'; }
          else if (recCnt) { H.st.tab = 'finance'; pState.activeView = 'finance'; }
          else { H.st.tab = 'ops'; pState.activeView = 'ops'; pState.subTab.ops = 'incidents'; }
          H.render();
        });
        topRight.prepend(b);
      }
      if (sil && (Date.now() - pState.lastSilentAlertTs) > 30 * 60000) {
        pState.lastSilentAlertTs = Date.now();
        triggerSmsEscalation(H, 'silent_45m', 'UYARI: ' + sil.city + ' genelinde ' + sil.minsAgo + ' dk boyunca 0 sipariş alındı!');
      }
    }

    if (H.st.tab === 'stores' && H.st.storeSub === 'approval' && pState.activeView !== 'stores') {
      document.querySelectorAll('[data-rej-prod]').forEach(btn => {
        if (btn.parentElement.querySelector('[data-pro-rej-sel]')) return;
        const pid = btn.getAttribute('data-rej-prod');
        const sel = document.createElement('select');
        sel.className = 'city-sel';
        sel.style.height = '32px';
        sel.setAttribute('data-pro-rej-sel', pid);
        sel.innerHTML = '<option value="">Hazır Red Gerekçesi...</option><option>Bulanık veya karanlık fotoğraf</option><option>Başka marka filigranı / logosu</option><option>Yanlış kategori seçimi</option><option>Eksik gramaj / porsiyon bilgisi</option><option>Aşırı veya hatalı fiyat</option>';
        sel.addEventListener('change', async () => {
          const reason = sel.value; if (!reason) return;
          const p = H.st.products.find(x => String(x.id) === String(pid));
          const client = await H.ensureSupabase();
          if (client) await client.from('products').update({ archived: true }).eq('id', pid).catch(() => {});
          if (p) {
            p.archived = true;
            const sid = p.store_id || p.storeId;
            if (sid) {
              H.st.directNotice[sid] = { id: 'prej_' + Date.now(), storeId: sid, title: 'Ürün Reddedildi: ' + p.title, tone: 'warn', text: 'Red gerekçesi: ' + reason + '. Lütfen düzenleyip tekrar gönderin.', ts: Date.now(), active: true };
              H.saveJSON(H.K.DIRECT_NOTICE, H.st.directNotice);
              H.bridgePublish('direct_notice', H.st.directNotice);
            }
          }
          H.addAudit('Hazır Şablonla Ürün Reddi', (p ? p.title : pid) + ' — ' + reason);
          H.toast('Ürün gerekçeyle reddedildi ve dükkana iletildi');
          H.render();
        });
        btn.parentElement.insertBefore(sel, btn);
      });
    }

    const tab = H.st.tab;
    const cfg = TAB_PRO_CONFIG[tab];
    if (!cfg) return;

    const mainEl = document.querySelector('main.content');
    if (!mainEl) return;

    if (tab === 'bi') {
      const oldWrap = document.getElementById('sargaBiProWrap');
      if (oldWrap) oldWrap.remove();
      const wrap = document.createElement('div');
      wrap.id = 'sargaBiProWrap';
      wrap.innerHTML = renderBIPro(H);
      mainEl.appendChild(wrap);
      return;
    }

    const panel = mainEl.querySelector('.panel');
    const chipsBox = panel && panel.querySelector('.toolbar > .chips');
    if (!chipsBox) return;

    const existingProBtn = chipsBox.querySelector('[data-pro-tab]');
    if (existingProBtn) existingProBtn.remove();
    const isProActive = pState.activeView === tab;
    const proBtn = document.createElement('button');
    proBtn.type = 'button';
    proBtn.className = 'chip' + (isProActive ? ' active' : '');
    proBtn.setAttribute('data-pro-tab', tab);
    proBtn.textContent = '★ ' + cfg.chip;
    chipsBox.appendChild(proBtn);

    chipsBox.querySelectorAll('.chip:not([data-pro-tab])').forEach(ch => {
      if (isProActive) ch.classList.remove('active');
      ch.addEventListener('click', () => { pState.activeView = null; }, true);
    });

    if (isProActive) {
      const toolbar = panel.querySelector('.toolbar');
      while (toolbar && toolbar.nextSibling) toolbar.nextSibling.remove();
      const body = document.createElement('div');
      body.id = 'sargaProPanelBody';
      body.innerHTML = cfg.render(H);
      panel.appendChild(body);
    }
  }

  // Capture-phase nav reset so clicking same sidebar tab exits Pro view cleanly
  document.addEventListener('click', e => {
    if (e.target && e.target.closest && e.target.closest('[data-nav]')) {
      pState.activeView = null;
    }
    if (e.target && e.target.closest && e.target.closest('#refBtn')) {
      const H = getCtx();
      if (H) setTimeout(() => pullBridgeProTelemetry(H), 250);
    }
  }, true);

  // ===== GLOBAL PRO EVENT DELEGATION =====
  document.addEventListener('click', async e => {
    const H = getCtx();
    if (!H) return;
    const t = e.target;

    const pt = t.closest && t.closest('[data-pro-tab]');
    if (pt) {
      pState.activeView = pt.getAttribute('data-pro-tab');
      H.render();
      return;
    }

    const ps = t.closest && t.closest('[data-pro-sub]');
    if (ps) {
      const [tab, sub] = ps.getAttribute('data-pro-sub').split(':');
      pState.activeView = tab;
      pState.subTab[tab] = sub;
      H.render();
      return;
    }

    const actEl = t.closest && t.closest('[data-pro-act]');
    if (!actEl) return;
    const act = actEl.getAttribute('data-pro-act');
    const $ = H.$;

    if (act === 'togBatch') { pState.batchCfg.enabled = !pState.batchCfg.enabled; H.saveJSON(PK.BATCH_CFG, pState.batchCfg); H.render(); }
    else if (act === 'saveBatchCfg') {
      pState.batchCfg.maxDistMeters = Math.max(100, Number($('proBtDist')?.value || 300));
      pState.batchCfg.maxGroupSize = Math.max(2, Math.min(4, Number($('proBtMax')?.value || 3)));
      H.saveJSON(PK.BATCH_CFG, pState.batchCfg); H.toast('Batching mesafe kuralı kaydedildi'); H.render();
    }
    else if (act === 'applyBatch') {
      const codes = (actEl.getAttribute('data-codes') || '').split(',').filter(Boolean);
      const crName = $('proBtCr_' + actEl.getAttribute('data-gi'))?.value || '';
      const crObj = H.st.couriers.find(c => c.name === crName);
      if (!codes.length || !crName) return;
      const client = await H.ensureSupabase();
      for (const code of codes) {
        const patch = { courier_name: crName, courier_phone: crObj?.phone || '', status: 'onway' };
        if (client) await client.from('orders').update(patch).eq('code', code).catch(() => {});
        const mem = H.st.orders.find(o => o.code === code); if (mem) Object.assign(mem, patch);
      }
      H.addAudit('Kontrollü Batching Onayı', codes.join(' + ') + ' → ' + crName);
      H.notifyAll(); H.toast(codes.length + ' sipariş tek kuryeye (' + crName + ') birleştirildi'); H.render();
    }
    else if (act === 'togSilentDet') { pState.silentCfg.enabled = !pState.silentCfg.enabled; H.saveJSON(PK.SILENT_CFG, pState.silentCfg); H.render(); }
    else if (act === 'logSilentIncident') { logIncident(H, 'Sessiz Sipariş Kesintisi (45+ dk 0 Sipariş)', 'Vitrin / OTP / Ağ kontrolü', 0, 'open'); H.toast('Olay günlüğüne kaydedildi'); H.render(); }
    else if (act === 'nudgeZombie') {
      const code = actEl.getAttribute('data-code'), o = H.st.orders.find(x => x.code === code);
      if (o) {
        const sid = o.store_id || o.storeId;
        H.st.directNotice[sid] = { id: 'zmb_' + Date.now(), storeId: sid, title: 'Acil Sipariş Takibi #' + code, tone: 'danger', text: '#' + code + ' siparişi 25+ dakikadır güncellenmedi. Lütfen acil durum bilgisini güncelleyin!', ts: Date.now(), active: true };
        H.saveJSON(H.K.DIRECT_NOTICE, H.st.directNotice); H.bridgePublish('direct_notice', H.st.directNotice);
        H.toast('Dükkana acil uyarı gönderildi');
      }
    }
    else if (act === 'addPreorder') {
      const cust = ($('proPoCust')?.value || '').trim(), dt = $('proPoTime')?.value || '';
      if (!cust || !dt) { H.toast('Müşteri ve teslimat tarihi zorunlu'); return; }
      const phMatch = cust.match(/(\+?\d[\d\s-]{6,})/);
      const phone = phMatch ? phMatch[1].trim() : '';
      pState.preorders.unshift({ id: 'po_' + Date.now(), storeId: $('proPoStore')?.value || '', customerName: cust, phone, address: ($('proPoAddr')?.value || '').trim(), total: Number($('proPoTotal')?.value || 0), note: ($('proPoNote')?.value || '').trim(), deliverAt: dt, dispatched: false });
      H.saveJSON(PK.PREORDERS, pState.preorders); H.toast('Ön sipariş planlandı (60 dk önce mutfağa düşecek)'); H.render();
    }
    else if (act === 'firePreorderNow') {
      const po = pState.preorders[+actEl.getAttribute('data-idx')];
      if (po) { po.deliverAt = new Date(Date.now() + 5 * 60000).toISOString().slice(0, 16); await tickPreOrders(H); }
    }
    else if (act === 'delPreorder') { pState.preorders.splice(+actEl.getAttribute('data-idx'), 1); H.saveJSON(PK.PREORDERS, pState.preorders); H.render(); }
    else if (act === 'execReroute') {
      const code = $('proRrOrder')?.value, newSid = $('proRrStore')?.value;
      if (!code || !newSid) { H.toast('Sipariş ve yedek dükkan seçin'); return; }
      const o = H.st.orders.find(x => x.code === code), ns = H.storeById(newSid);
      if (!o || !ns.id) return;
      const oldName = o.store_name || o.store_id;
      const patch = { store_id: ns.id, store_name: ns.name, status: 'new', note: (o.note ? (o.note + ' • ') : '') + '[DEVRALINDI: ' + oldName + ']' };
      const client = await H.ensureSupabase();
      if (client) await client.from('orders').update(patch).eq('code', code).catch(() => {});
      Object.assign(o, patch);
      H.addAudit('Sipariş Dükkan Devri (Re-Route)', '#' + code + ': ' + oldName + ' → ' + ns.name);
      H.toast('#' + code + ' iptal edilmeden ' + ns.name + ' dükkanına devredildi'); H.render();
    }
    else if (act === 'addPinSpot') {
      const lbl = ($('proPinLbl')?.value || '').trim(); if (!lbl) return;
      pState.pinSpots.unshift({ id: 'ps_' + Date.now(), city: H.st.activeCity === 'ALL' ? 'Balkanabat' : H.st.activeCity, label: lbl, lat: Number($('proPinLat')?.value || 39.51), lng: Number($('proPinLng')?.value || 54.37), hits: 1, fixed: true });
      H.saveJSON(PK.PIN_SPOTS, pState.pinSpots); H.bridgePublish('pin_blacklist', pState.pinSpots); H.toast('Düzeltilmiş GPS pini kaydedildi'); H.render();
    }
    else if (act === 'delPinSpot') { pState.pinSpots.splice(+actEl.getAttribute('data-idx'), 1); H.saveJSON(PK.PIN_SPOTS, pState.pinSpots); H.bridgePublish('pin_blacklist', pState.pinSpots); H.render(); }
    else if (act === 'addVehRule') {
      const nm = ($('proVrName')?.value || '').trim(), kw = ($('proVrKw')?.value || '').trim(); if (!nm || !kw) return;
      pState.vehRules.unshift({ id: 'vr_' + Date.now(), name: nm, keywords: kw, minQty: Math.max(1, Number($('proVrQty')?.value || 1)), vehicle: $('proVrVeh')?.value || 'Araba', active: true });
      H.saveJSON(PK.VEH_RULES, pState.vehRules); H.bridgePublish('vehicle_rules', pState.vehRules); H.toast('Araç kuralı yayınlandı'); H.render();
    }
    else if (act === 'togVehRule') { const r = pState.vehRules[+actEl.getAttribute('data-idx')]; if (r) { r.active = !r.active; H.saveJSON(PK.VEH_RULES, pState.vehRules); H.bridgePublish('vehicle_rules', pState.vehRules); H.render(); } }
    else if (act === 'delVehRule') { pState.vehRules.splice(+actEl.getAttribute('data-idx'), 1); H.saveJSON(PK.VEH_RULES, pState.vehRules); H.bridgePublish('vehicle_rules', pState.vehRules); H.render(); }
    else if (act === 'addCrOff' || act === 'addCrRej') {
      const cid = actEl.getAttribute('data-cid');
      const cur = pState.crBreaks[cid] || { offMin: 0, rejects: 0 };
      if (act === 'addCrOff') cur.offMin += 15; else cur.rejects += 1;
      pState.crBreaks[cid] = cur; H.saveJSON(PK.CR_BREAKS, pState.crBreaks); H.render();
    }
    else if (act === 'togNightHide') { pState.cmsPro.nightHideEnabled = !pState.cmsPro.nightHideEnabled; H.saveJSON(PK.CMS_PRO, pState.cmsPro); H.bridgePublish('cms_pro', pState.cmsPro); H.render(); }
    else if (act === 'togWasteDeals') { pState.cmsPro.wasteDeals.enabled = !pState.cmsPro.wasteDeals.enabled; H.saveJSON(PK.CMS_PRO, pState.cmsPro); H.bridgePublish('cms_pro', pState.cmsPro); H.render(); }
    else if (act === 'togWeatherPromo') { pState.cmsPro.weatherPromo.enabled = !pState.cmsPro.weatherPromo.enabled; H.saveJSON(PK.CMS_PRO, pState.cmsPro); H.bridgePublish('cms_pro', pState.cmsPro); H.render(); }
    else if (act === 'saveCmsPro') {
      pState.cmsPro.nightHideStart = Number($('proNhStart')?.value ?? 22);
      pState.cmsPro.nightHideEnd = Number($('proNhEnd')?.value ?? 8);
      pState.cmsPro.nightHideSectors = [...document.querySelectorAll('[data-pro-nh-sec]:checked')].map(c => c.getAttribute('data-pro-nh-sec'));
      pState.cmsPro.wasteDeals.title = ($('proWdTitle')?.value || '').trim();
      pState.cmsPro.wasteDeals.startHour = Number($('proWdStart')?.value || 19);
      pState.cmsPro.wasteDeals.endHour = Number($('proWdEnd')?.value || 23);
      pState.cmsPro.wasteDeals.discountPct = Number($('proWdPct')?.value || 50);
      pState.cmsPro.weatherPromo.mode = $('proWpMode')?.value || 'auto';
      pState.cmsPro.weatherPromo.rainCat = ($('proWpRainCat')?.value || '').trim();
      pState.cmsPro.weatherPromo.hotCat = ($('proWpHotCat')?.value || '').trim();
      pState.cmsPro.weatherPromo.rainBanner = ($('proWpRainBn')?.value || '').trim();
      pState.cmsPro.weatherPromo.hotBanner = ($('proWpHotBn')?.value || '').trim();
      H.saveJSON(PK.CMS_PRO, pState.cmsPro); H.bridgePublish('cms_pro', pState.cmsPro);
      H.addAudit('Vitrin Pro Kuralları', 'Gece gizleme, İsrafı Önle & Hava durumu yayınlandı');
      H.toast('Tüm vitrin kuralları müşteri ekranına yayınlandı');
    }
    else if (act === 'togPriceFloor') { pState.priceFloor.enabled = !pState.priceFloor.enabled; H.saveJSON(PK.PRICE_FLOOR, pState.priceFloor); H.render(); }
    else if (act === 'savePriceFloor') { pState.priceFloor.minRatioPct = Math.max(10, Math.min(70, Number($('proPfPct')?.value || 30))); H.saveJSON(PK.PRICE_FLOOR, pState.priceFloor); H.toast('Fiyat tabanı oranı kaydedildi'); H.render(); }
    else if (act === 'lockFloorProd') {
      const pid = actEl.getAttribute('data-pid'), p = H.st.products.find(x => String(x.id) === String(pid));
      const client = await H.ensureSupabase();
      if (client) await client.from('products').update({ show_on_storefront: false }).eq('id', pid).catch(() => {});
      if (p) p.show_on_storefront = false;
      H.addAudit('Fiyat Tabanı Kilidi', p ? p.title : pid); H.toast('Ürün yayından kilitlenip onaya alındı'); H.render();
    }
    else if (act === 'mergeDupeProd') {
      const ids = (actEl.getAttribute('data-ids') || '').split(',').filter(Boolean);
      const client = await H.ensureSupabase();
      for (const id of ids) {
        if (client) await client.from('products').update({ archived: true, show_on_storefront: false }).eq('id', id).catch(() => {});
        const p = H.st.products.find(x => String(x.id) === String(id)); if (p) { p.archived = true; p.show_on_storefront = false; }
      }
      H.addAudit('Mükerrer Ürün Birleştirme', ids.length + ' kopya arşivlendi'); H.toast('Mükerrer kopyalar temizlendi (sipariş geçmişi korundu)'); H.render();
    }
    else if (act === 'copyWebpUrl' && pState.webpPreview) { navigator.clipboard?.writeText(pState.webpPreview.newUrl).catch(() => {}); H.toast('WebP Data URL kopyalandı'); }
    else if (act === 'applyWebpProd' && pState.webpPreview) {
      const pid = $('proWebpProdSel')?.value, p = H.st.products.find(x => String(x.id) === String(pid));
      if (!p) return;
      const client = await H.ensureSupabase();
      if (client) await client.from('products').update({ image_url: pState.webpPreview.newUrl }).eq('id', pid).catch(() => {});
      p.image_url = pState.webpPreview.newUrl;
      H.toast(p.title + ' görseli yüksek kaliteli WebP ile güncellendi'); H.render();
    }
    else if (act === 'copySeasonMenu') {
      const sid = $('proTplStore')?.value, tpl = actEl.getAttribute('data-tpl'); if (!sid) return;
      const packs = {
        ramazan: [['İftar Mercimek Çorbası', 'Çorba', '1 porsiyon', 22], ['Hurma & Su İftariyelik', 'İftariyelik', '1 set', 15], ['İftar Özel Pilav Menüsü', 'Ana Yemek', '1 porsiyon', 65], ['Ramazan Güllaç', 'Tatlı', '1 dilim', 30]],
        nevruz:  [['Bayram Semelek', 'Tatlı', '250 g', 25], ['Ev Yapımı Pişme', 'Fırın', '500 g', 35], ['Nevruz Bayram Pilavı', 'Ana Yemek', '1 porsiyon', 60]],
        yilbasi: [['Fırında Bütün Tavuk', 'Ana Yemek', '1 adet', 145], ['Rus Salatası', 'Meze', '500 g', 40], ['Yılbaşı Pastası', 'Tatlı', '1 adet', 180]]
      };
      const items = packs[tpl] || [], client = await H.ensureSupabase();
      for (let i = 0; i < items.length; i++) {
        const [title, cat, unit, price] = items[i];
        const row = { id: 'tpl_' + (Date.now() + i), store_id: sid, title, cat, unit, price, show_on_storefront: false, in_stock: true };
        if (client) await client.from('products').insert([row]).catch(() => {});
        H.st.products.unshift(row);
      }
      H.toast(items.length + ' mevsimsel ürün dükkana (onay kuyruğuna) kopyalandı'); H.render();
    }
    else if (act === 'addOptPool') {
      const grp = ($('proOptGrp')?.value || '').trim(), items = ($('proOptItems')?.value || '').trim(); if (!grp || !items) return;
      pState.optPool.unshift({ id: 'op_' + Date.now(), group: grp, items, required: false });
      H.saveJSON(PK.OPT_POOL, pState.optPool); H.bridgePublish('ops_options', pState.optPool); H.toast('Opsiyon grubu restoranlara yayınlandı'); H.render();
    }
    else if (act === 'delOptPool') { pState.optPool.splice(+actEl.getAttribute('data-idx'), 1); H.saveJSON(PK.OPT_POOL, pState.optPool); H.bridgePublish('ops_options', pState.optPool); H.render(); }
    else if (act === 'reqAllergen') {
      const sid = actEl.getAttribute('data-sid'), title = actEl.getAttribute('data-title');
      H.st.directNotice[sid] = { id: 'alg_' + Date.now(), storeId: sid, title: 'Alerjen / İçindekiler Eksik', tone: 'warn', text: '"' + title + '" ürününe alerjen ve diyet etiketi ekleyiniz.', ts: Date.now(), active: true };
      H.saveJSON(H.K.DIRECT_NOTICE, H.st.directNotice); H.bridgePublish('direct_notice', H.st.directNotice); H.toast('Dükkana alerjen tamamlama bildirimi gönderildi');
    }
    else if (act === 'saveBrandTag') {
      const pid = $('proBrProd')?.value, br = ($('proBrName')?.value || '').trim(); if (!pid || !br) return;
      pState.brandMap[pid] = br; H.saveJSON(PK.BRAND_MAP, pState.brandMap); H.toast('Marka etiketi atandı: ' + br); H.render();
    }
    else if (act === 'printQrPoster') { printStoreQrPoster(H, $('proQrStore')?.value, $('proQrBase')?.value); }
    else if (act === 'printMonthlyStmt') { printMonthlyStoreStatement(H, $('proStmtStore')?.value, $('proStmtYm')?.value); }
    else if (act === 'fixAllRecon') {
      const gaps = detectReconciliationGaps(H), client = await H.ensureSupabase();
      let fixed = 0;
      for (const g of gaps) {
        if (g.kind === 'Eksik Hakediş Kaydı') {
          const s = H.storeById(g.storeId), rate = H.getEffectiveStoreCommRate(s);
          const fee = +(g.orderTotal * rate / 100).toFixed(2), net = +(g.orderTotal - fee).toFixed(2);
          const dbRow = { store_id: g.storeId, order_code: g.code, gross: g.orderTotal, fee, net, status: 'pending' };
          if (client) await client.from('payouts').insert([dbRow]).catch(() => {});
          H.st.payouts.unshift({ id: 'pay_' + (Date.now() + fixed), ...dbRow, created_at: new Date().toISOString() }); fixed++;
        }
      }
      H.toast(fixed + ' eksik hakediş kaydı tamamlandı'); H.render();
    }
    else if (act === 'togBday') { pState.bdayCfg.enabled = !pState.bdayCfg.enabled; H.saveJSON(PK.BDAY_CFG, pState.bdayCfg); H.render(); }
    else if (act === 'saveBdayCfg') {
      pState.bdayCfg.bdayPct = Number($('proBdPct')?.value || 20);
      pState.bdayCfg.annivPct = Number($('proAnPct')?.value || 15);
      pState.bdayCfg.minOrder = Number($('proBdMin')?.value || 40);
      pState.bdayCfg.smsTpl = ($('proBdSms')?.value || '').trim();
      H.saveJSON(PK.BDAY_CFG, pState.bdayCfg); H.toast('Doğum günü / yıldönümü kuralları kaydedildi');
    }
    else if (act === 'sendBdayCoupon') {
      const ph = $('proBdCustSel')?.value; if (!ph) return;
      const code = 'MUTLU-' + String(Date.now()).slice(-4);
      const client = await H.ensureSupabase();
      if (client) await client.from('coupons').insert([{ code, percent: Number(pState.bdayCfg.bdayPct || 20), min_order: Number(pState.bdayCfg.minOrder || 40), max_uses: 1, customer_phone: ph, active: true }]).catch(() => {});
      H.st.smsPlans.unshift({ id: 'bd_' + Date.now(), segment: 'Doğum Günü (' + ph + ')', sendAt: 'Hemen', msg: pState.bdayCfg.smsTpl.replace('{{code}}', code).replace('{{pct}}', pState.bdayCfg.bdayPct) });
      H.saveJSON(H.K.SMS_QUEUE, H.st.smsPlans); H.toast('Hediye kupon (' + code + ') üretildi ve SMS kuyruğa alındı'); H.loadTable('coupons');
    }
    else if (act === 'addInfluencer') {
      const name = ($('proInfName')?.value || '').trim(), code = ($('proInfCode')?.value || '').trim().toUpperCase();
      if (!name || code.length < 3) { H.toast('Ad ve 3+ karakter kod girin'); return; }
      const pct = Number($('proInfPct')?.value || 10), commPct = Number($('proInfComm')?.value || 5);
      pState.influencers.unshift({ id: 'inf_' + Date.now(), name, code, pct, commPct, active: true });
      H.saveJSON(PK.INFLUENCERS, pState.influencers);
      const client = await H.ensureSupabase();
      if (client) await client.from('coupons').insert([{ code, percent: pct, min_order: 35, max_uses: 500, active: true }]).catch(() => {});
      H.toast('Fenomen eklendi ve ' + code + ' kuponu yayınlandı'); H.render();
    }
    else if (act === 'delInfluencer') { pState.influencers.splice(+actEl.getAttribute('data-idx'), 1); H.saveJSON(PK.INFLUENCERS, pState.influencers); H.render(); }
    else if (act === 'addPartnerRef') {
      const fromId = $('proPrFrom')?.value, toId = $('proPrTo')?.value, days = Math.max(1, Number($('proPrDays')?.value || 7));
      if (!fromId || !toId || fromId === toId) { H.toast('İki farklı dükkan seçin'); return; }
      pState.partnerRefs.unshift({ id: 'pr_' + Date.now(), fromId, toId, days, ts: Date.now() });
      H.saveJSON(PK.PARTNER_REFS, pState.partnerRefs);
      const until = new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
      const client = await H.ensureSupabase();
      for (const sid of [fromId, toId]) {
        H.st.featuredPkgs[sid] = { until, startedAt: Date.now() };
        const s = H.storeById(sid); if (s) s.is_featured = true;
        if (client) await client.from('stores').update({ is_featured: true }).eq('id', sid).catch(() => {});
      }
      H.saveJSON(H.K.FEAT_PKGS, H.st.featuredPkgs);
      H.toast('Her iki dükkana +' + days + ' gün Sponsorlu Vitrin tanımlandı'); H.render();
    }
    else if (act === 'delPartnerRef') { pState.partnerRefs.splice(+actEl.getAttribute('data-idx'), 1); H.saveJSON(PK.PARTNER_REFS, pState.partnerRefs); H.render(); }
    else if (act === 'addSanction') {
      const ph = ($('proSnPhone')?.value || '').trim(); if (H.cleanPh(ph).length < 6) { H.toast('Geçerli telefon girin'); return; }
      const days = Math.max(1, Number($('proSnDays')?.value || 15));
      pState.sanctions.unshift({ id: 'sn_' + Date.now(), phone: ph, kind: $('proSnKind')?.value || 'phone_confirm', cashCap: Number($('proSnCap')?.value || 100), untilTs: Date.now() + days * 86400000 });
      H.saveJSON(PK.SANCTIONS, pState.sanctions); H.bridgePublish('graduated_sanctions', pState.sanctions);
      H.addAudit('Kademeli Yaptırım', ph + ' (' + days + ' gün)'); H.toast('Kademeli yaptırım yayınlandı'); H.render();
    }
    else if (act === 'delSanction') { pState.sanctions.splice(+actEl.getAttribute('data-idx'), 1); H.saveJSON(PK.SANCTIONS, pState.sanctions); H.bridgePublish('graduated_sanctions', pState.sanctions); H.render(); }
    else if (act === 'saveProbeCfg') {
      const v = Number($('proProbeInt')?.value || 30);
      pState.probeCfg = { enabled: v > 0, intervalMin: v || 30 };
      H.saveJSON(PK.PROBE_CFG, pState.probeCfg);
      H.toast(v > 0 ? ('Sağlık probu ' + v + ' dakikada bir çalışacak') : 'Sağlık probu manuel moda alındı'); H.render();
    }
    else if (act === 'runProbeNow') { await runHealthProbe(H, true); }
    else if (act === 'testCheckoutErr') {
      const dist = (H.activeDistricts()[0] || { name: 'Merkez' }).name;
      pState.checkoutErrors.counts.bolge_kapali = Number(pState.checkoutErrors.counts.bolge_kapali || 0) + 1;
      pState.checkoutErrors.closedDistricts[dist] = Number(pState.checkoutErrors.closedDistricts[dist] || 0) + 1;
      pState.checkoutErrors.recent.unshift({ reason: 'bolge_kapali', district: dist, net: '3g', ts: Date.now() });
      H.render();
    }
    else if (act === 'clearSlowQ') { pState.slowQueries = []; H.saveJSON(PK.SLOW_Q, []); H.render(); }
    else if (act === 'togSmsEsc') { pState.smsEsc.enabled = !pState.smsEsc.enabled; H.saveJSON(PK.SMS_ESC, pState.smsEsc); H.render(); }
    else if (act === 'saveSmsEsc') {
      pState.smsEsc.adminPhones = ($('proEscPhones')?.value || '').trim();
      pState.smsEsc.webhookUrl = ($('proEscWh')?.value || '').trim();
      pState.smsEsc.onCriticalErr = !!$('proEscErr')?.checked;
      pState.smsEsc.onSilent45 = !!$('proEscSil')?.checked;
      pState.smsEsc.onDelayed5m = !!$('proEscDel')?.checked;
      H.saveJSON(PK.SMS_ESC, pState.smsEsc); H.bridgePublish('sms_escalation', pState.smsEsc); H.toast('SMS eskalasyon ayarları kaydedildi');
    }
    else if (act === 'testSmsEsc') { pState.lastEscAlertTs = 0; triggerSmsEscalation(H, 'test', 'Sarga HQ test eskalasyon uyarısı'); H.toast('Test eskalasyonu kaydedildi'); H.render(); }
    else if (act === 'saveSmsCred') { pState.smsCred.remaining = Math.max(0, Number($('proSmsRem')?.value || 0)); pState.smsCred.lowThreshold = Math.max(10, Number($('proSmsLow')?.value || 300)); H.saveJSON(PK.SMS_CRED, pState.smsCred); H.toast('SMS kredisi güncellendi'); H.render(); }
    else if (act === 'addIncident') {
      const title = ($('proIncTitle')?.value || '').trim(); if (!title) return;
      logIncident(H, title, ($('proIncCause')?.value || 'Belirtilmedi').trim(), Number($('proIncAff')?.value || 0), 'open');
      H.toast('Kesinti kaydı eklendi'); H.render();
    }
    else if (act === 'closeIncident') {
      const inc = pState.incidents[+actEl.getAttribute('data-idx')];
      if (inc) { inc.status = 'resolved'; inc.endTs = Date.now(); H.saveJSON(PK.INCIDENTS, pState.incidents); H.bridgePublish('incident_log', pState.incidents); H.render(); }
    }
    else if (act === 'exportIncCsv') {
      H.downloadCsv('sarga_olay_gunlugu_' + new Date().toISOString().slice(0, 10) + '.csv', [['Başlık', 'Kök Neden', 'Etkilenen Sipariş', 'Durum', 'Başlangıç', 'Bitiş']].concat(pState.incidents.map(x => [x.title, x.rootCause, x.affected, x.status, H.fmtDate(x.startTs), x.endTs ? H.fmtDate(x.endTs) : ''])));
    }
    else if (act === 'fixBadCoord') {
      const tp = actEl.getAttribute('data-type'), id = actEl.getAttribute('data-id');
      const c0 = H.activeDistricts()[0] || { lat: 39.5108, lng: 54.3671 }, client = await H.ensureSupabase();
      if (tp === 'order') {
        const o = H.st.orders.find(x => x.code === id); if (o) { o.lat = c0.lat; o.lng = c0.lng; }
        if (client) await client.from('orders').update({ lat: c0.lat, lng: c0.lng }).eq('code', id).catch(() => {});
      } else {
        const s = H.storeById(id); if (s && s.id) { s.lat = c0.lat; s.lng = c0.lng; }
        if (client) await client.from('stores').update({ lat: c0.lat, lng: c0.lng }).eq('id', id).catch(() => {});
      }
      H.toast('Koordinat şehir merkezine düzeltildi'); H.render();
    }
    else if (act === 'genTotpSecret') {
      const secret = genBase32Secret(20);
      const codes = Array.from({ length: 8 }, () => Math.random().toString(36).slice(2, 6).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase());
      pState.totpCfg = { ...pState.totpCfg, secret, recoveryCodes: codes, usedCodes: [], verifiedAt: 0 };
      H.saveJSON(PK.TOTP_CFG, pState.totpCfg); H.toast('Yeni RFC 6238 TOTP anahtarı ve 8 kurtarma kodu üretildi'); H.render();
    }
    else if (act === 'verifyTotpTest') {
      const ok = await verifyTotpCode(pState.totpCfg.secret, $('proTotpTestInp')?.value || '');
      if (ok) { pState.totpCfg.verifiedAt = Date.now(); H.saveJSON(PK.TOTP_CFG, pState.totpCfg); H.toast('TOTP 6 haneli kod doğrulandı ✓'); H.render(); }
      else H.toast('Kod eşleşmedi — cihaz saatinizi ve Authenticator kodunu kontrol edin');
    }
    else if (act === 'togTotpLive') {
      if (!pState.totpCfg.secret) { H.toast('Önce TOTP anahtarı oluşturun'); return; }
      pState.totpCfg.enabled = !pState.totpCfg.enabled; H.saveJSON(PK.TOTP_CFG, pState.totpCfg);
      H.toast(pState.totpCfg.enabled ? 'Canlı geçişte TOTP 2FA aktif edilecek' : 'TOTP 2FA hazırlık moduna alındı'); H.render();
    }
    else if (act === 'copyRecoveryCodes') { navigator.clipboard?.writeText((pState.totpCfg.recoveryCodes || []).join('\n')).catch(() => {}); H.toast('8 kurtarma kodu kopyalandı'); }
    else if (act === 'decryptBackup') {
      const f = $('proRestoreFile')?.files && $('proRestoreFile').files[0];
      if (!f) { H.toast('Önce bir yedek dosyası seçin'); return; }
      try {
        const raw = JSON.parse(await f.text());
        if (raw.encrypted) {
          const pw = $('proRestorePass')?.value || '';
          if (!pw) { H.toast('Şifreli yedek için parolayı girin'); return; }
          pState.restoreParsed = await decryptHqJson(raw, pw);
        } else {
          pState.restoreParsed = raw;
        }
        H.toast('Yedek başarıyla çözüldü — önizleyip geri yükleyebilirsiniz'); H.render();
      } catch { H.toast('Çözme başarısız — parola hatalı veya dosya bozuk'); }
    }
    else if (act === 'execRestoreApply' && pState.restoreParsed) {
      const rp = pState.restoreParsed;
      if ($('proResFin')?.checked && rp.finCfg) { H.st.finCfg = rp.finCfg; H.saveJSON(H.K.FIN_CFG, H.st.finCfg); H.bridgePublish('fin_cfg', H.st.finCfg); }
      if ($('proResMkt')?.checked && rp.mktGrowth) { H.st.mktGrowth = rp.mktGrowth; H.saveJSON(H.K.MKT_GROWTH, H.st.mktGrowth); H.bridgePublish('mkt_growth', H.st.mktGrowth); }
      if ($('proResGuard')?.checked && rp.guardCfg) { H.st.guardCfg = rp.guardCfg; H.saveJSON(H.K.GUARD_CFG, H.st.guardCfg); H.bridgePublish('guard_cfg', H.st.guardCfg); }
      if ($('proResRules')?.checked && rp.autoRules) { H.st.autoRules = rp.autoRules; H.saveJSON(H.K.AUTO_RULES, H.st.autoRules); }
      H.addAudit('AES-256 Yedek Geri Yükleme', 'Seçili yapılandırmalar geri yüklendi');
      H.toast('Seçili yedek ayarları başarıyla geri yüklendi'); H.render();
    }
    else if (act === 'downloadDecryptedJson' && pState.restoreParsed) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(pState.restoreParsed, null, 2)], { type: 'application/json' }));
      a.download = 'sarga_cozulmus_yedek.json'; a.click();
    }
  });

  function processWebpFile(file, qPct, maxW) {
    const H = getCtx(); if (!H || !file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = img.naturalWidth > maxW ? (maxW / img.naturalWidth) : 1;
        const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const ctx = cv.getContext('2d');
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);
        const newUrl = cv.toDataURL('image/webp', Math.max(0.75, Math.min(1, qPct / 100)));
        const origKb = Math.max(1, Math.round(file.size / 1024));
        const newKb = Math.max(1, Math.round((newUrl.length * 0.75) / 1024));
        const savePct = Math.max(0, Math.round(((origKb - newKb) / origKb) * 100));
        pState._lastWebpFile = file;
        pState.webpPreview = { origUrl: reader.result, newUrl, origKb, newKb, savePct, origW: img.naturalWidth, origH: img.naturalHeight, q: qPct, maxW, fileName: file.name.replace(/\.[^.]+$/, '') + '.webp' };
        H.render();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  document.addEventListener('change', e => {
    if (e.target && e.target.id === 'proWebpFile' && e.target.files[0]) {
      const q = Number(document.getElementById('proWebpQ')?.value || 90);
      const mw = Number(document.getElementById('proWebpMaxW')?.value || 1200);
      processWebpFile(e.target.files[0], q, mw);
    } else if (e.target && (e.target.id === 'proWebpQ' || e.target.id === 'proWebpMaxW') && pState._lastWebpFile) {
      const q = Number(document.getElementById('proWebpQ')?.value || 90);
      const mw = Number(document.getElementById('proWebpMaxW')?.value || 1200);
      processWebpFile(pState._lastWebpFile, q, mw);
    }
  });

  document.addEventListener('input', e => {
    if (e.target && e.target.id === 'proWebpQ') {
      const lbl = document.getElementById('proWebpQLbl');
      if (lbl) lbl.textContent = '%' + e.target.value;
    }
  });

  window.__HQ_AFTER_RENDER = afterRender;

  setTimeout(() => {
    const H = getCtx();
    if (!H) return;
    initProState(H);
    pullBridgeProTelemetry(H);
    afterRender();
  }, 350);

  window.addEventListener('sarga:config-updated', ev => {
    const H = getCtx();
    if (!H || !ev.detail) return;
    const { key, value } = ev.detail;
    if (key === 'checkout_errors' && value) { pState.checkoutErrors = value; H.render(); }
    else if (key === 'slow_queries' && Array.isArray(value)) { pState.slowQueries = value; H.saveJSON(PK.SLOW_Q, value); }
    else if (key === 'courier_telemetry' && value && typeof value === 'object') { H.st.courierTelemetry = value; }
    else if (key === 'portal_telemetry_live' && Array.isArray(value)) {
      const seen = new Set(H.st.telemetry.map(x => x.id));
      const fresh = value.filter(x => x && x.id && !seen.has(x.id));
      if (fresh.length) {
        H.st.telemetry = [...fresh, ...H.st.telemetry].slice(0, 120);
        H.saveJSON(H.K.TELEMETRY, H.st.telemetry);
        if (pState.smsEsc && pState.smsEsc.onCriticalErr) {
          triggerSmsEscalation(H, 'critical_err', 'Portal Hatası (' + fresh[0].portal + '): ' + fresh[0].msg);
        }
        H.render();
      }
    }
  });

  setInterval(() => {
    const H = getCtx();
    if (!H || !H.st || !H.st.user) return;
    tickPreOrders(H);
    if (document.visibilityState === 'visible') {
      pullBridgeProTelemetry(H);
      // 5+ min unaccepted orders SMS escalation
      if (pState.smsEsc && pState.smsEsc.enabled && pState.smsEsc.onDelayed5m) {
        const delayed = H.cityOrders().filter(o => o.status === 'new' && (Date.now() - H.orderTs(o)) > 5 * 60000);
        if (delayed.length) {
          triggerSmsEscalation(H, 'delayed_5m', delayed.length + ' sipariş 5+ dakikadır dükkan onayı bekliyor (#' + delayed[0].code + ')');
        }
      }
      const pc = pState.probeCfg;
      if (pc && pc.enabled && pc.intervalMin > 0) {
        if ((Date.now() - Number(pState.probeStatus.lastRun || 0)) >= pc.intervalMin * 60000) {
          runHealthProbe(H, false);
        }
      }
    }
  }, 60000);
})();
