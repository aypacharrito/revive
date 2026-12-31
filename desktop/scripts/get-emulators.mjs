/** Puts the emulators that come with REVIVE into engines/, so they are packed with it. Run it before building for Windows.
 *  Each file comes from the makers' own server and must match its fingerprint below. Nothing in it is changed. */
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const EMULATORS=[
  {id:'dolphin',name:'Dolphin',version:'2606a',exe:'Dolphin.exe',sha256:'4c58045f9821cb63913f4df08ea86ece3cdda9f9e646154516000fa1547e0c37',url:'https://dl.dolphin-emu.org/releases/2606a/dolphin-2606a-x64.7z',source:'https://github.com/dolphin-emu/dolphin/tree/2606a'},
  {id:'ppsspp',name:'PPSSPP',version:'2.0.2',exe:'PPSSPPWindows64.exe',sha256:'2daea2ef643667d199978168d4a45d15dea50a37d0136a6f5283a68855250b0c',url:'https://github.com/hrydgard/ppsspp/releases/download/v2.0.2/PPSSPP-v2.0.2-Windows-x64.zip',source:'https://github.com/hrydgard/ppsspp/tree/v2.0.2'}
];
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'..');
async function get({id,name,version,exe,sha256,url,source}){
  const target=path.join(root,'engines',id),note=path.join(root,'engines',`${id}.txt`);
  if(fs.existsSync(path.join(target,exe))&&fs.existsSync(note)&&fs.readFileSync(note,'utf8').includes(sha256))return console.log(`${name} ${version} is already here.`);
  const answer=await fetch(url);if(!answer.ok)throw Error(`The server of ${name} answered ${answer.status}`);
  const bytes=Buffer.from(await answer.arrayBuffer()),found=createHash('sha256').update(bytes).digest('hex');
  if(found!==sha256)throw Error(`This is not the expected ${name} file. Its fingerprint is ${found}`);
  const work=fs.mkdtempSync(path.join(root,`.${id}-`)),archive=path.join(work,path.basename(url)),out=path.join(work,'out');
  try{
    fs.writeFileSync(archive,bytes);
    const seven=['C:\\Program Files\\7-Zip\\7z.exe'].find(file=>fs.existsSync(file))||'7z';
    execFileSync(seven,['x','-y',`-o${out}`,archive],{stdio:['ignore','ignore','inherit']});
    const inside=[out,...fs.readdirSync(out).map(entry=>path.join(out,entry))].find(folder=>fs.existsSync(path.join(folder,exe)));
    if(!inside)throw Error(`${exe} is not in the file.`);
    fs.rmSync(target,{recursive:true,force:true});fs.mkdirSync(path.dirname(target),{recursive:true});fs.renameSync(inside,target);
    fs.writeFileSync(note,`${name} ${version}, unchanged, from ${url}\nSHA-256 ${sha256}\nLicence: GPL-2.0-or-later. Source code of this version: ${source}\n`);
    console.log(`${name} ${version} is ready.`);
  }finally{fs.rmSync(work,{recursive:true,force:true});}
}
for(const emulator of EMULATORS)await get(emulator);
