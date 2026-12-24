const assert=require('node:assert/strict');
const {TouchRouter}=require('../assets/scripts/ui/TouchRouter.ts');
const {Battle}=require('../assets/scripts/core/Battle.ts');
const {Vec}=require('../assets/scripts/core/Math.ts');
const {AStar}=require('../assets/scripts/core/AStar.ts');
const {LEVELS}=require('../assets/scripts/data/levels.ts');
const {MAPS}=require('../assets/scripts/data/maps.ts');
const {getGarageState,addGarageCoins,purchaseAccessory,getEquippedProfile,ACCESSORIES}=require('../assets/scripts/data/garage.ts');
const {getCampaignProgress}=require('../assets/scripts/data/progress.ts');
let passed=0;
function test(name,fn){fn();passed++;console.log('PASS '+name);}
const point=(x,y)=>({x,y});
function input(){const r=new TouchRouter();r.joystickEnabled=true;r.zone={left:20,top:300,right:540,bottom:630};let clicks=0;r.setTargets([{id:'fire',x:1000,y:520,width:140,height:140,radius:70,hold:true,onClick:()=>clicks++},{id:'pause',x:1100,y:40,width:64,height:60,onClick:()=>clicks++}]);return {r,clicks:()=>clicks};}
test('50 distinct valid campaign maps and reachable enemy spawns',()=>{assert.equal(LEVELS.length,50);assert.equal(new Set(Object.values(MAPS).map(m=>m.layout.join(''))).size,50);for(const l of LEVELS){const m=MAPS[l.mapId],nav=new AStar(m.layout);for(const p of m.enemySpawns)assert(nav.isReachable(m.playerSpawn,p));}});
test('joystick tap starts at neutral, including activation edges',()=>{for(const p of [point(21,301),point(200,500),point(539,629)]){const {r}=input();r.down(0,p);assert.equal(r.movement.lengthSq(),0);r.up(0,p);assert.equal(r.joystickId,undefined);}});
test('joystick owns the first finger and clamps its vector',()=>{const {r}=input();r.down(1,point(200,450));r.move(1,point(600,450));assert.equal(r.movement.x,1);r.down(2,point(100,450));r.move(2,point(20,450));assert.equal(r.joystickId,1);assert.equal(r.movement.x,1);r.up(2,point(20,450));assert.equal(r.movement.x,1);});
test('simultaneous movement and fire release independently',()=>{const {r,clicks}=input();r.down(1,point(200,450));r.move(1,point(270,450));r.down(2,point(1000,520));assert.equal(clicks(),1);assert(r.pressed.has('fire'));r.up(2,point(1000,520));assert(!r.pressed.has('fire'));assert.equal(r.movement.x,1);r.up(1,point(270,450));assert.equal(r.movement.lengthSq(),0);});
test('releasing joystick leaves second-finger fire pressed',()=>{const {r}=input();r.down(0,point(200,450));r.down(1,point(1000,520));r.up(0,point(250,450));assert(r.pressed.has('fire'));});
test('HUD and pause do not activate joystick or fire on press',()=>{const {r,clicks}=input();r.down(3,point(1100,40));assert.equal(clicks(),0);assert.equal(r.joystickId,undefined);r.up(3,point(1100,40));assert.equal(clicks(),1);r.down(4,point(200,100));assert.equal(r.joystickId,undefined);});
test('touch cancel never clicks and releases hold state',()=>{const {r,clicks}=input();r.down(1,point(1100,40));r.up(1,point(1100,40),true);assert.equal(clicks(),0);r.down(2,point(1000,520));r.up(2,point(1000,520),true);assert(!r.pressed.has('fire'));});
test('dragging across UI does not click a different button',()=>{const {r,clicks}=input();r.down(1,point(1100,40));r.move(1,point(1000,520));r.up(1,point(1000,520));assert.equal(clicks(),0);});
test('moving fire finger outside cancels hold, reentry restores it',()=>{const {r}=input();r.down(2,point(1000,520));r.move(2,point(700,520));assert(!r.pressed.has('fire'));r.move(2,point(1000,520));assert(r.pressed.has('fire'));r.up(2,point(1000,520));assert(!r.pressed.has('fire'));});
test('a third finger cannot steal an occupied action button',()=>{const {r}=input();r.down(2,point(1000,520));r.down(3,point(1000,520));r.up(3,point(1000,520));assert(r.pressed.has('fire'));});
test('scene transitions, pause and hide reset every capture',()=>{const {r}=input();r.down(1,point(200,450));r.move(1,point(270,450));r.down(2,point(1000,520));r.reset();assert.equal(r.movement.lengthSq(),0);assert.equal(r.pressed.size,0);r.up(1,point(270,450));assert.equal(r.movement.lengthSq(),0);});
test('joystick has a deadzone and ignores touches begun outside',()=>{const {r}=input();r.down(0,point(200,450));r.move(0,point(203,450));assert.equal(r.movement.lengthSq(),0);r.reset();r.down(1,point(700,450));r.move(1,point(250,450));assert.equal(r.joystickId,undefined);});
test('up without prior down cannot click a new scene',()=>{const {r,clicks}=input();r.up(55,point(1100,40));assert.equal(clicks(),0);});
test('garage purchase, equipment stats and persistence',()=>{addGarageCoins(1000);const result=purchaseAccessory('turret','laser');assert(result.success);assert.equal(getGarageState().equipped.turret,'laser');assert.equal(getEquippedProfile().projectileStyle,'laser');assert(getGarageState().coins<1000);});
test('equipment enforces insufficient funds',()=>{const before=getGarageState().coins;assert.equal(purchaseAccessory('turret','missing').success,false);assert.equal(getGarageState().coins,before);});
test('every equipment variant produces a valid combat profile',()=>{const base=getGarageState().equipped;const {getCombatProfile}=require('../assets/scripts/data/garage.ts');for(const [slot,items]of Object.entries(ACCESSORIES))for(const item of items){const p=getCombatProfile({...base,[slot]:item.id});assert(p.health>0&&p.fireDelay>0&&p.speed>0&&p.magazineCapacity>0);}});
test('reload clock restarts on fire and counts each replacement round',()=>{
 const p=new Battle(1).player, dir=new Vec(0,-1), delay=p.reloadTime;
 assert.equal(p.getReloadRemaining(0),0);
 assert(p.shoot(dir,0));assert(p.shoot(dir,delay-1));
 const start=delay-1;
 assert.equal(p.getReloadRemaining(start),delay);
 assert.equal(p.getReloadRemaining(start+delay-1),1);
 p.refreshAmmo(start+delay);assert.equal(p.currentAmmo,p.magazineCapacity-1);
 assert.equal(p.getReloadRemaining(start+delay),delay);
 p.refreshAmmo(start+2*delay);assert.equal(p.currentAmmo,p.magazineCapacity);assert.equal(p.getReloadRemaining(start+2*delay),0);
});
test('ammo consumption and round by round reload',()=>{const b=new Battle(1);const p=b.player;assert(p.shoot(new Vec(0,-1),0));assert.equal(p.currentAmmo,p.magazineCapacity-1);assert(!p.shoot(new Vec(0,-1),1));p.refreshAmmo(p.reloadTime);assert.equal(p.currentAmmo,p.magazineCapacity);});
test('repair limits and cooldown are respected',()=>{const b=new Battle(1);b.player.health-=60;assert(b.useSkill('repair'));assert(!b.useSkill('repair'));assert.equal(b.player.repairUsesRemaining,b.player.repairUses-1);});
test('temporary buffs expire and restore equipment stats',()=>{const b=new Battle(1),p=b.player;const speed=p.moveSpeed;p.applyPowerUp('speed',0);assert(p.moveSpeed>speed);p.refreshBuffs(10000);assert.equal(p.moveSpeed,speed);});
test('tanks cannot cross solid walls and high speed shells do not tunnel',()=>{const b=new Battle(1);const w=b.walls.find(w=>w.kind==='B');b.player.x=w.x;b.player.y=w.y+90;b.player.lastMove.set(0,-1);b.player.shoot(new Vec(0,-1),0);for(let i=0;i<15;i++)b.tick(1000/60,new Vec(0,-1),false);assert(b.player.y>=w.y+50);assert(!b.bullets.some(shot=>shot.y<w.y-32));});
test('destructible breach opens the navigation cell',()=>{const b=new Battle(1);const w=b.walls.find(w=>w.kind==='C');b.player.x=w.x;b.player.y=w.y+65;b.player.bulletDamage=100;b.player.penetration=0;b.player.shoot(new Vec(0,-1),0);for(let i=0;i<8;i++)b.tick(1000/60,new Vec(),false);assert.equal(w.active,false);assert(b.navigator.isWalkable(w.col,w.row));});
test('enemy and bullet updates stay finite across all 50 levels',()=>{for(let level=1;level<=50;level++){const b=new Battle(level);for(let i=0;i<120;i++)b.tick(1000/60,new Vec(),true);assert(b.enemies.length<=3);for(const t of [b.player,...b.enemies,...b.bullets])assert(Number.isFinite(t.x)&&Number.isFinite(t.y));}});
test('reinforcements block premature victory',()=>{const b=new Battle(1);assert.equal(b.remaining,6);for(const e of [...b.enemies])b.damageEnemy(e,100000);b.tick(16,new Vec(),false);assert.equal(b.result,undefined);for(let i=0;i<240;i++)b.tick(1000/60,new Vec(),false);assert.equal(b.enemies.length,3);});
test('victory settlement saved once and result freezes simulation',()=>{const b=new Battle(1);b.enemies.length=0;b.queue.length=0;b.remaining=0;b.tick(16,new Vec(),false);assert(b.result?.won);const score=b.result.score;b.tick(50,new Vec(1,0),true);assert.equal(b.result.score,score);assert(getCampaignProgress()[0].cleared);});
test('defeat cannot save a victory or continue combat',()=>{const b=new Battle(2);b.player.health=0;b.tick(16,new Vec(),false);assert.equal(b.result.won,false);const time=b.now;b.tick(16,new Vec(),true);assert.equal(b.now,time);});
const fs=require('node:fs'),path=require('node:path');
const {verifyPackage}=require('../tools/verify-tiktok.cjs');
const fixture=path.resolve(__dirname,'../temp/package-verifier-fixture');fs.mkdirSync(fixture,{recursive:true});
const write=(name,value)=>fs.writeFileSync(path.join(fixture,name),JSON.stringify(value));
function resetPackage(){
 fs.writeFileSync(path.join(fixture,'game.js'),'// package verifier test fixture');
 write('game.json',{deviceOrientation:'portrait'});write('project.config.json',{appid:'fixture-123456'});
 fs.mkdirSync(path.join(fixture,'assets/main'),{recursive:true});
 const {INTERSTITIAL_AD_UNIT_ID}=require('../assets/scripts/platform/AdConfig.ts');
 fs.writeFileSync(path.join(fixture,'assets/main/index.js'),`game.createInterstitialAd({adUnitId:'${INTERSTITIAL_AD_UNIT_ID}'})`);
}
test('TikTok verifier rejects an old rewarded-only bundle',()=>{
 resetPackage();write('assets/main/index.js','createRewardedVideoAd');assert.throws(()=>verifyPackage(fixture),/Missing interstitial/);
});
test('TikTok verifier accepts a small portrait package',()=>{resetPackage();assert.equal(verifyPackage(fixture).orientation,'portrait');});
test('TikTok verifier rejects landscape orientation',()=>{resetPackage();write('game.json',{deviceOrientation:'landscape'});assert.throws(()=>verifyPackage(fixture),/portrait/);});
test('TikTok verifier rejects uppercase subPackages',()=>{resetPackage();write('game.json',{deviceOrientation:'portrait',subPackages:[]});assert.throws(()=>verifyPackage(fixture),/lowercase/);});
test('TikTok verifier rejects escaping subpackage paths',()=>{resetPackage();write('game.json',{deviceOrientation:'portrait',subpackages:[{name:'invalid',root:'../'}]});assert.throws(()=>verifyPackage(fixture),/path/);});
test('TikTok verifier rejects placeholder App IDs',()=>{resetPackage();write('project.config.json',{appid:'testappId'});assert.throws(()=>verifyPackage(fixture),/App ID/);});
test('TikTok verifier separates main package and audio subpackage',()=>{resetPackage();fs.mkdirSync(path.join(fixture,'audio'),{recursive:true});fs.writeFileSync(path.join(fixture,'audio/test.wav'),'fixture');write('game.json',{deviceOrientation:'portrait',subpackages:[{name:'audio',root:'audio'}]});const report=verifyPackage(fixture);assert.equal(report.totalBytes-report.mainBytes,7);});
test('TikTok verifier rejects main packages over 4 MiB',()=>{resetPackage();const file=path.join(fixture,'game.js');fs.truncateSync(file,4*1048576+1);assert.throws(()=>verifyPackage(fixture),/main package exceeds/);resetPackage();});
const vm=require('node:vm');const runtime=fs.readFileSync(path.join(__dirname,'../tools/tiktok-runtime.js'),'utf8');
test('TikTok bridge maps canonical API into distinct GameGlobal',()=>{const api={};const sandbox={TTMinis:{game:api},GameGlobal:{}};vm.runInNewContext(runtime,sandbox);assert.equal(sandbox.tt,api);assert.equal(sandbox.GameGlobal.tt,api);});
test('TikTok bridge preserves an existing platform namespace',()=>{const api={};const sandbox={tt:api,GameGlobal:{}};vm.runInNewContext(runtime,sandbox);assert.equal(sandbox.tt,api);assert.equal(sandbox.GameGlobal.tt,api);});
test('TikTok bridge fails explicitly outside a mini game runtime',()=>{assert.throws(()=>vm.runInNewContext(runtime,{}),/runtime API unavailable/);});
const {RevisitRewards}=require('../assets/scripts/platform/Revisit.ts');
test('revisit capabilities are hidden unless both APIs exist',()=>{
 const noApi=new RevisitRewards(()=>undefined,()=>{});assert.equal(noApi.supported('sidebar'),false);
 const partial=new RevisitRewards(()=>({canIUse:()=>true,startEntranceMission(){}}),()=>{});assert.equal(partial.supported('sidebar'),false);
});
test('revisit login failure does not call a reward API or grant coins',()=>{
 const before=getGarageState().coins;let checked=0;const api={canIUse:()=>true,login(o){o.fail({});},startEntranceMission(){},addShortcut(){},getEntranceMissionReward(){checked++;},getShortcutMissionReward(){checked++;}};
 const rewards=new RevisitRewards(()=>api,()=>{});rewards.refresh(true);
 assert.equal(checked,0);assert.equal(getGarageState().coins,before);rewards.dispose();
});
test('revisit rewards require login and a positive platform result and are granted once',()=>{
 const before=getGarageState().coins, notices=[];let sidebar,shortcut,loginCalls=0;
 const api={canIUse:()=>true,login(o){loginCalls++;o.success({code:'test-code'});},startEntranceMission(){},addShortcut(){},getEntranceMissionReward(o){sidebar=o;},getShortcutMissionReward(o){shortcut=o;}};
 const rewards=new RevisitRewards(()=>api,m=>notices.push(m));
 rewards.refresh(); rewards.refresh();assert.equal(loginCalls,1);assert(sidebar&&shortcut);
 sidebar.success({canReceiveReward:false});shortcut.success({canReceiveReward:false});assert.equal(getGarageState().coins,before);
 rewards.refresh();sidebar.success({canReceiveReward:true});sidebar.success({canReceiveReward:true});
 assert.equal(getGarageState().coins,before+100);assert.equal(getGarageState().revisitRewards.sidebar,true);
 shortcut.success({canReceiveReward:true});shortcut.success({canReceiveReward:true});
 assert.equal(getGarageState().coins,before+200);assert.equal(getGarageState().revisitRewards.shortcut,true);assert.equal(notices.length,2);
 addGarageCoins(1);assert.deepEqual(getGarageState().revisitRewards,{sidebar:true,shortcut:true});
 rewards.refresh();assert.equal(getGarageState().coins,before+201);rewards.dispose();
});
test('16 ad unlocks persist without charging coins or unlocking premium-only items',()=>{
 const {adEligible,unlockAfterAd}=require('../assets/scripts/data/garage.ts');
 const before=getGarageState().coins;
 assert.equal(Object.entries(ACCESSORIES).flatMap(([slot,items])=>items.filter(i=>adEligible(slot,i.id))).length,16);
 const item=ACCESSORIES.repair.find(i=>adEligible('repair',i.id));
 unlockAfterAd('repair',item.id);unlockAfterAd('repair',item.id);
 assert.equal(getGarageState().owned.repair.filter(id=>id===item.id).length,1);
 assert.equal(getGarageState().equipped.repair,item.id);assert.equal(getGarageState().coins,before);
 const last=ACCESSORIES.repair.at(-1).id;unlockAfterAd('repair',last);assert.equal(getGarageState().equipped.repair,item.id);
});
test('repair cooldown can be skipped but charge limit is retained',()=>{
 require('../assets/scripts/data/garage.ts').unlockAfterAd('repair','nanogel');
 const b=new Battle(1),p=b.player;p.health=1;
 assert.equal(b.repairAfterAd(),false);assert(b.useSkill('repair'));p.health=1;
 const uses=p.repairUsesRemaining;assert(uses>0);assert(!b.useSkill('repair'));assert(b.repairAfterAd());assert(p.health>1);assert.equal(p.repairUsesRemaining,uses-1);
 p.health=1;p.repairUsesRemaining=0;assert(!b.repairAfterAd());
});
test('reachable supply gives one optional shield without removing free loot',()=>{
 const b=new Battle(1),p=b.player;const item=b.pickups.find(i=>i.supply);assert(item);assert(b.navigator.isReachable(p,item));
 item.x=p.x;item.y=p.y;item.type='health';p.health=1;b.tick(16,new Vec(),false);assert.equal(p.health,43);
 assert(b.claimSupplyAfterAd());assert(p.shieldUntil>b.now);assert(!b.claimSupplyAfterAd());
});
test('revive cannot double the same settlement coins twice',()=>{
 const b=new Battle(1),before=getGarageState().coins;b.coins=12;b.player.health=0;b.finish(false);
 assert(b.doubleAfterAd());assert.equal(b.result.coins,24);assert(!b.doubleAfterAd());assert(b.reviveAfterAd());
 b.coins+=3;b.finish(false);assert.equal(b.bonusCoins,3);assert(b.doubleAfterAd());assert.equal(getGarageState().coins,before+15);
});
const {InterstitialAd}=require('../assets/scripts/platform/InterstitialAd.ts');
test('interstitial uses configured placement and releases only the current ad',()=>{
 const ads=new InterstitialAd(), ids=[]; let close,error,shown=0,destroyed=0;
 const game={createInterstitialAd({adUnitId}){
  ids.push(adUnitId);
  return {onClose(f){close=f},onError(f){error=f},show(){shown++},destroy(){destroyed++}};
 }};
 ads.show({TTMinis:{game}}); ads.show({tt:game});
 assert.deepEqual(ids,['ad7722004355016968199']); assert.equal(shown,1);
 const stale=close; close(); assert.equal(ads.busy,false);
 ads.show({tt:game}); stale(); assert.equal(ads.busy,true); error();
 assert.equal(shown,2); assert.equal(destroyed,2); assert.equal(ads.busy,false);
});
test('missing, throwing and rejected interstitial SDK calls do not block revive',()=>{
 const ads=new InterstitialAd();
 ads.show({}); assert.equal(ads.busy,false);
 ads.show({tt:{createInterstitialAd(){throw Error('offline')}}}); assert.equal(ads.busy,false);
 let reject;
 ads.show({tt:{createInterstitialAd(){return {onClose(){},onError(){},show(){return {catch(f){reject=f}}}}}}});
 reject(); assert.equal(ads.busy,false);
});
const {showRewardedReviveAd}=require('../assets/scripts/platform/RewardedAd.ts');
test('rewarded revive only completes after explicit full ad playback',()=>{
 let close,error,created=0,shown=0; const outcomes=[];
 const api={canIUse:()=>true,createRewardedVideoAd({adUnitId}){assert.equal(adUnitId,'placement');created++;return {onClose(f){close=f},onError(f){error=f},offClose(){},offError(){},show(){shown++;return {catch(){}}}}}};
 showRewardedReviveAd(()=>api,'placement',o=>outcomes.push(o));assert.equal(shown,1);assert.deepEqual(outcomes,[]);close({isEnded:false});close({isEnded:true});error();assert.deepEqual(outcomes,['incomplete']);
 showRewardedReviveAd(()=>api,'placement',o=>outcomes.push(o));close({});assert.deepEqual(outcomes,['incomplete','incomplete']);
 showRewardedReviveAd(()=>api,'placement',o=>outcomes.push(o));close({isEnded:true});close({isEnded:true});assert.deepEqual(outcomes,['incomplete','incomplete','completed']);assert.equal(created,3);
});
test('unavailable or failed rewarded ad cannot grant revive',()=>{
 let outcomes=[]; showRewardedReviveAd(()=>undefined,'placement',o=>outcomes.push(o));showRewardedReviveAd(()=>({createRewardedVideoAd(){throw Error('offline')}}),'placement',o=>outcomes.push(o));
 showRewardedReviveAd(()=>({createRewardedVideoAd(){return {onClose(){},onError(){},show(){throw Error('failed')}}}}),'placement',o=>outcomes.push(o));
 showRewardedReviveAd(()=>({createRewardedVideoAd(){throw Error('must not create')}}),'',o=>outcomes.push(o));assert.deepEqual(outcomes,['unavailable','unavailable','unavailable','unavailable']);
});
test('completed revive restores combat without restarting or saving defeat',()=>{
 const b=new Battle(2);b.player.health=0;b.player.active=false;b.tick(16,new Vec(),false);assert.equal(b.result.won,false);const now=b.now, enemies=b.remaining,score=b.score;
 assert(b.reviveAfterAd());assert.equal(b.result,undefined);assert.equal(b.player.active,true);assert.equal(b.player.health,Math.ceil(b.player.maxHealth*.5));assert(b.player.isInvincible(now));assert.equal(b.remaining,enemies);assert.equal(b.score,score);b.tick(16,new Vec(),false);assert(b.now>now);assert.equal(b.reviveAfterAd(),false);
});
test('victory and active battle cannot be revived',()=>{const b=new Battle(1);assert(!b.reviveAfterAd());b.enemies.length=0;b.queue.length=0;b.remaining=0;b.tick(16,new Vec(),false);assert(b.result.won);assert(!b.reviveAfterAd());});
const language = require('../assets/scripts/platform/Language.ts');
test('device locale variants and English fallback', () => {
    for (const code of ['id', 'id-ID', 'in_ID']) assert.equal(language.detectLanguage(code), 'id');
    for (const code of ['pt', 'pt-BR', 'PT_pt']) assert.equal(language.detectLanguage(code), 'pt');
    for (const code of ['fr', 'zh-CN', 'ind', '', undefined]) assert.equal(language.detectLanguage(code), 'en');
});
test('manual preference survives reload and Auto restores device detection', () => {
    const api = { getSystemInfoSync: () => ({ language: 'id-ID' }) };
    language.loadLanguage(api, 'en');
    assert.equal(language.t('GARAGE'), 'GARASI');
    language.loadLanguage(api, 'en', 'pt');
    language.loadLanguage(api, 'en');
    assert.equal(language.t('GARAGE'), 'GARAGEM');
    language.loadLanguage(api, 'en', 'auto');
    assert.equal(language.t('GARAGE'), 'GARASI');
    language.loadLanguage({ getSystemInfoSync() { throw Error(); } }, 'pt-BR');
    assert.equal(language.t('GARAGE'), 'GARAGEM');
    language.loadLanguage(undefined, 'ja');
    assert.equal(language.t('GARAGE'), 'GARAGE');
});
test('localized sectors and equipment preserve numeric stats', () => {
    for (const locale of ['pt', 'id']) {
        language.loadLanguage(undefined, locale);
        for (const level of LEVELS) for (const word of level.name.split(' / ')) assert.notEqual(language.t(word), word);
        for (const item of Object.values(ACCESSORIES).flat()) {
            assert.notEqual(language.t(item.name), item.name);
            assert.notEqual(language.t(item.description), item.description);
            for (const perk of item.perks) {
                const translated = language.perkText(perk);
                assert.notEqual(translated, perk);
                assert.deepEqual(translated.match(/[+\d.%-]+/g), perk.match(/[+\d.%-]+/g));
            }
        }
    }
    language.loadLanguage(undefined, 'en');
});
console.log(`\n${passed} migration checks passed.`);
