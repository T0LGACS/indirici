// Video sayfasında sağ altta küçük bir indirme kutusu gösterir. Video bir listedeyse tüm listeyi de sorar.
(() => {
  // innerHTML kullanılmıyor: YouTube gibi siteler (Trusted Types) HTML metni yazmayı engelliyor
  const make = (tag, props = {}, ...children) => {
    const el = document.createElement(tag);
    Object.assign(el, props);
    el.append(...children);
    return el;
  };

  const host = document.createElement('div');
  // Shadow DOM: sitenin kendi stilleri kutuyu bozmasın
  const root = host.attachShadow({ mode: 'closed' });
  const style = make('style', { textContent: `
    :host { all: initial; }
    .box { position: fixed; right: 20px; bottom: 20px; z-index: 2147483647; display: flex; align-items: flex-start; gap: 4px;
      padding: 10px 6px 10px 16px; border-radius: 8px; background: #0f4c5c; color: #fff;
      font: 15px/1.3 Bahnschrift, "Segoe UI", sans-serif; box-shadow: 0 4px 16px rgba(0,0,0,.35); max-width: calc(100vw - 40px); }
    .rows { display: grid; gap: 8px; }
    .row { display: flex; align-items: center; gap: 8px; }
    .label { flex: 1; margin-right: 4px; }
    .text { align-self: center; }
    button { min-height: 36px; padding: 0 14px; border: 0; border-radius: 6px; background: #fff; color: #15252b;
      font: inherit; cursor: pointer; }
    button.close { min-width: 36px; padding: 0; background: transparent; color: #fff; font-size: 20px; }
    button:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
    a { color: #fff; }
    [hidden] { display: none !important; }` });
  const rows = make('div', { className: 'rows' });
  const text = make('span', { className: 'text' });
  const close = make('button', { type: 'button', className: 'close', textContent: '×', onclick: () => { dismissed.add(shownFor); hide(); } });
  close.setAttribute('aria-label', 'Kapat');
  const box = make('div', { className: 'box' }, rows, text, close);
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'İndirici');
  root.append(style, box);

  const dismissed = new Set();
  let shownFor = null;

  // Her satır: "Bu videoyu indir: MP4 MP3" ya da "Tüm listeyi indir: MP4 MP3"
  const row = (label, target, list) => make('div', { className: 'row' },
    make('span', { className: 'label', textContent: label }),
    ...['mp4', 'mp3'].map(format =>
      make('button', { type: 'button', textContent: format.toUpperCase(), onclick: () => send(target, format, list) })));

  // Adreste list= olması yetmez (bozuk ya da silinmiş liste olabilir): YouTube listeyi yanda gerçekten gösteriyor mu?
  // shortcut: YouTube'un masaüstü sayfa yapısına bağlı; YouTube değiştirirse satır çıkmaz, kutu yine çalışır
  const listShown = () => !!document.querySelector('ytd-playlist-panel-renderer ytd-playlist-panel-video-renderer');

  function show(url) {
    shownFor = url;
    const onListPage = new URL(url).pathname === '/playlist';
    const list = onListPage || listShown() ? listOf(url) : null;
    rows.replaceChildren(
      ...(onListPage ? [] : [row('Bu videoyu indir:', url, false)]),
      ...(list ? [row(onListPage ? 'Bu listeyi indir:' : 'Tüm listeyi indir:', list, true)] : []));
    rows.hidden = false;
    text.hidden = true;
    if (!host.isConnected) document.documentElement.append(host);
  }
  function hide() {
    shownFor = null;
    host.remove();
  }
  function say(...content) {
    rows.hidden = true;
    text.hidden = false;
    text.replaceChildren(...content);
  }

  async function send(target, format, list) {
    const page = shownFor;
    say('Gönderiliyor...');
    // Eklenti yeniden yüklenince eski sekmelerdeki kutu ona ulaşamaz
    const answer = await (globalThis.browser ?? chrome).runtime.sendMessage({ url: target, format, list }).catch(() => null)
      || { ok: false, error: 'Eklenti yanıt vermedi. Sayfayı yenile.' };
    if (page !== shownFor) return;  // bu arada başka videoya geçildi
    if (answer.ok) {
      say(list ? 'Liste indiriliyor. ' : 'İndiriliyor. ',
        make('a', { href: 'http://localhost:8765', target: '_blank', rel: 'noopener', textContent: 'Siteden takip et' }));
      dismissed.add(page);
      setTimeout(() => { if (shownFor === page) hide(); }, 6000);
    } else {
      say(answer.error);
      setTimeout(() => { if (shownFor === page) show(page); }, 4000);  // hatayı okuyunca tekrar denenebilsin
    }
  }

  // YouTube, Instagram gibi siteler sayfayı yenilemeden adres değiştiriyor, o yüzden adresi izliyoruz
  // Liste paneli sayfa açıldıktan sonra yükleniyor, o yüzden onu da izliyoruz
  let last = null;
  setInterval(() => {
    const url = location.href;
    const state = url + (listOf(url) && listShown());
    if (state === last) return;
    last = state;
    if (isVideoPage(url) && !dismissed.has(url)) show(url);
    else hide();
  }, 700);
})();
