// Parse YouTube / Spotify links into embeddable players.
function parseLink(raw) {
  if (!raw) return null;
  let u;
  try { u = new URL(raw.trim()); } catch { return null; }
  const host = u.hostname.replace(/^www\.|^m\./, '');

  if (host === 'youtu.be') {
    const id = u.pathname.slice(1);
    return /^[\w-]{11}$/.test(id) ? { provider: 'youtube', embedId: id, url: raw.trim() } : null;
  }
  if (host === 'youtube.com' || host === 'music.youtube.com') {
    const id = u.searchParams.get('v');
    return id && /^[\w-]{11}$/.test(id) ? { provider: 'youtube', embedId: id, url: raw.trim() } : null;
  }
  if (host === 'open.spotify.com') {
    const m = u.pathname.match(/\/(track|album|playlist|episode)\/([A-Za-z0-9]+)/);
    return m ? { provider: 'spotify', embedId: `${m[1]}/${m[2]}`, url: raw.trim() } : null;
  }
  return null;
}
module.exports = { parseLink };
