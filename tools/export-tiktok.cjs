const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
function readJson(file){return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));}
const configFile=path.resolve(root,process.argv[2]||'tiktok.config.json');
if(!fs.existsSync(configFile))throw new Error('Copy tiktok.config.example.json to tiktok.config.json, then fill the TikTok App ID and Client Key.');
const config=readJson(configFile);
for(const field of ['appId','clientKey'])if(typeof config[field]!=='string'||!config[field].trim()||/testapp|replace|your[-_ ]|<|>/i.test(config[field]))throw new Error(`Fill a real TikTok ${field} in ${configFile}.`);
const source=path.resolve(root,config.source||'build/tiktok-base'),output=path.resolve(root,config.output||'build/tiktok-mini-game');
const buildRoot=path.join(root,'build')+path.sep;
if(!source.startsWith(buildRoot)||!output.startsWith(buildRoot)||source===output||source.startsWith(output+path.sep)||output.startsWith(source+path.sep))throw new Error('Source and output must be separate directories inside this project/build.');
if(!fs.existsSync(path.join(source,'game.js'))||!fs.existsSync(path.join(source,'game.json')))throw new Error('Build the bytedance-mini-game Cocos base package first: npm run build:base');
if(fs.lstatSync(source).isSymbolicLink())throw new Error('Build source must not be a symbolic link.');
if(fs.existsSync(output)){
 if(fs.lstatSync(output).isSymbolicLink())throw new Error('Output must not be a symbolic link.');
 const backup=output+'.previous-'+Date.now();if(!backup.startsWith(buildRoot))throw new Error('Invalid backup path');
 try { fs.renameSync(output,backup); }
 catch(error){
  if(error.code!=='EBUSY')throw error;
  // A Windows terminal can hold the directory open even after ttmg stops.
  fs.cpSync(output,backup,{recursive:true,filter:file=>{
   if(fs.lstatSync(file).isSymbolicLink())throw new Error('Symbolic links are not allowed in a game package');
   const relative=path.relative(output,file);
   if(relative&&!fs.existsSync(path.join(source,relative)))throw new Error('Close ttmg and leave the export directory before rebuilding: stale file '+relative);
   return true;
  }});
 }
 console.log('Previous export kept at '+backup);
}
fs.cpSync(source,output,{recursive:true,filter:file=>{if(fs.lstatSync(file).isSymbolicLink())throw new Error('Symbolic links are not allowed in a game package');return !file.endsWith('.map')&&!['.DS_Store','project.private.config.json'].includes(path.basename(file));}});
const gameConfig=readJson(path.join(output,'game.json'));gameConfig.deviceOrientation='portrait';
if(gameConfig.subPackages){if(gameConfig.subpackages)throw new Error('Both subPackages and subpackages exist; normalize the base config first.');gameConfig.subpackages=gameConfig.subPackages;delete gameConfig.subPackages;}
const projectConfig={appid:config.appId.trim(),projectname:config.projectName||'Iron Vector',setting:{urlCheck:true,es6:false,minified:true}};
fs.writeFileSync(path.join(output,'game.json'),JSON.stringify(gameConfig,null,2)+'\n');
fs.writeFileSync(path.join(output,'project.config.json'),JSON.stringify(projectConfig,null,2)+'\n');
const entry=fs.readFileSync(path.join(output,'game.js'),'utf8');
// Cocos 3.8.8 uses the tt mini game adapter. TikTok documents this namespace as
// compatible; TTMinis.game is the canonical namespace used by our platform layer.
const bridge=fs.readFileSync(path.join(__dirname,'tiktok-runtime.js'),'utf8')+'\n';
fs.writeFileSync(path.join(output,'game.js'),bridge+entry);
// TikTok DevTool asks for Client Key at first ttmg dev. Keep it outside the
// uploaded runtime package instead of inventing unsupported runtime fields.
fs.mkdirSync(path.join(root,'temp'),{recursive:true});
fs.writeFileSync(path.join(root,'temp/tiktok-devtool.json'),JSON.stringify({clientKey:config.clientKey,output},null,2)+'\n');
const {verifyPackage}=require('./verify-tiktok.cjs');
const report=verifyPackage(output);fs.writeFileSync(path.join(root,'temp/tiktok-package-report.json'),JSON.stringify(report,null,2)+'\n');
console.log(`TikTok candidate exported to ${output}`);console.log(`Main ${(report.mainBytes/1048576).toFixed(2)} MiB / total ${(report.totalBytes/1048576).toFixed(2)} MiB`);console.log('Run ttmg dev inside this directory, then enter the Client Key from tiktok.config.json. Real-device validation is still required.');
