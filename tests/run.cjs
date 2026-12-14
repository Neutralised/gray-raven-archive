const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const suites=fs.readdirSync(__dirname).filter(file=>/^test-.*\.cjs$/.test(file)).sort();
for(const suite of suites){
  console.log(`\n${suite}`);
  execFileSync(process.execPath,[path.join(__dirname,suite)],{stdio:'inherit'});
}
console.log(`Completed ${suites.length} suites.`);
