import { MAP_WIDTH, MAP_HEIGHT, TILE_SIZE, PointLike } from '../config';
import { getLevel, LevelConfig } from '../data/levels';
import { MAPS, MapConfig } from '../data/maps';
import { EnemyType } from '../data/enemies';
import { POWER_UP_LIST, POWER_UPS, PowerUpType } from '../data/items';
import { addGarageCoins } from '../data/garage';
import { saveLevelResult } from '../data/progress';
import { AStar } from './AStar';
import { Player } from './Player';
import { Enemy } from './Enemy';
import { Bullet } from './Bullet';
import { Tank } from './Tank';
import { Vec, clamp, distance, between, randomItem } from './Math';
export interface Wall {
    x: number;
    y: number;
    col: number;
    row: number;
    kind: string;
    health: number;
    active: boolean;
}
export interface Pickup {
    supply?: boolean;
    id: number;
    x: number;
    y: number;
    value: number;
    type?: PowerUpType;
    expiresAt: number;
    active: boolean;
}
export interface BattleEffect {
    x: number;
    y: number;
    color: number;
    radius: number;
    born: number;
    sound: string;
}
export interface Settlement {
    won: boolean;
    level: number;
    score: number;
    coins: number;
    stars: number;
    elapsed: number;
    best: number;
}
export class Battle {
    readonly config: LevelConfig;
    readonly map: MapConfig;
    readonly navigator: AStar;
    readonly player: Player;
    readonly enemies: Enemy[] = [];
    readonly bullets: Bullet[] = [];
    readonly walls: Wall[] = [];
    readonly pickups: Pickup[] = [];
    readonly effects: BattleEffect[] = [];
    readonly wallsByCell = new Map<string, Wall>();
    now = 0;
    score = 0;
    coins = 0;
    remaining = 0;
    result?: Settlement;
    private queue: EnemyType[] = [];
    private reinforcements: Array<{
        type: EnemyType;
        due: number;
    }> = [];
    private spawnIndex = 0;
    private pickupId = 1;
    private nextSupply = 20000;
    private doubledCoins = 0;
    supplyBonus = false;

    private spawnSupply(): void {
        if (this.supplyBonus || this.pickups.some(item => item.active && item.supply)) return;
        for (let i = 0; i < 12; i++) {
            const pos = this.navigator.randomWalkableNear(this.player, 5);
            if (distance(pos, this.player) < 128) continue;
            const type = randomItem(POWER_UP_LIST.filter(item => item.type !== 'shield')).type;
            this.pickups.push({ ...pos, type, supply: true, id: this.pickupId++, value: 0, expiresAt: this.now + 18000, active: true });
            break;
        }
    }
    claimSupplyAfterAd(): boolean {
        if (!this.supplyBonus || this.result) return false;
        this.supplyBonus = false;
        this.player.applyPowerUp('shield', this.now);
        this.effect(this.player.x, this.player.y, POWER_UPS.shield.color, 35, 'powerup');
        return true;
    }
    get bonusCoins(): number { return this.result ? this.coins - this.doubledCoins : 0; }
    doubleAfterAd(): boolean {
        if (!this.result || this.bonusCoins <= 0) return false;
        addGarageCoins(this.bonusCoins);
        this.doubledCoins = this.coins;
        this.result.coins = this.coins + this.doubledCoins;
        return true;
    }
    repairAfterAd(): boolean {
        const p = this.player;
        if (this.result || !p.active || !p.hasRepairModule() || p.health >= p.maxHealth || p.repairUsesRemaining <= 0 || p.repairReadyAt <= this.now) return false;
        p.repairReadyAt = this.now;
        return this.useSkill('repair');
    }
    readonly events = { emit: (name: string, ...args: any[]) => { if (name === 'tank-fire')
            this.fire(args[0], args[1]); if (name === 'tank-damaged')
            args[0].flashUntil = this.now + 70; } };
    constructor(public level: number) {
        this.config = getLevel(level);
        this.map = MAPS[this.config.mapId];
        this.navigator = new AStar(this.map.layout);
        this.map.layout.forEach((line, row) => line.split("").forEach((kind, col) => { if (kind === '.')
            return; const wall = { x: col * 64 + 32, y: row * 64 + 32, col, row, kind, health: kind === 'C' ? 54 : Infinity, active: true }; this.walls.push(wall); this.wallsByCell.set(`${col},${row}`, wall); }));
        const p = this.navigator.nearestWalkable(this.map.playerSpawn);
        this.player = new Player(this, p.x, p.y);
        this.spawnSupply();
        for (const [type, count] of Object.entries(this.config.enemies))
            for (let i = 0; i < (count ?? 0); i++)
                this.queue.push(type as EnemyType);
        this.remaining = this.queue.length;
        for (let i = 0; i < 3 && this.queue.length; i++)
            this.spawn(this.queue.shift()!);
    }
    tick(dt: number, movement: PointLike, fire: boolean): void {
        if (this.result)
            return;
        dt = Math.min(dt, 50);
        this.now += dt;
        if (this.now >= this.nextSupply) { this.nextSupply = this.now + 20000; this.spawnSupply(); }
        const p = this.player;
        p.refreshBuffs(this.now);
        p.refreshAmmo(this.now);
        p.updateControl(movement, dt);
        this.move(p, dt);
        if (fire)
            p.shoot(p.lastMove, this.now);
        for (const e of this.enemies)
            if (e.active) {
                e.ai.update(this.now, dt);
                this.move(e, dt);
            }
        for (const r of [...this.reinforcements])
            if (r.due <= this.now) {
                this.spawn(r.type);
                this.reinforcements.splice(this.reinforcements.indexOf(r), 1);
            }
        for (const b of this.bullets)
            if (b.active)
                this.stepBullet(b, dt);
        for (const item of this.pickups) {
            if (!item.active)
                continue;
            if (this.now > item.expiresAt) {
                item.active = false;
                continue;
            }
            if (distance(p, item) < 42)
                this.collect(item);
        }
        this.removeInactive(this.bullets);
        this.removeInactive(this.enemies);
        this.removeInactive(this.pickups);
        while (this.effects.length && this.effects[0].born < this.now - 650)
            this.effects.shift();
        if (p.health <= 0)
            this.finish(false);
        else if (this.remaining === 0 && this.reinforcements.length === 0 && this.enemies.length === 0)
            this.finish(true);
    }
    private removeInactive<T extends {
        active: boolean;
    }>(items: T[]): void { for (let i = items.length - 1; i >= 0; i--)
        if (!items[i].active)
            items.splice(i, 1); }
    private spawn(type: EnemyType): void {
        const points = this.map.enemySpawns;
        const occupied = (p: PointLike) => Math.min(distance(p, this.player), ...this.enemies.filter(e => e.active).map(e => distance(e, p)));
        const clear = points.filter(p => occupied(p) > 135);
        const spawn = clear[this.spawnIndex++ % clear.length] ?? [...points].sort((a, b) => occupied(b) - occupied(a))[0];
        this.enemies.push(new Enemy(this, spawn.x, spawn.y, this.player, this.navigator, { getChildren: () => this.bullets }, type, this.config.aiDifficulty));
        this.effect(spawn.x, spawn.y, 0x91e5d5, 52, 'reinforcement');
    }
    private canOccupy(tank: Tank, x: number, y: number): boolean {
        const r = 20 * Math.min(tank.scale, 1.45);
        if (x < r || y < r || x > MAP_WIDTH - r || y > MAP_HEIGHT - r)
            return false;
        for (let row = Math.floor((y - r) / 64); row <= Math.floor((y + r) / 64); row++)
            for (let col = Math.floor((x - r) / 64); col <= Math.floor((x + r) / 64); col++) {
                const w = this.wallsByCell.get(`${col},${row}`);
                if (!w?.active)
                    continue;
                const dx = x - clamp(x, col * 64, col * 64 + 64), dy = y - clamp(y, row * 64, row * 64 + 64);
                if (dx * dx + dy * dy < r * r)
                    return false;
            }
        for (const other of [this.player, ...this.enemies])
            if (other !== tank && other.active && distance(x, y, other.x, other.y) < r + 20 * Math.min(other.scale, 1.45) - 1)
                return false;
        return true;
    }
    private move(tank: Tank, dt: number): void {
        const v = tank.body.velocity;
        const x = tank.x + v.x * dt / 1000, y = tank.y + v.y * dt / 1000;
        if (this.canOccupy(tank, x, tank.y))
            tank.x = x;
        else
            v.x = 0;
        if (this.canOccupy(tank, tank.x, y))
            tank.y = y;
        else
            v.y = 0;
    }
    private fire(tank: Tank, direction: Vec): void {
        for (let i = 0; i < tank.projectileCount; i++) {
            const a = (i - (tank.projectileCount - 1) / 2) * (tank.team === 'player' ? tank.projectileSpread : 0.13);
            this.bullets.push(new Bullet(tank, direction.clone().rotate(a), this.now));
        }
        this.effect(tank.x + direction.x * 35, tank.y + direction.y * 35, tank.team === 'player' ? 0xffd15c : 0xff6c42, 14, tank.team === 'enemy' ? 'enemy-fire' : (['laser', 'rail', 'plasma'].includes(tank.projectileStyle) ? 'energy-fire' : 'player-fire'));
    }
    private stepBullet(b: Bullet, dt: number): void {
        if (this.now - b.bornAt > b.owner.projectileLifetime) {
            b.active = false;
            return;
        }
        const v = b.body.velocity;
        const steps = Math.max(1, Math.ceil(v.length() * dt / 1000 / 8));
        for (let i = 0; i < steps && b.active; i++) {
            b.x += v.x * dt / 1000 / steps;
            b.y += v.y * dt / 1000 / steps;
            if (b.x < 0 || b.y < 0 || b.x > MAP_WIDTH || b.y > MAP_HEIGHT) {
                b.active = false;
                break;
            }
            const wall = this.wallsByCell.get(`${Math.floor(b.x / TILE_SIZE)},${Math.floor(b.y / TILE_SIZE)}`);
            if (wall?.active) {
                if (wall.kind !== 'C') {
                    b.active = false;
                    this.blast(b);
                    this.effect(b.x, b.y, 0xd3a34e, 13, 'wall-hit');
                    break;
                }
                if (!b.hasHit(wall)) {
                    const stop = b.registerHit(wall);
                    wall.health -= b.damage;
                    if (wall.health <= 0) {
                        wall.active = false;
                        this.navigator.openCell(wall.col, wall.row);
                        this.effect(wall.x, wall.y, 0xc89555, 46, 'wall-break');
                    }
                    this.blast(b);
                    if (stop)
                        b.active = false;
                }
                if (!b.active)
                    break;
            }
            if (b.team === 'player') {
                for (const e of this.enemies) {
                    if (!e.active || b.hasHit(e) || distance(e, b) > 23 * e.scale)
                        continue;
                    const stop = b.registerHit(e);
                    this.damageEnemy(e, b.damage);
                    this.blast(b, e);
                    if (stop) {
                        b.active = false;
                        break;
                    }
                }
            }
            else if (this.player.active && distance(this.player, b) < 23) {
                b.active = false;
                const p = this.player;
                if (!p.isShielded(this.now) && !p.isInvincible(this.now)) {
                    if (p.takeDamage(p.mitigateDamage(b.damage)))
                        p.active = false;
                }
                this.effect(b.x, b.y, p.isShielded(this.now) ? 0x62c7c1 : 0xff9159, 25, 'armor-hit');
            }
        }
    }
    private damageEnemy(e: Enemy, damage: number): void {
        if (!e.active)
            return;
        if (!e.takeDamage(damage)) {
            this.effect(e.x, e.y, 0xffb15a, 18, 'armor-hit');
            return;
        }
        e.active = false;
        this.remaining--;
        this.score += e.rewardScore;
        if (this.queue.length) {
            const preferred = this.queue.indexOf(e.enemyType);
            const [type] = this.queue.splice(preferred >= 0 ? preferred : 0, 1);
            this.reinforcements.push({ type, due: this.now + between(2200, 3400) });
        }
        if (Math.random() < (e.enemyType === 'boss' ? 1 : this.config.dropChance)) {
            let roll = between(0, POWER_UP_LIST.reduce((n, p) => n + p.weight, 0));
            const type = POWER_UP_LIST.find(p => (roll -= p.weight) <= 0)?.type ?? 'health';
            this.pickups.push({ id: this.pickupId++, x: e.x, y: e.y, type, value: 0, expiresAt: this.now + 18000, active: true });
        }
        else
            this.pickups.push({ id: this.pickupId++, x: e.x, y: e.y, value: e.rewardCoins, expiresAt: this.now + 25000, active: true });
        this.effect(e.x, e.y, 0xff9b45, e.enemyType === 'boss' ? 90 : 48, e.enemyType === 'boss' || e.enemyType === 'heavy' ? 'heavy-explosion' : 'explosion');
    }
    private blast(b: Bullet, exclude?: Enemy): void { if (b.team !== 'player' || b.blastRadius <= 0)
        return; this.effect(b.x, b.y, 0xffa44e, b.blastRadius, 'explosion'); for (const e of this.enemies)
        if (e !== exclude && e.active && distance(e, b) <= b.blastRadius)
            this.damageEnemy(e, b.damage * 0.5); }
    private collect(item: Pickup): void { item.active = false; if (item.type) {
        if (item.supply) this.supplyBonus = true;
        this.player.applyPowerUp(item.type, this.now);
        this.effect(item.x, item.y, POWER_UPS[item.type].color, 30, 'powerup');
    }
    else {
        this.coins += item.value;
        addGarageCoins(item.value);
        this.effect(item.x, item.y, 0xffd15c, 25, 'coin');
    } }
    useSkill(skill: 'shield' | 'stealth' | 'repair'): boolean {
        if (this.result)
            return false;
        const p = this.player;
        const ok = skill === 'shield' ? p.activateShield(this.now) : skill === 'stealth' ? p.activateStealth(this.now) : p.activateRepair(this.now) > 0;
        if (ok) {
            this.effect(p.x, p.y, skill === 'repair' ? 0x83d482 : skill === 'shield' ? 0x62c7c1 : 0xb58be5, 100, skill === 'stealth' ? 'stealth' : skill);
            if (skill === 'shield')
                for (const b of this.bullets)
                    if (b.team === 'enemy' && distance(p, b) < 180)
                        b.active = false;
        }
        return ok;
    }
    effect(x: number, y: number, color: number, radius: number, sound: string): void { this.effects.push({ x, y, color, radius, born: this.now, sound }); }
    // Only the rewarded-ad success handler calls this after an explicit completed view.
    reviveAfterAd(): boolean {
        if (!this.result || this.result.won || this.player.health > 0) return false;
        this.result = undefined;
        this.player.active = true;
        this.player.health = Math.max(1, Math.ceil(this.player.maxHealth * 0.5));
        this.player.invincibleUntil = Math.max(this.player.invincibleUntil, this.now + 3000);
        this.player.setVelocity(0, 0);
        return true;
    }
    private finish(won: boolean): void {
        if (won)
            for (const item of this.pickups)
                if (item.active && !item.type)
                    this.collect(item);
        this.player.setVelocity(0, 0);
        const elapsed = this.now / 1000;
        const stars = won ? 1 + Number(this.player.health / this.player.maxHealth >= 0.5) + Number(elapsed <= this.config.parTime) : 0;
        const score = won ? Math.round(this.score + this.player.health * 8 + Math.max(0, this.config.parTime - elapsed) * 12) : this.score;
        const best = won ? saveLevelResult(this.level, score, stars).best : score;
        this.result = { won, level: this.level, score, stars, coins: this.coins + this.doubledCoins, elapsed, best };
    }
}
