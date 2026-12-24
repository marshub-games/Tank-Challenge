import { _decorator, Component, Node, Graphics, UITransform, Label, LabelOutline, view, ResolutionPolicy, input, Input, EventTouch, EventMouse, EventKeyboard, KeyCode, Vec3, game, Game, sys, UIOpacity, Mask, macro, resources, Sprite, SpriteFrame } from 'cc';
import { GAME_WIDTH, GAME_HEIGHT, MAP_WIDTH, MAP_HEIGHT } from './config';
import { Battle, Settlement } from './core/Battle';
import { Tank } from './core/Tank';
import { Enemy } from './core/Enemy';
import { Vec, clamp } from './core/Math';
import { LEVELS } from './data/levels';
import { getCampaignProgress, getUnlockedLevel, UNLOCK_ALL_LEVELS } from './data/progress';
import { ACCESSORIES, SLOT_META, EquipmentSlot, getGarageState, getEquippedProfile, purchaseAccessory, getAccessory, getCombatProfile, unequipAccessory, Loadout, CombatProfile, RevisitMission, REVISIT_REWARD_COINS } from './data/garage';
import { POWER_UPS, PowerUpType } from './data/items';
import { TouchRouter, Target, Point } from './ui/TouchRouter';
import { node, text, panel, rect, circle, line, ring, drawTank, color } from './ui/Draw';
import { installStorage, storage } from './platform/Storage';
import { choices, loadLanguage, preference, levelTitle, perkText, t } from './platform/Language';
import { RevisitRewards } from './platform/Revisit';
import { miniGame, safeInsets, launchLevel, portraitSafeInsetsOnLandscape } from './platform/Platform';
import { AudioDirector } from './platform/Audio';
import { showRewardedReviveAd } from './platform/RewardedAd';
import { REVIVE_AD_UNIT_ID } from './platform/AdConfig';
import { InterstitialAd } from './platform/InterstitialAd';
import { adEligible, unlockAfterAd } from './data/garage';
import { Rect, Texture2D } from 'cc';
const { ccclass } = _decorator;
type Page = 'menu' | 'levels' | 'garage' | 'battle';
@ccclass('GameApp')
export class GameApp extends Component {
    start(): void {
        // Canvas widgets settle after scene activation, especially when the
        // first browser frame is portrait. Reflow once after that first layout.
        this.scheduleOnce(this.onResize, 0.05);
    }
    private menuBackground?: SpriteFrame;
    private root!: Node;
    private content!: Node;
    private world?: Node;
    private battleViewport?: Node;
    private hud?: Node;
    private overlay?: Node;
    private terrain?: Graphics;
    private moving?: Graphics;
    private controls?: Graphics;
    private vitals?: { health: Label; rounds: Label; timer: Label; enemies: Label; score: Label; coins: Label; width: number };
    private buffText?: Label;
    private hp?: Graphics;
    private actors = new Map<number, Node>();
    private keys = new Set<number>();
    private router = new TouchRouter();
    private targets: Target[] = [];
    private battle?: Battle;
    private audio!: AudioDirector;
    private revisit!: RevisitRewards;
    private revisitModal?: 'intro' | RevisitMission;
    private settingsOpen = false;
    private revisitNotice = '';
    private revisitRefreshQueued = false;
    private page: Page = 'menu';
    private paused = false;
    private suspended = false;
    private rotatedCanvas = false;
    private accumulator = 0;
    private resultShown = false;
    private rewardPending = false;
    private idleSeconds = 0;
    private repairLabel?: Label;
    private supplyButton?: Node;
    private supplyTarget?: Target;
    private noticeUntil = 0;
    private readonly interstitial = new InterstitialAd();
    private adNotice = '';
    private lastEffect = 0;
    private terrainSignature = '';
    private w = 648;
    private h = 1152;
    private inset = { left: 20, right: 20, top: 8, bottom: 14 };
    private camera = new Vec();
    private levelOffset = 0;
    private levelScale = 1;
    private levelViewport = { left: 0, top: 0, width: 0, height: 0 };
    private levelPointer?: { id: number; startY: number; startOffset: number; moved: boolean };
    private levelCards: Array<{ node: Node; target: Target; row: number }> = [];
    private levelScrollbar?: Graphics;
    private levelListHeight = 700;
    private garageSlot: EquipmentSlot = 'turret';
    private garageSheet = false;
    private garageOffsets = new Map<EquipmentSlot, number>();
    private readonly pressNodes = new Map<string, Node>();
    private readonly slots: EquipmentSlot[] = ['turret','loader','tracks','armor','shield','stealth','repair','paint'];
    private readonly partFrames: SpriteFrame[] = [];
    private garagePreview?: Loadout;
    private garageSelectedId = 'standard';
    private toast = '';
    private mouseDown = false;
    private touchActive = new Set<number>();
    private lastTouchAt = 0;
    private readonly onResize = () => this.resize();
    private readonly onHide = () => { this.suspended = true; this.resetInput(); this.audio.pause(); if (!this.rewardPending && !this.interstitial.busy && this.page === 'battle' && !this.battle?.result)
        this.showPause(); };
    private readonly onShow = () => { this.suspended = false; this.audio.resume(); this.resize(); this.revisit.refresh(); };
    onLoad(): void {
        macro.ENABLE_MULTI_TOUCH = true;
        installStorage(sys.localStorage);
        loadLanguage(miniGame(), (globalThis as any).navigator?.language || sys.languageCode);
        this.audio = new AudioDirector(this.node);
        this.revisit = new RevisitRewards(() => { const g = globalThis as any; return g.TTMinis?.game ?? g.tt; }, message => {
            if (message) this.revisitNotice = message;
            this.queueRevisitRefresh();
        });
        this.root = node(this.node, 'IronVectorRoot');
        this.content = node(this.root, 'Content');
        resources.load('images/garage-parts/texture', Texture2D, (err, texture) => {
            if (err || !this.isValid || !(texture instanceof Texture2D)) return;
            // The last two loader cells hold the first two paint cans.
            const rows = [0, 155, 317, 467, 624, 774, 919, 1076, 1254];
            for (let i = 0; i < 64; i++) {
                const row = Math.floor(i / 8), col = i % 8;
                const frame = new SpriteFrame();
                frame.texture = texture;
                frame.rect = new Rect(Math.round(col * texture.width / 8) + 2, Math.round(rows[row] * texture.height / 1254) + 2,
                    Math.floor(texture.width / 8) - 4, Math.floor((rows[row+1] - rows[row]) * texture.height / 1254) - 4);
                this.partFrames.push(frame);
            }
            if (this.page === 'garage') this.showGarage();
        });
        resources.load('images/menu-portrait-flat/spriteFrame', SpriteFrame, (err, frame) => {
            if (err || !frame || !this.isValid) return;
            this.menuBackground = frame;
            const sprite = this.content.getChildByName('MainMenu')?.getChildByName('MenuArtwork')?.getComponent(Sprite);
            if (sprite) { sprite.spriteFrame = frame; sprite.sizeMode = Sprite.SizeMode.CUSTOM; }
        });
        input.on(Input.EventType.TOUCH_START, this.touchStart, this);
        input.on(Input.EventType.TOUCH_MOVE, this.touchMove, this);
        input.on(Input.EventType.TOUCH_END, this.touchEnd, this);
        input.on(Input.EventType.TOUCH_CANCEL, this.touchCancel, this);
        input.on(Input.EventType.MOUSE_DOWN, this.mouseStart, this);
        input.on(Input.EventType.MOUSE_MOVE, this.mouseMove, this);
        input.on(Input.EventType.MOUSE_UP, this.mouseEnd, this);
        input.on(Input.EventType.MOUSE_WHEEL, this.mouseWheel, this);
        input.on(Input.EventType.KEY_DOWN, this.keyDown, this);
        input.on(Input.EventType.KEY_UP, this.keyUp, this);
        view.on('canvas-resize', this.onResize);
        game.on(Game.EVENT_HIDE, this.onHide);
        game.on(Game.EVENT_SHOW, this.onShow);
        const api = miniGame();
        api?.onHide?.(this.onHide);
        api?.onShow?.(this.onShow);
        api?.setKeepScreenOn?.({ keepScreenOn: true });
        this.resize();
        const level = launchLevel();
        if (level)
            this.startBattle(level);
        else
            this.showMenu();
        this.revisit.refresh();
    }
    onDestroy(): void {
        for (const frame of this.partFrames) frame.destroy();
        this.interstitial.dispose();
        input.off(Input.EventType.TOUCH_START, this.touchStart, this);
        input.off(Input.EventType.TOUCH_MOVE, this.touchMove, this);
        input.off(Input.EventType.TOUCH_END, this.touchEnd, this);
        input.off(Input.EventType.TOUCH_CANCEL, this.touchCancel, this);
        input.off(Input.EventType.MOUSE_DOWN, this.mouseStart, this);
        input.off(Input.EventType.MOUSE_MOVE, this.mouseMove, this);
        input.off(Input.EventType.MOUSE_UP, this.mouseEnd, this);
        input.off(Input.EventType.MOUSE_WHEEL, this.mouseWheel, this);
        input.off(Input.EventType.KEY_DOWN, this.keyDown, this);
        input.off(Input.EventType.KEY_UP, this.keyUp, this);
        view.off('canvas-resize', this.onResize);
        game.off(Game.EVENT_HIDE, this.onHide);
        game.off(Game.EVENT_SHOW, this.onShow);
        const api = miniGame();
        api?.offHide?.(this.onHide);
        api?.offShow?.(this.onShow);
        this.resetInput();
        this.revisit.dispose();
        this.audio.destroy();
    }
    private resize(): void {
        const frame = view.getFrameSize();
        // The platform receives portrait orientation in game.json. If it still
        // presents a landscape canvas, rotate the complete scene as a fallback.
        this.rotatedCanvas = frame.width > frame.height;
        const aspect = this.rotatedCanvas ? frame.width / Math.max(1, frame.height) : frame.height / Math.max(1, frame.width);
        // On short or tablet screens, keep all portrait controls visible.
        const policy = aspect < GAME_HEIGHT / GAME_WIDTH ? ResolutionPolicy.SHOW_ALL : this.rotatedCanvas ? ResolutionPolicy.FIXED_HEIGHT : ResolutionPolicy.FIXED_WIDTH;
        if (this.rotatedCanvas) view.setDesignResolutionSize(GAME_HEIGHT, GAME_WIDTH, policy);
        else view.setDesignResolutionSize(GAME_WIDTH, GAME_HEIGHT, policy);
        const size = view.getVisibleSize();
        this.w = this.rotatedCanvas ? size.height : size.width;
        this.h = this.rotatedCanvas ? size.width : size.height;
        this.inset = this.rotatedCanvas ? portraitSafeInsetsOnLandscape(this.w, this.h) : safeInsets(this.w, this.h);
        this.content.active = true;
        this.root.angle = this.rotatedCanvas ? -90 : 0;
        if (this.rotatedCanvas) this.root.setPosition(this.h / 2, this.w / 2);
        else this.root.setPosition(-this.w / 2, this.h / 2);
        this.root.getComponent(UITransform)!.setContentSize(this.w, this.h);
        this.resetInput();
        if (this.page === 'battle' && this.battle) {
            this.layoutBattleViewport();
            this.createHud();
            this.renderBattle();
            if (this.battle.result)
                this.showResult(this.battle.result);
            else if (this.paused)
                this.showPause();
        }
        else if (this.page === 'levels')
            this.showLevels();
        else if (this.page === 'garage')
            this.showGarage();
        else
            this.showMenu();
    }
    private minimumTapSize(): number { const frame = view.getFrameSize(); return 44 * this.w / Math.max(1, this.rotatedCanvas ? frame.height : frame.width); }
    private point(event: EventTouch | EventMouse): Point { const p = event.getUILocation(); const local = this.root.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(p.x, p.y, 0)); return { x: local.x, y: -local.y }; }
    private startPointer(id: number, p: Point): void {
        if (this.rewardPending || this.interstitial.busy) return;
        this.idleSeconds = 0;
        if (this.listActive() && !this.levelPointer && this.inLevelViewport(p))
            this.levelPointer = { id, startY: p.y, startOffset: this.levelOffset, moved: false };
        this.router.down(id, p);
    }
    private movePointer(id: number, p: Point): void {
        const gesture = this.levelPointer;
        if (gesture && gesture.id === id) {
            const travel = p.y - gesture.startY;
            if (!gesture.moved && Math.abs(travel) >= 12 * this.levelScale) {
                gesture.moved = true; this.router.up(id, p, true);
            }
            if (gesture.moved) this.setLevelOffset(gesture.startOffset - travel / this.levelScale);
        }
        this.router.move(id, p);
    }
    private endPointer(id: number, p: Point, cancelled = false): void {
        const gesture = this.levelPointer;
        const dragged = gesture?.id === id && gesture.moved;
        if (gesture?.id === id) this.levelPointer = undefined;
        this.router.up(id, p, cancelled || dragged);
    }
    private touchStart(e: EventTouch): void {
        this.lastTouchAt = Date.now(); const id = e.getID(); if (id === null) return;
        this.touchActive.add(id); this.audio.unlock();
        if (!this.suspended) this.startPointer(id, this.point(e));
    }
    private touchMove(e: EventTouch): void { this.lastTouchAt = Date.now(); const id = e.getID(); if (id !== null) this.movePointer(id, this.point(e)); }
    private touchEnd(e: EventTouch): void { this.lastTouchAt = Date.now(); const id = e.getID(); if (id === null) return; this.touchActive.delete(id); this.endPointer(id, this.point(e)); }
    private touchCancel(e: EventTouch): void { const id = e.getID(); if (id === null) return; this.touchActive.delete(id); this.endPointer(id, this.point(e), true); }
    private mouseStart(e: EventMouse): void {
        if (e.getButton() !== EventMouse.BUTTON_LEFT || this.touchActive.size || Date.now() - this.lastTouchAt < 700) return;
        this.audio.unlock(); this.mouseDown = true;
        if (!this.suspended) this.startPointer(-1, this.point(e));
    }
    private mouseMove(e: EventMouse): void { if (this.mouseDown) this.movePointer(-1, this.point(e)); }
    private mouseEnd(e: EventMouse): void { if (e.getButton() !== EventMouse.BUTTON_LEFT || !this.mouseDown) return; this.mouseDown = false; this.endPointer(-1, this.point(e)); }
    private mouseWheel(e: EventMouse): void {
        if (this.listActive() && !this.suspended && this.inLevelViewport(this.point(e)))
            this.setLevelOffset(this.levelOffset - e.getScrollY() * 0.8 / this.levelScale);
    }
    private listActive(): boolean { return this.page === 'levels' || (this.page === 'garage' && !this.garageSheet); }
    private inLevelViewport(p: Point): boolean {
        const v = this.levelViewport;
        return p.x >= v.left && p.x <= v.left + v.width && p.y >= v.top && p.y <= v.top + v.height;
    }
    private keyDown(e: EventKeyboard): void { if (this.rewardPending || this.interstitial.busy || this.keys.has(e.keyCode))
        return; this.audio.unlock(); this.keys.add(e.keyCode);
        if (this.page === 'menu' && !this.suspended) {
            if (this.settingsOpen) {
                if (e.keyCode === KeyCode.ESCAPE) { this.settingsOpen = false; this.showMenu(); }
                return;
            }
            if (e.keyCode === KeyCode.SPACE) this.startBattle(getUnlockedLevel());
            else if (e.keyCode === KeyCode.KEY_G) this.showGarage();
            return;
        }
        if ((this.page === 'levels' || this.page === 'garage') && !this.suspended) {
            if (e.keyCode === KeyCode.ESCAPE) {
                if (this.page === 'garage' && this.garageSheet) this.closePart(); else this.showMenu();
            } else if (this.listActive() && e.keyCode === KeyCode.ARROW_UP) this.setLevelOffset(this.levelOffset - 112);
            else if (this.listActive() && e.keyCode === KeyCode.ARROW_DOWN) this.setLevelOffset(this.levelOffset + 112);
            return;
        }
        if (this.page !== 'battle' || this.suspended || this.battle?.result)
        return; if (this.paused && e.keyCode === KeyCode.KEY_R) {
        this.startBattle(this.battle!.level);
    }
    else if (this.paused && e.keyCode === KeyCode.KEY_H) {
        this.showMenu();
    }
    else if (e.keyCode === KeyCode.ESCAPE) {
        if (this.paused)
            this.resume();
        else
            this.pauseWithAd();
    }
    else if (!this.paused) {
        if (e.keyCode === KeyCode.KEY_Q)
            this.battle?.useSkill('shield');
        if (e.keyCode === KeyCode.KEY_E)
            this.battle?.useSkill('stealth');
        if (e.keyCode === KeyCode.KEY_R)
            this.battle?.useSkill('repair');
    } }
    private keyUp(e: EventKeyboard): void { this.keys.delete(e.keyCode); }
    private resetInput(): void { this.levelPointer = undefined; this.router.reset(); this.keys.clear(); this.touchActive.clear(); this.mouseDown = false; this.accumulator = 0; this.battle?.player.setVelocity(0, 0); }
    private clear(page: Page): void {
        this.pressNodes.clear();
        this.resetInput();
        this.page = page;
        this.idleSeconds = 0; this.adNotice = '';
        this.paused = false;
        this.content.destroyAllChildren();
        this.world = undefined;
        this.battleViewport = undefined;
        this.overlay = undefined;
        this.hud = undefined;
        this.controls = undefined;
        this.moving = undefined;
        this.terrain = undefined;
        this.hp = undefined;
        this.actors.clear();
        this.targets = [];
        this.router.setTargets([]);
        this.router.joystickEnabled = false;
    }
    private background(): void { const g = node(this.content, 'Background').addComponent(Graphics); rect(g, 0, 0, this.w, this.h, 0x0b110e); for (let x = 0; x < this.w; x += 64)
        line(g, x, 0, x, this.h, 0x1a2a20, 1); for (let y = 0; y < this.h; y += 64)
        line(g, 0, y, this.w, y, 0x1a2a20, 1); }
    private button(parent: Node, id: string, title: string, x: number, y: number, w: number, h: number, action: () => void, accent = 0xd7ac5b): Node {
        const n = panel(parent, x, y, w, h, 0x1b2b22, accent);
        n.name = id;
        text(n, title, 0, 0, Math.min(21, h * 0.33), accent, w - 20);
        // All hit testing uses the same logical UI coordinates as rendering.
        const pos = this.root.getComponent(UITransform)!.convertToNodeSpaceAR(n.worldPosition);
        this.targets.push({ id, x: pos.x, y: -pos.y, width: w, height: h, onClick: () => { this.audio.play('ui-click'); action(); } });
        return n;
    }
    private commit(): void { this.router.setTargets(this.targets); }
    private title(name: string, subtitle: string): void { text(this.content, name, this.w / 2, 70, 40, 0xe7c477); text(this.content, subtitle, this.w / 2, 111, 15, 0x95b49b); }
    private showMenu(): void {
        const fromBattle = this.page === 'battle' && !this.rewardPending;
        this.clear('menu'); this.battle = undefined; this.audio.playMusic('music-menu');
        const p = node(this.content, 'MainMenu'), w = this.w, h = this.h, cx = w / 2;
        const g = node(p, 'Backdrop').addComponent(Graphics);
        rect(g, 0, 0, w, h, 0x101b15);
        const artwork = node(p, 'MenuArtwork', cx, h / 2, Math.max(w, h * .49), h);
        const sprite = artwork.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        if (this.menuBackground) { sprite.spriteFrame = this.menuBackground; sprite.sizeMode = Sprite.SizeMode.CUSTOM; }
        const details = node(p, 'MenuDetails').addComponent(Graphics);
        const top = Math.max(this.inset.top + 60, h * .105), unlocked = getUnlockedLevel();
        const gear = this.command(p, 'settings', '', this.inset.left + 60, this.inset.top + 60, 88, 88, 1, () => {
            this.settingsOpen = true; this.showMenu();
        }).getComponent(Graphics)!;
        for (let i = 0; i < 32; i++) {
            const angle = (i - .5) * Math.PI / 16, radius = i % 4 < 2 ? 26 : 20;
            const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius;
            if (i) gear.lineTo(x, y); else gear.moveTo(x, y);
        }
        gear.close(); gear.fillColor = color(0xf2eddc); gear.fill(); circle(gear, 0, 0, 10, 0x20312e);
        const entries = (['sidebar','shortcut'] as RevisitMission[]).filter(m => this.revisit.supported(m));
        const base = h - this.inset.bottom - (entries.length ? 327 : 222);
        const title1 = text(p, 'IRON', cx, top + 70, 102, 0xd9dfcf, w - 80); title1.fontFamily = 'Impact'; title1.isBold = true;
        const title2 = text(p, 'VECTOR', cx, top + 160, 102, 0xd99b44, w - 80); title2.fontFamily = 'Impact'; title2.isBold = true;
        const tagline = text(p, 'TACTICAL ARMORED COMBAT', cx, top + 230, 20, 0xd5e3d7, w - 80); tagline.fontFamily = 'Consolas';

        const progress = UNLOCK_ALL_LEVELS ? `${t('ALL SECTORS UNLOCKED')}  ·  ${String(unlocked).padStart(2, '0')} / ${LEVELS.length}` : `${t('CAMPAIGN')}  ${String(unlocked).padStart(2, '0')} / ${LEVELS.length}`;
        const btnW = Math.min(554, w - this.inset.left - this.inset.right - 44), half = (btnW - 18) / 2;
        rect(details, cx - btnW/2, base - 144, btnW, 76, 0x07100f, 226);
        text(p, progress, cx, base - 124, 20, 0xffd387, btnW - 16).fontFamily = 'Consolas';
        text(p, `${t('GARAGE COIN')}  ${getGarageState().coins}`, cx, base - 91, 20, 0xddeae3, btnW - 20).fontFamily = 'Consolas';
        this.command(p,'play','DEPLOY',cx,base,btnW,108,1,() => this.startBattle(unlocked),true);
        this.command(p,'campaign','LEVELS',cx-half/2-9,base+119,half,94,1,() => this.showLevels());
        this.command(p,'garage','GARAGE',cx+half/2+9,base+119,half,94,1,() => this.showGarage());
        entries.forEach((mission, index) => {
            const x = cx + (entries.length === 1 ? 0 : index ? 140 : -140), y = h - this.inset.bottom - 54;
            const btn = this.pageButton(p, `revisit-${mission}`, mission === 'sidebar' ? 'PROFILE REWARD' : 'ADD HOME', x, y, 250, 64, 0x1d3027, 0xd5a34f, 0xe4d5ad, 17, 1, () => { this.revisitNotice = ''; this.revisitModal = mission; this.showMenu(); });
            if (!this.revisit.claimed(mission)) circle(btn.getComponent(Graphics)!, 108, -20, 6, 0xe76a54);
        });
        if (this.revisitNotice) text(p, this.revisitNotice, cx, h - this.inset.bottom - 100, 16, 0xe9c777, w - 60);
        if (!this.revisitModal && entries.some(m => !this.revisit.claimed(m)) && storage.getItem('iron-vector-revisit-guide-v1') !== '1') { this.revisitModal = 'intro'; storage.setItem('iron-vector-revisit-guide-v1', '1'); }
        if (this.settingsOpen) this.drawSettings(p);
        else if (this.revisitModal && entries.length) this.drawRevisitDialog(entries); else if (!entries.length) this.revisitModal = undefined;
        this.commit();
        if (fromBattle) this.interstitial.show();
    }
    private drawSettings(parent: Node): void {
        this.targets = []; this.pressNodes.clear();
        const close = () => { this.settingsOpen = false; this.showMenu(); };
        const shade = node(parent, 'SettingsBackdrop', this.w/2, this.h/2);
        rect(shade.addComponent(Graphics), -this.w/2, -this.h/2, this.w, this.h, 0x010909, 184);
        this.pageTarget(shade, 'dismiss-settings', this.w, this.h, 1, close);
        this.pressNodes.delete('dismiss-settings');
        const panel = this.box(shade, 'SettingsPanel', 0, 0, 560, 578, 0x11211e, 0x83988d);
        this.targets.push({id:'settings-body', x:this.w/2, y:this.h/2, width:560, height:578, onClick:()=>{}});
        rect(panel.getComponent(Graphics)!, -280, -289, 560, 5, 0xffbd55);
        this.menuText(panel, 'SETTINGS', -244, -222, 42, 0xffcb71, 370, 'Impact');
        this.command(panel, 'close-settings', '×', 216, -222, 84, 82, 1, close);
        const sound = this.box(panel, 'Sound', 0, -90, 492, 100, 0x20322e, 0x547064);
        this.menuText(sound, this.audio.muted ? 'SOUND OFF' : 'SOUND ON', -216, 0, 26, 0xf0f4ec, 295, 'Arial', true);
        const g = sound.getComponent(Graphics)!;
        rect(g, 112, -26, 106, 52, this.audio.muted ? 0x596963 : 0xffbd55, 255, 26);
        circle(g, this.audio.muted ? 139 : 191, 0, 20, this.audio.muted ? 0xffffff : 0x19251f);
        this.pageTarget(sound, 'toggle-sound', 492, 100, 1, () => { this.audio.toggle(); this.showMenu(); });
        this.menuText(panel, 'LANGUAGE', -244, 12, 22, 0xb6c9c1, 470, 'Consolas');
        const names = { auto: 'Automatic', en: 'English', id: 'Indonesia', pt: 'Português' };
        choices.forEach((choice, i) => {
            const active = preference === choice;
            this.pageButton(panel, `language-${choice}`, names[choice], i%2 ? 128 : -128, 93 + Math.floor(i/2)*108,
                236, 90, active ? 0xffbd55 : 0x20322e, active ? 0xffdb96 : 0x648579,
                active ? 0x101915 : 0xe4eee6, 26, 1, () => {
                    loadLanguage(miniGame(), (globalThis as any).navigator?.language || sys.languageCode, choice);
                    this.showMenu();
                });
        });
    }
    private queueRevisitRefresh(): void {
        if (this.revisitRefreshQueued) return;
        this.revisitRefreshQueued = true;
        const refresh = () => {
            if (this.touchActive.size || this.mouseDown) { this.scheduleOnce(refresh, 0.1); return; }
            this.revisitRefreshQueued = false;
            if (!this.suspended && this.page === 'menu') this.showMenu();
        };
        this.scheduleOnce(refresh, 0.05);
    }
    private drawRevisitDialog(available: RevisitMission[]): void {
        this.targets = [];
        const backdrop = node(this.content, 'RevisitGuide'); rect(backdrop.addComponent(Graphics), 0, 0, this.w, this.h, 0x020604, 220);
        const scale = Math.min(1, (this.w - this.inset.left - this.inset.right - 20) / 580, (this.h - this.inset.top - this.inset.bottom - 20) / 620);
        const frame = node(backdrop, 'RevisitFrame', this.w / 2, this.h / 2); frame.setScale(scale, scale, 1);
        this.box(frame, 'GuideFrame', 0, 0, 580, 620, 0x101914, 0xd5a34f, 220);
        const kind = this.revisitModal!, heading = kind === 'intro' ? 'REVISIT REWARDS' : kind === 'sidebar' ? 'PROFILE REWARD' : 'ADD TO HOME';
        const title = text(frame, heading, 0, -230, 34, 0xe0e7d9, 510); title.fontFamily = 'Impact';
        const close = () => { this.revisitModal = undefined; this.revisitNotice = ''; this.showMenu(); };
        this.pageButton(frame, 'revisit-close', '×', 248, -265, 62, 62, 0x1b2a23, 0x758a7a, 0xdde4d5, 28, scale, close);
        if (kind === 'intro') {
            text(frame, t('Earn {0} coins for each mission.').replace('{0}', String(REVISIT_REWARD_COINS)), 0, -155, 21, 0xc3d0c1, 500);
            text(frame, 'Choose an option to see the steps.', 0, -110, 19, 0x9daf9f, 500);
            available.forEach((mission, i) => this.pageButton(frame, `guide-${mission}`, mission === 'sidebar' ? 'PROFILE REWARD' : 'ADD TO HOME', 0, -15 + i * 90, 440, 72, 0x344b3d, 0xd5a34f, 0xe4e8da, 22, scale, () => { this.revisitModal = mission; this.showMenu(); }, 'Impact'));
            this.pageButton(frame, 'guide-later', 'MAYBE LATER', 0, 220, 340, 70, 0x1b2a23, 0x68796b, 0xbac7ba, 19, scale, close);
        } else {
            const claimed = this.revisit.claimed(kind);
            const lines = kind === 'sidebar' ? ['1. Tap GET STARTED.', '2. Open Iron Vector from your', '    TikTok profile sidebar.', '3. Return to collect your reward.'] : ['1. Tap ADD NOW.', '2. Follow the TikTok steps to add', '    the game to your home screen.', '3. Return to collect your reward.'];
            lines.forEach((value, i) => this.menuText(frame, value, -235, -154 + i * 43, 21, 0xc3d0c1, 470, 'Arial'));
            text(frame, claimed ? 'REWARD CLAIMED' : `${t('REWARD')}: ${REVISIT_REWARD_COINS} ${t('COINS')}`, 0, 52, 20, claimed ? 0x8fd0ae : 0xe5bf68, 450);
            this.pageButton(frame, 'revisit-start', kind === 'sidebar' ? 'GET STARTED' : 'ADD NOW', 0, 126, 440, 72, 0xd49a45, 0xffd276, 0x111713, 22, scale, () => { close(); this.revisit.start(kind); }, 'Impact');
            this.pageButton(frame, 'revisit-check', claimed ? 'CLAIMED' : 'CHECK REWARD', 0, 214, 440, 72, 0x344b3d, 0x93a696, 0xe1e7da, 20, scale, claimed ? undefined : () => { this.revisitNotice = ''; this.revisit.refresh(true, kind); }, 'Impact');
            if (this.revisitNotice) text(frame, this.revisitNotice, 0, 280, 15, 0xe5bf68, 530);
        }
        const minTap = this.minimumTapSize(); for (const target of this.targets) { target.width = Math.max(target.width, minTap); target.height = Math.max(target.height, minTap); }
    }
    private menuText(parent: Node, value: string, x: number, y: number, size: number, tint: number, width: number, family: string, bold = false, outline = false): Label {
        const label = text(parent, value, x, y, size, tint, width);
        label.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
        label.horizontalAlign = Label.HorizontalAlign.LEFT;
        label.fontFamily = family;
        label.isBold = bold;
        if (outline) {
            const stroke = label.node.addComponent(LabelOutline);
            stroke.color = color(0x080c0a);
            stroke.width = 6;
        }
        return label;
    }

    private menuTrackedText(parent: Node, value: string, x: number, y: number, size: number, tint: number, tracking: number): void {
        // System-font Labels do not implement spacingX; use Cocos' shared
        // character cache to reproduce Phaser's monospace letter spacing.
        value = t(value);
        const run = node(parent, 'TrackedText', x, y);
        const advance = size * 0.55 + tracking;
        for (let index = 0; index < value.length; index++) {
            if (value[index] === ' ') continue;
            const glyph = this.menuText(run, value[index], index * advance, 0, size, tint, size * 1.2, 'Consolas');
            glyph.cacheMode = Label.CacheMode.CHAR;
        }
    }

    private menuButton(parent: Node, id: string, title: string, x: number, y: number, w: number, h: number, fill: number, border: number, foreground: number, size: number, scale: number, action: () => void): void {
        const button = node(parent, id, x, y, w, h);
        const g = button.addComponent(Graphics);
        rect(g, -w / 2, -h / 2, w, h, fill, 250);
        g.strokeColor = color(border, id === 'play' ? 128 : 180);
        g.lineWidth = id === 'play' ? 3 : 2;
        g.rect(-w / 2, -h / 2, w, h);
        g.stroke();
        const label = text(button, title, 0, -2, size, foreground, w - 20);
        label.fontFamily = 'Impact';
        label.isBold = true;
        label.node.setScale(1.14, 1, 1);
        const pos = this.root.getComponent(UITransform)!.convertToNodeSpaceAR(button.worldPosition);
        this.targets.push({ id, x: pos.x, y: -pos.y, width: w * scale, height: h * scale,
            onClick: () => { this.audio.play('ui-click'); action(); } });
    }

    private drawMenuBackdrop(parent: Node, width: number, height: number): void {
        const g = node(parent, 'MenuBackdrop').addComponent(Graphics);
        // Phaser interpolates from 0x16241e to 0x080d0b over the full map height.
        const gradientHeight = Math.max(height, MAP_HEIGHT);
        for (let y = 0; y < height; y += 4) {
            const t = y / gradientHeight;
            const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
            const shade = (mix(0x16, 0x08) << 16) | (mix(0x24, 0x0d) << 8) | mix(0x1e, 0x0b);
            rect(g, 0, y, width, Math.min(4, height - y), shade);
        }
        for (let x = -gradientHeight; x < width; x += 46)
            line(g, x, 0, x + gradientHeight, gradientHeight, 0x6d8d79, 1, 26);
        for (let y = 28; y < height; y += 46)
            line(g, 0, y, width, y, 0x6d8d79, 1, 26);
        rect(g, 0, 52, 18, 188, 0xd79b45, 235);
        g.fillColor = color(0xb35c39, 189);
        g.moveTo(0, -480); g.lineTo(0, -648); g.lineTo(360, -648); g.close(); g.fill();
        g.strokeColor = color(0xd79b45, 115);
        g.lineWidth = 2;
        g.rect(66, 70 - height, width - 132, height - 140);
        g.stroke();
    }

    private drawMenuTank(parent: Node, x: number, y: number): void {
        const tank = node(parent, 'TankPreview', x, y);
        tank.angle = -0.58 * 180 / Math.PI;
        const g = tank.addComponent(Graphics);
        g.fillColor = color(0x030705, 173); g.ellipse(8, -12, 94, 71); g.fill();
        const plate = (x: number, y: number, w: number, h: number, fill: number, border: number, radius: number, lineWidth: number) => {
            rect(g, x, y, w, h, fill, 255, radius);
            g.strokeColor = color(border, 230); g.lineWidth = lineWidth;
            g.roundRect(x, -y - h, w, h, radius); g.stroke();
        };
        plate(-88, -65, 34, 130, 0x1d2a22, 0x738372, 10, 3);
        plate(54, -65, 34, 130, 0x1d2a22, 0x738372, 10, 3);
        for (let ty = -48; ty <= 48; ty += 16) {
            line(g, -84, ty, -58, ty, 0x0b100d, 3, 217);
            line(g, 58, ty, 84, ty, 0x0b100d, 3, 217);
        }
        plate(-58, -70, 116, 140, 0x405d43, 0x91a88e, 18, 4);
        g.fillColor = color(0x253a2c);
        g.moveTo(-50, 58); g.lineTo(50, 58); g.lineTo(0, 18); g.close(); g.fill();
        g.moveTo(-50, -58); g.lineTo(50, -58); g.lineTo(0, -24); g.close(); g.fill();
        line(g, -44, -48, 44, -48, 0xd8ae59, 2, 209);
        line(g, -44, 48, 44, 48, 0xd8ae59, 2, 209);
        circle(g, 0, 0, 43, 0x557553); ring(g, 0, 0, 43, 0xc6d0b8, 4, 214);
        circle(g, 0, 0, 22, 0x24372a); ring(g, 0, 0, 22, 0xd8ae59, 3, 230);
        plate(-10, -118, 20, 94, 0x4d6c4b, 0xb6c6aa, 8, 3);
        rect(g, -8, -126, 16, 18, 0xd8ae59, 255, 5);
        circle(g, -15, -12, 6, 0xf0d17d, 184);
    }
    private pageFrame(kind: 'levels' | 'garage'): { parent: Node; width: number; height: number; scale: number; left: number; top: number } {
        const left = Math.max(0, this.inset.left - 20), right = Math.max(0, this.inset.right - 20);
        const top = Math.max(0, this.inset.top - 12), bottom = Math.max(0, this.inset.bottom - 20);
        const scale = Math.min(1, (this.w - left - right) / GAME_WIDTH, (this.h - top - bottom) / GAME_HEIGHT);
        const width = (this.w - left - right) / scale, height = (this.h - top - bottom) / scale;
        const parent = node(this.content, kind === 'garage' ? 'GaragePage' : 'LevelSelectPage', left, top);
        parent.setScale(scale, scale, 1);
        const g = node(parent, 'Backdrop').addComponent(Graphics);
        if (kind === 'garage') {
            rect(g, 0, 0, width, height, 0x09100d);
            g.fillColor = color(0x101914); g.moveTo(0, 0); g.lineTo(width * 0.46, 0); g.lineTo(0, -height); g.close(); g.fill();
            for (let x = -height; x < width; x += 40) line(g, x, 0, x + height, height, 0x7b9183, 1, 20);
            for (let y = 88; y < height; y += 40) line(g, 0, y, width, y, 0x7b9183, 1, 20);
            rect(g, 0, 0, 8, 76, 0xd5a34f, 230); line(g, 20, 78, width - 20, 78, 0xb0bdae, 1, 56);
        } else {
            for (let y = 0; y < height; y += 4) {
                const t = y / Math.max(height, MAP_HEIGHT);
                const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
                rect(g, 0, y, width, Math.min(4, height - y), (mix(23, 7) << 16) | (mix(35, 11) << 8) | mix(30, 9));
            }
            for (let x = -MAP_HEIGHT; x < width; x += 42) line(g, x, 0, x + MAP_HEIGHT, MAP_HEIGHT, 0x78907f, 1, 23);
            g.strokeColor = color(0xd49a46, 72); g.lineWidth = 2; g.rect(32, 24 - height, width - 64, height - 48); g.stroke();
        }
        return { parent, width, height, scale, left, top };
    }
    private box(parent: Node, name: string, x: number, y: number, w: number, h: number, fill: number, border: number, alpha = 150): Node {
        const n = node(parent, name, x, y, w, h), g = n.addComponent(Graphics);
        rect(g, -w / 2, -h / 2, w, h, fill);
        g.strokeColor = color(border, alpha); g.lineWidth = 1; g.rect(-w / 2, -h / 2, w, h); g.stroke();
        return n;
    }
    private command(parent: Node, id: string, title: string, x: number, y: number, w: number, h: number, scale: number, action?: () => void, primary = false): Node {
        const n = node(parent, id, x, y, w, h), g = n.addComponent(Graphics);
        const ink = !action ? 0x9daea6 : primary ? 0x211a0f : 0xeaf2e8;
        const a = w/2, b = h/2;
        const plate = (offset: number, fill: number, edge: number) => {
            g.moveTo(-a, b-14-offset); g.lineTo(-a+14,b-offset); g.lineTo(a,b-offset);
            g.lineTo(a,-b+14-offset); g.lineTo(a-14,-b-offset); g.lineTo(-a,-b-offset); g.close();
            g.fillColor = color(fill); g.fill(); g.strokeColor = color(edge); g.lineWidth = 2; g.stroke();
        };
        plate(5, primary ? 0xa55921 : 0x0a100f, 0x080e0d);
        plate(0, primary ? 0xffb946 : 0x20312e, primary ? 0xffdf98 : 0x728d82);
        line(g,-a+18,-b+5,a-5,-b+5,0xffffff,2,primary ? 110 : 35);
        if (id === 'play') for (const side of [-1,1]) for (let i=0; i<3; i++) {
            const u = side*(a-42-i*20);
            line(g,u,-19,u+side*13,0,ink,7,180-i*45); line(g,u+side*13,0,u,19,ink,7,180-i*45);
        }
        const back = id === 'back';
        if (back) { line(g,15,0,-17,0,ink,5); line(g,-18,0,-2,-16,ink,5); line(g,-18,0,-2,16,ink,5); }
        else {
            const icon = id === 'campaign' || id === 'garage';
            if (id === 'campaign') for (let i=-1;i<=1;i++) { rect(g,-a+26,i*12-3,6,6,0xffca70); rect(g,-a+38,i*12-3,25,6,0xffca70); }
            if (id === 'garage') for (let i=-1;i<=1;i++) { line(g,-a+26,i*13,-a+62,i*13,0xffca70,3); rect(g,-a+(i===0?46:32),i*13-5,8,10,0xffca70); }
            const l = text(n,title,icon?24:0,0,id==='play'?46:29,ink,w-(icon?86:id==='play'?190:30)); l.fontFamily='Impact'; l.isBold=true;
        }
        if (action) this.pageTarget(n,id,w,h,scale,action);
        return n;
    }
    private pageTarget(n: Node, id: string, w: number, h: number, scale: number, action: () => void): Target {
        if (this.page === 'garage' || this.page === 'menu') this.pressNodes.set(id, n);
        const pos = this.root.getComponent(UITransform)!.convertToNodeSpaceAR(n.worldPosition);
        const target: Target = { id, x: pos.x, y: -pos.y, width: w * scale, height: h * scale,
            onClick: () => { this.audio.play('ui-click'); action(); } };
        this.targets.push(target); return target;
    }
    private pageButton(parent: Node, id: string, title: string, x: number, y: number, w: number, h: number, fill: number, border: number, foreground: number, size: number, scale: number, action?: () => void, family = 'Arial'): Node {
        const n = this.box(parent, id, x, y, w, h, fill, border, 190);
        const label = text(n, title, 0, 0, size, foreground, w - 12); label.fontFamily = family;
        if (action) this.pageTarget(n, id, w, h, scale, action);
        return n;
    }
    private showLevels(): void {
        const entering = this.page !== 'levels';
        if (entering) this.levelOffset = 0;
        this.clear('levels'); this.audio.playMusic('music-menu'); this.background();
        const p = this.content, cx = this.w / 2, width = Math.min(560, this.w - this.inset.left - this.inset.right - 32);
        const top = this.inset.top + 170, bottom = this.h - this.inset.bottom - 112;
        this.levelListHeight = Math.max(220, bottom - top); this.levelScale = 1;
        this.levelViewport = { left: cx - width / 2, top, width, height: this.levelListHeight };
        const title = text(p, 'SELECT SECTOR', cx, this.inset.top + 66, 48, 0xe1e6d8, this.w - 60); title.fontFamily = 'Impact';
        const progress = getCampaignProgress(); text(p, `${progress.filter(v => v.cleared).length} / ${LEVELS.length} ${t('CLEARED')}`, cx, this.inset.top + 124, 18, 0xd49a46, 400).fontFamily = 'Consolas';
        const clip = node(p, 'SectorList', cx, top + this.levelListHeight / 2, width, this.levelListHeight); clip.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
        this.levelCards = [];
        LEVELS.forEach((level, index) => {
            const state = progress[index], accent = !state.unlocked ? 0x465149 : state.cleared ? 0xd5a246 : 0x6fc5bb;
            const card = this.box(clip, `Sector-${level.id}`, 0, -this.levelListHeight / 2 + 49 + index * 112, width - 4, 98, state.unlocked ? 0x111a16 : 0x0d120f, accent, 199);
            rect(card.getComponent(Graphics)!, -(width - 4) / 2 + 2, -49, 8, 98, accent);
            this.menuText(card, String(level.id).padStart(2, '0'), -width / 2 + 28, -3, 39, 0xe0e5d8, 65, 'Impact');
            this.menuText(card, state.unlocked ? levelTitle(level.name) : 'CLASSIFIED', -width / 2 + 105, -11, 20, 0xd9dfd2, width - 130, 'Consolas', true);
            this.menuText(card, state.cleared ? 'CLEARED' : state.unlocked ? 'READY' : 'LOCKED', -width / 2 + 105, 24, 15, accent, 200, 'Consolas');
            if (state.cleared) this.menuText(card, '★'.repeat(state.stars) + '☆'.repeat(3 - state.stars), width / 2 - 110, 24, 20, 0xffd05c, 90, 'Georgia');
            const target = this.pageTarget(card, `level-${level.id}`, width - 4, 98, 1, () => this.startBattle(level.id)); target.enabled = state.unlocked;
            this.levelCards.push({ node: card, target, row: index });
        });
        this.levelScrollbar = node(p, 'Scrollbar', cx + width / 2 + 8, top).addComponent(Graphics);
        this.pageButton(p, 'back', 'BACK TO HQ', cx, this.h - this.inset.bottom - 55, Math.min(400, this.w - 60), 76, 0x34453c, 0x82988a, 0xd9e0d3, 24, 1, () => this.showMenu(), 'Impact');
        this.setLevelOffset(this.levelOffset); this.commit();
        if (entering) this.interstitial.show();
    }
    private setLevelOffset(value: number): void {
        const garage = this.page === 'garage', stride = garage ? 256 : 112, cardHeight = garage ? 240 : 98;
        const rows = garage ? Math.ceil(this.levelCards.length / 2) : LEVELS.length;
        const contentHeight = rows * stride, height = this.levelListHeight, max = Math.max(0, contentHeight - height);
        this.levelOffset = clamp(value, 0, max); const v = this.levelViewport;
        if (garage) this.garageOffsets.set(this.garageSlot, this.levelOffset);
        for (const card of this.levelCards) {
            const y = card.row * stride - this.levelOffset;
            card.node.setPosition(card.node.position.x, height / 2 - y - cardHeight / 2);
            const top = Math.max(0, y), bottom = Math.min(height, y + cardHeight);
            card.node.active = bottom > top; card.target.y = v.top + (top + bottom) * this.levelScale / 2;
            card.target.height = Math.max(0, bottom - top) * this.levelScale;
            if (garage) card.target.enabled = bottom - top >= 36;
        }
        if (this.levelScrollbar) { const g = this.levelScrollbar; g.clear(); rect(g, 0, 0, 6, height, 0x34463a, 180, 3); const handle = Math.max(42, height * height / contentHeight); if (max > 0) rect(g, 0, (height - handle) * this.levelOffset / max, 6, handle, 0xd5a246, 242, 3); }
    }
    private partImage(parent: Node, slot: EquipmentSlot, index: number, x: number, y: number, size: number): void {
        const cell = slot === 'paint' ? (index < 2 ? 14 + index : 54 + index) : this.slots.indexOf(slot) * 8 + index;
        const frame = this.partFrames[cell];
        if (!frame) return;
        const ratio = size / Math.max(frame.rect.width, frame.rect.height);
        const icon = node(parent, 'PartArt', x, y, frame.rect.width * ratio, frame.rect.height * ratio);
        const sprite = icon.addComponent(Sprite); sprite.sizeMode = Sprite.SizeMode.CUSTOM; sprite.spriteFrame = frame;
    }
    private closePart(): void {
        this.garageSheet = false; this.toast = ''; this.showGarage();
    }
    private showGarage(): void {
        const state = getGarageState();
        if (this.page !== 'garage') {
            this.garageSlot = 'turret'; this.garageSheet = false; this.garageOffsets.clear(); this.toast = '';
        }
        const slot = this.garageSlot, items = ACCESSORIES[slot];
        if (!this.garageSheet) this.garageSelectedId = state.equipped[slot];
        const selected = Math.max(0, items.findIndex(it => it.id === this.garageSelectedId));
        this.garagePreview = { ...state.equipped, [slot]: items[selected].id };
        this.clear('garage'); this.audio.playMusic('music-menu'); this.background();
        const {parent:p, width:w, height, scale, left, top} = this.pageFrame('garage');
        const cx = w / 2, previewY = 238, mid = cx - 172;
        this.command(p,'back','BACK TO HQ',68,56,96,80,scale,() => this.showMenu());
        text(p,'TANK GARAGE',cx,56,38,0xe9ede4,w-300).fontFamily='Impact';
        const coin = node(p,'Balance',w-124,56).addComponent(Graphics);
        circle(coin,0,0,15,0xffc257); ring(coin,0,0,11,0xa86923,2);
        text(p,String(state.coins),w-64,56,25,0xffd782,84).fontFamily='Consolas';
        this.box(p,'PreviewPanel',cx,previewY,w-40,252,0x0e1916,0x53675e);
        const pad = node(p,'PreviewPad',mid,previewY).addComponent(Graphics);
        ring(pad,0,0,103,0x567665,2,130); ring(pad,0,0,84,0x567665,1,120);
        line(pad,-114,0,114,0,0x567665,1,120); line(pad,0,-114,0,114,0x567665,1,120);
        const preview = node(p, 'TankPreview', mid, previewY + 10);
        preview.angle = 0.28 * 180 / Math.PI;
        preview.setScale(.82, .82, 1);
        this.drawPlayerTank(preview.addComponent(Graphics), this.garagePreview);
        const profile = getCombatProfile(this.garagePreview!), saved = getCombatProfile(state.equipped), sx = cx - 32;
        const stats: Array<{ label: string; key: keyof CombatProfile; unit: string; decimals?: number }> = [
            {label:'HP',key:'health',unit:''},{label:'ATK',key:'attack',unit:''},{label:'RATE',key:'fireRate',unit:'/s',decimals:1},{label:'AMMO',key:'magazineCapacity',unit:''},
            {label:'RELOAD',key:'reloadRate',unit:'/s',decimals:1},{label:'SPEED',key:'speed',unit:''},{label:'DEF',key:'defense',unit:'%'},{label:'TURN',key:'turnRate',unit:'°/s'}];
        this.menuText(p, 'COMBAT STATS', sx, previewY - 103, 18, 0xdbe3d6, 220, 'Arial');
        stats.forEach((row, i) => { const val = Number(profile[row.key]), delta = val - Number(saved[row.key]), y = previewY - 70 + i * 25;
            this.menuText(p, row.label, sx, y, 19, 0xbbcabd, 90, 'Arial');
            this.menuText(p, `${val.toFixed(row.decimals ?? 0)}${row.unit}${Math.abs(delta) < .01 ? '' : ` (${delta > 0 ? '+' : ''}${delta.toFixed(row.decimals ?? 0)})`}`, sx + 92, y, 19, delta > .01 ? 0x8ee0b3 : delta < -.01 ? 0xef9a81 : 0xdbe3d6, Math.max(80, w - sx - 112), 'Consolas'); });
        const listTop = 386, dock = height - 266, cardW = (w - 64) / 2;
        this.levelListHeight = dock - listTop - 10; this.levelScale = scale;
        this.levelViewport = {left,top:top+listTop*scale,width:w*scale,height:this.levelListHeight*scale};
        const clip = node(p,'PartsList',cx,listTop+this.levelListHeight/2,w,this.levelListHeight);
        clip.addComponent(Mask).type=Mask.Type.GRAPHICS_RECT;
        this.levelCards=[];
        items.forEach((item,i) => {
            const equipped = item.id === state.equipped[slot], owned = state.owned[slot].includes(item.id);
            const card = this.box(clip,`item-${item.id}`,(i%2?1:-1)*(cardW/2+8),0,cardW,240,0x0b1411,equipped?0xffc05c:0x577066,220);
            const g=card.getComponent(Graphics)!;
            rect(g,-cardW/2+1,45,cardW-2,74,equipped?0x39301e:0x1b2c28);
            rect(g,-cardW/2,-120,cardW,3,equipped?0xffbe52:item.accent);
            this.partImage(card,slot,i,0,-37,156);
            text(card,String(i+1).padStart(2,'0'),-cardW/2+26,-94,19,0xa3b9af,44).fontFamily='Consolas';
            if (!owned && adEligible(slot,item.id)) text(card,'AD',cardW/2-36,-94,19,0xffcf78,62);
            text(card,item.name,0,66,24,0xf0f4ea,cardW-18).isBold=true;
            text(card,equipped?'EQUIPPED':owned?'OWNED':`${item.cost} ${t('COIN')}`,0,100,21,equipped?0x94e9bb:owned?0xd9e8de:0xffcf78,cardW-14);
            const target = this.pageTarget(card,`item-${item.id}`,cardW,240,scale,()=>{
                this.garageSelectedId=item.id; this.garageSheet=true; this.toast=''; this.showGarage();
            });
            this.levelCards.push({node:card,target,row:Math.floor(i/2)});
        });
        this.levelScrollbar=node(p,'PartsScrollbar',w-12,listTop).addComponent(Graphics);
        this.setLevelOffset(this.garageOffsets.get(slot) ?? 0);
        const bar=node(p,'PartsDock',0,dock).addComponent(Graphics);
        rect(bar,0,0,w,266,0x101d19); line(bar,0,0,w,0,0x577268,2);
        const tabW=(w-82)/4;
        this.slots.forEach((key,i)=>{
            const active=key===slot, x=20+tabW/2+(i%4)*(tabW+14), y=dock+68+Math.floor(i/4)*122;
            const tab=this.box(p,`slot-${key}`,x,y,tabW,108,0x0b1411,active?0xffc257:0x445b51,active?255:160);
            const index=ACCESSORIES[key].findIndex(it=>it.id===state.equipped[key]);
            this.partImage(tab,key,ACCESSORIES[key][index]?.id==='none'?1:Math.max(0,index),0,-15,70);
            if(active) rect(tab.getComponent(Graphics)!,-tabW/2,49,tabW,5,0xffbd55);
            text(tab,SLOT_META[key].name,0,32,21,active?0xffcd76:0xdce8de,tabW-10).isBold=active;
            this.pageTarget(tab,`slot-${key}`,tabW,108,scale,()=>{ this.garageSlot=key; this.showGarage(); });
        });
        if(this.garageSheet) this.drawPartSheet(p,w,height,scale,selected);
        this.commit();
    }
    private drawPartSheet(p: Node,w: number,height: number,scale: number,index: number): void {
        const slot=this.garageSlot, item=ACCESSORIES[slot][index], state=getGarageState();
        const owned=state.owned[slot].includes(item.id), equipped=state.equipped[slot]===item.id;
        const canRemove=equipped && item.id!=='none' && (slot==='shield'||slot==='stealth'||slot==='repair');
        const offer=!owned && adEligible(slot,item.id), cx=w/2, y=height-462;
        this.targets=[]; this.pressNodes.clear();
        const shade=node(p,'Dismiss',cx,y/2,w,y);
        rect(shade.addComponent(Graphics),-cx,386-y/2,w,y-386,0x000604,185);
        this.pageTarget(shade,'dismiss',w,y,scale,()=>this.closePart());
        this.pressNodes.delete('dismiss');
        const f=node(p,'PartDetails',0,y), g=f.addComponent(Graphics);
        rect(g,0,0,w,462,0x14241f); line(g,0,0,w,0,0xffc363,4);
        rect(g,cx-36,14,72,5,0x879d91,255,2);
        this.partImage(f,slot,index,107,122,166);
        this.menuText(f,item.name,212,87,29,0xffda8c,w-332,'Arial',true);
        this.menuText(f,equipped?'EQUIPPED':owned?'OWNED':`${item.cost} ${t('COIN')}`,212,137,25,0xe6eee8,w-244,'Consolas');
        this.command(f,'close','×',w-65,68,84,82,scale,()=>this.closePart());
        const desc=this.menuText(f,item.description,26,234,22,0xe6efe9,w-52,'Arial');
        desc.node.getComponent(UITransform)!.setContentSize(w-52,68); desc.enableWrapText=true;
        text(f,this.toast || item.perks.map(perkText).join('  ·  '),cx,302,21,this.toast?0xffcd74:0x90e2b8,w-52);
        const half=(w-64)/2, action=!owned?'BUY & EQUIP':canRemove?'UNEQUIP':equipped?'EQUIPPED':'EQUIP';
        this.command(f,'equip',action,offer?cx-half/2-8:cx,388,offer?half:w-48,90,scale,equipped&&!canRemove || this.rewardPending?undefined:()=>{
            if(canRemove){ unequipAccessory(slot as 'shield'|'stealth'|'repair'); this.garageSelectedId='none'; this.toast='Module removed.'; }
            else this.toast=purchaseAccessory(slot,item.id).success?'Loadout saved.':'Not enough coins.';
            this.showGarage();
        },!this.rewardPending && (!equipped || canRemove));
        if(offer) this.command(f,'unlock-ad','AD: UNLOCK',cx+half/2+8,388,half,90,scale,this.rewardPending?undefined:()=>{
            this.watchReward(()=>unlockAfterAd(slot,item.id));
        });
    }
    private drawGarageStats(p: Node, x: number, savedLoadout: Loadout, previewLoadout: Loadout): void {
        this.menuText(p, 'COMBAT STATS', x, 190, 24, 0xdbe3d6, 240, 'Arial');
        const preview = getCombatProfile(previewLoadout), saved = getCombatProfile(savedLoadout);
        const rows: Array<{ key: keyof CombatProfile; label: string; max: number; unit: string; decimals?: number }> = [
            { key: 'health', label: 'HEALTH', max: 380, unit: '' }, { key: 'attack', label: 'ATTACK', max: 85, unit: '' },
            { key: 'fireRate', label: 'FIRE RATE', max: 8, unit: '/s', decimals: 1 }, { key: 'magazineCapacity', label: 'AMMO', max: 20, unit: '' },
            { key: 'reloadRate', label: 'RELOAD', max: 2.7, unit: '/s', decimals: 1 }, { key: 'speed', label: 'SPEED', max: 250, unit: '' },
            { key: 'defense', label: 'DEFENSE', max: 90, unit: '%' }, { key: 'turnRate', label: 'TURN RATE', max: 600, unit: '°/s' }
        ];
        const bars = node(p, 'StatBars').addComponent(Graphics);
        rows.forEach((row, i) => {
            const y = 232 + i * 47, current = Number(preview[row.key]), delta = current - Number(saved[row.key]);
            this.menuText(p, row.label, x, y, 24, 0xbbcabd, 147, 'Arial');
            const val = text(p, `${current.toFixed(row.decimals ?? 0)}${row.unit}`, x + 193, y, 25, 0xdbe3d6, 98); val.fontFamily = 'Consolas'; val.horizontalAlign = Label.HorizontalAlign.RIGHT;
            if (Math.abs(delta) >= 0.01) this.menuText(p, `${delta > 0 ? '+' : ''}${delta.toFixed(row.decimals ?? 0)}${row.unit}`, x, y + 22, 16, delta > 0 ? 0x8ee0b3 : 0xef9a81, 140, 'Consolas');
            rect(bars, x + 150, y + 21, 92, 5, 0x28352e); rect(bars, x + 150, y + 21, Math.max(3, 92 * clamp(current / row.max, 0, 1)), 5, SLOT_META[this.garageSlot].accent);
        });
    }
    private drawPlayerTank(g: Graphics, loadout: Loadout): void {
        const paint = getAccessory('paint', loadout.paint), body = paint.tint === 0xffffff ? 0x4e6e50 : (paint.tint ?? 0x4e6e50);
        g.fillColor = color(0x030705, 179); g.ellipse(10, -14, 93, 71); g.fill();
        const plate = (x: number, y: number, w: number, h: number, fill: number, border: number, radius = 6, thick = 2) => {
            rect(g, x, y, w, h, fill, 255, radius); g.strokeColor = color(border, 210); g.lineWidth = thick; g.roundRect(x, -y - h, w, h, radius); g.stroke();
        };
        const heavy = loadout.tracks === 'heavy' || loadout.tracks === 'behemoth';
        const tw = loadout.tracks === 'behemoth' ? 43 : loadout.tracks === 'heavy' ? 39 : ['gale','levitate'].includes(loadout.tracks) ? 29 : 34;
        const track = ['ranger','gale'].includes(loadout.tracks) ? 0x263a43 : ['vector','crab'].includes(loadout.tracks) ? 0x21423b : loadout.tracks === 'levitate' ? 0x24384e : 0x202b25;
        const trackAccent = loadout.tracks === 'levitate' ? 0x78dfff : heavy ? 0xb2916d : 0x6f8275;
        for (const side of [-1, 1]) {
            if (loadout.tracks === 'crab') {
                for (const end of [-1, 1]) {
                    line(g, side*40, end*18, side*84, end*44, 0x192321, 22);
                    line(g, side*40, end*18, side*84, end*44, 0xe4974c, 9);
                    plate(side*84-11, end*54-20, 22, 40, track, 0xffbb68);
                }
                continue;
            }
            const x = side < 0 ? -86 : 86-tw;
            plate(x, -68, tw, 136, track, trackAccent, 10, 3);
            if (loadout.tracks === 'levitate') {
                for (const y of [-42, 0, 42]) ring(g,x+tw/2,y,11,0x54eaff,6);
            } else {
                for (let y=-51;y<=51;y+=17) line(g,x+4,y,x+tw-4,y,0x0b100d,heavy ? 6 : 4);
                if (loadout.tracks !== 'standard') line(g,side*82,-52,side*82,52,getAccessory('tracks',loadout.tracks).accent,5);
            }
        }
        plate(-55, -70, 110, 140, body, 0xbecab8, 18, 4);
        line(g, -42, -47, 42, -47, 0xd5a34f, 2, 191); line(g, -42, 48, 42, 48, 0xd5a34f, 2, 191);
        const tier = Math.max(0, ACCESSORIES.armor.findIndex(a => a.id === loadout.armor));
        if (tier) {
            const metals: Record<string, number> = { ceramic: 0xe5e2db, spaced: 0x868956, era: 0xc53732,
                titanium: 0xb6bec9, composite: 0x42543a, tungsten: 0x363842, bastion: 0xd69b3e };
            const segments = loadout.armor === 'era' ? 5 : loadout.armor === 'ceramic' ? 3 : 1;
            // Keep the outer treads and hover jets exposed.
            for (const x of [-65,45]) {
                for (let i=0;i<segments;i++) {
                    const y = -57+i*114/segments;
                    plate(x,y,20,114/segments-3,metals[loadout.armor],0x18201d,5,3);
                    line(g,x+4,y+5,x+16,y+5,0xffffff,3,145);
                }
                if (loadout.armor === 'spaced') for (let y=-40;y<=40;y+=20) rect(g,x-2,y,24,6,0xd5d7ac);
                if (loadout.armor === 'composite') for (let y=-42;y<=42;y+=14) ring(g,x+10,y,6,0x94a570,3);
                if (loadout.armor === 'tungsten') for (const y of [-24,16]) line(g,x,y+10,x+20,y-10,0x9499a5,5);
                if (loadout.armor === 'bastion') for (const y of [-57,35]) plate(x-3,y,26,20,0xffca63,0x75461c,4,3);
            }
        }
        const loader = getAccessory('loader', loadout.loader), count = clamp(Math.round((loader.magazineCapacity ?? 10) / 4), 2, 5), rw = count * 13 + 9;
        if (loader.id === 'drum') {
            circle(g,0,56,19,0x25272c); ring(g,0,56,16,0xb6b4af,5); circle(g,0,56,7,0xe99737);
        } else if (loader.id === 'autoloader') {
            plate(-29,42,58,26,0x122c61,0x87bcff);
            for (let x=-20;x<=20;x+=10) rect(g,x-3,45,6,20,0x51dfff);
        } else {
            plate(-rw/2,42,rw,26,0x17231d,loader.accent,5);
            for (let i=0;i<count;i++) {
                const x = (i-(count-1)/2)*13;
                line(g,x,63,x+(loader.id === 'quick' ? 6 : 0),47,loader.accent,8);
            }
            if (loader.id === 'cycler') rect(g,-rw/2,53,rw,5,0x939f8b);
        }
        if (loadout.repair !== 'none') { const accent = getAccessory('repair', loadout.repair).accent; plate(27, 7, 31, 45, 0x17231d, accent); rect(g, 38, 16, 9, 27, accent); rect(g, 31, 25, 23, 9, accent); }
        if (loadout.shield !== 'none') {
            const accent = getAccessory('shield', loadout.shield).accent;
            plate(-56,10,28,40,0x16282e,accent); circle(g,-44,32,10,accent);
        }
        const turret = getAccessory('turret', loadout.turret);
        const housings: Record<string, number> = { piercer: 0x49484a, scatter: 0xb62d2b, laser: 0x147b86,
            howitzer: 0xca641f, twin: 0x737d39, railgun: 0x355780, plasma: 0x763a99 };
        const housing = housings[turret.id] ?? body;
        circle(g,0,0,40,0x18201e); ring(g,0,0,39,0xb4bcad,4);
        plate(-31,-32,62,60,body,0x19241e,12,4);
        for (const x of [-39,21]) {
            plate(x,-29,18,47,housing,0x17211e,5,3);
            rect(g,x+3,-24,12,5,turret.accent);
        }
        circle(g,0,0,18,0x21342a); ring(g,0,0,18,turret.accent,4);
        if (loadout.turret === 'scatter' || loadout.turret === 'twin') {
            const scatter = turret.id === 'scatter', len = scatter ? 92 : 116, r = scatter ? 11 : 7;
            for (const tx of [-18,18]) {
                plate(tx-r,-len,2*r,len-20,scatter ? 0x414149 : housing,0x151a19,3,4);
                rect(g,tx-r+3,-len,4,len-24,0xe0e1ca,170);
                plate(tx-r-2,-len-4,2*r+4,16,0x252928,scatter ? 0xe08071 : 0xc3cc92,3,4);
                rect(g,tx-r,-48,2*r,25,housing);
            }
        } else if (loadout.turret === 'railgun' || loadout.turret === 'laser') {
            const rail = loadout.turret === 'railgun', len = rail ? 137 : 107;
            plate(-19,-len,38,len-22,0x142738,turret.accent,5,4);
            rect(g,-6,-len,12,len-27,rail ? 0x559fff : 0x54faff);
            if (rail) for (const x of [-20,12]) rect(g,x,-len-6,8,55,0xc5e6ff);
            else circle(g,0,-len,13,0xaaffff);
        } else {
            const bw = loadout.turret === 'piercer' ? 14 : ['howitzer','plasma'].includes(loadout.turret) ? 30 : 20;
            const len = loadout.turret === 'howitzer' ? 84 : loadout.turret === 'piercer' ? 126 : 104;
            plate(-bw / 2, -len, bw, len - 23, loadout.turret === 'plasma' ? 0x35365b : 0x405b45, turret.accent, 6, 3);
            rect(g, -bw / 2 - 2, -len - 7, bw + 4, 15, turret.accent, 255, 4);
            if (loadout.turret === 'plasma') { circle(g,0,-len,22,0x7741bf); circle(g,0,-len,13,0xf4caff); }
            if (loadout.turret === 'howitzer') plate(-24,-94,48,32,0x583a25,0xff9b42,5,6);
            if (loadout.turret === 'piercer') for (let y=-106;y<-50;y+=18) line(g,-7,y,7,y-6,0xffbf53,7);
        }
        if (loadout.stealth !== 'none') { const accent = getAccessory('stealth', loadout.stealth).accent; ring(g, 0, 0, 112, accent, 2, 64); for (let sy = -80; sy <= 80; sy += 22) { line(g, -104, sy, -72, sy, accent, 2, 184); line(g, 72, sy + 8, 104, sy + 8, accent, 2, 184); } }
    }
    private startBattle(level: number): void {
        this.clear('battle');
        this.battle = new Battle(level);
        this.resultShown = false;
        this.lastEffect = 0;
        this.terrainSignature = '';
        this.camera.set(0, 0);
        this.battleViewport = node(this.content, 'BattleViewport');
        this.battleViewport.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
        this.layoutBattleViewport();
        const world = node(this.battleViewport, 'Battlefield');
        this.world = world;
        this.terrain = node(world, 'Terrain').addComponent(Graphics);
        this.moving = node(world, 'ProjectilesAndEffects').addComponent(Graphics);
        const viewportHeight = this.battleViewportHeight();
        this.camera.set(clamp(this.battle.player.x - this.w / 2, 0, Math.max(0, MAP_WIDTH - this.w)), viewportHeight >= MAP_HEIGHT ? (MAP_HEIGHT - viewportHeight) / 2 : clamp(this.battle.player.y - viewportHeight / 2, 0, MAP_HEIGHT - viewportHeight));
        this.audio.playMusic('music-battle');
        this.createHud();
        this.drawTerrain();
        this.renderBattle();
    }
    private battleViewportTop(): number { return 0; }
    private battleViewportHeight(): number { return Math.max(1, this.h - this.battleViewportTop()); }
    private layoutBattleViewport(): void {
        if (!this.battleViewport) return;
        const top = this.battleViewportTop(), height = this.battleViewportHeight();
        this.battleViewport.setPosition(this.w / 2, -(top + height / 2));
        this.battleViewport.getComponent(UITransform)!.setContentSize(this.w, height);
    }
    private createHud(): void {
        this.hud?.destroy(); this.hud = node(this.content, 'HUD'); this.targets = [];
        const p = this.battle!.player, left = this.inset.left, right = this.w - this.inset.right, top = this.inset.top;
        const span = right - left, width = (span - 124) / 2, start = left + 100, ammo = right - width;
        const gold = 0xffd067, mint = 0x86ffad, ink = 0x07130f;
        const label = (value: string, x: number, y: number, size: number, tint: number, w: number) => {
            const l = text(this.hud!, value, x, top + y, size, tint, w);
            l.isBold = true;
            const edge = l.node.addComponent(LabelOutline); edge.color = color(ink); edge.width = 3;
            return l;
        };
        const icons = node(this.hud, 'CombatSymbols', 0, top).addComponent(Graphics);
        const pause = node(this.hud, 'Pause', left + 40, top + 43).addComponent(Graphics);
        circle(pause,0,0,36,ink,185); ring(pause,0,0,35,0xffffff,2,195);
        for (const x of [-13,4]) rect(pause,x,-15,9,30,0xffffff,255,2);
        this.pageTarget(pause.node,'pause',80,80,1,()=>this.pauseWithAd());
        rect(icons,start,22,32,12,mint,255,2); rect(icons,start+10,12,12,32,mint,255,2);
        for (let i=0;i<3;i++) {
            const x = ammo + i*11;
            rect(icons,x,14,8,23,gold,255,4); rect(icons,x,38,8,4,gold);
        }
        this.hp = node(this.hud, 'CombatMeters', start, top+54).addComponent(Graphics);
        const unit = span/4;
        label(`${t('SECTOR')} ${String(this.battle!.level).padStart(2,'0')}`,left+unit/2,106,22,0xfff6d9,unit-4);
        const targetX = left+unit+20;
        ring(icons,targetX,106,11,0xff9178,4); circle(icons,targetX,106,4,0xff9178);
        for (const d of [-1,1]) { line(icons,targetX+d*8,106,targetX+d*18,106,0xff9178,3); line(icons,targetX,106+d*8,targetX,106+d*18,0xff9178,3); }
        circle(icons,right-unit+23,106,15,gold); ring(icons,right-unit+23,106,11,0xb77919,2);
        this.vitals = {
            width,
            health: label('',start+width/2+18,28,29,0xffffff,width-40),
            rounds: label('',ammo+width*.38,28,30,0xffffff,width*.44),
            timer: label('',ammo+width*.81,28,28,gold,width*.38),
            enemies: label('',left+unit*1.5,106,26,0xffac90,unit-50),
            score: label('',left+unit*2.38,106,22,0xffffff,unit*1.18),
            coins: label('',right-unit*.36,106,24,gold,unit*.7)
        };
        this.buffText = label('',this.w/2,142,20,0xb9fbe9,span);
        const minTap = this.minimumTapSize(), pauseTarget = this.targets[this.targets.length - 1]; pauseTarget.width = Math.max(pauseTarget.width, minTap); pauseTarget.height = Math.max(pauseTarget.height, minTap);
        this.supplyButton = this.pageButton(this.hud, 'supply-ad', 'AD: +SHIELD', this.w / 2, top + 202, 250, 66, 0x18382e, 0x62c7c1, 0xbaf6ec, 19, 1, () => {
            this.watchReward(() => this.battle!.claimSupplyAfterAd());
        });
        this.supplyTarget = this.targets[this.targets.length - 1];
        this.supplyButton.active = this.supplyTarget.enabled = this.battle!.supplyBonus;
        const fy = this.h - this.inset.bottom - 125, fx = right - 95;
        const add = (id: string, label: string, x: number, y: number, r: number, accent: number, click: () => void, hold = false) => {
            const g = node(this.hud!, id + '-visual', x, y).addComponent(Graphics); circle(g, 0, 0, r, 0x101d17, 225); ring(g, 0, 0, r, accent, 3); ring(g, 0, 0, r - 8, accent, 1, 85); text(g.node, label, 0, 0, r * .37, accent, r * 1.8);
            this.targets.push({ id, x, y, width: r * 2, height: r * 2, radius: Math.max(r, minTap / 2), hold, onClick: click });
            return g.node.getComponentInChildren(Label)!;
        };
        add('fire', 'FIRE', fx, fy, 72, 0xe97d53, () => p.shoot(p.lastMove, this.battle!.now), true);
        if (p.hasShieldModule()) add('shield', 'AEGIS', fx - 190, fy - 145, 42, 0x62c7c1, () => this.battle!.useSkill('shield'));
        if (p.hasStealthModule()) add('stealth', 'CLOAK', fx - 95, fy - 145, 42, 0xb58be5, () => this.battle!.useSkill('stealth'));
        this.repairLabel = p.hasRepairModule() ? add('repair', 'FIX', fx, fy - 145, 42, 0x83d482, () => {
            const battle = this.battle!;
            if (p.health >= p.maxHealth || !p.repairUsesRemaining) return;
            if (p.repairReadyAt <= battle.now) battle.useSkill('repair');
            else this.watchReward(() => battle.repairAfterAd());
        }) : undefined;
        this.controls = node(this.hud, 'ControlFeedback').addComponent(Graphics);
        this.router.origin.set(left + 105, this.h - this.inset.bottom - 125);
        this.router.zone = { left: left + 12, top: this.h - this.inset.bottom - 300, right: this.w * .48, bottom: this.h - this.inset.bottom - 12 };
        this.commit(); this.router.joystickEnabled = !this.paused && !this.battle!.result;
    }
    private drawTerrain(): void {
        const b = this.battle!, g = this.terrain!;
        g.clear();
        rect(g, 0, 0, MAP_WIDTH, MAP_HEIGHT, 0x17211a);
        for (let row = 0; row < 18; row++)
            for (let col = 0; col < 36; col++) {
                rect(g, col * 64, row * 64, 64, 64, [0x17211a, 0x19231c, 0x141d17, 0x1b241d][(row * 17 + col * 31 + b.level) % 4]);
            }
        for (let x = 0; x <= MAP_WIDTH; x += 64)
            line(g, x, 0, x, MAP_HEIGHT, 0x81937f, 1, 20);
        for (let y = 0; y <= MAP_HEIGHT; y += 64)
            line(g, 0, y, MAP_WIDTH, y, 0x81937f, 1, 20);
        for (const w of b.walls) {
            if (!w.active)
                continue;
            const x = w.x - 32, y = w.y - 32;
            rect(g, x + 3, y + 5, 58, 57, 0x080d0b, 230, 5);
            rect(g, x + 4, y + 3, 56, 56, w.kind === 'C' ? 0x77724a : w.kind === 'B' ? 0x34443b : 0x687168, 255, 4);
            line(g, x + 10, y + 10, x + 54, y + 53, 0x1c2822, 5);
            line(g, x + 54, y + 10, x + 10, y + 53, 0x1c2822, 5);
            rect(g, x + 8, y + 53, 12, 4, 0xd29a46);
            rect(g, x + 42, y + 53, 12, 4, 0xd29a46);
            circle(g, w.x, w.y, 7, 0x253127);
            ring(g, w.x, w.y, 7, w.kind === 'C' ? 0xf1c45b : 0xaab799, 1);
        }
    }
    private renderBattle(): void {
        const b = this.battle!, p = b.player;
        if (!this.world || !this.moving)
            return;
        const targetX = clamp(p.x - this.w / 2, 0, Math.max(0, MAP_WIDTH - this.w));
        const viewportHeight = this.battleViewportHeight();
        const targetY = viewportHeight >= MAP_HEIGHT ? (MAP_HEIGHT - viewportHeight) / 2 : clamp(p.y - viewportHeight / 2, 0, MAP_HEIGHT - viewportHeight);
        this.camera.x += (targetX - this.camera.x) * 0.16;
        this.camera.y += (targetY - this.camera.y) * 0.16;
        this.world.setPosition(-this.w / 2 - this.camera.x, viewportHeight / 2 + this.camera.y);
        const signature = b.walls.filter(w => !w.active).length.toString();
        if (signature !== this.terrainSignature) {
            this.terrainSignature = signature;
            this.drawTerrain();
        }
        const tanks: Tank[] = [p, ...b.enemies];
        for (const t of tanks) {
            let n = this.actors.get(t.id);
            if (!n) {
                n = node(this.world, 'Tank-' + t.id);
                if (t instanceof Enemy) {
                    const body = { scout: 0xb7944f, assault: 0xb05c40, heavy: 0x8e694d, elite: 0x72558c, boss: 0xa14338 }[t.enemyType];
                    drawTank(n.addComponent(Graphics), body, 0xf0bb78);
                } else {
                    // Keep the 172-unit garage model inside the original 44-unit combat footprint.
                    const model = node(n, 'PlayerModel');
                    model.setScale(44/172, 44/172, 1);
                    this.drawPlayerTank(model.addComponent(Graphics), p.loadout);
                }
                n.addComponent(UIOpacity);
                this.actors.set(t.id, n);
            }
            n.active = t.active;
            n.setPosition(t.x, -t.y);
            n.angle = -t.rotation * 180 / Math.PI;
            n.setScale(t.scale, t.scale, 1);
            n.getComponent(UIOpacity)!.opacity = t.alpha * 255;
        }
        for (const [id, n] of this.actors)
            if (!tanks.some(t => t.id === id)) {
                n.destroy();
                this.actors.delete(id);
            }
        const g = this.moving;
        g.clear();
        for (const t of tanks) {
            if (!t.active)
                continue;
            const y = t.y - 39 * t.scale;
            rect(g, t.x - 24, y, 48, 5, 0x07100c);
            rect(g, t.x - 24, y, 48 * t.health / t.maxHealth, 5, t.team === 'player' ? 0x87d697 : 0xe58a62);
            if (t.flashUntil > b.now)
                ring(g, t.x, t.y, 28, 0xffffff, 3);
        }
        if (p.isShielded(b.now) || p.isInvincible(b.now))
            ring(g, p.x, p.y, 38, p.isInvincible(b.now) ? 0xffffff : 0x62c7c1, 3);
        for (const bullet of b.bullets) {
            const c = bullet.team === 'enemy' ? 0xff6b42 : bullet.owner.projectileStyle === 'plasma' ? 0x9f96ff : ['laser', 'rail'].includes(bullet.owner.projectileStyle) ? 0x65dfff : 0xffd15c;
            const v = bullet.body.velocity.clone().normalize();
            line(g, bullet.x - v.x * 14, bullet.y - v.y * 14, bullet.x, bullet.y, c, bullet.owner.projectileStyle === 'rail' ? 5 : 4);
            circle(g, bullet.x, bullet.y, 3, 0xfff4b0);
        }
        for (const item of b.pickups) {
            if (item.supply) ring(g, item.x, item.y, 24, 0xffcd65, 3);
            this.drawPickup(g, item.x, item.y, item.type);
        }
        for (const effect of b.effects) {
            const t = clamp((b.now - effect.born) / 500, 0, 1);
            ring(g, effect.x, effect.y, Math.max(2, effect.radius * t), effect.color, Math.max(1, 5 * (1 - t)), Math.round(220 * (1 - t)));
        }
        // Keep bullets and health bars above the hulls.
        g.node.setSiblingIndex(this.world.children.length - 1);
        const hud = this.vitals!, width = hud.width, meter = this.hp!;
        const remaining = p.getReloadRemaining(b.now), ratio = clamp(p.health/p.maxHealth,0,1);
        const hpTint = ratio <= .3 ? 0xff745a : 0x74ed98;
        hud.health.string = `${Math.ceil(p.health)} / ${p.maxHealth}`;
        hud.rounds.string = `${p.currentAmmo}/${p.magazineCapacity}`;
        hud.rounds.color = color(p.currentAmmo ? 0xffffff : 0xff8062);
        hud.timer.string = remaining > 0 ? `${(Math.ceil(remaining/100)/10).toFixed(1)}s` : t('AMMO');
        hud.enemies.string = String(b.remaining);
        hud.score.string = `${t('SCORE')} ${b.score}`;
        hud.coins.string = String(getGarageState().coins);
        meter.clear();
        rect(meter,0,0,width,21,0x07130f,215,6);
        if (ratio > 0) rect(meter,3,3,Math.max(6,(width-6)*ratio),15,hpTint,255,3);
        const origin = width+24, step = (width-4)/p.magazineCapacity;
        rect(meter,origin,0,width,21,0x07130f,215,5);
        for (let i=0;i<p.magazineCapacity;i++) rect(meter,origin+4+i*step,3,step-4,15,i<p.currentAmmo ? 0xffce5d : 0x56635e,255,2);
        if (remaining > 0) {
            rect(meter,origin,23,width,7,0x07130f,225);
            rect(meter,origin,24,width*clamp(1-remaining/p.reloadTime,0,1),5,0x76efff);
        }
        const cooldown = (ready: number) => Math.ceil(Math.max(0, ready - b.now) / 1000);
        if (this.repairLabel) this.repairLabel.string = !p.repairUsesRemaining ? '0' : p.health < p.maxHealth && p.repairReadyAt > b.now ? `${t('AD')} ${cooldown(p.repairReadyAt)}s` : t('FIX');
        const effects = p.getActiveBuffs(b.now).map(v => `${t(POWER_UPS[v.type].shortName)} ${Math.ceil(v.remaining/1000)}s`);
        if (p.hasShieldModule() && cooldown(p.skillReadyAt)) effects.push(`${t('AEGIS')} ${cooldown(p.skillReadyAt)}s`);
        if (p.hasStealthModule() && cooldown(p.stealthReadyAt)) effects.push(`${t('CLOAK')} ${cooldown(p.stealthReadyAt)}s`);
        if (p.hasRepairModule()) effects.push(`${t('FIX')} ×${p.repairUsesRemaining}${p.repairUsesRemaining && cooldown(p.repairReadyAt) ? ` · ${cooldown(p.repairReadyAt)}s` : ''}`);
        this.buffText!.string = this.adNotice && Date.now() < this.noticeUntil ? t(this.adNotice) : effects.join('    ');
        this.drawControls();
        if (b.effects.length) {
            for (const e of b.effects)
                if (e.born >= this.lastEffect)
                    this.audio.play(e.sound);
            this.lastEffect = b.now + 0.001;
        }
    }
    private drawPickup(g: Graphics, x: number, y: number, type?: PowerUpType): void {
        if (!type) {
            circle(g, x, y + 1, 17, 0x07100d, 184);
            circle(g, x, y, 15, 0xd79536);
            ring(g, x, y, 12, 0xffd879, 3);
            circle(g, x - 5, y - 6, 4, 0xffe6a2, 128);
            g.strokeColor = color(0x8b5727, 209); g.lineWidth = 3;
            g.roundRect(x - 5, -y - 9, 10, 18, 3); g.stroke();
            line(g, x, y - 7, x, y + 7, 0xffd879, 2, 224);
            return;
        }
        const tint = POWER_UPS[type].color;
        circle(g, x, y, 20, 0x07100d, 230);
        ring(g, x, y, 17, tint, 3, 242);
        circle(g, x, y, 14, tint, 41);
        const l = (x1: number, y1: number, x2: number, y2: number) => line(g, x + x1, y + y1, x + x2, y + y2, tint, 4);
        if (type === 'health') { l(0, -9, 0, 9); l(-9, 0, 9, 0); }
        else if (type === 'shield') ring(g, x, y, 9, tint, 4);
        else if (type === 'speed') { l(-10, -6, 0, 0); l(0, 0, -10, 6); l(0, -6, 10, 0); l(10, 0, 0, 6); }
        else if (type === 'rapid') { l(-10, -6, 10, -6); l(-7, 0, 10, 0); l(-4, 6, 10, 6); }
        else if (type === 'damage') { l(0, -11, 11, 9); l(11, 9, -11, 9); l(-11, 9, 0, -11); }
        else if (type === 'double') { ring(g, x - 5, y, 6, tint, 4); ring(g, x + 5, y, 6, tint, 4); }
        else if (type === 'pierce') { l(-11, 7, 9, -9); l(9, -9, 5, 2); l(9, -9, -2, -7); }
        else if (type === 'blast') { ring(g, x, y, 5, tint, 4); ring(g, x, y, 11, tint, 4); }
        else { l(-7, -7, 7, -7); l(7, -7, 7, 7); l(7, 7, -7, 7); l(-7, 7, -7, -7); l(-7, -7, 7, 7); l(7, -7, -7, 7); }
    }
    private drawControls(): void {
        const g = this.controls!;
        g.clear();
        const r = this.router;
        if (!this.paused) {
            const b = this.battle!;
            // Off-screen hostiles stay discoverable without covering the thumb controls.
            for (const enemy of b.enemies) {
                const x = enemy.x - this.camera.x, y = enemy.y - this.camera.y + this.battleViewportTop();
                if (x >= 30 && x <= this.w - 30 && y >= this.battleViewportTop() + 30 && y <= this.h - 35)
                    continue;
                const ex = clamp(x, this.inset.left + 28, this.w - this.inset.right - 28), ey = clamp(y, this.inset.top + (b.supplyBonus ? 260 : 178), this.h - 300);
                const a = Math.atan2(y - ey, x - ex);
                circle(g, ex, ey, 16, 0x0b110e, 220);
                ring(g, ex, ey, 16, enemy.enemyType === 'boss' ? 0xf4c061 : 0xe58a62, 2);
                line(g, ex, ey, ex + Math.cos(a) * 10, ey + Math.sin(a) * 10, 0xe58a62, 3);
            }
            circle(g, r.origin.x, r.origin.y, 86, 0x08100f, 170);
            ring(g, r.origin.x, r.origin.y, 86, 0x8aa698, 3, 130);
            ring(g, r.origin.x, r.origin.y, 65, 0xaecfb5, 2, 170);
            circle(g, r.origin.x + r.thumb.x, r.origin.y + r.thumb.y, 31, 0xc7d7c6, 220);
        }
        for (const t of this.targets)
            if (t.radius && r.pressed.has(t.id))
                circle(g, t.x, t.y, t.radius - 8, 0xffffff, 55);
        if (!this.paused) {
            const p = this.battle!.player;
            for (const t of this.targets) {
                const ready = t.id === 'shield' ? p.skillReadyAt : t.id === 'stealth' ? p.stealthReadyAt : t.id === 'repair' ? p.repairReadyAt : 0;
                if (ready > this.battle!.now && t.radius && t.id !== 'repair')
                    circle(g, t.x, t.y, t.radius - 4, 0x07100c, 120);
            }
        }
    }
    private pauseWithAd(): void {
        if (this.paused || this.battle?.result || this.suspended) return;
        this.showPause();
        this.interstitial.show();
    }
    private showPause(): void {
        if (this.battle?.result) return;
        this.paused = true; this.resetInput(); this.router.joystickEnabled = false; this.overlay?.destroy();
        this.overlay = node(this.content, 'PauseOverlay'); this.targets = []; rect(this.overlay.addComponent(Graphics), 0, 0, this.w, this.h, 0x020604, 214);
        const scale = Math.min(1, (this.w - this.inset.left - this.inset.right - 20) / 560, (this.h - this.inset.top - this.inset.bottom - 20) / 700);
        const f = node(this.overlay, 'PauseFrame', this.w / 2, this.h / 2); f.setScale(scale, scale, 1);
        const plate = this.box(f, 'Frame', 0, 0, 560, 700, 0x0e1713, 0xd49a45, 190); rect(plate.getComponent(Graphics)!, -280, -350, 10, 700, 0xd49a45);
        this.menuTrackedText(f, 'TACTICAL HOLD', -220, -270, 12, 0xd6a24f, 3);
        this.menuText(f, 'PAUSED', -225, -205, 62, 0xdce3d4, 450, 'Impact', true, true);
        const b = this.battle!, label = text(f, `${t('SECTOR')} ${String(b.level).padStart(2,'0')}  /  ${levelTitle(LEVELS[b.level - 1].name)}`, 0, -130, 16, 0x9cad9f, 480); label.fontFamily = 'Consolas';
        text(f, 'Combat paused. Choose your next action.', 0, -80, 17, 0xaebcaf, 490);
        this.pageButton(f, 'resume', 'CONTINUE', 0, 0, 420, 86, 0xd49a45, 0xe2c07a, 0x111713, 25, scale, () => this.resume(), 'Impact');
        this.pageButton(f, 'retry', 'RESTART', 0, 105, 420, 86, 0x40574b, 0xe2c07a, 0xe1e7da, 25, scale, () => this.startBattle(this.battle!.level), 'Impact');
        this.pageButton(f, 'menu', 'MAIN MENU', 0, 210, 420, 86, 0x1a2822, 0xe2c07a, 0xd8dfd3, 25, scale, () => this.showMenu(), 'Impact');
        this.pageButton(this.overlay, 'sound', this.audio.muted ? 'SOUND OFF' : 'SOUND ON', this.inset.left + 65, this.inset.top + 30, 130, 58, 0x17231e, 0x607267, 0xaebcaf, 15, 1, () => { this.audio.toggle(); this.showPause(); });
        this.commit();
    }
    private resume(): void { if (this.suspended)
        return; this.overlay?.destroy(); this.overlay = undefined; this.paused = false; this.idleSeconds = 0; this.resetInput(); this.createHud(); }
    private showResult(result: Settlement): void {
        if (result.won) { this.showVictory(result); return; }
        const first = !this.resultShown; this.resultShown = true; this.paused = true; this.resetInput(); this.router.joystickEnabled = false; this.overlay?.destroy();
        this.overlay = node(this.content, 'DefeatOverlay'); rect(this.overlay.addComponent(Graphics), 0, 0, this.w, this.h, 0x0b110e); this.targets = [];
        const cx = this.w / 2, cy = this.h / 2;
        text(this.overlay, 'TANK DESTROYED', cx, cy - 250, 43, 0xe18461, this.w - 60).fontFamily = 'Impact';
        text(this.overlay, 'REGROUP AND REDEPLOY', cx, cy - 180, 22, 0xe7c477, this.w - 60);
        text(this.overlay, `${t('SCORE')} ${result.score}    ${t('COINS')} +${result.coins}`, cx, cy - 95, 22, 0xc3d1b8, this.w - 60);
        text(this.overlay, `${t('SECTOR')} ${result.level}   ${t('BEST')} ${result.best}`, cx, cy - 50, 18, 0x8da784, this.w - 60);
        text(this.overlay, this.adNotice, cx, cy - 5, 16, 0xe7c477, this.w - 50);
        let y = cy + 55;
        const option = (id: string, title: string, click: () => void, primary = false) => {
            this.pageButton(this.overlay!, id, title, cx, y, Math.min(460, this.w - 70), 70, primary ? 0xd49a45 : 0x263c31, 0xe2c07a, primary ? 0x111713 : 0xd9e0d3, 21, 1, click, 'Impact');
            y += 84;
        };
        option('revive-ad', 'WATCH AD TO REVIVE', () => this.watchReward(() => {
            if (!this.battle!.reviveAfterAd()) return;
            this.resultShown = false; this.paused = false;
            this.overlay?.destroy(); this.overlay = undefined; this.createHud();
        }), true);
        if (result.level < LEVELS.length) option('skip-ad', 'AD: SKIP SECTOR', () => this.watchReward(() => this.startBattle(result.level + 1)));
        if (this.battle!.bonusCoins) option('double-ad', 'AD: DOUBLE COINS', () => this.watchReward(() => this.battle!.doubleAfterAd()));
        option('continue', 'RETRY SECTOR', () => this.startBattle(result.level));
        option('results-menu', 'MAIN MENU', () => this.showMenu());
        this.commit();
        if (first) {
            this.audio.play('defeat');
            this.interstitial.show();
        }
    }
    private watchReward(grant: () => void): void {
        if (this.rewardPending || this.interstitial.busy || this.suspended) return;
        const battle = this.battle, result = battle?.result, page = this.page;
        this.rewardPending = true; this.resetInput(); this.idleSeconds = 0;
        this.adNotice = 'AD IN PROGRESS'; this.noticeUntil = Infinity;
        if (result) this.showResult(result);
        if (page === 'garage') { this.toast = this.adNotice; this.showGarage(); }
        const g = globalThis as any;
        showRewardedReviveAd(() => g.TTMinis?.game ?? g.tt, REVIVE_AD_UNIT_ID, outcome => {
            this.rewardPending = false;
            if (!this.isValid || this.page !== page || this.battle !== battle || battle?.result !== result) return;
            this.adNotice = outcome === 'completed' ? '' : outcome === 'incomplete' ? 'WATCH THE FULL AD' : 'AD UNAVAILABLE. PLEASE TRY AGAIN.';
            this.noticeUntil = Date.now() + 3000;
            if (outcome === 'completed') grant();
            if (page === 'garage') { this.toast = this.adNotice || 'Loadout saved.'; this.showGarage(); }
            else if (result && this.battle?.result === result) this.showResult(result);
        });
    }
    private showVictory(result: Settlement): void {
        const first = !this.resultShown; this.resultShown = true; this.paused = true; this.resetInput(); this.router.joystickEnabled = false; this.overlay?.destroy();
        this.overlay = node(this.content, 'VictoryOverlay'); this.targets = []; rect(this.overlay.addComponent(Graphics), 0, 0, this.w, this.h, 0x030705, 215);
        const scale = Math.min(1, (this.w - this.inset.left - this.inset.right - 20) / 570, (this.h - this.inset.top - this.inset.bottom - 20) / 760);
        const f = node(this.overlay, 'VictoryFrame', this.w / 2, this.h / 2); f.setScale(scale, scale, 1);
        const plate = this.box(f, 'Frame', 0, 0, 570, 760, 0x101914, 0xd59b45, 220); rect(plate.getComponent(Graphics)!, -285, -380, 10, 760, 0xd59b45);
        text(f, 'SECTOR CLEARED', 0, -292, 45, 0xdce3d3, 510).fontFamily = 'Impact';
        text(f, `${String(result.level).padStart(2,'0')}  /  ${levelTitle(LEVELS[result.level - 1].name)}`, 0, -225, 17, 0xd8a14e, 500).fontFamily = 'Consolas';
        const count = clamp(Math.floor(result.stars), 0, 3); text(f, Array.from({length:3}, (_, i) => i < count ? '★' : '☆').join('  '), 0, -155, 48, 0xffd05c, 400).fontFamily = 'Georgia';
        const stats = [{ label:'SCORE', value:String(result.score).padStart(6,'0') }, { label:'BEST', value:String(result.best).padStart(6,'0') }, { label:'TIME', value:`${result.elapsed.toFixed(1)}s` }, { label:'COINS', value:`+${result.coins}` }];
        this.box(f, 'VictoryStats', 0, -40, 480, 160, 0x0a110e, 0x788b7b, 89);
        stats.forEach((stat, i) => { const x = i % 2 ? 115 : -115, y = i < 2 ? -80 : -10; text(f, stat.label, x, y, 15, 0x7f9183, 180).fontFamily = 'Consolas'; text(f, stat.value, x, y + 30, 26, 0xdce3d3, 180).fontFamily = 'Impact'; });
        const final = result.level >= LEVELS.length;
        text(f, final ? 'CAMPAIGN COMPLETE' : `${t('NEXT SECTOR')} ${String(result.level + 1).padStart(2,'0')} / ${levelTitle(LEVELS[result.level].name)}`, 0, 100, 16, 0x9fb0a1, 500).fontFamily = 'Consolas';
        text(f, this.adNotice, 0, 68, 16, 0xe7c477, 490);
        if (this.battle!.bonusCoins) this.pageButton(f, 'double-ad', 'AD: DOUBLE COINS', 0, 156, 440, 68, 0x263c31, 0xe2c07a, 0xe2c07a, 21, scale, () => this.watchReward(() => this.battle!.doubleAfterAd()), 'Impact');
        this.pageButton(f, 'next-sector', final ? 'RETURN TO HQ' : 'NEXT SECTOR', 0, 238, 440, 70, 0xd99b44, 0xe2c07a, 0x101713, 24, scale, () => {
            if (final) this.showMenu();
            else { this.startBattle(result.level + 1); this.interstitial.show(); }
        }, 'Impact');
        this.pageButton(f, 'retry-sector', 'RETRY SECTOR', 0, 320, 440, 70, 0x50645a, 0xe2c07a, 0x101713, 24, scale, () => this.startBattle(result.level), 'Impact');
        this.commit(); if (first) this.audio.play('victory');
    }
    update(dt: number): void {
        for (const [id, n] of this.pressNodes) {
            const target = this.router.pressed.has(id) ? 0.96 : 1;
            if (n.isValid && n.scale.x !== target) {
                const s = n.scale.x + (target - n.scale.x) * Math.min(1, dt * 24);
                const next = Math.abs(target - s) < .001 ? target : s;
                n.setScale(next, next, 1);
            }
        }
        if (this.page !== 'battle' || !this.battle || this.suspended || this.interstitial.busy || this.rewardPending)
            return;
        if (!this.paused) {
            this.idleSeconds = this.touchActive.size || this.keys.size || this.mouseDown ? 0 : this.idleSeconds + dt;
            if (this.idleSeconds >= 5) { this.pauseWithAd(); return; }
            const k = this.keys;
            const move = new Vec(Number(k.has(KeyCode.KEY_D) || k.has(KeyCode.ARROW_RIGHT)) - Number(k.has(KeyCode.KEY_A) || k.has(KeyCode.ARROW_LEFT)), Number(k.has(KeyCode.KEY_S) || k.has(KeyCode.ARROW_DOWN)) - Number(k.has(KeyCode.KEY_W) || k.has(KeyCode.ARROW_UP)));
            if (move.lengthSq() > 0)
                move.normalize();
            else
                move.copy(this.router.movement);
            this.accumulator += Math.min(dt, 0.1);
            let steps = 0;
            while (this.accumulator >= 1 / 60 && steps++ < 6) {
                this.battle.tick(1000 / 60, move, this.router.pressed.has('fire') || k.has(KeyCode.SPACE));
                this.accumulator -= 1 / 60;
            }
        }
        if (this.supplyButton && this.supplyTarget) this.supplyButton.active = this.supplyTarget.enabled = this.battle.supplyBonus;
        this.renderBattle();
        if (this.battle.result && !this.resultShown) {
            this.adNotice = '';
            this.showResult(this.battle.result);
        }
    }
}
