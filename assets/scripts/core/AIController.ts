import { Vec, clamp, between, randomItem, distance as measureDistance, linear, rotateTo, wrapAngle } from './Math';
import { AIState, PointLike, TILE_SIZE } from '../config';
import { Bullet } from './Bullet';
import { Enemy } from './Enemy';
import { Player } from './Player';
import { AStar } from './AStar';
const AIM_TURN_RATE = Math.PI / 350; // A full 180° turn takes about 0.35 seconds.
const AIM_TOLERANCE = (2 * Math.PI / 180);
export class AIController {
    state: AIState = 'PATROL';
    private readonly home: PointLike;
    private path: PointLike[] = [];
    private pathIndex = 0;
    private nextThinkAt = 0;
    private patrolTarget?: PointLike;
    private evadeUntil = 0;
    private evadeDirection = new Vec();
    private lastKnownPlayer?: PointLike;
    private engaged = false;
    private preparingShot = false;
    private shotSpread = 0;
    // Every enemy guards its own spawn instead of sharing a map-wide aggro target.
    private readonly alertRadius = TILE_SIZE * 6;
    private readonly disengageRadius = TILE_SIZE * 8;
    private readonly leashRadius = TILE_SIZE * 7;
    private readonly patrolRadiusInCells = 3;
    private readonly patrolLeashRadius = TILE_SIZE * 3.5;
    constructor(private readonly enemy: Enemy, private readonly player: Player, private readonly navigator: AStar, private readonly bullets: {
        getChildren(): Bullet[];
    }) {
        this.home = { x: enemy.x, y: enemy.y };
    }
    update(now: number, delta: number): void {
        if (!this.enemy.active || !this.player.active)
            return;
        if (this.player.isStealthed(now)) {
            this.preparingShot = false;
            if (this.engaged)
                this.disengage();
            this.updateGuardMovement(now);
            return;
        }
        const playerDistanceFromHome = measureDistance(this.home, this.player);
        const enemyDistanceFromHome = measureDistance(this.home, this.enemy);
        if (!this.engaged && playerDistanceFromHome <= this.alertRadius)
            this.engaged = true;
        if (this.engaged && (playerDistanceFromHome > this.disengageRadius || enemyDistanceFromHome > this.leashRadius)) {
            this.disengage();
        }
        if (!this.engaged) {
            this.preparingShot = false;
            this.updateGuardMovement(now);
            return;
        }
        const threat = this.detectIncomingBullet();
        if (threat && now > this.evadeUntil - 120)
            this.beginEvade(threat, now);
        if (this.state === 'EVADE') {
            if (now < this.evadeUntil) {
                this.enemy.move(this.evadeDirection);
                return;
            }
            this.state = 'CHASE';
        }
        if (now >= this.nextThinkAt) {
            const thinkDelay = Math.max(80, 265 - this.enemy.difficulty * 16);
            this.nextThinkAt = now + between(thinkDelay, thinkDelay + 65);
            this.chooseState();
            this.refreshPath();
        }
        if (this.state === 'ATTACK')
            this.attack(now, delta);
        else
            this.followPath();
    }
    private chooseState(): void {
        const distance = measureDistance(this.enemy.x, this.enemy.y, this.player.x, this.player.y);
        const visible = this.navigator.hasLineOfSight(this.enemy, this.player);
        if (visible)
            this.lastKnownPlayer = { x: this.player.x, y: this.player.y };
        if (visible && distance < 350 + this.enemy.difficulty * 10)
            this.state = 'ATTACK';
        else if (visible || distance < 420 + this.enemy.difficulty * 12 || this.lastKnownPlayer)
            this.state = 'CHASE';
        else
            this.state = 'PATROL';
        if (this.state !== 'ATTACK')
            this.preparingShot = false;
    }
    private refreshPath(): void {
        let target: PointLike | undefined;
        if (this.state === 'CHASE')
            target = this.lastKnownPlayer ?? this.player;
        if (this.state === 'RETURN')
            target = this.home;
        if (this.state === 'PATROL') {
            if (!this.patrolTarget || measureDistance(this.enemy, this.patrolTarget) < 45) {
                this.patrolTarget = this.navigator.randomWalkableNear(this.home, this.patrolRadiusInCells);
            }
            target = this.patrolTarget;
        }
        if (!target)
            return;
        this.path = this.navigator.findPath(this.enemy, target);
        this.pathIndex = 0;
        if (this.state === 'CHASE' && !this.navigator.hasLineOfSight(this.enemy, this.player) && this.path.length <= 1) {
            this.lastKnownPlayer = undefined;
        }
    }
    private followPath(): void {
        const node = this.path[this.pathIndex];
        if (!node) {
            this.enemy.move({ x: 0, y: 0 });
            return;
        }
        if (measureDistance(this.enemy, node) < 18) {
            this.pathIndex++;
            this.followPath();
            return;
        }
        this.enemy.move({ x: node.x - this.enemy.x, y: node.y - this.enemy.y });
    }
    private updateGuardMovement(now: number): void {
        const distanceFromHome = measureDistance(this.enemy, this.home);
        if (this.state !== 'RETURN' && distanceFromHome > this.patrolLeashRadius) {
            this.state = 'RETURN';
            this.path = [];
            this.pathIndex = 0;
            this.nextThinkAt = 0;
        }
        else if (this.state === 'RETURN' && distanceFromHome <= 42) {
            this.state = 'PATROL';
            this.patrolTarget = undefined;
        }
        if (now >= this.nextThinkAt) {
            this.nextThinkAt = now + between(280, 380);
            this.refreshPath();
        }
        this.followPath();
    }
    private disengage(): void {
        this.engaged = false;
        this.preparingShot = false;
        this.lastKnownPlayer = undefined;
        this.patrolTarget = undefined;
        this.path = [];
        this.pathIndex = 0;
        this.state = measureDistance(this.enemy, this.home) > 42 ? 'RETURN' : 'PATROL';
        this.nextThinkAt = 0;
    }
    private attack(now: number, delta: number): void {
        const playerBody = this.player.body;
        const playerVelocity = playerBody.velocity;
        const distance = measureDistance(this.enemy, this.player);
        const flightTime = distance / this.enemy.bulletSpeed;
        const predicted = {
            x: this.player.x + playerVelocity.x * flightTime * Math.min(0.92, 0.42 + this.enemy.difficulty * 0.055),
            y: this.player.y + playerVelocity.y * flightTime * Math.min(0.92, 0.42 + this.enemy.difficulty * 0.055)
        };
        const aim = this.enemy.aimAt(predicted);
        const canFire = now - this.enemy.lastShotAt >= this.enemy.fireDelay
            && this.navigator.hasLineOfSight(this.enemy, predicted);
        if (canFire) {
            if (!this.preparingShot) {
                this.shotSpread = between(-0.075, 0.075) / (1 + this.enemy.difficulty * 0.32);
                this.preparingShot = true;
            }
            const shotDirection = aim.rotate(this.shotSpread);
            const targetRotation = shotDirection.angle() + Math.PI / 2;
            // Stop the hull before aiming: a movement command would otherwise
            // snap the whole sprite back to its travel direction every frame.
            this.enemy.move({ x: 0, y: 0 });
            this.enemy.rotation = rotateTo(this.enemy.rotation, targetRotation, AIM_TURN_RATE * Math.min(delta, 50));
            if (Math.abs(wrapAngle(targetRotation - this.enemy.rotation)) <= AIM_TOLERANCE) {
                this.enemy.shoot(shotDirection, now);
                this.preparingShot = false;
            }
            return;
        }
        this.preparingShot = false;
        const idealRange = 255;
        if (distance < idealRange - 45)
            this.enemy.move({ x: -aim.x, y: -aim.y });
        else if (distance > idealRange + 60)
            this.enemy.move(aim);
        else
            this.enemy.move({ x: -aim.y * 0.4, y: aim.x * 0.4 });
    }
    private detectIncomingBullet(): Bullet | undefined {
        let nearest: Bullet | undefined;
        let nearestDistance = Infinity;
        for (const bullet of this.bullets.getChildren()) {
            if (!bullet.active || bullet.team !== 'player')
                continue;
            const toEnemy = new Vec(this.enemy.x - bullet.x, this.enemy.y - bullet.y);
            const distance = toEnemy.length();
            if (this.enemy.difficulty < 4 || distance > 130 + this.enemy.difficulty * 10 || distance >= nearestDistance)
                continue;
            const body = bullet.body;
            const velocity = body.velocity.clone().normalize();
            if (velocity.dot(toEnemy.normalize()) > 0.82) {
                nearest = bullet;
                nearestDistance = distance;
            }
        }
        return nearest;
    }
    private beginEvade(bullet: Bullet, now: number): void {
        const body = bullet.body;
        const velocity = body.velocity.clone().normalize();
        const left = new Vec(-velocity.y, velocity.x);
        const right = left.clone().negate();
        const leftPoint = { x: this.enemy.x + left.x * 75, y: this.enemy.y + left.y * 75 };
        this.evadeDirection = this.navigator.isWalkable(this.navigator.worldToGrid(leftPoint.x, leftPoint.y).x, this.navigator.worldToGrid(leftPoint.x, leftPoint.y).y) ? left : right;
        this.state = 'EVADE';
        this.evadeUntil = now + between(520, 760);
    }
}
