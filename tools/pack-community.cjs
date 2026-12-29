const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trimEnd();
function pack(){
  const commit=git('rev-parse','HEAD');
  const patterns=git('show',commit+':.dockerignore').split(/\r?\n/).filter(s=>s&&!s.startsWith('#'));
  if(patterns.shift()!=='**')throw Error('Expected a closed Docker build context');
  const files=git('ls-tree','-r','--name-only',commit).split('\n').filter(file=>{
    if(['Dockerfile','compose.yaml','.dockerignore'].includes(file))return true;
    if(!/^(server|design|tools|theme)\/[\w./-]+$/.test(file)||/(^|\/)(\.|node_modules\/)|\.sqlite/.test(file))return false;
    return patterns.reduce((include,rule)=>path.posix.matchesGlob(file,rule.replace(/^!/,''))?rule.startsWith('!'):include,false);
  });
  for(const name of ['server/community-site.cjs','tools/deploy-community.cjs','design/reading-preview.html','server/package-lock.json',
    'server/public-cards.cjs','design/extensions/card.js','design/extensions/card.css','design/extensions/static-card.js',
    'theme/author-template.cjs','theme/site-template.cjs','theme/covers-template.cjs','theme/http-assets.cjs','theme/migration.cjs']){
    if(!files.includes(name))throw Error('Missing '+name);
  }
  const folder=path.join(root,'.gray','releases');fs.mkdirSync(folder,{recursive:true});
  const target=path.join(folder,'gray-'+commit.slice(0,12)+'.tar.gz');
  git('archive','--format=tar.gz','--output='+target,commit,'--',...files);
  const hash=require('node:crypto').createHash('sha256').update(fs.readFileSync(target)).digest('hex');
  fs.writeFileSync(target+'.sha256',hash+'  '+path.basename(target)+'\n');
  console.log(target,files.length,'files',fs.statSync(target).size,'bytes');
}
if(require.main===module)pack();
