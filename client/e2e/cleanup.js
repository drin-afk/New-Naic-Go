import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
export default async function cleanup(){
  const port=Number(process.env.NAICGO_E2E_API_PORT||5299);
  if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid E2E cleanup port');
  const file=path.resolve('../docs/remediation/evidence',port===5299?'e2e-current.json':`e2e-current-${port}.json`);
  if(!fs.existsSync(file))return;
  const record=JSON.parse(fs.readFileSync(file,'utf8'));
  if(record.cleaned)return;
  if(!/^naicgo_api_test_[a-f0-9]{16}$/.test(record.name))throw Error('Unsafe E2E cleanup target');
  const env=require('../../server/src/config/env'),{createConnection}=require('../../server/src/config/postgres');
  if(record.name===env.db.name)throw Error('Refusing to clean installed database');
  const conn=await createConnection({database:'postgres'});
  let fixture;
  try{
    const [exists]=await conn.query('SELECT datname FROM pg_database WHERE datname=?',[record.name]);
    if(!exists.length){record.cleaned=true;fs.writeFileSync(file,JSON.stringify(record,null,2));return;}
    fixture=await createConnection({database:record.name});
    const [accounts]=await fixture.query("SELECT username FROM users WHERE username='e2e_admin' AND full_name='Synthetic admin' AND role='admin'");
    if(accounts.length!==1)throw Error('E2E fixture identity does not match');
    await fixture.end();
    await conn.query(`DROP DATABASE "${record.name}" WITH (FORCE)`);record.cleaned=true;
    fs.writeFileSync(file,JSON.stringify(record,null,2));
  }finally{await fixture?.end();await conn.end();}
}
