/** Puts Dolphin, the GameCube and Wii emulator, into engines/dolphin so it is packed with REVIVE. Run it before building for Windows.
 *  The file comes from Dolphin's own server and must match the fingerprint below. It is not changed in any way. */
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const VERSION='2606a',SHA256='4c58045f9821cb63913f4df08ea86ece3cdda9f9e646154516000fa1547e0c37',URL_=`https://dl.dolphin-emu.org/releases/${VERSION}/dolphin-${VERSION}-x64.7z`;
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'..'),target=path.join(root,'engines','dolphin'),note=path.join(root,'engines','dolphin.txt');
if(fs.existsSync(path.join(target,'Dolphin.exe'))&&fs.existsSync(note)&&fs.readFileSync(note,'utf8').includes(SHA256)){console.log(`Dolphin ${VERSION} is already here.`);process.exit(0);}
const answer=await fetch(URL_);if(!answer.ok)throw Error(`Dolphin's server answered ${answer.status}`);
const bytes=Buffer.from(await answer.arrayBuffer()),found=createHash('sha256').update(bytes).digest('hex');
if(found!==SHA256)throw Error(`This is not the expected Dolphin file. Its fingerprint is ${found}`);
const work=fs.mkdtempSync(path.join(root,'.dolphin-')),archive=path.join(work,'dolphin.7z');
try{
  fs.writeFileSync(archive,bytes);
  const seven=['C:\\Program Files\\7-Zip\\7z.exe'].find(file=>fs.existsSync(file))||'7z';
  execFileSync(seven,['x','-y',`-o${path.join(work,'out')}`,archive],{stdio:['ignore','ignore','inherit']});
  const inside=fs.existsSync(path.join(work,'out','Dolphin.exe'))?path.join(work,'out'):fs.readdirSync(path.join(work,'out')).map(name=>path.join(work,'out',name)).find(folder=>fs.existsSync(path.join(folder,'Dolphin.exe')));
  if(!inside)throw Error('Dolphin.exe is not in the file.');
  fs.rmSync(target,{recursive:true,force:true});fs.mkdirSync(path.dirname(target),{recursive:true});fs.renameSync(inside,target);
  fs.writeFileSync(note,`Dolphin ${VERSION}, unchanged, from ${URL_}\nSHA-256 ${SHA256}\nLicence: GPL-2.0-or-later. Source code of this version: https://github.com/dolphin-emu/dolphin/tree/${VERSION}\n`);
  console.log(`Dolphin ${VERSION} is ready.`);
}finally{fs.rmSync(work,{recursive:true,force:true});}
