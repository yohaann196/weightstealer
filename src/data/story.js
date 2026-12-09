// Chapters. Their story is told in the cutscenes (src/data/cutscenes.js);
// `goal` and `recap` restate it plainly for the pause menu.
export const CHAPTERS = [
  {
    n: 1, title: 'Lowfall', theme: 'lowfall', music: 'lowfall', capacity: 6,
    goal: 'Escape Lowfall with the Tare.',
    recap: 'A company called the Ballast Consortium pumps the weight out of the world and sells it. The lighter everything gets, the more of it floats away. Wren, a thief, has just stolen the Consortium\'s most precious tool: the <b>Tare</b>, a glove that moves weight from one thing to another. Tamsin, the engineer who built it, is guiding Wren out of Lowfall by radio.',
  },
  {
    n: 2, title: 'Ashgrave Quarry', theme: 'quarry', music: 'quarry', capacity: 10,
    goal: 'Follow the stolen weight back to where it is mined.',
    recap: 'Wren is out of Lowfall. Tamsin\'s plan: follow the stolen weight back to the machine that takes it, and break that machine. The trail starts at Ashgrave Quarry, where the Consortium has drained a whole mountain until it weighs no more than bread. Tamsin meets Wren here and upgrades the Tare to hold 10.',
  },
  {
    n: 3, title: 'The Mills of Meridian', theme: 'mills', music: 'mills', capacity: 12,
    goal: 'Tip the Great Balance and jam the Consortium\'s scales.',
    recap: 'From the quarry, barges carry the stolen weight downriver to the Mills of Meridian, where giant scales weigh it out for the Consortium. Tip the biggest of them, the Great Balance, and the whole system stumbles. Tamsin raises the Tare to 12 — and mentions a "Heart" she won\'t explain.',
  },
  {
    n: 4, title: 'The Unmoored Heights', theme: 'heights', music: 'heights', capacity: 20,
    goal: 'Find the Heart of the mountain and steal it.',
    recap: 'The Great Balance fell. In return, the Consortium cut the chains holding the upper city down, and it is drifting into the sky, where gravity comes and goes. Somewhere up there is the <b>Heart</b> of the mountain: the last thing in the world that still weighs what it should. Chairman Kell keeps it. Wren means to take it.',
  },
  {
    n: 5, title: 'The Extraction Spire', theme: 'spire', music: 'spire', capacity: 40,
    goal: 'Climb the Spire and overload the Extractor with the Heart.',
    recap: 'Wren carries the Heart\'s thirty weight in the Tare. Ahead is the Extraction Spire, the machine that pulls weight out of the world, and Chairman Kell, who runs it. The plan: feed the Extractor the Heart — more than it can hold — so that everything it ever took falls back where it belongs.',
  },
];

// Who's who, for the pause menu. `from` is the chapter they first appear in.
export const CAST = [
  { name: 'Wren', from: 1, about: 'You. A thief, and a good one.' },
  { name: 'Tamsin Voss', from: 1, about: 'The engineer who built the Tare for the Consortium, then turned against them. Talks to you by radio.' },
  { name: 'The Ballast Consortium', from: 1, about: 'The company that drains weight from the world and sells it. Its guards are the wardens.' },
  { name: 'Chairman Ordo Kell', from: 4, about: 'Head of the Consortium. He keeps the Heart of the mountain in his Spire.' },
];
