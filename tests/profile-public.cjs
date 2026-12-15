const {buildPublic}=require('../theme/render.cjs');
const {seed}=require('../tools/preview-team.cjs');
const count=1000;
const inputs=Array.from({length:count},(_,i)=>({...seed[1+i%5],id:'bench-'+i,title:'档案 '+i}));
const start=performance.now();
const site=buildPublic(inputs);
const total=[...site.values()].reduce((sum,file)=>sum+Buffer.byteLength(file),0);
console.log(JSON.stringify({count,ms:Math.round(performance.now()-start),home:Buffer.byteLength(site.get('index.html')),
  metadata:Buffer.byteLength(site.get('catalog.js')),index:Buffer.byteLength(site.get('search.json')),bytes:total}));
