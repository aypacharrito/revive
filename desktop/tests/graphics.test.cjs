'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {look,bestCard,readCards,strength,pictureFor,useStrongCard,nameOf}=require('../src/core/graphics.cjs');const dolphin=require('../src/core/dolphin.cjs');
const N=0x10de,A=0x1002,I=0x8086,GB=1024**3;
const line=(at,name,id,memory)=>`HKEY_LOCAL_MACHINE\\SYSTEM\\Class\\{4d36e968}\\${at}\r\n    DriverDesc    REG_SZ    ${name}\r\n    MatchingDeviceId    REG_SZ    ${id}\r\n${memory?`    HardwareInformation.qwMemorySize    REG_QWORD    0x${memory.toString(16)}\r\n`:''}\r\n`;
const LAPTOP=line('0000','Intel(R) UHD Graphics','pci\\ven_8086&dev_a7a8')+line('0001','NVIDIA GeForce RTX 4060 Laptop GPU','PCI\\VEN_10DE&DEV_28A0&SUBSYS_1',8*GB)+line('0002','NVIDIA GeForce RTX 5090','pci\\ven_10de&dev_2b85',32*GB);
test('knows cards of their own from the ones inside a processor',()=>{
  for(const [vendorId,name,memory,want] of [[N,'NVIDIA GeForce RTX 4060',8*GB,3],[N,'NVIDIA GeForce GTX 1650',4*GB,2],[N,'NVIDIA GeForce GT 710',GB,1],[N,'',0,2],[A,'AMD Radeon RX 6600',8*GB,3],[A,'AMD Radeon RX 7900 XTX',24*GB,3],[A,'AMD Radeon(TM) Graphics',8*GB,1],[A,'AMD Radeon 780M Graphics',4*GB,1],[A,'AMD Radeon(TM) RX Vega 10 Graphics',2*GB,1],[I,'Intel(R) Arc(TM) A770 Graphics',16*GB,3],[I,'Intel(R) Arc(TM) Graphics',0,1],[I,'Intel(R) Arc(TM) 140V GPU (16GB)',0,1],[I,'Intel(R) UHD Graphics 620',GB,1],[0x1414,'Microsoft Basic Render Driver',0,0]])assert.equal(strength({vendorId,name,memory}),want,name);
  assert.equal(strength(null),0);
});
test('on a laptop with two cards the strong one counts, and one that was taken out does not',()=>{
  const {card,several}=bestCard([{vendorId:I,deviceId:0xa7a8},{vendorId:N,deviceId:0x28a0},{vendorId:0x1414,deviceId:0x8c}],readCards(LAPTOP));
  assert.equal(card.name,'NVIDIA GeForce RTX 4060 Laptop GPU');assert.equal(card.memory,8*GB);assert.equal(several,true);assert.equal(nameOf(card),'NVIDIA GeForce RTX 4060 Laptop GPU');
  assert.equal(bestCard([{vendorId:I,deviceId:0xa7a8},{vendorId:0x1414,deviceId:0x8c}],readCards(LAPTOP)).several,false);assert.equal(nameOf({vendorId:N,name:''}),'NVIDIA');assert.equal(nameOf(null),'');
  assert.deepEqual(readCards(null),[]);assert.deepEqual(readCards('ERROR: something else'),[]);
});
test('the picture fits the screen and never asks too much of a light card',()=>{
  const strong={vendorId:N,name:'x',memory:8*GB},light={vendorId:I,name:'UHD'};
  assert.deepEqual([720,1080,1440,2160,4320].map(tall=>pictureFor(strong,tall).dolphin.scale),[2,3,3,5,6]);assert.deepEqual([720,1080,2160].map(tall=>pictureFor(light,tall).dolphin.scale),[2,2,2]);
  assert.deepEqual([1080,2160].map(tall=>pictureFor(strong,tall).psp.scale),[4,8]);assert.equal(pictureFor(light,2160).psp.scale,4);
  for(const tall of [0,-1,NaN,undefined])assert.equal(pictureFor(strong,tall).dolphin.scale,3);assert.equal(pictureFor(null,1080).dolphin.scale,1);assert.deepEqual([strong,light,null].map(card=>pictureFor(card,1080).psp.vulkan),[true,false,false]);
});
test('another PC gets its own choice, because nothing is kept',async()=>{
  const pc=(gpuDevice,height,text)=>look({gpuInfo:async()=>({gpuDevice}),height,windows:true,run:async()=>text});
  const game={exe:'g.iso'},args=picture=>dolphin.launchWith('D.exe','h',game,picture).args;
  const big=await pc([{vendorId:N,deviceId:0x28a0}],2160,LAPTOP),small=await pc([{vendorId:I,deviceId:0xa7a8}],1080,LAPTOP);
  assert.ok(args(big).includes('Graphics.Settings.InternalResolution=5'));assert.ok(args(big).includes('Graphics.Settings.ShaderCompilationMode=2'));assert.ok(args(small).includes('Graphics.Settings.InternalResolution=2'));assert.ok(args(small).includes('Graphics.Settings.ShaderCompilationMode=0'));
  const broken=await look({gpuInfo:()=>{throw Error('no');},height:1080,windows:true,run:async()=>null});assert.equal(broken.card,null);assert.equal(broken.dolphin.scale,1);
  const silent=await look({gpuInfo:()=>new Promise(()=>{}),height:1080,windows:false,limit:20});assert.equal(silent.card,null);assert.equal(silent.psp.vulkan,false);
});
test('asks Windows for the strong card once, and never over a choice the person made',async()=>{
  const calls=[],run=answer=>async args=>{calls.push(args);return args[0]==='query'?answer:'';};
  assert.equal(await useStrongCard('C:\\g.exe',{windows:true,run:run('GpuPreference=1;')}),false);assert.equal(calls.length,1);
  assert.equal(await useStrongCard('C:\\g.exe',{windows:true,run:run(null)}),true);assert.deepEqual(calls.at(-1).slice(0,1).concat(calls.at(-1).slice(2)),['add','/v','C:\\g.exe','/t','REG_SZ','/d','GpuPreference=2;','/f']);
  assert.equal(await useStrongCard('C:\\g.exe',{windows:false}),false);
});
