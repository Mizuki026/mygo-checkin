import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const size of [192, 512]) {
    const data = await page.evaluate((size) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const context = canvas.getContext('2d');
      context.scale(size / 192, size / 192);
      context.fillStyle = '#29352d';
      context.fillRect(0, 0, 192, 192);
      context.strokeStyle = '#f5c261';
      context.lineWidth = 11;
      context.lineCap = 'round';
      for (const [x, y1, y2] of [
        [48, 80, 112],
        [72, 56, 136],
        [96, 40, 152],
        [120, 64, 128],
        [144, 84, 108],
      ]) {
        context.beginPath();
        context.moveTo(x, y1);
        context.lineTo(x, y2);
        context.stroke();
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }, size);
    await writeFile(`public/icon-${size}.png`, Buffer.from(data, 'base64'));
  }
} finally {
  await browser.close();
}
