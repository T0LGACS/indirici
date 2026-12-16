// Video sayfasında sağ altta küçük bir indirme kutusu gösterir.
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
    .box { position: fixed; right: 20px; bottom: 20px; z-index: 2147483647; display: flex; align-items: center; gap: 8px;
      padding: 10px 10px 10px 16px; border-radius: 8px; background: #0f4c5c; color: #fff;
      font: 15px/1.3 Bahnschrift, "Segoe UI", sans-serif; box-shadow: 0 4px 16px rgba(0,0,0,.35); max-width: calc(100vw - 40px); }
    .text { margin-right: 4px; }
    button { min-height: 36px; padding: 0 14px; border: 0; border-radius: 6px; background: #fff; color: #15252b;
      font: inherit; cursor: pointer; }
    button.close { min-width: 36px; padding: 0; background: transparent; color: #fff; font-size: 20px; }
    button:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
    a { color: #fff; }
    [hidden] { display: none !important; }` });
  const text = make('span', { className: 'text' });
  const choices = ['mp4', 'mp3'].map(format =>
    make('button', { type: 'button', textContent: format.toUpperCase(), onclick: () => send(format) }));
  const close = make('button', { type: 'button', className: 'close', textContent: '×', onclick: () => { dismissed.add(shownFor); hide(); } });
  close.setAttribute('aria-label', 'Kapat');
  const box = make('div', { className: 'box' }, text, ...choices, close);
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'İndirici');
  root.append(style, box);

  const dismissed = new Set();
  let shownFor = null;

  function show(url) {
    shownFor = url;
    text.replaceChildren('Bu videoyu indir:');
    choices.forEach(b => (b.hidden = false));
    if (!host.isConnected) document.documentElement.append(host);
  }
  function hide() {
    shownFor = null;
    host.remove();
  }

  async function send(format) {
    const url = shownFor;
    choices.forEach(b => (b.hidden = true));
    text.replaceChildren('Gönderiliyor...');
    // Eklenti yeniden yüklenince eski sekmelerdeki kutu ona ulaşamaz
    const answer = await (globalThis.browser ?? chrome).runtime.sendMessage({ url, format }).catch(() => null)
      || { ok: false, error: 'Eklenti yanıt vermedi. Sayfayı yenile.' };
    if (url !== shownFor) return;  // bu arada başka videoya geçildi
    if (answer.ok) {
      text.replaceChildren('İndiriliyor. ',
        make('a', { href: 'http://localhost:8765', target: '_blank', rel: 'noopener', textContent: 'Siteden takip et' }));
      dismissed.add(url);
      setTimeout(() => { if (shownFor === url) hide(); }, 6000);
    } else {
      text.replaceChildren(answer.error);
      choices.forEach(b => (b.hidden = false));
    }
  }

  // YouTube, Instagram gibi siteler sayfayı yenilemeden adres değiştiriyor, o yüzden adresi izliyoruz
  let last = null;
  setInterval(() => {
    const url = location.href;
    if (url === last) return;
    last = url;
    if (isVideoPage(url) && !dismissed.has(url)) show(url);
    else hide();
  }, 700);
})();
