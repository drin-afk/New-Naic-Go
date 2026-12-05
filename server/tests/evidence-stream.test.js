process.env.NODE_ENV='test';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'naicgo-evidence-stream-'));
process.env.UPLOAD_DIR=directory;
const {test,after}=require('node:test'),assert=require('node:assert/strict');
const express=require('express'),request=require('supertest');
const evidence=require('../src/shared/utils/evidence');
const db=require('../src/config/db');
after(async()=>{await db.pool.end();fs.rmdirSync(directory);});
test('a private evidence file disappearing before open produces a controlled response',async()=>{
  const file=path.join(directory,'synthetic.pdf');fs.writeFileSync(file,'Synthetic test only');
  const app=express();app.get('/evidence',(_req,res)=>{
    evidence.send(res,{stored_name:'synthetic.pdf',original_name:'synthetic.pdf',mime_type:'application/pdf'});
    fs.unlinkSync(file);
  });
  const response=await request(app).get('/evidence');
  assert.equal(response.status,404);assert.match(response.body.message,/unavailable/);
});
