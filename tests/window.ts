// What the reader does with the boards, given to the page by a test: no screen asks for it yet.
import { exchange } from '../src/koofr';
import { allBoards, keepDrawing, picturesHere, restore, safetyCopy } from '../src/store';

Object.assign(window, { exchange, allBoards, keepDrawing, restore, safetyCopy, picturesHere });
