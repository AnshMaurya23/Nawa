(() => {
  'use strict';
  // ---------- tiny helpers (no innerHTML with user data => no XSS) ----------
  const $ = (s) => document.querySelector(s);
  const h = (tag, props = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach((c) => c != null && c !== false && el.append(c.nodeType ? c : document.createTextNode(c)));
    return el;
  };
  const toast = (msg) => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200); };

  // ---------- state ----------
  let token = localStorage.getItem('nawa_token');
  let me = JSON.parse(localStorage.getItem('nawa_user') || 'null');
  let genres = [];

  async function api(path, opts = {}) {
    const res = await fetch('/api' + path, {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && token) { logout(true); }
    if (!res.ok) throw new Error(data.error || 'Something went wrong.');
    return data;
  }

  function setAuth(t, u) {
    token = t; me = u;
    localStorage.setItem('nawa_token', t); localStorage.setItem('nawa_user', JSON.stringify(u));
    renderAuthBtn();
  }
  function logout(silent) {
    token = null; me = null; localStorage.removeItem('nawa_token'); localStorage.removeItem('nawa_user');
    renderAuthBtn(); if (!silent) { toast('Logged out'); route(); }
  }
  function renderAuthBtn() {
    const b = $('#authBtn');
    b.textContent = me ? `${me.username} · Log out` : 'Log in';
  }

  // ---------- cover art: deterministic gradient per song ----------
  function gradient(seed) {
    let x = 0; for (const c of seed) x = (x * 31 + c.charCodeAt(0)) >>> 0;
    const h1 = 15 + (x % 40), h2 = (h1 + 200 + ((x >> 8) % 60)) % 360;
    return `linear-gradient(160deg, hsl(${h1} 85% 52%), hsl(${h2} 45% 14%))`;
  }

  // ---------- persistent player ----------
  function play(song) {
    const box = $('#pEmbed'); box.replaceChildren();
    $('#pTitle').textContent = song.title; $('#pArtist').textContent = song.artist;
    $('#player').hidden = false;
    if (song.provider === 'youtube') {
      box.append(h('iframe', { src: `https://www.youtube.com/embed/${encodeURIComponent(song.embedId)}?autoplay=1`, allow: 'autoplay; encrypted-media', title: song.title, loading: 'lazy' }));
    } else if (song.provider === 'spotify') {
      box.append(h('iframe', { src: `https://open.spotify.com/embed/${song.embedId}`, allow: 'autoplay; encrypted-media; clipboard-write', title: song.title, loading: 'lazy' }));
    } else {
      const q = encodeURIComponent(`${song.title} ${song.artist}`);
      box.append(h('div', { class: 'nolink' }, 'No player link for this track yet. ',
        h('a', { href: `https://www.youtube.com/results?search_query=${q}`, target: '_blank', rel: 'noopener noreferrer' }, 'Find it on YouTube ↗')));
    }
  }
  $('#pClose').onclick = () => { $('#pEmbed').replaceChildren(); $('#player').hidden = true; };

  // ---------- reusable UI ----------
  function songCard(s, { onChange } = {}) {
    const likeBtn = h('button', { class: 'chip' + (s.liked ? ' liked' : ''), 'aria-pressed': String(s.liked), onclick: async () => {
      if (!me) return openAuth();
      try { Object.assign(s, await api(`/songs/${s.id}/like`, { method: 'POST' })); likeBtn.className = 'chip' + (s.liked ? ' liked' : ''); likeBtn.textContent = `♥ ${s.likes}`; likeBtn.setAttribute('aria-pressed', String(s.liked)); onChange && onChange(); } catch (e) { toast(e.message); }
    } }, `♥ ${s.likes}`);
    return h('article', { class: 'card' },
      h('button', { class: 'cover', style: `background:${gradient(s.title + s.artist)}`, 'aria-label': `Play ${s.title}`, onclick: () => play(s) },
        h('span', { class: 'genre' }, s.genre), h('span', { class: 'play' }, '▶')),
      h('div', { class: 'meta' },
        h('span', { class: 't', title: s.title }, s.title), h('span', { class: 'a' }, s.artist),
        h('div', { class: 'row' }, likeBtn,
          h('button', { class: 'chip', onclick: () => openComments(s) }, `💬 ${s.comments}`),
          h('button', { class: 'chip', onclick: () => openSave(s) }, '＋ Save'))));
  }
  const grid = (songs, opts) => songs.length ? h('div', { class: 'grid' }, songs.map((s) => songCard(s, opts))) : h('div', { class: 'empty' }, 'Nothing here yet.');

  // ---------- modal ----------
  const modal = $('#modal');
  function openModal(...content) { $('#modalBody').replaceChildren(...content); if (!modal.open) modal.showModal(); }
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });

  function openAuth(mode = 'login') {
    const err = h('div', { class: 'err' });
    const user = h('input', { id: 'u', autocomplete: 'username', required: true, minlength: 3 });
    const pass = h('input', { id: 'p', type: 'password', autocomplete: mode === 'login' ? 'current-password' : 'new-password', required: true, minlength: 6 });
    const form = h('form', { onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      try { const r = await api(`/auth/${mode === 'login' ? 'login' : 'register'}`, { method: 'POST', body: { username: user.value, password: pass.value } });
        setAuth(r.token, r.user); modal.close(); toast(`Welcome, ${r.user.username}!`); route(); } catch (x) { err.textContent = x.message; }
    } },
      h('h2', {}, mode === 'login' ? 'Welcome back' : 'Join Nawa'),
      h('label', { for: 'u' }, 'Username'), user, h('label', { for: 'p' }, 'Password'), pass, err,
      h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, mode === 'login' ? 'Log in' : 'Create account'),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => openAuth(mode === 'login' ? 'register' : 'login') }, mode === 'login' ? 'New here? Sign up' : 'Have an account? Log in')));
    openModal(form); user.focus();
  }

  function openShare() {
    if (!me) return openAuth();
    const err = h('div', { class: 'err' });
    const f = {
      title: h('input', { required: true, maxlength: 80 }), artist: h('input', { required: true, maxlength: 80 }),
      genre: h('select', {}, genres.map((g) => h('option', { value: g }, g))),
      link: h('input', { type: 'url', placeholder: 'https://youtu.be/… or https://open.spotify.com/track/…' }),
    };
    openModal(h('form', { onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      try { await api('/songs', { method: 'POST', body: { title: f.title.value, artist: f.artist.value, genre: f.genre.value, link: f.link.value } });
        modal.close(); toast('Song shared 🎶'); location.hash = '#discover'; route(); } catch (x) { err.textContent = x.message; }
    } }, h('h2', {}, 'Share a hidden gem'),
      h('label', {}, 'Song title'), f.title, h('label', {}, 'Artist'), f.artist, h('label', {}, 'Genre'), f.genre,
      h('label', {}, 'YouTube or Spotify link (optional, enables the player)'), f.link, err,
      h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, 'Share'))));
    f.title.focus();
  }

  async function openComments(s) {
    const list = h('div', {}, 'Loading…');
    const input = h('input', { placeholder: 'This song is a hidden gem!', maxlength: 300 });
    const err = h('div', { class: 'err' });
    const draw = (cs) => list.replaceChildren(...(cs.length ? cs.map((c) => h('div', { class: 'comment' }, h('b', {}, c.username), ' ', c.text)) : [h('div', { class: 'sub' }, 'No comments yet. Start the conversation.')]));
    openModal(h('h2', {}, s.title), h('div', { class: 'sub' }, s.artist), list,
      h('form', { onsubmit: async (e) => { e.preventDefault(); err.textContent = ''; if (!me) return openAuth();
        try { await api(`/songs/${s.id}/comments`, { method: 'POST', body: { text: input.value } }); input.value = ''; draw(await api(`/songs/${s.id}/comments`)); s.comments++; }
        catch (x) { err.textContent = x.message; } } }, h('div', { class: 'row' }, input, h('button', { class: 'btn', type: 'submit' }, 'Post')), err));
    draw(await api(`/songs/${s.id}/comments`));
  }

  async function openSave(s) {
    if (!me) return openAuth();
    const body = h('div', {}, 'Loading…');
    openModal(h('h2', {}, 'Save to collection'), body);
    const render = async () => {
      const cols = await api('/collections');
      const name = h('input', { placeholder: 'New collection name', maxlength: 40 });
      body.replaceChildren(
        ...cols.map((c) => { const has = c.songs.some((x) => x.id === s.id);
          return h('div', { class: 'row' }, h('button', { class: 'chip' + (has ? ' on' : ''), onclick: async () => {
            await api(has ? `/collections/${c.id}/songs/${s.id}` : `/collections/${c.id}/songs`, { method: has ? 'DELETE' : 'POST', body: has ? undefined : { songId: s.id } });
            toast(has ? 'Removed' : `Saved to ${c.name}`); render(); } }, `${has ? '✓ ' : ''}${c.name} (${c.count})`)); }),
        h('form', { class: 'row', onsubmit: async (e) => { e.preventDefault(); if (!name.value.trim()) return;
          const c = await api('/collections', { method: 'POST', body: { name: name.value } });
          await api(`/collections/${c.id}/songs`, { method: 'POST', body: { songId: s.id } }); toast(`Saved to ${c.name}`); render(); } }, name, h('button', { class: 'btn', type: 'submit' }, 'Create + save')));
    };
    render().catch((e) => toast(e.message));
  }

  // ---------- views ----------
  const views = {
    async discover() {
      const songs = await api('/songs?sort=new');
      return h('div', {},
        h('section', { class: 'hero' }, h('div', { class: 'tagline' }, 'Discover · Connect · Share'),
          h('h1', {}, 'Music that ', h('em', {}, 'never'), ' made the charts.'),
          h('p', { class: 'sub' }, 'A feed of underrated songs, handpicked by our community.')),
        grid(songs));
    },
    async search() {
      const q = h('input', { type: 'search', placeholder: 'Search on Nawa…', 'aria-label': 'Search songs, artists or genres' });
      const out = h('div', {}); let genre = '';
      const chips = h('div', { class: 'row' }, ['All', ...genres].map((g) => h('button', { class: 'chip' + (g === 'All' ? ' on' : ''), onclick: (e) => {
        genre = g === 'All' ? '' : g; chips.querySelectorAll('.chip').forEach((c) => c.classList.remove('on')); e.currentTarget.classList.add('on'); run(); } }, g)));
      let timer; const run = async () => { out.replaceChildren(grid(await api(`/songs?sort=top&q=${encodeURIComponent(q.value)}&genre=${encodeURIComponent(genre)}`))); };
      q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => run().catch((e) => toast(e.message)), 250); });
      await run();
      return h('div', {}, h('h1', {}, 'Search & ', h('em', {}, 'Explore')), h('p', { class: 'sub' }, 'Find songs, artists and genres with ease.'), h('div', { class: 'search' }, q), chips, h('div', { style: 'height:18px' }), out);
    },
    async feed() {
      if (!me) return gate('Log in to get recommendations based on your taste and activity.');
      const f = await api('/feed');
      return h('div', {}, h('h1', {}, 'Your ', h('em', {}, 'feed')),
        h('p', { class: 'sub' }, f.basedOn.length ? `Tuned to what you like: ${f.basedOn.join(', ')}.` : 'Like or save a few songs and this feed will start learning your taste.'),
        grid(f.songs));
    },
    async collections() {
      if (!me) return gate('Log in to save discoveries and build personal playlists.');
      const cols = await api('/collections');
      const name = h('input', { placeholder: 'Name a new collection, e.g. Late Night Vibes', maxlength: 40 });
      return h('div', {}, h('h1', {}, 'Your ', h('em', {}, 'collections')),
        h('form', { class: 'search', onsubmit: async (e) => { e.preventDefault(); if (!name.value.trim()) return; await api('/collections', { method: 'POST', body: { name: name.value } }); route(); } },
          name, h('button', { class: 'btn', type: 'submit' }, 'Create')),
        cols.length ? cols.map((c) => h('section', {},
          h('h2', {}, `${c.name} `, h('small', { class: 'sub' }, `${c.count} songs `),
            h('button', { class: 'btn ghost small', onclick: async () => { if (confirm(`Delete "${c.name}"?`)) { await api(`/collections/${c.id}`, { method: 'DELETE' }); route(); } } }, 'Delete')),
          c.songs.length ? grid(c.songs) : h('div', { class: 'empty' }, 'Empty. Hit “＋ Save” on any song.'))) : h('div', { class: 'empty' }, 'No collections yet.'));
    },
  };
  const gate = (msg) => h('div', { class: 'empty' }, h('p', {}, msg), h('button', { class: 'btn', onclick: () => openAuth() }, 'Log in / Sign up'));

  async function route() {
    const name = (location.hash.slice(1) || 'discover');
    const view = views[name] || views.discover;
    document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.view === name));
    const app = $('#app');
    try { app.replaceChildren(await view()); } catch (e) { app.replaceChildren(h('div', { class: 'empty' }, e.message)); }
  }

  // ---------- boot ----------
  $('#authBtn').onclick = () => (me ? logout() : openAuth());
  $('#shareBtn').onclick = openShare;
  window.addEventListener('hashchange', route);
  renderAuthBtn();
  api('/genres').then((g) => { genres = g; return route(); });
})();
