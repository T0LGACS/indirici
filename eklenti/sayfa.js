// İndirme kutusu: video sayfasında sağ altta kendiliğinden çıkar, site düğmeleri (dugmeler.js) de açabilir.
// Video bir listedeyse tüm listeyi de sorar; giriş isteyen videoda riskleri anlatıp hesapla denemeyi önerir.
const Kutu = (() => {
  const api = globalThis.browser ?? chrome;
  // Eklenti yeniden yüklenince eski sekmelerdeki kutu ona ulaşamaz
  const ask = message => api.runtime.sendMessage(message).catch(() => null)
    .then(answer => answer || { ok: false, error: 'Eklenti yanıt vermedi. Sayfayı yenile.' });
  const wait = ms => new Promise(r => setTimeout(r, ms));

  // innerHTML kullanılmıyor: YouTube gibi siteler (Trusted Types) HTML metni yazmayı engelliyor
  const make = (tag, props = {}, ...children) => {
    const el = document.createElement(tag);
    Object.assign(el, props);
    el.append(...children);
    return el;
  };
  const button = (label, onclick, className = '') => make('button', { type: 'button', textContent: label, onclick, className });

  const host = document.createElement('div');
  // Shadow DOM: sitenin kendi stilleri kutuyu bozmasın
  const root = host.attachShadow({ mode: 'closed' });
  const style = make('style', { textContent: `
    :host { all: initial; }
    .box { position: fixed; right: 20px; bottom: 20px; z-index: 2147483647; display: flex; align-items: flex-start; gap: 4px;
      padding: 10px 6px 10px 16px; border-radius: 8px; background: #0f4c5c; color: #fff;
      font: 15px/1.35 Bahnschrift, "Segoe UI", sans-serif; box-shadow: 0 4px 16px rgba(0,0,0,.35);
      max-width: min(420px, calc(100vw - 40px)); box-sizing: border-box; }
    .body { display: grid; gap: 8px; min-width: 0; }
    .row { display: flex; align-items: center; gap: 8px; }
    .label { flex: 1; margin-right: 4px; }
    .text { align-self: center; padding: 8px 0; }
    ul { margin: 0; padding-left: 18px; display: grid; gap: 4px; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; }
    button { min-height: 36px; padding: 0 14px; border: 0; border-radius: 6px; background: #fff; color: #15252b;
      font: inherit; cursor: pointer; }
    button.quiet { background: transparent; color: #fff; box-shadow: inset 0 0 0 2px #fff; }
    button.close { min-width: 36px; padding: 0; background: transparent; color: #fff; font-size: 20px; }
    button:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
    a { color: #fff; }` });
  const body = make('div', { className: 'body' });
  const close = button('×', () => { dismissed.add(shownFor); hide(); }, 'close');
  close.setAttribute('aria-label', 'Kapat');
  const box = make('div', { className: 'box' }, body, close);
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'İndirici');
  root.append(style, box);

  const dismissed = new Set();
  let shownFor = null;
  let run = 0;  // her yeni gösterim eski bekleyen işleri geçersiz kılar
  const siteLink = () => make('a', { href: 'http://localhost:8765', target: '_blank', rel: 'noopener', textContent: 'Siteden takip et' });

  // Adreste list= olması yetmez (bozuk ya da silinmiş liste olabilir): YouTube listeyi yanda gerçekten gösteriyor mu?
  // shortcut: YouTube'un masaüstü sayfa yapısına bağlı; YouTube değiştirirse satır çıkmaz, kutu yine çalışır
  const listShown = () => !!document.querySelector('ytd-playlist-panel-renderer ytd-playlist-panel-video-renderer');

  const row = (label, target, list) => make('div', { className: 'row' },
    make('span', { className: 'label', textContent: label }),
    ...['mp4', 'mp3'].map(format => button(format.toUpperCase(), () => download(target, format, list))));

  function place(anchor) {
    if (!anchor) {
      Object.assign(box.style, { top: '', left: '', right: '20px', bottom: '20px' });
      return;
    }
    // Düğmenin hemen altına (yer yoksa üstüne), ekrandan taşmadan
    const r = anchor.getBoundingClientRect();
    const { width, height } = box.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left, innerWidth - width - 8));
    const top = r.bottom + 8 + height < innerHeight ? r.bottom + 8 : Math.max(8, r.top - height - 8);
    Object.assign(box.style, { right: 'auto', bottom: 'auto', left: left + 'px', top: top + 'px' });
  }

  function open(url, anchor = null) {
    shownFor = url;
    run++;
    let isListPage = false;
    try { isListPage = new URL(url).pathname === '/playlist'; } catch {}
    const list = isListPage || (url === location.href && listShown()) ? listOf(url) : null;
    body.replaceChildren(
      ...(isListPage ? [] : [row(anchor ? 'İndir:' : 'Bu videoyu indir:', url, false)]),
      ...(list ? [row(isListPage ? 'Bu listeyi indir:' : 'Tüm listeyi indir:', list, true)] : []));
    if (!host.isConnected) document.documentElement.append(host);
    place(anchor);
  }
  function hide() {
    shownFor = null;
    run++;
    host.remove();
  }
  const say = (...content) => body.replaceChildren(make('div', { className: 'text' }, ...content));

  async function download(target, format, list) {
    const page = shownFor, mine = ++run;
    const current = () => mine === run && page === shownFor;
    say('Gönderiliyor...');
    const sent = await ask({ type: 'job', url: target, format, list });
    if (!current()) return;
    if (!sent.ok) return say(sent.error);
    say(list ? 'Liste hazırlanıyor... ' : 'İndirme başlıyor... ', siteLink());

    // Site linke bakarken bekle: giriş isterse burada sorabilelim
    for (let i = 0; i < 120; i++) {
      await wait(1000);
      if (!current()) return;
      const { job } = await ask({ type: 'status', id: sent.id });
      if (!job || ['queued', 'looking'].includes(job.state)) continue;
      if (job.state === 'error') return failed(job, target, format, list);
      if (job.state === 'confirm') return say('Liste sitede onay bekliyor. ', siteLink());
      dismissed.add(page);
      say(list ? 'Liste indiriliyor. ' : 'İndiriliyor. ', siteLink());
      await wait(6000);
      if (current()) hide();
      return;
    }
    say('Hâlâ hazırlanıyor. ', siteLink());
  }

  function failed(job, target, format, list) {
    // Giriş gerektirebilecek bir sitede, henüz hesap çerezi verilmeden düştüyse hesabla denemeyi öner
    if (!job.cookie_site || job.used_cookies) return say(job.error);
    body.replaceChildren(
      make('div', { className: 'text' }, job.error,
        job.error.includes('giriş') ? '' : ' Video herkese açık değilse ama senin hesabında açılıyorsa hesabınla deneyebilirsin.'),
      make('div', { className: 'actions' },
        button('Hesabınla dene', () => risks(job.cookie_site, target, format, list))));
  }

  function risks(site, target, format, list) {
    body.replaceChildren(
      make('div', { className: 'text' },
        `Hesabınla indirmek için eklenti, bu tarayıcıdaki ${site} oturum çerezlerini bilgisayarındaki İndirici'ye verecek. Bilmen gerekenler:`,
        make('ul', {},
          make('li', { textContent: 'Site otomatik indirmeyi fark edip hesabını geçici ya da kalıcı kısıtlayabilir. Az ve tek tek indir.' }),
          make('li', { textContent: 'Bu çerezler hesabının açık oturumudur. Sadece bu bilgisayarda, İndirici klasöründe durur; o klasörü kimseyle paylaşma.' }),
          make('li', { textContent: `İstediğin zaman sitede "${site} çerezini sil" ile kaldırabilirsin.` }))),
      make('div', { className: 'actions' },
        button('Anladım, hesabımla indir', () => giveCookies(site, target, format, list)),
        button('Vazgeç', () => open(shownFor), 'quiet')));
  }

  async function giveCookies(site, target, format, list) {
    const page = shownFor;
    say('Çerezler veriliyor...');
    const result = await ask({ type: 'cookies', site });
    if (page !== shownFor) return;
    if (!result.ok) return say(result.error);
    download(target, format, list);
  }

  ask({ type: 'hello' });
  return { open, hide, dismissed, listShown, isOpenFor: url => shownFor === url };
})();

// Sağ alt köşe: site düğmesi (dugmeler.js) olmayan video sayfalarında kendiliğinden çıkar.
// YouTube, Instagram gibi siteler sayfayı yenilemeden adres değiştiriyor, o yüzden adresi ve liste panelini izliyoruz.
(() => {
  let last = null;
  setInterval(() => {
    const url = location.href;
    const button = siteButtonShown();  // sitenin kendi satırına düğme eklendiyse köşe kutusu gereksiz
    const state = url + (listOf(url) && Kutu.listShown()) + button;
    if (state === last) return;
    last = state;
    if (isVideoPage(url) && !Kutu.dismissed.has(url) && !button) Kutu.open(url);
    else Kutu.hide();
  }, 700);
})();
