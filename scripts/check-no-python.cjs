// Enforce the development contract without probing or invoking Python aliases.
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const skip=new Set(['node_modules','.git','.tools','dist','build','backups','test-results','playwright-report']);
const problems=[];
function scan(dir){
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
    if(skip.has(entry.name)||entry.isSymbolicLink())continue;
    const file=path.join(dir,entry.name);
    if(entry.isDirectory())scan(file);
    else if(/\.py[wc]?$|^requirements.*\.txt$|^pyproject\.toml$|^Pipfile(?:\.lock)?$/i.test(entry.name))problems.push(path.relative(root,file));
  }
}
scan(root);
for(const name of ['server','client']){
  const manifest=JSON.parse(fs.readFileSync(path.join(root,name,'package.json'),'utf8'));
  for(const [script,command] of Object.entries(manifest.scripts||{}))if(/(?:^|[\s;&|])(?:python(?:\d(?:\.\d+)?)?|py|pip\d*)\b|node-gyp/.test(command))problems.push(name+' script '+script);
  const lock=JSON.parse(fs.readFileSync(path.join(root,name,'package-lock.json'),'utf8'));
  for(const [key,pkg] of Object.entries(lock.packages||{})){
    if(/(?:^|\/)(?:node-gyp|node-gyp-build|node-pre-gyp|prebuild-install)(?:\/|$)/.test(key))problems.push(name+' native build dependency '+key);
    if(pkg.gypfile)problems.push(name+' gyp package '+key);
  }
}
if(problems.length){console.error(problems.join('\n'));process.exitCode=1;}
else console.log('PASS: no Python sources, runtime requirements, npm script invocations, or native compilation fallbacks in application dependency locks.');
