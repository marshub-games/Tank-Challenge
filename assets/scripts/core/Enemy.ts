import { Tank, CombatEvents } from './Tank';
import { ENEMIES, EnemyType } from '../data/enemies';
import { AIController } from './AIController';
import type { Player } from './Player';
import type { AStar } from './AStar';
import type { Bullet } from './Bullet';
export class Enemy extends Tank {
    readonly ai: AIController;
    readonly rewardScore: number;
    readonly rewardCoins: number;
    constructor(scene: CombatEvents, x: number, y: number, player: Player, navigator: AStar, bullets: {
        getChildren(): Bullet[];
    }, public enemyType: EnemyType, public difficulty: number) {
        const c = ENEMIES[enemyType];
        super(scene, x, y, 'enemy', Math.round(c.health * (1 + Math.max(0, difficulty - 1) * 0.035)), c.speed * (1 + difficulty * 0.008));
        this.bulletSpeed = c.bulletSpeed * (1 + difficulty * 0.006);
        this.bulletDamage = c.bulletDamage * (1 + difficulty * 0.025);
        this.fireDelay = Math.max(420, c.fireDelay * (1 - difficulty * 0.018));
        this.projectileCount = c.projectileCount;
        this.rewardScore = c.score;
        this.rewardCoins = c.coins;
        this.scale = c.scale;
        this.ai = new AIController(this, player, navigator, bullets);
    }
}
