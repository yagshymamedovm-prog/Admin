/* Sarga Merkez — Kurumsal Çok Dilli Sözlük ve Çeviri Motoru (TR / RU / TK) — Tam Sürüm */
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

  const DICT = Object.create(null);
  const KEY_DICT = Object.create(null);
  const PATTERNS = [];

  const ORIG_TEXT = new WeakMap();
  const LAST_TEXT = new WeakMap();
  const ORIG_ATTR = new WeakMap();
  const LAST_ATTR = new WeakMap();

  const SKIP_TEXT_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'TEXTAREA', 'NOSCRIPT', 'SVG']);
  const SKIP_ATTR_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG']);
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

    const ex = lookupExact(s, lang);
    if (ex !== null) return ex;

    const dec = s.match(/^([+✓★↺←→−-]\s*)?(.*?)(\s*(?:\*|:|\.\.\.|…|→|←|▾|✓|!))$/);
    if (dec && (dec[1] || dec[3]) && dec[2]) {
      const inner = lookupExact(dec[2], lang);
      if (inner !== null) return (dec[1] || '') + inner + (dec[3] || '');
    }

    const par = s.match(/^(.*?)\s+\(([^()]+)\)$/);
    if (par && par[1]) {
      const left = lookupExact(par[1], lang);
      const right = translateAtom(par[2], lang);
      if (left !== null || right !== par[2]) {
        return (left !== null ? left : par[1]) + ' (' + right + ')';
      }
    }

    for (let i = 0; i < PATTERNS.length; i++) {
      const p = PATTERNS[i];
      const m = s.match(p.re);
      if (m) {
        const res = p.fn(m, lang, translateString);
        if (typeof res === 'string' && res !== s) return res;
      }
    }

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

    const whole = translateAtom(core, lang);
    if (whole !== core) return lead + whole + trail;

    const sepRe = /(\s+(?:·|•|\||—|–|→)\s+)/;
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
    if (!el || el.nodeType !== 1 || SKIP_ATTR_TAGS.has(el.tagName)) return;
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
            if (SKIP_ATTR_TAGS.has(node.tagName)) return NodeFilter.FILTER_REJECT;
            return NodeFilter.FILTER_ACCEPT;
          }
          const p = node.parentElement;
          if (!p || SKIP_TEXT_TAGS.has(p.tagName)) return NodeFilter.FILTER_REJECT;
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
        if (p && !SKIP_TEXT_TAGS.has(p.tagName)) translateTextNode(node, lang);
      } else if (node.nodeType === 1 && !SKIP_ATTR_TAGS.has(node.tagName)) {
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
        if (m.type === 'childList') m.addedNodes.forEach(n => pendingNodes.add(n));
        else if (m.type === 'characterData' || m.type === 'attributes') pendingNodes.add(m.target);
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

  /* =========================================================================
   * FAZ 2: ÇEKİRDEK İSKELET, MENÜLER, ROLLER, DURUMLAR, SEKTÖRLER, MODÜLLER
   * ========================================================================= */
  registerKeys({
    overview:  { tr: 'Genel Bakış',          ru: 'Обзор',                     tk: 'Umumy syn' },
    orders:    { tr: 'Sevkiyat ve Siparişler', ru: 'Диспетчеризация и заказы', tk: 'Ugratma we sargytlar' },
    stores:    { tr: 'İşletmeler ve Onay',   ru: 'Предприятия и проверка',    tk: 'Kärhanalar we tassyklama' },
    customers: { tr: 'Müşteriler ve Yorumlar', ru: 'Клиенты и отзывы',        tk: 'Müşderiler we teswirler' },
    fleet:     { tr: 'Filo ve Kuryeler',     ru: 'Курьерская служба',         tk: 'Kurýer gullugy' },
    finance:   { tr: 'Finans ve Mutabakat',  ru: 'Финансы и взаиморасчёты',   tk: 'Maliýe we hasaplaşyklar' },
    marketing: { tr: 'Kampanyalar ve Kuponlar', ru: 'Акции и купоны',         tk: 'Aksiýalar we kuponlar' },
    cms:       { tr: 'Vitrin Yönetimi',      ru: 'Управление витриной',       tk: 'Witrina dolandyryşy' },
    bi:        { tr: 'İş Analitiği',         ru: 'Деловая аналитика',         tk: 'Iş analitikasy' },
    ops:       { tr: 'Operasyon ve Yönetim', ru: 'Операции и управление',     tk: 'Operasiýa we dolandyryş' },
    lock:      { tr: 'Ekranı Kilitle',       ru: 'Заблокировать экран',       tk: 'Ekrany gulplamak' },
    out:       { tr: 'Oturumu Kapat',        ru: 'Выйти из системы',          tk: 'Ulgamdan çykmak' },
    allCities: { tr: 'Tüm Şehirler',         ru: 'Все города',                tk: 'Ähli şäherler' },
    addCity:   { tr: 'Yeni Şehir',           ru: 'Новый город',               tk: 'Täze şäher' },
    sandboxOn: {
      tr: 'TEST ORTAMI ETKİN — Yapılan değişiklikler canlı sistemlere yansıtılmaz.',
      ru: 'ТЕСТОВАЯ СРЕДА АКТИВНА — Внесённые изменения не применяются в рабочей системе.',
      tk: 'SYNAG GURŞAWY IŞJEŇ — Girizilen üýtgeşmeler işjeň ulgamlara geçirilmeýär.'
    }
  });

  registerDict({
    // Marka, Sol Menü Grupları ve Kısa Başlıklar
    'Sarga HQ':              { tr: 'Sarga Merkez',          ru: 'Sarga Центр',              tk: 'Sarga Merkez' },
    'Merkez Yönetici':       { tr: 'Merkez Yönetici',       ru: 'Главный администратор',    tk: 'Merkezi dolandyryjy' },
    'Operasyon':             { tr: 'Operasyon',             ru: 'Операции',                 tk: 'Operasiýa' },
    'Ticaret & Vitrin':      { tr: 'Ticaret ve Vitrin',     ru: 'Торговля и витрина',       tk: 'Söwda we witrina' },
    'Analiz & Sistem':       { tr: 'Analiz ve Sistem',      ru: 'Аналитика и система',      tk: 'Analitika we ulgam' },
    'Genel Bakış':           { tr: 'Genel Bakış',           ru: 'Обзор',                    tk: 'Umumy syn' },
    'Siparişler':            { tr: 'Siparişler',            ru: 'Заказы',                   tk: 'Sargytlar' },
    'Dispatch & Sipariş':    { tr: 'Sevkiyat ve Siparişler', ru: 'Диспетчеризация и заказы', tk: 'Ugratma we sargytlar' },
    'Dükkanlar':             { tr: 'İşletmeler',            ru: 'Предприятия',              tk: 'Dükanlar' },
    'Dükkan & Onay':         { tr: 'İşletmeler ve Onay',    ru: 'Предприятия и проверка',   tk: 'Dükanlar we tassyklama' },
    'Müşteriler':            { tr: 'Müşteriler',            ru: 'Клиенты',                  tk: 'Müşderiler' },
    'Müşteri & Yorum':       { tr: 'Müşteriler ve Yorumlar', ru: 'Клиенты и отзывы',        tk: 'Müşderiler we teswirler' },
    'Filo':                  { tr: 'Filo',                  ru: 'Курьерская служба',        tk: 'Kurýer gullugy' },
    'Filo & Kurye':          { tr: 'Filo ve Kuryeler',      ru: 'Курьерская служба',        tk: 'Kurýer gullugy' },
    'Finans':                { tr: 'Finans',                ru: 'Финансы',                  tk: 'Maliýe' },
    'Finans & Hakediş':      { tr: 'Finans ve Mutabakat',   ru: 'Финансы и взаиморасчёты',  tk: 'Maliýe we hasaplaşyklar' },
    'Kampanyalar':           { tr: 'Kampanyalar',           ru: 'Акции и купоны',           tk: 'Aksiýalar we kuponlar' },
    'Kampanya & Kupon':      { tr: 'Kampanyalar ve Kuponlar', ru: 'Акции и купоны',         tk: 'Aksiýalar we kuponlar' },
    'Vitrin CMS':            { tr: 'Vitrin Yönetimi',       ru: 'Управление витриной',      tk: 'Witrina dolandyryşy' },
    'Analitik':              { tr: 'İş Analitiği',          ru: 'Деловая аналитика',        tk: 'Iş analitikasy' },
    'İş Zekâsı':             { tr: 'İş Analitiği',          ru: 'Деловая аналитика',        tk: 'Iş analitikasy' },
    'Operasyon & Hukuk':     { tr: 'Operasyon ve Yönetim',  ru: 'Операции и управление',    tk: 'Operasiýa we dolandyryş' },
    'Menüyü Genişlet':       { tr: 'Menüyü Genişlet',       ru: 'Развернуть меню',          tk: 'Menýuny giňeltmek' },
    'Menüyü Daralt':         { tr: 'Menüyü Daralt',         ru: 'Свернуть меню',            tk: 'Menýuny ýygmak' },

    // Üst Çubuk, Bildirimler ve Hızlı Arama
    'Tüm Şehirler':          { tr: 'Tüm Şehirler',          ru: 'Все города',               tk: 'Ähli şäherler' },
    'Hızlı ara...':          { tr: 'Hızlı arama...',        ru: 'Быстрый поиск...',         tk: 'Çalt gözleg...' },
    'Hızlı Arama & Komut':   { tr: 'Hızlı Arama ve Komutlar', ru: 'Быстрый поиск и команды', tk: 'Çalt gözleg we buýruklar' },
    'Bildirimler & Alarmlar':{ tr: 'Bildirimler ve Uyarılar', ru: 'Уведомления и предупреждения', tk: 'Bildirişler we duýduryşlar' },
    'Alarmlar & Onaylar':    { tr: 'Uyarılar ve Onaylar',   ru: 'Предупреждения и проверки', tk: 'Duýduryşlar we tassyklamalar' },
    'SLA 40+ dk Geciken Sipariş': { tr: '40 Dakikayı Aşan Gecikmiş Sipariş', ru: 'Заказы с задержкой свыше 40 мин.', tk: '40 minutdan gijigen sargytlar' },
    'Radar & Telemetri Alarmı':   { tr: 'Sistem ve Hata Uyarısı', ru: 'Системное предупреждение', tk: 'Ulgam we näsazlyk duýduryşy' },
    'Bekleyen Dükkan / Ürün Onayı': { tr: 'Onay Bekleyen İşletme / Ürün', ru: 'Ожидающие проверки предприятия и товары', tk: 'Tassyklama garaşýan dükan / haryt' },
    'Dükkan Özel Kurye Onayı': { tr: 'İşletme Özel Kurye Onayı', ru: 'Проверка собственных курьеров', tk: 'Dükanyň ýörite kurýer tassyklamasy' },
    'Acil bildirim veya bekleyen onay yok.': { tr: 'Acil bildirim veya bekleyen onay bulunmamaktadır.', ru: 'Срочных уведомлений и ожидающих проверок нет.', tk: 'Gyssagly bildiriş ýa-da garaşýan tassyklama ýok.' },
    'Hızlı Kontrol':         { tr: 'Hızlı Denetim',         ru: 'Быстрые настройки',        tk: 'Çalt sazlamalar' },
    'Görünüm & Dil':         { tr: 'Görünüm ve Dil',        ru: 'Оформление и язык',        tk: 'Görnüş we dil' },
    'Açık Temaya Geç':       { tr: 'Açık Temaya Geç',       ru: 'Светлая тема',             tk: 'Ýagty tema geçmek' },
    'Koyu Temaya Geç':       { tr: 'Koyu Temaya Geç',       ru: 'Тёмная тема',              tk: 'Garaňky tema geçmek' },
    'Verileri Yenile':       { tr: 'Verileri Yenile',       ru: 'Обновить данные',          tk: 'Maglumatlary täzelemek' },
    'Hafif Veri Modu':       { tr: 'Düşük Veri Modu',       ru: 'Экономия трафика',         tk: 'Az maglumat tertibi' },
    'Şehir Kontrolü':        { tr: 'Şehir Yönetimi',        ru: 'Управление городами',      tk: 'Şäher dolandyryşy' },
    'Yeni Şehir':            { tr: 'Yeni Şehir',            ru: 'Новый город',              tk: 'Täze şäher' },
    'Canlıya Dön':           { tr: 'Çalışma Moduna Dön',    ru: 'Вернуться в рабочий режим', tk: 'Işjeň tertibe gaýtmak' },
    'Ekran':                 { tr: 'Bölüm',                 ru: 'Раздел',                   tk: 'Bölüm' },
    'Sipariş':               { tr: 'Sipariş',               ru: 'Заказ',                    tk: 'Sargyt' },
    'Röntgen 360°':          { tr: 'Kapsamlı İnceleme',     ru: 'Полный обзор',             tk: 'Doly syn' },
    'Röntgen 360° İncele':   { tr: 'Kapsamlı İnceleme',     ru: 'Полный обзор',             tk: 'Doly syn' },
    'Röntgen':               { tr: 'İnceleme',              ru: 'Обзор',                    tk: 'Syn' },
    'Eşleşen ekran, dükkan veya sipariş bulunamadı.': { tr: 'Eşleşen bölüm, işletme veya sipariş bulunamadı.', ru: 'Подходящие разделы, предприятия или заказы не найдены.', tk: 'Gabat gelýän bölüm, dükan ýa-da sargyt tapylmady.' },
    'Ekran, ayar, dükkan adı veya sipariş kodu yazın (ör. tatil, komisyon, kurye)...': {
      tr: 'Bölüm, ayar, işletme adı veya sipariş kodu yazın (örn. tatil, komisyon, kurye)...',
      ru: 'Введите раздел, настройку, название предприятия или номер заказа (напр., комиссия, курьер)...',
      tk: 'Bölüm, sazlama, dükan ady ýa-da sargyt belgisini ýazyň (mysal üçin: komissiýa, kurýer)...'
    },

    // Roller
    'Süper Admin':           { tr: 'Üst Yönetici',          ru: 'Главный администратор',    tk: 'Baş dolandyryjy' },
    'Operasyon / Dispatch':  { tr: 'Operasyon ve Sevkiyat', ru: 'Операции и диспетчеризация', tk: 'Operasiýa we ugratma' },
    'Muhasebe':              { tr: 'Muhasebe',              ru: 'Бухгалтерия',              tk: 'Buhgalteriýa' },
    'Müşteri Destek':        { tr: 'Müşteri Hizmetleri',    ru: 'Служба поддержки',         tk: 'Müşderi goldawy' },
    'Şehir Yöneticisi':      { tr: 'Şehir Yöneticisi',      ru: 'Руководитель по городу',   tk: 'Şäher dolandyryjysy' },

    // Ortak Durumlar ve Butonlar
    'Tümü':                  { tr: 'Tümü',                  ru: 'Все',                      tk: 'Ählisi' },
    'Yeni':                  { tr: 'Yeni',                  ru: 'Новый',                    tk: 'Täze' },
    'Onaylandı':             { tr: 'Onaylandı',             ru: 'Подтверждён',              tk: 'Tassyklandy' },
    'Hazırlanıyor':          { tr: 'Hazırlanıyor',          ru: 'Готовится',                tk: 'Taýýarlanýar' },
    'Yolda':                 { tr: 'Yolda',                 ru: 'В пути',                   tk: 'Ýolda' },
    'Teslim':                { tr: 'Teslim Edildi',         ru: 'Доставлен',                tk: 'Gowşuryldy' },
    'İptal':                 { tr: 'İptal',                 ru: 'Отменён',                  tk: 'Ýatyryldy' },
    'Açık':                  { tr: 'Açık',                  ru: 'Открыто',                  tk: 'Açyk' },
    'Kapalı':                { tr: 'Kapalı',                ru: 'Закрыто',                  tk: 'Ýapyk' },
    'Aktif':                 { tr: 'Etkin',                 ru: 'Активно',                  tk: 'Işjeň' },
    'Pasif':                 { tr: 'Devre Dışı',            ru: 'Неактивно',                tk: 'Işjeň däl' },
    'Askıda':                { tr: 'Askıya Alındı',         ru: 'Приостановлено',           tk: 'Wagtlaýyn togtadyldy' },
    'Bekliyor':              { tr: 'Beklemede',             ru: 'Ожидает',                  tk: 'Garaşýar' },
    'Bekleyen':              { tr: 'Bekleyen',              ru: 'Ожидающие',                tk: 'Garaşýanlar' },
    'Onaylı':                { tr: 'Onaylı',                ru: 'Подтверждено',             tk: 'Tassyklanan' },
    'Onay Bekliyor':         { tr: 'Onay Bekliyor',         ru: 'Ожидает проверки',         tk: 'Tassyklama garaşýar' },
    'Reddedildi':            { tr: 'Reddedildi',            ru: 'Отклонено',                tk: 'Ret edildi' },
    'Ödendi':                { tr: 'Ödendi',                ru: 'Оплачено',                 tk: 'Tölendi' },
    'Ödenen':                { tr: 'Ödenen',                ru: 'Оплаченные',               tk: 'Tölenenler' },
    'Çözüldü':               { tr: 'Çözümlendi',            ru: 'Решено',                   tk: 'Çözüldi' },
    'Çözülen':               { tr: 'Çözümlenen',            ru: 'Решённые',                 tk: 'Çözülenler' },
    'Kilitli':               { tr: 'Kilitli',               ru: 'Заблокировано',            tk: 'Gulply' },
    'Salt Okunur':           { tr: 'Salt Okunur',           ru: 'Только чтение',            tk: 'Diňe okamak üçin' },
    'Yayında':               { tr: 'Yayında',               ru: 'Опубликовано',             tk: 'Ýaýlymda' },
    'Planlı':                { tr: 'Planlandı',             ru: 'Запланировано',            tk: 'Meýilleşdirilen' },
    'Süresi Doldu':          { tr: 'Süresi Doldu',          ru: 'Срок истёк',               tk: 'Möhleti gutardy' },
    'Gizli':                 { tr: 'Gizli',                 ru: 'Скрыто',                   tk: 'Gizlin' },
    'Görünür':               { tr: 'Görünür',               ru: 'Отображается',             tk: 'Görünýär' },
    'Durdu':                 { tr: 'Durduruldu',            ru: 'Приостановлено',           tk: 'Duruzylan' },
    'Normal':                { tr: 'Normal',                ru: 'Обычный',                  tk: 'Adaty' },
    'Engelli':               { tr: 'Engellendi',            ru: 'Заблокировано',            tk: 'Petiklenen' },
    'Korumalı':              { tr: 'Korumalı',              ru: 'Защищено',                 tk: 'Goralan' },
    'Temiz':                 { tr: 'Sorunsuz',              ru: 'Нарушений нет',            tk: 'Näsazlyk ýok' },
    'Canlı':                 { tr: 'Etkin',                 ru: 'В сети',                   tk: 'Işjeň' },
    'Kaydet':                { tr: 'Kaydet',                ru: 'Сохранить',                tk: 'Ýatda saklamak' },
    'İptal Et':              { tr: 'İptal Et',              ru: 'Отменить',                 tk: 'Ýatyrmak' },
    'Vazgeç':                { tr: 'Vazgeç',                ru: 'Отмена',                   tk: 'Ýatyrmak' },
    'Kapat':                 { tr: 'Kapat',                 ru: 'Закрыть',                  tk: 'Ýapmak' },
    'Ekle':                  { tr: 'Ekle',                  ru: 'Добавить',                 tk: 'Goşmak' },
    'Sil':                   { tr: 'Sil',                   ru: 'Удалить',                  tk: 'Pozmak' },
    'Kalıcı Olarak Sil':     { tr: 'Kalıcı Olarak Sil',     ru: 'Удалить безвозвратно',     tk: 'Hemişelik pozmak' },
    'Düzenle':               { tr: 'Düzenle',               ru: 'Изменить',                 tk: 'Üýtgetmek' },
    'Oluştur':               { tr: 'Oluştur',               ru: 'Создать',                  tk: 'Döretmek' },
    'Onayla':                { tr: 'Onayla',                ru: 'Подтвердить',              tk: 'Tassyklamak' },
    'Reddet':                { tr: 'Reddet',                ru: 'Отклонить',                tk: 'Ret etmek' },
    'Sıfırla':               { tr: 'Sıfırla',               ru: 'Сбросить',                 tk: 'Başlangyja gaýtarmak' },
    'Temizle':               { tr: 'Temizle',               ru: 'Очистить',                 tk: 'Arassalamak' },
    'Kaldır':                { tr: 'Kaldır',                ru: 'Удалить',                  tk: 'Aýyrmak' },
    'Gönder':                { tr: 'Gönder',                ru: 'Отправить',                tk: 'Ugratmak' },
    'Yayınla':               { tr: 'Yayınla',               ru: 'Опубликовать',             tk: 'Ýaýlyma goýbermek' },
    'Detay':                 { tr: 'Ayrıntılar',            ru: 'Подробнее',                tk: 'Jikme-jik' },
    'İncele':                { tr: 'İncele',                ru: 'Просмотреть',              tk: 'Gözden geçirmek' },
    'Ara':                   { tr: 'Ara',                   ru: 'Позвонить',                tk: 'Jaň etmek' },
    'Aç':                    { tr: 'Aç',                    ru: 'Открыть',                  tk: 'Açmak' },
    'Yönet':                 { tr: 'Yönet',                 ru: 'Управление',               tk: 'Dolandyrmak' },
    'İşlem':                 { tr: 'İşlem',                 ru: 'Действие',                 tk: 'Amal' },
    'İşlemler':              { tr: 'İşlemler',              ru: 'Действия',                 tk: 'Amallar' },
    'Durum':                 { tr: 'Durum',                 ru: 'Статус',                   tk: 'Ýagdaýy' },
    'Tarih':                 { tr: 'Tarih',                 ru: 'Дата',                     tk: 'Sene' },
    'Dışa Aktar':            { tr: 'Dışa Aktar',            ru: 'Экспорт',                  tk: 'Eksport' },
    'Veri yok.':             { tr: 'Veri bulunmamaktadır.', ru: 'Данные отсутствуют.',      tk: 'Maglumat ýok.' },
    'Kayıt yok.':            { tr: 'Kayıt bulunmamaktadır.', ru: 'Записи отсутствуют.',     tk: 'Ýazgy ýok.' },
    'Geri Al':               { tr: 'Geri Al',               ru: 'Отменить действие',        tk: 'Yza gaýtarmak' },
    'Önceki':                { tr: 'Önceki',                ru: 'Назад',                    tk: 'Öňki' },
    'Sonraki':               { tr: 'Sonraki',               ru: 'Далее',                    tk: 'Indiki' },
    'Kopyala':               { tr: 'Kopyala',               ru: 'Копировать',               tk: 'Göçürmek' },
    'Yenile':                { tr: 'Yenile',                ru: 'Обновить',                 tk: 'Täzelemek' },

    // Sektörler, Araçlar, Ödeme & Döngü
    'Restoran / Yemek':      { tr: 'Restoran ve Yemek',     ru: 'Рестораны и питание',      tk: 'Restoranlar we iýmit' },
    'Fırın / Pastane':       { tr: 'Fırın ve Pastane',      ru: 'Пекарни и кондитерские',   tk: 'Çörek we süýjülik' },
    'Market / Gıda':         { tr: 'Market ve Gıda',        ru: 'Продукты и супермаркеты',  tk: 'Market we azyk' },
    'Nalbur / Yapı Market':  { tr: 'Yapı ve Hırdavat',      ru: 'Стройматериалы и хозтовары', tk: 'Gurluşyk we hojalyk' },
    'Çiçekçi / Hediye':      { tr: 'Çiçek ve Hediye',       ru: 'Цветы и подарки',          tk: 'Gül we sowgat' },
    'Restoran':              { tr: 'Restoran',              ru: 'Ресторан',                 tk: 'Restoran' },
    'Fırın':                 { tr: 'Fırın',                 ru: 'Пекарня',                  tk: 'Çörekhana' },
    'Market':                { tr: 'Market',                ru: 'Магазин',                  tk: 'Market' },
    'Nalbur':                { tr: 'Yapı Market',           ru: 'Хозтовары',                tk: 'Gurluşyk' },
    'Çiçek':                 { tr: 'Çiçek',                 ru: 'Цветы',                    tk: 'Gül' },
    'Çiçekçi':               { tr: 'Çiçekçi',               ru: 'Цветы',                    tk: 'Gül dükany' },
    'Yemek':                 { tr: 'Yemek',                 ru: 'Еда',                      tk: 'Tagamlar' },
    'İçecek':                { tr: 'İçecek',                ru: 'Напитки',                  tk: 'Içgiler' },
    'Genel':                 { tr: 'Genel',                 ru: 'Общее',                    tk: 'Umumy' },
    'Motor':                 { tr: 'Motosiklet',            ru: 'Мотоцикл',                 tk: 'Motosikl' },
    'Araba':                 { tr: 'Otomobil',              ru: 'Автомобиль',               tk: 'Awtoulag' },
    'Bisiklet':              { tr: 'Bisiklet',              ru: 'Велосипед',                tk: 'Welosiped' },
    'Yaya':                  { tr: 'Yaya',                  ru: 'Пеший',                    tk: 'Pyýada' },
    'Nakit':                 { tr: 'Nakit',                 ru: 'Наличные',                 tk: 'Nagt' },
    'Kart':                  { tr: 'Kart',                  ru: 'Карта',                    tk: 'Kart' },
    'Günlük':                { tr: 'Günlük',                ru: 'Ежедневно',                tk: 'Gündelik' },
    'Haftalık':              { tr: 'Haftalık',              ru: 'Еженедельно',              tk: 'Hepdelik' },
    '15 Günlük':             { tr: '15 Günlük',             ru: 'Раз в 15 дней',            tk: '15 günlik' },
    'Sarga Kurye':           { tr: 'Sarga Kuryesi',         ru: 'Курьер Sarga',             tk: 'Sarga kurýeri' },
    'Dükkan Kuryesi':        { tr: 'İşletme Kuryesi',       ru: 'Курьер предприятия',       tk: 'Dükanyň kurýeri' },
    'Gel-Al / Masa':         { tr: 'Gel-Al / Masa',         ru: 'Самовывоз / В зале',       tk: 'Özüň alyp gitmek / Stol' },
    'Dükkan':                { tr: 'İşletme',               ru: 'Предприятие',              tk: 'Dükan' },
    'Kurye':                 { tr: 'Kurye',                 ru: 'Курьер',                   tk: 'Kurýer' },
    'Müşteri':               { tr: 'Müşteri',               ru: 'Клиент',                   tk: 'Müşderi' },
    'Admin':                 { tr: 'Yönetici',              ru: 'Администратор',            tk: 'Dolandyryjy' },

    // Modül İzinleri (18 Modül)
    'Adetli Stok Takibi':         { tr: 'Adet Bazlı Stok Takibi',      ru: 'Количественный учёт остатков',    tk: 'San boýunça galyndy hasaby' },
    'SKT (Son Kullanma Tarihi)':  { tr: 'Son Kullanma Tarihi Takibi',  ru: 'Контроль сроков годности',        tk: 'Ýaramlylyk möhletine gözegçilik' },
    'Tartı & Gramaj (Kasa)':      { tr: 'Tartı ve Gramaj Hesabı',      ru: 'Весовой товар и граммовка',       tk: 'Agram we ölçeg hasaby' },
    'Mutfak Fişi & İstasyon':     { tr: 'Mutfak Fişi ve İstasyon',     ru: 'Кухонный чек и станции',          tk: 'Aşhana çegi we bölümler' },
    'Masa Siparişi Akışı':        { tr: 'Masa Siparişi Yönetimi',      ru: 'Обслуживание столиков',           tk: 'Stol sargytlaryny dolandyrmak' },
    'Kasa Servis Ücreti (%)':     { tr: 'Kasa Hizmet Bedeli (%)',      ru: 'Сервисный сбор (%)',              tk: 'Hyzmat tölegi (%)' },
    'Toptan Fiyat':               { tr: 'Toptan Satış Fiyatı',         ru: 'Оптовые цены',                    tk: 'Lomaý bahalar' },
    'Adede Göre Kademeli Fiyat':  { tr: 'Miktara Göre Kademeli Fiyat', ru: 'Ступенчатые цены по количеству',  tk: 'Sana görä basgançakly baha' },
    'Abonelik Siparişleri':       { tr: 'Düzenli Abonelik Siparişleri', ru: 'Заказы по подписке',             tk: 'Abuna sargytlary' },
    'Ön Siparişler':              { tr: 'Ön Siparişler',               ru: 'Предварительные заказы',          tk: 'Öňünden sargytlar' },
    'Teslimat Slotu':             { tr: 'Teslimat Zaman Dilimi',       ru: 'Временные интервалы доставки',    tk: 'Eltip bermek wagt aralygy' },
    'Belirli Saat İndirimi':      { tr: 'Saatlik İndirim Kampanyası',  ru: 'Скидки в определённые часы',      tk: 'Belli sagatlardaky arzanladyş' },
    'Alerjen / Diyet Etiketi':    { tr: 'Alerjen ve Beslenme Etiketi', ru: 'Маркировка аллергенов и диет',    tk: 'Allergen we berhiz belligi' },
    'Fire / Hasar Sekmesi':       { tr: 'Fire ve Hasar Kaydı',         ru: 'Учёт списаний и потерь',          tk: 'Ýitgi we zaýa hasaby' },
    'Özel Gün Paketi':            { tr: 'Özel Gün Paketlemesi',        ru: 'Праздничная упаковка',            tk: 'Baýramçylyk gaplamasy' },
    'Ürün Soruları (Soru-Cevap)': { tr: 'Ürün Soruları ve Yanıtları',  ru: 'Вопросы и ответы по товарам',     tk: 'Haryt barada sorag-jogap' },
    'Ağır Yük / Araçlı Kurye':    { tr: 'Ağır Yük ve Araçlı Teslimat', ru: 'Тяжёлый груз / доставка авто',    tk: 'Agyr ýük / awtoulagly eltip bermek' },
    'Alıcı & Hediye Kart Notu':   { tr: 'Alıcı ve Hediye Kartı Notu',  ru: 'Получатель и текст открытки',     tk: 'Alyjy we sowgat hatynyň ýazgysy' }
  });

  /* =========================================================================
   * FAZ 3: GENEL BAKIŞ, SEVKİYAT VE SİPARİŞLER, FİLO VE KURYELER
   * ========================================================================= */
  registerDict({
    // Genel Bakış
    'Bugünkü Ciro':                  { tr: 'Bugünkü Ciro',                  ru: 'Оборот за сегодня',                 tk: 'Şu günki dolanyşyk' },
    'Aktif Siparişler':              { tr: 'Aktif Siparişler',              ru: 'Активные заказы',                   tk: 'Işjeň sargytlar' },
    'Aktif Kurye & Dükkan':          { tr: 'Aktif Kurye ve İşletme',        ru: 'Активные курьеры и предприятия',    tk: 'Işjeň kurýerler we dükanlar' },
    'Bekleyen İşler':                { tr: 'Bekleyen İşlemler',             ru: 'Ожидающие задачи',                  tk: 'Garaşýan işler' },
    'Dispatch ekranına git':         { tr: 'Sevkiyat ekranına git',         ru: 'Перейти к диспетчеризации',         tk: 'Ugratma bölümine geçmek' },
    'Şu an bekleyen paket yok':      { tr: 'Şu anda bekleyen sipariş yok',  ru: 'Ожидающих заказов нет',             tk: 'Häzirki wagtda garaşýan sargyt ýok' },
    'Filoya git':                    { tr: 'Filo yönetimine git',           ru: 'Перейти к курьерам',                tk: 'Kurýer bölümine geçmek' },
    'Bekleyen onay veya gecikme yok':{ tr: 'Bekleyen onay veya gecikme yok', ru: 'Ожидающих проверок и задержек нет', tk: 'Garaşýan tassyklama ýa-da gijikme ýok' },
    '5 Dakikadır Onaylanmayan Siparişler': { tr: '5 Dakikadır Onaylanmayan Siparişler', ru: 'Заказы без подтверждения более 5 мин.', tk: '5 minutdan bäri tassyklanmadyk sargytlar' },
    'Aranmadı':                      { tr: 'Aranmadı',                      ru: 'Не вызывали',                       tk: 'Jaň edilmedi' },
    'Meşgul':                        { tr: 'Meşgul',                        ru: 'Занято',                            tk: 'Meşgul' },
    'Hazırlıyor':                    { tr: 'Hazırlanıyor',                  ru: 'Готовится',                         tk: 'Taýýarlanýar' },
    'Vitrin Düşür':                  { tr: 'Vitrinden Düşür',               ru: 'Снять с витрины',                   tk: 'Witrinadan aýyrmak' },
    'Askıya Al':                     { tr: 'Askıya Al',                     ru: 'Приостановить',                     tk: 'Wagtlaýyn togtatmak' },
    'Son 7 Gün':                     { tr: 'Son 7 Gün',                     ru: 'Последние 7 дней',                  tk: 'Soňky 7 gün' },
    'En Yoğun Gün':                  { tr: 'En Yoğun Gün',                  ru: 'Наиболее активный день',            tk: 'Iň işjeň gün' },
    'Mahalleler':                    { tr: 'Bölgeler ve Mahalleler',        ru: 'Районы доставки',                   tk: 'Eltip bermek etraplary' },
    'Bölgeleri Yönet':               { tr: 'Bölgeleri Yönet',               ru: 'Управление районами',               tk: 'Etraplary dolandyrmak' },
    'Mahalle':                       { tr: 'Bölge / Mahalle',               ru: 'Район',                             tk: 'Etrap' },
    'Tarife':                        { tr: 'Ücret',                         ru: 'Тариф',                             tk: 'Nyrh' },
    'Destek & Sohbet':               { tr: 'Destek ve İletişim Panosu',     ru: 'Обращения, чат и предложения',      tk: 'Goldaw, söhbet we teklipler' },
    'Açık Talepler':                 { tr: 'Açık Talepler',                 ru: 'Открытые обращения',                tk: 'Açyk ýüzlenmeler' },
    'Canlı Sohbet':                  { tr: 'Anlık Mesajlaşma',              ru: 'Онлайн-чат',                        tk: 'Göni söhbet' },
    'Öneri & Fikir':                 { tr: 'Öneriler ve Görüşler',          ru: 'Предложения и идеи',                tk: 'Teklipler we pikirler' },
    'Tümünü Gör':                    { tr: 'Tümünü Görüntüle',              ru: 'Показать все',                      tk: 'Ählisini görmek' },
    'Sohbeti Aç':                    { tr: 'Sohbeti Aç',                    ru: 'Открыть чат',                       tk: 'Söhbedi açmak' },
    'Hakediş İtirazı':               { tr: 'Mutabakat İtirazı',             ru: 'Спор по выплате',                   tk: 'Hasaplaşyk närazylygy' },
    'Dükkan Desteği':                { tr: 'İşletme Desteği',               ru: 'Поддержка предприятий',             tk: 'Dükan goldawy' },
    'Kurye Bildirimi':               { tr: 'Kurye Bildirimi',               ru: 'Уведомление курьера',               tk: 'Kurýer habarnamasy' },
    'Sistem / Katalog':              { tr: 'Sistem ve Katalog',             ru: 'Система и каталог',                 tk: 'Ulgam we katalog' },
    'Müşteri Talebi':                { tr: 'Müşteri Talebi',                ru: 'Обращение клиента',                 tk: 'Müşderi ýüzlenmesi' },
    'Öneri':                         { tr: 'Öneri',                         ru: 'Предложение',                       tk: 'Teklip' },
    'Şu an aktif veya okunmamış canlı sohbet mesajı yok.': { tr: 'Şu anda okunmamış mesaj bulunmamaktadır.', ru: 'Активных или непрочитанных сообщений в чате нет.', tk: 'Häzirki wagtda okalmadyk söhbet haty ýok.' },
    'Şu an açık destek talebi veya hakediş itirazı yok.':  { tr: 'Şu anda açık destek talebi veya itiraz bulunmamaktadır.', ru: 'Открытых обращений и споров по выплатам нет.', tk: 'Häzirki wagtda açyk goldaw ýüzlenmesi ýa-da närazylyk ýok.' },
    'Henüz gelen öneri veya fikir kaydı yok.':             { tr: 'Henüz iletilen öneri veya görüş bulunmamaktadır.', ru: 'Предложений и отзывов пока не поступало.', tk: 'Häzirlikçe gelen teklip ýa-da pikir ýok.' },

    // Sevkiyat ve Siparişler
    'Canlı Havuz':                   { tr: 'Canlı Sevkiyat Havuzu',         ru: 'Активная очередь',                  tk: 'Işjeň ugratma howzy' },
    'Canlı Harita':                  { tr: 'Canlı Operasyon Haritası',      ru: 'Операционная карта',                tk: 'Göni operasiýa kartasy' },
    'Tüm Siparişler':                { tr: 'Tüm Siparişler',                ru: 'Все заказы',                        tk: 'Ähli sargytlar' },
    'Terk Sepet':                    { tr: 'Tamamlanmayan Sepetler',        ru: 'Брошенные корзины',                 tk: 'Tamamlanmadyk sebetler' },
    'Akıllı Ata':                    { tr: 'Otomatik Ata',                  ru: 'Назначить автоматически',           tk: 'Awto bellemek' },
    '+ Kurtarma Görevi Aç':          { tr: 'Telafi Teslimatı Oluştur',      ru: 'Создать компенсирующую доставку',   tk: 'Öwezini doluş gowşuryşyny döretmek' },
    'Toplu Sipariş İptal Et':        { tr: 'Toplu Sipariş İptali',          ru: 'Массовая отмена заказов',           tk: 'Köpçülikleýin sargyt ýatyrmak' },
    'Açık Havuz Aktif':              { tr: 'Açık Dağıtım Havuzu Etkin',     ru: 'Открытая очередь активна',          tk: 'Açyk paýlaýyş howzy işjeň' },
    'Alınmazsa Otomatik Ata':        { tr: 'Otomatik Atama Süresi',         ru: 'Автоназначение через',              tk: 'Awto bellemek möhleti' },
    'Yedek Atama Kriteri':           { tr: 'Otomatik Atama Ölçütü',         ru: 'Критерий автоназначения',           tk: 'Awto bellemek ölçegi' },
    'Gecikme Uyarı Eşiği':           { tr: 'Gecikme Uyarı Süresi',          ru: 'Порог предупреждения о задержке',   tk: 'Gijikme duýduryş çägi' },
    'Adil':                          { tr: 'Dengeli Dağıtım',               ru: 'Равномерно',                        tk: 'Deňagramly' },
    'En Yakın':                      { tr: 'En Yakın Konum',                ru: 'Ближайший',                         tk: 'Iň ýakyn' },
    'Skor':                          { tr: 'Başarı Puanı',                  ru: 'По рейтингу',                       tk: 'Dereje boýunça' },
    'Canlı Teslimat Akışı':          { tr: 'Anlık Teslimat Akışı',          ru: 'Текущие доставки',                  tk: 'Häzirki gowşuryş akymy' },
    'Bekleyenleri Ata':              { tr: 'Bekleyenleri Ata',              ru: 'Назначить ожидающие',               tk: 'Garaşýanlary bellemek' },
    'Bekleyen paket yok':            { tr: 'Bekleyen gönderi yok',          ru: 'Ожидающих отправлений нет',         tk: 'Garaşýan ugratma ýok' },
    'Müsait Kuryeler':               { tr: 'Uygun Kuryeler',                ru: 'Свободные курьеры',                 tk: 'Elýeterli kurýerler' },
    'Filoyu Yönet':                  { tr: 'Filoyu Yönet',                  ru: 'Управление флотом',                 tk: 'Kurýerleri dolandyrmak' },
    'Dükkan / Adres':                { tr: 'İşletme / Adres',               ru: 'Предприятие / Адрес',               tk: 'Dükan / Salgy' },
    'Süre':                          { tr: 'Süre',                          ru: 'Время',                             tk: 'Wagt' },
    'Havuzda':                       { tr: 'Havuzda',                       ru: 'В очереди',                         tk: 'Howuzda' },
    'Ata':                           { tr: 'Ata',                           ru: 'Назначить',                         tk: 'Bellemek' },
    '+ Ata':                         { tr: '+ Ata',                         ru: '+ Назначить',                       tk: '+ Bellemek' },
    'Şu an aktif teslimat yok. Dükkan siparişi onayladığında paketler otomatik olarak havuza düşer.': {
      tr: 'Şu anda aktif teslimat bulunmamaktadır. İşletme siparişi onayladığında gönderiler otomatik olarak havuza aktarılır.',
      ru: 'Активных доставок нет. После подтверждения заказа предприятием отправление автоматически поступит в очередь.',
      tk: 'Häzirki wagtda işjeň gowşuryş ýok. Dükan sargydy tassyklandan soň ugratmalar awtomatiki howza düşer.'
    },
    'Bu şehirde aktif Sarga kuryesi yok.': { tr: 'Bu şehirde etkin Sarga kuryesi bulunmamaktadır.', ru: 'В этом городе нет активных курьеров Sarga.', tk: 'Bu şäherde işjeň Sarga kurýeri ýok.' },
    'Katmanlar':                     { tr: 'Harita Katmanları',             ru: 'Слои карты',                        tk: 'Karta gatlaklary' },
    'Kurye & Sipariş':               { tr: 'Kurye ve Siparişler',           ru: 'Курьеры и заказы',                  tk: 'Kurýerler we sargytlar' },
    'Bölge Sınırları':               { tr: 'Bölge Sınırları',               ru: 'Границы районов',                   tk: 'Etrap serhetleri' },
    'Analiz & Saha':                 { tr: 'Saha Analizi',                  ru: 'Анализ территории',                 tk: 'Meýdan analitikasy' },
    'Hafif Mod':                     { tr: 'Düşük Veri',                    ru: 'Экономный режим',                   tk: 'Az maglumat' },
    'Tüm Sektörler':                 { tr: 'Tüm Sektörler',                 ru: 'Все отрасли',                       tk: 'Ähli pudaklar' },
    'Talep':                         { tr: 'Talep Yoğunluğu',               ru: 'Спрос',                             tk: 'Isleg' },
    'Ort. Süre':                     { tr: 'Ortalama Süre',                 ru: 'Среднее время',                     tk: 'Ortaça wagt' },
    'Eksik Sektör':                  { tr: 'Eksik Sektörler',               ru: 'Свободные ниши',                    tk: 'Ýetmezçilik edýän pudak' },
    '+ Hotspot':                     { tr: '+ Bekleme Noktası',             ru: '+ Точка ожидания',                  tk: '+ Garaşma nokady' },
    '+ Kapalı Yol':                  { tr: '+ Kapalı Yol',                  ru: '+ Перекрытие дороги',               tk: '+ Ýapyk ýol' },
    'Bölge Sınırlarını Düzenle':     { tr: 'Bölge Sınırlarını Düzenle',     ru: 'Редактировать границы районов',     tk: 'Etrap serhetlerini üýtgetmek' },
    'Açık Dükkan':                   { tr: 'Açık İşletme',                  ru: 'Открытое предприятие',              tk: 'Açyk dükan' },
    'Kapalı Dükkan':                 { tr: 'Kapalı İşletme',                ru: 'Закрытое предприятие',              tk: 'Ýapyk dükan' },
    'Atanmamış Paket':               { tr: 'Atanmamış Gönderi',             ru: 'Неназначенный заказ',               tk: 'Bellenmedik sargyt' },
    'Atama bekleyen sipariş yok.':   { tr: 'Atama bekleyen sipariş bulunmamaktadır.', ru: 'Заказов, ожидающих назначения, нет.', tk: 'Bellenmäge garaşýan sargyt ýok.' },
    'Kod, dükkan, müşteri, telefon, kurye veya adres ara...': {
      tr: 'Sipariş kodu, işletme, müşteri, telefon, kurye veya adres ara...',
      ru: 'Поиск по номеру, предприятию, клиенту, телефону, курьеру или адресу...',
      tk: 'Sargyt belgisi, dükan, müşderi, telefon, kurýer ýa-da salgy boýunça gözleg...'
    },
    '7 Gün':                         { tr: '7 Gün',                         ru: '7 дней',                            tk: '7 gün' },
    '30 Gün':                        { tr: '30 Gün',                        ru: '30 дней',                           tk: '30 gün' },
    'Tüm Dükkanlar':                 { tr: 'Tüm İşletmeler',                ru: 'Все предприятия',                   tk: 'Ähli dükanlar' },
    'Ödeme: Tümü':                   { tr: 'Ödeme: Tümü',                   ru: 'Оплата: все',                       tk: 'Töleg: ählisi' },
    'Teslimat: Tümü':                { tr: 'Teslimat: Tümü',                ru: 'Доставка: все',                     tk: 'Eltip bermek: ählisi' },
    'Tutar / İade':                  { tr: 'Tutar ve İade',                 ru: 'Сумма / Возврат',                   tk: 'Jemi / Gaýtarym' },
    'Kurtarma':                      { tr: 'Telafi',                        ru: 'Компенсация',                       tk: 'Öwezini doluş' },
    'Seçili filtrelerde sipariş bulunamadı.': { tr: 'Seçilen ölçütlere uygun sipariş bulunamadı.', ru: 'По выбранным фильтрам заказы не найдены.', tk: 'Saýlanan süzgüçler boýunça sargyt tapylmady.' },
    'Terk Edilen Sepet':             { tr: 'Tamamlanmayan Sepet',           ru: 'Брошенные корзины',                 tk: 'Tamamlanmadyk sebetler' },
    'Kurtarılabilir Ciro':           { tr: 'Geri Kazanılabilir Ciro',       ru: 'Потенциальный оборот',              tk: 'Gaýtaryp boljak dolanyşyk' },
    'Kupon Gönderilen':              { tr: 'Kupon İletilen',                ru: 'Отправлено купонов',                tk: 'Kupon iberilen' },
    'Siparişe Dönen':                { tr: 'Siparişe Dönüşen',              ru: 'Завершено заказов',                 tk: 'Sargyda öwrülen' },
    'Sepet toplamı':                 { tr: 'Sepet toplamı',                 ru: 'Сумма корзин',                      tk: 'Sebetleriň jemi' },
    'Tek kullanımlık %10':           { tr: 'Tek kullanımlık %10 indirim',   ru: 'Разовая скидка 10%',                tk: 'Bir gezeklik %10 arzanladyş' },
    '24 saat içinde tamamlanan':     { tr: '24 saat içinde tamamlananlar',  ru: 'Оформлено в течение 24 ч.',         tk: '24 sagadyň içinde tamamlanan' },
    'Siparişe Döndü':                { tr: 'Siparişe Dönüştü',              ru: 'Заказ оформлен',                    tk: 'Sargyda öwrüldi' },
    '%10 Kupon & SMS':               { tr: '%10 Kupon ve SMS',              ru: 'Купон 10% и SMS',                   tk: '%10 kupon we SMS' },
    'Kodu Kopyala / SMS':            { tr: 'Kodu Kopyala / SMS',            ru: 'Копировать код / SMS',              tk: 'Kody göçürmek / SMS' },
    'Bu filtrede terk edilmiş sepet kaydı yok.': { tr: 'Bu ölçütte tamamlanmayan sepet kaydı bulunmamaktadır.', ru: 'По данному фильтру брошенных корзин нет.', tk: 'Bu süzgüçde tamamlanmadyk sebet ýazgysy ýok.' },

    // Filo ve Kuryeler
    'Aktif Filo':                    { tr: 'Aktif Filo',                    ru: 'Действующие курьеры',               tk: 'Işjeň kurýerler' },
    'Özel Kuryeler':                 { tr: 'İşletme Kuryeleri',             ru: 'Курьеры предприятий',               tk: 'Dükan kurýerleri' },
    'Bordro':                        { tr: 'Bordro ve Hakediş',             ru: 'Ведомость и расчёты',               tk: 'Aýlyk we hasaplaşyk' },
    'Başvurular':                    { tr: 'Kurye Başvuruları',             ru: 'Заявки курьеров',                   tk: 'Kurýer ýüzlenmeleri' },
    'Bölgeler':                      { tr: 'Teslimat Bölgeleri',            ru: 'Зоны доставки',                     tk: 'Eltip bermek zolaklary' },
    'Kurye Ekle':                    { tr: 'Kurye Ekle',                    ru: 'Добавить курьера',                  tk: 'Kurýer goşmak' },
    'Yeni Başvuru Ekle':             { tr: 'Yeni Başvuru Ekle',             ru: 'Добавить заявку',                   tk: 'Täze ýüzlenme goşmak' },
    'Kilitli · Düzenlemeyi Aç':      { tr: 'Kilitli · Düzenlemeyi Aç',      ru: 'Заблокировано · Разрешить правку',  tk: 'Gulply · Üýtgetmegi açmak' },
    'Düzenleme Açık · Kilitle':      { tr: 'Düzenleme Açık · Kilitle',      ru: 'Правка открыта · Заблокировать',    tk: 'Üýtgetmek açyk · Gulplamak' },
    'Yeni Bölge':                    { tr: 'Yeni Bölge',                    ru: 'Новая зона',                        tk: 'Täze zolak' },
    'Kurye & Belgeler':              { tr: 'Kurye ve Belgeler',             ru: 'Курьер и документы',                tk: 'Kurýer we resminamalar' },
    'Bölge & Cihaz':                 { tr: 'Bölge ve Cihaz',                ru: 'Зона и устройство',                 tk: 'Zolak we enjam' },
    'Bugün / Skor':                  { tr: 'Bugün / Puan',                  ru: 'Сегодня / Рейтинг',                 tk: 'Şu gün / Dereje' },
    'Belge Yok':                     { tr: 'Belge Eksik',                   ru: 'Нет документов',                    tk: 'Resminama ýok' },
    'GPS Aktif':                     { tr: 'Konum Etkin',                   ru: 'GPS активен',                       tk: 'GPS işjeň' },
    'GPS Yok':                       { tr: 'Konum Yok',                     ru: 'Нет GPS',                           tk: 'GPS ýok' },
    'Düzenle & Belgeler':            { tr: 'Düzenle ve Belgeler',           ru: 'Изменить и документы',              tk: 'Üýtgetmek we resminamalar' },
    'Bordro & Teslimatlar':          { tr: 'Bordro ve Teslimatlar',         ru: 'Ведомость и доставки',              tk: 'Hasaplaşyk we gowşuryşlar' },
    'Kuryeyi Ara':                   { tr: 'Kuryeyi Ara',                   ru: 'Позвонить курьеру',                 tk: 'Kurýere jaň etmek' },
    'Bölge Değiştir':                { tr: 'Bölge Değiştir',                ru: 'Сменить район',                     tk: 'Zolagy üýtgetmek' },
    'Aktif Et':                      { tr: 'Etkinleştir',                   ru: 'Активировать',                      tk: 'Işjeňleşdirmek' },
    'Oturumunu Kapat':               { tr: 'Oturumu Sonlandır',             ru: 'Завершить сеанс',                   tk: 'Seansy ýapmak' },
    'Kuryeyi Sil':                   { tr: 'Kuryeyi Sil',                   ru: 'Удалить курьера',                   tk: 'Kurýeri pozmak' },
    'Bu şehirde kayıtlı Sarga kuryesi yok. Sağ üstten ilk kuryeyi ekleyebilirsiniz.': {
      tr: 'Bu şehirde kayıtlı Sarga kuryesi bulunmamaktadır. Sağ üstten yeni kurye ekleyebilirsiniz.',
      ru: 'В этом городе нет зарегистрированных курьеров Sarga. Добавьте первого курьера кнопкой сверху.',
      tk: 'Bu şäherde hasaba alnan Sarga kurýeri ýok. Ýokarky sag düwmeden täze kurýer goşup bilersiňiz.'
    },
    'Bekleyen Özel Kuryeler':        { tr: 'Onay Bekleyen İşletme Kuryeleri', ru: 'Ожидающие проверки курьеры предприятий', tk: 'Tassyklama garaşýan dükan kurýerleri' },
    'Kayıtlı Özel Kuryeler':         { tr: 'Kayıtlı İşletme Kuryeleri',     ru: 'Зарегистрированные курьеры предприятий', tk: 'Hasaba alnan dükan kurýerleri' },
    'Onay bekleyen dükkan özel kuryesi yok.': { tr: 'Onay bekleyen işletme kuryesi bulunmamaktadır.', ru: 'Курьеров предприятий, ожидающих проверки, нет.', tk: 'Tassyklama garaşýan dükan kurýeri ýok.' },
    'Henüz onaylı dükkan özel kuryesi yok.':  { tr: 'Henüz onaylı işletme kuryesi bulunmamaktadır.', ru: 'Подтверждённых курьеров предприятий пока нет.', tk: 'Häzirlikçe tassyklanan dükan kurýeri ýok.' },
    'Bu Ay':                         { tr: 'Bu Ay',                         ru: 'Этот месяц',                        tk: 'Şu aý' },
    'Özel Tarih':                    { tr: 'Özel Tarih',                    ru: 'Произвольный период',               tk: 'Ýörite sene' },
    'Kapatılan':                     { tr: 'Kapatılan',                     ru: 'Закрытые',                          tk: 'Ýapylanlar' },
    'Kuryeye Öde':                   { tr: 'Kuryeye Ödenecek',              ru: 'К выплате курьерам',                tk: 'Kurýerlere tölenmeli' },
    'Kuryeden Al':                   { tr: 'Kuryeden Tahsil Edilecek',      ru: 'К получению от курьеров',           tk: 'Kurýerlerden alynmaly' },
    'Kuryedeki Nakit':               { tr: 'Kuryelerdeki Nakit Teslimat',   ru: 'Наличные у курьеров',               tk: 'Kurýerlerdäki nagt pul' },
    'Kapatılan Kurye':               { tr: 'Kapatılan Kurye Hesabı',        ru: 'Закрыто расчётов',                  tk: 'Ýapylan kurýer hasaby' },
    'Hak edişi elindeki nakdi aşanlar': { tr: 'Hakedişi elindeki nakitten yüksek olanlar', ru: 'Начисления превышают наличные', tk: 'Haky elindäki nagtdan köp bolanlar' },
    'Elindeki nakdi hak edişini aşanlar': { tr: 'Elindeki nakit hakedişinden yüksek olanlar', ru: 'Наличные превышают начисления', tk: 'Elindäki nagt hakyndan köp bolanlar' },
    'Teslimat':                      { tr: 'Teslimat',                      ru: 'Доставки',                          tk: 'Gowşuryşlar' },
    'Kurye Hakkı':                   { tr: 'Kurye Hakedişi',                ru: 'Начислено курьеру',                 tk: 'Kurýeriň haky' },
    'Elindeki Nakit':                { tr: 'Elindeki Nakit',                ru: 'Наличные на руках',                 tk: 'Elindäki nagt' },
    'Avans':                         { tr: 'Avans',                         ru: 'Аванс',                             tk: 'Awans' },
    'Ceza':                          { tr: 'Kesinti',                       ru: 'Удержание',                         tk: 'Tutum' },
    'Net Bakiye':                    { tr: 'Net Bakiye',                    ru: 'Итоговый баланс',                   tk: 'Jemi galyndy' },
    'Sarga Alacağı':                 { tr: 'Sarga Alacağı',                 ru: 'Долг перед Sarga',                  tk: 'Sarga algysy' },
    'Kuryeye Ödenecek':              { tr: 'Kuryeye Ödenecek',              ru: 'К выплате курьеру',                 tk: 'Kurýere tölenmeli' },
    'Tahsil Et':                     { tr: 'Tahsil Et',                     ru: 'Принять оплату',                    tk: 'Alyndy bellemek' },
    'Öde':                           { tr: 'Öde',                           ru: 'Выплатить',                         tk: 'Tölemek' },
    'Kapatıldı':                     { tr: 'Kapatıldı',                     ru: 'Закрыто',                           tk: 'Ýapyldy' },
    'Bu filtrede kurye bulunamadı.': { tr: 'Bu ölçütte kurye bulunamadı.',  ru: 'По выбранному фильтру курьеры не найдены.', tk: 'Bu süzgüçde kurýer tapylmady.' },
    'Ad, telefon veya plaka ara...': { tr: 'Ad, telefon veya plaka ara...', ru: 'Поиск по имени, телефону или номеру авто...', tk: 'Ady, telefony ýa-da ulag belgisi boýunça gözleg...' },
    'Filoda':                        { tr: 'Aktif Filoda',                  ru: 'В штате',                           tk: 'Kurýer düzüminde' },
    'Arşiv / Ret':                   { tr: 'Arşiv ve Reddedilenler',        ru: 'Архив / Отклонённые',               tk: 'Arhiw / Ret edilenler' },
    'Tüm Araçlar':                   { tr: 'Tüm Araç Türleri',              ru: 'Все виды транспорта',               tk: 'Ähli ulag görnüşleri' },
    'Filoda Aktif':                  { tr: 'Filoda Etkin',                  ru: 'Активен в штате',                   tk: 'Düzümde işjeň' },
    'Filoda (Askıda)':               { tr: 'Filoda (Askıda)',               ru: 'В штате (приостановлен)',           tk: 'Düzümde (togtadylan)' },
    'Filodan Silindi':               { tr: 'Filodan Çıkarıldı',             ru: 'Удалён из штата',                   tk: 'Düzümden aýryldy' },
    'Onaya Hazır · 4/4 Belge':       { tr: 'Onaya Hazır · 4/4 Belge',       ru: 'Готов к приёму · 4/4 документов',   tk: 'Tassyklama taýýar · 4/4 resminama' },
    'Sicili Aç':                     { tr: 'Sicili Görüntüle',              ru: 'Открыть карточку',                  tk: 'Şahsy hasaby açmak' },
    'Yeniden Değerlendir':           { tr: 'Yeniden Değerlendir',           ru: 'Рассмотреть повторно',              tk: 'Gaýtadan garamak' },
    'Tekrar Filoya Al':              { tr: 'Yeniden Filoya Al',             ru: 'Вернуть в штат',                    tk: 'Gaýtadan düzüme almak' },
    'Filoya Al':                     { tr: 'Filoya Kabul Et',               ru: 'Принять в штат',                    tk: 'Düzüme kabul etmek' },
    'Başvuruyu Reddet':              { tr: 'Başvuruyu Reddet',              ru: 'Отклонить заявку',                  tk: 'Ýüzlenmäni ret etmek' },
    'Kaydı Sil':                     { tr: 'Kaydı Sil',                     ru: 'Удалить запись',                    tk: 'Ýazgyny pozmak' },
    'Bu filtrede kurye başvurusu bulunmuyor.': { tr: 'Bu ölçütte kurye başvurusu bulunmamaktadır.', ru: 'По данному фильтру заявок нет.', tk: 'Bu süzgüçde kurýer ýüzlenmesi ýok.' },
    'Alan Çiz':                      { tr: 'Alan Çiz',                      ru: 'Начертить зону',                    tk: 'Zolak çyzmak' },
    'Çizimi İptal Et':               { tr: 'Çizimi İptal Et',               ru: 'Отменить рисование',                tk: 'Çyzmagy ýatyrmak' },
    'Dükkanları Göster':             { tr: 'İşletmeleri Göster',            ru: 'Показать предприятия',              tk: 'Dükanlary görkezmek' },
    'Dükkanlar: Açık':               { tr: 'İşletmeler: Görünür',           ru: 'Предприятия: показаны',             tk: 'Dükanlar: görkezilýär' },
    'Alanı Sil':                     { tr: 'Alanı Temizle',                 ru: 'Удалить контур',                    tk: 'Zolagy pozmak' },
    'Sokak':                         { tr: 'Harita',                        ru: 'Схема',                             tk: 'Karta' },
    'Uydu':                          { tr: 'Uydu',                          ru: 'Спутник',                           tk: 'Hemra' },
    'Bölge Seçilmedi':               { tr: 'Bölge Seçilmedi',               ru: 'Зона не выбрана',                   tk: 'Zolak saýlanmady' },
    'Düzenleme Kilidini Aç':         { tr: 'Düzenleme Kilidini Aç',         ru: 'Разблокировать редактирование',     tk: 'Üýtgetme gulpuny açmak' },
    'Yeni Bölge Oluştur':            { tr: 'Yeni Bölge Oluştur',            ru: 'Создать новую зону',                tk: 'Täze zolak döretmek' },
    'Seçimi Kaldır':                 { tr: 'Seçimi Kaldır',                 ru: 'Снять выделение',                   tk: 'Saýlamagy aýyrmak' },
    'Çizilmedi':                     { tr: 'Çizilmedi',                     ru: 'Не очерчено',                       tk: 'Çyzylmadyk' },
    'Dış Bölge Kapalı':              { tr: 'Bölge Dışı Kapalı',             ru: 'Межрайонная доставка закрыта',      tk: 'Daşarky zolak ýapyk' },
    'Mahalle / Bölge Adı':           { tr: 'Bölge / Mahalle Adı',           ru: 'Название района / зоны',            tk: 'Etrap / zolak ady' },
    'Teslimat Ücreti (m.)':          { tr: 'Teslimat Ücreti (m.)',          ru: 'Стоимость доставки (ман.)',         tk: 'Eltip bermek tölegi (m.)' },
    'Minimum Sepet (m.)':            { tr: 'Asgari Sipariş Tutarı (m.)',    ru: 'Минимальный заказ (ман.)',          tk: 'Iň az sargyt möçberi (m.)' },
    'Bölgeler Arası Teslimat':       { tr: 'Bölgeler Arası Teslimat',       ru: 'Межрайонная доставка',              tk: 'Zolaklaryň arasynda eltip bermek' },
    'Bu Bölgeye Dışardan Ek Ücret':  { tr: 'Bölge Dışı Ek Ücret',           ru: 'Доплата за доставку извне',         tk: 'Daşardan gelende goşmaça töleg' },
    'Değişiklikleri Onayla & Kaydet':{ tr: 'Değişiklikleri Onayla ve Kaydet', ru: 'Подтвердить и сохранить изменения', tk: 'Üýtgeşmeleri tassyklamak we saklamak' },
    'Yeni Bölgeyi Onayla & Yayınla': { tr: 'Yeni Bölgeyi Onayla ve Yayınla', ru: 'Подтвердить и опубликовать зону',  tk: 'Täze zolagy tassyklamak we goýbermek' },
    'Kilidi Aç':                     { tr: 'Kilidi Aç',                     ru: 'Разблокировать',                    tk: 'Gulpy açmak' },
    'Salt okunur inceleme modu (kilitli).': { tr: 'Salt okunur inceleme modu etkindir.', ru: 'Режим просмотра (редактирование заблокировано).', tk: 'Diňe okamak tertibi (gulply).' },
    'Bu mahalleye yalnızca kendi içindeki dükkanlar sipariş gönderebilir.': {
      tr: 'Bu bölgeye yalnızca kendi sınırları içindeki işletmeler sipariş gönderebilir.',
      ru: 'В эту зону могут доставлять только предприятия, расположенные внутри неё.',
      tk: 'Bu etraba diňe onuň öz çägindäki dükanlar sargyt ugradyp biler.'
    },

    // Sipariş / Kurye Çekmeceleri ve Örnekler
    'Adres':                         { tr: 'Adres',                         ru: 'Адрес',                             tk: 'Salgy' },
    'Müşteri Notu':                  { tr: 'Müşteri Notu',                  ru: 'Комментарий клиента',               tk: 'Müşderiniň belligi' },
    'Müşteriyi Ara':                 { tr: 'Müşteriyi Ara',                 ru: 'Позвонить клиенту',                 tk: 'Müşderä jaň etmek' },
    'Oluşturuldu':                   { tr: 'Oluşturulma',                   ru: 'Создан',                            tk: 'Döredilen wagty' },
    'Teslim Edildi':                 { tr: 'Teslim Edildi',                 ru: 'Доставлен',                         tk: 'Gowşuryldy' },
    'Son Güncelleme':                { tr: 'Son Güncelleme',                ru: 'Обновлён',                          tk: 'Soňky täzeleniş' },
    'Atanan Kurye':                  { tr: 'Atanan Kurye',                  ru: 'Назначенный курьер',                tk: 'Bellenen kurýer' },
    'Atanmamış':                     { tr: 'Atanmadı',                      ru: 'Не назначен',                       tk: 'Bellenmedik' },
    'Düzenlemeyi Aç':                { tr: 'Düzenlemeyi Aç',                ru: 'Разрешить правку',                  tk: 'Üýtgetmegi açmak' },
    'Düzenleme Açık':                { tr: 'Düzenleme Açık',                ru: 'Правка разрешена',                  tk: 'Üýtgetmek açyk' },
    'Kurye Ata / Değiştir':          { tr: 'Kurye Ata veya Değiştir',       ru: 'Назначить / сменить курьера',       tk: 'Kurýer bellemek / çalyşmak' },
    'İptal Eden':                    { tr: 'İptal Eden Taraf',              ru: 'Инициатор отмены',                  tk: 'Ýatyran tarap' },
    'İptal Nedeni':                  { tr: 'İptal Nedeni',                  ru: 'Причина отмены',                    tk: 'Ýatyrmak sebäbi' },
    'İade & Cüzdan Telafisi':        { tr: 'İade ve Cüzdan Telafisi',       ru: 'Возврат и компенсация на баланс',   tk: 'Gaýtarym we gapjyk öwezi' },
    'İade yok':                      { tr: 'İade yok',                      ru: 'Возвратов нет',                     tk: 'Gaýtarym ýok' },
    'İade Tutarı (m.)':              { tr: 'İade Tutarı (m.)',              ru: 'Сумма возврата (ман.)',             tk: 'Gaýtarym möçberi (m.)' },
    'Sorumluluk (Not)':              { tr: 'Sorumlu Taraf',                 ru: 'Ответственная сторона',             tk: 'Jogapkär tarap' },
    'Belirtilmedi':                  { tr: 'Belirtilmedi',                  ru: 'Не указано',                        tk: 'Görkezilmedi' },
    'Cüzdana Aktar':                 { tr: 'Cüzdana Aktar',                 ru: 'Зачислить на баланс',               tk: 'Gapjyga geçirmek' },
    'İade / Telafi Açıklaması (Opsiyonel)': { tr: 'İade veya Telafi Açıklaması', ru: 'Пояснение к возврату / компенсации', tk: 'Gaýtarym / öwezini doluş düşündirişi' },
    'Toplu Sipariş İptali':          { tr: 'Toplu Sipariş İptali',          ru: 'Массовая отмена заказов',           tk: 'Köpçülikleýin sargyt ýatyrmak' },
    'Etkilenen Dükkan':              { tr: 'İlgili İşletme',                ru: 'Затронутое предприятие',            tk: 'Degişli dükan' },
    'Özür Kuponu Oranı':             { tr: 'Telafi Kuponu Oranı',           ru: 'Размер компенсационного купона',    tk: 'Öwez kuponynyň göterimi' },
    'Kupon Oluşturma':               { tr: 'Kupon Oluşturma',               ru: 'Не создавать купон',                tk: 'Kupon döretmezlik' },
    'Dükkan acil kapandı':           { tr: 'İşletme beklenmedik şekilde kapandı', ru: 'Предприятие экстренно закрылось', tk: 'Dükan gyssagly ýapyldy' },
    'Mutfak / elektrik arızası':     { tr: 'Mutfak veya teknik arıza',      ru: 'Техническая неисправность на кухне', tk: 'Aşhana ýa-da elektrik näsazlygy' },
    'Ürünler tükendi':               { tr: 'Ürünler tükendi',               ru: 'Товары закончились',                tk: 'Harytlar gutardy' },
    'Hava / yol engeli':             { tr: 'Hava veya ulaşım engeli',       ru: 'Погодные или дорожные ограничения', tk: 'Howa ýa-da ýol päsgelçiligi' },
    'Seçilileri İptal Et':           { tr: 'Seçilenleri İptal Et',          ru: 'Отменить выбранные',                tk: 'Saýlananlary ýatyrmak' },
    'Yeni Sarga Kuryesi Ekle':       { tr: 'Yeni Sarga Kuryesi Ekle',       ru: 'Добавить курьера Sarga',            tk: 'Täze Sarga kurýerini goşmak' },
    'Yeni Kurye Başvurusu':          { tr: 'Yeni Kurye Başvurusu',          ru: 'Новая заявка курьера',              tk: 'Täze kurýer ýüzlenmesi' },
    'Ad Soyad':                      { tr: 'Ad Soyad',                      ru: 'ФИО',                               tk: 'Ady we familiýasy' },
    'Telefon':                       { tr: 'Telefon',                       ru: 'Телефон',                           tk: 'Telefon' },
    'Şehir':                         { tr: 'Şehir',                         ru: 'Город',                             tk: 'Şäher' },
    'Araç Türü':                     { tr: 'Araç Türü',                     ru: 'Вид транспорта',                    tk: 'Ulag görnüşi' },
    'Plaka':                         { tr: 'Plaka',                         ru: 'Госномер',                          tk: 'Ulag belgisi' },
    'Öncelik Bölgesi':               { tr: 'Öncelikli Bölge',               ru: 'Приоритетный район',                tk: 'Esasy zolagy' },
    'Maks. Aynı Anda Paket':         { tr: 'Azami Eş Zamanlı Paket',        ru: 'Макс. заказов одновременно',        tk: 'Bir wagtda iň köp sargyt' },
    'Zimmet / Ekipman':              { tr: 'Zimmet ve Ekipman',             ru: 'Выданное оборудование',             tk: 'Berlen enjamlar' },
    'Sadece bu bölgeye kilitle':     { tr: 'Yalnızca bu bölgeye sabitle',   ru: 'Закрепить только за этим районом',  tk: 'Diňe şu zolaga berkitmek' },
    'Belgeler & Kimlik Kaydı':       { tr: 'Belgeler ve Kimlik Bilgileri',  ru: 'Документы и удостоверение личности', tk: 'Resminamalar we şahsyýet maglumatlary' },
    'Kimlik / Pasaport No':          { tr: 'Kimlik / Pasaport Numarası',    ru: 'Номер паспорта / удостоверения',    tk: 'Pasport / şahsyýet belgisi' },
    'Ehliyet / Sürücü Belgesi No':   { tr: 'Sürücü Belgesi Numarası',       ru: 'Номер водительского удостоверения', tk: 'Sürüjilik şahadatnamasynyň belgisi' },
    'Kimlik / Pasaport Teslim':      { tr: 'Kimlik / Pasaport Teslim Alındı', ru: 'Паспорт / удостоверение проверено', tk: 'Pasport / şahsyýetnamasy tabşyryldy' },
    'Sürücü Belgesi (Ehliyet)':      { tr: 'Sürücü Belgesi',                ru: 'Водительское удостоверение',        tk: 'Sürüjilik şahadatnamasy' },
    'Araç Ruhsatı / Kayıt':          { tr: 'Araç Ruhsatı',                  ru: 'Техпаспорт / регистрация ТС',       tk: 'Ulagyň tehniki pasporty' },
    'Sözleşme / Zimmet İmzalı':      { tr: 'Sözleşme ve Zimmet İmzalandı',  ru: 'Договор и акт приёма подписаны',    tk: 'Şertnama we enjam haty gol çekildi' },
    'Acil Durum İletişim (Yakını)':  { tr: 'Acil Durum Yakın İletişimi',    ru: 'Экстренный контакт',                tk: 'Gyssagly ýagdaýda habarlaşmak üçin' },
    'Sicil / Belge Notu':            { tr: 'Sicil Notu',                    ru: 'Примечание по делу',                tk: 'Şahsy iş belligi' },
    'Değişiklikleri Kaydet':         { tr: 'Değişiklikleri Kaydet',         ru: 'Сохранить изменения',               tk: 'Üýtgeşmeleri saklamak' },
    'Başvuruyu Kaydet':              { tr: 'Başvuruyu Kaydet',              ru: 'Сохранить заявку',                  tk: 'Ýüzlenmäni saklamak' },
    'Kuryeyi Kaydet':                { tr: 'Kuryeyi Kaydet',                ru: 'Сохранить курьера',                 tk: 'Kurýeri saklamak' },
    'Bölgeyi Kaydet':                { tr: 'Bölgeyi Kaydet',                ru: 'Сохранить район',                   tk: 'Zolagy saklamak' }
  });

  /* =========================================================================
   * FAZ 4: İŞLETMELER, KATALOG, MÜŞTERİLER VE FİNANS
   * ========================================================================= */
  registerDict({
    // İşletmeler (Dükkanlar)
    'Onay Merkezi':                  { tr: 'Onay Merkezi',                  ru: 'Центр проверки',                    tk: 'Tassyklama merkezi' },
    'Katalog & Araçlar':             { tr: 'Katalog ve Kurallar',           ru: 'Каталог и правила',                 tk: 'Katalog we kadalar' },
    'Yeni Dükkan':                   { tr: 'Yeni İşletme',                  ru: 'Новое предприятие',                 tk: 'Täze dükan' },
    'Dükkan adı, telefon veya e-posta ara...': { tr: 'İşletme adı, telefon veya e-posta ara...', ru: 'Поиск по названию, телефону или эл. почте...', tk: 'Dükan ady, telefon ýa-da e-poçta boýunça gözleg...' },
    'Sektör & Karne':                { tr: 'Sektör ve Performans',          ru: 'Отрасль и оценка',                  tk: 'Pudak we baha' },
    'Profil Onayda':                 { tr: 'Profil Onayda',                 ru: 'Профиль на проверке',               tk: 'Profil tassyklamada' },
    'Dükkanı Ara':                   { tr: 'İşletmeyi Ara',                 ru: 'Позвонить в предприятие',           tk: 'Dükana jaň etmek' },
    'Mağazayı Kapat':                { tr: 'İşletmeyi Kapat',               ru: 'Закрыть предприятие',               tk: 'Dükany ýapmak' },
    'Mağazayı Aç':                   { tr: 'İşletmeyi Aç',                  ru: 'Открыть предприятие',               tk: 'Dükany açmak' },
    'İhlal Puanı Ekle (+1)':         { tr: 'İhlal Kaydı Ekle (+1)',         ru: 'Добавить нарушение (+1)',           tk: 'Bozulma belligini goşmak (+1)' },
    'İhlal Puanını Sıfırla':         { tr: 'İhlal Kaydını Sıfırla',         ru: 'Сбросить нарушения',                tk: 'Bozulma hasabyny nollamak' },
    'Önbelleği Sıfırla':             { tr: 'Önbelleği Sıfırla',             ru: 'Сбросить кэш',                      tk: 'Keşi arassalamak' },
    'Bu filtrede dükkan bulunamadı.':{ tr: 'Bu ölçütte işletme bulunamadı.', ru: 'По данному фильтру предприятия не найдены.', tk: 'Bu süzgüçde dükan tapylmady.' },
    'Profil & Görsel':               { tr: 'Profil ve Görseller',           ru: 'Профиль и изображения',             tk: 'Profil we suratlar' },
    'Ürün Onayı':                    { tr: 'Ürün Onayı',                    ru: 'Проверка товаров',                  tk: 'Haryt tassyklamasy' },
    'Mağaza Başvuruları':            { tr: 'İşletme Başvuruları',           ru: 'Заявки на подключение',             tk: 'Dükan ýüzlenmeleri' },
    'Onayla & Yayınla':              { tr: 'Onayla ve Yayınla',             ru: 'Одобрить и опубликовать',           tk: 'Tassyklamak we goýbermek' },
    'Mevcut (Yayında)':              { tr: 'Mevcut Durum',                  ru: 'Текущая версия',                    tk: 'Häzirki görnüşi' },
    'İstenen Yeni Hâli':             { tr: 'Talep Edilen Değişiklik',       ru: 'Запрошенные изменения',             tk: 'Talap edilen üýtgeşme' },
    'Profil Değişikliği Bekliyor':   { tr: 'Profil Değişikliği Bekliyor',   ru: 'Ожидает проверки профиля',          tk: 'Profil üýtgeşmesi garaşýar' },
    'Onay bekleyen mağaza profili, logo veya kapak değişikliği yok.': { tr: 'Onay bekleyen profil veya görsel değişikliği bulunmamaktadır.', ru: 'Запросов на изменение профиля и изображений нет.', tk: 'Tassyklama garaşýan profil ýa-da surat üýtgeşmesi ýok.' },
    'Henüz yeni mağaza başvurusu yok.': { tr: 'Henüz yeni işletme başvurusu bulunmamaktadır.', ru: 'Новых заявок на подключение пока нет.', tk: 'Häzirlikçe täze dükan ýüzlenmesi ýok.' },
    'Dükkan Aç':                     { tr: 'İşletmeyi Oluştur',             ru: 'Создать предприятие',               tk: 'Dükan açmak' },
    'Ani Zam Alarm Eşiği':           { tr: 'Ani Fiyat Artışı Eşiği',        ru: 'Порог резкого роста цен',           tk: 'Baha ýokarlanmagynyň çägi' },
    'Gramajları Standardize Et':     { tr: 'Ölçü Birimlerini Düzenle',      ru: 'Стандартизировать единицы',         tk: 'Ölçeg birliklerini tertipleşdirmek' },
    'Tümünü Onayla':                 { tr: 'Tümünü Onayla',                 ru: 'Одобрить все',                      tk: 'Ählisini tassyklamak' },
    'Onay bekleyen yeni ürün veya fotoğraf yok.': { tr: 'Onay bekleyen ürün veya görsel bulunmamaktadır.', ru: 'Товаров, ожидающих проверки, нет.', tk: 'Tassyklama garaşýan haryt ýa-da surat ýok.' },
    'Eksik Görselli / Açıklamasız Ürünler': { tr: 'Eksik Görselli veya Açıklamasız Ürünler', ru: 'Товары без фото или описания', tk: 'Suratsyz ýa-da düşündirişsiz harytlar' },
    'Tüm Dükkanlara Hatırlat':       { tr: 'Tüm İşletmelere Hatırlat',      ru: 'Напомнить всем предприятиям',       tk: 'Ähli dükanlara ýatlatmak' },
    'Dükkana Bildir':                { tr: 'İşletmeye Bildir',              ru: 'Уведомить предприятие',             tk: 'Dükana habar bermek' },

    // Katalog ve Koruma Kuralları
    'Koruma Kuralları':              { tr: 'Koruma Kuralları',              ru: 'Защитные правила',                  tk: 'Gorag kadalary' },
    'Master Havuz & CSV':            { tr: 'Merkezi Katalog ve CSV',        ru: 'Общий каталог и CSV',               tk: 'Merkezi katalog we CSV' },
    'Kategori, Sözlük & Çeviri':     { tr: 'Kategori, Sözlük ve Çeviri',    ru: 'Категории, словарь и переводы',     tk: 'Kategoriýa, sözlük we terjime' },
    'Denetim & Uyum':                { tr: 'Denetim ve Uyum',               ru: 'Аудит и соответствие',              tk: 'Barlag we laýyklyk' },
    'Koruma Kalkanı':                { tr: 'Otomatik Koruma Kuralları',     ru: 'Автоматические правила защиты',     tk: 'Awtomatiki gorag kadalary' },
    'Hayalet Mağaza':                { tr: 'Pasif İşletme Koruması',        ru: 'Защита от неактивных предприятий',  tk: 'Işjeň däl dükan goragy' },
    'Fiyat Kilidi':                  { tr: 'Aşırı Fiyat Değişimi Kilidi',   ru: 'Блокировка резкого изменения цен',  tk: 'Aşa baha üýtgemesiniň gulpy' },
    'Hazırlık Sınırı':               { tr: 'Hazırlık Süresi Üst Sınırı',    ru: 'Лимит времени приготовления',       tk: 'Taýýarlyk wagtynyň çägi' },
    'Pingsiz Süre (Saat)':           { tr: 'Bağlantısız Süre (Saat)',       ru: 'Время без связи (ч.)',              tk: 'Aragatnaşyksyz wagt (sag.)' },
    'Kaçırılan Sipariş':             { tr: 'Yanıtsız Sipariş Sayısı',       ru: 'Пропущенных заказов',               tk: 'Jogapsyz galan sargyt' },
    'Maks. Tek Seferlik Değişim (%)':{ tr: 'Azami Tek Seferlik Değişim (%)', ru: 'Макс. изменение цены за раз (%)',  tk: 'Bir gezekde iň köp üýtgeşme (%)' },
    'İzin Verilen Maks. Ek Süre (Dk)':{ tr: 'Azami Ek Hazırlık Süresi (dk)', ru: 'Макс. дополнительное время (мин.)', tk: 'Rugsat berlen iň köp goşmaça wagt (min.)' },
    'Koruma Kurallarını Kaydet & Uygula': { tr: 'Koruma Kurallarını Kaydet', ru: 'Сохранить правила защиты',         tk: 'Gorag kadalaryny saklamak' },
    'Hazır Ürün & Barkod Havuzu':    { tr: 'Merkezi Ürün ve Barkod Havuzu', ru: 'База товаров и штрихкодов',         tk: 'Merkezi haryt we barkod bazasy' },
    'Toplu CSV İçe Aktar':           { tr: 'Toplu CSV Aktarımı',            ru: 'Массовый импорт CSV',               tk: 'Köpçülikleýin CSV geçirmek' },
    'Havuza Ürün / Barkod Ekle':     { tr: 'Havuza Ürün Ekle',              ru: 'Добавить товар в базу',             tk: 'Baza haryt goşmak' },
    'Örnek Şablon Doldur':           { tr: 'Örnek Şablonu Doldur',          ru: 'Заполнить пример',                  tk: 'Nusgalyk doldurmak' },
    'Seçili Dükkana Aktar':          { tr: 'Seçili İşletmeye Aktar',        ru: 'Импортировать в предприятие',       tk: 'Saýlanan dükana geçirmek' },
    'Ürün & Kategori':               { tr: 'Ürün ve Kategori',              ru: 'Товар и категория',                 tk: 'Haryt we kategoriýa' },
    'EAN Barkod':                    { tr: 'Barkod (EAN)',                  ru: 'Штрихкод EAN',                      tk: 'EAN barkody' },
    'Birim':                         { tr: 'Birim',                         ru: 'Единица',                           tk: 'Birlik' },
    'Önerilen Fiyat':                { tr: 'Önerilen Fiyat',                ru: 'Рекомендуемая цена',                tk: 'Teklip edilýän baha' },
    'Aktar':                         { tr: 'Aktar',                         ru: 'Перенести',                         tk: 'Geçirmek' },
    'Kategoriler & Etiketler':       { tr: 'Kategoriler ve Etiketler',      ru: 'Категории и теги',                  tk: 'Kategoriýalar we bellikler' },
    'Arama Sözlüğü':                 { tr: 'Arama Eş Anlamlıları',          ru: 'Словарь синонимов поиска',          tk: 'Gözleg sinonimler sözlügi' },
    'Ürün Çevirileri TR/RU/TK':      { tr: 'Ürün Çevirileri (TR/RU/TK)',    ru: 'Переводы товаров (TR/RU/TK)',       tk: 'Haryt terjimeleri (TR/RU/TK)' },
    'Tüm Çevirileri Kaydet & Yayınla':{ tr: 'Tüm Çevirileri Kaydet',        ru: 'Сохранить все переводы',            tk: 'Ähli terjimeleri saklamak' },
    'Kategoriler':                   { tr: 'Merkezi Kategori Ağacı',        ru: 'Дерево категорий',                  tk: 'Merkezi kategoriýa ulgamy' },
    'Ürün Etiketleri':               { tr: 'Beslenme ve Ürün Etiketleri',   ru: 'Теги и особенности товаров',        tk: 'Haryt we berhiz bellikleri' },
    'Evrak Takibi':                  { tr: 'Evrak ve Sözleşme Süreleri',    ru: 'Контроль сроков документов',        tk: 'Resminamalaryň möhlet gözegçiligi' },
    'Evrak Vadesi Ekle':             { tr: 'Evrak Kaydı Ekle',              ru: 'Добавить документ',                 tk: 'Resminama goşmak' },
    'Fiyat Paritesi':                { tr: 'Fiyat Uyumu Bildirimleri',      ru: 'Контроль соответствия цен',         tk: 'Baha laýyklygy barada habarnamalar' },
    'Fiyat İhlali Kaydet':           { tr: 'Fiyat Farkı Kaydet',            ru: 'Зафиксировать расхождение цен',     tk: 'Baha tapawudyny hasaba almak' },
    'Kalite Denetimi':               { tr: 'Hizmet Kalitesi Denetimi',      ru: 'Аудит качества обслуживания',       tk: 'Hyzmat hiliniň barlagy' },
    'Tatil & Sektör Kuralları':      { tr: 'Resmi Tatiller ve Sektör Kuralları', ru: 'Праздничный календарь и правила отраслей', tk: 'Baýramçylyk we pudak kadalary' },
    'Hatırlat':                      { tr: 'Hatırlat',                      ru: 'Напомнить',                         tk: 'Ýatlatmak' },
    'Dükkanı Uyar':                  { tr: 'İşletmeyi Uyar',                ru: 'Предупредить предприятие',          tk: 'Dükana duýduryş bermek' },
    'Denetim Puanını Kaydet':        { tr: 'Denetim Puanını Kaydet',        ru: 'Сохранить оценку проверки',         tk: 'Barlag bahasyny saklamak' },
    'Paketleme':                     { tr: 'Paketleme',                     ru: 'Упаковка',                          tk: 'Gaplama' },
    'Sıcaklık':                      { tr: 'Sıcaklık',                      ru: 'Температура',                       tk: 'Gyzgynlyk' },
    'Gramaj':                        { tr: 'Gramaj',                        ru: 'Вес / порция',                      tk: 'Agram' },

    // Müşteriler
    'Yorumlar & NPS':                { tr: 'Yorumlar ve Memnuniyet',        ru: 'Отзывы и удовлетворённость',        tk: 'Teswirler we kanagatlanma' },
    'Kara Liste & Fraud':            { tr: 'Kara Liste ve Usulsüzlük',      ru: 'Чёрный список и нарушения',         tk: 'Gara sanaw we bozulmalar' },
    'Profil Birleştir':              { tr: 'Profil Birleştir',              ru: 'Объединить профили',                tk: 'Profilleri birleşdirmek' },
    'Memnuniyet':                    { tr: 'Müşteri Memnuniyeti',           ru: 'Удовлетворённость клиентов',        tk: 'Müşderi kanagatlanmasy' },
    'Ort. Harcama':                  { tr: 'Ortalama Müşteri Harcaması',    ru: 'Средние расходы клиента',           tk: 'Müşderiniň ortaça harajaty' },
    'Kayıp Riski (14+ Gün)':         { tr: 'Kayıp Riski (14+ Gün)',         ru: 'Риск оттока (14+ дней)',            tk: 'Ýitgi töwekgelçiligi (14+ gün)' },
    'Kayıp Riski':                   { tr: 'Kayıp Riski',                   ru: 'Риск оттока',                       tk: 'Ýitgi töwekgelçiligi' },
    'Risklileri listele':            { tr: 'Riskli müşterileri listele',    ru: 'Показать группу риска',             tk: 'Töwekgel toparlary görmek' },
    'Son 14 günde tümü aktif':       { tr: 'Son 14 günde tümü etkin',       ru: 'Все активны за последние 14 дней',  tk: 'Soňky 14 günde ählisi işjeň' },
    'Ad, telefon, adres veya favori dükkan ara...': { tr: 'Ad, telefon, adres veya tercih edilen işletme ara...', ru: 'Поиск по имени, телефону, адресу или предприятию...', tk: 'Ady, telefon, salgy ýa-da halaýan dükany boýunça gözleg...' },
    'VIP':                           { tr: 'Öncelikli',                     ru: 'Приоритетные',                      tk: 'Ýörite müşderiler' },
    'Sadık 3+':                      { tr: 'Düzenli (3+)',                  ru: 'Постоянные (3+)',                   tk: 'Hemişelik (3+)' },
    'Sadık':                         { tr: 'Düzenli',                       ru: 'Постоянный',                        tk: 'Hemişelik' },
    'Bakiyeli':                      { tr: 'Bakiyeli',                      ru: 'С балансом',                        tk: 'Galyndyly' },
    'Müşteri & Favori Dükkan':       { tr: 'Müşteri ve Tercih Edilen İşletme', ru: 'Клиент и предпочитаемое предприятие', tk: 'Müşderi we halaýan dükany' },
    'Durum / Memnuniyet':            { tr: 'Durum ve Memnuniyet',           ru: 'Статус и оценка',                   tk: 'Ýagdaýy we kanagatlanma' },
    'Sipariş & Son Aktivite':        { tr: 'Sipariş ve Son İşlem',          ru: 'Заказы и последняя активность',     tk: 'Sargyt we soňky işjeňlik' },
    'Harcama & Cüzdan':              { tr: 'Harcama ve Cüzdan',             ru: 'Расходы и баланс',                  tk: 'Harajat we gapjyk' },
    'Profil 360°':                   { tr: 'Müşteri Dosyası',               ru: 'Карточка клиента',                  tk: 'Müşderi maglumaty' },
    'Yorum yok':                     { tr: 'Değerlendirme yok',             ru: 'Нет отзывов',                       tk: 'Teswir ýok' },
    'Bu filtrede müşteri kaydı yok.':{ tr: 'Bu ölçütte müşteri kaydı bulunmamaktadır.', ru: 'По данному фильтру клиенты не найдены.', tk: 'Bu süzgüçde müşderi ýazgysy ýok.' },
    'Dükkan Yorumları':              { tr: 'İşletme Değerlendirmeleri',     ru: 'Отзывы о предприятиях',             tk: 'Dükan teswirleri' },
    'NPS Anketleri':                 { tr: 'Memnuniyet Anketleri',          ru: 'Опросы лояльности',                 tk: 'Kanagatlanma sowalnamalary' },
    'Genel Memnuniyet':              { tr: 'Genel Memnuniyet',              ru: 'Общая удовлетворённость',           tk: 'Umumy kanagatlanma' },
    'Düşük Puan (≤2★)':              { tr: 'Düşük Puan (≤2★)',              ru: 'Низкая оценка (≤2★)',               tk: 'Pes baha (≤2★)' },
    'Yanıt Bekleyen':                { tr: 'Yanıt Bekleyen',                ru: 'Без ответа',                        tk: 'Jogap garaşýan' },
    'Düşük ≤2★':                     { tr: 'Düşük (≤2★)',                   ru: 'Низкие (≤2★)',                      tk: 'Pes (≤2★)' },
    'Yanıtsız':                      { tr: 'Yanıtsız',                      ru: 'Без ответа',                        tk: 'Jogapsyz' },
    'Gizle':                         { tr: 'Gizle',                         ru: 'Скрыть',                            tk: 'Gizlemek' },
    'Dükkan Yanıtı':                 { tr: 'İşletme Yanıtı',                ru: 'Ответ предприятия',                 tk: 'Dükanyň jogaby' },
    'Bu filtrede değerlendirme yok.':{ tr: 'Bu ölçütte değerlendirme bulunmamaktadır.', ru: 'По данному фильтру отзывов нет.', tk: 'Bu süzgüçde baha ýok.' },
    'Net Tavsiye Skoru (NPS)':       { tr: 'Net Tavsiye Endeksi',           ru: 'Индекс лояльности (NPS)',           tk: 'Maslahat beriş görkezijisi' },
    'Destekçi (9–10)':               { tr: 'Yüksek Memnuniyet (9–10)',      ru: 'Сторонники (9–10)',                 tk: 'Ýokary kanagatlanma (9–10)' },
    'Pasif (7–8)':                   { tr: 'Nötr (7–8)',                    ru: 'Нейтральные (7–8)',                 tk: 'Bitarap (7–8)' },
    'Memnuniyetsiz (0–6)':           { tr: 'Düşük Memnuniyet (0–6)',        ru: 'Критики (0–6)',                     tk: 'Pes kanagatlanma (0–6)' },
    'Kara Liste':                    { tr: 'Kara Liste',                    ru: 'Чёрный список',                     tk: 'Gara sanaw' },
    'Suistimal':                     { tr: 'Usulsüzlük Uyarıları',          ru: 'Предупреждения о нарушениях',       tk: 'Bozulma duýduryşlary' },
    'Engelle':                       { tr: 'Engelle',                       ru: 'Заблокировать',                     tk: 'Petiklemek' },
    'Engeli Kaldır':                 { tr: 'Engeli Kaldır',                 ru: 'Разблокировать',                    tk: 'Petigi aýyrmak' },
    'Global Engelle':                { tr: 'Genel Engelle',                 ru: 'Заблокировать везде',               tk: 'Ähli ýerde petiklemek' },
    'Tüm Sarga (Global)':            { tr: 'Tüm Sarga Genelinde',           ru: 'По всей платформе Sarga',           tk: 'Ähli Sarga ulgamynda' },
    'Engellenecek telefon (+993 65...)': { tr: 'Engellenecek telefon (+993 65...)', ru: 'Телефон для блокировки (+993 65...)', tk: 'Petiklenmeli telefon (+993 65...)' },
    'Engellenmiş numara yok.':       { tr: 'Engellenmiş telefon numarası bulunmamaktadır.', ru: 'Заблокированных номеров нет.', tk: 'Petiklenen belgi ýok.' },
    'Şüpheli aktivite tespit edilmedi.': { tr: 'Şüpheli işlem tespit edilmemiştir.', ru: 'Подозрительной активности не выявлено.', tk: 'Şübheli hereket ýüze çykarylmady.' },

    // Finans ve Mutabakat
    'Ödemeler':                      { tr: 'Ödemeler ve Mutabakat',         ru: 'Выплаты и расчёты',                 tk: 'Tölegler we hasaplaşyk' },
    'Analiz':                        { tr: 'Finansal Analiz',               ru: 'Финансовый анализ',                 tk: 'Maliýe seljermesi' },
    'Tarifeler & Giderler':          { tr: 'Tarifeler ve Giderler',         ru: 'Тарифы и расходы',                  tk: 'Nyrhlar we çykdajylar' },
    'Hakediş CSV':                   { tr: 'Mutabakat Tablosu (CSV)',       ru: 'Ведомость расчётов (CSV)',          tk: 'Hasaplaşyk tablisasy (CSV)' },
    'P&L PDF Yazdır':                { tr: 'Kâr ve Zarar Raporu (PDF)',     ru: 'Отчёт о прибылях и убытках (PDF)',  tk: 'Girdeji we çykdajy hasabaty (PDF)' },
    'Sarga Net Payı':                { tr: 'Sarga Net Geliri',              ru: 'Чистая доля Sarga',                 tk: 'Sarga arassa paýy' },
    'Alacaklar':                     { tr: 'Alacaklar',                     ru: 'К получению',                       tk: 'Algy hasaby' },
    'Ödenecekler':                   { tr: 'Ödenecekler',                   ru: 'К выплате',                         tk: 'Tölenmeli hasap' },
    'Kapanan':                       { tr: 'Tamamlanan İşlemler',           ru: 'Закрытые расчёты',                  tk: 'Tamamlanan tölegler' },
    'Dükkan Hesapları':              { tr: 'İşletme Cari Hesapları',        ru: 'Расчёты с предприятиями',           tk: 'Dükan hasaplaşyklary' },
    'Eşitle':                        { tr: 'Eşitle',                        ru: 'Синхронизировать',                  tk: 'Deňleşdirmek' },
    'Senkronla':                     { tr: 'Eşitle',                        ru: 'Синхронизировать',                  tk: 'Deňleşdirmek' },
    'Oran':                          { tr: 'Oran',                          ru: 'Ставка',                            tk: 'Dereje' },
    'Komisyon':                      { tr: 'Komisyon',                      ru: 'Комиссия',                          tk: 'Komissiýa' },
    'Bakiye':                        { tr: 'Bakiye',                        ru: 'Баланс',                            tk: 'Galyndy' },
    'Ekstre':                        { tr: 'Hesap Özeti',                   ru: 'Выписка',                           tk: 'Hasap göçürmesi' },
    'Alacak':                        { tr: 'Alacak',                        ru: 'К получению',                       tk: 'Algy' },
    'Ödenecek':                      { tr: 'Ödenecek',                      ru: 'К выплате',                         tk: 'Tölenmeli' },
    'Alındı':                        { tr: 'Tahsil Edildi',                 ru: 'Получено',                          tk: 'Alyndy' },
    'Kısmi':                         { tr: 'Kısmi',                         ru: 'Частично',                          tk: 'Bölekleýin' },
    'Açık dükkan hesabı yok.':       { tr: 'Açık işletme bakiyesi bulunmamaktadır.', ru: 'Открытых расчётов с предприятиями нет.', tk: 'Açyk dükan hasaby ýok.' },
    'Kurye Hesapları':               { tr: 'Kurye Cari Hesapları',          ru: 'Расчёты с курьерами',               tk: 'Kurýer hasaplaşyklary' },
    'Teslim edilmiş kurye siparişi yok.': { tr: 'Teslim edilmiş kurye siparişi bulunmamaktadır.', ru: 'Доставленных курьерских заказов нет.', tk: 'Gowşurylan kurýer sargydy ýok.' },
    'Sipariş Dökümü':                { tr: 'Sipariş Bazlı Döküm',           ru: 'Детализация по заказам',            tk: 'Sargytlar boýunça sanaw' },
    'Sipariş, dükkan veya dekont ara...': { tr: 'Sipariş, işletme veya dekont ara...', ru: 'Поиск по заказу, предприятию или квитанции...', tk: 'Sargyt, dükan ýa-da kwitansiýa boýunça gözleg...' },
    'Ödeme':                         { tr: 'Ödeme',                         ru: 'Оплата',                            tk: 'Töleg' },
    'Tutar':                         { tr: 'Tutar',                         ru: 'Сумма',                             tk: 'Möçber' },
    'Kâr / Zarar':                   { tr: 'Kâr ve Zarar',                  ru: 'Прибыли и убытки',                  tk: 'Peýda we zyýan' },
    'Simülatör':                     { tr: 'Kârlılık Simülatörü',           ru: 'Симулятор рентабельности',          tk: 'Girdejilik simulýatory' },
    'Ay Kilidi':                     { tr: 'Dönem Kilidi',                  ru: 'Закрытие периода',                  tk: 'Döwür gulpy' },
    '%0 Lansman':                    { tr: '%0 Başlangıç Dönemi',           ru: '0% льготный запуск',                tk: '%0 başlangyç döwri' },
    'Ücretli Tarife':                { tr: 'Standart Tarife',               ru: 'Стандартный тариф',                 tk: 'Adaty nyrh' },
    'Satış Hacmi':                   { tr: 'Toplam İşlem Hacmi',            ru: 'Общий оборот',                      tk: 'Umumy dolanyşyk' },
    'Sarga Geliri':                  { tr: 'Sarga Brüt Geliri',             ru: 'Валовый доход Sarga',               tk: 'Sarga jemi girdejisi' },
    'Net Sonuç':                     { tr: 'Dönem Net Sonucu',              ru: 'Чистый результат',                  tk: 'Arassa netije' },
    'Birim Katkı':                   { tr: 'Sipariş Başına Katkı',          ru: 'Вклад на один заказ',               tk: 'Her sargydyň girdejisi' },
    'Gelir ve Gider':                { tr: 'Gelir ve Gider Tablosu',        ru: 'Доходы и расходы',                  tk: 'Girdejiler we çykdajylar' },
    'Komisyon Geliri':               { tr: 'Komisyon Geliri',               ru: 'Доход от комиссии',                 tk: 'Komissiýa girdejisi' },
    'Teslimat Geliri':               { tr: 'Teslimat Geliri',               ru: 'Доход от доставки',                 tk: 'Eltip bermek girdejisi' },
    'Vitrin Geliri':                 { tr: 'Vitrin Reklam Geliri',          ru: 'Доход от размещения на витрине',    tk: 'Witrina mahabat girdejisi' },
    'Dükkan İptal Ücreti':           { tr: 'İşletme İptal Bedeli',          ru: 'Плата за отмену предприятием',      tk: 'Dükanyň ýatyrma tölegi' },
    'Kurye Ödemesi':                 { tr: 'Kurye Ödemeleri',               ru: 'Выплаты курьерам',                  tk: 'Kurýer tölegleri' },
    'Kupon Payı':                    { tr: 'Kupon Maliyet Payı',            ru: 'Доля расходов на купоны',           tk: 'Kupon çykdajy paýy' },
    'İade Payı':                     { tr: 'İade ve Telafi Payı',           ru: 'Доля возвратов и компенсаций',      tk: 'Gaýtarym çykdajy paýy' },
    'Sabit Giderler':                { tr: 'Sabit Giderler',                ru: 'Постоянные расходы',                tk: 'Hemişelik çykdajylar' },
    'Tek Seferlik Gider':            { tr: 'Tek Seferlik Giderler',         ru: 'Разовые расходы',                   tk: 'Bir gezeklik çykdajylar' },
    'Son 14 Gün':                    { tr: 'Son 14 Günlük Seyir',           ru: 'Динамика за 14 дней',               tk: 'Soňky 14 günüň görkezijisi' },
    'Dükkan Performansı':            { tr: 'İşletme Performansı',           ru: 'Показатели предприятий',            tk: 'Dükanlaryň netijeliligi' },
    'Sektör & İade Dağılımı':        { tr: 'Sektör ve İade Dağılımı',       ru: 'Отрасли и структура возвратов',     tk: 'Pudaklar we gaýtarym paýlanyşy' },
    'Sektör Katkısı':                { tr: 'Sektör Bazlı Katkı',            ru: 'Вклад по отраслям',                 tk: 'Pudaklar boýunça girdeji' },
    'Dükkan Hatası':                 { tr: 'İşletme Kaynaklı',              ru: 'По вине предприятия',               tk: 'Dükanyň ýalňyşlygy' },
    'Kurye Hatası':                  { tr: 'Kurye Kaynaklı',                ru: 'По вине курьера',                   tk: 'Kurýeriň ýalňyşlygy' },
    'Sarga Payı':                    { tr: 'Sarga Telafisi',                ru: 'Компенсация Sarga',                 tk: 'Sarga paýy' },
    'Şehir Karşılaştırması':         { tr: 'Şehir Bazlı Karşılaştırma',     ru: 'Сравнение по городам',              tk: 'Şäherler boýunça deňeşdirme' },
    'Sektör':                        { tr: 'Sektör',                        ru: 'Отрасль',                           tk: 'Pudak' },
    'Ciro':                          { tr: 'Ciro',                          ru: 'Оборот',                            tk: 'Dolanyşyk' },
    'Ort.':                          { tr: 'Ort.',                          ru: 'Сред.',                             tk: 'Ortaça' },
    'Net Katkı':                     { tr: 'Net Katkı',                     ru: 'Чистый вклад',                      tk: 'Arassa goşant' },
    'Kârlılık Simülatörü':           { tr: 'Kârlılık Simülatörü',           ru: 'Симулятор рентабельности',          tk: 'Girdejilik simulýatory' },
    'Önerilen':                      { tr: 'Önerilen',                      ru: 'Рекомендуемые',                     tk: 'Teklip edilýän' },
    'Canlıya Uygula':                { tr: 'Tarifeye Uygula',               ru: 'Применить к тарифам',               tk: 'Nyrhlara geçirmek' },
    'Kurye Ücreti':                  { tr: 'Kurye Ücreti',                  ru: 'Ставка курьера',                    tk: 'Kurýer tölegi' },
    'Teslimat Farkı':                { tr: 'Teslimat Dengesi',              ru: 'Баланс доставки',                   tk: 'Eltip bermek tapawudy' },
    'Kupon Payı %':                  { tr: 'Kupon Payı (%)',                ru: 'Доля по купонам (%)',               tk: 'Kupon paýy (%)' },
    'Hacim Çarpanı':                 { tr: 'Hacim Çarpanı',                 ru: 'Множитель объёма',                  tk: 'Möçber köpeldijisi' },
    'Sabit Gider':                   { tr: 'Sabit Gider',                   ru: 'Постоянные расходы',                tk: 'Hemişelik çykdajy' },
    'Aylık Komisyon':                { tr: 'Aylık Komisyon',                ru: 'Комиссия в месяц',                  tk: 'Aýlyk komissiýa' },
    'Aylık Net':                     { tr: 'Aylık Net Sonuç',               ru: 'Чистая прибыль в месяц',            tk: 'Aýlyk arassa netije' },
    'Başabaş':                       { tr: 'Başabaş Noktası',               ru: 'Точка безубыточности',              tk: 'Çykdajyny ödemek derejesi' },
    'Negatif':                       { tr: 'Olumsuz',                       ru: 'Отрицательно',                      tk: 'Oňaýsyz' },
    'Sipariş · Ciro':                { tr: 'Sipariş ve Ciro',               ru: 'Заказы и оборот',                   tk: 'Sargyt we dolanyşyk' },
    'Ort. Sepet':                    { tr: 'Ortalama Sepet',                ru: 'Средний чек',                       tk: 'Ortaça sebet' },
    'Mevcut':                        { tr: 'Mevcut',                        ru: 'Текущая',                           tk: 'Häzirki' },
    'Simüle':                        { tr: 'Öngörülen',                     ru: 'Прогноз',                           tk: 'Çaklama' },
    'Kilitli aylarda ödeme ve gider düzenlenemez.': { tr: 'Kilitli dönemlerde ödeme ve gider kayıtları değiştirilemez.', ru: 'В закрытых периодах редактирование выплат и расходов запрещено.', tk: 'Gulplanan aýlarda töleg we çykdajy üýtgedilip bilinmez.' },
    'Ayı Kilitle':                   { tr: 'Dönemi Kilitle',                ru: 'Закрыть период',                    tk: 'Aýy gulplamak' },
    'Kilitli ay yok.':               { tr: 'Kilitli muhasebe dönemi bulunmamaktadır.', ru: 'Закрытых отчётных периодов нет.', tk: 'Gulplanan aý ýok.' },
    'Onay Bekleyen Komisyonlar':     { tr: 'Onay Bekleyen Komisyon Teklifleri', ru: 'Ожидающие согласования ставки', tk: 'Tassyklama garaşýan komissiýalar' },
    'Geri Çek':                      { tr: 'Geri Çek',                      ru: 'Отозвать',                          tk: 'Yzyna almak' },
    'Sektör Komisyonları':           { tr: 'Sektör Komisyon Oranları',      ru: 'Комиссии по отраслям',              tk: 'Pudak komissiýa derejeleri' },
    'İlk 30g Boost %':               { tr: 'İlk 30 Gün İndirimli (%)',      ru: 'Первые 30 дн. (%)',                 tk: 'Ilkinji 30 gün (%)' },
    'İlk 30 Gün Boost':              { tr: 'İlk 30 Gün Teşvik Oranı',       ru: 'Льгота на первые 30 дней',          tk: 'Ilkinji 30 gün ýeňilligi' },
    'Ciro Kademesi':                 { tr: 'Ciroya Göre Kademeli Oran',     ru: 'Ступенчатая комиссия по обороту',   tk: 'Dolanyşyk boýunça basgançak' },
    'Min Ciro':                      { tr: 'Asgari Ciro',                   ru: 'Мин. оборот',                       tk: 'Iň az dolanyşyk' },
    'Maks Ciro':                     { tr: 'Azami Ciro',                    ru: 'Макс. оборот',                      tk: 'Iň köp dolanyşyk' },
    'Tavan %':                       { tr: 'Üst Oran (%)',                  ru: 'Предел (%)',                        tk: 'Ýokarky çäk (%)' },
    'Vergi & Ödüller':               { tr: 'Vergi, İptal ve Ödüller',       ru: 'Налоги, отмены и поощрения',        tk: 'Salgyt, ýatyrma we sylaglar' },
    'KDV Oranı %':                   { tr: 'KDV Oranı (%)',                 ru: 'Ставка НДС (%)',                    tk: 'GBS derejesi (%)' },
    'Kupon Sarga Payı %':            { tr: 'Kupon Sarga Payı (%)',          ru: 'Доля Sarga по купонам (%)',         tk: 'Kupon Sarga paýy (%)' },
    'Yemek Cashback %':              { tr: 'Yemek Nakit İade (%)',          ru: 'Возврат за еду (%)',                tk: 'Tagam pul gaýtarymy (%)' },
    'Market Cashback %':             { tr: 'Market Nakit İade (%)',         ru: 'Возврат за маркет (%)',             tk: 'Market pul gaýtarymy (%)' },
    'Referans Ödülü':                { tr: 'Davet Ödülü',                   ru: 'Бонус за приглашение',              tk: 'Çakylyk sylagy' },
    'Referans Alt Limit':            { tr: 'Davet Asgari Siparişi',         ru: 'Мин. заказ для бонуса',             tk: 'Çakylyk üçin iň az sargyt' },
    'Teslimat & Kurye':              { tr: 'Teslimat ve Kurye Tarifesi',    ru: 'Доставка и тарифы курьеров',        tk: 'Eltip bermek we kurýer nyrhlary' },
    'Surge':                         { tr: 'Yoğunluk Katsayısı',            ru: 'Коэффициент нагрузки',              tk: 'Ýükleniş koeffisiýenti' },
    '1.0× Normal':                   { tr: '1.0× Standart',                 ru: '1.0× Стандартный',                  tk: '1.0× Adaty' },
    '1.2× Yoğun':                    { tr: '1.2× Yoğun',                    ru: '1.2× Повышенный',                   tk: '1.2× Ýokary' },
    '1.5× Çok Yoğun':                { tr: '1.5× Çok Yoğun',                ru: '1.5× Высокий',                      tk: '1.5× Örän ýokary' },
    '1.8× Acil':                     { tr: '1.8× Kritik Yoğunluk',          ru: '1.8× Пиковый',                      tk: '1.8× Iň ýokary' },
    '2.0× Maks.':                    { tr: '2.0× Azami',                    ru: '2.0× Максимальный',                 tk: '2.0× Aňryçäk' },
    'Yağış Çarpanı':                 { tr: 'Yağış Katsayısı',               ru: 'Коэффициент в непогоду',            tk: 'Ýagyş koeffisiýenti' },
    'Ücretsiz Eşik':                 { tr: 'Ücretsiz Teslimat Eşiği',       ru: 'Порог бесплатной доставки',         tk: 'Mugt eltip bermek çägi' },
    'Kurye Tabanı':                  { tr: 'Kurye Taban Ücreti',            ru: 'Базовая ставка курьера',            tk: 'Kurýeriň esasy tölegi' },
    'Yağış Bonusu':                  { tr: 'Yağış Ek Ödemesi',              ru: 'Надбавка за непогоду',              tk: 'Ýagyş goşmaça tölegi' },
    'Yönetici Tel':                  { tr: 'Operasyon Yönetici Telefonu',   ru: 'Телефон руководителя',              tk: 'Dolandyryjynyň telefony' },
    'Kasa Sıfırlama PIN':            { tr: 'Kasa Sıfırlama Kodu',           ru: 'PIN-код сброса кассы',              tk: 'Kassa nollamak kody' },
    'Şirket Giderleri':              { tr: 'Şirket Giderleri',              ru: 'Операционные расходы',              tk: 'Kärhana çykdajylary' },
    'Aylık':                         { tr: 'Aylık',                         ru: 'Ежемесячно',                        tk: 'Aýlyk' },
    'Tek Seferlik':                  { tr: 'Tek Seferlik',                  ru: 'Разовый',                           tk: 'Bir gezeklik' },
    'Gider kaydı yok.':              { tr: 'Gider kaydı bulunmamaktadır.',  ru: 'Записи о расходах отсутствуют.',    tk: 'Çykdajy ýazgysy ýok.' }
  });

  /* =========================================================================
   * FAZ 5: KAMPANYALAR, VİTRİN CMS, İŞ ANALİTİĞİ, OPERASYON, GÜVENLİK, SİSTEM
   * ========================================================================= */
  registerDict({
    // Kampanyalar ve Kuponlar
    'Kuponlar':                      { tr: 'Kuponlar',                      ru: 'Купоны',                            tk: 'Kuponlar' },
    'Büyüme & Sarga Plus':           { tr: 'Büyüme ve Sarga Plus',          ru: 'Программы роста и Sarga Plus',      tk: 'Ösüş we Sarga Plus' },
    'Trend & Çapraz Satış':          { tr: 'Arama Eğilimleri ve Öneriler',  ru: 'Тренды поиска и рекомендации',      tk: 'Gözleg meýilleri we teklipler' },
    'Yeni Kupon':                    { tr: 'Yeni Kupon',                    ru: 'Новый купон',                       tk: 'Täze kupon' },
    'Platform Kampanyası':           { tr: 'Platform Kampanyası',           ru: 'Акция платформы',                   tk: 'Platforma aksiýasy' },
    'Flaş Kampanya':                 { tr: 'Süreli Kampanya',               ru: 'Краткосрочная акция',               tk: 'Gysga möhletli aksiýa' },
    'Tüm Kuponlar':                  { tr: 'Tüm Kuponlar',                  ru: 'Все купоны',                        tk: 'Ähli kuponlar' },
    'Segment Kuponları':             { tr: 'Müşteri Grubu Kuponları',       ru: 'Купоны для сегментов',              tk: 'Müşderi toparlary üçin kuponlar' },
    'Toplam Kupon':                  { tr: 'Toplam Kupon',                  ru: 'Всего купонов',                     tk: 'Jemi kupon' },
    'Aktif Kuponlar':                { tr: 'Etkin Kuponlar',                ru: 'Активные купоны',                   tk: 'Işjeň kuponlar' },
    'Onay Bekleyen':                 { tr: 'Onay Bekleyen',                 ru: 'Ожидают проверки',                  tk: 'Tassyklama garaşýan' },
    'Toplam Kullanım':               { tr: 'Toplam Kullanım',               ru: 'Всего использований',               tk: 'Jemi ulanylyşy' },
    'Şu an kullanılabilir':          { tr: 'Kullanıma açık',                ru: 'Доступны к применению',             tk: 'Häzir ulanyp bolýar' },
    'Dükkan veya Admin onayında':    { tr: 'İşletme veya yönetici onayında', ru: 'На согласовании',                  tk: 'Dükan ýa-da dolandyryjy tassyklamasynda' },
    'Tüm kuponlarda':                { tr: 'Tüm kuponlar genelinde',        ru: 'По всем купонам',                   tk: 'Ähli kuponlar boýunça' },
    'Kod, dükkan veya telefon ara...': { tr: 'Kupon kodu, işletme veya telefon ara...', ru: 'Поиск по коду, предприятию или телефону...', tk: 'Kupon kody, dükan ýa-da telefon boýunça gözleg...' },
    'Platform':                      { tr: 'Platform',                      ru: 'Платформа',                         tk: 'Platforma' },
    'Tüm Durum':                     { tr: 'Tüm Durumlar',                  ru: 'Все статусы',                       tk: 'Ähli ýagdaýlar' },
    'Onay':                          { tr: 'Onayda',                        ru: 'На проверке',                       tk: 'Tassyklama' },
    'Kupon Kodu':                    { tr: 'Kupon Kodu',                    ru: 'Промокод',                          tk: 'Kupon kody' },
    'Kapsam':                        { tr: 'Kapsam',                        ru: 'Область действия',                  tk: 'Gerimi' },
    'İndirim / Min.':                { tr: 'İndirim / Alt Limit',           ru: 'Скидка / Мин. заказ',               tk: 'Arzanladyş / Iň az' },
    'Maliyet Payı':                  { tr: 'Maliyet Paylaşımı',             ru: 'Распределение затрат',              tk: 'Çykdajy paýlanyşy' },
    'Kullanım & Bitiş':              { tr: 'Kullanım ve Bitiş',             ru: 'Использование и срок',              tk: 'Ulanylyşy we möhleti' },
    'Platform Geneli':               { tr: 'Platform Geneli',               ru: 'Вся платформа',                     tk: 'Ähli platforma' },
    'Dükkan Onayında':               { tr: 'İşletme Onayında',              ru: 'На согласовании предприятия',       tk: 'Dükan tassyklamasynda' },
    'Süresiz':                       { tr: 'Süresiz',                       ru: 'Бессрочно',                         tk: 'Möhletsiz' },
    'Bu filtrede kupon bulunamadı.': { tr: 'Bu ölçütte kupon bulunamadı.',  ru: 'По данному фильтру купоны не найдены.', tk: 'Bu süzgüçde kupon tapylmady.' },
    'Kuponu İptal Et':               { tr: 'Kuponu İptal Et',               ru: 'Отменить купон',                    tk: 'Kupony ýatyrmak' },
    'Kupon Ayarla & Oluştur':        { tr: 'Kupon Oluştur',                 ru: 'Настроить и создать купон',         tk: 'Kupon düzmek we döretmek' },
    'Platform Kampanyaları':         { tr: 'Platform Kampanyaları',         ru: 'Акции платформы',                   tk: 'Platforma aksiýalary' },
    'Flaş Takvim':                   { tr: 'Süreli Kampanya Takvimi',       ru: 'Расписание краткосрочных акций',    tk: 'Gysga möhletli aksiýa tertibi' },
    'Ortak Talepler':                { tr: 'Ortak Kampanya Talepleri',      ru: 'Запросы на совместные акции',       tk: 'Bilelikdäki aksiýa ýüzlenmeleri' },
    'Katılan Dükkanlar':             { tr: 'Katılan İşletmeler',            ru: 'Участвующие предприятия',           tk: 'Gatnaşýan dükanlar' },
    'Henüz katılan yok':             { tr: 'Henüz katılım yok',             ru: 'Участников пока нет',               tk: 'Häzirlikçe gatnaşan ýok' },
    'Kupon ROI Ölçer':               { tr: 'Kupon Getiri Analizi',          ru: 'Эффективность купонов',             tk: 'Kupon netijeliligi' },
    'Sarga Plus':                    { tr: 'Sarga Plus',                    ru: 'Sarga Plus',                        tk: 'Sarga Plus' },
    'Hoş Geldin & Geri Kazanım':     { tr: 'Karşılama ve Geri Kazanım',     ru: 'Приветственные и возвратные акции', tk: 'Garşylama we gaýtaryp getirme' },
    'Kalkan & Cashback Vade':        { tr: 'Davet Koruması ve İade Süresi', ru: 'Защита рефералов и сроки возврата', tk: 'Çakylyk goragy we gaýtarym möhleti' },
    'Segment SMS & Sepet Eşiği':     { tr: 'Hedefli SMS ve Sepet Eşiği',    ru: 'Сегментные SMS и порог корзины',    tk: 'Topar SMS we sebet çägi' },
    'Toplam İndirim Maliyeti':       { tr: 'Toplam İndirim Maliyeti',       ru: 'Общие расходы на скидки',           tk: 'Jemi arzanladyş çykdajysy' },
    'Kupon Kaynaklı Ciro':           { tr: 'Kupon Kaynaklı Ciro',           ru: 'Оборот по купонам',                 tk: 'Kupon arkaly dolanyşyk' },
    'Genel Kampanya ROI':            { tr: 'Genel Kampanya Getirisi',       ru: 'Общая окупаемость акций',           tk: 'Aksiýalaryň umumy netijeliligi' },
    'Düşük Verimli Kupon':           { tr: 'Düşük Verimli Kuponlar',        ru: 'Малоэффективные купоны',            tk: 'Pes netijeli kuponlar' },
    'Kupon':                         { tr: 'Kupon',                         ru: 'Купон',                             tk: 'Kupon' },
    'Kullanım':                      { tr: 'Kullanım',                      ru: 'Использований',                     tk: 'Ulanylyşy' },
    'Tahmini Ciro':                  { tr: 'Tahmini Ciro',                  ru: 'Расчётный оборот',                  tk: 'Çaklama dolanyşyk' },
    'İndirim Maliyeti':              { tr: 'İndirim Maliyeti',              ru: 'Затраты на скидку',                 tk: 'Arzanladyş çykdajysy' },
    'ROI':                           { tr: 'Getiri',                        ru: 'Окупаемость',                       tk: 'Netijelilik' },
    'Trend Aramalar':                { tr: 'En Çok Aranan Ürünler',         ru: 'Популярные поисковые запросы',      tk: 'Iň köp gözlenen harytlar' },
    'Dükkanlara Duyur':              { tr: 'İşletmelere Duyur',             ru: 'Сообщить предприятиям',             tk: 'Dükanlara habar bermek' },
    'Çapraz Satış':                  { tr: 'Tamamlayıcı Ürün Önerileri',    ru: 'Сопутствующие рекомендации',        tk: 'Goşmaça haryt teklipleri' },
    'Hoş Geldin Serisi':             { tr: 'İlk 3 Sipariş Karşılama Serisi', ru: 'Приветственная серия на 3 заказа', tk: 'Ilkinji 3 sargyt garşylamasy' },
    'Geri Kazanım':                  { tr: 'Otomatik Geri Kazanım SMS',     ru: 'Автоматические возвратные SMS',     tk: 'Awtomatiki gaýtaryp getirme SMS' },
    'Referans Kalkanı':              { tr: 'Davet Usulsüzlüğü Koruması',    ru: 'Защита реферальной программы',      tk: 'Çakylyk bozulma goragy' },
    'Cashback Vadesi':               { tr: 'Nakit İade Geçerlilik Süresi',  ru: 'Срок действия возврата средств',    tk: 'Pul gaýtarymynyň möhleti' },
    'Segment SMS':                   { tr: 'Hedefli SMS Planlayıcı',        ru: 'Планировщик целевых SMS',           tk: 'Topar SMS meýilnamalaşdyryjy' },
    'Sepet Eşiği':                   { tr: 'Ücretsiz Teslimat Sepet Eşiği', ru: 'Порог бесплатной доставки',         tk: 'Mugt eltip bermek sebet çägi' },

    // Vitrin CMS
    'Banner & Slider':               { tr: 'Afiş ve Vitrin Şeridi',         ru: 'Баннеры и слайдер',                 tk: 'Bannerler we slaýder' },
    'Sponsorlu Vitrin':              { tr: 'Öne Çıkarılan İşletmeler',      ru: 'Продвигаемые предприятия',          tk: 'Öňe çykarylan dükanlar' },
    'Ana Sayfa & Raflar':            { tr: 'Ana Sayfa ve Vitrin Rafları',   ru: 'Главная страница и подборки',       tk: 'Baş sahypa we tekjeler' },
    'Arama Sabitleme':               { tr: 'Arama Sonucu Sabitleme',        ru: 'Закрепление в поиске',              tk: 'Gözlegde berkitmek' },
    'Yeni Banner':                   { tr: 'Yeni Afiş',                     ru: 'Новый баннер',                      tk: 'Täze banner' },
    'Sponsorlu Paket Ata':           { tr: 'Öne Çıkarma Paketi Tanımla',    ru: 'Назначить продвижение',             tk: 'Öňe çykarmak bukjasyny bellemek' },
    'Arama Sabitle':                 { tr: 'Arama Kelimesi Sabitle',        ru: 'Закрепить запрос',                  tk: 'Gözleg sözüni berkitmek' },
    'Bölüm Sırası':                  { tr: 'Bölüm Sıralaması',              ru: 'Порядок блоков',                    tk: 'Bölümleriň tertibi' },
    'Vitrin Rafları':                { tr: 'Vitrin Koleksiyonları',         ru: 'Тематические подборки',             tk: 'Witrina ýygyndylary' },
    'Saatlik & Özel Gün':            { tr: 'Saatlik Sıralama ve Özel Günler', ru: 'Почасовой приоритет и события',   tk: 'Sagatlaýyn tertip we baýramlar' },
    'Mahalle & Teslimat Tarifeleri': { tr: 'Bölge ve Teslimat Tarifeleri',  ru: 'Районы и тарифы доставки',          tk: 'Etraplar we eltip bermek nyrhlary' },
    'Raf Ekle':                      { tr: 'Koleksiyon Ekle',               ru: 'Добавить подборку',                 tk: 'Ýygyndy goşmak' },
    'Saatlik Öncelik':               { tr: 'Saatlik Sektör Önceliği',       ru: 'Почасовой приоритет отраслей',      tk: 'Sagatlaýyn pudak ileri tutmasy' },
    'Özel Gün Teması':               { tr: 'Özel Gün Vitrin Teması',        ru: 'Тематическое оформление витрины',   tk: 'Baýramçylyk witrina bezegi' },
    'Standart Vitrin':               { tr: 'Standart Görünüm',              ru: 'Стандартная витрина',               tk: 'Adaty witrina' },
    'Ramazan & İftar Özel':          { tr: 'Ramazan ve İftar Özel',         ru: 'Рамадан и ифтар',                   tk: 'Remezan we agzaçar' },
    'Özel Gün (Çiçek & Hediye)':     { tr: 'Özel Günler (Çiçek ve Hediye)', ru: 'Праздничный день (цветы и подарки)', tk: 'Ýörite gün (gül we sowgat)' },
    'Bayram Paketleri':              { tr: 'Bayram Paketleri',              ru: 'Праздничные наборы',                tk: 'Baýramçylyk bukjalary' },
    'Saatlik Sıralamayı Yayınla':    { tr: 'Saatlik Sıralamayı Kaydet',     ru: 'Сохранить расписание',              tk: 'Sagatlaýyn tertibi saklamak' },
    'Düzenle / Uzat':                { tr: 'Düzenle / Uzat',                ru: 'Изменить / Продлить',               tk: 'Üýtgetmek / Uzaltmak' },
    'Pasif / Biten':                 { tr: 'Pasif / Süresi Dolan',          ru: 'Неактивные / Завершённые',          tk: 'Işjeň däl / Möhleti dolan' },
    'Sponsorlu':                     { tr: 'Öne Çıkarılan',                 ru: 'Продвигается',                      tk: 'Öňe çykarylan' },

    // İş Analitiği (BI)
    'Özet & Hedefler':               { tr: 'Özet ve Hedefler',              ru: 'Сводка и цели',                     tk: 'Gysgaça syn we maksatlar' },
    'Yoğunluk & Davranış':           { tr: 'Yoğunluk ve Müşteri Davranışı', ru: 'Нагрузка и поведение клиентов',     tk: 'Ýükleniş we müşderi hereketleri' },
    'Mahalle & Verimlilik':          { tr: 'Bölgeler ve Verimlilik',        ru: 'Районы и эффективность',            tk: 'Etraplar we netijelilik' },
    'PDF Özet':                      { tr: 'Yönetici Özeti (PDF)',          ru: 'Сводный отчёт (PDF)',               tk: 'Dolandyryş hasabaty (PDF)' },
    'Dönüşüm':                       { tr: 'Siparişe Dönüşüm Oranı',        ru: 'Конверсия в заказ',                 tk: 'Sargyda öwrüliş derejesi' },
    'Ort. Teslimat':                 { tr: 'Ortalama Teslimat Süresi',      ru: 'Среднее время доставки',            tk: 'Ortaça eltip bermek wagty' },
    'Kurye Tahmini':                 { tr: 'Yarınki Kurye Gereksinimi',     ru: 'Прогноз потребности в курьерах',    tk: 'Ertirki kurýer zerurlygy' },
    'Sipariş Yoğunluğu':             { tr: 'Saatlik ve Günlük Yoğunluk',    ru: 'Почасовая и дневная нагрузка',      tk: 'Sagatlaýyn we günlük ýükleniş' },
    'İptal Nedenleri':               { tr: 'İptal Nedenleri Dağılımı',      ru: 'Распределение причин отмен',        tk: 'Ýatyrmak sebäpleriniň paýlanyşy' },
    'Bulunamayan Ürünler':           { tr: 'Sonuçsuz Kalan Aramalar',       ru: 'Ненайденные товары в поиске',       tk: 'Tapylmadyk gözleg harytlary' },
    'Birlikte Alınanlar':            { tr: 'Birlikte En Sık Alınan Ürünler', ru: 'Часто покупаемые вместе товары',   tk: 'Bilelikde köp alynýan harytlar' },
    'Mahalle Analizi':               { tr: 'Bölge Bazlı Talep ve Süre Analizi', ru: 'Анализ спроса и доставки по районам', tk: 'Etraplar boýunça isleg we wagt seljermesi' },
    'Sipariş Hunisi':                { tr: 'Sipariş Tamamlama Aşamaları',   ru: 'Воронка оформления заказов',        tk: 'Sargyt tamamlanyş basgançaklary' },
    'Tekrar Sipariş':                { tr: 'Aylık Tekrar Sipariş Oranı',    ru: 'Повторные заказы по месяцам',       tk: 'Aýlyk gaýtalanýan sargyt derejesi' },
    'Sektör Özeti':                  { tr: 'Sektör Bazlı Satış Özeti',      ru: 'Продажи и средний чек по отраслям', tk: 'Pudaklar boýunça satuw syny' },
    'Analiz Haritasını Aç':          { tr: 'Analiz Haritasını Aç',          ru: 'Открыть аналитическую карту',       tk: 'Analitika kartasyny açmak' },
    'Dükkan Teslimat Süresi & Zam Etkisi': { tr: 'İşletme Teslimat Süreleri', ru: 'Соблюдение сроков доставки',      tk: 'Dükanlaryň eltip bermek möhleti' },
    'Kurye Verimliliği (Son 7 Gün)': { tr: 'Kurye Verimliliği (Son 7 Gün)', ru: 'Эффективность курьеров (7 дней)',   tk: 'Kurýer netijeliligi (soňky 7 gün)' },
    'Aylık Hedef (m.)':              { tr: 'Aylık Hedef (m.)',              ru: 'Цель на месяц (ман.)',              tk: 'Aýlyk maksat (m.)' },
    'Müşteri Kazanım Maliyeti (m.)': { tr: 'Müşteri Kazanım Maliyeti (m.)', ru: 'Стоимость привлечения клиента (ман.)', tk: 'Müşderi çekmek çykdajysy (m.)' },
    '1. Sepet Dolduranlar':          { tr: '1. Sepet Oluşturanlar',         ru: '1. Сформированные корзины',         tk: '1. Sebet dolduranlar' },
    '2. Siparişe Dönenler':          { tr: '2. Sipariş Oluşturanlar',       ru: '2. Оформленные заказы',             tk: '2. Sargyt edenler' },
    '3. İptalsiz Geçerli Sipariş':   { tr: '3. İptal Edilmeyen Siparişler', ru: '3. Заказы без отмены',              tk: '3. Ýatyrylmadyk sargytlar' },
    '4. Teslim Edilen':              { tr: '4. Teslim Edilenler',           ru: '4. Успешно доставленные',           tk: '4. Gowşurylanlar' },
    'Geçerli Sipariş':               { tr: 'Geçerli Sipariş',               ru: 'Выполненные заказы',                tk: 'Ýerine ýetirilen sargyt' },
    'Toplam Ciro':                   { tr: 'Toplam Ciro',                   ru: 'Общий оборот',                      tk: 'Jemi dolanyşyk' },
    'Ay':                            { tr: 'Ay',                            ru: 'Месяц',                             tk: 'Aý' },
    'Müşteri Sayısı':                { tr: 'Müşteri Sayısı',                ru: 'Количество клиентов',               tk: 'Müşderi sany' },
    'Tekrar Gelen':                  { tr: 'Tekrar Sipariş Veren',          ru: 'Повторные клиенты',                 tk: 'Gaýtadan gelenler' },
    '30g Değişim':                   { tr: '30 Günlük Değişim',             ru: 'Изменение за 30 дн.',               tk: '30 günlük üýtgeşme' },
    'Genişleme Fırsatı':             { tr: 'Genişleme Potansiyeli',         ru: 'Потенциал роста',                   tk: 'Giňelmek mümkinçiligi' },
    'Gün':                           { tr: 'Gün',                           ru: 'День',                              tk: 'Gün' },
    'Veri birikiyor.':               { tr: 'Veri birikmektedir.',           ru: 'Данные накапливаются.',             tk: 'Maglumat ýygnanýar.' },
    'İptal kaydı yok.':              { tr: 'İptal kaydı bulunmamaktadır.',  ru: 'Отменённых заказов нет.',           tk: 'Ýatyrylan sargyt ýok.' },

    // Operasyon, Duyuru, Destek, Güvenlik, Hukuk, Ekip, Sistem
    'Duyuru & Bakım':                { tr: 'Duyurular ve Bakım',            ru: 'Объявления и обслуживание',         tk: 'Bildirişler we tehniki hyzmat' },
    'Duyurular':                     { tr: 'Duyurular',                     ru: 'Объявления',                        tk: 'Bildirişler' },
    'Destek & Fikir':                { tr: 'Destek ve Öneriler',            ru: 'Поддержка и предложения',           tk: 'Goldaw we teklipler' },
    'Güvenlik & Ekip':               { tr: 'Güvenlik, Hukuk ve Ekip',       ru: 'Безопасность, право и команда',     tk: 'Howpsuzlyk, hukuk we topar' },
    'Sistem':                        { tr: 'Sistem ve Altyapı',             ru: 'Система и инфраструктура',          tk: 'Ulgam we üpjünçilik' },
    'İşlem Kaydı':                   { tr: 'Denetim Günlüğü',               ru: 'Журнал операций',                   tk: 'Amallar žurnaly' },
    'Vardiya Notları':               { tr: 'Ekip İçi Vardiya Notları',      ru: 'Внутренние заметки смены',          tk: 'Topar içi çalşyk bellikleri' },
    'Genel Duyuru':                  { tr: 'Genel Portal Duyuruları',       ru: 'Общие объявления для порталов',     tk: 'Umumy portal bildirişleri' },
    'Dükkan Mesajları':              { tr: 'İşletmelere Özel Mesajlar',     ru: 'Адресные сообщения предприятиям',   tk: 'Dükanlara ýörite hatlar' },
    'Sürüm Notları':                 { tr: 'Sürüm ve Güncelleme Notları',   ru: 'Заметки о версиях и обновлениях',   tk: 'Wersiýa we täzeleniş bellikleri' },
    'Bakım Modu':                    { tr: 'Planlı Bakım Modu',             ru: 'Режим технического обслуживания',   tk: 'Meýilnamalaýyn tehniki hyzmat' },
    'Portallara Ayrı Yaz':           { tr: 'Portallara Ayrı Metin Yaz',     ru: 'Раздельный текст по порталам',      tk: 'Portallara aýratyn ýazmak' },
    'Tek Metne Dön':                 { tr: 'Ortak Metne Dön',               ru: 'Единый текст',                      tk: 'Umumy tekste gaýtmak' },
    'Hedef Portallar (Seçilmeyenlere gitmez)': { tr: 'Hedef Portallar',     ru: 'Целевые порталы',                   tk: 'Nyşana portallar' },
    'Müşteri Vitrini':               { tr: 'Müşteri Uygulaması',            ru: 'Клиентская витрина',                tk: 'Müşderi witrinasy' },
    'Dükkan Paneli':                 { tr: 'İşletme Paneli',                ru: 'Панель предприятия',                tk: 'Dükan paneli' },
    'Kurye Portalı':                 { tr: 'Kurye Uygulaması',              ru: 'Портал курьера',                    tk: 'Kurýer portaly' },
    'Duyuru Metni':                  { tr: 'Duyuru Metni',                  ru: 'Текст объявления',                  tk: 'Bildiriş teksti' },
    'Duyuru Yayın Süresi':           { tr: 'Yayın Süresi',                  ru: 'Срок публикации',                   tk: 'Ýaýlym möhleti' },
    'Süresiz (Ben Kaldırana Kadar)': { tr: 'Süresiz (Elle Kaldırılana Kadar)', ru: 'Бессрочно (до ручного отключения)', tk: 'Möhletsiz (aýrylýança)' },
    '2 Saat Sonra Otomatik Kapan':   { tr: '2 Saat Sonra Otomatik Kapat',   ru: 'Автоотключение через 2 часа',       tk: '2 sagatdan awtomatiki ýapylsyn' },
    '6 Saat Sonra Otomatik Kapan':   { tr: '6 Saat Sonra Otomatik Kapat',   ru: 'Автоотключение через 6 часов',      tk: '6 sagatdan awtomatiki ýapylsyn' },
    '24 Saat Sonra Otomatik Kapan':  { tr: '24 Saat Sonra Otomatik Kapat',  ru: 'Автоотключение через 24 часа',      tk: '24 sagatdan awtomatiki ýapylsyn' },
    '3 Gün Sonra Otomatik Kapan':    { tr: '3 Gün Sonra Otomatik Kapat',    ru: 'Автоотключение через 3 дня',        tk: '3 günden awtomatiki ýapylsyn' },
    'Mesaj Gönder':                  { tr: 'Mesaj Gönder',                  ru: 'Отправить сообщение',               tk: 'Hat ugratmak' },
    'Sürüm Notu Yayınla':            { tr: 'Sürüm Notu Yayınla',            ru: 'Опубликовать обновление',           tk: 'Täzeleniş belliklerini goýbermek' },
    'Sistem Normal Yayında':         { tr: 'Sistem Normal Çalışıyor',       ru: 'Система работает штатно',           tk: 'Ulgam adaty işleýär' },
    'BAKIM MODU AKTİF':              { tr: 'BAKIM MODU ETKİN',              ru: 'ИДЁТ ОБСЛУЖИВАНИЕ',                 tk: 'TEHNIKI HYZMAT IŞJEŇ' },
    'Bakım Modunu Başlat & Yayınla': { tr: 'Bakım Modunu Başlat',           ru: 'Включить режим обслуживания',       tk: 'Tehniki hyzmaty başlatmak' },
    'Bakımı Bitir · Normal Yayına Dön': { tr: 'Bakımı Sonlandır ve Yayına Dön', ru: 'Завершить обслуживание',       tk: 'Tehniki hyzmaty tamamlamak' },
    'Bakım Mesajını Güncelle':       { tr: 'Bakım Mesajını Güncelle',       ru: 'Обновить сообщение',                tk: 'Hyzmat hatyny täzelemek' },
    'İhtilaf Arşivi':                { tr: 'Uyuşmazlık Kayıtları',          ru: 'Архив споров',                      tk: 'Jedel kararlarynyň arhiwi' },
    'SLA & Kök Neden':               { tr: 'Hizmet Süresi ve Neden Analizi', ru: 'Нормативы и причины обращений',    tk: 'Möhlet we sebäp seljermesi' },
    'İtiraz':                        { tr: 'İtiraz',                        ru: 'Споры',                             tk: 'Närazylyklar' },
    'Yanıtla':                       { tr: 'Yanıtla',                       ru: 'Ответить',                          tk: 'Jogap bermek' },
    'Çözüldü İşaretle':              { tr: 'Çözümlendi Olarak İşaretle',    ru: 'Отметить как решённое',             tk: 'Çözüldi bellemek' },
    'Konu Etiketi':                  { tr: 'Konu Sınıfı',                   ru: 'Категория обращения',               tk: 'Mowzuk belligi' },
    'Seçilmedi':                     { tr: 'Seçilmedi',                     ru: 'Не выбрано',                        tk: 'Saýlanmady' },
    'Soğuk Yemek':                   { tr: 'Soğuk Teslimat',                ru: 'Холодное блюдо',                    tk: 'Sowuk tagam' },
    'Eksik Ürün':                    { tr: 'Eksik Ürün',                    ru: 'Недостающий товар',                 tk: 'Kem haryt' },
    'Dökülme':                       { tr: 'Hasarlı / Dökülmüş Ürün',       ru: 'Повреждение / пролив',              tk: 'Dökülen / zaýa' },
    'Kurye Tavrı':                   { tr: 'Kurye İletişimi',               ru: 'Поведение курьера',                 tk: 'Kurýeriň özüni alyp barşy' },
    'Geç Teslimat':                  { tr: 'Geç Teslimat',                  ru: 'Задержка доставки',                 tk: 'Gijigen gowşuryş' },
    'İncelendi İşaretle':            { tr: 'İncelendi Olarak İşaretle',     ru: 'Отметить просмотренным',            tk: 'Gözden geçirildi bellemek' },
    'İncelendi':                     { tr: 'İncelendi',                     ru: 'Просмотрено',                       tk: 'Gözden geçirildi' },
    'Canlı Sohbet Kanalları':        { tr: 'Anlık Mesajlaşma Kanalları',    ru: 'Каналы онлайн-чата',                tk: 'Göni söhbet kanallary' },
    '+ Sohbet Aç':                   { tr: 'Sohbet Başlat',                 ru: 'Начать чат',                        tk: 'Söhbet açmak' },
    'İhtilaf Kararı Ekle':           { tr: 'Uyuşmazlık Kararı Ekle',        ru: 'Добавить решение по спору',         tk: 'Jedel kararyny goşmak' },
    'Tüm Mağazalar':                 { tr: 'Tüm İşletmeler',                ru: 'Все предприятия',                   tk: 'Ähli dükanlar' },
    'Tüm Kararlar':                  { tr: 'Tüm Kararlar',                  ru: 'Все решения',                       tk: 'Ähli kararlar' },
    'Müşteri Haklı (İade)':          { tr: 'Müşteri Lehine (İade)',         ru: 'В пользу клиента (возврат)',        tk: 'Müşderiniň peýdasyna (gaýtarym)' },
    'Dükkan Haklı':                  { tr: 'İşletme Lehine',                ru: 'В пользу предприятия',              tk: 'Dükanyň peýdasyna' },
    'Kurye Kusurlu':                 { tr: 'Kurye Sorumlu',                 ru: 'По вине курьера',                   tk: 'Kurýer jogapkär' },
    'Ortak Uzlaşma':                 { tr: 'Karşılıklı Uzlaşma',            ru: 'Взаимное урегулирование',           tk: 'Özara ylalaşyk' },
    'Ortalama CSAT':                 { tr: 'Ortalama Memnuniyet Puanı',     ru: 'Средняя оценка поддержки',          tk: 'Ortaça kanagatlanma bahasy' },
    'Ort. İlk Yanıt':                { tr: 'Ortalama İlk Yanıt Süresi',     ru: 'Среднее время первого ответа',      tk: 'Ilkinji jogabyň ortaça wagty' },
    'Şikayetler / Çözülen':          { tr: 'Toplam / Çözümlenen Talep',     ru: 'Всего / решено обращений',          tk: 'Jemi / çözülen ýüzlenmeler' },
    'Açık VIP Talep':                { tr: 'Açık Öncelikli Talepler',       ru: 'Открытые приоритетные обращения',   tk: 'Açyk ýörite ýüzlenmeler' },
    'Şikayet Kök Neden Dağılımı':    { tr: 'Talep Nedenleri Dağılımı',      ru: 'Распределение причин обращений',    tk: 'Ýüzlenme sebäpleriniň paýlanyşy' },
    'Temsilci Çözüm & CSAT Karnesi': { tr: 'Temsilci Çözüm Performansı',    ru: 'Показатели специалистов поддержки', tk: 'Hünärmenleriň çözgüt görkezijisi' },
    'Güvenlik & KVKK':               { tr: 'Güvenlik ve Veri Koruma',       ru: 'Безопасность и защита данных',      tk: 'Howpsuzlyk we maglumat goragy' },
    'Hukuki Metinler':               { tr: 'Hukuki Sözleşmeler',            ru: 'Правовые документы',                tk: 'Hukuk resminamalary' },
    'SMS & Özellikler':              { tr: 'SMS ve Sistem Özellikleri',     ru: 'SMS и функции системы',             tk: 'SMS we ulgam mümkinçilikleri' },
    'Ekip & Yetki':                  { tr: 'Yönetim Ekibi ve Yetkiler',     ru: 'Команда и права доступа',           tk: 'Topar we ygtyýarlyklar' },
    'Cihazlar, Oturum & Erişim':     { tr: 'Cihazlar, Oturumlar ve Erişim', ru: 'Устройства, сеансы и доступ',       tk: 'Enjamlar, seanslar we giriş' },
    'Suistimal Kalkanları':          { tr: 'Usulsüzlük Önleme Kuralları',   ru: 'Защита от злоупотреблений',         tk: 'Bozulmalardan gorag kadalary' },
    'KVKK Talepleri':                { tr: 'Kişisel Veri Talepleri',        ru: 'Запросы по персональным данным',    tk: 'Şahsy maglumat ýüzlenmeleri' },
    'Yalnızca Onaylı Admin Cihazları':{ tr: 'Yalnızca Onaylı Yönetici Cihazları', ru: 'Только доверенные устройства', tk: 'Diňe tassyklanan dolandyryjy enjamlary' },
    'CSV / Müşteri Dışa Aktarma İzni':{ tr: 'Veri Dışa Aktarma Yetkisi',    ru: 'Право на экспорт данных (CSV)',     tk: 'Maglumat eksport ygtyýary' },
    'Serbest':                       { tr: 'Serbest',                       ru: 'Свободный',                         tk: 'Erkin' },
    'Kısıt Açık':                    { tr: 'Kısıtlı',                       ru: 'Ограничено',                        tk: 'Çäklendirilen' },
    'Sadece Süper Admin':            { tr: 'Yalnızca Üst Yönetici',         ru: 'Только главный администратор',      tk: 'Diňe baş dolandyryjy' },
    'Tüm Roller':                    { tr: 'Tüm Roller',                    ru: 'Все роли',                          tk: 'Ähli wezipeler' },
    'Onaylı Yap':                    { tr: 'Onayla',                        ru: 'Сделать доверенным',                tk: 'Tassyklamak' },
    'Onayı Kaldır':                  { tr: 'Onayı Kaldır',                  ru: 'Отозвать доверие',                  tk: 'Tassyklamany aýyrmak' },
    'Sonlandır':                     { tr: 'Sonlandır',                     ru: 'Завершить',                         tk: 'Tamamlamak' },
    'Nakit Hız Kalkanı':             { tr: 'Kapıda Nakit Sıklık Koruması',  ru: 'Контроль частоты наличных заказов', tk: 'Nagt sargyt ýygylyk goragy' },
    'Danışıklı İşlem':               { tr: 'İşletme–Kurye Uyum Denetimi',   ru: 'Контроль сговора (предприятие–курьер)', tk: 'Dükan–kurýer ylalaşyk gözegçiligi' },
    'Suistimal Kalkanlarını Kaydet': { tr: 'Koruma Kurallarını Kaydet',     ru: 'Сохранить правила защиты',          tk: 'Gorag kadalaryny saklamak' },
    'Yeni KVKK Görevi Ekle':         { tr: 'Yeni Veri Talebi Ekle',         ru: 'Добавить запрос по данным',         tk: 'Täze maglumat ýüzlenmesini goşmak' },
    'Sözleşmeler':                   { tr: 'Sözleşmeler',                   ru: 'Документы',                         tk: 'Şertnamalar' },
    'Kullanıcı Sözleşmesi':          { tr: 'Kullanıcı Sözleşmesi',          ru: 'Пользовательское соглашение',       tk: 'Ulanyjy şertnamasy' },
    'Gizlilik Politikası (KVKK)':    { tr: 'Gizlilik Politikası',           ru: 'Политика конфиденциальности',       tk: 'Gizlinlik syýasaty' },
    'Satıcı / İş Ortağı Sözleşmesi': { tr: 'İş Ortağı Sözleşmesi',          ru: 'Договор с партнёрами',              tk: 'Hyzmatdaşlyk şertnamasy' },
    'Sürüm Numarası':                { tr: 'Sürüm Numarası',                ru: 'Номер версии',                      tk: 'Wersiýa belgisi' },
    'Güncelleme Türü':               { tr: 'Onay Gereksinimi',              ru: 'Тип обновления',                    tk: 'Täzeleniş görnüşi' },
    'Sürümü Onayla & Yayınla':       { tr: 'Sürümü Onayla ve Yayınla',      ru: 'Утвердить и опубликовать',          tk: 'Wersiýany tassyklamak we goýbermek' },
    'Sözleşme Onayları':             { tr: 'Sözleşme Onay Kayıtları',       ru: 'Журнал согласий',                   tk: 'Şertnama tassyklama ýazgylary' },
    'SMS Şablonları':                { tr: 'SMS Bildirim Şablonları',       ru: 'Шаблоны SMS-уведомлений',           tk: 'SMS habarnama şablonlary' },
    'Şablonu Kaydet & Yayınla':      { tr: 'Şablonu Kaydet',                ru: 'Сохранить шаблон',                  tk: 'Şablony saklamak' },
    'Özellikler & Filtre':           { tr: 'Sistem Özellikleri ve Filtre',  ru: 'Функции системы и фильтр слов',     tk: 'Ulgam aýratynlyklary we süzgüç' },
    'Kataloğu Tara':                 { tr: 'Kataloğu Tara',                 ru: 'Проверить каталог',                 tk: 'Katalogy barlamak' },
    'Yeni Yönetici':                 { tr: 'Yeni Yönetici',                 ru: 'Новый администратор',               tk: 'Täze dolandyryjy' },
    'Acil Kurtarma':                 { tr: 'Kurucu Acil Kurtarma Anahtarı', ru: 'Резервный ключ восстановления',     tk: 'Gyssagly dikeldiş açary' },
    'Kurtarma Anahtarı Oluştur':     { tr: 'Kurtarma Anahtarı Oluştur',     ru: 'Создать ключ восстановления',       tk: 'Dikeldiş açaryny döretmek' },
    'Kurtarma Anahtarını Yenile':    { tr: 'Kurtarma Anahtarını Yenile',    ru: 'Обновить ключ восстановления',      tk: 'Dikeldiş açaryny täzelemek' },
    'Sistem & Yedek':                { tr: 'Sistem ve Yedekleme',           ru: 'Система и резервирование',          tk: 'Ulgam we ätiýaçlandyrma' },
    'Hata Radarı':                   { tr: 'Hata ve Anomali İzleme',        ru: 'Мониторинг ошибок',                 tk: 'Näsazlyk gözegçiligi' },
    'Otomasyon':                     { tr: 'Otomatik Kurallar',             ru: 'Автоматизация',                     tk: 'Awtomatlaşdyrma' },
    'Sandbox':                       { tr: 'Test Ortamı',                   ru: 'Тестовая среда',                    tk: 'Synag gurşawy' },
    'Hız & Yerel Dosya':             { tr: 'Performans ve Yerel Dosyalar',  ru: 'Скорость и локальные файлы',        tk: 'Tizlik we ýerli faýllar' },
    'Yedekleme':                     { tr: 'Şifreli Yedekleme',             ru: 'Резервное копирование',             tk: 'Ätiýaçlyk nusga' },
    'Webhook & Güncelleme':          { tr: 'Harici Bağlantılar ve Sürüm',   ru: 'Вебхуки и сигнал обновления',       tk: 'Daşarky baglanyşyk we täzeleniş' },
    'Anomali Radarı':                { tr: 'Katalog ve Bağlantı İzleme',    ru: 'Мониторинг аномалий каталога',      tk: 'Katalog we baglanyşyk gözegçiligi' },
    'Görsel Denetçi':                { tr: 'Görsel Kalite ve Bağlantı Denetimi', ru: 'Проверка изображений',         tk: 'Surat hiliniň barlagy' },
    'Hata Kayıtları':                { tr: 'Portal Hata Kayıtları',         ru: 'Журнал ошибок порталов',            tk: 'Portal näsazlyk ýazgylary' },
    'Taramayı Başlat':               { tr: 'Taramayı Başlat',               ru: 'Начать проверку',                   tk: 'Barlagy başlatmak' },
    'Tümünü Temizle':                { tr: 'Tümünü Temizle',                ru: 'Очистить всё',                      tk: 'Ählisini arassalamak' },
    'Yeni Kural Ekle':               { tr: 'Yeni Kural Ekle',               ru: 'Добавить правило',                  tk: 'Täze kada goşmak' },
    'Kurulum Dosyası (.bat) İndir':  { tr: 'Yerel Kurulum Dosyasını İndir', ru: 'Скачать локальный установщик (.bat)', tk: 'Ýerli gurnama faýlyny (.bat) ýüklemek' },
    'Şifreli Yedek Al':              { tr: 'Şifreli Yedek Al',              ru: 'Создать зашифрованную копию',       tk: 'Şifrlendirilen nusga almak' },
    'Hızlı JSON':                    { tr: 'JSON Yedeği İndir',             ru: 'Быстрый экспорт JSON',              tk: 'Çalt JSON ýüklemek' },
    'Güncelleme Bildir':             { tr: 'Güncelleme Sinyali Gönder',     ru: 'Отправить сигнал обновления',       tk: 'Täzeleniş duýduryşyny ugratmak' },
    '+ Webhook Ekle':                { tr: '+ Bağlantı Ekle',               ru: '+ Добавить вебхук',                 tk: '+ Baglanyşyk goşmak' },
    'Sandbox Modunu Başlat':         { tr: 'Test Ortamını Başlat',          ru: 'Включить тестовую среду',           tk: 'Synag gurşawyny açmak' },
    'Testi Bitir & Canlıya Dön':     { tr: 'Testi Bitir ve Çalışma Moduna Dön', ru: 'Завершить тест и вернуться',    tk: 'Synagy tamamlamak we gaýtmak' },
    'Tüm Alanlar':                   { tr: 'Tüm Bölümler',                  ru: 'Все разделы',                       tk: 'Ähli bölümler' },
    'Tüm Yöneticiler':               { tr: 'Tüm Yöneticiler',               ru: 'Все администраторы',                tk: 'Ähli dolandyryjylar' },
    'Alan':                          { tr: 'Bölüm',                         ru: 'Раздел',                            tk: 'Bölüm' },
    'İşlem & Detay':                 { tr: 'İşlem ve Ayrıntı',              ru: 'Действие и описание',               tk: 'Amal we jikme-jiklik' },
    'Yönetici':                      { tr: 'Yönetici',                      ru: 'Администратор',                     tk: 'Dolandyryjy' },
    'Sipariş & Filo':                { tr: 'Sipariş ve Filo',               ru: 'Заказы и курьеры',                  tk: 'Sargyt we kurýerler' },
    'Dükkan & Katalog':              { tr: 'İşletme ve Katalog',            ru: 'Предприятия и каталог',             tk: 'Dükan we katalog' },
    'Kampanya & CMS':                { tr: 'Kampanya ve Vitrin',            ru: 'Акции и витрина',                   tk: 'Aksiýa we witrina' },
    'Sistem & Güvenlik':             { tr: 'Sistem ve Güvenlik',            ru: 'Система и безопасность',            tk: 'Ulgam we howpsuzlyk' },
    'İşlem, yönetici veya detay ara...': { tr: 'İşlem, yönetici veya ayrıntı ara...', ru: 'Поиск по действию, администратору или описанию...', tk: 'Amal, dolandyryjy ýa-da jikme-jiklik boýunça gözleg...' },

    // Ortak Toast Bildirimleri ve Örnek Metinler
    'Güncellendi':                   { tr: 'Veriler güncellendi',           ru: 'Данные обновлены',                  tk: 'Maglumatlar täzelendi' },
    'Sipariş güncellendi':           { tr: 'Sipariş bilgileri güncellendi', ru: 'Данные заказа обновлены',           tk: 'Sargyt maglumatlary täzelendi' },
    'Ürün onaylandı':                { tr: 'Ürün onaylandı ve yayına alındı', ru: 'Товар одобрен и опубликован',     tk: 'Haryt tassyklandy we ýaýlyma goýberildi' },
    'Ürün reddedildi':               { tr: 'Ürün reddedildi',               ru: 'Товар отклонён',                    tk: 'Haryt ret edildi' },
    'Profil değişikliği onaylandı ve yayınlandı': { tr: 'Profil değişikliği onaylandı ve yayınlandı', ru: 'Изменения профиля одобрены и опубликованы', tk: 'Profil üýtgeşmesi tassyklandy we goýberildi' },
    'Profil değişikliği reddedildi': { tr: 'Profil değişikliği reddedildi', ru: 'Изменения профиля отклонены',       tk: 'Profil üýtgeşmesi ret edildi' },
    'Komisyon şablonları kaydedildi':{ tr: 'Komisyon oranları kaydedildi',  ru: 'Ставки комиссий сохранены',         tk: 'Komissiýa derejeleri saklandy' },
    'Teslimat ve kurye tarifeleri kaydedildi': { tr: 'Teslimat ve kurye tarifeleri kaydedildi', ru: 'Тарифы доставки и курьеров сохранены', tk: 'Eltip bermek we kurýer nyrhlary saklandy' },
    'Vergi, ödül ve iptal ücreti kaydedildi':  { tr: 'Vergi, ödül ve iptal bedeli kaydedildi', ru: 'Налоги, поощрения и плата за отмену сохранены', tk: 'Salgyt, sylag we ýatyrma tölegi saklandy' },
    'Kurye kaydedildi':              { tr: 'Kurye kaydı oluşturuldu',       ru: 'Курьер добавлен',                   tk: 'Kurýer hasaba alyndy' },
    'Kurye sicili güncellendi':      { tr: 'Kurye bilgileri güncellendi',   ru: 'Данные курьера обновлены',          tk: 'Kurýer maglumatlary täzelendi' },
    'Kurye kalıcı olarak silindi':   { tr: 'Kurye kaydı silindi',           ru: 'Курьер удалён',                     tk: 'Kurýer pozuldy' },
    'Başvuru kaydedildi':            { tr: 'Başvuru kaydedildi',            ru: 'Заявка сохранена',                  tk: 'Ýüzlenme saklandy' },
    'Başvuru reddedildi':            { tr: 'Başvuru reddedildi',            ru: 'Заявка отклонена',                  tk: 'Ýüzlenme ret edildi' },
    'Kupon silindi':                 { tr: 'Kupon silindi',                 ru: 'Купон удалён',                      tk: 'Kupon pozuldy' },
    'Kupon aktif edildi':            { tr: 'Kupon etkinleştirildi',         ru: 'Купон активирован',                 tk: 'Kupon işjeňleşdirildi' },
    'Kupon durduruldu':              { tr: 'Kupon devre dışı bırakıldı',    ru: 'Купон приостановлен',               tk: 'Kupon togtadyldy' },
    'Banner yayınlandı':             { tr: 'Afiş yayınlandı',               ru: 'Баннер опубликован',                tk: 'Banner ýaýlyma goýberildi' },
    'Banner güncellendi':            { tr: 'Afiş güncellendi',              ru: 'Баннер обновлён',                   tk: 'Banner täzelendi' },
    'Banner silindi':                { tr: 'Afiş silindi',                  ru: 'Баннер удалён',                     tk: 'Banner pozuldy' },
    'Gider silindi':                 { tr: 'Gider kaydı silindi',           ru: 'Расход удалён',                     tk: 'Çykdajy pozuldy' },
    'Gider buluta kaydedildi':       { tr: 'Gider kaydı oluşturuldu',       ru: 'Расход сохранён',                   tk: 'Çykdajy ýatda saklandy' },
    'Talep çözüldü olarak işaretlendi': { tr: 'Talep çözümlendi olarak işaretlendi', ru: 'Обращение отмечено как решённое', tk: 'Ýüzlenme çözüldi diýlip bellendi' },
    'Şifre ve giriş ekranı şu an kapalı': { tr: 'Oturum kilidi geliştirme ortamında devre dışıdır.', ru: 'Экран входа отключён в режиме разработки.', tk: 'Giriş ekrany häzir öçürilen.' },
    'Balkanabat Pilav Evi':          { tr: 'Balkanabat Pilav Evi',          ru: 'Дом плова «Балканабат»',            tk: 'Balkanabat Palow Öýi' },
    'Hafta Sonu %20 Fırsatı':        { tr: 'Hafta Sonu %20 İndirimi',       ru: 'Скидка 20% в выходные',             tk: 'Dynç günleri %20 arzanladyş' },
    '50 m. üzeri ücretsiz teslimat': { tr: '50 m. üzeri ücretsiz teslimat', ru: 'Бесплатная доставка от 50 ман.',    tk: '50 m. ýokary mugt eltip bermek' },
    'Sunucu Kirası veya Kurye Çantası Alımı': { tr: 'Sunucu Kirası veya Ekipman Alımı', ru: 'Аренда сервера или закупка сумок', tk: 'Serwer kärendesi ýa-da enjam satyn almak' },
    'Hakediş ödemeniz hesabınıza aktarıldı.': { tr: 'Mutabakat ödemeniz hesabınıza aktarılmıştır.', ru: 'Выплата переведена на ваш счёт.', tk: 'Hasaplaşyk tölegiňiz hasabyňyza geçirildi.' },
    'Ürün tükendi / Müşteri vazgeçti': { tr: 'Ürün tükendi veya müşteri vazgeçti', ru: 'Товар закончился / отказ клиента', tk: 'Haryt gutardy / müşderi ýüz öwürdi' },
    'Karışık Pide':                  { tr: 'Karışık Pide',                  ru: 'Ассорти пиде',                      tk: 'Garyşyk pide' },
    'Tam Yağlı Süt 1 L':             { tr: 'Tam Yağlı Süt 1 L',             ru: 'Молоко цельное 1 л',                tk: 'Ýagly süýt 1 l' },
    'Özbek Pilavı':                  { tr: 'Özbek Pilavı',                  ru: 'Узбекский плов',                    tk: 'Özbek palowy' },
    'Termal Çanta #04, POS #02':     { tr: 'Termal Çanta #04, POS #02',     ru: 'Термосумка №04, терминал №02',      tk: 'Termo sumka №04, terminal №02' },
    'Balkanabat Merkez Meydan':      { tr: 'Balkanabat Merkez Meydanı',     ru: 'Центральная площадь Балканабата',   tk: 'Balkanabat merkezi meýdançasy' },
    'Magtymguly Caddesi':            { tr: 'Magtymguly Caddesi',            ru: 'Проспект Махтумкули',               tk: 'Magtymguly şaýoly' },
    'Bugün':                         { tr: 'Bugün',                         ru: 'Сегодня',                           tk: 'Şu gün' },
    'Dün':                           { tr: 'Dün',                           ru: 'Вчера',                             tk: 'Düýn' },
    'Pzt':                           { tr: 'Pzt',                           ru: 'Пн',                                tk: 'Du' },
    'Sal':                           { tr: 'Sal',                           ru: 'Вт',                                tk: 'Si' },
    'Çar':                           { tr: 'Çar',                           ru: 'Ср',                                tk: 'Ça' },
    'Per':                           { tr: 'Per',                           ru: 'Чт',                                tk: 'Pe' },
    'Cum':                           { tr: 'Cum',                           ru: 'Пт',                                tk: 'An' },
    'Cmt':                           { tr: 'Cmt',                           ru: 'Сб',                                tk: 'Şe' },
    'Paz':                           { tr: 'Paz',                           ru: 'Вс',                                tk: 'Ýe' },
    'Pazartesi':                     { tr: 'Pazartesi',                     ru: 'Понедельник',                       tk: 'Duşenbe' },
    'Salı':                          { tr: 'Salı',                          ru: 'Вторник',                           tk: 'Sişenbe' },
    'Çarşamba':                      { tr: 'Çarşamba',                      ru: 'Среда',                             tk: 'Çarşenbe' },
    'Perşembe':                      { tr: 'Perşembe',                      ru: 'Четверг',                           tk: 'Penşenbe' },
    'Cuma':                          { tr: 'Cuma',                          ru: 'Пятница',                           tk: 'Anna' },
    'Cumartesi':                     { tr: 'Cumartesi',                     ru: 'Суббота',                           tk: 'Şenbe' },
    'Pazar':                         { tr: 'Pazar',                         ru: 'Воскресенье',                       tk: 'Ýekşenbe' }
  });

  /* =========================================================================
   * FAZ 6: KAPSAMLI DİNAMİK ŞABLON KALIPLARI (TÜM DEĞİŞKENLİ METİNLER)
   * ========================================================================= */
  registerPatterns([
    // Zaman ifadeleri
    { re: /^(\d+)\s*dk önce$/i,   fn: (m, l) => l === 'ru' ? m[1] + ' мин. назад' : (l === 'tk' ? m[1] + ' min. öň' : m[1] + ' dk önce') },
    { re: /^(\d+)\s*sa önce$/i,   fn: (m, l) => l === 'ru' ? m[1] + ' ч. назад' : (l === 'tk' ? m[1] + ' sag. öň' : m[1] + ' sa önce') },
    { re: /^(\d+)\s*gün önce$/i,  fn: (m, l) => l === 'ru' ? m[1] + ' дн. назад' : (l === 'tk' ? m[1] + ' gün öň' : m[1] + ' gün önce') },
    { re: /^(\d+)\s*gün kaldı$/i, fn: (m, l) => l === 'ru' ? 'Осталось ' + m[1] + ' дн.' : (l === 'tk' ? m[1] + ' gün galdy' : m[1] + ' gün kaldı') },
    { re: /^(\d+)\s*dk$/i,        fn: (m, l) => l === 'ru' ? m[1] + ' мин.' : (l === 'tk' ? m[1] + ' min.' : m[1] + ' dk') },
    { re: /^(\d+)\s*dk!$/i,       fn: (m, l) => l === 'ru' ? m[1] + ' мин.!' : (l === 'tk' ? m[1] + ' min.!' : m[1] + ' dk!') },
    { re: /^(\d+)\s*sa$/i,        fn: (m, l) => l === 'ru' ? m[1] + ' ч.' : (l === 'tk' ? m[1] + ' sag.' : m[1] + ' sa') },
    { re: /^(\d+)\s*sn$/i,        fn: (m, l) => l === 'ru' ? m[1] + ' сек.' : (l === 'tk' ? m[1] + ' sek.' : m[1] + ' sn') },

    // Sayısal birimler
    { re: /^(\d+)\s*sipariş$/i,   fn: (m, l) => l === 'ru' ? m[1] + ' зак.' : (l === 'tk' ? m[1] + ' sargyt' : m[1] + ' sipariş') },
    { re: /^(\d+)\s*sip\.$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' зак.' : (l === 'tk' ? m[1] + ' sarg.' : m[1] + ' sip.') },
    { re: /^(\d+)\s*sip\.\/gün$/i, fn: (m, l) => l === 'ru' ? m[1] + ' зак./день' : (l === 'tk' ? m[1] + ' sarg./gün' : m[1] + ' sip./gün') },
    { re: /^(\d+)\s*teslim$/i,    fn: (m, l) => l === 'ru' ? m[1] + ' дост.' : (l === 'tk' ? m[1] + ' gowş.' : m[1] + ' teslim') },
    { re: /^(\d+)\s*iptal$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' отмен' : (l === 'tk' ? m[1] + ' ýatyryldy' : m[1] + ' iptal') },
    { re: /^(\d+)\s*dükkan$/i,    fn: (m, l) => l === 'ru' ? m[1] + ' предпр.' : (l === 'tk' ? m[1] + ' dükan' : m[1] + ' işletme') },
    { re: /^(\d+)\s*kurye$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' курьер.' : (l === 'tk' ? m[1] + ' kurýer' : m[1] + ' kurye') },
    { re: /^(\d+)\s*ürün$/i,      fn: (m, l) => l === 'ru' ? m[1] + ' тов.' : (l === 'tk' ? m[1] + ' haryt' : m[1] + ' ürün') },
    { re: /^(\d+)\s*kişi$/i,      fn: (m, l) => l === 'ru' ? m[1] + ' чел.' : (l === 'tk' ? m[1] + ' adam' : m[1] + ' kişi') },
    { re: /^(\d+)\s*kayıt$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' зап.' : (l === 'tk' ? m[1] + ' ýazgy' : m[1] + ' kayıt') },
    { re: /^(\d+)\s*paket$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' отпр.' : (l === 'tk' ? m[1] + ' bukja' : m[1] + ' paket') },
    { re: /^(\d+)\s*not$/i,       fn: (m, l) => l === 'ru' ? m[1] + ' зам.' : (l === 'tk' ? m[1] + ' bellik' : m[1] + ' not') },
    { re: /^(\d+)\s*kez$/i,       fn: (m, l) => l === 'ru' ? m[1] + ' раз' : (l === 'tk' ? m[1] + ' gezek' : m[1] + ' kez') },
    { re: /^(\d+)\s*sektör$/i,    fn: (m, l) => l === 'ru' ? m[1] + ' отрасл.' : (l === 'tk' ? m[1] + ' pudak' : m[1] + ' sektör') },
    { re: /^(\d+)\s*şehir$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' город.' : (l === 'tk' ? m[1] + ' şäher' : m[1] + ' şehir') },
    { re: /^(\d+)\s*yorum$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' отзыв.' : (l === 'tk' ? m[1] + ' teswir' : m[1] + ' yorum') },
    { re: /^(\d+)\s*işlem$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' опер.' : (l === 'tk' ? m[1] + ' amal' : m[1] + ' işlem') },
    { re: /^(\d+)\s*talep$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' обращ.' : (l === 'tk' ? m[1] + ' ýüzlenme' : m[1] + ' talep') },
    { re: /^(\d+)\s*arama$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' запрос.' : (l === 'tk' ? m[1] + ' gözleg' : m[1] + ' arama') },
    { re: /^(\d+)\s*sepet$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' корзин' : (l === 'tk' ? m[1] + ' sebet' : m[1] + ' sepet') },
    { re: /^(\d+)\s*köşe$/i,      fn: (m, l) => l === 'ru' ? m[1] + ' вершин' : (l === 'tk' ? m[1] + ' burç' : m[1] + ' köşe') },
    { re: /^(\d+)\s*yeni$/i,      fn: (m, l) => l === 'ru' ? m[1] + ' новых' : (l === 'tk' ? m[1] + ' täze' : m[1] + ' yeni') },
    { re: /^(\d+)\s*bağlı kurye$/i, fn: (m, l) => l === 'ru' ? 'Закреплено курьеров: ' + m[1] : (l === 'tk' ? m[1] + ' berkidilen kurýer' : m[1] + ' bağlı kurye') },
    { re: /^(\d+)\/(\d+)\s*dükkan açık$/i, fn: (m, l) => l === 'ru' ? 'Открыто предприятий: ' + m[1] + '/' + m[2] : (l === 'tk' ? m[1] + '/' + m[2] + ' dükan açyk' : m[1] + '/' + m[2] + ' işletme açık') },
    { re: /^(\d+)\/(\d+)\s*Belge$/i, fn: (m, l) => l === 'ru' ? 'Документы: ' + m[1] + '/' + m[2] : (l === 'tk' ? m[1] + '/' + m[2] + ' resminama' : m[1] + '/' + m[2] + ' Belge') },
    { re: /^(\d+)\s*nakit$/i,     fn: (m, l) => l === 'ru' ? m[1] + ' нал.' : (l === 'tk' ? m[1] + ' nagt' : m[1] + ' nakit') },
    { re: /^(\d+)\s*kart$/i,      fn: (m, l) => l === 'ru' ? m[1] + ' карта' : (l === 'tk' ? m[1] + ' kart' : m[1] + ' kart') },

    // Kompozit etiket kalıpları
    { re: /^Örn[:.]\s*(.+)$/i, fn: (m, l, tr) => {
      const inner = tr(m[1], l);
      return l === 'ru' ? 'Напр., ' + inner : (l === 'tk' ? 'Mysal üçin: ' + inner : 'Örn. ' + inner);
    }},
    { re: /^Geciken \((\d+)\+ dk\)$/i, fn: (m, l) => l === 'ru' ? 'Задержка (' + m[1] + '+ мин.)' : (l === 'tk' ? 'Gijigen (' + m[1] + '+ min.)' : 'Geciken (' + m[1] + '+ dk)') },
    { re: /^Paylaşım Kuralları \(Maks %(\d+)\)$/i, fn: (m, l) => l === 'ru' ? 'Правила распределения (до ' + m[1] + '%)' : (l === 'tk' ? 'Paýlaşyk kadalary (iň köp %' + m[1] + ')' : 'Paylaşım Kuralları (Azami %' + m[1] + ')') },
    { re: /^KDV %(\d+(?:[.,]\d+)?)$/i, fn: (m, l) => l === 'ru' ? 'НДС ' + m[1] + '%' : (l === 'tk' ? 'GBS %' + m[1] : 'KDV %' + m[1]) },
    { re: /^KDV\s+(.+)$/i,        fn: (m, l) => l === 'ru' ? 'НДС ' + m[1] : (l === 'tk' ? 'GBS ' + m[1] : 'KDV ' + m[1]) },
    { re: /^Min\s+(.+)$/i,        fn: (m, l) => l === 'ru' ? 'Мин. ' + m[1] : (l === 'tk' ? 'Iň az ' + m[1] : 'Asgari ' + m[1]) },
    { re: /^Skor\s+(\d+)$/i,      fn: (m, l) => l === 'ru' ? 'Рейтинг ' + m[1] : (l === 'tk' ? 'Dereje ' + m[1] : 'Puan ' + m[1]) },
    { re: /^Zamanında %(\d+)$/i,  fn: (m, l) => l === 'ru' ? 'Вовремя ' + m[1] + '%' : (l === 'tk' ? 'Wagtynda %' + m[1] : 'Zamanında %' + m[1]) },
    { re: /^Kapasite\s+(\d+)$/i,  fn: (m, l) => l === 'ru' ? 'Лимит ' + m[1] : (l === 'tk' ? 'Sygym ' + m[1] : 'Kapasite ' + m[1]) },
    { re: /^Şarj %(\d+)$/i,       fn: (m, l) => l === 'ru' ? 'Заряд ' + m[1] + '%' : (l === 'tk' ? 'Zarýad %' + m[1] : 'Pil %' + m[1]) },
    { re: /^Başabaş\s+(.+)$/i,    fn: (m, l, tr) => (l === 'ru' ? 'Безубыточность: ' : (l === 'tk' ? 'Çykdajyny ödemek: ' : 'Başabaş: ')) + tr(m[1], l) },
    { re: /^Birim katkı\s+(.+)$/i, fn: (m, l) => (l === 'ru' ? 'Вклад на заказ ' : (l === 'tk' ? 'Birlik goşandy ' : 'Birim katkı ')) + m[1] },
    { re: /^Fark\s+(.+)$/i,       fn: (m, l) => (l === 'ru' ? 'Разница ' : (l === 'tk' ? 'Tapawut ' : 'Fark ')) + m[1] },
    { re: /^Mevcut\s+(.+)$/i,     fn: (m, l) => (l === 'ru' ? 'Текущий ' : (l === 'tk' ? 'Häzirki ' : 'Mevcut ')) + m[1] },
    { re: /^Gelir\s+(.+)$/i,      fn: (m, l) => (l === 'ru' ? 'Доход ' : (l === 'tk' ? 'Girdeji ' : 'Gelir ')) + m[1] },
    { re: /^Gider\s+(.+)$/i,      fn: (m, l) => (l === 'ru' ? 'Расходы ' : (l === 'tk' ? 'Çykdajy ' : 'Gider ')) + m[1] },
    { re: /^Komisyon\s+(.+)$/i,   fn: (m, l) => (l === 'ru' ? 'Комиссия ' : (l === 'tk' ? 'Komissiýa ' : 'Komisyon ')) + m[1] },
    { re: /^Teslimat\s+(.+)$/i,   fn: (m, l) => (l === 'ru' ? 'Доставка ' : (l === 'tk' ? 'Eltip bermek ' : 'Teslimat ')) + m[1] },
    { re: /^Dükkan\s+(.+)$/i,     fn: (m, l) => (l === 'ru' ? 'Предприятия ' : (l === 'tk' ? 'Dükanlar ' : 'İşletme ')) + m[1] },
    { re: /^Kurye\s+(.+)$/i,      fn: (m, l) => (l === 'ru' ? 'Курьеры ' : (l === 'tk' ? 'Kurýerler ' : 'Kurye ')) + m[1] },
    { re: /^Alacak\s+(.+)$/i,     fn: (m, l) => (l === 'ru' ? 'К получению ' : (l === 'tk' ? 'Algy ' : 'Alacak ')) + m[1] },
    { re: /^Öde\s+(.+)$/i,        fn: (m, l) => (l === 'ru' ? 'К выплате ' : (l === 'tk' ? 'Töleg ' : 'Ödenecek ')) + m[1] },
    { re: /^İptal\s+(.+)$/i,      fn: (m, l) => (l === 'ru' ? 'Отмены ' : (l === 'tk' ? 'Ýatyrma ' : 'İptal ')) + m[1] },
    { re: /^İade\s+(.+)$/i,       fn: (m, l) => (l === 'ru' ? 'Возвраты ' : (l === 'tk' ? 'Gaýtarym ' : 'İade ')) + m[1] },
    { re: /^(.+)\s+Acil Duraklat$/i, fn: (m, l) => l === 'ru' ? 'Приостановить: ' + m[1] : (l === 'tk' ? m[1] + ' gyssagly togtatmak' : m[1] + ' Acil Duraklat') },
    { re: /^(.+)\s+Tekrar Aç$/i,     fn: (m, l) => l === 'ru' ? 'Возобновить: ' + m[1] : (l === 'tk' ? m[1] + ' gaýtadan açmak' : m[1] + ' Yeniden Aç') },
    { re: /^(.+)\s+Duraklatıldı$/i,  fn: (m, l) => l === 'ru' ? m[1] + ' приостановлен' : (l === 'tk' ? m[1] + ' togtadyldy' : m[1] + ' Duraklatıldı') },
    { re: /^Sipariş #([A-Z0-9-]+)$/i, fn: (m, l) => l === 'ru' ? 'Заказ №' + m[1] : (l === 'tk' ? 'Sargyt №' + m[1] : 'Sipariş #' + m[1]) },
    { re: /^%(\d+(?:[.,]\d+)?)$/, fn: (m, l) => l === 'ru' ? m[1] + '%' : '%' + m[1] },
    { re: /^(.+?)\s+%$/, fn: (m, l, tr) => tr(m[1], l) + ' (%)' }
  ]);
/* =========================================================================
   * EK PAKET: HIZLI ARAMA, MODALLAR, ÇEKMECELER, PDF ÇIKTILARI, ? İPUÇLARI VE ÖRNEKLER
   * ========================================================================= */
  registerDict({
    // Hızlı Arama Rotaları (HQ_CMD_ROUTES)
    'Siparişler — Kanban Dispatch':                 { tr: 'Siparişler — Canlı Sevkiyat Havuzu',       ru: 'Заказы — Активная диспетчеризация',          tk: 'Sargytlar — Işjeň ugratma howzy' },
    'Siparişler — Canlı Operasyon Haritası':        { tr: 'Siparişler — Canlı Operasyon Haritası',    ru: 'Заказы — Операционная карта',                tk: 'Sargytlar — Göni operasiýa kartasy' },
    'Dükkanlar — Liste & Yönetim':                  { tr: 'İşletmeler — Liste ve Yönetim',            ru: 'Предприятия — Список и управление',          tk: 'Dükanlar — Sanaw we dolandyryş' },
    'Dükkanlar — Profil & Görsel Onayı':            { tr: 'İşletmeler — Profil ve Görsel Onayı',      ru: 'Предприятия — Проверка профиля и фото',      tk: 'Dükanlar — Profil we surat tassyklamasy' },
    'Dükkanlar — Ürün Onay Kuyruğu':                { tr: 'İşletmeler — Ürün Onay Kuyruğu',           ru: 'Предприятия — Очередь проверки товаров',     tk: 'Dükanlar — Haryt tassyklama nobaty' },
    'Dükkanlar — Mağaza Başvuruları':               { tr: 'İşletmeler — İşletme Başvuruları',         ru: 'Предприятия — Заявки на подключение',        tk: 'Dükanlar — Dükan ýüzlenmeleri' },
    'Dükkanlar — Kalite, Tatil & Cross-Sell':       { tr: 'İşletmeler — Kalite ve Tatil Takvimi',     ru: 'Предприятия — Качество и праздничные дни',   tk: 'Dükanlar — Hil we baýramçylyk tertibi' },
    'Dükkanlar — Katalog & Evrak Merkezi':          { tr: 'İşletmeler — Katalog ve Evrak Merkezi',    ru: 'Предприятия — Каталог и документы',          tk: 'Dükanlar — Katalog we resminamalar' },
    'Müşteriler — Yorum Moderasyonu':               { tr: 'Müşteriler — Değerlendirme Denetimi',      ru: 'Клиенты — Модерация отзывов',                tk: 'Müşderiler — Teswir gözegçiligi' },
    'Müşteriler — Kara Liste & Fraud':              { tr: 'Müşteriler — Kara Liste ve Usulsüzlük',    ru: 'Клиенты — Чёрный список и нарушения',        tk: 'Müşderiler — Gara sanaw we bozulmalar' },
    'Filo — Aktif Kuryeler':                        { tr: 'Filo — Aktif Kuryeler',                    ru: 'Курьерская служба — Действующие курьеры',    tk: 'Kurýer gullugy — Işjeň kurýerler' },
    'Filo — Dükkan Kurye Onayı':                    { tr: 'Filo — İşletme Kuryesi Onayı',             ru: 'Курьерская служба — Курьеры предприятий',    tk: 'Kurýer gullugy — Dükan kurýerlerini tassyklamak' },
    'Filo — Kurye Hakediş & Bordro':                { tr: 'Filo — Kurye Bordro ve Hakediş',           ru: 'Курьерская служба — Ведомость и расчёты',    tk: 'Kurýer gullugy — Aýlyk we hasaplaşyk' },
    'Filo — Bölgeler, Harita & Mahalle Tarifeleri': { tr: 'Filo — Bölgeler, Harita ve Tarifeler',     ru: 'Курьерская служба — Зоны, карта и тарифы',   tk: 'Kurýer gullugy — Zolaklar, karta we nyrhlar' },
    'Finans — Hakediş & Ödeme':                     { tr: 'Finans — Ödemeler ve Mutabakat',           ru: 'Финансы — Выплаты и взаиморасчёты',          tk: 'Maliýe — Tölegler we hasaplaşyk' },
    'Finans — Surge, Oranlar, Yönetici Tel & Giderler': { tr: 'Finans — Tarifeler, Oranlar ve Giderler', ru: 'Финансы — Тарифы, ставки и расходы',     tk: 'Maliýe — Nyrhlar, derejeler we çykdajylar' },
    'Finans — Lansman (%0), Mahsup & Ay Kilidi':    { tr: 'Finans — Başlangıç Dönemi, Mahsup ve Dönem Kilidi', ru: 'Финансы — Льготный период, взаимозачёт и закрытие месяца', tk: 'Maliýe — Başlangyç döwri, deňeşdirme we aý gulpy' },
    'Kampanya — Tüm Kuponlar':                      { tr: 'Kampanyalar — Tüm Kuponlar',               ru: 'Акции — Все купоны',                         tk: 'Aksiýalar — Ähli kuponlar' },
    'Kampanya — Sarga Plus, ROI & SMS':             { tr: 'Kampanyalar — Sarga Plus, Getiri ve SMS',  ru: 'Акции — Sarga Plus, окупаемость и SMS',      tk: 'Aksiýalar — Sarga Plus, netijelilik we SMS' },
    'Vitrin CMS — Banner & Slider':                 { tr: 'Vitrin Yönetimi — Afiş ve Şerit',          ru: 'Витрина — Баннеры и слайдер',                tk: 'Witrina — Bannerler we slaýder' },
    'Vitrin CMS — Ana Sayfa & Raflar':              { tr: 'Vitrin Yönetimi — Ana Sayfa ve Koleksiyonlar', ru: 'Витрина — Главная страница и подборки',  tk: 'Witrina — Baş sahypa we ýygyndylar' },
    'Vitrin CMS — Arama Sabitleme':                 { tr: 'Vitrin Yönetimi — Arama Sabitleme',        ru: 'Витрина — Закрепление в поиске',             tk: 'Witrina — Gözlegde berkitmek' },
    'İş Zekâsı (BI) & PDF Özet':                    { tr: 'İş Analitiği ve Yönetici Özeti (PDF)',     ru: 'Деловая аналитика и сводный отчёт (PDF)',    tk: 'Iş analitikasy we dolandyryş hasabaty (PDF)' },
    'Operasyon — Duyuru, Mesaj & Bakım Modu':       { tr: 'Operasyon — Duyurular, Mesajlar ve Bakım', ru: 'Операции — Объявления, сообщения и обслуживание', tk: 'Operasiýa — Bildirişler, hatlar we tehniki hyzmat' },
    'Operasyon — Güvenlik, Cihaz Engeli & KVKK':    { tr: 'Operasyon — Güvenlik, Cihazlar ve Veri Koruma', ru: 'Операции — Безопасность, устройства и персональные данные', tk: 'Operasiýa — Howpsuzlyk, enjamlar we maglumat goragy' },
    'Operasyon — Sistem, Otomasyon & Yedek':        { tr: 'Operasyon — Sistem, Otomasyon ve Yedekleme', ru: 'Операции — Система, автоматизация и копирование', tk: 'Operasiýa — Ulgam, awtomatlaşdyrma we ätiýaçlyk nusga' },

    // Modallar & Çekmece Başlıkları ve Alan Etiketleri
    'Yeni Şehir Açılış Sihirbazı':                  { tr: 'Yeni Şehir Tanımlama',                     ru: 'Добавление нового города',                   tk: 'Täze şäher goşmak' },
    'Şehir Adı':                                    { tr: 'Şehir Adı',                                ru: 'Название города',                            tk: 'Şäheriň ady' },
    'Saat Dilimi':                                  { tr: 'Saat Dilimi',                              ru: 'Часовой пояс',                               tk: 'Wagt zolagy' },
    'Ana Semtler (Virgülle)':                       { tr: 'Ana Bölgeler (Virgülle)',                  ru: 'Основные районы (через запятую)',            tk: 'Esasy etraplar (otur bilen)' },
    'Taban Teslimat Ücreti (m.)':                   { tr: 'Taban Teslimat Ücreti (m.)',               ru: 'Базовая стоимость доставки (ман.)',          tk: 'Esasy eltip bermek tölegi (m.)' },
    'Min. Sepet (m.)':                              { tr: 'Asgari Sipariş Tutarı (m.)',               ru: 'Минимальный заказ (ман.)',                   tk: 'Iň az sargyt (m.)' },
    'Şehri Aktif Et':                               { tr: 'Şehri Etkinleştir',                        ru: 'Активировать город',                         tk: 'Şäheri işjeňleşdirmek' },
    'Yeni Dükkan Ekle':                             { tr: 'Yeni İşletme Ekle',                        ru: 'Добавить предприятие',                       tk: 'Täze dükan goşmak' },
    'İşletme Adı':                                  { tr: 'İşletme Adı',                              ru: 'Название предприятия',                       tk: 'Kärhananyň ady' },
    'İşletme Türü (Sektör)':                        { tr: 'Faaliyet Sektörü',                         ru: 'Отрасль деятельности',                       tk: 'Iş pudagy' },
    'İşletme Türü (Sektör Profili)':                { tr: 'Faaliyet Sektörü',                         ru: 'Отрасль деятельности',                       tk: 'Iş pudagy' },
    'Çalışma Saatleri':                             { tr: 'Çalışma Saatleri',                         ru: 'Часы работы',                                tk: 'Iş sagatlary' },
    'Adres / Konum Notu':                           { tr: 'Adres ve Konum Bilgisi',                   ru: 'Адрес и ориентир',                           tk: 'Salgy we ýerleşiş belligi' },
    'Komisyon (%)':                                 { tr: 'Komisyon (%)',                             ru: 'Комиссия (%)',                               tk: 'Komissiýa (%)' },
    'Hakediş Döngüsü':                              { tr: 'Mutabakat Dönemi',                         ru: 'Периодичность выплат',                       tk: 'Hasaplaşyk döwri' },
    'Vitrin Öne Çıkarma':                           { tr: 'Vitrin Konumu',                            ru: 'Продвижение на витрине',                     tk: 'Witrinada öňe çykarmak' },
    'Sponsorlu / Üstte':                            { tr: 'Öne Çıkarılan / Üst Sıra',                 ru: 'Продвигаемое / Вверху списка',               tk: 'Öňe çykarylan / Ýokarda' },
    'Sahip E-posta':                                { tr: 'Yetkili E-posta Adresi',                   ru: 'Эл. почта владельца',                        tk: 'Eýesiniň e-poçtasy' },
    'Sahip E-posta (Giriş Hesabı)':                 { tr: 'Yetkili E-posta (Giriş Hesabı)',           ru: 'Эл. почта владельца (логин)',                tk: 'Eýesiniň e-poçtasy (giriş hasaby)' },
    'Özel Modül İzinleri':                          { tr: 'Özel Modül Yetkileri',                     ru: 'Права на модули',                            tk: 'Ýörite modul ygtyýarlyklary' },
    'Varsayılana Sıfırla':                          { tr: 'Varsayılana Sıfırla',                      ru: 'Сбросить по умолчанию',                      tk: 'Başlangyç ýagdaýa gaýtarmak' },
    'Askıya Alma, İhlal & Onboarding Kilidi':       { tr: 'Askıya Alma, İhlal ve Açılış Denetimi',    ru: 'Приостановка, нарушения и допуск к работе',  tk: 'Togtatmak, bozulma we işe goýberiş' },
    'Askıya alma nedeni...':                        { tr: 'Askıya alma gerekçesi...',                 ru: 'Причина приостановки...',                    tk: 'Togtatmak sebäbi...' },
    'Mağazayı Askıya Al':                           { tr: 'İşletmeyi Askıya Al',                      ru: 'Приостановить предприятие',                  tk: 'Dükany wagtlaýyn togtatmak' },
    'Askıyı Kaldır & Aktif Et':                     { tr: 'Askıyı Kaldır ve Etkinleştir',             ru: 'Снять приостановку и активировать',          tk: 'Togtatmany aýyrmak we işjeňleşdirmek' },
    'Kilidi Geç & Aç':                              { tr: 'Denetimi Geç ve Aç',                       ru: 'Открыть принудительно',                      tk: 'Gözegçilikden geçirip açmak' },
    'Önbellek Sıfırla':                             { tr: 'Önbelleği Sıfırla',                        ru: 'Сбросить кэш',                               tk: 'Keşi arassalamak' },
    'Oturumu Kapat':                                { tr: 'Oturumu Sonlandır',                        ru: 'Завершить сеанс',                            tk: 'Seansy ýapmak' },
    'Kaydet & Dükkana Yansıt':                      { tr: 'Kaydet ve İşletmeye Uygula',               ru: 'Сохранить и применить',                      tk: 'Saklamak we dükana geçirmek' },
    'Ayarları Yönet':                               { tr: 'Ayarları Yönet',                           ru: 'Управление настройками',                     tk: 'Sazlamalary dolandyrmak' },
    'Çalışma Saatleri, Karne & Bölgeler':           { tr: 'Çalışma Saatleri, Performans ve Bölgeler', ru: 'Режим работы, рейтинг и зоны',               tk: 'Iş sagatlary, baha we zolaklar' },
    'Dükkana Anında Canlı Mesaj Gönder':            { tr: 'İşletmeye Anlık Bildirim Gönder',          ru: 'Отправить мгновенное уведомление',           tk: 'Dükana göni habar ugratmak' },
    'Yeni Ana Sayfa Banner / Slider':               { tr: 'Yeni Ana Sayfa Afişi',                     ru: 'Новый баннер главной страницы',              tk: 'Täze baş sahypa banneri' },
    'Banner Düzenle':                               { tr: 'Afişi Düzenle',                            ru: 'Редактировать баннер',                       tk: 'Banneri üýtgetmek' },
    'Banner Başlığı':                               { tr: 'Afiş Başlığı',                             ru: 'Заголовок баннера',                          tk: 'Banneriň ady' },
    'Kısa Alt Metin (Opsiyonel)':                   { tr: 'Kısa Alt Başlık (İsteğe Bağlı)',           ru: 'Подзаголовок (необязательно)',               tk: 'Gysga goşmaça ýazgy (hökmany däl)' },
    'Görsel URL veya Dosyadan Yükle':               { tr: 'Görsel Bağlantısı veya Dosya Yükleme',     ru: 'URL изображения или загрузка файла',         tk: 'Surat salgysy ýa-da faýldan ýüklemek' },
    'Dosya Seç':                                    { tr: 'Dosya Seç',                                ru: 'Выбрать файл',                               tk: 'Faýl saýlamak' },
    'Tıklanınca Nereye Gitsin?':                    { tr: 'Yönlendirme Hedefi',                       ru: 'Целевой переход',                            tk: 'Basylanda nire geçsin?' },
    'Hedef Dükkan':                                 { tr: 'Hedef İşletme',                            ru: 'Целевое предприятие',                        tk: 'Nyşana dükan' },
    'Hedef Kategori':                               { tr: 'Hedef Kategori',                           ru: 'Целевая категория',                          tk: 'Nyşana kategoriýa' },
    'Hedef Kupon Kodu':                             { tr: 'Hedef Kupon Kodu',                         ru: 'Целевой промокод',                           tk: 'Nyşana kupon kody' },
    'Özel Bağlantı / Yol':                          { tr: 'Özel Bağlantı',                            ru: 'Произвольная ссылка',                        tk: 'Ýörite baglanyşyk' },
    'Şehir Kapsamı':                                { tr: 'Şehir Kapsamı',                            ru: 'Охват по городам',                           tk: 'Şäher gerimi' },
    'Başlangıç Tarihi':                             { tr: 'Başlangıç Tarihi',                         ru: 'Дата начала',                                tk: 'Başlangyç senesi' },
    'Bitiş Tarihi':                                 { tr: 'Bitiş Tarihi',                             ru: 'Дата окончания',                             tk: 'Tamamlanýan senesi' },
    'Banner Ekle & Yayınla':                        { tr: 'Afişi Kaydet ve Yayınla',                  ru: 'Сохранить и опубликовать',                   tk: 'Banneri saklamak we goýbermek' },
    'Bannerı Güncelle':                             { tr: 'Afişi Güncelle',                           ru: 'Обновить баннер',                            tk: 'Banneri täzelemek' },
    'Öne Çıkarılacak Dükkan':                       { tr: 'Öne Çıkarılacak İşletme',                  ru: 'Продвигаемое предприятие',                   tk: 'Öňe çykaryljak dükan' },
    'Vitrin Sıra Önceliği (1 = En Üstte)':          { tr: 'Vitrin Sıra Önceliği (1 = İlk Sıra)',      ru: 'Приоритет показа (1 — первый)',              tk: 'Witrina nobaty (1 = iň ýokarda)' },
    'Paket / Kampanya Notu (Opsiyonel)':            { tr: 'Paket Açıklaması (İsteğe Bağlı)',          ru: 'Примечание к размещению (необязательно)',    tk: 'Bukja belligi (hökmany däl)' },
    'Kaydet & Yayınla':                             { tr: 'Kaydet ve Yayınla',                        ru: 'Сохранить и опубликовать',                   tk: 'Saklamak we goýbermek' },
    'Yeni Arama Sabitlemesi':                       { tr: 'Yeni Arama Sonucu Sabitlemesi',            ru: 'Новое закрепление в поиске',                 tk: 'Täze gözleg berkitmesi' },
    'Arama Sabitlemesini Düzenle':                  { tr: 'Arama Sabitlemesini Düzenle',              ru: 'Редактировать закрепление',                  tk: 'Gözleg berkitmesini üýtgetmek' },
    'Arama Kelimesi':                               { tr: 'Arama Sözcüğü',                            ru: 'Поисковый запрос',                           tk: 'Gözleg sözi' },
    'Sabitlenecek Dükkan':                          { tr: 'Sabitlenecek İşletme',                     ru: 'Закрепляемое предприятие',                   tk: 'Berkidiljek dükan' },
    'Öne Çıkan Ürün Adı (Opsiyonel)':               { tr: 'Öne Çıkan Ürün (İsteğe Bağlı)',            ru: 'Рекомендуемый товар (необязательно)',        tk: 'Öňe çykarylýan haryt (hökmany däl)' },
    'Güncelle & Yayınla':                           { tr: 'Güncelle ve Yayınla',                      ru: 'Обновить и опубликовать',                    tk: 'Täzelemek we goýbermek' },
    'Yeni Kupon Oluştur':                           { tr: 'Yeni Kupon Oluştur',                       ru: 'Создать новый купон',                        tk: 'Täze kupon döretmek' },
    'Platform Geneli (Tüm Dükkanlar)':              { tr: 'Platform Geneli (Tüm İşletmeler)',         ru: 'Вся платформа (все предприятия)',            tk: 'Ähli platforma (ähli dükanlar)' },
    'İndirim (%)':                                  { tr: 'İndirim Oranı (%)',                        ru: 'Скидка (%)',                                 tk: 'Arzanladyş (%)' },
    'Kullanım Limiti':                              { tr: 'Kullanım Sınırı',                          ru: 'Лимит использований',                        tk: 'Ulanyş çägi' },
    'Sarga Payı (%)':                               { tr: 'Sarga Maliyet Payı (%)',                   ru: 'Доля Sarga (%)',                             tk: 'Sarga paýy (%)' },
    'Dükkan Payı (Otomatik)':                       { tr: 'İşletme Payı (Otomatik)',                  ru: 'Доля предприятия (автоматически)',           tk: 'Dükan paýy (awtomatiki)' },
    'Son Geçerlilik (Boş = Süresiz)':               { tr: 'Son Geçerlilik (Boş = Süresiz)',           ru: 'Срок действия (пусто — бессрочно)',          tk: 'Möhleti (boş = möhletsiz)' },
    'Kişiye Özel Tel (Opsiyonel)':                  { tr: 'Kişiye Özel Telefon (İsteğe Bağlı)',       ru: 'Персональный телефон (необязательно)',       tk: 'Ýörite telefon (hökmany däl)' },
    'Boş = Herkese açık':                           { tr: 'Boş bırakılırsa herkese açık',             ru: 'Пусто — для всех клиентов',                  tk: 'Boş = hemmeler üçin açyk' },
    'Kuponu Kaydet':                                { tr: 'Kuponu Kaydet',                            ru: 'Сохранить купон',                            tk: 'Kupony saklamak' },
    'Kupon & Kampanya Paylaşım Kuralları':          { tr: 'Kupon ve Kampanya Paylaşım Kuralları',     ru: 'Правила распределения затрат по акциям',     tk: 'Kupon we aksiýa paýlaşyk kadalary' },
    'Kuralları Kaydet & Portallara Yayınla':        { tr: 'Kuralları Kaydet ve Yayınla',              ru: 'Сохранить и опубликовать правила',           tk: 'Kadalary saklamak we goýbermek' },
    'Yeni Platform Kampanyası':                     { tr: 'Yeni Platform Kampanyası',                 ru: 'Новая акция платформы',                      tk: 'Täze platforma aksiýasy' },
    'Kampanya Başlığı':                             { tr: 'Kampanya Başlığı',                         ru: 'Название акции',                             tk: 'Aksiýanyň ady' },
    'Rozet Etiketi':                                { tr: 'Kampanya Etiketi',                         ru: 'Метка акции',                                tk: 'Aksiýa belligi' },
    'Kupon Öneki':                                  { tr: 'Kupon Öneki',                              ru: 'Префикс промокода',                          tk: 'Kupon öňküsi' },
    'Sarga İndirim Payı (%)':                       { tr: 'Sarga İndirim Payı (%)',                   ru: 'Доля скидки Sarga (%)',                      tk: 'Sarga arzanladyş paýy (%)' },
    'Ek Destek / Komisyon Notu':                    { tr: 'Ek Destek ve Koşul Notu',                  ru: 'Условия поддержки / комиссии',               tk: 'Goşmaça goldaw belligi' },
    'Açıklama':                                     { tr: 'Açıklama',                                 ru: 'Описание',                                   tk: 'Düşündiriş' },
    'Kampanyayı Yayınla':                           { tr: 'Kampanyayı Yayınla',                       ru: 'Опубликовать акцию',                         tk: 'Aksiýany goýbermek' },
    'Yeni Şirket Gideri':                           { tr: 'Yeni Şirket Gideri',                       ru: 'Новый расход компании',                      tk: 'Täze kärhana çykdajysy' },
    'Gider Kalemi':                                 { tr: 'Gider Kalemi',                             ru: 'Статья расхода',                             tk: 'Çykdajy görnüşi' },
    'Gider Türü':                                   { tr: 'Gider Dönemi',                             ru: 'Периодичность расхода',                      tk: 'Çykdajy döwri' },
    'Aylık Sabit Gider (Her Ay Tekrarlar)':         { tr: 'Aylık Sabit Gider',                        ru: 'Ежемесячный постоянный расход',              tk: 'Aýlyk hemişelik çykdajy' },
    'Tek Seferlik Gider / Yatırım':                 { tr: 'Tek Seferlik Gider veya Yatırım',          ru: 'Разовый расход / инвестиция',                tk: 'Bir gezeklik çykdajy / maýa goýum' },
    'Kategori':                                     { tr: 'Kategori',                                 ru: 'Категория',                                  tk: 'Kategoriýa' },
    'Altyapı':                                      { tr: 'Altyapı',                                  ru: 'Инфраструктура',                             tk: 'Üpjünçilik' },
    'İletişim':                                     { tr: 'İletişim',                                 ru: 'Связь',                                      tk: 'Aragatnaşyk' },
    'Pazarlama':                                    { tr: 'Pazarlama',                                ru: 'Маркетинг',                                  tk: 'Marketing' },
    'Ekipman / Yatırım':                            { tr: 'Ekipman ve Yatırım',                       ru: 'Оборудование и инвестиции',                  tk: 'Enjamlar we maýa goýum' },
    'Harcama Tarihi':                               { tr: 'Harcama Tarihi',                           ru: 'Дата расхода',                               tk: 'Çykdajy senesi' },
    'Gideri Kaydet':                                { tr: 'Gideri Kaydet',                            ru: 'Сохранить расход',                           tk: 'Çykdajyny saklamak' },
    'Yeni Yönetici Hesabı':                         { tr: 'Yeni Yönetici Hesabı',                     ru: 'Новая учётная запись администратора',        tk: 'Täze dolandyryjy hasaby' },
    'Kurucu Hesap Bilgileri (Korumalı)':            { tr: 'Kurucu Hesap Bilgileri (Korumalı)',        ru: 'Данные учётной записи основателя',           tk: 'Esaslandyryjy hasap maglumatlary' },
    'E-posta':                                      { tr: 'E-posta',                                  ru: 'Эл. почта',                                  tk: 'E-poçta' },
    '2FA Doğrulama Kanalı':                         { tr: 'İki Aşamalı Doğrulama Kanalı',             ru: 'Канал двухфакторной проверки',               tk: 'Iki basgançakly tassyklama kanaly' },
    'E-posta ile Tek Kullanımlık Kod':              { tr: 'E-posta ile Tek Kullanımlık Kod',          ru: 'Одноразовый код по эл. почте',               tk: 'E-poçta arkaly bir gezeklik kod' },
    'SMS ile Tek Kullanımlık Kod':                  { tr: 'SMS ile Tek Kullanımlık Kod',              ru: 'Одноразовый код по SMS',                     tk: 'SMS arkaly bir gezeklik kod' },
    '2FA Kapalı':                                   { tr: 'İki Aşamalı Doğrulama Kapalı',             ru: 'Двухфакторная проверка отключена',           tk: 'Iki basgançakly tassyklama ýapyk' },
    '2FA Telefonu (SMS için)':                      { tr: 'Doğrulama Telefonu (SMS)',                 ru: 'Телефон для SMS-кодов',                      tk: 'SMS üçin telefon belgisi' },
    'Giriş Şifresi (6+ karakter)':                  { tr: 'Giriş Parolası (en az 6 karakter)',        ru: 'Пароль для входа (от 6 символов)',           tk: 'Giriş paroly (iň az 6 nyşan)' },
    'Rol (Yetki Şablonu)':                          { tr: 'Görev ve Yetki Profili',                   ru: 'Роль (шаблон прав)',                         tk: 'Wezipe (ygtyýarlyk şablony)' },
    'Şehir Yetkisi':                                { tr: 'Yetkili Şehir',                            ru: 'Доступ к городам',                           tk: 'Şäher ygtyýary' },
    'Özel Sekme Yetkileri (İnce Ayar)':             { tr: 'Özel Bölüm İzinleri',                      ru: 'Индивидуальные права разделов',              tk: 'Ýörite bölüm ygtyýarlyklary' },
    'Yönetici Ekle':                                { tr: 'Yönetici Ekle',                            ru: 'Добавить администратора',                    tk: 'Dolandyryjy goşmak' },
    'Yeni Evrak / Sözleşme Vadesi':                 { tr: 'Yeni Evrak ve Sözleşme Kaydı',             ru: 'Новый документ / срок действия',             tk: 'Täze resminama we şertnama möhleti' },
    'Evrak Türü':                                   { tr: 'Evrak Türü',                               ru: 'Тип документа',                              tk: 'Resminama görnüşi' },
    'Vergi Levhası':                                { tr: 'Vergi Levhası',                            ru: 'Налоговое свидетельство',                    tk: 'Salgyt şahadatnamasy' },
    'Hijyen / Sağlık Belgesi':                      { tr: 'Hijyen ve Sağlık Belgesi',                 ru: 'Санитарно-гигиенический сертификат',         tk: 'Arassaçylyk we saglyk şahadatnamasy' },
    'İş Ortağı Sözleşmesi':                         { tr: 'İş Ortağı Sözleşmesi',                     ru: 'Договор с партнёром',                        tk: 'Hyzmatdaşlyk şertnamasy' },
    'Belediye Ruhsatı':                             { tr: 'İşletme Ruhsatı',                          ru: 'Лицензия / разрешение',                      tk: 'Iş ygtyýarnamasy' },
    'Son Geçerlilik Tarihi':                        { tr: 'Son Geçerlilik Tarihi',                    ru: 'Срок действия до',                           tk: 'Ýaramlylyk möhleti' },
    'Evrak Vadesi Kaydet':                          { tr: 'Evrak Kaydını Kaydet',                     ru: 'Сохранить документ',                         tk: 'Resminamany saklamak' },
    'Tekil Dükkana Canlı Mesaj Gönder':             { tr: 'İşletmeye Özel Mesaj Gönder',              ru: 'Адресное сообщение предприятию',             tk: 'Dükana ýörite hat ugratmak' },
    'Seviye / Renk':                                { tr: 'Önem Düzeyi',                              ru: 'Уровень важности',                           tk: 'Derejesi' },
    'Bilgi (Mavi)':                                 { tr: 'Bilgilendirme',                            ru: 'Информация',                                 tk: 'Maglumat' },
    'Onay / Ödeme (Yeşil)':                         { tr: 'Onay ve Ödeme',                            ru: 'Подтверждение / Выплата',                    tk: 'Tassyklama / Töleg' },
    'Uyarı (Turuncu)':                              { tr: 'Uyarı',                                    ru: 'Предупреждение',                             tk: 'Duýduryş' },
    'Acil (Kırmızı)':                               { tr: 'Acil Bildirim',                            ru: 'Срочно',                                     tk: 'Gyssagly' },
    'Kısa Başlık':                                  { tr: 'Konu Başlığı',                             ru: 'Заголовок',                                  tk: 'Gysga mowzuk' },
    'Mesaj Metni':                                  { tr: 'Mesaj Metni',                              ru: 'Текст сообщения',                            tk: 'Hatyň mazmuny' },
    'Anında Gönder':                                { tr: 'Gönder',                                   ru: 'Отправить сейчас',                           tk: 'Derrew ugratmak' },
    'Yeni KVKK Talebi (30 Gün Yasal Süre)':         { tr: 'Yeni Kişisel Veri Talebi (30 Gün)',        ru: 'Новый запрос по персональным данным (30 дн.)', tk: 'Täze şahsy maglumat ýüzlenmesi (30 gün)' },
    'Müşteri Adı':                                  { tr: 'Müşteri Adı',                              ru: 'Имя клиента',                                tk: 'Müşderiniň ady' },
    'Talep Türü':                                   { tr: 'Talep Türü',                               ru: 'Тип запроса',                                tk: 'Ýüzlenme görnüşi' },
    'Veri Silme / Anonimleştirme':                  { tr: 'Veri Silme ve Anonimleştirme',             ru: 'Удаление / обезличивание данных',            tk: 'Maglumatlary pozmak / anonimleşdirmek' },
    'Veri Erişim Dökümü':                           { tr: 'Kişisel Veri Dökümü Talebi',               ru: 'Выгрузка персональных данных',               tk: 'Şahsy maglumat göçürmesi' },
    'Talebi Oluştur':                               { tr: 'Talebi Oluştur',                           ru: 'Создать запрос',                             tk: 'Ýüzlenmäni döretmek' },
    'Yeni İhtilaf (Dispute) Kararı':                { tr: 'Yeni Uyuşmazlık Kararı',                   ru: 'Новое решение по спору',                     tk: 'Täze jedel karary' },
    'Sipariş Kodu':                                 { tr: 'Sipariş Kodu',                             ru: 'Номер заказа',                               tk: 'Sargyt belgisi' },
    'İlgili Mağaza':                                { tr: 'İlgili İşletme',                           ru: 'Предприятие',                                tk: 'Degişli dükan' },
    'Karar / Haklı Taraf':                          { tr: 'Verilen Karar',                            ru: 'Принятое решение',                           tk: 'Kabul edilen karar' },
    'İade / Kesinti Tutarı (m. — Opsiyonel)':       { tr: 'İade veya Kesinti Tutarı (m.)',            ru: 'Сумма возврата / удержания (ман.)',          tk: 'Gaýtarym / tutum möçberi (m.)' },
    'Gerekçeli Karar Açıklaması':                   { tr: 'Karar Gerekçesi',                          ru: 'Обоснование решения',                        tk: 'Kararyň esaslandyrmasy' },
    'Kararı Arşivle':                               { tr: 'Kararı Kaydet',                            ru: 'Сохранить решение',                          tk: 'Karary arhiwe saklamak' },
    'Yeni Otomasyon Kuralı':                        { tr: 'Yeni Otomasyon Kuralı',                    ru: 'Новое правило автоматизации',                tk: 'Täze awtomatlaşdyrma kadasy' },
    'Tetikleyici Koşul (Eğer)':                     { tr: 'Tetikleyici Koşul',                        ru: 'Условие срабатывания',                       tk: 'Işleýiş şerti' },
    'Eşik Değer (X)':                               { tr: 'Eşik Değer',                               ru: 'Пороговое значение',                         tk: 'Çäk bahasy' },
    'Otomatik Aksiyon (O Zaman)':                   { tr: 'Otomatik İşlem',                           ru: 'Автоматическое действие',                    tk: 'Awtomatiki hereket' },
    'Kural Açıklaması':                             { tr: 'Kural Açıklaması',                         ru: 'Описание правила',                           tk: 'Kadanyň düşündirişi' },
    'Kuralı Ekle & Aktif Et':                       { tr: 'Kuralı Kaydet ve Etkinleştir',             ru: 'Добавить и активировать',                    tk: 'Kadany goşmak we işjeňleşdirmek' },
    'Yeni Sürüm Notu (Changelog)':                  { tr: 'Yeni Sürüm ve Güncelleme Notu',            ru: 'Новая запись об обновлении',                 tk: 'Täze wersiýa belligi' },
    'Sürüm Etiketi':                                { tr: 'Sürüm Numarası',                           ru: 'Номер версии',                               tk: 'Wersiýa belgisi' },
    'Hedef Portal':                                 { tr: 'Hedef Portal',                             ru: 'Целевой портал',                             tk: 'Nyşana portal' },
    'Tüm Portallar':                                { tr: 'Tüm Portallar',                            ru: 'Все порталы',                                tk: 'Ähli portallar' },
    'Başlık':                                       { tr: 'Başlık',                                   ru: 'Заголовок',                                  tk: 'Ady' },
    'Yeniliklerin Özeti':                           { tr: 'Değişiklik Özeti',                         ru: 'Описание изменений',                         tk: 'Üýtgeşmeleriň gysgaça beýany' },
    'Müşteri Profili Birleştir':                    { tr: 'Müşteri Profillerini Birleştir',           ru: 'Объединение профилей клиента',               tk: 'Müşderi profillerini birleşdirmek' },
    'Eski Telefon Numarası':                        { tr: 'Eski Telefon Numarası',                    ru: 'Прежний номер телефона',                     tk: 'Öňki telefon belgisi' },
    'Yeni Telefon Numarası':                        { tr: 'Yeni Telefon Numarası',                    ru: 'Новый номер телефона',                       tk: 'Täze telefon belgisi' },
    'Profilleri Birleştir':                         { tr: 'Profilleri Birleştir',                     ru: 'Объединить профили',                         tk: 'Profilleri birleşdirmek' },
    'En Sık Aldığı Ürünler':                        { tr: 'En Sık Tercih Ettiği Ürünler',             ru: 'Наиболее частые покупки',                    tk: 'Iň köp satyn alýan harytlary' },
    'Sarga Cüzdan Bakiyesi (Telafi / Hediye)':      { tr: 'Sarga Cüzdan Bakiyesi Yönetimi',           ru: 'Управление балансом клиента',                tk: 'Sarga gapjyk galyndysy' },
    'Tutar (m.)':                                   { tr: 'Tutar (m.)',                               ru: 'Сумма (ман.)',                               tk: 'Möçber (m.)' },
    'Açıklama / Neden':                             { tr: 'İşlem Açıklaması',                         ru: 'Основание операции',                         tk: 'Amalyň düşündirişi' },
    '+ Cüzdana Yükle':                              { tr: '+ Bakiyeye Ekle',                          ru: '+ Пополнить баланс',                         tk: '+ Gapjyga goşmak' },
    '− Bakiyeden Düş':                              { tr: '− Bakiyeden Düş',                          ru: '− Списать с баланса',                        tk: '− Galyndydan aýyrmak' },
    'Kayıtlı Adres':                                { tr: 'Kayıtlı Teslimat Adresi',                  ru: 'Сохранённый адрес доставки',                 tk: 'Hasaba alnan salgy' },
    'Adresi Kaydet':                                { tr: 'Adresi Kaydet',                            ru: 'Сохранить адрес',                            tk: 'Salgyny saklamak' },
    'Güvenlik, Engel & KVKK Silme':                 { tr: 'Güvenlik, Engelleme ve Veri Silme',        ru: 'Безопасность, блокировка и удаление данных', tk: 'Howpsuzlyk, petiklemek we maglumat pozmak' },
    'Global Kara Listeye Al':                       { tr: 'Genel Kara Listeye Ekle',                  ru: 'Добавить в общий чёрный список',             tk: 'Umumy gara sanawa goşmak' },
    'KVKK Verilerini Anonimleştir':                 { tr: 'Kişisel Verileri Anonimleştir',            ru: 'Обезличить персональные данные',             tk: 'Şahsy maglumatlary anonimleşdirmek' },
    'Dekont / Makbuz No':                           { tr: 'Dekont veya Makbuz Numarası',              ru: 'Номер квитанции / платежа',                  tk: 'Kwitansiýa / töleg belgisi' },
    'Alındı İşaretle':                              { tr: 'Tahsil Edildi Olarak İşaretle',            ru: 'Отметить как полученное',                    tk: 'Alyndy diýip bellemek' },
    'Ödendi İşaretle':                              { tr: 'Ödendi Olarak İşaretle',                   ru: 'Отметить как оплаченное',                    tk: 'Tölendi diýip bellemek' },

    // Varsayılan Tohum/Örnek Kayıt Metinleri
    'Hızlı Teslimat (30 dk altı)':                  { tr: 'Hızlı Teslimat (30 dk altı)',              ru: 'Быстрая доставка (до 30 мин.)',              tk: 'Çalt eltip bermek (30 min. az)' },
    'Yeni Açılan Dükkanlar':                        { tr: 'Yeni Katılan İşletmeler',                  ru: 'Новые предприятия',                          tk: 'Täze açylan dükanlar' },
    'Fırsat Ürünleri & İndirimler':                 { tr: 'İndirimli ve Seçkin Ürünler',              ru: 'Выгодные предложения и скидки',              tk: 'Arzanladyşly harytlar' },
    'Banner & Kampanya Slider':                     { tr: 'Afiş ve Kampanya Şeridi',                  ru: 'Баннеры и акции',                            tk: 'Bannerler we aksiýalar' },
    'Kategoriler & Sektörler':                      { tr: 'Kategoriler ve Sektörler',                 ru: 'Категории и отрасли',                        tk: 'Kategoriýalar we pudaklar' },
    'Flaş İndirimler':                              { tr: 'Süreli İndirimler',                        ru: 'Краткосрочные скидки',                       tk: 'Gysga möhletli arzanladyşlar' },
    'Popüler Dükkanlar':                            { tr: 'Öne Çıkan İşletmeler',                     ru: 'Популярные предприятия',                     tk: 'Meşhur dükanlar' },
    'Vitrin Rafları & Koleksiyonlar':               { tr: 'Vitrin Koleksiyonları',                    ru: 'Тематические подборки',                      tk: 'Witrina ýygyndylary' },
    'Supabase & Harita Sunucu':                     { tr: 'Bulut Veritabanı ve Harita Altyapısı',     ru: 'Облачная база данных и картография',         tk: 'Bulut maglumat bazasy we karta serweri' },
    'SMS Gateway Paketi':                           { tr: 'SMS İletişim Paketi',                      ru: 'Пакет SMS-уведомлений',                      tk: 'SMS habarnama bukjasy' },
    'Balkanabat Ofis & Operasyon':                  { tr: 'Balkanabat Ofis ve Operasyon Gideri',      ru: 'Офис и операционные расходы (Балканабат)',   tk: 'Balkanabat ofis we operasiýa çykdajysy' },
    'Cuma Akşamı Ücretsiz Teslimat':                { tr: 'Cuma Akşamı Ücretsiz Teslimat',            ru: 'Бесплатная доставка в пятницу вечером',      tk: 'Anna agşamy mugt eltip bermek' },
    'Tarafsızlık Bayramı':                          { tr: 'Tarafsızlık Bayramı',                      ru: 'День Нейтралитета',                          tk: 'Bitaraplyk baýramy' },
    '19 L İçme Suyu Damacana':                      { tr: '19 L İçme Suyu Damacana',                  ru: 'Питьевая вода 19 л (бутыль)',                tk: '19 l agyz suwy' },
    'Tam Yağlı Süt %3,2':                           { tr: 'Tam Yağlı Süt (%3,2)',                     ru: 'Молоко цельное 3,2%',                        tk: 'Ýagly süýt %3,2' },
    'Tandır Ekmeği (Sıcak)':                        { tr: 'Tandır Ekmeği (Taze)',                     ru: 'Тандырный хлеб (свежий)',                    tk: 'Tamdyr çöregi (täze)' },
    'Yağış modu açıksa Surge +0.2× uygula':         { tr: 'Yağış modunda yoğunluk katsayısını +0.2× artır', ru: 'В непогоду повышать коэффициент нагрузки на +0.2×', tk: 'Ýagyş tertibinde ýükleniş koeffisiýentini +0.2× artdyrmak' },
    'Bir dükkanda 24s iptal > 3 ise uyarı ver':     { tr: '24 saatte 3 üzeri iptal olan işletme için uyar', ru: 'Предупреждать при более 3 отмен за 24 ч.', tk: '24 sagatda 3-den köp ýatyrylan dükany duýdurmak' },
    '40+ dk geciken sipariş > 2 ise alarm çal':     { tr: '40 dakikayı aşan gecikmiş sipariş sayısı 2 üzerindeyse uyar', ru: 'Предупреждать при более 2 заказов с задержкой 40+ мин.', tk: '40 minutdan gijigen sargyt 2-den geçse duýduryş bermek' },

    // ? İpuçları (polishHqUi tarafından data-tip olarak taşınan yardım metinleri)
    'Kurye hakkından elindeki nakit ve avans/ceza düşülür; sadece net fark kapatılır.': {
      tr: 'Kurye hakedişinden elindeki nakit teslimat bedeli, avans ve kesintiler düşülür; yalnızca net fark ödenir veya tahsil edilir.',
      ru: 'Из начислений курьера вычитаются наличные на руках, авансы и удержания; расчёт производится только по итоговой разнице.',
      tk: 'Kurýeriň hakyndan elindäki nagt, awans we tutumlar aýrylýar; diňe galan arassa tapawut hasaplaşylýar.'
    },
    'Eğer dükkan açıkken belirlenen saat sinyal vermezse veya siparişleri cevapsız bırakırsa → otomatik geçici kapatılır ve panele uyarı düşer.': {
      tr: 'İşletme açık görünmesine karşın belirlenen süre boyunca bağlantı vermezse veya siparişleri yanıtsız bırakırsa geçici olarak kapatılır ve işletmeye bildirim iletilir.',
      ru: 'Если открытое предприятие не выходит на связь дольше указанного времени или пропускает заказы, оно временно закрывается с уведомлением.',
      tk: 'Açyk dükan bellenen wagtdan köp aragatnaşyksyz galsa ýa-da sargytlary jogapsyz goýsa, wagtlaýyn ýapylýar we duýduryş iberilýär.'
    },
    'Eğer bir ürünün fiyatı tek seferde eşik orandan fazla artar veya düşerse (ör. 25 → 250 m.) → ürün gizlenir ve Onay Merkezi\'ne düşer.': {
      tr: 'Bir ürünün fiyatı tek seferde belirlenen eşikten fazla değişirse ürün geçici olarak yayından alınır ve Onay Merkezi\'ne aktarılır.',
      ru: 'При резком изменении цены товара сверх установленного порога товар временно скрывается и направляется на проверку.',
      tk: 'Harydyň bahasy bir gezekde çäkden aşa üýtgese, haryt wagtlaýyn gizlenýär we Tassyklama merkezine geçirilýär.'
    },
    'Eğer bir dükkan yoğunluk ek süresini belirlenen dakikanın üstüne çekerse → sistem üst sınıra sabitler ve dükkanı bilgilendirir.': {
      tr: 'İşletme yoğunluk ek süresini belirlenen üst sınırın üzerine çıkarırsa sistem süreyi üst sınıra sabitler ve işletmeyi bilgilendirir.',
      ru: 'Если предприятие указывает дополнительное время выше лимита, система автоматически ограничивает его установленным пределом.',
      tk: 'Dükan goşmaça taýýarlyk wagtyny çäkden ýokary goýsa, ulgam ony iň ýokary çäk bilen çäklendirýär we habar berýär.'
    },

    // PDF Çıktı Başlıkları ve Satırları
    'Sarga İş Ortağı Hesap Ekstresi':               { tr: 'Sarga İş Ortağı Hesap Özeti',              ru: 'Выписка по взаиморасчётам партнёра Sarga',   tk: 'Sarga hyzmatdaş hasap göçürmesi' },
    'Sarga Kurye Hakediş Bordrosu':                 { tr: 'Sarga Kurye Hakediş Bordrosu',             ru: 'Расчётная ведомость курьеров Sarga',         tk: 'Sarga kurýer hasaplaşyk tablisasy' },
    'Sarga Yönetici Özeti Raporu':                  { tr: 'Sarga Yönetici Özeti Raporu',              ru: 'Сводный управленческий отчёт Sarga',         tk: 'Sarga dolandyryş hasabaty' },
    'Sipariş Bazlı Döküm':                          { tr: 'Sipariş Bazlı Döküm',                      ru: 'Детализация по заказам',                     tk: 'Sargytlar boýunça jikme-jik sanaw' },
    'En Yüksek Cirolu 5 Dükkan':                    { tr: 'En Yüksek Cirolu 5 İşletme',               ru: 'Топ-5 предприятий по обороту',               tk: 'Iň ýokary dolanyşykly 5 dükan' },
    'DÖNEM NET SONUCU':                             { tr: 'DÖNEM NET SONUCU',                         ru: 'ЧИСТЫЙ РЕЗУЛЬТАТ ЗА ПЕРИОД',                 tk: 'DÖWRÜŇ ARASSA NETIJESI' },
    'TOPLAM':                                       { tr: 'TOPLAM',                                   ru: 'ИТОГО',                                      tk: 'JEMI' }
  });

  registerPatterns([
    // Dinamik çekmece ve modal başlıkları ("Ön Ek — İsim")
    { re: /^Dükkan Yönetimi — (.+)$/,     fn: (m, l) => l === 'ru' ? 'Управление предприятием — ' + m[1] : (l === 'tk' ? 'Dükan dolandyryşy — ' + m[1] : 'İşletme Yönetimi — ' + m[1]) },
    { re: /^Dükkan Röntgeni 360° — (.+)$/, fn: (m, l) => l === 'ru' ? 'Полный обзор предприятия — ' + m[1] : (l === 'tk' ? 'Dükanyň doly syny — ' + m[1] : 'Kapsamlı İnceleme — ' + m[1]) },
    { re: /^Bordro Detayı — (.+)$/,       fn: (m, l) => l === 'ru' ? 'Детализация ведомости — ' + m[1] : (l === 'tk' ? 'Hasaplaşyk jikme-jikligi — ' + m[1] : 'Bordro Ayrıntısı — ' + m[1]) },
    { re: /^Kurye Sicili & Belgeler — (.+)$/, fn: (m, l) => l === 'ru' ? 'Карточка и документы курьера — ' + m[1] : (l === 'tk' ? 'Kurýer maglumatlary we resminamalar — ' + m[1] : 'Kurye Sicili ve Belgeler — ' + m[1]) },
    { re: /^Başvuru Düzenle — (.+)$/,     fn: (m, l) => l === 'ru' ? 'Редактирование заявки — ' + m[1] : (l === 'tk' ? 'Ýüzlenmäni üýtgetmek — ' + m[1] : 'Başvuruyu Düzenle — ' + m[1]) },
    { re: /^Kuryeyi Sil — (.+)$/,         fn: (m, l) => l === 'ru' ? 'Удаление курьера — ' + m[1] : (l === 'tk' ? 'Kurýeri pozmak — ' + m[1] : 'Kuryeyi Sil — ' + m[1]) },
    { re: /^Kurye Bölgesi Değiştir — (.+)$/, fn: (m, l) => l === 'ru' ? 'Смена района курьера — ' + m[1] : (l === 'tk' ? 'Kurýeriň zolagyny üýtgetmek — ' + m[1] : 'Kurye Bölgesini Değiştir — ' + m[1]) },
    { re: /^Manuel Paket Ata — (.+)$/,    fn: (m, l) => l === 'ru' ? 'Назначение заказа — ' + m[1] : (l === 'tk' ? 'Sargyt bellemek — ' + m[1] : 'Manuel Sipariş Ata — ' + m[1]) },
    { re: /^Kupon Düzenle — (.+)$/,       fn: (m, l) => l === 'ru' ? 'Редактирование купона — ' + m[1] : (l === 'tk' ? 'Kupony üýtgetmek — ' + m[1] : 'Kuponu Düzenle — ' + m[1]) },
    { re: /^Kampanya Düzenle — (.+)$/,    fn: (m, l) => l === 'ru' ? 'Редактирование акции — ' + m[1] : (l === 'tk' ? 'Aksiýany üýtgetmek — ' + m[1] : 'Kampanyayı Düzenle — ' + m[1]) },
    { re: /^Komisyon Tahsilatı — (.+)$/,  fn: (m, l) => l === 'ru' ? 'Получение комиссии — ' + m[1] : (l === 'tk' ? 'Komissiýa kabul etmek — ' + m[1] : 'Komisyon Tahsilatı — ' + m[1]) },
    { re: /^Hakediş Ödemesi — (.+)$/,     fn: (m, l) => l === 'ru' ? 'Выплата вознаграждения — ' + m[1] : (l === 'tk' ? 'Hasaplaşyk tölegi — ' + m[1] : 'Hakediş Ödemesi — ' + m[1]) },
    { re: /^Talebi Yanıtla & Çöz — (.+)$/, fn: (m, l) => l === 'ru' ? 'Ответ и закрытие обращения — ' + m[1] : (l === 'tk' ? 'Ýüzlenmä jogap bermek — ' + m[1] : 'Talebi Yanıtla ve Çözümle — ' + m[1]) },
    { re: /^Yönetici Yetki & Düzenle — (.+)$/, fn: (m, l) => l === 'ru' ? 'Права администратора — ' + m[1] : (l === 'tk' ? 'Dolandyryjy ygtyýarlyklary — ' + m[1] : 'Yönetici Yetkileri — ' + m[1]) },
    { re: /^Düzenle: (.+)$/,              fn: (m, l) => l === 'ru' ? 'Редактирование: ' + m[1] : (l === 'tk' ? 'Üýtgetmek: ' + m[1] : 'Düzenle: ' + m[1]) },
    { re: /^Hedef: (.+)$/,                fn: (m, l) => l === 'ru' ? 'Цель: ' + m[1] : (l === 'tk' ? 'Nyşana: ' + m[1] : 'Hedef: ' + m[1]) },
    { re: /^Favori: (.+)$/,               fn: (m, l) => l === 'ru' ? 'Чаще всего: ' + m[1] : (l === 'tk' ? 'Halaýany: ' + m[1] : 'Tercih: ' + m[1]) },
    { re: /^Bitiş: (.+)$/,                fn: (m, l) => l === 'ru' ? 'До: ' + m[1] : (l === 'tk' ? 'Möhleti: ' + m[1] : 'Bitiş: ' + m[1]) },
    { re: /^Son: (.+)$/,                  fn: (m, l, tr) => (l === 'ru' ? 'Посл.: ' : (l === 'tk' ? 'Soňky: ' : 'Son: ')) + tr(m[1], l) },
    { re: /^Karne ([A-F]) \((\d+)\)$/,    fn: (m, l) => l === 'ru' ? 'Оценка ' + m[1] + ' (' + m[2] + ')' : (l === 'tk' ? 'Baha ' + m[1] + ' (' + m[2] + ')' : 'Performans ' + m[1] + ' (' + m[2] + ')') },
    { re: /^Kalite (\d+)$/,               fn: (m, l) => l === 'ru' ? 'Качество ' + m[1] : (l === 'tk' ? 'Hil ' + m[1] : 'Kalite ' + m[1]) },
    { re: /^(\d+)\s*İhlal$/,              fn: (m, l) => l === 'ru' ? 'Нарушений: ' + m[1] : (l === 'tk' ? m[1] + ' bozulma' : m[1] + ' İhlal') },
    { re: /^Ort\.\s+(.+)$/,               fn: (m, l) => (l === 'ru' ? 'Сред. ' : (l === 'tk' ? 'Ortaça ' : 'Ort. ')) + m[1] },
    { re: /^Sarga %(\d+)$/,               fn: (m, l) => l === 'ru' ? 'Sarga ' + m[1] + '%' : 'Sarga %' + m[1] },
    { re: /^Dükkan %(\d+)$/,              fn: (m, l) => l === 'ru' ? 'Предпр. ' + m[1] + '%' : (l === 'tk' ? 'Dükan %' + m[1] : 'İşletme %' + m[1]) },
    { re: /^(\d+)\s*\/\s*(\d+)\s*Kalkan Aktif$/, fn: (m, l) => l === 'ru' ? 'Активно правил: ' + m[1] + '/' + m[2] : (l === 'tk' ? m[1] + '/' + m[2] + ' gorag işjeň' : m[1] + '/' + m[2] + ' Kural Etkin') },
    { re: /^(\d+)\s*\/\s*(\d+)\s*açık$/,  fn: (m, l) => l === 'ru' ? 'Вкл.: ' + m[1] + '/' + m[2] : (l === 'tk' ? m[1] + '/' + m[2] + ' açyk' : m[1] + '/' + m[2] + ' açık') },
    { re: /^(\d+)\s*sekme erişimi$/,      fn: (m, l) => l === 'ru' ? 'Доступно разделов: ' + m[1] : (l === 'tk' ? m[1] + ' bölüm ygtyýary' : m[1] + ' bölüm yetkisi') },
    { re: /^(\d+)\s*aktif mesaj$/,        fn: (m, l) => l === 'ru' ? 'Активных сообщений: ' + m[1] : (l === 'tk' ? m[1] + ' işjeň hat' : m[1] + ' aktif mesaj') },
    { re: /^(\d+)\s*toplam onay$/,        fn: (m, l) => l === 'ru' ? 'Всего согласий: ' + m[1] : (l === 'tk' ? 'Jemi ' + m[1] + ' tassyklama' : m[1] + ' toplam onay') },
    { re: /^(\d+)\s*kelime$/,             fn: (m, l) => l === 'ru' ? 'Слов: ' + m[1] : (l === 'tk' ? m[1] + ' söz' : m[1] + ' sözcük') },
    { re: /^(\d+)\s*alarm$/,              fn: (m, l) => l === 'ru' ? 'Предупреждений: ' + m[1] : (l === 'tk' ? m[1] + ' duýduryş' : m[1] + ' uyarı') },
    { re: /^(\d+)\s*uyarı$/,              fn: (m, l) => l === 'ru' ? 'Замечаний: ' + m[1] : (l === 'tk' ? m[1] + ' duýduryş' : m[1] + ' uyarı') },
    { re: /^Sarga Finansal P&L Raporu \((.+)\)$/, fn: (m, l) => l === 'ru' ? 'Финансовый отчёт о прибылях и убытках Sarga (' + m[1] + ')' : (l === 'tk' ? 'Sarga maliýe girdeji we çykdajy hasabaty (' + m[1] + ')' : 'Sarga Finansal Kâr ve Zarar Raporu (' + m[1] + ')') }
  ]);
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
