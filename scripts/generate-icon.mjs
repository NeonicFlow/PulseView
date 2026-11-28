import sharp from 'sharp';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const SIZES = [16, 24, 32, 48, 64, 128, 256];

/**
 * Собрать Windows-совместимый .ico:
 * - размеры < 256 кодируются как 32-bit BGRA DIB с корректной AND-маской (совместимо с NSIS и Explorer)
 * - 256x256 кодируется как PNG-фрейм (стандарт Windows Vista+/10/11)
 */
async function buildValidIco(logoSvg) {
  const entries = [];

  for (const size of SIZES) {
    if (size === 256) {
      const png = await sharp(logoSvg).resize(size, size).png().toBuffer();
      entries.push({ size, data: png });
      continue;
    }

    const { data: rgba } = await sharp(logoSvg)
      .resize(size, size)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const headerSize = 40;
    const xorSize = size * size * 4;
    const andRowStride = Math.ceil(size / 32) * 4;
    const andSize = andRowStride * size;
    const dib = Buffer.alloc(headerSize + xorSize + andSize, 0);

    // BITMAPINFOHEADER
    dib.writeUInt32LE(headerSize, 0);
    dib.writeInt32LE(size, 4);
    dib.writeInt32LE(size * 2, 8); // XOR + AND
    dib.writeUInt16LE(1, 12); // planes
    dib.writeUInt16LE(32, 14); // bpp
    dib.writeUInt32LE(0, 16); // BI_RGB
    dib.writeUInt32LE(xorSize + andSize, 20);

    // Пиксели в ICO DIB хранятся снизу вверх в формате BGRA
    for (let y = 0; y < size; y++) {
      const srcY = size - 1 - y;
      for (let x = 0; x < size; x++) {
        const srcOff = (srcY * size + x) * 4;
        const dstOff = headerSize + (y * size + x) * 4;
        const r = rgba[srcOff];
        const g = rgba[srcOff + 1];
        const b = rgba[srcOff + 2];
        const a = rgba[srcOff + 3];
        dib[dstOff] = b;
        dib[dstOff + 1] = g;
        dib[dstOff + 2] = r;
        dib[dstOff + 3] = a;

        // 1-bpp AND mask (1 = прозрачный)
        if (a < 128) {
          const andOff = headerSize + xorSize + y * andRowStride + (x >> 3);
          dib[andOff] |= 0x80 >> (x & 7);
        }
      }
    }

    entries.push({ size, data: dib });
  }

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = ICO
  header.writeUInt16LE(entries.length, 4);

  const dir = Buffer.alloc(entries.length * 16);
  let offset = 6 + dir.length;

  entries.forEach((entry, idx) => {
    const o = idx * 16;
    dir[o] = entry.size >= 256 ? 0 : entry.size;
    dir[o + 1] = entry.size >= 256 ? 0 : entry.size;
    dir[o + 2] = 0;
    dir[o + 3] = 0;
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(entry.data.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += entry.data.length;
  });

  return Buffer.concat([header, dir, ...entries.map((e) => e.data)]);
}

async function main() {
  await fs.mkdir(path.join(ROOT_DIR, 'build'), { recursive: true });
  await fs.mkdir(path.join(ROOT_DIR, 'assets', 'tray'), { recursive: true });

  const logoSvg = await fs.readFile(path.join(ROOT_DIR, 'assets', 'logo.svg'));

  const png256 = await sharp(logoSvg).resize(256, 256).png().toBuffer();
  await fs.writeFile(path.join(ROOT_DIR, 'build', 'icon.png'), png256);
  await fs.writeFile(path.join(ROOT_DIR, 'assets', 'tray', 'app-icon.png'), png256);

  const icoBuffer = await buildValidIco(logoSvg);
  await fs.writeFile(path.join(ROOT_DIR, 'build', 'icon.ico'), icoBuffer);
  await fs.writeFile(path.join(ROOT_DIR, 'assets', 'tray', 'app-icon.ico'), icoBuffer);
  console.log(`Generated valid Windows ICO (${icoBuffer.length} bytes)`);

  const traySvg = await fs.readFile(path.join(ROOT_DIR, 'assets', 'tray', 'tray-icon.svg'));
  const tray16 = await sharp(traySvg).resize(16, 16).png().toBuffer();
  const tray32 = await sharp(traySvg).resize(32, 32).png().toBuffer();
  await fs.writeFile(path.join(ROOT_DIR, 'assets', 'tray', 'tray-icon.png'), tray16);
  await fs.writeFile(path.join(ROOT_DIR, 'assets', 'tray', 'tray-icon@2x.png'), tray32);
  console.log('Generated tray icons');
}

main().catch(console.error);
