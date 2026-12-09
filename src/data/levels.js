import { CHAPTERS } from './story.js';
import ch1 from './levels/ch1.js';
import ch2 from './levels/ch2.js';
import ch3 from './levels/ch3.js';
import ch4 from './levels/ch4.js';
import ch5 from './levels/ch5.js';

const byChapter = [ch1, ch2, ch3, ch4, ch5];
export const LEVELS = [];
byChapter.forEach((list, i) => {
  for (const l of list) {
    l.chapter = i + 1;
    if (l.capacity == null) l.capacity = CHAPTERS[i].capacity;
    if (!l.theme) l.theme = CHAPTERS[i].theme;
    LEVELS.push(l);
  }
});
export function levelIndex(id) { return LEVELS.findIndex((l) => l.id === id); }
