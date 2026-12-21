import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

// Calling-code table: code, shortest national length, longest, trunk-0 flag.
// (Nigeria 234 allows 8 or 10, handled specially below; every other row's
// lengths form a contiguous range.)
const ROWS = [
  1,10,10,0, 20,8,10,1, 27,9,9,1, 30,10,10,0, 31,9,9,1, 32,8,9,1,
  33,9,9,1, 34,9,9,0, 39,6,11,0, 40,9,9,1, 41,9,9,1, 44,9,10,1,
  45,8,8,0, 46,7,9,1, 47,8,8,0, 48,9,9,0, 49,6,11,1, 51,8,9,1,
  52,10,10,0, 55,10,11,1, 56,9,9,0, 60,8,10,1, 61,9,9,1, 64,8,10,1,
  65,8,8,0, 66,8,9,1, 81,9,10,1, 82,8,10,1, 84,9,10,1, 86,10,11,1,
  90,10,10,1, 91,10,10,1, 92,9,10,1, 94,9,9,1, 212,9,9,1, 234,8,10,1,
  254,9,9,1, 351,9,9,0, 353,7,9,1, 380,9,9,1, 420,9,9,0, 852,8,8,0,
  886,8,9,1, 966,9,9,1, 971,8,9,1, 972,8,9,1,
];
const TABLE = new Int16Array(1000);
for (let i = 0; i < ROWS.length; i += 4) {
  TABLE[ROWS[i]] = ROWS[i + 1] | (ROWS[i + 2] << 4) | (ROWS[i + 3] << 8);
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const names = readdirSync(inDir);
let name = names[0];
for (let i = 0; i < names.length; i++) {
  if (names[i].endsWith('.in')) { name = names[i]; break; }
}
const buf = readFileSync(inDir + '/' + name);
const len = buf.length;
let out = Buffer.allocUnsafe(len * 2 + 1024);
const INV = Buffer.from('INVALID\n');
const digits = new Uint8Array(128);
let o = 0;
let pos = 0;

while (pos < len) {
  if (o + 80 > out.length) {
    const bigger = Buffer.allocUnsafe(out.length * 2);
    out.copy(bigger, 0, 0, o);
    out = bigger;
  }

  // Steps 1+2 in one pass over the line: collect the number part's digits,
  // and validate the extension tail if a letter or # starts one.
  let nd = 0;
  let plus = false;
  let bad = false;
  let i = pos;
  while (i < len) {
    const c = buf[i];
    if (c >= 48 && c <= 57) {
      digits[nd++] = c - 48;
      i++;
    } else if (c === 32 || c === 9 || c === 45 || c === 46 || c === 47 || c === 40 || c === 41) {
      i++; // noise: space, tab, hyphen, dot, slash, brackets
    } else if (c === 10) {
      i++;
      break;
    } else if (c === 43) { // +
      if (plus || nd > 0) { bad = true; break; }
      plus = true;
      i++;
    } else if (c === 13 && i + 1 < len && buf[i + 1] === 10) {
      i += 2; // CR LF line ending
      break;
    } else if (c === 35 || (c >= 65 && c <= 90) || (c >= 97 && c <= 122)) {
      // Extension tail: marker, blanks, 1-6 digits, blanks, end of line.
      let p = i;
      const lc = c | 32;
      if (c === 35 || lc === 120) { // # or x
        p++;
      } else if (lc === 101 && p + 2 < len && (buf[p + 1] | 32) === 120 && (buf[p + 2] | 32) === 116) {
        // ext, ext. or extension
        if (p + 8 < len && (buf[p + 3] | 32) === 101 && (buf[p + 4] | 32) === 110 &&
            (buf[p + 5] | 32) === 115 && (buf[p + 6] | 32) === 105 &&
            (buf[p + 7] | 32) === 111 && (buf[p + 8] | 32) === 110) {
          p += 9;
        } else {
          p += 3;
          if (p < len && buf[p] === 46) p++;
        }
      } else {
        bad = true;
        break;
      }
      while (p < len && (buf[p] === 32 || buf[p] === 9)) p++;
      let extDigits = 0;
      while (p < len && buf[p] >= 48 && buf[p] <= 57) { p++; extDigits++; }
      while (p < len && (buf[p] === 32 || buf[p] === 9)) p++;
      if (extDigits < 1 || extDigits > 6 ||
          !(p === len || buf[p] === 10 || (buf[p] === 13 && p + 1 < len && buf[p + 1] === 10))) {
        bad = true;
      }
      i = p;
      break;
    } else {
      bad = true;
      break;
    }
  }
  // Advance past the rest of this line (a bad character or a tail may have
  // stopped the scan early; a clean scan already consumed the LF).
  if (bad || (i > pos && buf[i - 1] !== 10 && i < len)) {
    while (i < len && buf[i] !== 10) i++;
    if (i < len) i++;
  }
  pos = i;
  if (bad || nd === 0) { out.set(INV, o); o += 8; continue; }

  // Step 3: international prefix.
  let start = 0;
  if (!plus) {
    if (nd >= 2 && digits[0] === 0 && digits[1] === 0) {
      start = 2;
    } else if (nd >= 3 && digits[0] === 0 && digits[1] === 1 && digits[2] === 1) {
      start = 3;
    } else if (digits[0] === 0) {
      out.set(INV, o); o += 8; continue;
    } else if (nd === 10 && digits[0] >= 2) {
      // North American national number.
      out[o++] = 43; out[o++] = 49;
      for (let k = 0; k < 10; k++) out[o++] = digits[k] + 48;
      out[o++] = 10;
      continue;
    }
  }

  // Step 4: calling code (1, then 2, then 3 digits; no code prefixes
  // another, and none begins with 0).
  const rem = nd - start;
  let code = 0;
  let clen = 0;
  let info = 0;
  if (rem >= 1 && digits[start] === 1) {
    code = 1; clen = 1; info = TABLE[1];
  } else if (rem >= 2 && digits[start] !== 0 && TABLE[digits[start] * 10 + digits[start + 1]] !== 0) {
    code = digits[start] * 10 + digits[start + 1]; clen = 2; info = TABLE[code];
  } else if (rem >= 3 && digits[start] !== 0) {
    code = digits[start] * 100 + digits[start + 1] * 10 + digits[start + 2];
    clen = 3; info = TABLE[code];
  }
  if (info === 0) { out.set(INV, o); o += 8; continue; }

  // Step 5: drop one trunk 0 where the table gives one.
  let ns = start + clen;
  if ((info & 256) !== 0 && ns < nd && digits[ns] === 0) ns++;

  // Step 6: national number length and leading digit.
  const nlen = nd - ns;
  if (nlen < (info & 15) || nlen > (info >> 4 & 15) || (code === 234 && nlen === 9) ||
      (digits[ns] === 0 && code !== 39) || (code === 1 && digits[ns] < 2)) {
    out.set(INV, o); o += 8; continue;
  }

  // Step 7: answer.
  out[o++] = 43;
  for (let k = start; k < start + clen; k++) out[o++] = digits[k] + 48;
  for (let k = ns; k < nd; k++) out[o++] = digits[k] + 48;
  out[o++] = 10;
}

const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
writeFileSync(outDir + '/' + outName, out.subarray(0, o));
