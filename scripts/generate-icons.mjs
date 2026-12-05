import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const source = path.join(root, 'public', 'brand', 'icon.svg');
const out = path.join(root, 'public', 'brand');
await mkdir(out, { recursive: true });

await sharp(source).resize(192, 192).png().toFile(path.join(out, 'icon-192.png'));
await sharp(source).resize(512, 512).png().toFile(path.join(out, 'icon-512.png'));

const maskable = await sharp(source)
  .resize(410, 410)
  .extend({ top: 51, bottom: 51, left: 51, right: 51, background: { r: 47, g: 128, b: 255, alpha: 1 } })
  .png()
  .toBuffer();
await sharp(maskable).toFile(path.join(out, 'icon-maskable-512.png'));

console.log('Iconos generados: icon-192.png, icon-512.png, icon-maskable-512.png');
