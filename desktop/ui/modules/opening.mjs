/** The opening: the logo, with the person's own games moving behind it while they load.
 *  It ends when everything is ready, after a short moment, or at once on any press. */
const SHORTEST=1500,COLUMNS=9,PER_COLUMN=4;
export function createOpening(root=document,now=()=>performance.now()){
 const el=root.querySelector('#opening'),wall=root.querySelector('#openingWall');
 if(!el)return {skip(){return false;},pictures(){},name(){},progress(){},done(){}};
 const began=now();let shown=[],ready=false,over=false,timer=0;
 function end(){
  if(over)return;over=true;clearTimeout(timer);
  root.removeEventListener('pointerdown',skip,true);root.removeEventListener('keydown',skip,true);
  el.classList.add('leaving');setTimeout(()=>el.remove(),260);
 }
 // A press only skips the picture. If the games are still loading, the library fills in behind it.
 function skip(){end();}
 root.addEventListener('pointerdown',skip,true);root.addEventListener('keydown',skip,true);
 function draw(){
  const columns=Array.from({length:COLUMNS},(_,c)=>Array.from({length:PER_COLUMN},(_v,r)=>shown[(c*PER_COLUMN+r*3+c)%shown.length]));
  wall.replaceChildren(...columns.map((list,index)=>{
   const column=document.createElement('div');column.className=`wall-column${index%2?' down':''}`;
   // Twice the same pictures, so the movement has no end to see.
   for(const src of [...list,...list]){const tile=document.createElement('span'),image=document.createElement('img');image.src=src;image.alt='';tile.append(image);column.append(tile);}
   return column;
  }));
  wall.classList.add('visible');
 }
 return {
  /** True when the opening was still there, and this press ended it. */
  skip(){if(over)return false;end();return true;},
  pictures(list){const next=list.filter(Boolean).slice(0,COLUMNS*PER_COLUMN);if(over||!next.length||next.length===shown.length)return;shown=next;draw();},
  name(text){const target=root.querySelector('#openingName');if(target&&text)target.textContent=text;},
  progress(done,total){const bar=root.querySelector('#openingBar');if(bar)bar.value=total?Math.round(100*done/total):100;},
  done(){if(ready)return;ready=true;timer=setTimeout(end,Math.max(0,SHORTEST-(now()-began)));}
 };
}
