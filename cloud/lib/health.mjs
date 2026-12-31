export function readiness(env = process.env) {
  const r2 = ['R2_ACCOUNT_ID','R2_ACCESS_KEY_ID','R2_SECRET_ACCESS_KEY','R2_BUCKET'].every(k => Boolean(env[k]));
  const supabase = ['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY'].every(k => Boolean(env[k]));
  const ai = Boolean(env.OPENAI_API_KEY) && supabase && r2;
  return { name:'REVIVE cloud', ready:true, version:'1.4.0', services:{r2,presence:r2&&supabase,supabase,ai}, explanation:'Connection variables detected only; availability and permissions have not been tested.' };
}
