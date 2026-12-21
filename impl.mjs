import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

// Fastest Phone Normalizer: one pass over the input bytes, answers built
// directly in an output byte buffer. No per-line strings are created.

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir)[0];
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;

let out = new Uint8Array(n + 65536);
let op = 0;
const dig = new Uint8Array(64);
// Byte class for the scan: 1 = noise (space, tab, - . / ( )), else 0.
// One table lookup replaces seven comparisons on every separator byte.
const CLS = new Uint8Array(256);
CLS[32] = CLS[9] = CLS[45] = CLS[46] = CLS[47] = CLS[40] = CLS[41] = 1;

// Calling-code lookup results, set by lookup().
let codeLen = 0; // digits in the calling code, 0 = not in the table
let lenMask = 0; // bit L set when a national number of L digits is allowed
let trunk = 0;   // 1 when the country has trunk prefix 0
let italy = 0;   // 1 for +39, whose national number may begin with 0

// Packed calling-code properties: value = category*4 + trunk*2 + italy,
// where category indexes MASKS (the allowed national-number lengths).
// Two-digit codes live in a 100-character string indexed by the code itself
// ('.' = not in the table, otherwise the character is 65 + value); this
// dispatch is measurably faster than a 33-case switch at 50k lines.
const MASKS = [1024, 1792, 512, 768, 1536, 256, 896, 4032, 3072, 1280];
const TWO = '....................G......K..AKOKI....^KK..SU[UI_.OA..cI...GK..GUO..............SG.S.c...CCS.K.....';

function lookup(start, nd) {
  codeLen = 0;
  const d0 = dig[start] - 48; // dig holds ASCII digit bytes, copied verbatim out
  if (d0 === 1) {
    codeLen = 1; lenMask = 1024; trunk = 0; italy = 0;
    return;
  }
  if (start + 1 >= nd) return;
  const two = d0 * 10 + dig[start + 1] - 48;
  let v = TWO.charCodeAt(two) - 65;
  if (v >= 0) {
    codeLen = 2;
  } else {
    if (start + 2 >= nd) return;
    switch (two * 10 + dig[start + 2] - 48) {
      case 212: case 254: case 380: case 966: v = 10; break;
      case 234: v = 38; break;
      case 351: case 420: v = 8; break;
      case 353: v = 26; break;
      case 852: v = 20; break;
      case 886: case 971: case 972: v = 14; break;
      default: return;
    }
    codeLen = 3;
  }
  lenMask = MASKS[v >> 2];
  trunk = (v >> 1) & 1;
  italy = v & 1;
}

// Is buf[s..e) a well-formed extension tail? Markers: x, ext, ext.,
// extension, # (letters in any case); then blanks, 1-6 digits, blanks, end.
function validTail(s, e) {
  let p;
  const c = buf[s];
  if (c === 35) { // '#'
    p = s + 1;
  } else if ((c | 32) === 120) { // x
    p = s + 1;
  } else if ((c | 32) === 101) { // e... must be ext, ext. or extension
    if (s + 2 >= e) return false;
    if ((buf[s + 1] | 32) !== 120 || (buf[s + 2] | 32) !== 116) return false;
    p = s + 3;
    if (p < e && buf[p] === 46) {
      p++; // ext.
    } else if (p + 6 <= e &&
               (buf[p] | 32) === 101 && (buf[p + 1] | 32) === 110 &&
               (buf[p + 2] | 32) === 115 && (buf[p + 3] | 32) === 105 &&
               (buf[p + 4] | 32) === 111 && (buf[p + 5] | 32) === 110) {
      p += 6; // extension
    }
  } else {
    return false;
  }
  while (p < e && (buf[p] === 32 || buf[p] === 9)) p++;
  let cnt = 0;
  while (p < e && buf[p] >= 48 && buf[p] <= 57) { p++; cnt++; }
  if (cnt < 1 || cnt > 6) return false;
  while (p < e && (buf[p] === 32 || buf[p] === 9)) p++;
  return p === e;
}

function emitInvalid() {
  out[op++] = 73; out[op++] = 78; out[op++] = 86; out[op++] = 65;
  out[op++] = 76; out[op++] = 73; out[op++] = 68; out[op++] = 10;
}

// Steps 3-7 for one line: dig[0..nd) are its digits, plus says a + was seen.
function emit(nd, plus, bad) {
  if (op + 24 > out.length) {
    const bigger = new Uint8Array(out.length * 2);
    bigger.set(out);
    out = bigger;
  }
  if (bad || nd === 0) { emitInvalid(); return; }
  let start = 0;
  if (!plus) {
    if (dig[0] === 48) { // '0'
      if (nd >= 2 && dig[1] === 48) start = 2;
      else if (nd >= 3 && dig[1] === 49 && dig[2] === 49) start = 3;
      else { emitInvalid(); return; }
    } else if (nd === 10 && dig[0] >= 50) { // first digit 2-9
      // North American national number.
      out[op++] = 43; out[op++] = 49;
      for (let k = 0; k < 10; k++) out[op++] = dig[k];
      out[op++] = 10;
      return;
    }
  }
  lookup(start, nd);
  if (codeLen === 0) { emitInvalid(); return; }
  let ns = start + codeLen;
  let nl = nd - ns;
  if (trunk && nl > 0 && dig[ns] === 48) { ns++; nl--; }
  if (nl < 6 || nl > 11 || ((lenMask >> nl) & 1) === 0) { emitInvalid(); return; }
  const first = dig[ns];
  if (first === 48) {
    if (!italy) { emitInvalid(); return; }
  } else if (codeLen === 1 && first < 50) {
    emitInvalid(); return;
  }
  out[op++] = 43;
  const codeEnd = start + codeLen;
  for (let k = start; k < codeEnd; k++) out[op++] = dig[k];
  for (let k = ns; k < nd; k++) out[op++] = dig[k];
  out[op++] = 10;
}

let i = 0;
while (i < n) {
  let nd = 0;
  let plus = 0;
  let bad = 0;
  // Scan one line (steps 1-2), leaving i on its LF or at end of input.
  for (;;) {
    if (i >= n) break;
    const c = buf[i];
    if (c >= 48 && c <= 57) {
      dig[nd++] = c;
      i++;
    } else if (CLS[c] === 1) {
      i++; // noise (far more frequent than the line ending, so tested first)
    } else if (c === 10) {
      break;
    } else if (c === 43) { // '+'
      if (plus || nd > 0) {
        bad = 1;
        while (i < n && buf[i] !== 10) i++;
        break;
      }
      plus = 1;
      i++;
    } else if (c === 13) { // CR of a CR LF line ending
      if (i + 1 < n && buf[i + 1] === 10) { i++; break; }
      bad = 1;
      while (i < n && buf[i] !== 10) i++;
      break;
    } else if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 35) {
      // First letter or #: the rest of the line must be an extension.
      let j = i;
      while (j < n && buf[j] !== 10) j++;
      let e = j;
      if (e > i && buf[e - 1] === 13) e--;
      if (!validTail(i, e)) bad = 1;
      i = j;
      break;
    } else {
      bad = 1;
      while (i < n && buf[i] !== 10) i++;
      break;
    }
  }
  emit(nd, plus, bad);
  i++; // step over the LF (or past the end on a final unterminated line)
}

const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
writeFileSync(outDir + '/' + outName, out.subarray(0, op));
