'use strict';
/** Game Boy, Game Boy Color, Game Boy Advance and NES play inside REVIVE. GameCube, Wii and PSP games play with emulators that come with it. Other consoles use an emulator installed on this PC. REVIVE never ships console files. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { readGame } = require('./roms.cjs');
const { discKind, DISC_ENDINGS } = require('./discs.cjs');
const ENGINES = Object.freeze({
  builtin:{label:'Built into REVIVE',url:'https://mgba.io/',description:'Nothing to install.',builtin:true},
  retroarch:{label:'RetroArch', url:'https://www.retroarch.com/', description:'Install the matching Libretro core in RetroArch first.'},
  duckstation:{label:'DuckStation',url:'https://www.duckstation.org/',description:'PS1 emulator; firmware may be required.'},
  pcsx2:{label:'PCSX2',url:'https://pcsx2.net/',description:'PS2 emulator; provide legitimately obtained BIOS separately.'},
  rpcs3:{label:'RPCS3',url:'https://rpcs3.net/',description:'PS3 emulator; import a compatible EBOOT.BIN from your own game. Compatibility varies.'},
  xemu:{label:'xemu',url:'https://xemu.app/',description:'Original Xbox; independently configure legally obtained system files.'},
  dolphin:{label:'Dolphin',url:'https://dolphin-emu.org/',description:'GameCube / Wii emulator.'},
  ppsspp:{label:'PPSSPP',url:'https://www.ppsspp.org/',description:'PSP emulator.'}
});
const SYSTEMS = Object.freeze({
  gb:{label:'Game Boy',engine:'builtin',ext:['gb','zip']},
  gbc:{label:'Game Boy Color',engine:'builtin',ext:['gbc','zip']},
  gba:{label:'Game Boy Advance',engine:'builtin',ext:['gba','zip']},
  nes:{label:'NES',engine:'builtin',ext:['nes','zip']},
  snes:{label:'Super Nintendo',engine:'retroarch',ext:['sfc','smc']},
  genesis:{label:'Sega Genesis',engine:'retroarch',ext:['md','gen','bin']},
  n64:{label:'Nintendo 64',engine:'retroarch',ext:['n64','z64','v64']},
  ps1:{label:'PlayStation 1',engine:'duckstation',ext:['cue','chd','iso','pbp','m3u']},
  ps2:{label:'PlayStation 2',engine:'pcsx2',ext:['iso','chd','cso','gz']},
  ps3:{label:'PlayStation 3',engine:'rpcs3',ext:['bin'],basename:'EBOOT.BIN'},
  xbox:{label:'Original Xbox',engine:'xemu',ext:['iso']},
  gamecube:{label:'GameCube',engine:'dolphin',ext:['iso','rvz','gcm','gcz','wia']},
  wii:{label:'Nintendo Wii',engine:'dolphin',ext:['iso','rvz','wbfs','wia']},
  psp:{label:'PSP',engine:'ppsspp',ext:['iso','cso','pbp','chd']}
});
function assertPlatform(platform){if(!Object.hasOwn(SYSTEMS,platform))throw Error('Unsupported console system.');return SYSTEMS[platform];}
function validateContent(file,platform){
  const system=assertPlatform(platform);
  if(typeof file!=='string'||!file.trim())throw Error('Select a game file.');
  if(!system.ext.includes(path.extname(file).slice(1).toLowerCase()))throw Error(`Unsupported ${system.label} game format. Accepted: ${system.ext.join(', ')}`);
  if(system.basename&&path.basename(file).toUpperCase()!==system.basename)throw Error(`Select ${system.basename} for ${system.label}.`);
  const real=fs.realpathSync(file);
  if(!fs.statSync(real).isFile())throw Error('The game path must be a regular file.');
  return real;
}
/** The console a file belongs to, when its ending belongs to only one. Discs are shared by several, so those are chosen by hand. */
function platformOf(file){
  const ext=path.extname(file).slice(1).toLowerCase();
  if(ext==='zip')return readGame(file).kind;
  // GameCube, Wii and PSP games say what they are inside the file.
  if(DISC_ENDINGS.has(ext)){const disc=discKind(file);if(disc)return disc;if(ext==='cso'&&fs.existsSync(file))return 'ps2';}
  const hits=Object.entries(SYSTEMS).filter(([,system])=>system.ext.includes(ext)&&!system.basename);
  if(SYSTEMS.ps3.ext.includes(ext))return null;
  return hits.length===1?hits[0][0]:null;
}
const CONSOLE_ENDINGS=Object.freeze([...new Set(Object.values(SYSTEMS).flatMap(system=>system.ext))].filter(ext=>ext==='zip'||DISC_ENDINGS.has(ext)||platformOf(`game.${ext}`)));
function importConsoleGame(file,platform,games){
  // Any of the built-in buttons takes any built-in game.
  if(SYSTEMS[platform]?.engine==='builtin'&&typeof file==='string'){const own=platformOf(file);if(SYSTEMS[own]?.engine==='builtin')platform=own;}
  else if(typeof file==='string'&&DISC_ENDINGS.has(path.extname(file).slice(1).toLowerCase())){
    const disc=discKind(file);if(disc)platform=disc;
    else if(SYSTEMS[platform]?.engine==='dolphin'&&fs.existsSync(file))throw Error('This file is damaged or is not a GameCube or Wii game.');
    else if(SYSTEMS[platform]?.engine==='ppsspp'&&fs.existsSync(file))throw Error('This file is damaged or is not a PSP game.');
  }
  const real=validateContent(file,platform);
  // The file itself says which console it is for, whatever its name or the button pressed.
  if(SYSTEMS[platform].engine==='builtin')platform=readGame(real).kind;
  const system=SYSTEMS[platform];
  const found=games.find(g=>g.kind==='emulated'&&g.platform===platform&&g.exe.toLowerCase()===real.toLowerCase());
  if(found)return {game:found,games,existed:true};
  const name=system.basename?path.basename(path.dirname(real)):path.basename(real,path.extname(real)).replace(/\.nkit$/i,'').replace(/[_-]/g,' ').trim();
  // File names often carry the region, such as "(USA)". The library shows only the name.
  const title=name.replace(/\s*[([][^)\]]*[)\]]/g,'').trim()||name;
  const game={id:crypto.randomUUID(),title,kind:'emulated',platform,emulatorId:system.engine,exe:real,root:path.dirname(real),saveDir:null,addedAt:new Date().toISOString(),minutes:0};
  return {game,games:[game,...games],existed:false};
}
function buildLaunch(game,config,exists=fs.existsSync){
  if(game.kind!=='emulated')throw Error('This entry is not an emulated game.');
  const system=assertPlatform(game.platform);
  if(!exists(game.exe))throw Error('Game image is missing. Reimport it.');
  if(system.engine==='builtin')return {builtin:true,engine:'builtin'};
  const command=config.emulatorPaths?.[system.engine];
  if(!command||!exists(command))throw Error(`Configure the ${ENGINES[system.engine].label} executable in Consoles first.`);
  if(path.extname(command).toLowerCase()!=='.exe')throw Error('Select a Windows emulator .exe file.');
  let args;
  switch(system.engine){
    case 'retroarch':{
      const core=config.retroCores?.[game.platform];
      if(!core||!exists(core))throw Error(`Configure a RetroArch core (.dll) for ${system.label} in Consoles.`);
      if(path.extname(core).toLowerCase()!=='.dll')throw Error('RetroArch core must be a .dll file on Windows.');
      args=['-L',core,game.exe];break;
    }
    case 'duckstation':args=['-batch','-fullscreen','--',game.exe];break;
    case 'pcsx2':args=['-batch','-fullscreen','--',game.exe];break;
    case 'rpcs3':args=['--no-gui',game.exe];break;
    case 'xemu':args=['-full-screen','-dvd_path',game.exe];break;
    case 'dolphin':args=['--batch','--exec',game.exe];break;
    case 'ppsspp':args=['--fullscreen','--escape-exit',game.exe];break;
    default:throw Error('Emulator engine not supported.');
  }
  return {command,args,cwd:path.dirname(command),engine:system.engine};
}
/** `bundled` names the emulators that came with REVIVE, so nothing has to be connected for them. */
function status(config,exists=fs.existsSync,bundled=[]){
  return Object.entries(ENGINES).map(([id,engine])=>({id,...engine,...(bundled.includes(id)?{bundled:true}:{}),configured:!!engine.builtin||bundled.includes(id)||!!(config.emulatorPaths?.[id]&&exists(config.emulatorPaths[id])),path:config.emulatorPaths?.[id]||'',systems:Object.entries(SYSTEMS).filter(([,x])=>x.engine===id).map(([key,x])=>({id:key,label:x.label,coreConfigured:id==='retroarch'?!!(config.retroCores?.[key]&&exists(config.retroCores[key])):true}))}));
}
module.exports={ENGINES,SYSTEMS,platformOf,CONSOLE_ENDINGS,assertPlatform,validateContent,importConsoleGame,buildLaunch,status};
