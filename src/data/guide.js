// The field guide: one card per idea, shown the first time the player meets
// it, and kept in the pause menu afterwards. Each card states one rule in
// plain words. [Key] renders as a key cap; <b> marks the number that matters.
//
// `near` names an entity the card is about (type, or a test on the entity);
// `at` lists levels whose start always shows the card.

export const GUIDE = [
  {
    id: 'tare', title: 'The Tare', at: ['1-1'],
    body: 'Everything has a <b>weight</b> — the number floating above it. The Tare on your wrist can move weight around.',
    rule: 'Hold [Left Mouse] on a thing to <b>steal</b> its weight into the Tare. Hold [Right Mouse] to <b>give</b> stored weight to anything.',
    foot: 'The pips at the top left show how much the Tare is holding. Weight stored in the Tare doesn\'t weigh on you.',
  },
  {
    id: 'push', title: 'Pushing things',
    near: (e, p) => e.type === 'prop' && e.w > p.w + 1 && e.kind !== 'sealed', range: 5,
    body: 'How much you can shove depends on how heavy <i>you</i> are.',
    rule: 'You can push things up to about <b>one heavier than you</b>. Anything heavier won\'t budge — steal some of its weight first.',
    foot: 'Light things are easy to move. Heavy things stay put — which is sometimes what you want.',
  },
  {
    id: 'plate', title: 'Pressure plates', near: 'plate', range: 9,
    body: 'Doors here are opened by weight. Each plate drives the door of the <b>same colour</b>.',
    rule: '<b>≥6</b> means the door opens while 6 or more weight rests on the plate. <b>=6</b> means exactly 6. The number in brackets is what it feels right now.',
    foot: 'You count too: stand on it and your own weight adds to the reading.',
  },
  {
    id: 'self', title: 'Your own weight', at: ['1-3'],
    body: 'You have a weight too — the big number at the top left. It changes how you move.',
    rule: '[Q] moves 1 of <i>your</i> weight into the Tare (lighter). [E] takes 1 back out of the Tare into you (heavier).',
    foot: 'Light (1–2): high, floaty jumps. Heavy (5–6): short jumps, but you press plates and break floors. 7 or more: too heavy to jump at all. The Tare never takes your last 1 — at 0 you\'d float away.',
  },
  {
    id: 'vent', title: 'Updrafts', near: 'vent', range: 9,
    body: 'A column of rising air. It carries anything light enough up with it — including you.',
    rule: 'The label says how heavy a thing can be and still be lifted. Too heavy? Press [Q] to lighten yourself.',
  },
  {
    id: 'fragile', title: 'Cracked floors', near: 'fragile', range: 9,
    body: 'Rotten boards and cracked slabs hold only so much.',
    rule: 'Anything weighing <b>more than the number</b> that rests on it breaks it. Weights add up: two things on it count together.',
    foot: 'A hard landing counts for more than standing still.',
  },
  {
    id: 'well', title: 'Heftstones', near: 'well', range: 9,
    body: 'Raw weight dug out of the mountain.',
    rule: 'Steal from them freely: a heftstone is a store of weight to take and carry somewhere else.',
  },
  {
    id: 'glass', title: 'Glass', near: 'glass', range: 6,
    body: 'You can\'t walk through glass, but the Tare works straight through it.',
    rule: 'Aim through the glass at the thing behind it and steal or give as normal.',
  },
  {
    id: 'weightless', title: 'Weightless things', near: (e) => e.type === 'prop' && e.w === 0, range: 9,
    body: 'Take every last bit of a thing\'s weight and it floats.',
    rule: 'At <b>0</b>, things drift up and away. Give them weight again and they fall.',
  },
  {
    id: 'sealed', title: 'Sealed crates', near: (e) => e.type === 'prop' && e.sealed, range: 7,
    body: 'The Consortium locks some of its cargo.',
    rule: 'A sealed crate\'s weight can\'t be stolen or changed. Use it as it is.',
  },
  {
    id: 'warden', title: 'Wardens', near: 'warden', range: 12,
    body: 'Consortium guards. If one sees you in front of him, he charges and shoves you away.',
    rule: 'Steal <b>all</b> of a warden\'s weight and he floats off. Give him enough to weigh <b>9</b> and he\'s too heavy to walk — he just stands there.',
    foot: 'They can\'t see behind them. Approach from the back.',
  },
  {
    id: 'pulley', title: 'Lifts', near: 'pulley', range: 10,
    body: 'Two platforms hanging from one rope, like a see-saw.',
    rule: 'The <b>heavier side sinks</b> and the lighter side rises. To go up, make the other platform heavier than yours — or make your side lighter.',
  },
  {
    id: 'impact', title: 'Falling hits harder', at: ['2-1'],
    body: 'Something falling lands with more force than its weight alone.',
    rule: 'Drop a heavy thing from high up onto a cracked floor and it smashes through, even if it couldn\'t break it just by sitting there.',
  },
  {
    id: 'beam', title: 'Balances', near: 'beam', range: 14,
    body: 'Giant scales. The door they drive opens while the balance hangs <b>level</b>.',
    rule: 'Make both pans weigh the same. If one arm is longer, it needs less: twice as far out needs half the weight.',
    foot: 'The label shows the weight on each pan.',
  },
  {
    id: 'drone', title: 'Leech drones', near: 'drone', range: 12,
    body: 'Flying pests that drain the weight out of your Tare when they touch you.',
    rule: 'A drone weighs 1 and its rotors lift 3. Give one enough weight that its rotors can\'t hold it up, and it drops.',
    foot: 'Their wrecks are worth stealing from.',
  },
  {
    id: 'turret', title: 'Heft cannons', near: 'turret', range: 14,
    body: 'They fire bolts of pure weight.',
    rule: 'Every bolt that hits something makes it <b>1 heavier</b> — including you.',
  },
  {
    id: 'invert', title: 'Upside-down gravity', near: (e) => e.type === 'zone' && e.mode === 'invert', range: 12,
    body: 'Inside the violet columns, down is up.',
    rule: 'Walk in and you fall to the ceiling. Walk out and you fall back down. Heavier things fall up faster.',
  },
  {
    id: 'null', title: 'No gravity', near: (e) => e.type === 'zone' && e.mode === 'null', range: 12,
    body: 'In the pale-blue fields nothing weighs anything.',
    rule: 'Swim with [W] [A] [S] [D]. Things you push keep drifting until they hit something.',
  },
  {
    id: 'pulse', title: 'Pulsing gravity', near: (e) => e.type === 'zone' && e.period, range: 12,
    body: 'Some fields switch on and off on a beat.',
    rule: 'Watch the rhythm: they flicker just before they change. Time your move for when the field is on.',
  },
  {
    id: 'throat', title: 'Intake throats', near: 'throat', range: 14,
    body: 'The Extractor drinks through these.',
    rule: 'Give a throat weight until it is full — its number shows how much it needs. Choked throats stop feeding the machine.',
  },
];

export const GUIDE_BY_ID = Object.fromEntries(GUIDE.map((g) => [g.id, g]));

// Cards that are about something the player can see right now.
export function guideDue(sim, def, seen, glassTiles) {
  const p = sim.player;
  if (!p || !p.alive) return null;
  for (const g of GUIDE) {
    if (seen[g.id]) continue;
    if (g.at && g.at.includes(def.id)) return g;
    if (!g.near) continue;
    if (g.near === 'glass') {
      if (glassTiles && glassTiles.some(([x, y]) => Math.hypot(x - p.x, y - p.y) < g.range)) return g;
      continue;
    }
    for (const e of sim.entities) {
      if (!e.alive) continue;
      const hit = typeof g.near === 'string' ? e.type === g.near : g.near(e, p);
      if (hit && Math.hypot(e.x - p.x, e.y - p.y) < (g.range || 10)) return g;
    }
  }
  return null;
}
