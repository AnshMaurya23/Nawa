// Demo songs so the feed isn't empty on first boot. They have no playable link:
// the player offers a YouTube search for them. Real songs are added by users via "Share a song".
const SEED = [
  ['Better Days', 'Aarav Mist', 'Indie'], ['Late Night Vibes', 'Neon Alley', 'Lo-fi'],
  ['Paper Moons', 'Saanjh', 'Indie'], ['Rooftop Rain', 'Kavi & The Static', 'Lo-fi'],
  ['Golden Hour Static', 'Mira Vale', 'Chill'], ['Concrete Garden', 'Rudra', 'Hip Hop'],
  ['Slow Burn', 'The Halfway Kids', 'Rock'], ['Glass Houses', 'Tara Quinn', 'Pop'],
  ['Monsoon Tape', 'Ishaan Dey', 'Lo-fi'], ['Echoes in Amber', 'Nawa Collective', 'Chill'],
  ['Fault Lines', 'Dust Parade', 'Rock'], ['City Lights Lullaby', 'Meher', 'Indie'],
  ['Cipher No. 9', 'Vyom', 'Hip Hop'], ['Sunday Static', 'Lila Ray', 'Pop'],
  ['Drift', 'Orbit Kid', 'Chill'], ['Rewind', 'Anya Sol', 'Pop'],
];
module.exports = function seed(db) {
  const s = db.get();
  if (s.songs.length) return;
  s.users.push({ id: db.nextId(), username: 'nawa', passwordHash: '!', createdAt: Date.now() });
  const uid = s.users[0].id;
  SEED.forEach(([title, artist, genre], i) => s.songs.push({
    id: db.nextId(), title, artist, genre, provider: null, embedId: null, url: null,
    addedBy: uid, likes: [], createdAt: Date.now() - i * 3600e3,
  }));
  db.save();
};
