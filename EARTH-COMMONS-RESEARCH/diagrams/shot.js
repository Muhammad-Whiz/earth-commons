// Diagram screenshot helper — renders an HTML diagram file to PNG at 2x for print embedding.
// Usage: node shot.js input.html output.png [width]
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const [,, input, output, widthArg] = process.argv;
  const width = parseInt(widthArg || '1300', 10);
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width, height: 900 },
    deviceScaleFactor: 2,
  });
  await page.goto('file://' + path.resolve(input), { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  const el = await page.$('.canvas');
  if (el) {
    await el.screenshot({ path: output });
  } else {
    await page.screenshot({ path: output, fullPage: true });
  }
  await browser.close();
  console.log('saved', output);
})();
