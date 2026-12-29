const {check}=require('./store.cjs');
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function publicIdentity({title,icp,contact,police}={}){
  const brand=title?escape(title):'灰域档案';
  check(!icp||/^[\u4e00-\u9fff]ICP备\d{6,12}号(?:-\d+)?$/.test(icp),'请核对 GRAY_ICP 网站备案号',400);
  check(!contact||/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(contact),'请核对 GRAY_PUBLIC_EMAIL',400);
  check(!police||/^[\u4e00-\u9fff]+公网安备 ?\d{14}号$/.test(police),'请核对 GRAY_POLICE 网站公安备案号',400);
  const external='target="_blank" rel="noopener noreferrer"';
  const links=[icp&&`<a href="https://beian.miit.gov.cn/" ${external}>${icp}</a>`,
    police&&`<a href="https://beian.mps.gov.cn/#/query/webSearch?code=${police.match(/\d+/)[0]}" ${external}><img src="/account/community/police.png" width="18" height="20" alt="">${police}</a>`].filter(Boolean).join('');
  const footer=links||contact?`<div class="gu-filing">${links}${contact?`<button type="button" data-notice="${contact}" aria-haspopup="dialog">使用与隐私说明</button><a href="mailto:${contact}">联系与举报</a>`:''}</div>`:'';
  return {brand,footer,links};
}
module.exports={publicIdentity};
