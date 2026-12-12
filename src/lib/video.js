'use strict';
/** YouTube / Vimeo havolasini xavfsiz embed URL'ga aylantirish. Noma'lum bo'lsa null */
function embedUrl(url) {
  if (!url) return null;
  const s = String(url).trim();
  let m = s.match(
    /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/,
  );
  if (m) {
    const t = s.match(/[?&]t=(\d+)/);
    return `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0${t ? `&start=${t[1]}` : ''}`;
  }
  m = s.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (m) return `https://player.vimeo.com/video/${m[1]}`;
  return null;
}

function youtubeThumb(url) {
  const m = String(url || '').match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
  return m ? `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg` : null;
}

module.exports = { embedUrl, youtubeThumb };
