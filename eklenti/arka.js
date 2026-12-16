// Linki bilgisayardaki İndirici sitesine gönderir. Eklentinin localhost izni olduğu için tarayıcı bunu engellemez.
const api = globalThis.browser ?? chrome;  // Firefox'ta browser, Chrome'da chrome

async function send(url, format, list = false) {
  try {
    const response = await fetch('http://localhost:8765/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, format, list }),
    });
    const data = await response.json();
    return response.ok ? { ok: true } : { ok: false, error: data.error };
  } catch {
    return { ok: false, error: 'İndirici kapalı. Masaüstündeki Indirici kısayolunu aç. Açıksa eklenti simgesine basıp izin ver.' };
  }
}

api.runtime.onMessage.addListener((message, _sender, reply) => {
  send(message.url, message.format, message.list === true).then(reply);
  return true;  // cevap sonradan gelecek
});

// Simgeye basınca: kutu çıkmayan sitelerde de o sayfayı indir
api.action.onClicked.addListener(async tab => {
  // Firefox site izinlerini kullanıcıya bırakıyor ve sadece tıklama anında sorabiliyor; verilmişse soru çıkmaz
  await api.permissions.request({ origins: api.runtime.getManifest().host_permissions }).catch(() => false);
  const result = await send(tab.url, 'mp4');
  api.action.setBadgeBackgroundColor({ color: result.ok ? '#0f7b3a' : '#c4001d', tabId: tab.id });
  api.action.setBadgeText({ text: result.ok ? '✓' : '!', tabId: tab.id });
  api.action.setTitle({ title: result.ok ? 'İndiriliyor, siteden takip et' : result.error, tabId: tab.id });
  setTimeout(() => api.action.setBadgeText({ text: '', tabId: tab.id }), 5000);
});
