const fs=require('node:fs');
const path=require('node:path');
const {build,js}=require('../theme/covers-template.cjs');
if (require.main === module) fs.writeFileSync(path.join(__dirname,'../design','cover-preview.html'),build());
module.exports = {build,js};
