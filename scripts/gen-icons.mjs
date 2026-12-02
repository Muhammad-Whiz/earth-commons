import sharp from 'sharp';
import { writeFileSync } from 'node:fs';
const svg = '/home/z/my-project/public/logo.svg';
const jobs = [
  [192, 'public/icons/icon-192.png'],
  [512, 'public/icons/icon-512.png'],
  [180, 'public/icons/apple-touch-icon.png'],
  [32, 'public/favicon.ico.png'],
];
for (const [size, out] of jobs) {
  await sharp(svg, { density: 400 }).resize(size, size).png().toFile('/home/z/my-project/' + out);
  console.log('wrote', out);
}
