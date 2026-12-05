const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
function files(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(dir,e.name)):e.name.endsWith('.js')?[path.join(dir,e.name)]:[]);}
let count=0;
for(const file of files(path.resolve(__dirname,'../src'))){const r=spawnSync(process.execPath,['--check',file],{encoding:'utf8',windowsHide:true});if(r.status!==0){process.stderr.write(r.stderr);process.exitCode=1;}count++;}
console.log(`Checked ${count} backend JavaScript files.`);
