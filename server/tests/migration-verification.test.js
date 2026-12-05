const {test}=require('node:test');
const assert=require('node:assert/strict');
const {digest,normalize,keyOf}=require('../src/shared/utils/migration-verification');

test('migration comparison retains large IDs and exact monetary decimals without Number rounding',()=>{
  const columns=[{name:'id',numeric:true},{name:'amount',numeric:true}];
  const source=[{id:'18446744073709551614',amount:'99999999.1234'}];
  assert.equal(digest(source,columns),digest([{id:'18446744073709551614',amount:'099999999.123400'}],columns));
  assert.notEqual(digest(source,columns),digest([{id:'18446744073709551615',amount:'99999999.1234'}],columns));
  assert.notEqual(digest(source,columns),digest([{id:'18446744073709551614',amount:'99999999.1235'}],columns));
  assert.equal(keyOf(source[0],{primaryKeys:['id'],columns}),'["18446744073709551614"]');
});
test('JSON key order and timestamp precision normalize while report text and row values remain exact',()=>{
  const columns=[{name:'payload',json:true},{name:'created_at',temporal:true},{name:'description'}];
  const source=[{payload:'{"b":2,"a":1}',created_at:'2026-12-04 10:30:00',description:'Reported at 10:30:00.000'}];
  const target=[{payload:'{"a":1,"b":2}',created_at:'2026-12-04 10:30:00.000',description:'Reported at 10:30:00.000'}];
  assert.equal(digest(source,columns),digest(target,columns));
  target[0].description='Reported at 10:30:00';assert.notEqual(digest(source,columns),digest(target,columns));
  assert.equal(normalize('00.0000',{numeric:true}),'0');
});
