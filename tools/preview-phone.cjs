// In-memory loopback fixture. No cloud client or credentials.
const {randomBytes}=require('node:crypto');
const {createServer}=require('../server/app.cjs');
const {siteStore}=require('../server/community-site.cjs');
const {community}=require('../server/community-routes.cjs');
const {seed}=require('./preview-team.cjs');
function preview(port=18930){
  const number='13800000000',code='482615';
  const phone={key:randomBytes(32),gateway:{
    async send(value){if(value!==number)throw Error('模拟号码不匹配')},
    async verify(value,id,input){return value===number&&input===code}
  }};
  const options=siteStore({origin:'http://127.0.0.1:'+port,ownerGitHub:'2',title:'灰羽档案',filename:':memory:',seed,phone});
  return createServer(options,{authorize:()=>'/#login'},(store,login)=>{
    const {policy}=store.extension.accounts;
    const p=policy.save({...policy.current(),registration:'invite',applications:false});
    const invite=policy.invite(p.revision).code;
    return community(store,login,{branding:options,flags:`data-accounts data-simulated data-demo-invite="${invite}" data-demo-phone="${number}" data-demo-code="${code}"`});
  });
}
if(require.main===module)preview().listen(18930,'127.0.0.1',()=>console.log('http://127.0.0.1:18930/'));
module.exports={preview};
