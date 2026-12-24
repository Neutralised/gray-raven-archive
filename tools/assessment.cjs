// Run locally on the host. No phone numbers, account IDs, IP addresses or message contents in output.
const {DatabaseSync}=require('node:sqlite');
const {deployment}=require('../server/community-site.cjs');
const {retention}=require('../server/audit.cjs');
function report(options){
  const db=new DatabaseSync(options.filename,{readOnly:true});
  try{
    db.exec('BEGIN');
    const row=(sql,...values)=>db.prepare(sql).get(...values);
    const hasPhones=!!row("SELECT 1 FROM sqlite_master WHERE type='table' AND name='verified_phones'");
    const business=row(`SELECT (SELECT COUNT(*) FROM articles) AS articles,
      (SELECT COUNT(*) FROM accounts) AS accounts,(SELECT COUNT(*) FROM comments) AS comments,
      (SELECT COUNT(*) FROM reports WHERE resolved IS NULL) AS pendingReports,
      (SELECT COUNT(*) FROM moderation_evidence) AS moderationEvidence`);
    const audit=row(`SELECT COUNT(*) AS events,MIN(at) AS firstEvent,
      COUNT(*) FILTER(WHERE operation='account.bind-phone-code' AND status=200) AS bindRequestsAccepted,
      COUNT(*) FILTER(WHERE operation='account.bind-phone' AND status=200) AS completedBindings
      FROM security_events`);
    if(audit.firstEvent!==null)audit.firstEvent=new Date(audit.firstEvent).toISOString();
    return {checkedAt:new Date().toISOString(),ownerOnly:options.ownerOnly,phoneConfigured:!!options.phone,
      verifiedAccounts:hasPhones?row('SELECT COUNT(*) AS n FROM verified_phones').n:0,
      retentionDays:retention/86400000,...business,...audit};
  }finally{db.close()}
}
if(require.main===module){
  try{console.log(JSON.stringify(report(deployment(process.env)),null,2))}
  catch{console.error('无法生成汇总，请核对站点配置与数据库。');process.exitCode=1}
}
module.exports={report};
