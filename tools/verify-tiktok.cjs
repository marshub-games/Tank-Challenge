const fs=require('node:fs'),path=require('node:path');
function verifyPackage(dir){
 const root=path.resolve(dir);const read=name=>JSON.parse(fs.readFileSync(path.join(root,name),'utf8').replace(/^\uFEFF/,''));
 for(const name of ['game.js','game.json','project.config.json'])if(!fs.existsSync(path.join(root,name)))throw new Error('Missing '+name);
 const game=read('game.json'),project=read('project.config.json');
 const config=fs.readFileSync(path.join(__dirname,'../assets/scripts/platform/AdConfig.ts'),'utf8');
 const placement=config.match(/INTERSTITIAL_AD_UNIT_ID\s*=\s*['"](ad\d+)['"]/)?.[1];
 const main=fs.readFileSync(path.join(root,'assets/main/index.js'),'utf8');
 if(!placement||!main.includes(placement)||!main.includes('createInterstitialAd'))throw new Error('Missing interstitial SDK call or current placement ID. Run npm run build:base and npm run export:tiktok.');
 if(game.deviceOrientation!=='portrait')throw new Error('game.json deviceOrientation must be portrait.');
 if(!project.appid||/testapp|replace|your[-_ ]|<|>/i.test(project.appid))throw new Error('A real TikTok App ID is required.');
 if(game.subPackages)throw new Error('Use lowercase subpackages for TikTok.');
 const packages=game.subpackages||[];const names=new Set(),roots=new Set();
 for(const item of packages){
  if(!item.name||!item.root||names.has(item.name)||roots.has(item.root))throw new Error('Invalid or duplicate subpackage');names.add(item.name);roots.add(item.root);
  const resolved=path.resolve(root,item.root);if(!resolved.startsWith(root+path.sep)||!fs.existsSync(resolved)||!fs.statSync(resolved).isDirectory())throw new Error('Invalid subpackage path: '+item.root);
  if(item.main&&!fs.existsSync(path.join(resolved,item.main)))throw new Error('Missing subpackage main: '+item.main);
 }
 const files=[];function walk(dir){for(const item of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,item.name);if(item.isSymbolicLink())throw new Error('Symbolic links are not allowed');if(item.isDirectory())walk(file);else files.push({path:path.relative(root,file).replaceAll('\\','/'),bytes:fs.statSync(file).size});}}walk(root);
 const sizes=packages.map(item=>({name:item.name,root:item.root,independent:!!item.independent,bytes:files.filter(f=>f.path.startsWith(item.root.replaceAll('\\','/').replace(/\/$/,'')+'/')).reduce((n,f)=>n+f.bytes,0)}));
 const totalBytes=files.reduce((n,f)=>n+f.bytes,0),mainBytes=files.filter(f=>!sizes.some(s=>f.path.startsWith(s.root.replaceAll('\\','/').replace(/\/$/,'')+'/'))).reduce((n,f)=>n+f.bytes,0);
 if(totalBytes>30*1048576)throw new Error('TikTok non-Unity total exceeds 30 MiB.');if(mainBytes>4*1048576)throw new Error('TikTok main package exceeds 4 MiB. Configure resources as a subpackage and crop unused engine modules.');
 for(const item of sizes)if(item.independent&&item.bytes>4*1048576)throw new Error('Independent subpackage exceeds 4 MiB: '+item.name);
 return {orientation:'portrait',totalBytes,mainBytes,subpackages:sizes,fileCount:files.length,validatedAt:new Date().toISOString(),validation:'Static package checks; DevTool and real-device validation required'};
}
module.exports={verifyPackage};
if(require.main===module)console.log(JSON.stringify(verifyPackage(process.argv[2]||path.resolve(__dirname,'../build/tiktok-mini-game')),null,2));
