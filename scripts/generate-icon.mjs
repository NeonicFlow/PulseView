import sharp from 'sharp';
import toIco from 'to-ico';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const SIZES = [16, 24, 32, 48, 64, 128, 256];

async function main() {
  // Ensure output directories exist
  await fs.mkdir(path.join(ROOT_DIR, 'build'), { recursive: true });
  await fs.mkdir(path.join(ROOT_DIR, 'assets', 'tray'), { recursive: true });

  // Read main logo SVG
  const logoSvg = await fs.readFile(path.join(ROOT_DIR, 'assets', 'logo.svg'));

  // Generate PNGs at all sizes
  const pngBuffers = [];
  for (const size of SIZES) {
    const png = await sharp(logoSvg).resize(size, size).png().toBuffer();
    pngBuffers.push(png);
    console.log(`Generated ${size}x${size} PNG`);
  }

  // Save 256px as build/icon.png and assets/tray/app-icon.png
  await fs.writeFile(path.join(ROOT_DIR, 'build', 'icon.png'), pngBuffers[SIZES.indexOf(256)]);
  await fs.writeFile(path.join(ROOT_DIR, 'assets', 'tray', 'app-icon.png'), pngBuffers[SIZES.indexOf(256)]);

  // Generate .ico from all sizes
  const icoBuffer = await toIco(pngBuffers);
  await fs.writeFile(path.join(ROOT_DIR, 'build', 'icon.ico'), icoBuffer);
  await fs.writeFile(path.join(ROOT_DIR, 'assets', 'tray', 'app-icon.ico'), icoBuffer);
  console.log('Generated build/icon.ico & assets/tray/app-icon.ico');

  // Generate tray icons
  const traySvg = await fs.readFile(path.join(ROOT_DIR, 'assets', 'tray', 'tray-icon.svg'));
  const tray16 = await sharp(traySvg).resize(16, 16).png().toBuffer();
  const tray32 = await sharp(traySvg).resize(32, 32).png().toBuffer();
  await fs.writeFile(path.join(ROOT_DIR, 'assets', 'tray', 'tray-icon.png'), tray16);
  await fs.writeFile(path.join(ROOT_DIR, 'assets', 'tray', 'tray-icon@2x.png'), tray32);
  console.log('Generated tray icons');

  console.log('\nAll icons generated successfully!');
}

main().catch(console.error);
