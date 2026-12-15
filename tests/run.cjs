const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const review=process.argv.includes('--review');
const suites=fs.readdirSync(__dirname).filter(file=>/^test-.*\.cjs$/.test(file)).sort();
const failures=[];
for(const suite of suites){
  console.log(`\n${suite}`);
  const args=[path.join(__dirname,suite)];
  if(review && suite==='test-mobile.cjs')args.push('--screenshots');
  const result=spawnSync(process.execPath,args,{stdio:'inherit'});
  if(result.error)console.error(result.error);
  if(result.status!==0)failures.push(suite);
}
console.log(`Completed ${suites.length} suites.`);
if(failures.length){
  console.error('Failed suites',failures.join(', '));
  process.exitCode=1;
}
