import fs from 'fs';

const file = 'src/app/page.tsx';
const lines = fs.readFileSync(file, 'utf8').split('\n');
const idx = lines.findIndex((l) => l.includes('// Intersection crosswalks + signals'));

if (idx === -1) {
  console.error('Could not find intersection marker');
  process.exit(1);
}

// Check if the preceding non-empty line ends with ',' instead of '}' or ';'
let prev = idx - 1;
while (prev >= 0 && lines[prev].trim() === '') prev--;
if (prev >= 0 && lines[prev].trim().endsWith(',')) {
  lines[prev] = lines[prev].replace(/,\s*$/, '\n            }');
}

fs.writeFileSync(file, lines.join('\n'));
console.log('Repaired line', prev + 1);
