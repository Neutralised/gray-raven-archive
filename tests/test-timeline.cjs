const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const html = process.env.PGR_TIMELINE_FILE || path.join(__dirname,'../design','timeline-window-proposal.html');
const dest = process.env.PGR_SCREENSHOT_DIR || path.join(__dirname,'../docs/screenshots');
(async () => {
  const browser = await chromium.launch({channel:'msedge',headless:true});
  try {
    for (const width of [1440,1024,736,390,320]) {
      const mobile=width<500;
      const page=await browser.newPage({viewport:{width,height:width===1440?875:820},locale:'zh-CN',isMobile:mobile,hasTouch:mobile,reducedMotion:mobile?'reduce':'no-preference'});
      page.setDefaultTimeout(4000);
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      await page.goto(pathToFileURL(html).href);
      const root=page.locator('#gray-archive-preview');
      const nav=name=>root.locator(`.ga-navigation [data-view="${name}"]`);
      const mode=name=>root.locator(`[data-mode="${name}"]`);
      const left=el=>el.evaluate(node=>node.scrollLeft);
      const capture=async label=>{
        await page.mouse.move(0,0);
        await page.evaluate(async()=>{window.scrollTo(0,0);await document.fonts.ready;await Promise.all(Array.from(document.images,img=>img.decode()))});
        // Stable scrollbar gutters reserve layout space on desktop browsers.
        const geom=await root.evaluate(el=>[document.body.clientWidth,document.documentElement.scrollWidth,el.scrollWidth]);
        assert.deepEqual(geom,[geom[0],geom[0],geom[0]],label+' overflow');
        if(!process.env.PGR_SCREENSHOT_DIR&&!process.argv.includes('--screenshots'))return;
        const suffix=width===1440?'':`-${width}`;
        const output=label==='archive' && width===1440?'archive-scattered':label;
        if(label==='archive-list' && width===1440) await page.screenshot({path:path.join(dest,'timeline-archive.png')});
        if(width===1440||label!=='archive-list') await page.screenshot({path:path.join(dest,`timeline-${output}${suffix}.png`),fullPage:true});
      };
      const verify=async (name,count)=>{
        const viewport=root.locator(`[data-${name}-window]`);
        const links=viewport.locator('.ga-card');
        assert.equal(await links.count(),count);
        assert.equal(await viewport.locator('.ga-trace').count(),count-1);
        const mismatches=await viewport.evaluate(v=>{
          const box=(el,selector)=>el.querySelector(selector).getBoundingClientRect();
          const cells=[...v.querySelectorAll('.ga-entry')];
          return cells.slice(0,-1).map((el,i)=>{
            const a=box(el,'img'),b=box(cells[i+1],'img'),t=box(el,'.ga-trace');
            const ay=a.top+a.height/2,by=b.top+b.height/2;
            return {i,dx:Math.max(Math.abs(t.left-a.right),Math.abs(t.right-b.left)),dy:Math.max(Math.abs(t.top-Math.min(ay,by)),Math.abs(t.bottom-Math.max(ay,by))),span:b.left-a.right,rise:Math.abs(ay-by)};
          }).filter(r=>r.dx>2||r.dy>2||r.span<15||r.rise<3);
        });
        assert.deepEqual(mismatches,[],name+' route error');
        await viewport.hover();
        await page.mouse.wheel(0,260);
        await page.waitForTimeout(400);
        assert(await left(viewport)>0,name+' wheel');
        await links.first().focus();
        await page.keyboard.press('Home');
        await page.waitForFunction(el=>el.scrollLeft===0,await viewport.elementHandle(),{timeout:3000});
        assert.equal(await left(viewport),0);
        assert(await viewport.evaluate(v=>!v.dispatchEvent(new WheelEvent('wheel',{deltaY:-95,cancelable:true})))===false,'start should release page');
        await page.keyboard.press('ArrowRight');
        assert(await links.nth(1).evaluate(el=>el===document.activeElement));
        await page.keyboard.press('End');
        await page.waitForFunction(el=>Math.abs(el.scrollLeft+el.clientWidth-el.scrollWidth)<2,await viewport.elementHandle(),{timeout:3000});
        assert(await viewport.evaluate(el=>Math.abs(el.scrollLeft+el.clientWidth-el.scrollWidth)<2),'End');
        assert(await viewport.evaluate(v=>v.dispatchEvent(new WheelEvent('wheel',{deltaY:90,cancelable:true}))),'end should release page');
        assert(await viewport.evaluate(v=>v.dispatchEvent(new WheelEvent('wheel',{deltaY:-90,ctrlKey:true,cancelable:true}))),'zoom should pass through');
        const last=await left(viewport);
        await links.last().click();
        assert.equal(await root.locator('#ga-reading-title').innerText(),'开始搭建个人档案');
        await root.locator('[data-back]').click();
        assert(await viewport.isVisible());
        assert(Math.abs(last-await left(viewport))<2,'restore timeline after reading');
        await page.keyboard.press('ArrowLeft');
        await page.waitForTimeout(380);
        assert(await links.nth(count-2).evaluate(el=>el===document.activeElement));
        await page.keyboard.press('Home');
        await page.waitForFunction(el=>el.scrollLeft===0,await viewport.elementHandle(),{timeout:3000});
        assert.equal(await left(viewport),0);
      };
      await capture('home');
      await verify('home',16);
      await nav('archive').click();
      assert.equal(await mode('list').getAttribute('aria-pressed'),'true');
      assert.equal(await root.locator('[data-archive-list] .ga-archive-row').count(),17);
      await capture('archive-list');
      await mode('timeline').click();
      await capture('archive');
      assert.equal(await mode('timeline').getAttribute('aria-pressed'),'true');
      await verify('archive',17);
      await root.locator('[data-archive-route] [data-step="1"]').click();
      await page.waitForTimeout(390);
      const offset=await left(root.locator('[data-archive-window]'));
      assert(offset>0);
      await mode('list').click();
      assert(await root.locator('[data-archive-list]').isVisible());
      await mode('timeline').click();
      assert.equal(await left(root.locator('[data-archive-window]')),offset);
      await nav('tags').click();
      await root.locator('[data-filter="设计手记"]').click();
      assert.equal(await root.locator('[data-tag-list] a').count(),3);
      await root.locator('[data-open-search]').click();
      await root.locator('input').fill('在窄屏下');
      assert.equal(await root.locator('[data-search-results] a').count(),1);
      await root.locator('[data-search-results] a').click();
      await root.locator('.ga-search-dialog').waitFor({state:'hidden'});
      assert.equal(await root.locator('#ga-reading-title').innerText(),'在窄屏下整理导航');
      assert.deepEqual(errors,[]);
      console.log(width,'passed: images, geometry, wheel, keyboard, boundaries, reading, modes, tags, search');
      await page.close();
    }
  } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
