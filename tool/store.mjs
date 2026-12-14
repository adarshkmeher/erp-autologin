import { chromium } from 'playwright';
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ channel: 'chromium' });
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(new URL('./store.html', import.meta.url).href);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(image => image.decode()));
  });
  for (const art of await page.locator('article').all()) {
    const name = await art.getAttribute('data-file');
    const { width, height } = await art.boundingBox();
    const file = 'store/' + name + '.png';
    const image = await art.screenshot();
    await sharp(image).resize(width, height).removeAlpha().png().toFile(file);
    const metadata = await sharp(await readFile(file)).metadata();
    assert.equal(metadata.hasAlpha, false);
    assert.deepEqual([metadata.width, metadata.height], [width, height]);
    console.log('Rendered', file, width, height);
  }
} finally {
  await browser.close();
}
