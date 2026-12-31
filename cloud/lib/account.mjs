// Who is asking. The sign-in is checked with Supabase on every request.
export const fail=(status,message)=>Object.assign(Error(message),{status});
export async function account(req,env=process.env){
 const url=env.SUPABASE_URL,key=env.SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key||new URL(url).protocol!=='https:')throw fail(503,'Signing in is not set up yet.');
 const auth=String(req.headers.authorization||'');
 if(!/^Bearer [A-Za-z0-9._~+/=-]{20,9000}$/.test(auth))throw fail(401,'Sign in first.');
 const answer=await fetch(`${new URL(url).origin}/auth/v1/user`,{headers:{apikey:key,Authorization:auth},signal:AbortSignal.timeout(9000),redirect:'manual'});
 if(!answer.ok)throw fail(401,'Sign in first.');
 const user=await answer.json();
 if(!/^[0-9a-f-]{36}$/i.test(user?.id||''))throw fail(401,'Sign in first.');
 return {id:user.id.toLowerCase(),email:typeof user.email==='string'?user.email:'',confirmed:Boolean(user.email_confirmed_at)};
}
/** Is this account named in any of these settings? An email counts only after its owner confirmed it. */
export function named(user,...lists){
 const names=lists.flatMap(list=>String(list||'').split(',')).map(item=>item.trim().toLowerCase()).filter(Boolean);
 return names.includes(user.id.toLowerCase())||Boolean(user.email&&user.confirmed&&names.includes(user.email.toLowerCase()));
}
