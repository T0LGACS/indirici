// Çalıştır: node eklenti/test_video.js
const assert = require('assert');
const { isVideoPage, listOf } = require('./video.js');

const yes = [
  'https://www.youtube.com/watch?v=jNQXAC9IVRw', 'https://www.youtube.com/shorts/abc123DEF45', 'https://youtu.be/jNQXAC9IVRw',
  'https://m.youtube.com/watch?v=jNQXAC9IVRw&t=3', 'https://www.instagram.com/reel/CDUMkliABpa/', 'https://www.instagram.com/p/CmUv48DLvxd/',
  'https://www.tiktok.com/@hankgreen1/video/7047596209028074758', 'https://www.tiktok.com/@chillezy/photo/7240568259186019630',
  'https://kick.com/xqc/videos/01a2676d-9e98-72ff-9889-0a9285168dce', 'https://kick.com/spreen/clips/clip_01J8RGZRKHXHXXKJEHGRM932A5',
  'https://kick.com/xqc', 'https://www.twitch.tv/videos/2955843011', 'https://www.twitch.tv/twitch/clip/BadCoweringGoshawkHeyGuys',
  'https://www.twitch.tv/rifftrax', 'https://x.com/NASA/status/1546621080298835970', 'https://www.facebook.com/reel/1555819946597268',
  'https://www.facebook.com/cnn/videos/10155529876156509/', 'https://soundcloud.com/ethmusic/lostin-powers-she-so-heavy',
  'https://www.dailymotion.com/video/x5kesuj', 'https://streamable.com/dnd1',
];
const no = [
  'https://www.youtube.com/', 'https://www.youtube.com/@LofiGirl', 'https://www.youtube.com/results?search_query=x',
  'https://www.instagram.com/', 'https://www.instagram.com/leomessi/', 'https://www.tiktok.com/@hankgreen1',
  'https://kick.com/', 'https://kick.com/browse', 'https://kick.com/xqc/videos', 'https://www.twitch.tv/directory',
  'https://www.twitch.tv/', 'https://x.com/home', 'https://x.com/NASA', 'https://www.facebook.com/', 'https://soundcloud.com/discover',
  'https://streamable.com/', 'https://example.com/watch?v=1', 'merhaba',
];
for (const u of yes) assert.ok(isVideoPage(u), 'video sayfası sayılmalı: ' + u);
for (const u of no) assert.ok(!isVideoPage(u), 'video sayfası sayılmamalı: ' + u);
// Liste
const L = 'https://www.youtube.com/playlist?list=';
assert.strictEqual(listOf('https://www.youtube.com/watch?v=kXKhNI4DLHM&list=RDCLAK5uy_kCmxQ&index=3'), L + 'RDCLAK5uy_kCmxQ');
assert.strictEqual(listOf('https://www.youtube.com/playlist?list=PL123'), L + 'PL123');
assert.ok(isVideoPage('https://www.youtube.com/playlist?list=PL123'));
for (const u of ['https://www.youtube.com/watch?v=jNQXAC9IVRw', 'https://www.youtube.com/watch?v=x&list=WL',
  'https://www.youtube.com/playlist?list=LL', 'https://www.youtube.com/watch?v=x&list=RDEMqq_OPh6rMnQNqOhEcRdQ5w', 'https://www.youtube.com/watch?v=Qwfl2M67xCI&list=RDQwfl2M67xCI', 'https://www.youtube.com/playlist', 'https://kick.com/x?list=PL1',
  'https://www.youtube.com/watch?v=x&list=a%26b', 'https://www.youtube.com.kotu.com/watch?v=x&list=PL1'])
  assert.strictEqual(listOf(u), null, u);
assert.ok(!isVideoPage('https://www.youtube.com/playlist?list=WL'));
console.log('tamam');
