// Bu adres tek bir video (ya da canlı yayın) sayfası mı? Liste, ana sayfa, arama gibi yerlerde kutu çıkmasın.
const CHANNEL_SKIP = /^\/(directory|browse|categories|search|following|settings|subscriptions|videos|clips|login|signup|wallet|inventory|drops|turbo|p|jobs|downloads|privacy|terms|dashboard)\/?$/;

function isVideoPage(href) {
  let u;
  try { u = new URL(href); } catch { return false; }
  const host = u.hostname.replace(/^(www|m|mobile|web)\./, '');
  const path = u.pathname;
  switch (host) {
    case 'youtube.com': return (path === '/watch' && u.searchParams.has('v')) || /^\/(shorts|live)\/[\w-]+/.test(path)
      || !!listOf(href);
    case 'youtu.be': return /^\/[\w-]{6,}/.test(path);
    case 'instagram.com': return /^\/(reel|reels|p|tv)\/[\w-]+/.test(path) || /^\/[^/]+\/(reel|p)\/[\w-]+/.test(path);
    case 'tiktok.com': return /^\/@[^/]+\/(video|photo)\/\d+/.test(path);
    case 'kick.com': return /^\/[\w-]+\/(videos|clips)\/[\w-]+/.test(path) || u.searchParams.has('clip')
      || (/^\/[\w-]+\/?$/.test(path) && !CHANNEL_SKIP.test(path));
    case 'twitch.tv': return /^\/videos\/\d+/.test(path) || /^\/[\w]+\/clip\/[\w-]+/.test(path)
      || (/^\/\w+\/?$/.test(path) && !CHANNEL_SKIP.test(path));
    case 'clips.twitch.tv': return /^\/[\w-]+/.test(path);
    case 'x.com': case 'twitter.com': return /^\/[^/]+\/status\/\d+/.test(path);
    case 'facebook.com': return /^\/(reel|watch)\b/.test(path) || /\/videos\/\d+/.test(path);
    case 'fb.watch': return path.length > 1;
    case 'soundcloud.com': return /^\/[^/]+\/[^/]+\/?$/.test(path) && !/^\/(discover|stream|you|search|upload)\//.test(path);
    case 'dailymotion.com': return /^\/video\/\w+/.test(path);
    case 'streamable.com': return /^\/\w+\/?$/.test(path) && path !== '/';
  }
  return false;
}

// YouTube adresinde bir liste varsa, listenin kendi adresi; yoksa null.
// WL (Sonra izle) ve LL (Beğenilenler) hesaba özel, girişsiz inmez.
// RD ile başlayanlar Mix: YouTube dışarıya açmıyor ("This playlist type is unviewable"); RDCLAK5uy_ ise YouTube Music albümü, iner.
function listOf(href) {
  let u;
  try { u = new URL(href); } catch { return null; }
  const list = u.searchParams.get('list');
  if (!/^(www\.|m\.)?youtube\.com$/.test(u.hostname) || !['/watch', '/playlist'].includes(u.pathname)
      || !list || !/^[\w-]+$/.test(list) || ['WL', 'LL'].includes(list)
      || (list.startsWith('RD') && !list.startsWith('RDCLAK5uy_'))) return null;
  return 'https://www.youtube.com/playlist?list=' + list;
}

if (typeof module !== 'undefined') module.exports = { isVideoPage, listOf };
