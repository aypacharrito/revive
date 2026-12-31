'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
test('going back lands five seconds earlier, again goes further, and never past the start',async()=>{
  const {createMoments}=await import('../player/moments.mjs');const moments=createMoments();assert.equal(moments.back(),null);assert.equal(moments.any,false);moments.add(null);assert.equal(moments.any,false);
  for(let i=1;i<=12;i++)moments.add(`s${i}`);assert.equal(moments.back(),'s8');assert.equal(moments.back(),'s3');moments.add('new');assert.equal(moments.back(),'s1');assert.equal(moments.back(),null);
  for(let i=0;i<500;i++)moments.add(i);let count=0;while(moments.back()!==null)count++;assert.equal(count,12);moments.add(1);moments.clear();assert.equal(moments.any,false);
});
