// Bulk IBAN checksum validator, built for least CPU time.
//
// One pass over the raw input bytes. The first four non-space characters
// (the head) are folded into a small number first; the body characters are
// then run through a 256-entry byte table (digit -> 0..9, letter -> 10..35,
// space -> skip, anything else -> invalid) while the mod-97 remainder is
// only reduced when it passes 1e12, so the hot loop is a table read, a
// multiply-add and one predictable branch per byte. At end of line the
// remainder is combined with the head value (body followed by head is the
// ISO 13616 rearrangement) and checked against 1 mod 97. A line whose
// answer is already decided - fewer than two leading ASCII letters, a bad
// character, a letter in the check digits, or a 35th character - is skipped
// straight to its newline without touching the checksum. Answers are
// written as bytes into one preallocated buffer; no per-line strings.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
let name = '';
for (const f of readdirSync(inDir)) if (f.endsWith('.in')) { name = f; break; }
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;

// Byte classes: -1 space (skip), -2 invalid, 0..9 digit, 10..35 letter
// (both cases map to the same value, which is the upper-casing step).
const T = new Int8Array(256).fill(-2);
T[32] = -1;
for (let b = 48; b < 58; b++) T[b] = b - 48;
for (let b = 65; b < 91; b++) T[b] = b - 55;
for (let b = 97; b < 123; b++) T[b] = b - 87;

let out = Buffer.allocUnsafe(n > 1024 ? n : 1024);
let p = 0;
let i = 0;

while (i < n) {
  if (p + 11 > out.length) {
    const bigger = Buffer.allocUnsafe(out.length * 2);
    out.copy(bigger, 0, 0, p);
    out = bigger;
  }
  let c0 = 88; // 'X'
  let c1 = 88;
  let head = 0; // head characters consumed so far (0..4)
  let headRem = 0; // head as a number: letter letter digit digit
  let rem = 0; // body remainder accumulator
  let cnt = 0; // non-space characters in this line
  let decided = 0; // 1 = XX INVALID, 2 = CC INVALID, 0 = still live
  let eol = false; // the newline ending this line is already consumed

  while (head < 4) {
    if (i >= n) { decided = cnt < 2 ? 1 : 2; eol = true; break; }
    let b = buf[i++];
    if (b === 10) { decided = cnt < 2 ? 1 : 2; eol = true; break; }
    if (b === 32) continue;
    if (b >= 97 && b <= 122) b -= 32;
    cnt++;
    if (head < 2) {
      if (b < 65 || b > 90) { decided = 1; break; }
      if (head === 0) c0 = b; else c1 = b;
      headRem = headRem * 100 + (b - 55);
    } else {
      if (b < 48 || b > 57) { decided = 2; break; }
      headRem = headRem * 10 + (b - 48);
    }
    head++;
  }

  if (decided === 0) {
    while (i < n) {
      const b = buf[i++];
      if (b === 10) break;
      const v = T[b];
      if (v === -1) continue;
      if (v === -2 || cnt > 33) { decided = 2; break; }
      cnt++;
      rem = v > 9 ? rem * 100 + v : rem * 10 + v;
      if (rem > 1e12) rem %= 97;
    }
    if (decided === 0) {
      // Length 15..34 is already enforced above (cnt > 33 decided invalid,
      // cnt >= 15 checked here); the rearranged number is body then head,
      // and the head is six decimal digits wide.
      let valid = false;
      if (cnt >= 15) valid = ((rem % 97) * 1000000 + headRem) % 97 === 1;
      out[p++] = c0; out[p++] = c1; out[p++] = 32;
      if (valid) {
        out[p++] = 86; out[p++] = 65; out[p++] = 76; out[p++] = 73; out[p++] = 68;
      } else {
        out[p++] = 73; out[p++] = 78; out[p++] = 86; out[p++] = 65;
        out[p++] = 76; out[p++] = 73; out[p++] = 68;
      }
      out[p++] = 10;
      continue;
    }
  }

  // Decided early: skip whatever is left of the line.
  if (!eol) {
    while (i < n && buf[i] !== 10) i++;
    if (i < n) i++;
  }
  if (decided === 1) { c0 = 88; c1 = 88; }
  out[p++] = c0; out[p++] = c1; out[p++] = 32;
  out[p++] = 73; out[p++] = 78; out[p++] = 86; out[p++] = 65;
  out[p++] = 76; out[p++] = 73; out[p++] = 68; out[p++] = 10;
}
writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', out.subarray(0, p));
