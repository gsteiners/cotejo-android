// What the reader does with the boards, given to the page by a test, which does it without the screen.
import { exchange } from '../src/koofr';
import { allBoards, keepDrawing, picturesHere, restore, safetyCopy } from '../src/store';
import { invented } from './invented';

Object.assign(window, { exchange, allBoards, keepDrawing, restore, safetyCopy, picturesHere, invented });
