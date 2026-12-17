// İndirme menüsü: sitenin indir düğmesine (dugmeler.js) ya da köşedeki yuvarlak düğmeye basınca hemen altında açılır,
// sayfa kayınca düğmeyle birlikte kayar. Renkleri ve yazı tipi sitenin düğmesinden alınır, sitenin kendi menüsü gibi görünür.
// Listede videolar tek tek seçilebilir; giriş isteyen videoda riskleri anlatıp hesapla denemeyi önerir.
const Kutu = (() => {
  const api = globalThis.browser ?? chrome;
  // Eklenti yeniden yüklenince eski sekmelerdeki menü ona ulaşamaz
  // Chrome o durumda hatayı Promise yerine hemen fırlatıyor; ikisi de yakalanmalı, yoksa menü 'Gönderiliyor'da kalır
  const ask = message => Promise.resolve().then(() => api.runtime.sendMessage(message)).catch(() => null)
    .then(answer => answer || { ok: false, error: 'Eklenti güncellendi, bu sekme eski kaldı. Sayfayı yenile (F5) ve tekrar dene.' });
  const wait = ms => new Promise(r => setTimeout(r, ms));

  // innerHTML kullanılmıyor: YouTube gibi siteler (Trusted Types) HTML metni yazmayı engelliyor
  const make = (tag, props = {}, ...children) => {
    const el = document.createElement(tag);
    Object.assign(el, props);
    el.append(...children);
    return el;
  };
  const SVG = 'http://www.w3.org/2000/svg';
  const ICONS = {
    video: 'M4 6h11a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zm12 4 5-3v10l-5-3',
    photo: 'M4 5h16v14H4zM4 15l4.5-4.5 4 4 3-3L20 16M15.5 9.5h.01',
    audio: 'M9 18V6l11-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
    list: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
    hide: 'M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-2.6 3.2M6.3 7.6A17 17 0 0 0 3 12s4 6 9 6a9 9 0 0 0 4.4-1.1',
    down: 'M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19h14',
    quality: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4',
    account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c0-3.5 3.6-6 8-6s8 2.5 8 6',
  };
  // Hesap çerezi verilebilen siteler (sunucu.py COOKIE_SITES ve SITE_ALIASES ile aynı)
  const COOKIE_SITES = ['facebook.com', 'instagram.com', 'tiktok.com', 'x.com', 'twitch.tv', 'kick.com', 'reddit.com', 'vimeo.com', 'youtube.com'];
  const ALIASES = { 'fb.watch': 'facebook.com', 'twitter.com': 'x.com', 'redd.it': 'reddit.com', 'youtu.be': 'youtube.com' };
  function cookieSite(url) {
    let host = '';
    try { host = new URL(url).hostname; } catch {}
    for (const [domain, site] of [...Object.entries(ALIASES), ...COOKIE_SITES.map(s => [s, s])])
      if (host === domain || host.endsWith('.' + domain)) return site;
    return null;
  }
  function icon(name) {
    const svg = document.createElementNS(SVG, 'svg');
    for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', ICONS[name]);
    svg.append(path);
    return svg;
  }
  const item = (iconName, label, onclick, hint = '') => {
    const b = make('button', { type: 'button', className: 'item', onclick }, icon(iconName), make('span', { textContent: label }));
    if (hint) b.append(make('small', { textContent: hint }));
    b.setAttribute('role', 'menuitem');
    return b;
  };

  const host = document.createElement('div');
  // Shadow DOM: sitenin kendi stilleri menüyü bozmasın
  const root = host.attachShadow({ mode: 'closed' });
  root.append(make('style', { textContent: `
    :host { all: initial; }
    .menu { --bg: #282828; --fg: #f1f1f1; --muted: #aaa; --hover: rgba(255,255,255,.1); --line: rgba(255,255,255,.12);
      position: fixed; z-index: 2147483647; min-width: 240px; max-width: min(380px, calc(100vw - 16px)); box-sizing: border-box;
      padding: 8px 0; border-radius: 12px; background: var(--bg); color: var(--fg); font-size: 14px; line-height: 20px;
      box-shadow: 0 4px 32px rgba(0,0,0,.35); }
    .menu.light { --bg: #fff; --fg: #0f0f0f; --muted: #606060; --hover: rgba(0,0,0,.06); --line: rgba(0,0,0,.1);
      box-shadow: 0 4px 32px rgba(0,0,0,.18); }
    .menu[hidden], .fab[hidden] { display: none; }
    .item { display: flex; align-items: center; gap: 14px; width: 100%; min-height: 40px; padding: 0 16px; border: 0;
      background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
    .item span { flex: 1; }
    .item small { color: var(--muted); font-size: 12px; }
    .item svg { flex: none; width: 22px; height: 22px; }
    .item:hover, .item:focus-visible { background: var(--hover); outline: none; }
    hr { margin: 8px 0; border: 0; border-top: 1px solid var(--line); }
    .text { padding: 8px 16px; overflow-wrap: anywhere; }
    .text a { color: inherit; }
    ul { margin: 6px 0 0; padding-left: 18px; display: grid; gap: 4px; }
    .actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; padding: 8px 16px 4px; }
    .pill { min-height: 36px; padding: 0 16px; border: 0; border-radius: 18px; background: var(--fg); color: var(--bg);
      font: inherit; font-weight: 500; cursor: pointer; }
    .pill.quiet { background: var(--hover); color: var(--fg); }
    .actions select { min-height: 36px; margin-right: auto; padding: 0 10px; border: 1px solid var(--line); border-radius: 18px;
      background: var(--bg); color: var(--fg); font: inherit; cursor: pointer; }
    .pill:disabled { opacity: .4; cursor: default; }
    .pill:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
    .check:has(input:focus-visible) { outline: 2px solid var(--fg); outline-offset: -2px; }
    .check { display: flex; align-items: center; gap: 12px; min-height: 36px; padding: 0 16px; cursor: pointer; }
    .check span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .check input { flex: none; width: 18px; height: 18px; margin: 0; accent-color: var(--fg); }
    .check:hover { background: var(--hover); }
    .items { max-height: min(320px, 45vh); overflow-y: auto; border-block: 1px solid var(--line); }
    .grid { display: grid; grid-template-columns: repeat(3, 96px); gap: 6px; padding: 8px 16px; max-height: min(320px, 45vh);
      overflow-y: auto; border-block: 1px solid var(--line); }
    .tile { position: relative; width: 96px; height: 96px; padding: 0; border: 0; border-radius: 8px; overflow: hidden;
      background: var(--hover); color: var(--fg); cursor: pointer; }
    .tile img { width: 100%; height: 100%; object-fit: cover; display: block; transition: opacity .15s; }
    .tile > svg { width: 32px; height: 32px; }
    .tile[aria-pressed="false"] img, .tile[aria-pressed="false"] > svg { opacity: .35; }
    .tile .mark { position: absolute; top: 6px; right: 6px; display: grid; place-items: center; width: 22px; height: 22px;
      border-radius: 50%; box-sizing: border-box; border: 2px solid #fff; background: rgba(0,0,0,.35); color: #fff;
      font: 700 12px/1 sans-serif; }
    .tile[aria-pressed="true"] .mark { background: #0095f6; border-color: #0095f6; }
    .filters { display: flex; flex-wrap: wrap; gap: 0 4px; }
    .tile[hidden] { display: none; }
    .tile .badge { position: absolute; left: 6px; bottom: 6px; width: 18px; height: 18px; color: #fff;
      filter: drop-shadow(0 0 2px rgba(0,0,0,.8)); }
    .tile:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
    .fab { position: fixed; right: 20px; bottom: 20px; z-index: 2147483646; display: grid; place-items: center;
      width: 48px; height: 48px; border: 0; border-radius: 50%; background: #282828; color: #f1f1f1; cursor: pointer;
      box-shadow: 0 2px 12px rgba(0,0,0,.4); }
    .fab svg { width: 24px; height: 24px; }
    .fab:hover { background: #3a3a3a; }
    .fab:focus-visible { outline: 3px solid #f1f1f1; outline-offset: 2px; }` }));
  const menu = make('div', { className: 'menu', hidden: true });
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', 'İndir');
  const fab = make('button', { type: 'button', className: 'fab', hidden: true, title: 'İndir' }, icon('down'));
  fab.setAttribute('aria-label', 'İndir (İndirici)');
  root.append(menu, fab);

  const dismissed = new Set();
  let shownFor = null, anchor = null, fabUrl = null;
  let run = 0;  // her yeni açılış eski bekleyen işleri geçersiz kılar
  const siteLink = () => make('a', { href: 'http://localhost:8765', target: '_blank', rel: 'noopener', textContent: 'Siteden takip et' });

  // Adreste list= olması yetmez (bozuk ya da silinmiş liste olabilir): YouTube listeyi yanda gerçekten gösteriyor mu?
  // shortcut: YouTube'un masaüstü sayfa yapısına bağlı; YouTube değiştirirse liste seçenekleri çıkmaz, menü yine çalışır
  const listShown = () => !!document.querySelector('ytd-playlist-panel-renderer ytd-playlist-panel-video-renderer');

  function sync() {
    if (shownFor || fabUrl) { if (!host.isConnected) document.documentElement.append(host); }
    else host.remove();
  }

  // Sitenin düğmesinin yazı rengi açıksa site koyu temadadır
  function theme(el) {
    const style = getComputedStyle(el);
    const [r, g, b] = (style.color.match(/\d+(\.\d+)?/g) || [241, 241, 241]).map(Number);
    menu.classList.toggle('light', 0.299 * r + 0.587 * g + 0.114 * b < 128);
    menu.style.fontFamily = el === fab ? 'Roboto, "Segoe UI", Arial, sans-serif' : style.fontFamily;
  }

  // Düğmenin altına (yer yoksa üstüne), ekrandan taşmadan; düğme ekrandan çıkarsa menü kapanır
  function place() {
    if (!shownFor) return;
    if (!anchor.isConnected) return hide();
    const r = anchor.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight || (!r.width && !r.height)) return hide();
    const { width, height } = menu.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.right - width, innerWidth - width - 8));
    const below = r.bottom + 4;
    const top = below + height <= innerHeight - 8 || r.top - height - 4 < 8 ? below : r.top - height - 4;
    Object.assign(menu.style, { left: Math.max(8, left) + 'px', top: top + 'px' });
  }
  let frame = 0;
  const follow = () => { if (shownFor && !frame) frame = requestAnimationFrame(() => { frame = 0; place(); }); };
  // capture: sayfanın içindeki kayan kutular da (TikTok akışı gibi) yakalanır
  addEventListener('scroll', follow, true);
  addEventListener('resize', follow);
  addEventListener('pointerdown', e => {
    const path = e.composedPath();
    if (shownFor && !path.includes(host) && !path.includes(anchor)) hide();
  }, true);
  addEventListener('keydown', e => {
    if (!shownFor) return;
    if (e.key === 'Escape') { hide(); anchor?.focus?.(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [...menu.querySelectorAll('.item')];
    if (!items.length) return;
    e.preventDefault();
    const at = items.indexOf(root.activeElement);
    items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
  }, true);

  function show(...content) {
    menu.replaceChildren(...content);
    place();
  }
  const say = (...content) => show(make('div', { className: 'text' }, ...content));

  // kind: 'video', 'photo' (tek fotoğraf), 'photos' (birden çok), 'mixed' (video ve fotoğraf); fotoğrafta ses seçeneği yok
  const MAIN = {
    video: ['video', 'Video indir', 'MP4'],
    photo: ['photo', 'Fotoğrafı indir', ''],
    photos: ['photo', 'Fotoğrafları indir', ''],
    mixed: ['video', 'Hepsini indir', 'Video ve fotoğraf'],
  };
  // İndirilecek bir şey bulunamadığında menünün yerinde kısa bir açıklama
  function note(button, text) {
    shownFor = null;
    anchor = button;
    run++;
    theme(button);
    menu.hidden = false;
    sync();
    say(text);
  }
  function open(url, button, kind = 'video') {
    if (shownFor === url && anchor === button) return hide();  // aynı düğmeye ikinci basış kapatır
    shownFor = url;
    anchor = button;
    run++;
    let isListPage = false;
    try { isListPage = new URL(url).pathname === '/playlist'; } catch {}
    const list = isListPage || (url === location.href && listShown()) ? listOf(url) : null;
    theme(button);
    menu.hidden = false;
    sync();
    const items = [
      ...(isListPage ? [] : [
        item(MAIN[kind][0], MAIN[kind][1], () => download(url, 'mp4', kind), MAIN[kind][2]),
        // Birden çok fotoğraf: önizlemeli seçim
        ...(['photos', 'mixed'].includes(kind) ? [item('list', 'Seçerek indir', () => pickPhotos(url))] : []),
        ...(kind === 'video' ? [item('quality', 'Kalite seç', () => pickQuality(url))] : []),
        ...(kind.startsWith('photo') ? [] : [item('audio', 'Sadece ses', () => download(url, 'mp3', 'audio'), 'MP3')])]),
      ...(list ? [
        ...(isListPage ? [] : [make('hr')]),
        item('list', 'Listeden video seç', () => pickFromList(list, 'mp4'), 'MP4'),
        item('list', 'Listeden ses seç', () => pickFromList(list, 'mp3'), 'MP3')] : []),
      make('hr'),
      item('photo', 'Sayfadaki medyayı topla', pickPage),
      // Hata beklemeden hesabı vermek (gizli/üyelere özel içerik); onaylanınca bu sitede hep hesapla iner
      ...(cookieSite(url) ? [make('hr'), item('account', 'Hesabımı kullan', () => risks(cookieSite(url),
        () => say(`Hesabın verildi. Bundan sonra ${cookieSite(url)} indirmeleri hesabınla yapılır; sitede çerezini silebilirsin.`)))] : []),
      ...(button === fab ? [make('hr'), item('hide', 'Bu sayfada gizle', () => { dismissed.add(url); setFab(null); })] : []),
    ];
    show(...items);
    items[0].focus({ preventScroll: true });
  }
  function hide() {
    shownFor = null;
    anchor = null;
    run++;
    menu.hidden = true;
    menu.replaceChildren();
    sync();
  }
  // Köşedeki yuvarlak düğme: sitenin kendi satırına düğme eklenemeyen video sayfalarında
  function setFab(url) {
    fabUrl = url;
    fab.hidden = !url;
    if (!url && anchor === fab) hide();
    sync();
  }
  fab.onclick = () => open(fabUrl, fab);

  // Menü açıkken hâlâ aynı açılışa mı bakıyoruz? Kapanır ya da başka düğmeye basılırsa bekleyen iş durur.
  const session = () => { const mine = ++run, page = shownFor; return () => mine === run && page === shownFor; };

  async function poll(id, current, onConfirm) {
    for (let i = 0; i < 120; i++) {
      await wait(1000);
      if (!current()) return null;
      const { job } = await ask({ type: 'status', id });
      if (!job || ['queued', 'looking'].includes(job.state)) continue;
      if (job.state === 'confirm' && onConfirm) return onConfirm(job);
      return job;
    }
    say('Hâlâ hazırlanıyor. ', siteLink());
    return null;
  }
  async function started(current, text) {
    say(text, siteLink());
    await wait(4000);
    if (current()) hide();
  }

  async function download(target, format, kind, pick, quality) {
    const current = session();
    say('Gönderiliyor...');
    const sent = await ask({ type: 'job', url: target, format, list: false, pick, quality });
    if (!current()) return;
    if (!sent.ok) return say(sent.error);
    say('İndirme başlıyor... ', siteLink());
    // Site linke bakarken bekle: giriş isterse burada sorabilelim
    const job = await poll(sent.id, current, job => job);
    if (!job || !current()) return;
    if (job.state === 'error') return failed(job, () => download(target, format, kind, pick, quality));
    if (job.state === 'confirm') return choose(job, current);  // tek video sanılan link liste çıktı
    started(current, { photo: 'Fotoğraf indiriliyor. ', photos: 'Fotoğraflar indiriliyor. ' }[kind] || 'İndiriliyor. ');
  }

  async function pickFromList(list, format) {
    const current = session();
    say('Liste hazırlanıyor...');
    const sent = await ask({ type: 'job', url: list, format, list: false });
    if (!current()) return;
    if (!sent.ok) return say(sent.error);
    const job = await poll(sent.id, current, job => job);
    if (!job || !current()) return;
    if (job.state === 'error') return failed(job, () => pickFromList(list, format));
    if (job.state !== 'confirm') return started(current, 'İndiriliyor. ');
    choose(job, current);
  }

  // Videonun gerçekten olan kaliteleri; 1080p üstü YouTube'da VP9/AV1 olur, VLC açar ama bazı oynatıcılar açmaz
  async function pickQuality(url) {
    const current = session();
    say('Kaliteler yükleniyor...');
    const result = await ask({ type: 'qualities', url });
    if (!current()) return;
    if (!result.ok) return say(result.error);
    const heights = result.data || [];
    if (!heights.length) return download(url, 'mp4', 'video');
    const NAMES = { 4320: '8K', 2160: '4K', 1440: '2K', 1080: 'Full HD', 720: 'HD' };
    const items = heights.map(h => item('video', `${h}p`, () => download(url, 'mp4', 'video', undefined, h),
      (NAMES[h] || '') + (h > 1080 ? ' · VLC ile aç' : '')));
    if (heights[0] > 1080)  // en yüksek kalite her oynatıcıda açılmıyor: açılan sürümü de sun
      items.push(item('video', 'Her yerde açılsın', () => download(url, 'mp4', 'video', undefined, -1), 'en fazla 1080p'));
    show(...items);
    items[0].focus({ preventScroll: true });
  }

  // Gönderideki fotoğraflar önizlemeyle gelir, hepsi seçili; dokunulan seçimden çıkar
  async function pickPhotos(url) {
    const current = session();
    say('Fotoğraflar yükleniyor...');
    const result = await ask({ type: 'media', url });
    if (!current()) return;
    if (!result.ok) return say(result.error);
    const media = result.data || [];
    if (media.length < 2) return download(url, 'mp4', media[0]?.video ? 'video' : 'photo');
    const tiles = media.map((m, i) => {
      const tile = make('button', { type: 'button', className: 'tile', title: `${i + 1}. ${m.video ? 'video' : 'fotoğraf'}` });
      tile.setAttribute('aria-pressed', 'true');
      if (m.thumb) tile.append(make('img', { src: m.thumb, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' }));
      else tile.append(icon('video'));
      if (m.video && m.thumb) { const b = icon('video'); b.classList.add('badge'); tile.append(b); }
      tile.append(make('span', { className: 'mark', textContent: '✓' }));
      tile.onclick = () => { tile.setAttribute('aria-pressed', String(tile.getAttribute('aria-pressed') !== 'true')); update(); };
      return tile;
    });
    const chosen = () => tiles.flatMap((t, i) => (t.getAttribute('aria-pressed') === 'true' ? [i + 1] : []));
    const every = make('input', { type: 'checkbox', checked: true });
    const go = make('button', { type: 'button', className: 'pill' });
    const update = () => {
      const n = chosen().length;
      tiles.forEach(t => { t.querySelector('.mark').textContent = t.getAttribute('aria-pressed') === 'true' ? '✓' : ''; });
      every.checked = n === tiles.length;
      every.indeterminate = n > 0 && n < tiles.length;
      go.textContent = `İndir (${n})`;
      go.disabled = n === 0;
    };
    every.onchange = () => { tiles.forEach(t => t.setAttribute('aria-pressed', String(every.checked))); update(); };
    go.onclick = () => {
      const pick = chosen();
      download(url, 'mp4', pick.length > 1 ? 'photos' : 'photo', pick.length === tiles.length ? undefined : pick);
    };
    const cancel = make('button', { type: 'button', className: 'pill quiet', textContent: 'Vazgeç', onclick: hide });
    update();
    show(
      make('label', { className: 'check' }, every, make('span', { textContent: `Hepsi (${tiles.length})` })),
      make('div', { className: 'grid' }, ...tiles),
      make('div', { className: 'actions' }, cancel, go));
  }

  // Sayfadaki fotoğraf, video ve ses dosyaları (DownThemAll gibi). blob: ile akan videoların
  // tek bir dosya adresi yok, onlar toplanamaz; onlar için İndir (yt-dlp) var.
  const VIDEO_EXT = /\.(mp4|webm|mov|m4v|mkv)$/i, AUDIO_EXT = /\.(mp3|m4a|ogg|opus|wav|flac)$/i;
  const PHOTO_EXT = /\.(jpe?g|png|webp|gif|avif|bmp|svg)$/i;
  function collect() {
    const found = new Map();
    const add = (url, kind, thumb, w = 0, h = 0) => {
      try { url = new URL(url, location.href).href; } catch { return; }
      if (!/^https?:/.test(url)) return;
      const old = found.get(url);
      if (!old || w * h > old.w * old.h) found.set(url, { url, kind, thumb: thumb || old?.thumb || '', w, h });
    };
    const biggest = img => {  // srcset'teki en büyük boy
      let best = img.currentSrc || img.src, size = 0;
      for (const part of (img.getAttribute('srcset') || '').split(/,\s+/)) {
        const [u, d] = part.trim().split(/\s+/);
        if (u && parseFloat(d) > size) { size = parseFloat(d); best = u; }
      }
      return best;
    };
    for (const img of document.images) if (img.currentSrc || img.src)
      add(biggest(img), 'photo', img.currentSrc || img.src, img.naturalWidth, img.naturalHeight);
    for (const m of document.querySelectorAll('video, audio'))
      for (const src of [m.currentSrc, m.src, ...[...m.querySelectorAll('source')].map(s => s.src)])
        if (src) add(src, m.tagName === 'VIDEO' ? 'video' : 'audio', m.poster, m.videoWidth, m.videoHeight);
    for (const a of document.querySelectorAll('a[href]')) {
      const kind = VIDEO_EXT.test(a.pathname) ? 'video' : AUDIO_EXT.test(a.pathname) ? 'audio' : PHOTO_EXT.test(a.pathname) ? 'photo' : null;
      if (kind) add(a.href, kind, kind === 'photo' ? a.href : '');
    }
    return [...found.values()];
  }

  function pickPage() {
    const media = collect();
    if (!media.length) return say('Bu sayfada indirilebilir fotoğraf ya da video dosyası bulunamadı. Video akış olarak geliyorsa İndir\'i dene.');
    const small = m => m.kind === 'photo' && m.w && m.h && (m.w < 100 || m.h < 100);  // ikon, logo
    const tiles = media.map(m => {
      const tile = make('button', { type: 'button', className: 'tile', title: `${m.url.split(/[?#]/)[0].split('/').pop() || m.url}${m.w ? ` (${m.w}x${m.h})` : ''}` });
      tile.setAttribute('aria-pressed', String(!small(m)));
      if (m.thumb) tile.append(make('img', { src: m.thumb, alt: '', loading: 'lazy' }));
      else tile.append(icon(m.kind === 'audio' ? 'audio' : 'video'));
      if (m.kind !== 'photo' && m.thumb) { const b = icon('video'); b.classList.add('badge'); tile.append(b); }
      tile.append(make('span', { className: 'mark' }));
      tile.onclick = () => { tile.setAttribute('aria-pressed', String(tile.getAttribute('aria-pressed') !== 'true')); update(); };
      return tile;
    });
    // Türe göre süzgeç; küçük resimler başta gizli
    const groups = [['photo', 'Fotoğraf', m => m.kind === 'photo' && !small(m)], ['video', 'Video', m => m.kind === 'video'],
      ['audio', 'Ses', m => m.kind === 'audio'], ['small', 'Küçük resim', small]]
      .map(([key, label, test]) => ({ key, label, test, n: media.filter(test).length })).filter(g => g.n);
    const shown = Object.fromEntries(groups.map(g => [g.key, g.key !== 'small']));
    const filters = groups.map(g => {
      const box = make('input', { type: 'checkbox', checked: shown[g.key] });
      box.onchange = () => { shown[g.key] = box.checked; update(); };
      return make('label', { className: 'check' }, box, make('span', { textContent: `${g.label} (${g.n})` }));
    });
    const visible = i => groups.some(g => shown[g.key] && g.test(media[i]));
    const chosen = () => media.filter((m, i) => visible(i) && tiles[i].getAttribute('aria-pressed') === 'true').map(m => m.url);
    const every = make('input', { type: 'checkbox' });
    const go = make('button', { type: 'button', className: 'pill' });
    const update = () => {
      const n = chosen().length, seen = tiles.filter((t, i) => visible(i)).length;
      tiles.forEach((t, i) => { t.hidden = !visible(i); t.querySelector('.mark').textContent = t.getAttribute('aria-pressed') === 'true' ? '✓' : ''; });
      every.checked = n > 0 && n === seen;
      every.indeterminate = n > 0 && n < seen;
      go.textContent = `İndir (${Math.min(n, 300)})`;
      go.disabled = n === 0;
    };
    every.onchange = () => { tiles.forEach((t, i) => { if (visible(i)) t.setAttribute('aria-pressed', String(every.checked)); }); update(); };
    go.onclick = async () => {
      const files = chosen().slice(0, 300), current = session();
      say('Gönderiliyor...');
      const sent = await ask({ type: 'job', url: location.href, format: 'mp4', files, title: document.title });
      if (!current()) return;
      if (!sent.ok) return say(sent.error);
      started(current, `${files.length} dosya "${document.title || location.hostname}" klasörüne iniyor. `);
    };
    const cancel = make('button', { type: 'button', className: 'pill quiet', textContent: 'Vazgeç', onclick: hide });
    update();
    show(
      make('div', { className: 'filters' }, ...filters),
      make('label', { className: 'check' }, every, make('span', { textContent: 'Görünenlerin hepsi' })),
      make('div', { className: 'grid' }, ...tiles),
      make('div', { className: 'actions' }, cancel, go));
  }

  // Listedeki videolar işaretli gelir; kaldırılanlar inmez
  function choose(job, current) {
    const choices = job.choices || [];
    const boxes = choices.map(() => make('input', { type: 'checkbox', checked: true }));
    const every = make('input', { type: 'checkbox', checked: true });
    const go = make('button', { type: 'button', className: 'pill' });
    const update = () => {
      const n = boxes.filter(b => b.checked).length;
      every.checked = n === boxes.length;
      every.indeterminate = n > 0 && n < boxes.length;
      go.textContent = `İndir (${n})`;
      go.disabled = n === 0;
    };
    boxes.forEach(b => { b.onchange = update; });
    every.onchange = () => { boxes.forEach(b => { b.checked = every.checked; }); update(); };
    go.onclick = async () => {
      const pick = boxes.flatMap((b, i) => (b.checked ? [i] : []));
      say('Gönderiliyor...');
      const result = await ask({ type: 'accept', id: job.id, pick,
        quality: Number(quality.value) });
      if (!current()) return;
      if (!result.ok) return say(result.error);
      started(current, `${pick.length} ${job.format === 'mp3' ? 'ses' : 'video'} indiriliyor. `);
    };
    const cancel = make('button', { type: 'button', className: 'pill quiet', textContent: 'Vazgeç' });
    cancel.onclick = async () => { await ask({ type: 'cancel', id: job.id }); hide(); };
    // Videonun kalitesi; yoksa en yakın düşüğü iner (sitedeki seçiciyle aynı)
    const quality = make('select', { title: 'Kalite' }, ...[['0', 'En yüksek kalite'], ['4320', '8K'],
      ['2160', '4K'], ['1440', '1440p'], ['1080', '1080p'], ['720', '720p'], ['480', '480p'], ['-1', 'Her yerde açılsın']]
      .map(([value, textContent]) => make('option', { value, textContent })));
    quality.setAttribute('aria-label', 'Kalite');
    update();
    show(
      make('label', { className: 'check' }, every,
        make('span', { textContent: `Hepsi (${choices.length}${choices.length >= 500 ? ', ilk 500' : ''})` })),
      make('div', { className: 'items' }, ...choices.map((title, i) =>
        make('label', { className: 'check', title }, boxes[i], make('span', { textContent: `${i + 1}. ${title}` })))),
      make('div', { className: 'actions' }, ...(job.format === 'mp4' ? [quality] : []), cancel, go));
    every.focus({ preventScroll: true });
  }

  function failed(job, retry) {
    // Giriş gerektirebilecek bir sitede, henüz hesap çerezi verilmeden düştüyse hesapla denemeyi öner
    if (!job.cookie_site || job.used_cookies) return say(job.error);
    const tryIt = make('button', { type: 'button', className: 'pill', textContent: 'Hesabınla dene' });
    tryIt.onclick = () => risks(job.cookie_site, retry);
    show(
      make('div', { className: 'text' }, job.error,
        job.error.includes('giriş') ? '' : ' Video herkese açık değilse ama senin hesabında açılıyorsa hesabınla deneyebilirsin.'),
      make('div', { className: 'actions' }, tryIt));
  }

  function risks(site, retry) {
    const yes = make('button', { type: 'button', className: 'pill', textContent: 'Anladım, hesabımla indir' });
    const no = make('button', { type: 'button', className: 'pill quiet', textContent: 'Vazgeç' });
    yes.onclick = () => giveCookies(site, retry);
    no.onclick = hide;
    show(
      make('div', { className: 'text' },
        `Hesabınla indirmek için eklenti, bu tarayıcıdaki ${site} oturum çerezlerini bilgisayarındaki İndirici'ye verecek. Bilmen gerekenler:`,
        make('ul', {},
          make('li', { textContent: 'Site otomatik indirmeyi fark edip hesabını geçici ya da kalıcı kısıtlayabilir. Az ve tek tek indir.' }),
          make('li', { textContent: 'Bu çerezler hesabının açık oturumudur. Sadece bu bilgisayarda, İndirici klasöründe durur; o klasörü kimseyle paylaşma.' }),
          make('li', { textContent: `İstediğin zaman sitede "${site} çerezini sil" ile kaldırabilirsin.` }))),
      make('div', { className: 'actions' }, no, yes));
  }

  async function giveCookies(site, retry) {
    const current = session();
    say('Çerezler veriliyor...');
    const result = await ask({ type: 'cookies', site });
    if (!current()) return;
    if (!result.ok) return say(result.error);
    retry();
  }

  // Eklenti simgesine basıldı: bu sayfada video sayfası sanılmasa da köşe düğmesi ve menü açılsın
  const summoned = new Set();
  api.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.type !== 'menu') return;
    reply({ ok: true });  // cevap gelmezse arka plan menü yok sanıp kodu ikinci kez ekler
    const url = location.href;
    summoned.add(url);
    dismissed.delete(url);
    setFab(url);
    open(url, fab);
  });

  ask({ type: 'hello' });
  return { open, hide, note, setFab, dismissed, listShown, summoned };
})();

// Köşe düğmesi: site düğmesi (dugmeler.js) olmayan video sayfalarında çıkar.
// YouTube, Instagram gibi siteler sayfayı yenilemeden adres değiştiriyor, o yüzden adresi izliyoruz.
(() => {
  let last = null, lastUrl = location.href;
  setInterval(() => {
    const url = location.href;
    if (url !== lastUrl) Kutu.hide();  // başka videoya geçildi: açık menü eskisine ait
    lastUrl = url;
    const button = siteButtonShown();  // sitenin kendi satırına düğme eklendiyse köşe düğmesi gereksiz
    const asked = Kutu.summoned.has(url);
    const state = url + button + Kutu.dismissed.has(url) + asked;
    if (state === last) return;
    last = state;
    Kutu.setFab(((isVideoPage(url) && !button) || asked) && !Kutu.dismissed.has(url) ? url : null);
  }, 700);
})();
