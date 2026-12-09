import { CHAPTERS } from './story.js';
import ch1 from './levels/ch1.js';

const byChapter = [ch1];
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
