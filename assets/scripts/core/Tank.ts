import { Vec } from './Math';
import type { PointLike, Team } from '../config';
import type { ProjectileStyle } from '../data/garage';
export interface CombatEvents {
    events: {
        emit(name: string, ...args: any[]): void;
    };
}
let nextId = 1;
export class Tank {
    readonly id = nextId++;
    active = true;
    alpha = 1;
    rotation = 0;
    tint = 0xffffff;
    flashUntil = 0;
    scale = 1;
    health: number;
    maxHealth: number;
    bulletSpeed: number;
    bulletDamage: number;
    fireDelay: number;
    projectileCount = 1;
    projectileSpread = 0.1;
    projectileLifetime = 3200;
    projectileStyle: ProjectileStyle = 'shell';
    penetration = 0;
    blastRadius = 0;
    lastShotAt = -Infinity;
    lastMove = new Vec(0, -1);
    body = { velocity: new Vec() };
    constructor(public scene: CombatEvents, public x: number, public y: number, public team: Team, health: number, public moveSpeed: number) {
        this.health = this.maxHealth = health;
        this.bulletSpeed = team === 'player' ? 520 : 390;
        this.bulletDamage = team === 'player' ? 34 : 12;
        this.fireDelay = team === 'player' ? 300 : 880;
    }
    move(direction: PointLike): void { const v = new Vec(direction.x, direction.y); if (v.lengthSq() < 0.01) {
        this.setVelocity(0, 0);
        return;
    } v.normalize(); this.lastMove.copy(v); this.setVelocity(v.x * this.moveSpeed, v.y * this.moveSpeed); this.rotation = v.angle() + Math.PI / 2; }
    aimAt(target: PointLike): Vec { return new Vec(target.x - this.x, target.y - this.y).normalize(); }
    setVelocity(x: number, y: number): this { this.body.velocity.set(x, y); return this; }
    setAlpha(a: number): this { this.alpha = a; return this; }
    setAppearanceTint(tint: number): this { this.tint = tint; return this; }
    shoot(direction: PointLike, now: number): boolean { if (!this.active || now - this.lastShotAt < this.fireDelay)
        return false; const v = new Vec(direction.x, direction.y).normalize(); this.lastShotAt = now; this.rotation = v.angle() + Math.PI / 2; this.scene.events.emit('tank-fire', this, v); return true; }
    takeDamage(amount: number): boolean { if (!this.active)
        return false; this.health = Math.max(0, this.health - amount); this.scene.events.emit('tank-damaged', this); return this.health <= 0; }
}
