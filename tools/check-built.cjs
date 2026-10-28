// Exercise actual Creator-transformed gameplay modules. Cocos uses different
// Babel lowering rules from tsc, so source tests alone cannot cover this step.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||path.join(__dirname,'../build/web-mobile'));
const definitions=new Map(),modules=new Map([['cc',{cclegacy:{_RF:{push(){},pop(){}}}}]]);
const context=vm.createContext({console,System:{register(id,deps,declare){if(Array.isArray(id)){deps(()=>{}).execute?.();return;}definitions.set(id,{deps,declare});}}});
for(const filename of ['src/chunks/bundle.js','assets/main/index.js']){
 const file=path.join(root,filename);if(fs.existsSync(file))vm.runInContext(fs.readFileSync(file,'utf8'),context,{filename:file});
}
function load(id){
 if(modules.has(id))return modules.get(id);
 const def=definitions.get(id);if(!def)throw new Error('Built module missing: '+id);
 const value={};modules.set(id,value);const declaration=def.declare((key,item)=>{if(typeof key==='object'){Object.assign(value,key);return key;}value[key]=item;return item;});
 def.deps.forEach((dep,i)=>{const name=dep.startsWith('.')?new URL(dep,id).href:dep;declaration.setters?.[i]?.(load(name));});declaration.execute?.();return value;
}
const imported=name=>load('chunks:///_virtual/'+name+'.ts');
const {MAPS}=imported('maps'),{LEVELS}=imported('levels'),{Battle}=imported('Battle'),{Vec}=imported('Math'),{TouchRouter}=imported('TouchRouter');
assert.equal(LEVELS.length,50);assert.equal(new Set(Object.values(MAPS).map(m=>m.layout.join(''))).size,50);
for(const level of LEVELS){const map=MAPS[level.mapId];assert.equal(map.layout.length,18);assert(map.layout.every(row=>row.length===36));const b=new Battle(level.id);assert(b.walls.length>100);for(let i=0;i<20;i++)b.tick(1000/60,new Vec(),false);}
const b=new Battle(1);b.player.applyPowerUp('speed',0);assert(b.player.getActiveBuffs(10).some(item=>item.type==='speed'));
const {getGarageState,purchaseAccessory,addGarageCoins}=imported('garage');addGarageCoins(500);purchaseAccessory('turret','laser');const state=getGarageState();assert.equal(state.equipped.turret,'laser');assert.equal(typeof state.owned.turret[0],'string');
const r=new TouchRouter();r.joystickEnabled=true;r.setTargets([{id:'fire',x:1000,y:500,width:100,height:100,hold:true,onClick(){}}]);r.down(1,{x:1000,y:500});r.down(2,{x:1000,y:500});r.up(2,{x:1000,y:500});assert(r.pressed.has('fire'));r.reset();
console.log('PASS Creator-transformed bundle: all 50 maps, battle, buffs, garage persistence, multi-finger capture.');
