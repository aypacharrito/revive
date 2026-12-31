/** Reads controllers and decides where a direction leads. No page in here, so it can be tested alone. */
const BUTTONS={0:'press',1:'back',2:'erase',3:'search',4:'before',5:'after',12:'up',13:'down',14:'left',15:'right'};
const DIRECTIONS=['up','down','left','right'],PUSH=.6,LET_GO=.4,FIRST=380,NEXT=90;
/** `read` gives the presses since the last time. A held direction repeats. A button that was already down when Revive came to the front waits until it is let go. */
export function createPadReader(now=()=>performance.now()){
 let held=new Set(),quiet=new Set(),due=0,sleeping=true;
 function current(pads){
  const down=new Set();
  for(const pad of pads){
   if(!pad?.connected)continue;
   pad.buttons.forEach((button,at)=>{if(BUTTONS[at]&&(button.pressed||button.value>.5))down.add(BUTTONS[at]);});
   const [x=0,y=0]=pad.axes||[],sideways=Math.abs(x)>Math.abs(y),name=sideways?(x<0?'left':'right'):(y<0?'up':'down'),push=Math.max(Math.abs(x),Math.abs(y));
   if(push>(held.has(name)?LET_GO:PUSH))down.add(name);
  }
  return down;
 }
 return {
  read(pads){
   const down=current(pads),fresh=[],time=now();
   if(sleeping){sleeping=false;quiet=new Set(down);held=down;return fresh;}
   for(const name of quiet)if(!down.has(name))quiet.delete(name);
   for(const name of down)if(!held.has(name)&&!quiet.has(name)){fresh.push(name);if(DIRECTIONS.includes(name))due=time+FIRST;}
   const way=DIRECTIONS.find(name=>down.has(name)&&held.has(name)&&!quiet.has(name));
   if(way&&!fresh.length&&time>=due){fresh.push(way);due=time+NEXT;}
   held=down;return fresh;
  },
  sleep(){sleeping=true;},
  /** The right stick, for reading a long page. */
  scroll(pads){for(const pad of pads){const y=pad?.connected?pad.axes?.[3]||0:0;if(Math.abs(y)>.25)return y;}return 0;}
 };
}
const gap=(a,b,c,d)=>Math.max(0,c-b,a-d);
/** The nearest box in that direction. Boxes in the same part of the page come first. */
export function nearest(from,boxes,way){
 const flat=way==='left'||way==='right',sign=way==='right'||way==='down'?1:-1,middle=box=>flat?(box.left+box.right)/2:(box.top+box.bottom)/2;
 let best=null,score=Infinity;
 for(const box of boxes){
  const ahead=sign>0?(flat?box.left-from.right:box.top-from.bottom):(flat?from.left-box.right:from.top-box.bottom);
  if(ahead<-6||(middle(box)-middle(from))*sign<=0)continue;
  const aside=flat?gap(from.top,from.bottom,box.top,box.bottom):gap(from.left,from.right,box.left,box.right);
  if(flat&&aside&&box.part===from.part)continue;
  if(box.part!==from.part&&!box.seen)continue;
  const off=flat?Math.abs(box.top-from.top):Math.abs(box.left-from.left);
  const value=(box.part===from.part?0:1e6)+Math.max(0,ahead)*2+aside*3+off*.05;
  if(value<score){score=value;best=box;}
 }
 return best;
}
