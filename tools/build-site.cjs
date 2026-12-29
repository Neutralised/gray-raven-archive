// Integrated navigation preview. The cover gallery is still independently usable.
const fs=require('node:fs');
const path=require('node:path');
const covers=require('./build-covers.cjs');
const local=name=>path.join(__dirname,'../design',name);
const {build}=require('../theme/site-template.cjs');
if(require.main===module){
  fs.writeFileSync(local('cover-preview.html'),covers.build());
  fs.writeFileSync(local('site-preview.html'),build());
  fs.writeFileSync(local('author-preview.html'),require('./build-author.cjs').build());
}
module.exports={build};
