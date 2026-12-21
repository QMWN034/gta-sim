import fs from 'fs';

const file = 'src/app/page.tsx';
const lines = fs.readFileSync(file, 'utf8').split('\n');
const markerIdx = lines.findIndex((l) => l.includes('// Intersection crosswalks + signals'));
if (markerIdx === -1) throw new Error('Marker not found');

// Count unmatched '{' vs '}' and '(' vs ')' up to markerIdx
let braces = 0;
let parens = 0;
for (let i = 0; i < markerIdx; i++) {
  for (const ch of lines[i]) {
    if (ch === '{') braces++;
    else if (ch === '}') braces--;
    else if (ch === '(') parens++;
    else if (ch === ')') parens--;
  }
}

console.log('Before marker:', { braces, parens });

// Inspect the 12 lines before markerIdx so you can see where the block ended
for (let i = Math.max(0, markerIdx - 12); i < markerIdx; i++) {
  console.log(`${i + 1}: ${lines[i]}`);
}
