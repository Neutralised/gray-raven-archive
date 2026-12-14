const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const preview = pathToFileURL(process.env.PGR_READER_FILE || path.join(__dirname,'../design','reading-preview.html')).href;

async function check(browser, width, reduced) {
  const mobile = width < 500;
  const page = await browser.newPage({viewport:{width,height:900}, locale:'zh-CN',
    isMobile:mobile, hasTouch:mobile, reducedMotion:reduced ? 'reduce' : 'no-preference'});
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const find = selector => page.locator(selector);
  const reader = find('.ga-reader');
  const heading = find('#ga-reading-title');
  const toggle = find('[data-contents-toggle]');
  const jumpLink = find('#ga-contents a[href="#ga-content"]');
  const back = find('[data-back]');
  const progress = () => find('[data-percentage]').evaluate(el => parseInt(el.textContent, 10));
  const nextFrame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const checkWidth = async () => {
    const overflow = await page.evaluate(() => {
      const paper = document.querySelector('.ga-reader .ga-reading-surface');
      const root = document.querySelector('#gray-archive-preview');
      return Math.max(...[document.documentElement,root,paper].filter(Boolean).map(n => n.scrollWidth - n.clientWidth));
    });
    assert(overflow <= 1, `${width}px has ${overflow}px of horizontal overflow`);
  };
  async function waitForJump(selector) {
    // At the end of the article a target may be visible but unable to align at the top.
    await page.waitForFunction(sel => {
      const rect = document.querySelector(sel).getBoundingClientRect();
      const doc = document.scrollingElement;
      const bottom = doc.scrollHeight - doc.scrollTop - doc.clientHeight < 2;
      return rect.top >= 0 && (rect.top < 95 || (bottom && rect.bottom <= innerHeight));
    }, selector);
    await nextFrame();
  }
  async function clickInView(link) {
    await link.evaluate(node => node.scrollIntoView({block:'center',behavior:'instant'}));
    await nextFrame();
    await link.click();
  }
  async function followNeighbour() {
    const older = find('.ga-neighbours .ga-prev');
    const title = await older.locator('b').textContent();
    await older.click();
    assert.equal(await heading.textContent(),title);
    assert(await reader.isVisible());
  }
  try {
    // Intercept writes so the test verifies the exact payload without touching the system clipboard.
    await page.addInitScript(() => Object.defineProperty(navigator,'clipboard',{
      value:{writeText:async text => { window.copiedSource = text; }}
    }));
    await page.goto(preview);
    await reader.waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('.ga-plate img')].map(img => img.decode()));
    });
    await nextFrame();
    await checkWidth();
    assert.equal(await page.evaluate(() => innerWidth),width);
    assert.equal(await find('#gray-archive-preview[data-still]').count(), Number(reduced));
    const loops = await page.evaluate(async () => {
      const nodes = [
        ...document.querySelector('.ga-sky').querySelectorAll('.ga-facet'),
        ...document.querySelector('.ga-contours').querySelectorAll('.ga-contour')
      ];
      const animations = nodes.map(node => node.getAnimations().find(a => a.animationName?.endsWith('-cycle')));
      const times = animations.map(a => a.currentTime);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return nodes.map((node,i) => {
        const css = getComputedStyle(node);
        return [node.matches('.ga-facet'),css.animationDuration,css.animationPlayState,animations[i].currentTime - times[i]];
      });
    });
    assert.equal(loops.length,20);
    for (const [facet, duration, state, elapsed] of loops) {
      assert.equal(duration,facet ? '6s' : '7s');
      assert.equal(state,reduced ? 'paused' : 'running');
      assert(reduced ? elapsed === 0 : elapsed > 0,'unexpected motion on first opening a long article');
    }
    assert.equal(await find('.ga-chapter').count(),6);
    // These samples require the real KaTeX faces, including Size1 for the outer parentheses.
    const math = await reader.evaluate(el => {
      const block = el.querySelector('.ga-equation');
      const inline = [...el.querySelectorAll('p .katex')];
      return {
        loaded: [...document.fonts].filter(font => font.status === 'loaded').map(font => font.family),
        visible: el.querySelectorAll('.katex-html').length,
        source: el.querySelectorAll('.katex-mathml annotation[encoding="application/x-tex"]').length,
        overflow: block.scrollWidth - block.clientWidth,
        lines: inline.map(item => item.querySelector('.katex-html').getClientRects().length),
      };
    });
    for (const font of ['KaTeX_Main', 'KaTeX_Math', 'KaTeX_Size1']) assert(math.loaded.includes(font), font);
    assert.equal(math.visible,4);
    assert.equal(math.source,math.visible);
    assert.equal(math.overflow,0);
    assert.deepEqual(math.lines,[1,1,1]);
    const start = await progress();
    const compact = width < 870;
    assert.equal(await toggle.isVisible(),compact);
    if (compact) {
      await toggle.click();
      await jumpLink.waitFor();
      await page.keyboard.press('Escape');
      assert.equal(await toggle.getAttribute('aria-expanded'),'false');
      await toggle.click();
    } else {
      assert.equal(await find('.ga-index').evaluate(el => getComputedStyle(el).position),'sticky');
    }
    await jumpLink.click();
    await waitForJump('#ga-content');
    assert.equal(await find('#ga-contents .ga-index-item[data-current] [href="#ga-content"]').count(),1);
    assert((await progress()) > start, 'jump did not advance progress');
    if (compact) assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    const pinned = await (compact ? toggle : find('.ga-index')).boundingBox();
    assert(pinned && pinned.y >= -1 && pinned.y < 150,'contents lost its position while scrolling');

    if (width === 1024 || width === 390) {
      const code = find('.ga-listing').first();
      const rect = () => find('.ga-sky svg').first().evaluate(svg => {
        const m = svg.getCTM();
        return [m.a,m.d,m.e,m.f,svg.clientHeight,svg.clientWidth];
      });
      const initial = await rect();
      const height = await reader.evaluate(el => el.offsetHeight);
      await clickInView(code.locator('summary'));
      assert(await code.locator('pre').isHidden());
      assert((await reader.evaluate(el => el.offsetHeight)) < height);
      assert.deepEqual(await rect(),initial);
      await code.locator('summary').click();
      await code.locator('pre').waitFor();
      assert.equal(await reader.evaluate(el => el.offsetHeight),height);
      assert.deepEqual(await rect(),initial);
      const expected = await find('#ga-entry-layers').evaluate(t => t.content.querySelector('pre').textContent);
      await code.locator('.ga-copy').click();
      assert.equal(await page.evaluate(() => window.copiedSource),expected);
      await clickInView(find('[data-enlarge]').first());
      const dialog = find('.ga-lightbox');
      await dialog.waitFor();
      const image = dialog.locator('img');
      await image.evaluate(img => img.decode());
      const fit = (await image.boundingBox()).width;
      await dialog.locator('[data-zoom=in]').click();
      assert((await image.boundingBox()).width > fit);
      await dialog.locator('[data-zoom=reset]').click();
      assert.equal((await image.boundingBox()).width,fit);
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      await clickInView(find('#ga-ref-1'));
      await waitForJump('#ga-note-1');
      await find('#ga-note-1 a').click();
      await waitForJump('#ga-ref-1');
      assert(await find('#ga-ref-1').evaluate(el => document.activeElement === el));
    }
    await page.evaluate(() => window.scrollTo({top:document.body.scrollHeight,behavior:'instant'}));
    await page.waitForFunction(() => document.querySelector('[data-percentage]').textContent === '100%');
    await checkWidth();
    await followNeighbour();
    await back.click();
    const rail = find('[data-home-window]');
    await rail.waitFor();
    await rail.evaluate(async el => { await Promise.allSettled(el.closest(".ga-home").getAnimations({subtree:true}).filter(a => Number.isFinite(a.effect.getComputedTiming().endTime)).map(a => a.finished)); });
    const card = rail.locator('.ga-card').nth(5);
    await card.evaluate(el => el.scrollIntoView({block:'center',inline:'center',behavior:'instant'}));
    await nextFrame();
    const offset = () => rail.evaluate(el => [el.scrollLeft,window.scrollY]);
    const original = await offset();
    assert(original[0] > 0,'expected a shifted timeline');
    await card.click({position:{x:30,y:60}});
    await reader.waitFor();
    await followNeighbour();
    await back.click();
    await rail.waitFor();
    await nextFrame();
    const restored = await offset();
    assert(restored.every((v,i) => Math.abs(v-original[i]) < 2),`scroll changed from ${original} to ${restored}`);
    assert(await card.evaluate(node => document.activeElement === node),'return lost the original card focus');
    assert.deepEqual(errors,[]);
    console.log(`${width}px ${reduced ? 'reduced' : 'normal'} reader passed`);
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({channel:'msedge',headless:true});
  try {
    for (const width of [1440,1024,736,390,320]) {
      await check(browser,width,false);
      if (width === 1024 || width === 390) await check(browser,width,true);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
