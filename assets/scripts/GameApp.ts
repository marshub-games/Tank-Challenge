import { _decorator, Component, Node, Graphics, UITransform, Label, LabelOutline, view, ResolutionPolicy, input, Input, EventTouch, EventMouse, EventKeyboard, KeyCode, Vec3, game, Game, sys, UIOpacity, Mask, macro } from 'cc';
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
import { miniGame, safeInsets, launchLevel } from './platform/Platform';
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
    private root!: Node;
    private content!: Node;
    private world?: Node;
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
    private w = 1152;
    private h = 648;
    private inset = { left: 20, right: 20, top: 8, bottom: 14 };
    private camera = new Vec();
    private levelOffset = 0;
    private levelScale = 1;
    private levelViewport = { left: 0, top: 0, width: 0, height: 0 };
    private levelPointer?: { id: number; startY: number; startOffset: number; moved: boolean };
    private levelCards: Array<{ node: Node; target: Target; row: number }> = [];
    private levelScrollbar?: Graphics;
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
        // TikTok normally supplies a landscape canvas from game.json. If the
        // host still provides a portrait canvas, rotate the scene and let Cocos
        // transform input through the same root node.
        this.rotatedCanvas = frame.height > frame.width;
        if (this.rotatedCanvas)
            view.setDesignResolutionSize(GAME_HEIGHT, GAME_WIDTH, ResolutionPolicy.FIXED_WIDTH);
        else
            view.setDesignResolutionSize(GAME_WIDTH, GAME_HEIGHT, ResolutionPolicy.FIXED_HEIGHT);
        const size = view.getVisibleSize();
        this.w = this.rotatedCanvas ? size.height : size.width;
        this.h = this.rotatedCanvas ? size.width : size.height;
        this.inset = safeInsets(this.w, this.h, this.rotatedCanvas);
        this.content.active = true;
        this.root.angle = this.rotatedCanvas ? 90 : 0;
        if (this.rotatedCanvas) this.root.setPosition(-this.h / 2, -this.w / 2);
        else this.root.setPosition(-this.w / 2, this.h / 2);
        this.root.getComponent(UITransform)!.setContentSize(this.w, this.h);
        this.resetInput();
        if (this.page === 'battle' && this.battle) {
            this.createHud();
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
    private minimumTapSize(): number { const frame = view.getFrameSize(); return 44 * this.h / Math.max(1, this.rotatedCanvas ? frame.width : frame.height); }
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
        this.clear('menu');
        this.battle = undefined;
        this.audio.playMusic('music-menu');
        // The Phaser menu background and tank are drawn in code, rather than
        // using the unrelated bg.png from the original template.
        const leftInset = Math.max(0, this.inset.left - 66);
        const rightInset = Math.max(0, this.inset.right - 66);
        const topInset = Math.max(0, this.inset.top - 52);
        const bottomInset = Math.max(0, this.inset.bottom - 54);
        const usableWidth = this.w - leftInset - rightInset;
        const usableHeight = this.h - topInset - bottomInset;
        const scale = Math.min(1, usableWidth / GAME_WIDTH, usableHeight / GAME_HEIGHT);
        const menuWidth = usableWidth / scale;
        const menuHeight = usableHeight / scale;
        const menu = node(this.content, 'MainMenu', leftInset, topInset);
        menu.setScale(scale, scale, 1);
        this.drawMenuBackdrop(menu, menuWidth, menuHeight);

        this.menuText(menu, 'IRON', 82, 165, 118, 0xd9dfcf, 510, 'Impact', true, true).node.setScale(1.06, 1, 1);
        this.menuText(menu, 'VECTOR', 82, 266, 118, 0xd99b44, 510, 'Impact', true, true).node.setScale(1.06, 1, 1);
        this.menuTrackedText(menu, 'TACTICAL ARMORED COMBAT // H5', 88, 330, 16, 0x8fa596, 4);
        const unlocked = getUnlockedLevel();
        const progress = UNLOCK_ALL_LEVELS
            ? `ALL SECTORS UNLOCKED  ·  PROGRESS ${String(unlocked).padStart(2, '0')} / ${LEVELS.length}`
            : `CAMPAIGN  ${String(unlocked).padStart(2, '0')} / ${LEVELS.length}  ·  PROGRESS SAVED`;
        this.menuTrackedText(menu, progress, 90, 363, 12, 0xd99b44, 2);
        this.menuTrackedText(menu, `GARAGE COIN  ${String(getGarageState().coins).padStart(5, '0')}`, 90, 391, 11, 0xb8c7ba, 2);
        this.drawMenuTank(menu, menuWidth - 320, 260);

        this.menuButton(menu, 'play', 'DEPLOY', 282, 463, 384, 74, 0xd99b44, 0xffd276, 0x111713, 28, scale, () => this.startBattle(unlocked));
        this.menuButton(menu, 'campaign', 'LEVELS', 620, 463, 258, 74, 0x34483e, 0x87a08f, 0xd7dfd2, 22, scale, () => this.showLevels());
        this.menuButton(menu, 'garage', 'GARAGE', 894, 463, 226, 74, 0x263c31, 0xd3a04d, 0xe0c27b, 20, scale, () => this.showGarage());
        this.menuText(menu, 'LEFT STICK MOVE   ·   FIRE SHOOT   ·   Q SHIELD   ·   E CLOAK   ·   G GARAGE'.split('').join('\u200a'), 90, 538, 16, 0xc3cec0, 870, 'Arial');
        const system = 'SYS.04  /  AI ONLINE';
        this.menuTrackedText(menu, system, menuWidth - 76 - system.length * (12 * 0.55 + 2), menuHeight - 60, 12, 0xd99b44, 2);
        const sidebar = this.revisit.supported('sidebar'), shortcut = this.revisit.supported('shortcut');
        const entries = ([sidebar ? 'sidebar' : undefined, shortcut ? 'shortcut' : undefined].filter(Boolean)) as RevisitMission[];
        entries.forEach((mission, index) => {
            const claimed = this.revisit.claimed(mission), x = menuWidth - 109 - index * 170;
            const label = mission === 'sidebar' ? 'PROFILE REWARD' : 'ADD HOME';
            const button = this.pageButton(menu, `revisit-${mission}`, label, x, 38, 160, 48, 0x1d3027, 0xd5a34f, 0xe4d5ad, 15, scale, () => {
                this.revisitNotice = ''; this.revisitModal = mission; this.showMenu();
            });
            const hit = this.targets[this.targets.length - 1];
            const minTap = this.minimumTapSize();
            hit.width = Math.max(hit.width, minTap); hit.height = Math.max(hit.height, minTap);
            if (!claimed) circle(button.getComponent(Graphics)!, 67, -15, 5, 0xe76a54);
        });
        if (this.revisitNotice) text(menu, this.revisitNotice, menuWidth / 2, menuHeight - 26, 15, 0xe9c777, Math.min(800, menuWidth - 80));
        if (!this.revisitModal && entries.some(m => !this.revisit.claimed(m)) && storage.getItem('iron-vector-revisit-guide-v1') !== '1') {
            this.revisitModal = 'intro';
            storage.setItem('iron-vector-revisit-guide-v1', '1');
        }
        if (this.revisitModal && entries.length) this.drawRevisitDialog(entries);
        else if (!entries.length) this.revisitModal = undefined;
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
        const backdrop = node(this.content, 'RevisitGuide');
        rect(backdrop.addComponent(Graphics), 0, 0, this.w, this.h, 0x020604, 220);
        const scale = Math.min(1, (this.w - this.inset.left - this.inset.right) / 680, (this.h - this.inset.top - this.inset.bottom) / 420);
        const frame = node(backdrop, 'RevisitFrame', this.w / 2, this.h / 2);
        frame.setScale(scale, scale, 1);
        this.box(frame, 'GuideFrame', 0, 0, 660, 400, 0x101914, 0xd5a34f, 220);
        const kind = this.revisitModal!;
        const heading = kind === 'intro' ? 'REVISIT REWARDS' : kind === 'sidebar' ? 'PROFILE REWARD' : 'ADD TO HOME SCREEN';
        const title = text(frame, heading, 0, -145, 35, 0xe0e7d9, 600); title.fontFamily = 'Impact';
        const close = () => { this.revisitModal = undefined; this.revisitNotice = ''; this.showMenu(); };
        this.pageButton(frame, 'revisit-close', '×', 298, -165, 48, 48, 0x1b2a23, 0x758a7a, 0xdde4d5, 26, scale, close);
        if (kind === 'intro') {
            text(frame, `Earn ${REVISIT_REWARD_COINS} coins for each completed mission.`, 0, -76, 20, 0xc3d0c1, 590);
            text(frame, 'Choose an option to see the steps.', 0, -36, 18, 0x9daf9f, 590);
            available.forEach((mission, i) => this.pageButton(frame, `guide-${mission}`, mission === 'sidebar' ? 'PROFILE REWARD' : 'ADD TO HOME', available.length === 1 ? 0 : (i === 0 ? -145 : 145), 54, 260, 62, 0x344b3d, 0xd5a34f, 0xe4e8da, 20, scale, () => { this.revisitModal = mission; this.showMenu(); }, 'Impact'));
            this.pageButton(frame, 'guide-later', 'MAYBE LATER', 0, 146, 200, 46, 0x1b2a23, 0x68796b, 0xbac7ba, 15, scale, close);
        } else {
            const claimed = this.revisit.claimed(kind);
            const lines = kind === 'sidebar'
                ? ['1. Tap GET STARTED to open your TikTok profile.', '2. Open Iron Vector from your profile sidebar.', '3. Return here to receive your reward.']
                : ['1. Tap ADD NOW and follow the TikTok instructions.', '2. Add Iron Vector to your device home screen.', '3. Return here to receive your reward.'];
            lines.forEach((line, i) => this.menuText(frame, line, -270, -76 + i * 37, 18, 0xc3d0c1, 545, 'Arial'));
            text(frame, claimed ? 'REWARD CLAIMED' : `REWARD: ${REVISIT_REWARD_COINS} COINS`, 0, 48, 18, claimed ? 0x8fd0ae : 0xe5bf68, 500);
            const launchText = kind === 'sidebar' ? 'GET STARTED' : 'ADD NOW';
            this.pageButton(frame, 'revisit-start', launchText, -144, 126, 250, 58, 0xd49a45, 0xffd276, 0x111713, 20, scale, () => { close(); this.revisit.start(kind); }, 'Impact');
            this.pageButton(frame, 'revisit-check', claimed ? 'CLAIMED' : 'CHECK REWARD', 144, 126, 250, 58, 0x344b3d, 0x93a696, 0xe1e7da, 18, scale, claimed ? undefined : () => { this.revisitNotice = ''; this.revisit.refresh(true, kind); }, 'Impact');
            if (this.revisitNotice) text(frame, this.revisitNotice, 0, 184, 15, 0xe5bf68, 610);
        }
        const minTap = this.minimumTapSize();
        for (const target of this.targets) { target.width = Math.max(target.width, minTap); target.height = Math.max(target.height, minTap); }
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
        const entering = this.page !== 'levels';
        if (entering) this.levelOffset = 0;
        this.clear('levels'); this.audio.playMusic('music-menu');
        const f = this.pageFrame('levels'), parent = f.parent, cx = f.width / 2, oy = (f.height - 648) / 2;
        const heading = text(parent, 'SELECT SECTOR', cx, 61 + oy, 52, 0xe1e6d8, 600); heading.fontFamily = 'Impact'; heading.isBold = true;
        const progress = getCampaignProgress();
        const summary = text(parent, `${progress.filter(p => p.cleared).length} / ${LEVELS.length} CLEARED`, cx, 113 + oy, 17, 0xd49a46, 400); summary.fontFamily = 'Consolas';
        const listTop = 145 + oy;
        this.levelScale = f.scale;
        this.levelViewport = { left: f.left + (cx - 516) * f.scale, top: f.top + listTop * f.scale, width: 1032 * f.scale, height: 422 * f.scale };
        const clip = node(parent, 'SectorList', cx, listTop + 211, 1032, 422);
        const mask = clip.addComponent(Mask); mask.type = Mask.Type.GRAPHICS_RECT;
        this.levelCards = [];
        LEVELS.forEach((level, index) => {
            const state = progress[index], accent = !state.unlocked ? 0x465149 : state.cleared ? 0xd5a246 : 0x6fc5bb;
            const card = this.box(clip, `Sector-${level.id}`, index % 2 ? 260 : -260, -162 + Math.floor(index / 2) * 112, 500, 98, state.unlocked ? 0x111a16 : 0x0d120f, accent, state.unlocked ? 199 : 92);
            const g = card.getComponent(Graphics)!; rect(g, -248, -49, 8, 98, accent, state.unlocked ? 255 : 107);
            this.menuText(card, String(level.id).padStart(2, '0'), -218, -3, 39, state.unlocked ? 0xe0e5d8 : 0x59625c, 65, 'Impact');
            this.menuText(card, state.unlocked ? level.name : 'CLASSIFIED', -143, -11, 20, state.unlocked ? 0xd9dfd2 : 0x59625c, 345, 'Consolas', true);
            this.menuText(card, state.cleared ? 'CLEARED' : state.unlocked ? 'READY' : 'LOCKED', -143, 24, 15, accent, 200, 'Consolas');
            if (state.cleared) this.menuText(card, '★'.repeat(state.stars) + '☆'.repeat(3 - state.stars), 145, 24, 20, 0xffd05c, 90, 'Georgia');
            const target = this.pageTarget(card, `level-${level.id}`, 500, 98, f.scale, () => this.startBattle(level.id));
            target.enabled = state.unlocked;
            this.levelCards.push({ node: card, target, row: Math.floor(index / 2) });
        });
        this.levelScrollbar = node(parent, 'Scrollbar', cx + 526, listTop).addComponent(Graphics);
        this.pageButton(parent, 'back', 'BACK TO HQ', cx, 607 + oy, 270, 54, 0x34453c, 0x82988a, 0xd9e0d3, 22, f.scale, () => this.showMenu(), 'Impact');
        this.setLevelOffset(this.levelOffset);
        this.commit();
    }
    private setLevelOffset(value: number): void {
        this.levelOffset = clamp(value, 0, Math.ceil(LEVELS.length / 2) * 112 - 422);
        const v = this.levelViewport;
        for (const card of this.levelCards) {
            const y = card.row * 112 - this.levelOffset;
            card.node.setPosition(card.node.position.x, -(-211 + y + 49));
            const top = Math.max(0, y), bottom = Math.min(422, y + 98);
            card.node.active = bottom > top;
            card.target.y = v.top + (top + bottom) * this.levelScale / 2;
            card.target.height = Math.max(0, bottom - top) * this.levelScale;
        }
        if (this.levelScrollbar) {
            const g = this.levelScrollbar; g.clear();
            rect(g, 0, 0, 6, 422, 0x34463a, 180, 3);
            const handle = Math.max(42, 422 * 422 / (Math.ceil(LEVELS.length / 2) * 112));
            rect(g, 0, (422 - handle) * this.levelOffset / (Math.ceil(LEVELS.length / 2) * 112 - 422), 6, handle, 0xd5a246, 242, 3);
        }
    }
    private showGarage(): void {
        const entering = this.page !== 'garage', state = getGarageState();
        if (entering || !this.garagePreview) {
            this.garagePreview = { ...state.equipped }; this.garageSlot = 'turret';
            this.garageSelectedId = this.garagePreview.turret; this.garagePage = 0; this.toast = '';
        }
        this.clear('garage'); this.audio.playMusic('music-menu');
        const f = this.pageFrame('garage'), p = f.parent, w = f.width, h = f.height, scale = f.scale;
        this.pageButton(p, 'back', '←  HQ', 85, 42, 126, 60, 0x1d2b24, 0x607267, 0xdbe3d6, 23, scale, () => this.showMenu());
        this.menuText(p, 'TANK GARAGE', 166, 36, 39, 0xdbe3d6, 430, 'Impact', true);
        this.box(p, 'Coins', w - 140, 39, 240, 54, 0x17221c, 0xd5a34f);
        const coin = node(p, 'CoinIcon', w - 230, 39).addComponent(Graphics); circle(coin, 0, 0, 14, 0xd69b3f); ring(coin, 0, 0, 14, 0xffd276, 2);
        text(p, 'C', w - 230, 39, 17, 0x17150d, 22).fontFamily = 'Impact';
        const coins = text(p, `${String(state.coins).padStart(5, '0')} COIN`, w - 112, 39, 25, 0xf0c86e, 170); coins.fontFamily = 'Consolas';
        const slots: EquipmentSlot[] = ['turret', 'loader', 'tracks', 'armor', 'shield', 'stealth', 'repair', 'paint'];
        const tabWidth = (w - 40 - 42) / 8;
        slots.forEach((slot, index) => {
            const active = slot === this.garageSlot, meta = SLOT_META[slot], x = 20 + index * (tabWidth + 6) + tabWidth / 2;
            const tab = this.pageButton(p, `slot-${slot}`, meta.name, x, 119, tabWidth, 70, active ? 0x29372f : 0x151f1a, active ? meta.accent : 0x46554c, active ? 0xdbe3d6 : 0xadbcb0, 25, scale, () => {
                this.garageSlot = slot; this.garageSelectedId = this.garagePreview![slot];
                this.garagePage = Math.max(0, Math.floor(ACCESSORIES[slot].findIndex(item => item.id === this.garageSelectedId) / 3)); this.toast = ''; this.showGarage();
            });
            rect(tab.getComponent(Graphics)!, -tabWidth / 2, 31, tabWidth, 4, meta.accent, active ? 255 : 102);
        });
        const rightX = w - 274, panelHeight = h - 184;
        this.box(p, 'InventoryPanel', 187, 164 + panelHeight / 2, 334, panelHeight, 0x111a16, 0x576a5e, 117);
        this.box(p, 'PreviewPanel', (366 + rightX - 12) / 2, 164 + panelHeight / 2, rightX - 378, panelHeight, 0x0e1713, 0x576a5e, 107);
        this.box(p, 'StatsPanel', rightX + 127, 164 + panelHeight / 2, 254, panelHeight, 0x111a16, 0x576a5e, 117);
        const items = ACCESSORIES[this.garageSlot], pages = Math.max(1, Math.ceil(items.length / 3));
        this.garagePage = clamp(this.garagePage, 0, pages - 1);
        items.slice(this.garagePage * 3, this.garagePage * 3 + 3).forEach((item, index) => {
            const selected = item.id === this.garageSelectedId, equipped = state.equipped[this.garageSlot] === item.id, owned = state.owned[this.garageSlot].includes(item.id);
            const card = this.box(p, `item-${item.id}`, 187, 231 + index * 118, 314, 110, selected ? 0x26352d : 0x17231d, selected ? item.accent : 0x526157, selected ? 242 : 90);
            rect(card.getComponent(Graphics)!, -157, -55, 5, 110, item.accent, equipped ? 255 : selected ? 191 : 71);
            this.menuText(card, item.name, -139, -32, 24, 0xdbe3d6, 282, 'Arial');
            this.menuText(card, equipped ? 'EQUIPPED' : owned ? 'OWNED' : `${item.cost} COIN`, -139, 7, 22, equipped ? 0x8ee0b3 : owned ? 0xb6c6b8 : 0xe7be68, 282, 'Arial');
            this.menuText(card, item.perks[0] || '', -139, 35, 20, 0xaebdaf, 282, 'Arial');
            this.pageTarget(card, `item-${item.id}`, 314, 110, scale, () => { this.garageSelectedId = item.id; this.garagePreview = { ...this.garagePreview!, [this.garageSlot]: item.id }; this.toast = ''; this.showGarage(); });
        });
        if (pages > 1) {
            this.box(p, 'Pager', 187, 571, 314, 62, 0x131e18, 0x53635a, 115);
            text(p, `${this.garagePage + 1} / ${pages}`, 187, 571, 22, 0xdbe3d6, 120).fontFamily = 'Consolas';
            this.pageButton(p, 'garage-prev', '←', 65, 571, 62, 54, this.garagePage > 0 ? 0x26382f : 0x19231e, 0x455149, this.garagePage > 0 ? 0xd8e0d6 : 0x536058, 28, scale, this.garagePage > 0 ? () => { this.garagePage--; this.showGarage(); } : undefined, 'Consolas');
            this.pageButton(p, 'garage-next', '→', 309, 571, 62, 54, this.garagePage < pages - 1 ? 0x26382f : 0x19231e, SLOT_META[this.garageSlot].accent, this.garagePage < pages - 1 ? 0xd8e0d6 : 0x536058, 28, scale, this.garagePage < pages - 1 ? () => { this.garagePage++; this.showGarage(); } : undefined, 'Consolas');
        }
        const center = (366 + rightX - 12) / 2, pad = node(p, 'PreviewPad', center, 329).addComponent(Graphics);
        ring(pad, 0, 0, 144, 0x586b5e, 2, 110); ring(pad, 0, 0, 166, SLOT_META[this.garageSlot].accent, 1, 56);
        text(p, 'LIVE PREVIEW', center, 192, 24, 0xdbe3d6, 250);
        this.drawGarageTank(p, center, 329, this.garagePreview!);
        const item = items.find(entry => entry.id === this.garageSelectedId) || items[0];
        const detailWidth = rightX - 390, detailHeight = h - 496;
        this.box(p, 'Details', 378 + detailWidth / 2, 466 + detailHeight / 2, detailWidth, detailHeight, 0x141f19, item.accent, 128);
        this.menuText(p, item.name, 394, 488, 25, 0xdbe3d6, detailWidth - 30, 'Arial');
        const desc = this.menuText(p, item.description, 394, 525, 22, 0xb6c6b8, detailWidth - 32, 'Arial');
        desc.node.getComponent(UITransform)!.setContentSize(detailWidth - 32, 58); desc.enableWrapText = true; desc.overflow = Label.Overflow.SHRINK;
        this.menuText(p, item.perks.join('  ·  '), 394, 579, 21, 0xe5c888, Math.max(100, detailWidth - 200), 'Arial');
        const owned = state.owned[this.garageSlot].includes(item.id), equipped = state.equipped[this.garageSlot] === item.id;
        const canUnequip = (this.garageSlot === 'shield' || this.garageSlot === 'stealth' || this.garageSlot === 'repair') && item.id !== 'none' && equipped;
        const actionLabel = !owned ? 'BUY & EQUIP' : canUnequip ? 'UNEQUIP' : equipped ? 'EQUIPPED' : 'EQUIP';
        this.pageButton(p, 'equip', actionLabel, 378 + detailWidth - 91, 573, 178, 70, equipped && !canUnequip ? 0x1b2922 : 0x26382f, !owned ? 0xd5a34f : canUnequip ? 0xb2786d : equipped ? 0x527264 : item.accent, equipped && !canUnequip ? 0x9baaa0 : 0xe5e6d9, 24, scale, equipped && !canUnequip ? undefined : () => {
            if (canUnequip) {
                const updated = unequipAccessory(this.garageSlot as 'shield' | 'stealth' | 'repair');
                this.garagePreview = { ...updated.equipped }; this.garageSelectedId = 'none'; this.toast = 'Module removed. Loadout saved.';
            } else {
                const result = purchaseAccessory(this.garageSlot, item.id);
                if (result.success) { this.garagePreview = { ...result.state.equipped }; this.toast = owned ? 'Part equipped. Loadout saved.' : 'Purchase complete. Part equipped.'; }
                else this.toast = 'Not enough coins. Defeat enemies and collect their drops.';
            }
            this.showGarage();
        });
        this.drawGarageStats(p, rightX + 12, state.equipped, this.garagePreview!);
        if (this.toast) text(p, this.toast, w / 2, h - 17, 18, 0xe5c888, w - 80);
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
        const world = node(this.content, 'Battlefield');
        this.world = world;
        this.terrain = node(world, 'Terrain').addComponent(Graphics);
        this.moving = node(world, 'ProjectilesAndEffects').addComponent(Graphics);
        this.camera.set(clamp(this.battle.player.x - this.w / 2, 0, Math.max(0, MAP_WIDTH - this.w)), clamp(this.battle.player.y - this.h / 2, -96, MAP_HEIGHT - this.h));
        this.audio.playMusic('music-battle');
        this.createHud();
        this.drawTerrain();
        this.renderBattle();
    }
    private createHud(): void {
        this.hud?.destroy();
        this.hud = node(this.content, 'HUD');
        this.targets = [];
        const p = this.battle!.player;
        const left = this.inset.left, right = this.w - this.inset.right;
        const bar = node(this.hud, 'TopBar').addComponent(Graphics);
        rect(bar, 0, 0, this.w, 88 + this.inset.top, 0x0b110e, 248);
        line(bar, 0, 88 + this.inset.top, this.w, 88 + this.inset.top, 0x526449, 2);
        this.hudText = text(this.hud, '', left + 145, this.inset.top + 22, 18, 0xe7c477, 285);
        this.statusText = text(this.hud, '', this.w / 2, this.inset.top + 26, 18, 0xb6d0b0, this.w - 720);
        this.buffText = text(this.hud, '', this.w / 2, this.inset.top + 62, 13, 0x93d6bd, this.w - 540);
        this.hp = node(this.hud, 'HP', left, this.inset.top + 51).addComponent(Graphics);
        this.button(this.hud, 'pause', 'II', right - 135, this.inset.top + 35, 64, 58, () => this.showPause());
        const minimumTapSize = this.minimumTapSize();
        const pauseTarget = this.targets[this.targets.length - 1];
        pauseTarget.width = Math.max(pauseTarget.width, minimumTapSize);
        pauseTarget.height = Math.max(pauseTarget.height, minimumTapSize);
        const fy = this.h - this.inset.bottom - 99, fx = right - 105;
        const add = (id: string, label: string, x: number, y: number, r: number, accent: number, click: () => void, hold = false) => { const g = node(this.hud!, id + '-visual', x, y).addComponent(Graphics); circle(g, 0, 0, r, 0x101d17, 225); ring(g, 0, 0, r, accent, 3); ring(g, 0, 0, r - 8, accent, 1, 85); text(g.node, label, 0, 0, r * 0.37, accent, r * 1.8); this.targets.push({ id, x, y, width: r * 2, height: r * 2, radius: r, hold, onClick: click }); };
        add('fire', 'FIRE', fx, fy, 68, 0xe97d53, () => p.shoot(p.lastMove, this.battle!.now), true);
        if (p.hasShieldModule())
            add('shield', 'AEGIS', fx - 142, fy + 25, 39, 0x62c7c1, () => this.battle!.useSkill('shield'));
        if (p.hasStealthModule())
            add('stealth', 'CLOAK', fx - 105, fy - 110, 37, 0xb58be5, () => this.battle!.useSkill('stealth'));
        if (p.hasRepairModule())
            add('repair', 'FIX', fx + 25, fy - 144, 37, 0x83d482, () => this.battle!.useSkill('repair'));
        for (const target of this.targets) {
            if (target.radius !== undefined) target.radius = Math.max(target.radius, minimumTapSize / 2);
        }
        this.controls = node(this.hud, 'ControlFeedback').addComponent(Graphics);
        this.router.origin.set(left + 136, this.h - this.inset.bottom - 105);
        this.router.zone = { left: left + 25, top: this.h * 0.51, right: Math.min(this.w * 0.45, fx - 235), bottom: this.h - this.inset.bottom - 20 };
        this.commit();
        this.router.joystickEnabled = !this.paused && !this.battle!.result;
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
        const targetY = clamp(p.y - this.h / 2, -96, MAP_HEIGHT - this.h);
        this.camera.x += (targetX - this.camera.x) * 0.16;
        this.camera.y += (targetY - this.camera.y) * 0.16;
        this.world.setPosition(-this.camera.x, this.camera.y);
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
        this.statusText!.string = `HOSTILES ${b.remaining}    SCORE ${b.score}    COINS ${getGarageState().coins}`;
        const cooldown = (ready: number) => Math.ceil(Math.max(0, ready - b.now) / 1000);
        this.buffText!.string = `AEGIS ${p.hasShieldModule() ? cooldown(p.skillReadyAt) + 's' : '--'}   CLOAK ${p.hasStealthModule() ? cooldown(p.stealthReadyAt) + 's' : '--'}   FIX ${p.repairUsesRemaining} / ${cooldown(p.repairReadyAt)}s   ${p.getActiveBuffs(b.now).map(v => POWER_UPS[v.type].shortName).join(' ')}`;
        this.hp!.clear();
        rect(this.hp!, 0, 0, 250, 14, 0x29382b);
        rect(this.hp!, 0, 0, 250 * p.health / p.maxHealth, 14, p.health / p.maxHealth < 0.3 ? 0xd96b4a : 0x84bd79);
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
                const x = enemy.x - this.camera.x, y = enemy.y - this.camera.y;
                if (x >= 30 && x <= this.w - 30 && y >= 120 && y <= this.h - 35)
                    continue;
                const ex = clamp(x, this.inset.left + 28, this.w - this.inset.right - 28), ey = clamp(y, 132, this.h - 260);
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
        if (this.battle?.result)
            return;
        this.paused = true;
        this.resetInput();
        this.router.joystickEnabled = false;
        this.overlay?.destroy();
        this.overlay = node(this.content, 'PauseOverlay');
        this.targets = [];
        const veil = this.overlay.addComponent(Graphics);
        rect(veil, 0, 0, this.w, this.h, 0x020604, 214);
        const availableWidth = this.w - this.inset.left - this.inset.right;
        const availableHeight = this.h - this.inset.top - this.inset.bottom;
        const scale = Math.min(1, availableWidth / 710, availableHeight / 430);
        const frame = node(this.overlay, 'PauseFrame', this.w / 2, this.h / 2 + (this.h - GAME_HEIGHT) * 0.04, 690, 410);
        frame.setScale(scale, scale, 1);
        const g = frame.addComponent(Graphics);
        rect(g, -345, -205, 690, 410, 0x0e1713, 252);
        g.strokeColor = color(0x8fa193, 117); g.lineWidth = 2; g.rect(-345, -205, 690, 410); g.stroke();
        g.strokeColor = color(0xd7a04a, 61); g.lineWidth = 1; g.rect(-332, -192, 664, 384); g.stroke();
        g.fillColor = color(0xd49a45, 56); g.moveTo(345, 205); g.lineTo(245, 205); g.lineTo(345, 105); g.close(); g.fill();
        for (let y = -160; y <= 160; y += 24) line(g, -316, y, 316, y, 0x93a697, 1, 31);
        rect(g, -343, -205, 12, 410, 0xd49a45, 245);
        this.menuTrackedText(frame, 'TACTICAL HOLD', -286, -150, 12, 0xd6a24f, 3);
        this.menuText(frame, 'PAUSED', -290, -88, 58, 0xdce3d4, 340, 'Impact', true, true);
        const level = this.battle!.level, name = LEVELS[level - 1].name;
        const status = text(frame, `SECTOR ${String(level).padStart(2, '0')}\n${name}`, 155, -91, 12, 0x9cad9f, 270);
        status.fontFamily = 'Consolas'; status.horizontalAlign = Label.HorizontalAlign.RIGHT;
        status.node.getComponent(UITransform)!.setContentSize(270, 42); status.enableWrapText = true;
        rect(g, -288, -49, 576, 2, 0xd49a45, 87);
        text(frame, 'Combat paused. Choose your next action.', 0, -18, 15, 0xaebcaf, 560);
        const makePauseButton = (id: string, x: number, title: string, caption: string, fill: number, tint: number, action: () => void) => {
            const button = this.box(frame, id, x, 85, 180, 94, fill, 0xd6b36b, 82);
            const label = text(button, title, 0, -13, 20, tint, 168); label.fontFamily = 'Impact';
            const sub = text(button, caption, 0, 19, 9, tint, 168); sub.fontFamily = 'Consolas'; sub.color = color(tint, 179);
            this.pageTarget(button, id, 180, 94, scale, action);
        };
        makePauseButton('resume', -198, 'CONTINUE', 'RESUME', 0xd49a45, 0x111713, () => this.resume());
        makePauseButton('retry', 0, 'RESTART', 'REDEPLOY', 0x40574b, 0xe1e7da, () => this.startBattle(this.battle!.level));
        makePauseButton('menu', 198, 'HOME', 'MAIN MENU', 0x1a2822, 0xd8dfd3, () => this.showMenu());
        const hint = text(frame, 'ESC RESUME    ·    R RESTART    ·    H HOME', 0, 166, 10, 0x75877a, 540); hint.fontFamily = 'Consolas';
        this.pageButton(this.overlay, 'sound', this.audio.muted ? 'SOUND OFF' : 'SOUND ON', this.w - this.inset.right - 56, this.inset.top + 22, 112, 44, 0x17231e, 0x607267, 0xaebcaf, 13, 1, () => { this.audio.toggle(); this.showPause(); });
        this.commit();
    }
    private resume(): void { if (this.suspended)
        return; this.overlay?.destroy(); this.overlay = undefined; this.paused = false; this.resetInput(); this.createHud(); }
    private showResult(result: Settlement): void {
        if (result.won) {
            this.showVictory(result);
            return;
        }
        this.resultShown = true;
        this.paused = true;
        this.resetInput();
        this.router.joystickEnabled = false;
        this.overlay?.destroy();
        this.overlay = panel(this.content, this.w / 2, this.h / 2, this.w, this.h, 0x0b110e);
        this.targets = [];
        text(this.overlay, result.won ? 'SECTOR SECURED' : 'TANK DESTROYED', 0, -180, 44, result.won ? 0xe7c477 : 0xe18461);
        text(this.overlay, result.won ? '* '.repeat(result.stars) : 'REGROUP AND REDEPLOY', 0, -115, 30, 0xe7c477);
        text(this.overlay, `SCORE ${result.score}    COINS +${result.coins}    TIME ${Math.round(result.elapsed)}s`, 0, -40, 23, 0xc3d1b8);
        text(this.overlay, `SECTOR ${result.level} / 50   BEST ${result.best}`, 0, 2, 17, 0x8da784);
        this.button(this.overlay, 'continue', result.won && result.level < 50 ? 'NEXT SECTOR' : 'RETRY SECTOR', 0, 90, 340, 64, () => this.startBattle(result.won && result.level < 50 ? result.level + 1 : result.level));
        this.button(this.overlay, 'results-menu', 'MAIN MENU', 0, 180, 340, 55, () => this.showMenu());
        this.commit();
        this.audio.play(result.won ? 'victory' : 'defeat');
    }
    private showVictory(result: Settlement): void {
        const firstDisplay = !this.resultShown;
        this.resultShown = true;
        this.paused = true;
        this.resetInput();
        this.router.joystickEnabled = false;
        this.overlay?.destroy();
        this.overlay = node(this.content, 'VictoryOverlay');
        this.targets = [];
        const finalLevel = result.level >= LEVELS.length;
        const marginX = this.inset.left + this.inset.right;
        const marginY = this.inset.top + this.inset.bottom;
        const scale = Math.min(1, (this.w - marginX) / (finalLevel ? 760 : 780), (this.h - marginY) / (finalLevel ? 628 : 520));
        const centerX = this.inset.left + (this.w - marginX) / 2;
        const centerY = this.inset.top + (this.h - marginY) / 2;
        const backdrop = this.overlay.addComponent(Graphics);
        if (finalLevel) {
            for (let y = 0; y < this.h; y += 4) {
                const t = y / Math.max(this.h, MAP_HEIGHT);
                const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
                rect(backdrop, 0, y, this.w, Math.min(4, this.h - y), (mix(24, 7) << 16) | (mix(37, 11) << 8) | mix(29, 9));
            }
            for (let x = -MAP_HEIGHT; x < this.w; x += 44) line(backdrop, x, 0, x + MAP_HEIGHT, MAP_HEIGHT, 0x8da18f, 1, 26);
        } else {
            rect(backdrop, 0, 0, this.w, this.h, 0x030705, 209);
        }
        const frame = node(this.overlay, 'VictoryFrame', centerX, centerY);
        frame.setScale(scale, scale, 1);
        if (!finalLevel) {
            const g = frame.addComponent(Graphics);
            rect(g, -380, -250, 760, 500, 0x101914, 250);
            g.strokeColor = color(0xd59b45, 199); g.lineWidth = 3; g.rect(-380, -250, 760, 500); g.stroke();
            rect(g, -375, -250, 10, 500, 0xd59b45, 242);
        }
        const titleY = finalLevel ? -219 : -190;
        const title = text(frame, 'SECTOR CLEARED', 0, titleY, finalLevel ? 72 : 52, 0xdce3d3, 710);
        title.fontFamily = 'Impact'; title.isBold = true;
        const outline = title.node.addComponent(LabelOutline); outline.color = color(0x080c0a); outline.width = finalLevel ? 7 : 6;
        const level = LEVELS[result.level - 1];
        const subtitle = text(frame, `${String(result.level).padStart(2, '0')}  /  ${level.name}`, 0, finalLevel ? -140 : -132, finalLevel ? 15 : 14, 0xd8a14e, 680);
        subtitle.fontFamily = 'Consolas';
        const count = clamp(Math.floor(result.stars), 0, 3);
        const stars = Array.from({ length: 3 }, (_, index) => index < count ? '★' : '☆').join('  ');
        const starLabel = text(frame, stars, 0, finalLevel ? -78 : -78, finalLevel ? 52 : 44, 0xffd05c, 420);
        starLabel.fontFamily = 'Georgia';
        const starOutline = starLabel.node.addComponent(LabelOutline); starOutline.color = color(0x5b3d13); starOutline.width = 3;
        const statsY = finalLevel ? 22 : 20;
        const statsCard = this.box(frame, 'VictoryStats', 0, statsY, 620, finalLevel ? 112 : 104, 0x0a110e, 0x788b7b, 89);
        const stats = [
            { x: -220, label: 'SCORE', value: String(result.score).padStart(6, '0') },
            { x: -72, label: 'BEST', value: String(result.best).padStart(6, '0') },
            { x: 82, label: 'TIME', value: `${result.elapsed.toFixed(1)}s` },
            { x: 228, label: 'COINS', value: `+${result.coins}` }
        ];
        for (const stat of stats) {
            const label = text(statsCard, stat.label, stat.x, -22, 11, 0x7f9183, 130); label.fontFamily = 'Consolas';
            const value = text(statsCard, stat.value, stat.x, 17, finalLevel ? 25 : 24, 0xdce3d3, 140); value.fontFamily = 'Impact';
        }
        if (!finalLevel) {
            const next = LEVELS[result.level];
            const nextText = text(frame, `NEXT SECTOR ${String(next.id).padStart(2, '0')}  /  ${next.name}`, 0, 102, 12, 0x9fb0a1, 650);
            nextText.fontFamily = 'Consolas';
        }
        const buttonY = finalLevel ? 161 : 174;
        const leftX = finalLevel ? -190 : -145, rightX = finalLevel ? 130 : 145;
        this.pageButton(frame, 'retry-sector', 'RETRY SECTOR', leftX, buttonY, 260, 62, 0x50645a, 0xe2c07a, 0x101713, 23, scale, () => this.startBattle(result.level), 'Impact');
        this.pageButton(frame, 'next-sector', finalLevel ? 'RETURN TO HQ' : 'NEXT SECTOR', rightX, buttonY, 260, 62, 0xd99b44, 0xe2c07a, 0x101713, 23, scale, () => finalLevel ? this.showMenu() : this.startBattle(result.level + 1), 'Impact');
        if (finalLevel) {
            const caption = text(frame, 'CAMPAIGN COMPLETE', 0, 241, 11, 0x76867a, 500); caption.fontFamily = 'Consolas';
        }
        this.commit();
        if (firstDisplay) this.audio.play('victory');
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
