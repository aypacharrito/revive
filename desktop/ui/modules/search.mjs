/** Finds games the way a person means it: accents, spaces, word order, short names, numbers and one slip of the finger. */
const ROMAN={ii:'2',iii:'3',iv:'4',vi:'6',vii:'7',viii:'8',ix:'9',xi:'11',xii:'12',xiii:'13'};
export const words=text=>String(text??'').normalize('NFD').replace(/[\u0300-\u036f'’]/g,'').toLowerCase().replace(/&/g,' and ').split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(word=>ROMAN[word]||word);
const known=new Map();
function look(title){
 let entry=known.get(title);if(entry)return entry;
 if(known.size>5000)known.clear();
 const list=words(title);entry={list,plain:list.join(' '),tight:list.join(''),first:list.map(word=>word[0]).join('')};known.set(title,entry);return entry;
}
/** How many slips turn one word into the other. Two letters swapped count as one. Stops when it is more than `most`. */
export function slips(a,b,most){
 if(Math.abs(a.length-b.length)>most)return most+1;
 let before=[],last=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){
  const line=[i];let best=i;
  for(let j=1;j<=b.length;j++){
   let cost=Math.min(last[j]+1,line[j-1]+1,last[j-1]+(a[i-1]===b[j-1]?0:1));
   if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])cost=Math.min(cost,before[j-2]+1);
   line.push(cost);best=Math.min(best,cost);
  }
  if(best>most)return most+1;
  before=last;last=line;
 }
 return last[b.length];
}
const allowed=word=>/\d/.test(word)||word.length<4?0:word.length<8?1:2;
/** A word still being typed is compared with the start of the longer one. */
function near(word,title){
 const most=allowed(word);if(!most)return title.startsWith(word);
 for(const length of new Set([title.length,word.length,word.length-1,word.length+1]))if(length<=title.length&&slips(word,title.slice(0,length),most)<=most)return true;
 return false;
}
function exact(entry,ask){
 if(entry.plain===ask.plain)return 1;
 if(entry.plain.startsWith(ask.plain))return 2;
 if(` ${entry.plain}`.includes(` ${ask.plain}`))return 3;
 if(ask.list.every(word=>entry.list.some(other=>other.startsWith(word))))return 4;
 if(ask.tight.length>1&&ask.list.length===1&&entry.first.startsWith(ask.tight))return 5;
 if(entry.plain.includes(ask.plain)||(ask.tight.length>2&&entry.tight.includes(ask.tight)))return 6;
 return 0;
}
/** The games that fit, best first. Guesses only show when nothing fits as it was typed. */
export function find(games,search){
 const list=words(search);if(!list.length)return String(search||'').trim()?[]:[...games];
 const ask={list,plain:list.join(' '),tight:list.join('')},rank=test=>games.map(game=>[test(look(game.title)),game]).filter(([score])=>score).sort((a,b)=>a[0]-b[0]||a[1].title.localeCompare(b[1].title,undefined,{numeric:true})).map(([,game])=>game);
 const found=rank(entry=>exact(entry,ask));if(found.length)return found;
 return rank(entry=>list.every(word=>entry.list.some(other=>near(word,other)))||(ask.tight.length>3&&near(ask.tight,entry.tight))?1:0);
}
