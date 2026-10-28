import { Tank } from './Tank';
import { Vec } from './Math';
let nextId = 1;
export class Bullet {
    readonly id = nextId++;
    active = true;
    x: number;
    y: number;
    damage: number;
    penetration: number;
    blastRadius: number;
    readonly team;
    readonly body;
    readonly hits = new Set<object>();
    constructor(public owner: Tank, direction: Vec, public bornAt: number) { this.x = owner.x + direction.x * 34; this.y = owner.y + direction.y * 34; this.team = owner.team; this.damage = owner.bulletDamage; this.penetration = owner.penetration; this.blastRadius = owner.blastRadius; this.body = { velocity: direction.clone().scale(owner.bulletSpeed) }; }
    hasHit(target: object): boolean { return this.hits.has(target); }
    registerHit(target: object): boolean { this.hits.add(target); if (this.penetration > 0) {
        this.penetration--;
        return false;
    } return true; }
}
