// Kutunun isteklerini bilgisayardaki İndirici sitesine iletir. Eklentinin localhost izni olduğu için tarayıcı engellemez.
const api = globalThis.browser ?? chrome;  // Firefox'ta browser, Chrome'da chrome
const SITE = 'http://localhost:8765';
const CLOSED = 'İndirici kapalı. Masaüstündeki Indirici kısayolunu aç. Açıksa eklenti simgesine basıp izin ver.';

async function call(path, body) {
  try {
    const response = await fetch(SITE + path, body === undefined ? {} : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    return response.ok ? { ok: true, data } : { ok: false, error: data.error };
  } catch {
    return { ok: false, error: CLOSED };
  }
}

// Sadece istenen sitenin çerezleri, sekmenin kendi çerez deposundan (Firefox kapsayıcıları, gizli pencere)
async function readCookies(site, tab) {
  const query = { domain: site, ...(tab?.cookieStoreId ? { storeId: tab.cookieStoreId } : {}) };
  let cookies;
  try {
    cookies = await api.cookies.getAll(query);
  } catch {
    cookies = await api.cookies.getAll({ ...query, firstPartyDomain: null });  // Firefox birinci taraf yalıtımı açıksa
  }
  return cookies.map(({ domain, path, name, value, secure, hostOnly, expirationDate }) =>
    ({ domain, path, name, value, secure, hostOnly, expirationDate }));
}

// YouTube açık sekmelerde çerezleri sık yeniliyor, eski kopya çabuk geçersiz kalır:
// hesap verildiyse her YouTube indirmesinden önce tazesi verilir
async function refreshYoutube(url, tab) {
  try {
    if (!/(^|\.)(youtube\.com|youtu\.be)$/.test(new URL(url).hostname)) return;
    const given = await call('/api/cookies');
    if (!given.ok || !given.data.includes('youtube.com')) return;
    const cookies = await readCookies('youtube.com', tab);
    if (cookies.length) await call('/api/cookies', { site: 'youtube.com', cookies });
  } catch {}
}

async function handle(message, tab) {
  switch (message.type) {
    case 'hello':  // sayfa açıldı: yeni sürüm klasöre geldiyse hemen geçilsin (sadece yerel dosya okur)
      reloadIfChanged();
      return { ok: true };
    case 'job': {
      await refreshYoutube(message.url, tab);
      const result = await call('/api/jobs', { url: message.url, format: message.format, list: message.list === true,
        ...(Array.isArray(message.pick) ? { pick: message.pick } : {}),
        ...(Number.isInteger(message.quality) ? { quality: message.quality } : {}),
        ...(Array.isArray(message.files) ? { files: message.files, title: String(message.title || '') } : {}) });
      return result.ok ? { ok: true, id: result.data.id } : result;
    }
    case 'status': {
      const result = await call('/api/jobs');
      return result.ok ? { ok: true, job: result.data.find(j => j.id === message.id) } : result;
    }
    case 'qualities':  // videonun inebileceği yükseklikler
      return call('/api/qualities', { url: message.url });
    case 'media':  // gönderideki fotoğraf ve videolar, önizlemeleriyle
      return call('/api/media', { url: message.url });
    case 'accept':  // listeden seçilenler (sıra numaraları)
    case 'cancel':
      if (!Number.isInteger(message.id)) break;
      return call(`/api/jobs/${message.id}/${message.type}`, message.type === 'accept'
        ? { pick: message.pick, ...(Number.isInteger(message.quality) ? { quality: message.quality } : {}) } : {});
    case 'cookies': {
      const cookies = await readCookies(message.site, tab);
      if (!cookies.length) return { ok: false, error: `Bu tarayıcıda ${message.site} oturumu yok. Önce o siteye giriş yap.` };
      return call('/api/cookies', { site: message.site, cookies });
    }
  }
  return { ok: false, error: 'Bilinmeyen istek' };
}

// Klasörden yüklenen (paketlenmemiş) eklenti: site GitHub'dan güncelleyince klasördeki dosyalar değişir ama
// Chrome eski kodu çalıştırmaya devam eder. Klasördeki sürüm farklıysa kendini yeniden yükler.
// Firefox'ta eklenti imzalı paketten çalışır, sürüm hep aynı çıkar, bir şey olmaz.
async function reloadIfChanged() {
  try {
    const disk = await (await fetch(api.runtime.getURL('manifest.json'), { cache: 'no-store' })).json();
    if (disk.version !== api.runtime.getManifest().version) api.runtime.reload();
  } catch {}
}
api.alarms.create('guncelleme', { periodInMinutes: 30 });
api.alarms.onAlarm.addListener(alarm => { if (alarm.name === 'guncelleme') reloadIfChanged(); });
api.runtime.onStartup.addListener(reloadIfChanged);
reloadIfChanged();  // arka plan her uyandığında da (sadece yerel bir dosya okur)

api.runtime.onMessage.addListener((message, sender, reply) => {
  handle(message, sender.tab).then(reply);
  return true;  // cevap sonradan gelecek
});

// Simgeye basınca: o sayfada indirme menüsü açılır. Eklentinin tanımadığı sitelerde menü o an sayfaya eklenir
// (activeTab: sadece basılan sekmeye, sadece basınca erişir). Eklenemeyen sayfalarda (tarayıcı ayarları, mağaza) eskisi gibi MP4 gönderilir.
// Sayfadaki menüye mesaj; sayfada menü kodu yoksa (düğme yapılmamış site) önce kodu ekler
async function summon(tab, message) {
  // Firefox site izinlerini kullanıcıya bırakıyor ve sadece tıklama anında sorabiliyor; verilmişse soru çıkmaz
  await api.permissions.request({ origins: api.runtime.getManifest().host_permissions }).catch(() => false);
  const send = () => api.tabs.sendMessage(tab.id, message, { frameId: 0 });
  try {
    await send();
    return true;
  } catch {}  // bu sayfada menü kodu yok
  try {
    await api.scripting.executeScript({ target: { tabId: tab.id }, files: ['video.js', 'sayfa.js', 'dugmeler.js'] });
    await send();
    return true;
  } catch {}
  return false;
}

api.action.onClicked.addListener(async tab => {
  if (await summon(tab, { type: 'menu' })) return;
  const result = await call('/api/jobs', { url: tab.url, format: 'mp4' });
  api.action.setBadgeBackgroundColor({ color: result.ok ? '#0f7b3a' : '#c4001d', tabId: tab.id });
  api.action.setBadgeText({ text: result.ok ? '✓' : '!', tabId: tab.id });
  api.action.setTitle({ title: result.ok ? 'İndiriliyor, siteden takip et' : result.error, tabId: tab.id });
  setTimeout(() => api.action.setBadgeText({ text: '', tabId: tab.id }), 5000);
});

// Sağ tık: videoya, fotoğrafa, linke ya da sayfaya "İndirici ile indir"; menü sağ tıklanan yerde açılır
api.runtime.onInstalled.addListener(() => {
  api.contextMenus.removeAll(() => api.contextMenus.create({
    id: 'indirici', title: 'İndirici ile indir', contexts: ['video', 'image', 'audio', 'link', 'page'] }));
});
api.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'indirici' || !tab?.id) return;
  const { mediaType, srcUrl, linkUrl, pageUrl } = info;
  if (await summon(tab, { type: 'context', mediaType, srcUrl, linkUrl, pageUrl })) return;
  // Sayfaya kod eklenemedi (tarayıcının kendi sayfası gibi): en iyi tahmini doğrudan gönder
  const url = [srcUrl, linkUrl, pageUrl].find(u => /^https?:/.test(u || ''));
  if (url) call('/api/jobs', { url, format: 'mp4' });
});
