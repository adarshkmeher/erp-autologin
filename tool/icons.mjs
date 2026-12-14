import { copyFile } from 'node:fs/promises';
import sharp from 'sharp';

for (const size of [16, 32, 48, 128]) {
  await sharp('icons/brand.svg', { density: 256 }).resize(size).png().toFile(`icons/icon${size}.png`);
}
await copyFile('icons/icon128.png', 'store/store-icon-128.png');
await copyFile('icons/icon32.png', 'site/favicon.png');
await copyFile('icons/icon128.png', 'site/logo.png');
await sharp('site/assets/campus.webp').resize(720).webp({ quality: 91 }).toFile('icons/campus.webp');
