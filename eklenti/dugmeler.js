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
  // Akıştaki simgeli Paylaş'ın yanına aynı boyda simgeli düğme
  function iconButton(share, row, getUrl, getKind) {
    const wrap = document.createElement('div');
    wrap.className = share.parentElement.className;
    const b = makeButton(share, 20, getUrl, getKind);
    // Facebook simgeleri renksiz resim (filtreyle boyanıyor); rengi satırdaki beğeni / yorum sayısından al
    const count = [...row.querySelectorAll('span')].find(s => /^\d/.test(s.textContent.trim()));
    Object.assign(b.style, { color: getComputedStyle(count || share).color, background: 'none', border: '0', width: '44px',
      height: '32px', padding: '0', display: 'grid', placeItems: 'center' });
    wrap.append(b);
    return wrap;
  }
  // Video sayfasındaki "simge + Paylaş" düğmesinin kopyası: simge bizim, yazı "İndir".
  // Kopyada Facebook'un tıklama işleyicisi yok (React onu düğüme bağlı tutuyor), tıklamayı biz alıyoruz.
  function labeledButton(share, row, getUrl, getKind) {
    const b = share.cloneNode(true);
    b.classList.add('indirici-dugme');
    b.removeAttribute('aria-label');
    b.setAttribute('aria-label', 'İndir (İndirici)');
    b.tabIndex = 0;
    const text = [...b.querySelectorAll('span')].find(s => !s.children.length && s.textContent.trim());
    if (text) text.textContent = 'İndir';
    const oldIcon = b.querySelector('i');
    if (oldIcon) {
      const svg = icon(18);
      svg.style.color = getComputedStyle(text ? share.querySelector('span') : share).color;
      oldIcon.replaceWith(svg);
    }
    copies.set(b, () => { const url = getUrl(); if (url) Kutu.open(url, b, getKind()); });
    return b;
  }
  // Kopya Facebook'un satırının içinde: Facebook tıklamayı üst öğelerden yakalayıp başka sayfaya geçiyor.
  // Pencerede, herkesten önce yakalayıp Facebook'a hiç ulaştırmıyoruz.
  const copies = new WeakMap();
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'keydown']) {
    addEventListener(type, e => {
      const b = e.target.closest?.('.indirici-dugme');
      if (!copies.has(b) || (type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (type === 'click' || type === 'keydown') copies.get(b)();
    }, true);
  }

  // Facebook gönderisi: fotoğraflar "pcb.<gönderi>" setinde (gallery-dl indirir), video kendi linkinde (yt-dlp)
  function facebookPost(post) {
    const photos = [...post.querySelectorAll('a[href*="/photo"]')].map(a => new URL(a.href));
    const video = post.querySelector('video');
    if (video) {
      const link = [...post.querySelectorAll('a[href*="/videos/"], a[href*="/reel/"], a[href*="/watch"]')].map(a => new URL(a.href))
        .find(u => /\/(videos|reel)\/\d+|\/watch/.test(u.pathname) && (!u.pathname.startsWith('/watch') || u.searchParams.get('v')));
      if (!link) return null;
      const v = link.searchParams.get('v');
      return { url: link.origin + link.pathname + (v ? `?v=${v}` : ''), kind: photos.length ? 'mixed' : 'video' };
    }
    if (!photos.length) return null;
    const set = photos[0].searchParams.get('set') || '';
    if (/^pcb\.\d+$/.test(set)) return { url: `https://www.facebook.com/media/set/?set=${set}`, kind: photos.length > 1 ? 'photos' : 'photo' };
    const id = photos[0].searchParams.get('fbid');
    return id ? { url: `https://www.facebook.com/photo/?fbid=${id}`, kind: 'photo' } : null;
  }

  sites['facebook.com'] = () => {
    // Paylaş düğmeleri: akışta simge ("... gönderisini paylaş"), video sayfasında simge + yazı ("Paylaş, bunu ...")
    const shares = [...document.querySelectorAll('[role="button"][aria-label]')].filter(b =>
      /gönderisini paylaş$|^Paylaş, bunu|^Send this to friends/.test(b.getAttribute('aria-label')));
    for (const share of shares) {
      const labeled = !!share.innerText.trim();  // video sayfası: yazılı düğme, satırın doğrudan çocuğu
      const item = labeled ? share : share.parentElement;
      const row = item?.parentElement;
      if (!row || row.querySelector('.indirici-dugme')) continue;
      const target = () => {
        const post = share.closest('[aria-posinset], [role="dialog"], [role="article"]');
        if (post) return facebookPost(post);
        // Video sayfası: videoyu içeren en yakın kutu; sayfanın ana videosuysa linki adres çubuğunda
        let box = row;
        while (box && !box.querySelector('video')) box = box.parentElement;
        if (!box) return null;
        return facebookPost(box) || (here() && box.contains(document.querySelector('video')) ? { url: here(), kind: 'video' } : null);
      };
      if (!target()) continue;
      const make = labeled ? labeledButton : iconButton;
      item.after(make(share, row, () => target()?.url, () => target()?.kind || 'video'));
    }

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

  // Sağ tık: en son sağ tıklanan öğe ve yeri (arka plan sadece adresleri biliyor, hangi gönderi olduğunu bilmiyor)
  let lastRight = null;
  addEventListener('contextmenu', e => { lastRight = { el: e.target, x: e.clientX, y: e.clientY }; }, true);
  let pin = null;  // menünün tutunacağı görünmez nokta, farenin olduğu yerde
  function pinAt(x, y) {
    pin ||= Object.assign(document.createElement('div'), { className: 'indirici-nokta' });
    Object.assign(pin.style, { position: 'fixed', left: `${x}px`, top: `${y}px`, width: '1px', height: '1px', pointerEvents: 'none' });
    if (!pin.isConnected) document.body.append(pin);
    return pin;
  }
  // Sağ tıklanan öğenin gönderisinde bizim düğmemiz varsa: yukarı doğru ilk düğmeli kutu, içinde tek düğme olmalı
  // Gönderinin sınırında durur: düğmesiz bir gönderiden çıkıp başka gönderinin düğmesini almasın
  // YouTube'daki her video kutusu da bir "gönderi": izleme sayfasında önerilen videoya sağ tık açık videonun düğmesini almasın
  const POST = '[aria-posinset], article, [role="article"], [role="dialog"], ytd-rich-item-renderer, ytd-compact-video-renderer, '
    + 'ytd-video-renderer, ytd-grid-video-renderer, ytd-reel-item-renderer, ytd-playlist-video-renderer, yt-lockup-view-model';
  function buttonNear(el) {
    for (let box = el; box && box !== document.body; box = box.parentElement) {
      const found = box.querySelectorAll('.indirici-dugme');
      if (found.length) return found.length === 1 ? found[0] : null;
      if (box.matches(POST)) return null;
    }
    return null;
  }
  const web = u => /^https?:/.test(u || '');
  (globalThis.browser ?? chrome).runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.type !== 'context') return;
    reply({ ok: true });
    const { mediaType, srcUrl, linkUrl, pageUrl } = message;
    const el = lastRight?.el;
    Kutu.hide();  // aynı noktaya ikinci sağ tık menüyü kapatmasın, yeniden açsın
    const at = pinAt(lastRight?.x ?? innerWidth / 2, lastRight?.y ?? innerHeight / 2);
    const button = el && buttonNear(el);
    if (button) return copies.has(button) ? copies.get(button)() : button.click();  // gönderinin kendi menüsü
    // Link: tarayıcının bildirdiği ya da tıklanan noktanın altındaki (YouTube'da önizleme oynarken
    // tıklama küçük resmin linkine değil üstteki oynatıcıya gelir; alttaki link yine o noktada)
    const under = lastRight ? document.elementsFromPoint(lastRight.x, lastRight.y).map(e => e.closest('a[href]')?.href) : [];
    const link = [linkUrl, ...under].find(u => web(u) && isVideoPage(u) && u !== location.href);
    if (link) return Kutu.open(link, at, 'video');
    if (mediaType === 'image' && web(srcUrl)) return Kutu.open(srcUrl, at, 'photo');
    if (mediaType === 'video' && web(srcUrl) && !here()) return Kutu.open(srcUrl, at, 'video');  // blob: değil, gerçek dosya
    // Facebook akışındaki video: linki sayfada hiç yok (ne bağlantıda ne üzerine gelince), açmadan bilinemiyor
    if (host === 'facebook.com' && !here() && el?.closest(POST)?.querySelector('video'))
      return Kutu.note(at, 'Facebook akıştaki bu videonun linkini vermiyor. Videoya tıklayıp aç, sonra İndir\'e bas ya da tekrar sağ tıkla.');
    Kutu.open(here() || (web(pageUrl) ? pageUrl : location.href), at, 'video');
  });

  const scan = sites[host];
  if (scan) setInterval(() => { try { scan(); } catch {} }, 1000);  // akışta yeni gönderiler geldikçe
})();
