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
import { RevisitRewards } from './platform/Revisit';
import { miniGame, safeInsets, launchLevel, portraitSafeInsetsOnLandscape } from './platform/Platform';
import { AudioDirector } from './platform/Audio';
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
    private hudText?: Label;
    private statusText?: Label;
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
    private revisitNotice = '';
    private revisitRefreshQueued = false;
    private page: Page = 'menu';
    private paused = false;
    private suspended = false;
    private rotatedCanvas = false;
    private accumulator = 0;
    private resultShown = false;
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
    private garagePage = 0;
    private garagePreview?: Loadout;
    private garageSelectedId = 'standard';
    private toast = '';
    private mouseDown = false;
    private touchActive = new Set<number>();
    private lastTouchAt = 0;
    private readonly onResize = () => this.resize();
    private readonly onHide = () => { this.suspended = true; this.resetInput(); this.audio.pause(); if (this.page === 'battle' && !this.battle?.result)
        this.showPause(); };
    private readonly onShow = () => { this.suspended = false; this.audio.resume(); this.resize(); this.revisit.refresh(); };
    onLoad(): void {
        macro.ENABLE_MULTI_TOUCH = true;
        installStorage(sys.localStorage);
        this.audio = new AudioDirector(this.node);
        this.revisit = new RevisitRewards(() => { const g = globalThis as any; return g.TTMinis?.game ?? g.tt; }, message => {
            if (message) this.revisitNotice = message;
            this.queueRevisitRefresh();
        });
        this.root = node(this.node, 'IronVectorRoot');
        this.content = node(this.root, 'Content');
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
        if (this.page === 'levels' && !this.levelPointer && this.inLevelViewport(p))
            this.levelPointer = { id, startY: p.y, startOffset: this.levelOffset, moved: false };
        this.router.down(id, p);
    }
    private movePointer(id: number, p: Point): void {
        const gesture = this.levelPointer;
        if (gesture && gesture.id === id) {
            const travel = p.y - gesture.startY;
            if (Math.abs(travel) >= 12 * this.levelScale) gesture.moved = true;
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
        if (this.page === 'levels' && !this.suspended && this.inLevelViewport(this.point(e)))
            this.setLevelOffset(this.levelOffset - e.getScrollY() * 0.8 / this.levelScale);
    }
    private inLevelViewport(p: Point): boolean {
        const v = this.levelViewport;
        return p.x >= v.left && p.x <= v.left + v.width && p.y >= v.top && p.y <= v.top + v.height;
    }
    private keyDown(e: EventKeyboard): void { if (this.keys.has(e.keyCode))
        return; this.audio.unlock(); this.keys.add(e.keyCode);
        if (this.page === 'menu' && !this.suspended) {
            if (e.keyCode === KeyCode.SPACE) this.startBattle(getUnlockedLevel());
            else if (e.keyCode === KeyCode.KEY_G) this.showGarage();
            return;
        }
        if ((this.page === 'levels' || this.page === 'garage') && !this.suspended) {
            if (e.keyCode === KeyCode.ESCAPE) this.showMenu();
            else if (this.page === 'levels' && e.keyCode === KeyCode.ARROW_UP) this.setLevelOffset(this.levelOffset - 112);
            else if (this.page === 'levels' && e.keyCode === KeyCode.ARROW_DOWN) this.setLevelOffset(this.levelOffset + 112);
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
            this.showPause();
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
        this.resetInput();
        this.page = page;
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
        this.clear('menu'); this.battle = undefined; this.audio.playMusic('music-menu');
        const p = node(this.content, 'MainMenu'), w = this.w, h = this.h, cx = w / 2;
        const g = node(p, 'Backdrop').addComponent(Graphics);
        rect(g, 0, 0, w, h, 0x101b15);
        const artScale = Math.max(w / 648, h / 1152);
        const artwork = node(p, 'MenuArtwork', cx, h / 2, 648 * artScale, 1152 * artScale);
        const sprite = artwork.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        if (this.menuBackground) { sprite.spriteFrame = this.menuBackground; sprite.sizeMode = Sprite.SizeMode.CUSTOM; }
        const details = node(p, 'MenuDetails').addComponent(Graphics);
        rect(details, 0, 55, 10, 180, 0xd79b45); line(details, 30, h - 50, w - 30, h - 50, 0xd79b45, 2, 90);
        const top = Math.max(this.inset.top + 42, 65), unlocked = getUnlockedLevel();
        const title1 = text(p, 'IRON', cx, top + 70, 102, 0xd9dfcf, w - 80); title1.fontFamily = 'Impact'; title1.isBold = true;
        const title2 = text(p, 'VECTOR', cx, top + 160, 102, 0xd99b44, w - 80); title2.fontFamily = 'Impact'; title2.isBold = true;
        const tagline = text(p, 'TACTICAL ARMORED COMBAT', cx, top + 230, 18, 0x8fa596, w - 80); tagline.fontFamily = 'Consolas';

        const progress = UNLOCK_ALL_LEVELS ? `ALL SECTORS UNLOCKED  ·  ${String(unlocked).padStart(2, '0')} / ${LEVELS.length}` : `CAMPAIGN  ${String(unlocked).padStart(2, '0')} / ${LEVELS.length}`;
        text(p, progress, cx, top + 530, 17, 0xd99b44, w - 70).fontFamily = 'Consolas';
        text(p, `GARAGE COIN  ${String(getGarageState().coins).padStart(5, '0')}`, cx, top + 562, 16, 0xb8c7ba, w - 70).fontFamily = 'Consolas';
        const btnW = Math.min(490, w - 72), base = Math.max(top + 620, h - this.inset.bottom - 360);
        this.pageButton(p, 'play', 'DEPLOY', cx, base, btnW, 86, 0xd99b44, 0xffd276, 0x111713, 30, 1, () => this.startBattle(unlocked), 'Impact');
        this.pageButton(p, 'campaign', 'LEVELS', cx, base + 102, btnW, 76, 0x34483e, 0x87a08f, 0xd7dfd2, 25, 1, () => this.showLevels(), 'Impact');
        this.pageButton(p, 'garage', 'GARAGE', cx, base + 194, btnW, 76, 0x263c31, 0xd3a04d, 0xe0c27b, 25, 1, () => this.showGarage(), 'Impact');
        const entries = (['sidebar','shortcut'] as RevisitMission[]).filter(m => this.revisit.supported(m));
        entries.forEach((mission, index) => {
            const x = cx + (entries.length === 1 ? 0 : index ? 140 : -140), y = h - this.inset.bottom - 54;
            const btn = this.pageButton(p, `revisit-${mission}`, mission === 'sidebar' ? 'PROFILE REWARD' : 'ADD HOME', x, y, 250, 64, 0x1d3027, 0xd5a34f, 0xe4d5ad, 17, 1, () => { this.revisitNotice = ''; this.revisitModal = mission; this.showMenu(); });
            if (!this.revisit.claimed(mission)) circle(btn.getComponent(Graphics)!, 108, -20, 6, 0xe76a54);
        });
        if (this.revisitNotice) text(p, this.revisitNotice, cx, h - this.inset.bottom - 100, 16, 0xe9c777, w - 60);
        if (!this.revisitModal && entries.some(m => !this.revisit.claimed(m)) && storage.getItem('iron-vector-revisit-guide-v1') !== '1') { this.revisitModal = 'intro'; storage.setItem('iron-vector-revisit-guide-v1', '1'); }
        if (this.revisitModal && entries.length) this.drawRevisitDialog(entries); else if (!entries.length) this.revisitModal = undefined;
        this.commit();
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
            text(frame, `Earn ${REVISIT_REWARD_COINS} coins for each mission.`, 0, -155, 21, 0xc3d0c1, 500);
            text(frame, 'Choose an option to see the steps.', 0, -110, 19, 0x9daf9f, 500);
            available.forEach((mission, i) => this.pageButton(frame, `guide-${mission}`, mission === 'sidebar' ? 'PROFILE REWARD' : 'ADD TO HOME', 0, -15 + i * 90, 440, 72, 0x344b3d, 0xd5a34f, 0xe4e8da, 22, scale, () => { this.revisitModal = mission; this.showMenu(); }, 'Impact'));
            this.pageButton(frame, 'guide-later', 'MAYBE LATER', 0, 220, 340, 70, 0x1b2a23, 0x68796b, 0xbac7ba, 19, scale, close);
        } else {
            const claimed = this.revisit.claimed(kind);
            const lines = kind === 'sidebar' ? ['1. Tap GET STARTED.', '2. Open Iron Vector from your', '    TikTok profile sidebar.', '3. Return to collect your reward.'] : ['1. Tap ADD NOW.', '2. Follow the TikTok steps to add', '    the game to your home screen.', '3. Return to collect your reward.'];
            lines.forEach((value, i) => this.menuText(frame, value, -235, -154 + i * 43, 21, 0xc3d0c1, 470, 'Arial'));
            text(frame, claimed ? 'REWARD CLAIMED' : `REWARD: ${REVISIT_REWARD_COINS} COINS`, 0, 52, 20, claimed ? 0x8fd0ae : 0xe5bf68, 450);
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
    private pageTarget(n: Node, id: string, w: number, h: number, scale: number, action: () => void): Target {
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
        if (this.page !== 'levels') this.levelOffset = 0;
        this.clear('levels'); this.audio.playMusic('music-menu'); this.background();
        const p = this.content, cx = this.w / 2, width = Math.min(560, this.w - this.inset.left - this.inset.right - 32);
        const top = this.inset.top + 170, bottom = this.h - this.inset.bottom - 112;
        this.levelListHeight = Math.max(220, bottom - top); this.levelScale = 1;
        this.levelViewport = { left: cx - width / 2, top, width, height: this.levelListHeight };
        const title = text(p, 'SELECT SECTOR', cx, this.inset.top + 66, 48, 0xe1e6d8, this.w - 60); title.fontFamily = 'Impact';
        const progress = getCampaignProgress(); text(p, `${progress.filter(v => v.cleared).length} / ${LEVELS.length} CLEARED`, cx, this.inset.top + 124, 18, 0xd49a46, 400).fontFamily = 'Consolas';
        const clip = node(p, 'SectorList', cx, top + this.levelListHeight / 2, width, this.levelListHeight); clip.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
        this.levelCards = [];
        LEVELS.forEach((level, index) => {
            const state = progress[index], accent = !state.unlocked ? 0x465149 : state.cleared ? 0xd5a246 : 0x6fc5bb;
            const card = this.box(clip, `Sector-${level.id}`, 0, -this.levelListHeight / 2 + 49 + index * 112, width - 4, 98, state.unlocked ? 0x111a16 : 0x0d120f, accent, 199);
            rect(card.getComponent(Graphics)!, -(width - 4) / 2 + 2, -49, 8, 98, accent);
            this.menuText(card, String(level.id).padStart(2, '0'), -width / 2 + 28, -3, 39, 0xe0e5d8, 65, 'Impact');
            this.menuText(card, state.unlocked ? level.name : 'CLASSIFIED', -width / 2 + 105, -11, 20, 0xd9dfd2, width - 130, 'Consolas', true);
            this.menuText(card, state.cleared ? 'CLEARED' : state.unlocked ? 'READY' : 'LOCKED', -width / 2 + 105, 24, 15, accent, 200, 'Consolas');
            if (state.cleared) this.menuText(card, '★'.repeat(state.stars) + '☆'.repeat(3 - state.stars), width / 2 - 110, 24, 20, 0xffd05c, 90, 'Georgia');
            const target = this.pageTarget(card, `level-${level.id}`, width - 4, 98, 1, () => this.startBattle(level.id)); target.enabled = state.unlocked;
            this.levelCards.push({ node: card, target, row: index });
        });
        this.levelScrollbar = node(p, 'Scrollbar', cx + width / 2 + 8, top).addComponent(Graphics);
        this.pageButton(p, 'back', 'BACK TO HQ', cx, this.h - this.inset.bottom - 55, Math.min(400, this.w - 60), 76, 0x34453c, 0x82988a, 0xd9e0d3, 24, 1, () => this.showMenu(), 'Impact');
        this.setLevelOffset(this.levelOffset); this.commit();
    }
    private setLevelOffset(value: number): void {
        const contentHeight = LEVELS.length * 112, height = this.levelListHeight, max = Math.max(0, contentHeight - height);
        this.levelOffset = clamp(value, 0, max); const v = this.levelViewport;
        for (const card of this.levelCards) {
            const y = card.row * 112 - this.levelOffset;
            card.node.setPosition(card.node.position.x, -(-height / 2 + y + 49));
            const top = Math.max(0, y), bottom = Math.min(height, y + 98);
            card.node.active = bottom > top; card.target.y = v.top + (top + bottom) / 2; card.target.height = Math.max(0, bottom - top);
        }
        if (this.levelScrollbar) { const g = this.levelScrollbar; g.clear(); rect(g, 0, 0, 6, height, 0x34463a, 180, 3); const handle = Math.max(42, height * height / contentHeight); if (max > 0) rect(g, 0, (height - handle) * this.levelOffset / max, 6, handle, 0xd5a246, 242, 3); }
    }
    private showGarage(): void {
        const entering = this.page !== 'garage', state = getGarageState();
        if (entering || !this.garagePreview) { this.garagePreview = { ...state.equipped }; this.garageSlot = 'turret'; this.garageSelectedId = this.garagePreview.turret; this.garagePage = 0; this.toast = ''; }
        this.clear('garage'); this.audio.playMusic('music-menu'); this.background();
        const p = this.content, w = this.w, cx = w / 2, top = this.inset.top, slots: EquipmentSlot[] = ['turret','loader','tracks','armor','shield','stealth','repair','paint'];
        this.pageButton(p, 'back', '← HQ', this.inset.left + 60, top + 40, 112, 65, 0x1d2b24, 0x607267, 0xdbe3d6, 22, 1, () => this.showMenu());
        const heading = text(p, 'TANK GARAGE', cx, top + 40, 32, 0xdbe3d6, 300); heading.fontFamily = 'Impact';
        text(p, `${String(state.coins).padStart(5, '0')} C`, w - this.inset.right - 65, top + 40, 21, 0xf0c86e, 130).fontFamily = 'Consolas';
        const gap = 6, tabW = (w - 40 - 3 * gap) / 4;
        slots.forEach((slot, i) => {
            const meta = SLOT_META[slot], active = slot === this.garageSlot, x = 20 + tabW / 2 + (i % 4) * (tabW + gap), y = top + 112 + Math.floor(i / 4) * 80;
            const btn = this.pageButton(p, `slot-${slot}`, meta.name, x, y, tabW, 76, active ? 0x29372f : 0x151f1a, active ? meta.accent : 0x46554c, active ? 0xdbe3d6 : 0xadbcb0, 21, 1, () => {
                this.garageSlot = slot; this.garageSelectedId = this.garagePreview![slot]; this.garagePage = Math.max(0, Math.floor(ACCESSORIES[slot].findIndex(item => item.id === this.garageSelectedId) / 3)); this.toast = ''; this.showGarage();
            }); rect(btn.getComponent(Graphics)!, -tabW / 2, 34, tabW, 4, meta.accent, active ? 255 : 102);
        });
        const previewY = top + 355, mid = cx - 100;
        this.box(p, 'PreviewPanel', cx, previewY, w - 40, 250, 0x0e1713, 0x576a5e, 110);
        text(p, 'LIVE PREVIEW', mid, previewY - 100, 19, 0xdbe3d6, 250);
        const pad = node(p, 'PreviewPad', mid, previewY + 18).addComponent(Graphics); ring(pad, 0, 0, 98, 0x586b5e, 2, 110);
        this.drawGarageTank(p, mid, previewY + 22, this.garagePreview!);
        const profile = getCombatProfile(this.garagePreview!), saved = getCombatProfile(state.equipped), sx = cx + 70;
        const stats: Array<{ label: string; key: keyof CombatProfile; unit: string; decimals?: number }> = [
            {label:'HP',key:'health',unit:''},{label:'ATK',key:'attack',unit:''},{label:'RATE',key:'fireRate',unit:'/s',decimals:1},{label:'AMMO',key:'magazineCapacity',unit:''},
            {label:'RELOAD',key:'reloadRate',unit:'/s',decimals:1},{label:'SPEED',key:'speed',unit:''},{label:'DEF',key:'defense',unit:'%'},{label:'TURN',key:'turnRate',unit:'°/s'}];
        this.menuText(p, 'COMBAT STATS', sx, previewY - 103, 18, 0xdbe3d6, 220, 'Arial');
        stats.forEach((row, i) => { const val = Number(profile[row.key]), delta = val - Number(saved[row.key]), y = previewY - 70 + i * 25;
            this.menuText(p, row.label, sx, y, 16, 0xbbcabd, 90, 'Arial');
            this.menuText(p, `${val.toFixed(row.decimals ?? 0)}${row.unit}${Math.abs(delta) < .01 ? '' : ` (${delta > 0 ? '+' : ''}${delta.toFixed(row.decimals ?? 0)})`}`, sx + 92, y, 16, delta > .01 ? 0x8ee0b3 : delta < -.01 ? 0xef9a81 : 0xdbe3d6, Math.max(80, w - sx - 112), 'Consolas'); });
        const items = ACCESSORIES[this.garageSlot], pages = Math.max(1, Math.ceil(items.length / 3)), listY = top + 538;
        this.garagePage = clamp(this.garagePage, 0, pages - 1);
        items.slice(this.garagePage * 3, this.garagePage * 3 + 3).forEach((item, i) => {
            const equipped = state.equipped[this.garageSlot] === item.id, owned = state.owned[this.garageSlot].includes(item.id), selected = item.id === this.garageSelectedId;
            const card = this.box(p, `item-${item.id}`, cx, listY + i * 88, w - 40, 80, selected ? 0x26352d : 0x17231d, selected ? item.accent : 0x526157, selected ? 242 : 90);
            rect(card.getComponent(Graphics)!, -(w - 40) / 2, -40, 6, 80, item.accent, 220);
            this.menuText(card, item.name, -(w - 40) / 2 + 20, -15, 23, 0xdbe3d6, w - 230, 'Arial');
            this.menuText(card, item.perks[0] || '', -(w - 40) / 2 + 20, 18, 17, 0xaebdaf, w - 230, 'Arial');
            const status = text(card, equipped ? 'EQUIPPED' : owned ? 'OWNED' : `${item.cost} COIN`, (w - 40) / 2 - 88, 0, 19, equipped ? 0x8ee0b3 : owned ? 0xb6c6b8 : 0xe7be68, 155); status.fontFamily = 'Arial';
            this.pageTarget(card, `item-${item.id}`, w - 40, 80, 1, () => { this.garageSelectedId = item.id; this.garagePreview = { ...this.garagePreview!, [this.garageSlot]: item.id }; this.toast = ''; this.showGarage(); });
        });
        const pagerY = listY + 264;
        this.pageButton(p, 'garage-prev', '←', cx - 180, pagerY, 80, 76, 0x26382f, 0x455149, 0xd8e0d6, 28, 1, this.garagePage > 0 ? () => { this.garagePage--; this.showGarage(); } : undefined);
        text(p, `${this.garagePage + 1} / ${pages}`, cx, pagerY, 20, 0xdbe3d6, 140).fontFamily = 'Consolas';
        this.pageButton(p, 'garage-next', '→', cx + 180, pagerY, 80, 76, 0x26382f, 0xd5a34f, 0xd8e0d6, 28, 1, this.garagePage < pages - 1 ? () => { this.garagePage++; this.showGarage(); } : undefined);
        const item = items.find(entry => entry.id === this.garageSelectedId) || items[0], detailY = pagerY + 100;
        this.box(p, 'Details', cx, detailY, w - 40, 130, 0x141f19, item.accent, 128);
        this.menuText(p, item.name, 35, detailY - 43, 22, 0xdbe3d6, w - 70, 'Arial');
        const desc = this.menuText(p, item.description, 35, detailY - 7, 17, 0xb6c6b8, w - 70, 'Arial'); desc.node.getComponent(UITransform)!.setContentSize(w - 70, 44); desc.enableWrapText = true;
        this.menuText(p, item.perks.join('  ·  '), 35, detailY + 43, 17, 0xe5c888, w - 70, 'Arial');
        const owned = state.owned[this.garageSlot].includes(item.id), equipped = state.equipped[this.garageSlot] === item.id;
        const canUnequip = (this.garageSlot === 'shield' || this.garageSlot === 'stealth' || this.garageSlot === 'repair') && item.id !== 'none' && equipped;
        const action = !owned ? 'BUY & EQUIP' : canUnequip ? 'UNEQUIP' : equipped ? 'EQUIPPED' : 'EQUIP';
        this.pageButton(p, 'equip', action, cx, Math.min(this.h - this.inset.bottom - 52, detailY + 112), Math.min(440, w - 50), 76, equipped && !canUnequip ? 0x1b2922 : 0x26382f, item.accent, 0xe5e6d9, 23, 1, equipped && !canUnequip ? undefined : () => {
            if (canUnequip) { const updated = unequipAccessory(this.garageSlot as 'shield'|'stealth'|'repair'); this.garagePreview = { ...updated.equipped }; this.garageSelectedId = 'none'; this.toast = 'Module removed.'; }
            else { const result = purchaseAccessory(this.garageSlot, item.id); if (result.success) { this.garagePreview = { ...result.state.equipped }; this.toast = 'Loadout saved.'; } else this.toast = 'Not enough coins.'; } this.showGarage();
        });
        if (this.toast) text(p, this.toast, cx, this.h - this.inset.bottom - 12, 16, 0xe5c888, w - 40);
        this.commit();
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
    private drawGarageTank(parent: Node, x: number, y: number, loadout: Loadout): void {
        const tank = node(parent, 'TankPreview', x, y); tank.angle = 0.28 * 180 / Math.PI; tank.setScale(0.82, 0.82, 1);
        const g = tank.addComponent(Graphics), paint = getAccessory('paint', loadout.paint), body = paint.tint === 0xffffff ? 0x4e6e50 : (paint.tint ?? 0x4e6e50);
        g.fillColor = color(0x030705, 179); g.ellipse(10, -14, 93, 71); g.fill();
        const plate = (x: number, y: number, w: number, h: number, fill: number, border: number, radius = 6, thick = 2) => {
            rect(g, x, y, w, h, fill, 255, radius); g.strokeColor = color(border, 210); g.lineWidth = thick; g.roundRect(x, -y - h, w, h, radius); g.stroke();
        };
        const heavy = loadout.tracks === 'heavy' || loadout.tracks === 'behemoth';
        const tw = loadout.tracks === 'behemoth' ? 43 : loadout.tracks === 'heavy' ? 39 : ['gale','levitate'].includes(loadout.tracks) ? 29 : 34;
        const track = ['ranger','gale'].includes(loadout.tracks) ? 0x263a43 : ['vector','crab'].includes(loadout.tracks) ? 0x21423b : loadout.tracks === 'levitate' ? 0x24384e : 0x202b25;
        const trackAccent = loadout.tracks === 'levitate' ? 0x78dfff : heavy ? 0xb2916d : 0x6f8275;
        plate(-86, -68, tw, 136, track, trackAccent, 10, 3); plate(86 - tw, -68, tw, 136, track, trackAccent, 10, 3);
        for (let ty = -51; ty <= 51; ty += 17) { line(g, -82, ty, -82 + tw - 8, ty, 0x0b100d, heavy ? 5 : 3); line(g, 78 - tw, ty, 82, ty, 0x0b100d, heavy ? 5 : 3); }
        plate(-55, -70, 110, 140, body, 0xbecab8, 18, 4);
        line(g, -42, -47, 42, -47, 0xd5a34f, 2, 191); line(g, -42, 48, 42, 48, 0xd5a34f, 2, 191);
        const tier = Math.max(0, ACCESSORIES.armor.findIndex(a => a.id === loadout.armor));
        if (tier) { const armor = getAccessory('armor', loadout.armor), pw = Math.min(12 + tier * 2, 26); plate(-59 - pw, -57, pw, 114, 0x27312d, armor.accent, 5, 3); plate(59, -57, pw, 114, 0x27312d, armor.accent, 5, 3); }
        const loader = getAccessory('loader', loadout.loader), count = clamp(Math.round((loader.magazineCapacity ?? 10) / 4), 2, 5), rw = count * 13 + 9;
        plate(-rw / 2, 37, rw, 25, 0x17231d, loader.accent, 5);
        for (let i = 0; i < count; i++) rect(g, (i - (count - 1) / 2) * 13 - 4, 42, 8, 15, loader.accent, 225, 3);
        if (loadout.repair !== 'none') { const accent = getAccessory('repair', loadout.repair).accent; plate(27, 7, 31, 45, 0x17231d, accent); rect(g, 38, 16, 9, 27, accent); rect(g, 31, 25, 23, 9, accent); }
        if (loadout.shield !== 'none') { const accent = getAccessory('shield', loadout.shield).accent; circle(g, 0, 0, 99, accent, 25); ring(g, 0, 0, 97, accent, loadout.shield === 'titan' ? 8 : 3, 191); }
        const turret = getAccessory('turret', loadout.turret); circle(g, 0, 0, loadout.turret === 'scatter' ? 48 : 43, body); ring(g, 0, 0, 43, 0xd5decf, 4, 204); circle(g, 0, 0, 22, 0x21342a); ring(g, 0, 0, 22, turret.accent, 3);
        if (loadout.turret === 'scatter' || loadout.turret === 'twin') {
            const barrels = loadout.turret === 'scatter' ? [-13, 0, 13] : [-10, 10];
            barrels.forEach(tx => plate(tx - 5, -118, 10, 94, 0x3b5543, turret.accent, 4));
        } else {
            const bw = loadout.turret === 'piercer' ? 14 : ['howitzer','plasma'].includes(loadout.turret) ? 30 : 20;
            const len = loadout.turret === 'railgun' ? 137 : loadout.turret === 'piercer' ? 126 : 104;
            plate(-bw / 2, -len, bw, len - 23, loadout.turret === 'plasma' ? 0x35365b : 0x405b45, turret.accent, 6, 3);
            rect(g, -bw / 2 - 2, -len - 7, bw + 4, 15, turret.accent, 255, 4);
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
    private battleViewportTop(): number { return this.inset.top + 140; }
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
        const bar = node(this.hud, 'TopBar').addComponent(Graphics);
        rect(bar, 0, 0, this.w, top + 140, 0x0b110e, 248); line(bar, 0, top + 140, this.w, top + 140, 0x526449, 2);
        this.hudText = text(this.hud, '', left + 245, top + 25, 20, 0xe7c477, 270);
        this.statusText = text(this.hud, '', this.w / 2, top + 77, 18, 0xb6d0b0, this.w - 54);
        this.buffText = text(this.hud, '', this.w / 2, top + 113, 14, 0x93d6bd, this.w - 50);
        this.hp = node(this.hud, 'HP', left + 110, top + 47).addComponent(Graphics);
        this.button(this.hud, 'pause', 'II', left + 40, top + 34, 80, 68, () => this.showPause());
        const minTap = this.minimumTapSize(), pauseTarget = this.targets[this.targets.length - 1]; pauseTarget.width = Math.max(pauseTarget.width, minTap); pauseTarget.height = Math.max(pauseTarget.height, minTap);
        const fy = this.h - this.inset.bottom - 125, fx = right - 95;
        const add = (id: string, label: string, x: number, y: number, r: number, accent: number, click: () => void, hold = false) => {
            const g = node(this.hud!, id + '-visual', x, y).addComponent(Graphics); circle(g, 0, 0, r, 0x101d17, 225); ring(g, 0, 0, r, accent, 3); ring(g, 0, 0, r - 8, accent, 1, 85); text(g.node, label, 0, 0, r * .37, accent, r * 1.8);
            this.targets.push({ id, x, y, width: r * 2, height: r * 2, radius: Math.max(r, minTap / 2), hold, onClick: click });
        };
        add('fire', 'FIRE', fx, fy, 72, 0xe97d53, () => p.shoot(p.lastMove, this.battle!.now), true);
        if (p.hasShieldModule()) add('shield', 'AEGIS', fx - 190, fy - 145, 42, 0x62c7c1, () => this.battle!.useSkill('shield'));
        if (p.hasStealthModule()) add('stealth', 'CLOAK', fx - 95, fy - 145, 42, 0xb58be5, () => this.battle!.useSkill('stealth'));
        if (p.hasRepairModule()) add('repair', 'FIX', fx, fy - 145, 42, 0x83d482, () => this.battle!.useSkill('repair'));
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
                const enemy = t instanceof Enemy;
                let body = enemy ? ({ scout: 0xb7944f, assault: 0xb05c40, heavy: 0x8e694d, elite: 0x72558c, boss: 0xa14338 }[t.enemyType]) : 0x789270;
                if (!enemy && t.tint !== 0xffffff)
                    body = t.tint;
                drawTank(n.addComponent(Graphics), body, enemy ? 0xf0bb78 : 0xc8d5a0);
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
        for (const item of b.pickups) this.drawPickup(g, item.x, item.y, item.type);
        for (const effect of b.effects) {
            const t = clamp((b.now - effect.born) / 500, 0, 1);
            ring(g, effect.x, effect.y, Math.max(2, effect.radius * t), effect.color, Math.max(1, 5 * (1 - t)), Math.round(220 * (1 - t)));
        }
        // Keep bullets and health bars above the hulls.
        g.node.setSiblingIndex(this.world.children.length - 1);
        this.hudText!.string = `SECTOR ${String(b.level).padStart(2, '0')}  /  ${p.currentAmmo} / ${p.magazineCapacity} AMMO`;
        this.statusText!.string = `HOSTILES ${b.remaining}   SCORE ${b.score}   COINS ${getGarageState().coins}`;
        const cooldown = (ready: number) => Math.ceil(Math.max(0, ready - b.now) / 1000);
        this.buffText!.string = `AEGIS ${p.hasShieldModule() ? cooldown(p.skillReadyAt) + 's' : '--'}   CLOAK ${p.hasStealthModule() ? cooldown(p.stealthReadyAt) + 's' : '--'}   FIX ${p.repairUsesRemaining} / ${cooldown(p.repairReadyAt)}s   ${p.getActiveBuffs(b.now).map(v => POWER_UPS[v.type].shortName).join(' ')}`;
        this.hp!.clear();
        rect(this.hp!, 0, 0, 220, 12, 0x29382b);
        rect(this.hp!, 0, 0, 220 * p.health / p.maxHealth, 12, p.health / p.maxHealth < 0.3 ? 0xd96b4a : 0x84bd79);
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
                const ex = clamp(x, this.inset.left + 28, this.w - this.inset.right - 28), ey = clamp(y, this.battleViewportTop() + 25, this.h - 300);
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
                if (ready > this.battle!.now && t.radius)
                    circle(g, t.x, t.y, t.radius - 4, 0x07100c, 120);
            }
        }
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
        const b = this.battle!, label = text(f, `SECTOR ${String(b.level).padStart(2,'0')}  /  ${LEVELS[b.level - 1].name}`, 0, -130, 16, 0x9cad9f, 480); label.fontFamily = 'Consolas';
        text(f, 'Combat paused. Choose your next action.', 0, -80, 17, 0xaebcaf, 490);
        this.pageButton(f, 'resume', 'CONTINUE', 0, 0, 420, 86, 0xd49a45, 0xe2c07a, 0x111713, 25, scale, () => this.resume(), 'Impact');
        this.pageButton(f, 'retry', 'RESTART', 0, 105, 420, 86, 0x40574b, 0xe2c07a, 0xe1e7da, 25, scale, () => this.startBattle(this.battle!.level), 'Impact');
        this.pageButton(f, 'menu', 'MAIN MENU', 0, 210, 420, 86, 0x1a2822, 0xe2c07a, 0xd8dfd3, 25, scale, () => this.showMenu(), 'Impact');
        this.pageButton(this.overlay, 'sound', this.audio.muted ? 'SOUND OFF' : 'SOUND ON', this.inset.left + 65, this.inset.top + 30, 130, 58, 0x17231e, 0x607267, 0xaebcaf, 15, 1, () => { this.audio.toggle(); this.showPause(); });
        this.commit();
    }
    private resume(): void { if (this.suspended)
        return; this.overlay?.destroy(); this.overlay = undefined; this.paused = false; this.resetInput(); this.createHud(); }
    private showResult(result: Settlement): void {
        if (result.won) { this.showVictory(result); return; }
        const first = !this.resultShown; this.resultShown = true; this.paused = true; this.resetInput(); this.router.joystickEnabled = false; this.overlay?.destroy();
        this.overlay = node(this.content, 'DefeatOverlay'); rect(this.overlay.addComponent(Graphics), 0, 0, this.w, this.h, 0x0b110e); this.targets = [];
        const cx = this.w / 2, cy = this.h / 2;
        text(this.overlay, 'TANK DESTROYED', cx, cy - 250, 43, 0xe18461, this.w - 60).fontFamily = 'Impact';
        text(this.overlay, 'REGROUP AND REDEPLOY', cx, cy - 180, 22, 0xe7c477, this.w - 60);
        text(this.overlay, `SCORE ${result.score}    COINS +${result.coins}`, cx, cy - 95, 22, 0xc3d1b8, this.w - 60);
        text(this.overlay, `SECTOR ${result.level}   BEST ${result.best}`, cx, cy - 50, 18, 0x8da784, this.w - 60);
        this.pageButton(this.overlay, 'continue', 'RETRY SECTOR', cx, cy + 70, Math.min(460, this.w - 70), 80, 0xd49a45, 0xe2c07a, 0x111713, 24, 1, () => this.startBattle(result.level), 'Impact');
        this.pageButton(this.overlay, 'results-menu', 'MAIN MENU', cx, cy + 170, Math.min(460, this.w - 70), 80, 0x34483e, 0x82988a, 0xd9e0d3, 24, 1, () => this.showMenu(), 'Impact');
        this.commit(); if (first) this.audio.play('defeat');
    }
    private showVictory(result: Settlement): void {
        const first = !this.resultShown; this.resultShown = true; this.paused = true; this.resetInput(); this.router.joystickEnabled = false; this.overlay?.destroy();
        this.overlay = node(this.content, 'VictoryOverlay'); this.targets = []; rect(this.overlay.addComponent(Graphics), 0, 0, this.w, this.h, 0x030705, 215);
        const scale = Math.min(1, (this.w - this.inset.left - this.inset.right - 20) / 570, (this.h - this.inset.top - this.inset.bottom - 20) / 760);
        const f = node(this.overlay, 'VictoryFrame', this.w / 2, this.h / 2); f.setScale(scale, scale, 1);
        const plate = this.box(f, 'Frame', 0, 0, 570, 760, 0x101914, 0xd59b45, 220); rect(plate.getComponent(Graphics)!, -285, -380, 10, 760, 0xd59b45);
        text(f, 'SECTOR CLEARED', 0, -292, 45, 0xdce3d3, 510).fontFamily = 'Impact';
        text(f, `${String(result.level).padStart(2,'0')}  /  ${LEVELS[result.level - 1].name}`, 0, -225, 17, 0xd8a14e, 500).fontFamily = 'Consolas';
        const count = clamp(Math.floor(result.stars), 0, 3); text(f, Array.from({length:3}, (_, i) => i < count ? '★' : '☆').join('  '), 0, -155, 48, 0xffd05c, 400).fontFamily = 'Georgia';
        const stats = [{ label:'SCORE', value:String(result.score).padStart(6,'0') }, { label:'BEST', value:String(result.best).padStart(6,'0') }, { label:'TIME', value:`${result.elapsed.toFixed(1)}s` }, { label:'COINS', value:`+${result.coins}` }];
        this.box(f, 'VictoryStats', 0, -40, 480, 160, 0x0a110e, 0x788b7b, 89);
        stats.forEach((stat, i) => { const x = i % 2 ? 115 : -115, y = i < 2 ? -80 : -10; text(f, stat.label, x, y, 15, 0x7f9183, 180).fontFamily = 'Consolas'; text(f, stat.value, x, y + 30, 26, 0xdce3d3, 180).fontFamily = 'Impact'; });
        const final = result.level >= LEVELS.length;
        text(f, final ? 'CAMPAIGN COMPLETE' : `NEXT SECTOR ${String(result.level + 1).padStart(2,'0')} / ${LEVELS[result.level].name}`, 0, 100, 16, 0x9fb0a1, 500).fontFamily = 'Consolas';
        this.pageButton(f, 'next-sector', final ? 'RETURN TO HQ' : 'NEXT SECTOR', 0, 185, 440, 80, 0xd99b44, 0xe2c07a, 0x101713, 24, scale, () => final ? this.showMenu() : this.startBattle(result.level + 1), 'Impact');
        this.pageButton(f, 'retry-sector', 'RETRY SECTOR', 0, 285, 440, 80, 0x50645a, 0xe2c07a, 0x101713, 24, scale, () => this.startBattle(result.level), 'Impact');
        this.commit(); if (first) this.audio.play('victory');
    }
    update(dt: number): void {
        if (this.page !== 'battle' || !this.battle || this.suspended)
            return;
        if (!this.paused) {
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
        this.renderBattle();
        if (this.battle.result && !this.resultShown)
            this.showResult(this.battle.result);
    }
}
