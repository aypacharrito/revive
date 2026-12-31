// Builds the Cloudflare Worker that Akroven deploys: dist/index.js, dist/wrangler.json and the website in public/.
import {build} from 'esbuild';
import {mkdir,rm,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {isBuiltin} from 'node:module';
const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'..'),out=path.join(root,'dist');
await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
// Workers load Node's built-in modules with import only, so require('fs') inside a dependency becomes an import.
const builtins={name:'node-builtins',setup(b){
 b.onResolve({filter:/.*/},args=>!isBuiltin(args.path)?undefined:args.kind==='require-call'
  ?{path:args.path.replace(/^node:/,''),namespace:'node-require'}:{path:'node:'+args.path.replace(/^node:/,''),external:true});
 b.onLoad({filter:/.*/,namespace:'node-require'},args=>({contents:`import * as all from 'node:${args.path}';module.exports=all.default??all;`,loader:'js'}));
}};
await build({entryPoints:[path.join(root,'worker/index.mjs')],outfile:path.join(out,'index.js'),bundle:true,format:'esm',platform:'node',target:'es2023',
 minify:true,legalComments:'none',conditions:['workerd','node'],plugins:[builtins]});
await writeFile(path.join(out,'wrangler.json'),JSON.stringify({main:'index.js',compatibility_date:'2026-08-06',compatibility_flags:['nodejs_compat'],
 assets:{directory:'../public',binding:'ASSETS',run_worker_first:true}},null,2)+'\n');
