// Thin entry: Node strips types from main.ts at every start, and that cost
// grows with the file, so the program itself lives in impl.mjs.
import './impl.mjs';
