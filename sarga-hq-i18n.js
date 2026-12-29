/* Sarga HQ — Kurumsal Çok Dilli Sözlük ve Çeviri Motoru (TR / RU / TK) */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'sarga_hq_lang_v6';
  const CURRENCY = { tr: 'm.', ru: 'ман.', tk: 'm.' };
  const LOCALES  = { tr: 'tr-TR', ru: 'ru-RU', tk: 'tk-TM' };

  const PAGE_TITLE = {
    tr: 'Sarga Merkez — Kurumsal Yönetim Paneli',
    ru: 'Sarga Центр — Корпоративная панель управления',
    tk: 'Sarga Merkez — Korporatiw dolandyryş paneli'
  };

  // Sözlük deposu: "Türkçe kaynak ifade" -> { tr, ru, tk }
  // tr alanı aynı zamanda Türkçe jargonu resmi ve kurumsal dile çevirmek için kullanılır.
  const DICT = Object.create(null);
  const KEY_DICT = Object.create(null);
  const PATTERNS = [];

  const ORIG_TEXT = new WeakMap();
  const LAST_TEXT = new WeakMap();
  const ORIG_ATTR = new WeakMap();
  const LAST_ATTR = new WeakMap();

  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'TEXTAREA', 'NOSCRIPT', 'SVG']);
  const TRANS_ATTRS = ['placeholder', 'title', 'data-tip', 'aria-label'];

  let isApplying = false;
  let observerStarted = false;
  let pendingNodes = new Set();
  let flushScheduled = false;

  function normKey(s) {
    return String(s || '').replace(/\s+/g, ' ').trim();
  }

  function getLang(overrideLang) {
    const l = overrideLang || (global.__HQ && global.__HQ.st && global.__HQ.st.lang) || localStorage.getItem(STORAGE_KEY) || 'tr';
    return (l === 'ru' || l === 'tk') ? l : 'tr';
  }

  function registerKeys(map) {
    if (!map || typeof map !== 'object') return;
    Object.keys(map).forEach(k => { KEY_DICT[k] = map[k]; });
  }

  function registerDict(map) {
    if (!map || typeof map !== 'object') return;
    Object.keys(map).forEach(k => {
      const nk = normKey(k);
      if (nk) DICT[nk] = map[k];
    });
  }

  function registerPatterns(list) {
    if (!Array.isArray(list)) return;
    list.forEach(p => { if (p && p.re && typeof p.fn === 'function') PATTERNS.push(p); });
  }

  function lookupExact(text, lang) {
    const nk = normKey(text);
    if (!nk) return null;
    const entry = DICT[nk];
    if (!entry) return null;
    const val = entry[lang];
    return (val !== undefined && val !== null) ? val : null;
  }

  function looksNonTranslatable(s) {
    if (!s || s.length < 2) return true;
    if (/^[\d\s.,:%+\-–—\/()#*★×·•✓▾↑↓←→↺]+$/.test(s)) return true;
    if (/^(?:https?:\/\/|mailto:|tel:|#?[A-Z]{2,5}-\d+|\+?\d[\d\s\-()]{6,})$/.test(s)) return true;
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return true;
    return false;
  }

  function translateAtom(raw, lang) {
    const s = normKey(raw);
    if (looksNonTranslatable(s)) return s;

    // 1) Birebir sözlük eşleşmesi
    const ex = lookupExact(s, lang);
    if (ex !== null) return ex;

    // 2) Baş/son işaretleri koruyarak sözlük eşleşmesi (+, *, :, →, ←, ▾, ✓, ↺, ...)
    const dec = s.match(/^([+✓★↺←→]\s*)?(.*?)(\s*(?:\*|:|\.\.\.|…|→|←|▾|✓|!))$/);
    if (dec && (dec[1] || dec[3]) && dec[2]) {
      const inner = lookupExact(dec[2], lang);
      if (inner !== null) return (dec[1] || '') + inner + (dec[3] || '');
    }

    // 3) "Metin (sayı)" veya "Metin (bilgi)" biçimi
    const par = s.match(/^(.*?)\s+\(([^()]+)\)$/);
    if (par && par[1]) {
      const left = lookupExact(par[1], lang);
      const right = translateAtom(par[2], lang);
      if (left !== null || right !== par[2]) {
        return (left !== null ? left : par[1]) + ' (' + right + ')';
      }
    }

    // 4) Dinamik şablon kalıpları (regex)
    for (let i = 0; i < PATTERNS.length; i++) {
      const p = PATTERNS[i];
      const m = s.match(p.re);
      if (m) {
        const res = p.fn(m, lang, translateString);
        if (typeof res === 'string' && res !== s) return res;
      }
    }

    // 5) "Etiket: Değer" biçimi (tek iki nokta ayracı)
    const colonIdx = s.indexOf(': ');
    if (colonIdx > 1 && colonIdx < s.length - 2) {
      const kPart = s.slice(0, colonIdx);
      const vPart = s.slice(colonIdx + 2);
      const tk = translateAtom(kPart, lang);
      const tv = translateString(vPart, lang);
      if (tk !== kPart || tv !== vPart) return tk + ': ' + tv;
    }

    return s;
  }

  function translateString(raw, langOverride) {
    if (raw === null || raw === undefined) return '';
    const str = String(raw);
    if (!str.trim()) return str;
    const lang = getLang(langOverride);

    const lead = (str.match(/^\s*/) || [''])[0];
    const trail = (str.match(/\s*$/) || [''])[0];
    const core = str.trim();

    // Önce bütün cümle olarak dene
    const whole = translateAtom(core, lang);
    if (whole !== core) return lead + whole + trail;

    // Yapısal ayraçlarla bölerek parçaları çevir ( · , • , | , — )
    const sepRe = /(\s+[·•|—]\s+)/;
    if (sepRe.test(core)) {
      const parts = core.split(sepRe);
      let changed = false;
      for (let i = 0; i < parts.length; i += 2) {
        const origP = parts[i];
        const trP = translateAtom(origP, lang);
        if (trP !== origP) { parts[i] = trP; changed = true; }
      }
      if (changed) return lead + parts.join('') + trail;
    }

    return str;
  }

  function translateTextNode(node, lang) {
    const cur = node.nodeValue;
    if (!cur || !cur.trim()) return;
    let src = ORIG_TEXT.get(node);
    if (src === undefined || LAST_TEXT.get(node) !== cur) {
      src = cur;
      ORIG_TEXT.set(node, src);
    }
    const out = translateString(src, lang);
    if (out !== cur) node.nodeValue = out;
    LAST_TEXT.set(node, node.nodeValue);
  }

  function translateElementAttrs(el, lang) {
    if (!el || el.nodeType !== 1) return;
    // <option> etiketinde value yoksa orijinal metni value olarak sabitle (filtre/DB uyumu)
    if (el.tagName === 'OPTION' && !el.hasAttribute('value')) {
      el.setAttribute('value', el.textContent);
    }
    let origMap = ORIG_ATTR.get(el);
    let lastMap = LAST_ATTR.get(el);
    const attrs = el.tagName === 'OPTGROUP' ? TRANS_ATTRS.concat(['label']) : TRANS_ATTRS;

    for (let i = 0; i < attrs.length; i++) {
      const a = attrs[i];
      if (!el.hasAttribute(a)) continue;
      const cur = el.getAttribute(a);
      if (!cur || !cur.trim()) continue;
      if (!origMap) { origMap = Object.create(null); ORIG_ATTR.set(el, origMap); }
      if (!lastMap) { lastMap = Object.create(null); LAST_ATTR.set(el, lastMap); }
      if (origMap[a] === undefined || lastMap[a] !== cur) origMap[a] = cur;
      const out = translateString(origMap[a], lang);
      if (out !== cur) el.setAttribute(a, out);
      lastMap[a] = el.getAttribute(a);
    }
  }

  function translateTree(rootEl, langOverride) {
    if (!rootEl) return;
    const lang = getLang(langOverride);
    const prevFlag = isApplying;
    isApplying = true;
    try {
      if (rootEl.nodeType === 1) translateElementAttrs(rootEl, lang);
      const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          if (node.nodeType === 1) {
            if (SKIP_TAGS.has(node.tagName)) return NodeFilter.FILTER_REJECT;
            return NodeFilter.FILTER_ACCEPT;
          }
          const p = node.parentElement;
          if (!p || SKIP_TAGS.has(p.tagName)) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
      });
      let n;
      while ((n = walker.nextNode())) {
        if (n.nodeType === 1) translateElementAttrs(n, lang);
        else if (n.nodeType === 3) translateTextNode(n, lang);
      }
    } finally {
      isApplying = prevFlag;
    }
  }

  function translateHtml(html, langOverride) {
    if (!html) return '';
    const box = document.createElement('div');
    box.innerHTML = html;
    translateTree(box, langOverride);
    return box.innerHTML;
  }

  function formatMoney(v, langOverride) {
    const lang = getLang(langOverride);
    const loc = lang === 'tk' ? 'ru-RU' : (LOCALES[lang] || 'tr-TR');
    return Number(v || 0).toLocaleString(loc, { maximumFractionDigits: 2 }) + ' ' + (CURRENCY[lang] || 'm.');
  }

  function formatDate(ts, langOverride) {
    if (!ts) return '—';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '—';
    const lang = getLang(langOverride);
    if (lang === 'tk') {
      const p = n => String(n).padStart(2, '0');
      return p(d.getDate()) + '.' + p(d.getMonth() + 1) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    }
    return d.toLocaleString(LOCALES[lang] || 'tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  function applyPageTitle(langOverride) {
    const lang = getLang(langOverride);
    document.documentElement.lang = lang;
    document.title = PAGE_TITLE[lang] || PAGE_TITLE.tr;
  }

  function flushObserverQueue() {
    flushScheduled = false;
    if (!pendingNodes.size) return;
    const lang = getLang();
    const list = Array.from(pendingNodes);
    pendingNodes.clear();
    list.forEach(node => {
      if (!node || !node.isConnected) return;
      if (node.nodeType === 3) {
        const p = node.parentElement;
        if (p && !SKIP_TAGS.has(p.tagName)) translateTextNode(node, lang);
      } else if (node.nodeType === 1 && !SKIP_TAGS.has(node.tagName)) {
        translateTree(node, lang);
      }
    });
  }

  function ensureObserver() {
    if (observerStarted || typeof MutationObserver === 'undefined') return;
    const targets = [document.getElementById('root'), document.getElementById('modalCard')].filter(Boolean);
    if (!targets.length) return;
    observerStarted = true;
    const mo = new MutationObserver(muts => {
      if (isApplying) return;
      muts.forEach(m => {
        if (m.type === 'childList') {
          m.addedNodes.forEach(n => pendingNodes.add(n));
        } else if (m.type === 'characterData') {
          pendingNodes.add(m.target);
        } else if (m.type === 'attributes') {
          pendingNodes.add(m.target);
        }
      });
      if (pendingNodes.size && !flushScheduled) {
        flushScheduled = true;
        queueMicrotask(flushObserverQueue);
      }
    });
    targets.forEach(t => mo.observe(t, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: TRANS_ATTRS }));
  }

  function applyAll(langOverride) {
    const lang = getLang(langOverride);
    applyPageTitle(lang);
    const root = document.getElementById('root');
    const modal = document.getElementById('modalCard');
    if (root) translateTree(root, lang);
    if (modal && modal.innerHTML) translateTree(modal, lang);
    ensureObserver();
  }

  function getKey(key, langOverride) {
    const lang = getLang(langOverride);
    const entry = KEY_DICT[key];
    return (entry && entry[lang]) || (entry && entry.tr) || null;
  }

  // Faz 6 kalite taraması için yardımcı: mevcut ekranda çevrilmemiş Türkçe metinleri raporlar
  function auditUntranslated(targetLang) {
    const lang = targetLang || getLang();
    if (lang === 'tr') return [];
    const found = new Set();
    const trHint = /[çğıöşüÇĞİÖŞÜ]|(?:sipariş|dükkan|kurye|müşteri|ödeme|onay|iptal|fiyat|ürün|rapor|ayar|kaydet|ekle|sil)/i;
    [document.getElementById('root'), document.getElementById('modalCard')].filter(Boolean).forEach(r => {
      const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        const t = normKey(n.nodeValue);
        if (t.length >= 2 && !looksNonTranslatable(t) && trHint.test(t)) found.add(t);
      }
      r.querySelectorAll('[placeholder],[title],[data-tip]').forEach(el => {
        TRANS_ATTRS.forEach(a => {
          const v = normKey(el.getAttribute(a));
          if (v.length >= 2 && trHint.test(v)) found.add('[' + a + '] ' + v);
        });
      });
    });
    return Array.from(found);
  }

  // ===== FAZ 1: TEMEL DİNAMİK ŞABLON KALIPLARI (Zaman, Miktar, Gün, Örnek) =====
  registerPatterns([
    // Göreli zaman ifadeleri
    { re: /^(\d+)\s*dk önce$/i,   fn: (m, l) => l === 'ru' ? m[1] + ' мин. назад' : (l === 'tk' ? m[1] + ' min. öň' : m[1] + ' dk önce') },
    { re: /^(\d+)\s*sa önce$/i,   fn: (m, l) => l === 'ru' ? m[1] + ' ч. назад' : (l === 'tk' ? m[1] + ' sag. öň' : m[1] + ' sa önce') },
    { re: /^(\d+)\s*gün önce$/i,  fn: (m, l) => l === 'ru' ? m[1] + ' дн. назад' : (l === 'tk' ? m[1] + ' gün öň' : m[1] + ' gün önce') },
    { re: /^(\d+)\s*gün kaldı$/i, fn: (m, l) => l === 'ru' ? 'Осталось ' + m[1] + ' дн.' : (l === 'tk' ? m[1] + ' gün galdy' : m[1] + ' gün kaldı') },
    { re: /^(\d+)\s*dk$/i,        fn: (m, l) => l === 'ru' ? m[1] + ' мин.' : (l === 'tk' ? m[1] + ' min.' : m[1] + ' dk') },
    { re: /^(\d+)\s*dk!$/i,       fn: (m, l) => l === 'ru' ? m[1] + ' мин.!' : (l === 'tk' ? m[1] + ' min.!' : m[1] + ' dk!') },
    { re: /^(\d+)\s*sa$/i,        fn: (m, l) => l === 'ru' ? m[1] + ' ч.' : (l === 'tk' ? m[1] + ' sag.' : m[1] + ' sa') },
    { re: /^(\d+)\s*sn$/i,        fn: (m, l) => l === 'ru' ? m[1] + ' сек.' : (l === 'tk' ? m[1] + ' sek.' : m[1] + ' sn') },

    // Sayısal birim kalıpları
    { re: /^(\d+)\s*sipariş$/i,   fn: (m, l) => l === 'ru' ? m[1] + ' зак.' : (l === 'tk' ? m[1] + ' sargyt' : m[1] + ' sipariş') },
    { re: /^(\d+)\s*sip\.$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' зак.' : (l === 'tk' ? m[1] + ' sarg.' : m[1] + ' sip.') },
    { re: /^(\d+)\s*teslim$/i,    fn: (m, l) => l === 'ru' ? m[1] + ' дост.' : (l === 'tk' ? m[1] + ' gowş.' : m[1] + ' teslim') },
    { re: /^(\d+)\s*iptal$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' отмен' : (l === 'tk' ? m[1] + ' ýatyryldy' : m[1] + ' iptal') },
    { re: /^(\d+)\s*dükkan$/i,    fn: (m, l) => l === 'ru' ? m[1] + ' магаз.' : (l === 'tk' ? m[1] + ' dükan' : m[1] + ' dükkan') },
    { re: /^(\d+)\s*kurye$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' курьер.' : (l === 'tk' ? m[1] + ' kurýer' : m[1] + ' kurye') },
    { re: /^(\d+)\s*ürün$/i,      fn: (m, l) => l === 'ru' ? m[1] + ' тов.' : (l === 'tk' ? m[1] + ' haryt' : m[1] + ' ürün') },
    { re: /^(\d+)\s*kişi$/i,      fn: (m, l) => l === 'ru' ? m[1] + ' чел.' : (l === 'tk' ? m[1] + ' adam' : m[1] + ' kişi') },
    { re: /^(\d+)\s*kayıt$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' зап.' : (l === 'tk' ? m[1] + ' ýazgy' : m[1] + ' kayıt') },
    { re: /^(\d+)\s*paket$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' посыл.' : (l === 'tk' ? m[1] + ' bukja' : m[1] + ' paket') },
    { re: /^(\d+)\s*not$/i,       fn: (m, l) => l === 'ru' ? m[1] + ' зам.' : (l === 'tk' ? m[1] + ' bellik' : m[1] + ' not') },
    { re: /^(\d+)\s*kez$/i,       fn: (m, l) => l === 'ru' ? m[1] + ' раз' : (l === 'tk' ? m[1] + ' gezek' : m[1] + ' kez') },
    { re: /^(\d+)\s*sektör$/i,    fn: (m, l) => l === 'ru' ? m[1] + ' отрасл.' : (l === 'tk' ? m[1] + ' pudak' : m[1] + ' sektör') },
    { re: /^(\d+)\s*şehir$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' город.' : (l === 'tk' ? m[1] + ' şäher' : m[1] + ' şehir') },
    { re: /^(\d+)\s*yorum$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' отзыв.' : (l === 'tk' ? m[1] + ' teswir' : m[1] + ' yorum') },
    { re: /^(\d+)\s*işlem$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' опер.' : (l === 'tk' ? m[1] + ' amal' : m[1] + ' işlem') },
    { re: /^(\d+)\s*talep$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' обращ.' : (l === 'tk' ? m[1] + ' ýüzlenme' : m[1] + ' talep') },

    // "Örn: ..." / "Örn. ..." yer tutucu öneki (içeriği de çevirir)
    { re: /^Örn[:.]\s*(.+)$/i, fn: (m, l, tr) => {
      const inner = tr(m[1], l);
      return l === 'ru' ? 'Напр., ' + inner : (l === 'tk' ? 'Mysal üçin: ' + inner : 'Örn. ' + inner);
    }},

    // Yüzde önde/arkada (Rusça'da "15%", TR/TK'da "%15")
    { re: /^%(\d+(?:[.,]\d+)?)$/, fn: (m, l) => l === 'ru' ? m[1] + '%' : '%' + m[1] }
  ]);

  // Gün adları (kısa ve tam)
  registerDict({
    'Bugün': { tr: 'Bugün', ru: 'Сегодня', tk: 'Şu gün' },
    'Dün':   { tr: 'Dün',   ru: 'Вчера',   tk: 'Düýn' },
    'Pzt':   { tr: 'Pzt',   ru: 'Пн',      tk: 'Du' },
    'Sal':   { tr: 'Sal',   ru: 'Вт',      tk: 'Si' },
    'Çar':   { tr: 'Çar',   ru: 'Ср',      tk: 'Ça' },
    'Per':   { tr: 'Per',   ru: 'Чт',      tk: 'Pe' },
    'Cum':   { tr: 'Cum',   ru: 'Пт',      tk: 'An' },
    'Cmt':   { tr: 'Cmt',   ru: 'Сб',      tk: 'Şe' },
    'Paz':   { tr: 'Paz',   ru: 'Вс',      tk: 'Ýe' },
    'Pazartesi': { tr: 'Pazartesi', ru: 'Понедельник', tk: 'Duşenbe' },
    'Salı':      { tr: 'Salı',      ru: 'Вторник',     tk: 'Sişenbe' },
    'Çarşamba':  { tr: 'Çarşamba',  ru: 'Среда',       tk: 'Çarşenbe' },
    'Perşembe':  { tr: 'Perşembe',  ru: 'Четверг',     tk: 'Penşenbe' },
    'Cuma':      { tr: 'Cuma',      ru: 'Пятница',     tk: 'Anna' },
    'Cumartesi': { tr: 'Cumartesi', ru: 'Суббота',     tk: 'Şenbe' },
    'Pazar':     { tr: 'Pazar',     ru: 'Воскресенье', tk: 'Ýekşenbe' }
  });

  global.SARGA_I18N = {
    getLang,
    registerKeys,
    registerDict,
    registerPatterns,
    key: getKey,
    t: translateString,
    html: translateHtml,
    tree: translateTree,
    applyAll,
    applyPageTitle,
    formatMoney,
    formatDate,
    auditUntranslated
  };
})(window);
