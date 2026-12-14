const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const {PNG} = require('pngjs');
const preview = pathToFileURL(process.env.PGR_MOTION_FILE || path.join(__dirname,'../design','motion-preview.html')).href;

async function test(browser, width, reduced) {
  const mobile = width < 500;
  const page = await browser.newPage({
    viewport: { width, height: 900 }, locale: 'zh-CN',
    hasTouch: mobile, isMobile: mobile, reducedMotion: reduced ? 'reduce' : 'no-preference'
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const root = page.locator('#gray-archive-preview');
  const panel = name => root.locator(`[data-panel="${name}"]`);
  const nav = name => root.locator(`.ga-navigation a[data-view="${name}"]`);
  const toggle = root.locator('button[data-motion]');
  const settle = () => root.evaluate(async el => {
    // Wait for layout, then finish finite animations without waiting for the background loops.
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    await frame();
    for (let i = 0; i < 6; i++) {
      const finite = el.getAnimations({subtree:true}).filter(a => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime));
      if (!finite.length) break;
      await Promise.allSettled(finite.map(a => a.finished));
      await frame();
    }
  });
  async function checkPanel(name) {
    await panel(name).waitFor({state:'visible'});
    await settle();
    const status = await root.evaluate(el => ({
      visible: [...el.querySelectorAll('[data-panel]')].filter(p => p.getClientRects().length && getComputedStyle(p).visibility !== 'hidden' && Number(getComputedStyle(p).opacity) > 0).map(p=>p.dataset.panel),
      width: innerWidth, overflow: document.documentElement.scrollWidth - innerWidth,
      extra: el.scrollWidth - el.clientWidth
    }));
    assert.deepEqual(status.visible, [name]);
    assert.equal(status.width, width, 'unexpected mobile viewport');
    assert(status.overflow <= 1 && status.extra <= 1, `${name} overflow ${JSON.stringify(status)}`);
  }
  async function background(enabled) {
    await settle();
    const layers = await root.evaluate(el => [
      ...el.querySelector('.ga-sky').querySelectorAll('.ga-facet'),
      ...el.querySelector('.ga-contours').querySelectorAll('.ga-contour')
    ].map(node => {
      const css = getComputedStyle(node);
      return [css.animationName, css.animationDuration, css.animationIterationCount, css.animationPlayState];
    }));
    const expected = enabled ? 'running' : 'paused';
    assert.equal(layers.length,20);
    for (const [index, layer] of layers.entries()) {
      const [name, duration] = index < 18 ? ['ga-facet-cycle','6s'] : ['ga-contour-cycle','7s'];
      assert.deepEqual(layer, [name, duration, 'infinite', expected]);
    }
    return [...new Set(layers.map(layer => layer[1]))];
  }
  async function checkBackgroundRange() {
    const values = await root.evaluate(el => {
      const loop = node => node.getAnimations().find(a => a.animationName?.endsWith('-cycle'));
      const facets = [...el.querySelector('.ga-sky').querySelectorAll('.ga-facet')];
      const contours = [...el.querySelector('.ga-contours').querySelectorAll('.ga-contour')];
      const period = loop(contours[0]).effect.getTiming().duration;
      const contourTimes = Array.from({length: 9}, (_, i) => period * i / 8);
      const sample = (node, times) => {
        const a = loop(node);
        const originalTime = a.currentTime;
        const result = times.map(ms => {
          a.currentTime = ms;
          return Number(getComputedStyle(node).opacity);
        });
        a.currentTime = originalTime;
        return result;
      };
      return {
        delays: facets.map(node => loop(node).effect.getTiming().delay),
        endpoints: facets.map(node => {
          const {duration, delay} = loop(node).effect.getTiming();
          return sample(node, [duration + delay, duration * 1.5 + delay]);
        }),
        sides: contours.map(node => sample(node, contourTimes))
      };
    });
    assert.equal(new Set(values.delays).size,18,'each facet should have a distinct phase');
    for (const pair of values.endpoints) assert.deepEqual(pair,[.2,1]);
    const [left,right] = values.sides;
    assert.deepEqual(left.filter((_,i) => i%2 === 0), [.52,.96,.52,.08,.52]);
    assert(left.every((value,i) => Math.abs(value + right[i] - 1.04) < .00001), 'contours should be complementary');
  }
  async function checkArticleBackground() {
    const summary = panel('reading').locator('.ga-code summary');
    await page.evaluate(() => window.scrollTo(0, 125));
    const sample = async () => {
      await settle();
      const geometry = await root.evaluate(el => {
        const m = el.querySelector('.ga-sky svg').getScreenCTM();
        return {height: el.offsetHeight, width: el.clientWidth, matrix: [m.a, m.d, m.e, m.f]};
      });
      assert.equal(geometry.matrix[0], geometry.matrix[1], 'triangles must scale uniformly');
      // Sample the same visible strips, excluding text, the header, and scrollbar.
      const edges = [];
      for (const x of [0, geometry.width - 12]) {
        edges.push(await page.screenshot({clip: {x, y: 10, width: 12, height: 800}}));
      }
      return {...geometry, edges: edges.map(edge => PNG.sync.read(edge).data)};
    };
    const before = await sample();
    for (const expanded of [false,true]) {
      await summary.evaluate(node => node.click());
      const after = await sample();
      assert.equal(before.height === after.height, expanded, 'code fold must resize the article');
      assert.deepEqual(after.matrix, before.matrix, 'folding code changed the triangle coordinates');
      // Edge can redither gradients by a few RGB levels when a tile repaints.
      for (const [side,pixels] of after.edges.entries()) {
        const reference = before.edges[side];
        assert.equal(pixels.length, reference.length);
        assert(pixels.every((c,i) => Math.abs(c - reference[i]) <= 3), 'folding code changed the background');
      }
    }
  }
  try {
    await page.goto(preview);
    await checkPanel('home');
    const durations = await background(!reduced);
    await checkBackgroundRange();
    if (!reduced) {
      await toggle.click();
      await background(false);
      await toggle.click();
      await background(true);
    }
    await nav('archive').click();
    await checkPanel('archive');
    await root.locator('[data-mode="timeline"]').click();
    await root.locator('[data-archive-window]').waitFor({state:'visible'});
    await checkPanel('archive');
    await nav('home').click();
    await checkPanel('home');
    // Capture the same CSS animations on both sides of the page transition.
    const homeLoops = await root.evaluateHandle(el => [
      el.querySelector('.ga-sky .ga-facet'),
      ...el.querySelector('.ga-contours').querySelectorAll('.ga-contour')
    ].map(node => {
      const loop = node.getAnimations().find(a => a.animationName?.endsWith('-cycle'));
      return {node,loop,start:loop.startTime,time:loop.currentTime};
    }));
    await root.locator('.ga-primary').click();
    await checkPanel('reading');
    await background(!reduced);
    const continuous = await homeLoops.evaluate(async items => {
      const entry = items.map(({loop}) => loop.currentTime);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return items.map(({node,loop,start,time},i) => ({
        same:node.isConnected && node.getAnimations().includes(loop) && loop.startTime === start,
        onEntry:entry[i] - time, reading:loop.currentTime - entry[i]
      }));
    });
    await homeLoops.dispose();
    for (const {same,onEntry,reading} of continuous) {
      assert(same,'article navigation restarted the background');
      assert(reduced ? onEntry === 0 && reading === 0 : onEntry > 0 && reading > 0,
        'article background should keep advancing unless motion was reduced');
    }
    // Compare screenshots at a fixed phase so expected ambient changes do not mask geometry errors.
    if (!reduced) await toggle.click();
    await background(false);
    await checkArticleBackground();
    if (!reduced) {
      await toggle.click();
      await background(true);
    }
    for (const selector of ['blockquote', 'a', 'pre', 'strong']) {
      const node = panel('reading').locator(`[data-reading-prose] ${selector}`).first();
      assert(await node.isVisible(), `missing article element ${selector}`);
      if (selector === 'a') {
        await node.focus();
        assert(await node.evaluate(el => el === document.activeElement), 'inline link must be focusable');
      }
    }
    await panel('reading').locator('[data-back]').click();
    await checkPanel('home');
    await root.locator('[data-open-search]').click();
    const dialog = root.locator('dialog');
    await dialog.waitFor({state:'visible'});
    await background(false);
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    await background(!reduced);
    await root.evaluate(el => {
      for (const name of ['archive', 'about', 'home', 'archive', 'tags']) {
        el.querySelector(`.ga-navigation a[data-view="${name}"]`).click();
      }
    });
    await checkPanel('tags');
    await nav('home').click();
    await checkPanel('home');
    if (!reduced) {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await background(false);
    }
    assert.deepEqual(errors, []);
    console.log(`${width}px ${reduced ? 'reduced' : 'normal'} passed`, {durations});
  } finally {
    await page.close();
  }
}
(async () => {
  const browser = await chromium.launch({channel:'msedge', headless:true});
  try {
    for (const width of [1024,390]) {
      for (const reduced of [false,true]) await test(browser,width,reduced);
    }
  } finally { await browser.close(); }
})().catch(e => {console.error(e); process.exitCode = 1;});
