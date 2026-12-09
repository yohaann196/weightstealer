// Cutscene scripts. Each shot builds a small set with the real level builder,
// so everything on screen — crates, heftstones, balances, the thief herself — is
// the same simulated object the player handles in the game.

// ------------------------------------------------------------------ set helpers
function grid(W, H) {
  const g = Array.from({ length: H }, () => Array(W).fill('.'));
  const api = {
    W, H,
    box(c0, r0, c1, r1, ch = '#') {
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (r >= 0 && r < H && c >= 0 && c < W) g[r][c] = ch;
      return api;
    },
    put(c, r, ch) { if (r >= 0 && r < H && c >= 0 && c < W) g[r][c] = ch; return api; },
    // Wren waits in a sealed pocket in the bedrock, off camera, for shots she is not in.
    hide() { api.box(W - 4, H - 4, W - 1, H - 1); api.put(W - 2, H - 3, '.'); api.put(W - 2, H - 2, 'P'); return api; },
    rows() { return g.map((r) => r.join('')); },
  };
  return api;
}
// y of the floor surface whose top row is r
const floorY = (H, r) => H - r;

// Lowfall: a row of rooftops at night. `wrenAt` = [col, row] or null.
function rooftops({ wrenAt = null, high = false } = {}) {
  const W = 72, H = 24, m = grid(W, H);
  m.box(0, 21, W - 1, H - 1);
  const houses = [[3, 8, 14], [11, 15, 12], [18, 24, 15], [27, 31, 10], [34, 40, 13], [43, 47, 11], [50, 57, 14], [60, 66, 12]];
  for (const [a, b, top] of houses) m.box(a, top, b, 20);
  const items = [[5, 13, 'C'], [7, 13, 'o'], [12, 11, 'c'], [14, 11, 'C'], [19, 14, 'C'], [20, 14, 'C'], [23, 14, 'o'], [28, 9, 'O'], [31, 9, 'c'],
    [35, 12, 'C'], [39, 12, 'C'], [44, 10, 'o'], [46, 10, 'C'], [51, 13, 'C'], [52, 13, 'C'], [55, 13, 'c'], [62, 11, 'C'], [65, 11, 'o'],
    [25, 20, 'C'], [33, 20, 'c'], [48, 20, 'C'], [16, 20, 'o']];
  for (const [c, r, ch] of items) m.put(c, r, ch);
  if (high) for (const [c, r, ch] of [[9, 3, 'C'], [17, 5, 'c'], [24, 2, 'C'], [30, 4, 'o'], [32, 3, 'C'], [42, 6, 'c'], [49, 2, 'C'], [55, 5, 'o'], [61, 3, 'C'], [66, 6, 'c'], [13, 7, 'o'], [45, 4, 'C']]) m.put(c, r, ch);
  if (wrenAt) { m.put(wrenAt[0], wrenAt[1], 'P'); m.box(W - 4, H - 4, W - 1, H - 1); } else m.hide();
  return { theme: 'lowfall', map: m.rows(), props: { C: { w: 3 } } };
}

// The Consortium vault where the Tare was kept.
function vault() {
  const W = 40, H = 14, m = grid(W, H);
  m.box(0, 0, W - 1, 0).box(0, 0, 0, H - 1).box(W - 1, 0, W - 1, H - 1).box(0, 12, W - 1, H - 1);
  m.box(25, 8, W - 1, 11);
  m.box(11, 8, 15, 8, 'g');
  m.put(2, 11, 'P').put(13, 7, 'H').put(34, 7, 'S').put(36, 7, 'C').put(37, 7, 'c');
  return { theme: 'lowfall', interior: true, map: m.rows(), props: { H: { w: 20 }, S: { w: 6 } } };
}

// Ashgrave: hollowed terraces of bread-light stone.
function quarry({ wrenAt = null } = {}) {
  const W = 66, H = 22, m = grid(W, H);
  m.box(0, 18, W - 1, H - 1).box(0, 12, 13, 17).box(14, 15, 22, 17);
  for (const [c, r, ch] of [[3, 11, 'O'], [8, 11, 'o'], [10, 11, 'o'], [16, 14, 'O'], [20, 14, 'o'], [26, 17, 'o'], [30, 17, 'O'], [36, 17, 'o'],
    [18, 14, 'c'], [21, 14, 'C'], [62, 17, 'O'], [12, 11, 'o'], [24, 17, 'o']]) m.put(c, r, ch);
  if (wrenAt) { m.put(wrenAt[0], wrenAt[1], 'P'); m.box(W - 4, H - 4, W - 1, H - 1); } else m.hide();
  return { theme: 'quarry', map: m.rows(), props: { O: { w: 2 }, o: { w: 1 } } };
}

// The Mills of Meridian: two great balances.
function mills() {
  const W = 46, H = 16, m = grid(W, H);
  m.box(0, 0, W - 1, 0).box(0, 0, 0, H - 1).box(W - 1, 0, W - 1, H - 1).box(0, 14, W - 1, H - 1);
  m.put(8, 8, 'C').put(15, 8, 'C').put(28, 7, 'S').put(35, 7, 'S');
  m.put(20, 13, 'P');
  return {
    theme: 'mills', interior: true, map: m.rows(),
    props: { C: [{ w: 4 }, { w: 4 }], S: [{ w: 6 }, { w: 6 }] },
    beams: [{ at: [12, 9], len: 7 }, { at: [32, 8], len: 7 }],
  };
}

// The Unmoored Heights: islands of city adrift in the sky.
function heights({ wrenAt = [12, 15] } = {}) {
  const W = 66, H = 26, m = grid(W, H);
  m.box(5, 16, 19, 18).box(8, 19, 16, 20).box(24, 11, 33, 12).box(40, 17, 53, 19).box(43, 20, 50, 21).box(57, 8, 63, 10);
  for (const [c, r, ch] of [[7, 15, 'C'], [18, 15, 'c'], [26, 10, 'C'], [31, 10, 'o'], [42, 16, 'C'], [44, 16, 'c'], [51, 16, 'C'], [59, 7, 'C'], [61, 7, 'o'],
    [22, 6, 'C'], [36, 4, 'c'], [28, 18, 'o'], [47, 7, 'C'], [55, 14, 'c'], [3, 8, 'o'], [14, 4, 'c']]) m.put(c, r, ch);
  m.put(wrenAt[0], wrenAt[1], 'P');
  return { theme: 'heights', map: m.rows(), capacity: 40 };
}

// The foot of the Extraction Spire, with Kell's balcony.
function spireHall({ floaters = false } = {}) {
  const W = 44, H = 20, m = grid(W, H);
  m.box(0, 0, W - 1, 0).box(0, 0, 0, H - 1).box(W - 1, 0, W - 1, H - 1).box(0, 18, W - 1, H - 1);
  m.box(26, 9, W - 1, 10).box(30, 11, 31, 17).box(38, 11, 39, 17);
  m.put(3, 17, 'P');
  for (const [c, r, ch] of [[24, 17, 'K'], [33, 17, 'S'], [35, 17, 'C'], [28, 8, 'C']]) m.put(c, r, ch);
  if (floaters) for (const [c, r, ch] of [[6, 4, 'C'], [10, 7, 'O'], [16, 3, 'C'], [20, 6, 'c'], [24, 3, 'O'], [33, 4, 'C'], [37, 6, 'c'], [41, 3, 'o'], [8, 12, 'C'], [18, 11, 'o'], [26, 13, 'C']]) m.put(c, r, ch);
  return { theme: 'spire', interior: true, map: m.rows(), props: { S: { w: 6 }, O: { w: 8 } } };
}

// The broken summit, open to the sky.
function summit() {
  const W = 50, H = 22, m = grid(W, H);
  m.box(0, 14, 22, H - 1).box(23, 16, 26, H - 1);
  m.put(19, 13, 'P').put(4, 13, 'C').put(6, 13, 'o');
  return { theme: 'heights', map: m.rows() };
}

// ------------------------------------------------------------------ helpers for beats
const byX = (cs) => cs.sim.entities.filter((e) => e.alive && e.type === 'prop').sort((a, b) => a.x - b.x);
const setW = (i, w) => (cs) => { const p = byX(cs)[i]; if (p) p.setWeight(w); };

// ------------------------------------------------------------------ scripts
export const CUTSCENES = {
  prologue: {
    music: 'cutscene',
    shots: [
      {
        set: rooftops(), dur: 23,
        cam: [[0, 12, 11, 21], [23, 57, 12.5, 23]],
        beats: [
          { t: 1.0, narr: 'In this world, weight can be taken.', dur: 3.6 },
          { t: 4.8, narr: 'A company called the <em>Ballast Consortium</em> learned to pump it out of stone, and timber, and people — and sell it.', dur: 5 },
          { t: 10.2, narr: 'They called it <em>heft</em>. Their towers drained it from the town of Lowfall day and night.', dur: 5.2 },
          { t: 11.5, float: { rect: [20, 0, 45, 30], kinds: ['smallcrate', 'pebble'] }, vy: 0.7, spread: 2, sfx: 'drain', shake: 0.15 },
          { t: 15.8, narr: 'The world got lighter. The Consortium got richer.', dur: 3 },
          { t: 19.2, narr: 'Then, with nothing left to hold it down, the world began to float away.', dur: 3.6 },
          { t: 19.4, float: {}, vy: 1.1, spread: 2.5, sfx: 'quake', shake: 0.55 },
        ],
      },
      {
        set: vault(), dur: 21, wren: { facing: 1 },
        cam: [[0, 7, 5.4, 12.5], [3, 10, 5.1, 10.5], [11, 11, 5.1, 11], [13.5, 'wren', 5.6, 13], [16.5, 'wren', 7.2, 13], [21, 'wren', 7.6, 14.5]],
        beats: [
          { t: 0.4, narr: 'Wren is a thief. A good one.', dur: 3 },
          { t: 0.6, hold: { right: true }, dur: 0.75 },
          { t: 2.6, beam: 'siphon', at: [13.5, 6.5], dur: 1.7 },
          { t: 3.2, say: ['wren', 'So <em>this</em> is what they keep down here.'] },
          { t: 4.4, emote: ['wren', 'presentTare'] },
          { t: 6.2, flash: 0xff2a1a, pulseAmt: 0.8, sfx: 'zone', shake: 0.25, emote: ['wren', 'recoil'] },
          { t: 7.6, emote: ['wren', 'lookUp'] },
          { t: 6.4, say: ['pa', 'Attention. An instrument has been removed from Vault Nine. All exits will seal.'], dur: 4.4 },
          { t: 8.6, flash: 0xff2a1a, pulseAmt: 0.6 },
          { t: 10.6, emote: ['wren', null] },
          { t: 11.0, say: ['wren', 'Removed. That\'s a polite word for it.'], emote: ['wren', 'shrug'] },
          { t: 13.0, press: 'lighten' },
          { t: 13.45, press: 'lighten' },
          { t: 14.2, hold: { right: true }, dur: 4 },
          { t: 15.7, press: 'jump' },
          { t: 15.3, narr: 'Tonight Wren stole the Consortium\'s most precious tool: <em>the Tare</em> — a glove that can take the weight out of anything, and put it into something else.', dur: 5.6 },
        ],
      },
      {
        set: rooftops({ wrenAt: [37, 12] }), dur: 8.5, wren: { facing: 1 },
        cam: [[0, 37.5, 13.6, 8], [8.5, 37, 13.2, 12.5]],
        beats: [
          { t: 0.2, float: { rect: [40, 0, 72, 30] }, vy: 0.5, spread: 3 },
          { t: 1.4, title: ['Chapter One', 'Lowfall', 'Escape the town with the Tare'], dur: 5.5 },
        ],
      },
    ],
  },

  ch2: {
    music: 'cutscene',
    shots: [
      {
        set: rooftops({ wrenAt: [37, 12] }), dur: 14.5, wren: { facing: 1 },
        cam: [[0, 37, 11, 8.5], [14.5, 39, 11.4, 11]],
        beats: [
          { t: 0.4, emote: ['wren', 'lookDown'] },
          { t: 0.8, say: ['tamsin', 'The warden went down like a dropped anvil. They\'ll know it was you.'] },
          { t: 4.6, emote: ['wren', 'handsHips'] },
          { t: 5.0, say: ['wren', 'Good. Let them come looking where we\'ve already been.'] },
          { t: 8.6, say: ['tamsin', 'Here\'s the plan: follow the stolen weight back to the machine that takes it, and break it. The trail starts at Ashgrave Quarry.'], dur: 5.6 },
        ],
      },
      {
        set: quarry(), dur: 12,
        cam: [[0, 10, 9, 19], [12, 34, 8, 20]],
        beats: [
          { t: 0.8, narr: 'The mountain above Ashgrave was once the heaviest thing anyone had ever seen.', dur: 4.6 },
          { t: 5.8, narr: 'The Consortium has been draining it for eleven years. What is left weighs no more than bread.', dur: 5.4 },
          { t: 6.4, float: { kinds: ['pebble'] }, vy: 0.55, spread: 4 },
        ],
      },
      {
        set: quarry({ wrenAt: [30, 17] }), dur: 31, wren: { facing: 1 },
        cast: [{ id: 'tamsin', kind: 'tamsin', x: 47, y: floorY(22, 18), facing: -1, emote: 'crossArms' }],
        cam: [[0, 38, 6, 12], [3.5, 44, 5.6, 8.5], [4.55, 44.4, 5.6, 8.3],
          [4.57, 'wren', 5.07, 4.3], [8.45, 'wren', 5.02, 3.9],
          [8.47, 46.7, 5.12, 4.5], [13.6, 46.5, 5.07, 4],
          [13.62, 44.6, 5.7, 6.8], [19.85, 44.4, 5.7, 6.2],
          [19.87, 'wren', 5.07, 4.2], [22.2, 'wren', 5.07, 4],
          [22.22, 45.6, 5.12, 4.5], [26.4, 45.5, 5.07, 4.2],
          [26.42, 44, 5.8, 10], [31, 50, 7, 12.5]],
        beats: [
          { t: 0.3, hold: { right: true }, dur: 1.95 },
          { t: 2.6, say: ['tamsin', 'You came.'], dur: 2 },
          { t: 4.7, say: ['wren', 'You\'ve been in my ear for a week. Thought I\'d put a face to it.'], emote: ['wren', 'shrug'] },
          { t: 8.5, emote: ['tamsin', 'lookDown'] },
          { t: 8.6, say: ['tamsin', 'I built the Tare for them, you know. Before I understood what they meant to do with it.'], dur: 5 },
          { t: 13.8, walk: 'tamsin', to: 45.2, speed: 1.2, emote: ['tamsin', null] },
          { t: 15.0, gesture: 'tamsin', dur: 1.6, say: ['tamsin', 'Hold still...', 1.6] },
          { t: 16.4, flash: 0xffb347, pulseAmt: 0.9, sfx: ['infuse', 'pickup'], fn: (cs) => { cs.sim.capacity = 10; }, emote: ['wren', 'presentTare'] },
          { t: 17.2, say: ['tamsin', 'There. It\'ll hold <em>ten</em> now.'], emote: ['tamsin', 'handsHips'] },
          { t: 19.6, emote: ['wren', null] },
          { t: 20.0, say: ['wren', 'And the wardens?'], dur: 2.2 },
          { t: 22.2, emote: ['tamsin', null] },
          { t: 22.3, say: ['tamsin', 'They patrol in pairs. Try not to stand under anything they\'re standing on.'], dur: 4.6 },
          { t: 25.4, emote: ['wren', 'nod'] },
          { t: 26.5, hold: { right: true }, dur: 3 },
          { t: 27.2, title: ['Chapter Two', 'Ashgrave Quarry', 'Follow the stolen weight to where it is mined'], dur: 5.5 },
        ],
      },
    ],
  },

  ch3: {
    music: 'cutscene',
    shots: [
      {
        set: quarry({ wrenAt: [55, 17] }), dur: 13, wren: { facing: 1 },
        cast: [{ id: 'tamsin', kind: 'tamsin', x: 53, y: floorY(22, 18), facing: 1 }],
        cam: [[0, 52, 6.5, 13], [7.1, 54.5, 6.2, 9.5], [7.12, 53.6, 5.12, 4.6], [13, 53.4, 5.12, 4.1]],
        beats: [
          { t: 0.4, emote: ['wren', 'lookDown'] },
          { t: 7.1, emote: ['tamsin', 'point'] },
          { t: 0.6, narr: 'From the quarry gate, Wren could see where the stolen weight went: downriver on barges of lead, to the Mills of Meridian.', dur: 6 },
          { t: 7.2, say: ['tamsin', 'Every gram passes over the great scales. Tip them, and the whole machine stumbles.'], dur: 5.2 },
        ],
      },
      {
        set: mills(), dur: 29, wren: { facing: 1 },
        cast: [{ id: 'tamsin', kind: 'tamsin', x: 23.6, y: 2, facing: -1 }],
        cam: [[0, 12, 6.5, 16], [7, 22, 5.5, 16], [10, 22, 4.2, 9.5], [15.5, 22.4, 4.2, 9], [15.52, 'wren', 3.12, 4.2], [17.9, 'wren', 3.12, 4], [17.92, 23.2, 3.4, 5.2], [29, 23.5, 2.92, 3.8]],
        beats: [
          { t: 0.6, narr: 'The Mills never sleep. Beams the size of ships rock on their pivots day and night, weighing out heft for the Extractor.', dur: 6.2 },
          { t: 1.2, fn: setW(0, 7), sfx: 'beamTilt' },
          { t: 3.4, fn: setW(3, 11), sfx: 'beamTilt' },
          { t: 4.8, fn: setW(1, 12), sfx: 'beamTilt' },
          { t: 7.6, fn: setW(2, 15) },
          { t: 10.8, gesture: 'tamsin', dur: 1.4, say: ['tamsin', 'Twelve. That\'s as far as the Tare will go — without the Heart.', 4.4], fn: (cs) => { cs.sim.capacity = 12; } },
          { t: 11.4, flash: 0xffb347, pulseAmt: 0.5, sfx: 'infuse' },
          { t: 15.6, say: ['wren', 'What heart?'], dur: 2.2 },
          { t: 18.0, face: 'tamsin', dir: 1 },
          { t: 18.3, emote: ['tamsin', 'lookDown'] },
          { t: 18.6, say: ['tamsin', '...'], dur: 2.4 },
          { t: 21.4, narr: 'Tamsin did not answer.', dur: 3 },
          { t: 22.6, title: ['Chapter Three', 'The Mills of Meridian', 'Tip the Great Balance'], dur: 5.6 },
        ],
      },
    ],
  },

  ch4: {
    music: 'cutscene',
    shots: [
      {
        set: mills(), dur: 14, wren: { facing: -1 },
        cam: [[0, 22, 7, 17], [14, 22, 6.6, 15]],
        beats: [
          { t: 0.6, narr: 'When the Great Balance tipped, the Mills shuddered and fell silent.', dur: 4 },
          { t: 1.2, fn: setW(1, 30), sfx: ['quake', 'breakBig'], shake: 0.8 },
          { t: 4.8, narr: 'Somewhere far above, chains as thick as houses snapped, one after another.', dur: 4.6 },
          { t: 5.4, sfx: 'breakBig', shake: 0.6 },
          { t: 6.6, sfx: 'breakBig', shake: 0.7 },
          { t: 7.6, sfx: 'quake', shake: 0.9, float: {}, vy: 0.9, spread: 1.5 },
          { t: 9.8, say: ['tamsin', 'They\'ve cut the anchors. Without the Mills to hold it down, the whole upper city is falling <em>up</em>.'], dur: 4.2 },
        ],
      },
      {
        set: heights(), dur: 28, wren: { facing: 1 },
        cast: [{ id: 'tamsin', kind: 'tamsin', x: 15.4, y: floorY(26, 16), facing: -1 }],
        cam: [[0, 30, 6, 24], [7, 16, 11, 14], [7.3, 15.8, 11, 12.6], [7.32, 15.6, 11.02, 4.6], [16.3, 15.5, 11.02, 4.1], [16.32, 'wren', 11.02, 4.2], [19.1, 'wren', 11.02, 4], [19.12, 14.4, 11.5, 7], [21.7, 14.2, 11.6, 7.4], [28, 14.2, 11.6, 9]],
        beats: [
          { t: 0.3, float: { rect: [19.5, 8, 60, 30] }, vy: 0.25, spread: 2 },
          { t: 0.6, narr: 'Up here, gravity is a rumour. It points down, mostly. Sometimes it points the other way.', dur: 5.6 },
          { t: 7.4, say: ['tamsin', 'There is one thing left in this world that still weighs what it should. The Heart of the mountain.'], dur: 5.2 },
          { t: 12.8, say: ['tamsin', 'Kell had it moved up here to keep it safe.'], dur: 3.2 },
          { t: 12.6, emote: ['tamsin', 'lookUp'] },
          { t: 16.2, emote: ['tamsin', null] },
          { t: 16.4, say: ['wren', 'Then we steal it.'], dur: 2.6, emote: ['wren', 'fist'] },
          { t: 19.2, emote: ['tamsin', 'nod'], say: ['tamsin', 'Then we steal it.', 2.6] },
          { t: 20.4, emote: ['wren', null] },
          { t: 21.8, title: ['Chapter Four', 'The Unmoored Heights', 'Steal the Heart of the mountain'], dur: 5.6 },
        ],
      },
    ],
  },

  ch5: {
    music: 'cutscene',
    shots: [
      {
        set: heights({ wrenAt: [47, 16] }), dur: 12, wren: { facing: 1, res: 30 },
        cam: [[0, 46.5, 10.6, 8.5], [12, 51, 12, 15]],
        beats: [
          { t: 0, float: { rect: [0, 10.6, 70, 40] }, vy: 0.3, spread: 2 },
          { t: 0.8, narr: 'The Heart\'s weight sat in the Tare like a held breath — more than a house, more than a hill.', dur: 5.6 },
          { t: 6.8, narr: 'Ahead, the Extraction Spire pierced the clouds, its great rings turning slowly in the dark.', dur: 5 },
        ],
      },
      {
        set: spireHall(), dur: 36, wren: { facing: 1, res: 30 },
        cast: [{ id: 'kell', kind: 'kell', x: 34, y: floorY(20, 9), facing: -1 }],
        cam: [[0, 9, 4.2, 12], [3.2, 15, 4.2, 12], [5, 26, 7.6, 22], [8.4, 26, 7.6, 22], [9.2, 18.4, 3.9, 9], [10.9, 18.4, 3.9, 9], [11.6, 33.4, 12.2, 6.8], [20.4, 33.6, 12.1, 5.8],
          [21.1, 18.4, 3.9, 9], [23.8, 18.4, 3.9, 9], [24.6, 30, 9, 16], [36, 31, 9.5, 17]],
        beats: [
          { t: 0.5, hold: { right: true }, dur: 2.2 },
          { t: 4.6, say: ['kell', 'Little thief. Do you know what you are carrying?'], dur: 3.8 },
          { t: 4.8, wrenFace: 1 },
          { t: 8.8, say: ['wren', 'Your mountain.'], dur: 2.2, emote: ['wren', 'presentTare'] },
          { t: 11.0, emote: ['wren', null] },
          { t: 11.2, emote: ['kell', 'arms'], say: ['kell', 'My mountain lit every street in Meridian. It will light them again, once I have it back.', 5] },
          { t: 16.2, emote: ['kell', 'shrug'] },
          { t: 16.4, say: ['kell', 'The world was always going to get lighter. I simply made it pay.'], dur: 4.2 },
          { t: 18.0, emote: ['kell', 'crossArms'] },
          { t: 21.0, say: ['wren', 'Then come down here and take it.'], dur: 3, emote: ['wren', 'fist'] },
          { t: 24.0, emote: ['wren', null] },
          { t: 24.3, emote: ['kell', null] },
          { t: 24.4, face: 'kell', dir: 1 },
          { t: 24.6, say: ['kell', 'Come up, thief. The Extractor is hungry.'], dur: 3.4, emote: ['kell', 'lookBack'] },
          { t: 25.6, walk: 'kell', to: 42.6, speed: 1.6 },
          { t: 27.4, emote: ['kell', null] },
          { t: 30.2, emote: ['wren', 'nod'] },
          { t: 31.2, hide: 'kell' },
          { t: 28.4, say: ['tamsin', 'Give him back his mountain, Wren. All of it.'], dur: 3.6 },
          { t: 30.4, title: ['Chapter Five', 'The Extraction Spire', 'Overload the Extractor with the Heart'], dur: 5.4 },
        ],
      },
    ],
  },

  ending: {
    music: 'ending',
    shots: [
      {
        set: spireHall({ floaters: true }), dur: 17, wren: { facing: 1 },
        cam: [[0, 20, 9, 22], [17, 22, 8, 20]],
        beats: [
          { t: 0, float: { rect: [0, 6.5, 50, 40] }, vy: 0.05 },
          { t: 0.8, narr: 'The Extractor drank the Heart — and then it drank more than it could hold.', dur: 4.8 },
          { t: 2.4, flash: 0xffffff, warp: 1, shake: 0.5, sfx: 'bossDown' },
          { t: 6.2, narr: 'And then, all at once, every gram the Consortium had ever stolen came home.', dur: 5.4 },
          { t: 8.4, drop: 8, shake: 1, sfx: 'quake', flash: 0xffb347, pulseAmt: 0.6 },
          { t: 9.2, shake: 0.8 },
        ],
      },
      {
        set: rooftops({ high: true }), dur: 15,
        cast: [{ id: 'child', kind: 'child', x: 37.9, y: floorY(24, 13), facing: -1 }, { id: 'worker', kind: 'worker', x: 36.7, y: floorY(24, 13), facing: 1 }],
        cam: [[0, 36, 15, 20], [15, 37.3, 12.8, 9]],
        beats: [
          { t: 0, float: { rect: [0, 14.5, 80, 40] }, vy: 0 },
          { t: 0.8, narr: 'It fell across the world like rain. Roofs settled onto their walls. Rivers remembered which way was down.', dur: 6.4 },
          { t: 1.6, drop: 3 },
          { t: 2.0, emote: ['worker', 'lookUp'] },
          { t: 2.6, emote: ['child', 'lookUp'] },
          { t: 7.8, narr: 'In Lowfall, the children slept untied.', dur: 4 },
          { t: 9.0, emote: ['worker', null] },
          { t: 9.2, face: 'worker', dir: -1 },
          { t: 9.6, emote: ['child', 'wave'] },
          { t: 10.2, emote: ['worker', 'kneel'] },
        ],
      },
      {
        set: summit(), dur: 30, wren: { facing: 1 },
        cast: [{ id: 'tamsin', kind: 'tamsin', x: 1.5, y: floorY(22, 14), facing: 1 }],
        cam: [[0, 18, 10.5, 9], [12.5, 17.6, 10.4, 7.6], [12.52, 16.9, 9.12, 4.4], [15.3, 16.9, 9.12, 4.2], [15.32, 'wren', 9.12, 4.2], [22, 'wren', 9.02, 3.8], [22.02, 19, 11, 10], [30, 22, 14, 21]],
        beats: [
          { t: 0.4, emote: ['wren', 'lookDown'] },
          { t: 6.4, emote: ['wren', null] },
          { t: 8.6, emote: ['wren', 'shrug'] },
          { t: 12.5, emote: ['tamsin', 'point'] },
          { t: 15.2, emote: ['tamsin', null] },
          { t: 15.4, emote: ['wren', 'presentTare'] },
          { t: 18.0, emote: ['wren', 'fist'] },
          { t: 0.8, narr: 'Tamsin found Wren at the broken summit of the Spire, looking out over nothing at all.', dur: 5 },
          { t: 1.0, walk: 'tamsin', to: 16.8, speed: 2.4 },
          { t: 6.6, say: ['tamsin', 'Kell?'], dur: 1.8 },
          { t: 8.6, say: ['wren', 'Somewhere underneath a great deal of his own weight.'], dur: 3.6 },
          { t: 12.6, say: ['tamsin', 'What\'s that you\'ve got?'], dur: 2.6 },
          { t: 15.4, say: ['wren', 'Something heavy.'], dur: 2.4 },
          { t: 18.2, say: ['wren', 'I\'m keeping it.'], dur: 3 },
          { t: 22.6, title: ['', 'The Thief of Weight', 'Thank you for playing'], dur: 7.2 },
        ],
      },
    ],
  },
};

// Which cutscene opens each chapter (by chapter number).
export const CHAPTER_CUTSCENE = { 1: 'prologue', 2: 'ch2', 3: 'ch3', 4: 'ch4', 5: 'ch5' };
