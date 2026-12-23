// Every single-code-point RGI emoji (with FE0F where it needs it).
const rgi = /^\p{RGI_Emoji}$/v;
const out = [];
const ranges = [[0x00a9, 0x00ae], [0x2000, 0x2bff], [0x3000, 0x33ff], [0x1f000, 0x1faff]];
for (const [a, b] of ranges) {
  for (let cp = a; cp <= b; cp++) {
    if (cp >= 0x1f3fb && cp <= 0x1f3ff) continue; // skin tone swatches
    if (cp >= 0x1f9b0 && cp <= 0x1f9b3) continue; // hair components
    const s = String.fromCodePoint(cp);
    if (rgi.test(s)) out.push(s);
    else if (rgi.test(s + '\uFE0F')) out.push(s + '\uFE0F');
  }
}
console.log(JSON.stringify(out));
