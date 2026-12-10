// Install into isolated scratch directories with Store aliases removed from PATH.
// No Python command is located or executed. npm runs normal package install scripts.
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const os=require('node:os');
const root=path.resolve(__dirname,'..');
const taskRoot=fs.mkdtempSync(path.join(os.tmpdir(),'naicgo-no-python-'));
const npmCandidates=[process.env.NAICGO_NPM_CLI,path.join(path.dirname(process.execPath),'node_modules','npm','bin','npm-cli.js'),path.join(process.env.ProgramFiles || 'C:/Program Files','nodejs','node_modules','npm','bin','npm-cli.js')].filter(Boolean);
const npm=npmCandidates.find(file=>fs.existsSync(file));
if(!npm)throw Error('npm CLI was not found beside Node.js.');
const environment={...process.env,PYTHON:path.join(taskRoot,'python-is-not-installed')};
const pathKey=Object.keys(environment).find(key=>key.toLowerCase()==='path');
environment[pathKey]=(environment[pathKey]||'').split(path.delimiter).filter(dir=>!/[\\/]WindowsApps(?:[\\/]|$)/i.test(dir)).join(path.delimiter);
for(const name of (process.argv.includes('--client-only')?['client']:['server','client'])){
  const dir=path.join(taskRoot,name);fs.mkdirSync(dir,{recursive:true});
  for(const file of ['package.json','package-lock.json'])fs.copyFileSync(path.join(root,name,file),path.join(dir,file));
  const installed=spawnSync(process.execPath,[npm,'ci','--prefix',dir,'--foreground-scripts'],{env:environment,stdio:'inherit',windowsHide:true,timeout:600000});
  if(installed.error || installed.status!==0)throw Error(name+' clean install failed: '+(installed.error?.code || installed.status));
  if(name==='server'){
    const bcrypt=require(path.join(dir,'node_modules','bcrypt'));
    if(require(path.join(dir,'node_modules','bcrypt','package.json')).name!=='bcryptjs')throw Error('Native password dependency returned.');
    const hash=bcrypt.hashSync('Synthetic install verification',4);
    if(!bcrypt.compareSync('Synthetic install verification',hash))throw Error('Password hashing smoke test failed.');
  }else{
    const esbuild=require(path.join(dir,'node_modules','esbuild'));
    if(!esbuild.transformSync('const nodeOnly = true;').code.includes('nodeOnly'))throw Error('Frontend compiler smoke test failed.');
  }
}
console.log('PASS: requested clean npm ci and password/compiler checks completed with no available Python installation path. Scratch: '+taskRoot);
