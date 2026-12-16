// Sitelerin kendi düğme satırına (Beğen / Paylaş yanına) indir düğmesi ekler. Basınca indirme kutusu (sayfa.js) açılır.
// Siteler sayfa yapısını sık değiştirir: yer bulunamazsa düğme eklenmez ve video sayfalarında köşe kutusu çıkar.
// shortcut: seçiciler 2026-12 sürümlerine göre (YouTube, X, Instagram, TikTok, Kick, Facebook); bir site değişince o sitenin bloğunu güncelle
const siteButtonShown = () => !!document.querySelector('.indirici-dugme');

(() => {
  const SVG = 'http://www.w3.org/2000/svg';
  function icon(size) {
    const svg = document.createElementNS(SVG, 'svg');
    for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
      'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', 'M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19h14');  // aşağı ok ve çizgi
    svg.append(path);
    // Sitelerin düğme kuralları içteki simgeyi küçültebiliyor (YouTube 8px yapıyor)
    for (const k of ['width', 'height', 'min-width', 'min-height']) svg.style.setProperty(k, size + 'px', 'important');
    svg.style.setProperty('flex', 'none', 'important');
    return svg;
  }

  // Sitenin kendi düğmesinin sınıfını ve görünüş özniteliklerini (Kick: data-variant gibi) alır,
  // böylece açık/koyu temada sitenin düğmeleri gibi görünür
  const LOOK = ['data-scope', 'data-part', 'data-slot', 'data-variant', 'data-size', 'data-icon-only'];
  // getKind: gönderide ne var ('video', 'photo', 'photos', 'mixed'); menü ona göre yazar
  function makeButton(model, size, getUrl, getKind = () => 'video') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `${model.className} indirici-dugme`;
    for (const name of LOOK) if (model.hasAttribute(name)) b.setAttribute(name, model.getAttribute(name));
    b.title = 'İndir';
    b.setAttribute('aria-label', 'İndir (İndirici)');
    b.style.cursor = 'pointer';
    b.append(icon(size));
    b.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();  // gönderinin kendisi açılmasın
      const url = getUrl();
      if (url) Kutu.open(url, b, getKind());
    });
    return b;
  }
  const here = () => (isVideoPage(location.href) ? location.href : null);
  const host = location.hostname.replace(/^(www|m)\./, '');

  const sites = {
    'youtube.com'() {
      if (location.pathname !== '/watch') return;
      const bar = document.querySelector('ytd-watch-metadata #top-level-buttons-computed');
      // Paylaş bazen satırda, bazen yanındaki #flexible-item-buttons içinde; sınıfını örnek almak için yeter
      const share = document.querySelector('ytd-watch-metadata #actions yt-button-view-model button');
      if (!share || bar.querySelector('.indirici-dugme')) return;
      const wrap = document.createElement('div');
      wrap.style.marginLeft = '8px';
      wrap.append(makeButton(share, 24, () => location.href));
      bar.append(wrap);
    },

    'x.com'() {
      for (const post of document.querySelectorAll('article')) {
        if (post.querySelector('.indirici-dugme')) continue;
        // Sadece videolu ya da fotoğraflı gönderiler
        if (!post.querySelector('video, img[src*="twimg.com/media"], img[src*="video_thumb"]')) continue;
        const last = post.querySelector('[role="group"]')?.lastElementChild;  // Yer işareti
        const model = last?.querySelector('button');
        if (!model) continue;
        const url = () => {
          const link = [...post.querySelectorAll('a[href*="/status/"]')]
            .map(a => a.href).find(h => /^\/[^/]+\/status\/\d+$/.test(new URL(h).pathname));
          return link || here();
        };
        const kind = () => {
          const photos = post.querySelectorAll('img[src*="twimg.com/media"]').length;
          if (post.querySelector('video')) return photos ? 'mixed' : 'video';
          return photos > 1 ? 'photos' : 'photo';
        };
        last.prepend(makeButton(model, 20, url, kind));
      }
    },

    'instagram.com'() {
      for (const shareIcon of document.querySelectorAll('svg[aria-label="Paylaş"], svg[aria-label="Share"]')) {
        const item = shareIcon.closest('[role="button"]');
        const bar = item?.parentElement;
        // Yorumlardaki kalpler değil: Beğen ve Paylaş aynı satırda olmalı
        if (!bar?.querySelector('svg[aria-label="Beğen"], svg[aria-label="Like"], svg[aria-label="Beğenmekten Vazgeç"], svg[aria-label="Unlike"]')
          || bar.querySelector('.indirici-dugme')) continue;
        const url = () => {
          const post = bar.closest('article');
          const href = post && [...post.querySelectorAll('a[href]')].map(a => a.getAttribute('href'))
            .find(h => /^\/(?:[^/]+\/)?(p|reel)\/[\w-]+/.test(h));
          return href ? new URL(href.split('?')[0], location.origin).href : here();
        };
        // Paylaş'ın sayısı (simgesiz kardeş) varsa düğme onun arkasına
        let spot = item;
        while (spot.nextElementSibling && !spot.nextElementSibling.querySelector('svg')) spot = spot.nextElementSibling;
        const kind = () => {
          const post = bar.closest('article');
          // Kaydırmalı gönderide ileri / geri okları var
          const many = !!post?.querySelector('button[aria-label="İleri"], button[aria-label="Next"], button[aria-label^="Go to slide"], svg[aria-label="Sağ ok"]');
          if (!post?.querySelector('video')) return many ? 'photos' : 'photo';
          return many ? 'mixed' : 'video';
        };
        spot.after(makeButton(item, 24, url, kind));
      }
    },

    'tiktok.com'() {
      for (const share of document.querySelectorAll('[data-e2e="share-icon"]')) {
        const item = share.parentElement;
        const column = item?.parentElement;
        if (!column || column.querySelector('.indirici-dugme')) continue;
        const url = () => {
          if (here()) return here();
          // Akış: tek düğme sütunu, o an ekranın ortasındaki videoya ait
          // Oynatıcı kabının yüksekliği 0, o yüzden videonun kendisine bakılır
          const video = [...document.querySelectorAll('video')].find(v => {
            const r = v.getBoundingClientRect();
            return r.top < innerHeight / 2 && r.bottom > innerHeight / 2;
          });
          const id = video?.closest('[id^="xgwrapper-"]')?.id.match(/(\d{15,})$/)?.[1];
          if (!id) return null;
          const author = column.closest('[data-e2e="anchoring-chrome-host"]')?.querySelector('a[href*="/@"]');
          const user = author ? new URL(author.href).pathname.match(/^\/@[^/]+/)?.[0] : null;
          return `https://www.tiktok.com${user || '/@'}/video/${id}`;
        };
        const wrap = document.createElement('div');
        wrap.className = item.className;
        wrap.append(makeButton(share, 26, url));
        item.after(wrap);
      }
    },
  };
  sites['kick.com'] = () => {
    // Yayın ve video sayfasında Zil / Takip / Abonelik Hediye satırı
    const row = document.querySelector('[data-testid="gift-sub-button"]')?.parentElement;
    const model = row?.querySelector('button[data-icon-only="true"]');
    if (!model || !here() || row.querySelector('.indirici-dugme')) return;
    row.prepend(makeButton(model, 20, () => here()));
  };
  sites['facebook.com'] = () => {
    // Reels ve video sayfasında sağdaki Beğen / Yorum / Paylaş / Kaydet sütunu; düğme Kaydet'in altına
    if (!here()) return;
    for (const save of document.querySelectorAll('[role="button"][aria-label^="Kaydet"], [role="button"][aria-label^="Save"]')) {
      const item = save.parentElement?.parentElement;  // sütundaki her öğe: div > span > düğme
      const column = item?.parentElement;
      if (!column?.querySelector('[aria-label^="Beğen"], [aria-label^="Like"]') || column.querySelector('.indirici-dugme')) continue;
      const wrap = document.createElement('div');
      wrap.className = item.className;
      const b = makeButton(save, 24, () => here());
      // Facebook düğmesinin kendisi renksiz, rengi simgede; boyutu da sütundaki diğerleri gibi
      Object.assign(b.style, { color: getComputedStyle(save.querySelector('svg') || save).color, background: 'none',
        border: '0', width: '48px', height: '41px', padding: '0', display: 'grid', placeItems: 'center' });
      wrap.append(b);
      item.after(wrap);
    }
  };
  sites['twitter.com'] = sites['x.com'];

  const scan = sites[host];
  if (scan) setInterval(() => { try { scan(); } catch {} }, 1000);  // akışta yeni gönderiler geldikçe
})();
