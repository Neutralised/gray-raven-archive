// Long article coverage, deterministic section geometry and phase after remount.
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const url = pathToFileURL(path.join(__dirname,'../design','reading-preview.html')).href;
async function check(browser, width) {
  const page = await browser.newPage({viewport:{width, height:870}, hasTouch:width<500});
  try {
    const errors=[];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);
    const sample = async () => {
      await page.waitForFunction(() => {
        const nearby=[...document.querySelectorAll('.ga-scene')].filter(slot => {
          const r=slot.getBoundingClientRect();
          return r.top < innerHeight && r.bottom > 0;
        });
        return nearby.length && nearby.every(slot => slot.querySelector('.ga-contour') &&
          slot.querySelector('.ga-facet').getAnimations()[0]?.startTime != null);
      }, null, {timeout:5000});
      const state=await page.evaluate(() => {
        const root = document.getElementById('gray-archive-preview');
        const first = root.querySelector('.ga-facet').getAnimations()[0];
        const slots = [...root.querySelectorAll('.ga-scene')];
        const visible = slots.filter(slot => {
          const r=slot.getBoundingClientRect();
          return r.top < innerHeight && r.bottom > 0;
        });
        return {
          height:root.clientHeight, total:slots.length, mounted:slots.filter(s=>s.firstChild).length,
          till: slots.at(-1).offsetTop + slots.at(-1).offsetHeight,
          frames:visible.map(slot => {
            const svg=slot.querySelector('svg');
            const {a,d}=svg.getCTM();
            const parts=[...slot.querySelectorAll('.ga-facet,.ga-contour')];
            return {
              section:slot.dataset.section, top:slot.offsetTop, size:[a,d,svg.clientHeight,svg.clientWidth],
              shape:parts.map(n => n.getAttribute('transform')), crop:getComputedStyle(parts.at(-1),'::before').backgroundPosition,
              states:parts.map(n=>n.getAnimations()[0].playState),
              drift:Math.max(...parts.map(n=>Math.abs(n.getAnimations()[0].currentTime-first.currentTime))),
              opacity:parts.map(n=>getComputedStyle(n).opacity)
            };
          })
        };
      });
      assert(state.till>=state.height, 'artwork must reach the footer');
      for (const {size,states,drift} of state.frames) {
        assert.equal(size[0],size[1]);
        assert.equal(states.length,20);
        assert(states.every(value=>value==='running'));
        assert(drift<100, 'phase drift ' + drift);
      }
      return state;
    };
    const geometry = state => state.frames.map(({section,top,size,shape,crop})=>({section,top,size,shape,crop}));
    await page.locator('#ga-offset').evaluate(n=>n.scrollIntoView());
    const middle=await sample();
    await page.waitForTimeout(360);
    const next=await sample();
    assert.notDeepEqual(next.frames[0].opacity.slice(0,18),middle.frames[0].opacity.slice(0,18));
    assert.notDeepEqual(next.frames[0].opacity.slice(-2),middle.frames[0].opacity.slice(-2));
    for (const closed of [true,false]) {
      await page.locator('.ga-code summary').first().evaluate(n=>n.click());
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      const folded=await sample();
      assert.equal(folded.height<middle.height,closed);
      assert.deepEqual(geometry(folded),geometry(middle));
    }
    // Stress the windowing with a tall article, then return to the original section.
    await page.evaluate(()=>{
      const spacer = document.createElement('div');
      spacer.id='test-extra-height'; spacer.style.height='65000px';
      document.querySelector('[data-reading-prose]').append(spacer);
      scrollTo(0,document.documentElement.scrollHeight);
    });
    await page.waitForFunction(()=>document.querySelectorAll('.ga-scene').length>50);
    const end=await sample();
    assert(end.mounted<=6,`expected a bounded number of nearby sections, got ${end.mounted}`);
    await page.evaluate(()=>{
      document.getElementById('test-extra-height').remove();
      document.getElementById('ga-offset').scrollIntoView();
    });
    await page.waitForFunction(total=>document.querySelectorAll('.ga-scene').length===total,middle.total);
    const back=await sample();
    assert.deepEqual(geometry(back),geometry(middle));
    assert.deepEqual(errors,[]);
    console.log(`${width}px: ${middle.total+1} sections, ${end.mounted} of ${end.total} extra sections mounted on extended article`);
  } finally {await page.close();}
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try { for (const width of [1440,1024,390,320]) await check(browser,width); }
  finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
