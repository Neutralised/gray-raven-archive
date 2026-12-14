// Run with Node and Playwright on a machine with Edge installed.
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const preview = pathToFileURL(path.join(__dirname,'../design','reading-preview.html')).href;
const host = 'table, th, td {color:#c7d4ff; background:#152538}';

function luminance(rgb) {
  const channels = rgb.match(/[\d.]+/g).map(Number);
  assert.equal(channels[3] ?? 1, 1, `Expected an opaque color, got ${rgb}`);
  const [r,g,b] = channels.slice(0,3).map(v => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126*r + 0.7152*g + 0.0722*b;
}

async function check(cells, label) {
  const colors = await cells.evaluateAll(nodes => nodes.map(node => {
    const style = getComputedStyle(node);
    return [style.webkitTextFillColor || style.color, style.backgroundColor];
  }));
  assert(colors.length, `No cells found for ${label}`);
  const ratios = colors.map(([foreground,background]) => {
    const ink = luminance(foreground), paper = luminance(background);
    assert(paper > ink, `${label} should use darker text than the paper`);
    return (paper + 0.05) / (ink + 0.05);
  });
  const min = Math.min(...ratios);
  console.log(`${label} — ${colors.length} cells, minimum ${min.toFixed(2)}:1`);
  assert(min >= 4.5, `${label} text contrast too low`);
  return colors;
}

(async () => {
  const browser = await chromium.launch({channel:'msedge', headless:true});
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({viewport:{width,height:900}, hasTouch:width < 500});
      await page.goto(preview);
      const body = page.locator('.ga-reader tbody :is(th, td)');
      await body.first().waitFor({state:'visible'});
      for (const theme of ['light','dark']) {
        if (theme === 'dark') {
          await page.emulateMedia({colorScheme:'dark'});
          await page.addStyleTag({content:host});
        }
        const label = `${width}px ${theme} host`;
        await page.mouse.move(0,0);
        await body.first().scrollIntoViewIfNeeded();
        await page.evaluate(() => document.getAnimations().filter(a => a instanceof CSSTransition && a.transitionProperty === 'background-color').forEach(a => a.finish()));
        const normal = await check(body, label);
        if (width > 500) {
          const row = page.locator('.ga-reader tbody tr').first();
          await row.hover();
          await row.evaluate(async el => {
            getComputedStyle(el).backgroundColor;
            await Promise.all(el.getAnimations({subtree:true}).filter(a => a instanceof CSSTransition).map(a => a.finished));
          });
          const hovered = await check(row.locator('th, td'), `${label} hover`);
          assert(hovered.every((pair, i) => pair[1] !== normal[i][1]), 'Hover should change all cell backgrounds in the row');
        }
      }
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => {console.error(error); process.exitCode = 1;});
