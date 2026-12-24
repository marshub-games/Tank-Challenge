import { Vec, clamp, between, randomItem, distance as measureDistance, linear, rotateTo, wrapAngle } from './Math';
import type { CombatEvents } from './Tank';
import { PointLike } from '../config';
import { getCombatProfile, getGarageState } from '../data/garage';
import { POWER_UPS, PowerUpType } from '../data/items';
import { Tank } from './Tank';
export class Player extends Tank {
    readonly loadout = getGarageState().equipped;
    shieldUntil = 0;
    invincibleUntil = 0;
    stealthUntil = 0;
    skillReadyAt = 0;
    stealthReadyAt = 0;
    readonly defense: number;
    readonly shieldDuration: number;
    readonly shieldCooldown: number;
    readonly stealthDuration: number;
    readonly stealthCooldown: number;
    readonly repairAmount: number;
    readonly repairUses: number;
    readonly repairCooldown: number;
    readonly turnRate: number;
    readonly magazineCapacity: number;
    readonly reloadTime: number;
    currentAmmo: number;
    repairUsesRemaining: number;
    repairReadyAt = 0;
    private nextRoundReadyAt = Infinity;
    private readonly baseSpeed: number;
    private readonly baseDamage: number;
    private readonly baseFireDelay: number;
    private readonly baseProjectileCount: number;
    private readonly basePenetration: number;
    private readonly baseBlastRadius: number;
    private readonly baseAlpha = 1;
    private readonly buffs = new Map<PowerUpType, number>();
    constructor(scene: CombatEvents, x: number, y: number) {
        super(scene, x, y, 'player', 120, 190);
        const profile = getCombatProfile(this.loadout);
        this.maxHealth = profile.health;
        this.health = this.maxHealth;
        this.baseDamage = profile.projectileDamage;
        this.baseSpeed = profile.speed;
        this.baseFireDelay = profile.fireDelay;
        this.baseProjectileCount = profile.projectileCount;
        this.basePenetration = profile.penetration;
        this.baseBlastRadius = profile.blastRadius;
        this.defense = profile.defense;
        this.turnRate = (profile.turnRate * Math.PI / 180);
        this.magazineCapacity = profile.magazineCapacity;
        this.reloadTime = profile.reloadTime;
        this.currentAmmo = this.magazineCapacity;
        this.shieldDuration = profile.shieldDuration;
        this.shieldCooldown = profile.shieldCooldown;
        this.stealthDuration = profile.stealthDuration;
        this.stealthCooldown = profile.stealthCooldown;
        this.repairAmount = profile.repairAmount;
        this.repairUses = profile.repairUses;
        this.repairCooldown = profile.repairCooldown;
        this.repairUsesRemaining = this.repairUses;
        this.fireDelay = this.baseFireDelay;
        this.bulletDamage = this.baseDamage;
        this.moveSpeed = this.baseSpeed;
        this.bulletSpeed = profile.projectileSpeed;
        this.projectileCount = profile.projectileCount;
        this.projectileSpread = profile.projectileSpread;
        this.projectileLifetime = profile.projectileLifetime;
        this.projectileStyle = profile.projectileStyle;
        this.penetration = profile.penetration;
        this.blastRadius = profile.blastRadius;
        this.setAppearanceTint(profile.tint);
    }
    override shoot(direction: PointLike, now: number): boolean {
        if (this.currentAmmo <= 0)
            return false;
        const fired = super.shoot(direction, now);
        if (!fired)
            return false;
        this.currentAmmo--;
        this.nextRoundReadyAt = now + this.reloadTime;
        return true;
    }
    refreshAmmo(now: number): void {
        if (this.currentAmmo >= this.magazineCapacity || now < this.nextRoundReadyAt)
            return;
        const rounds = 1 + Math.floor((now - this.nextRoundReadyAt) / this.reloadTime);
        this.currentAmmo = Math.min(this.magazineCapacity, this.currentAmmo + rounds);
        this.nextRoundReadyAt = this.currentAmmo >= this.magazineCapacity
            ? Infinity
            : this.nextRoundReadyAt + rounds * this.reloadTime;
    }
    getReloadRemaining(now: number): number {
        return this.currentAmmo >= this.magazineCapacity || !Number.isFinite(this.nextRoundReadyAt)
            ? 0
            : Math.max(0, this.nextRoundReadyAt - now);
    }
    updateControl(direction: PointLike, delta: number): void {
        const vector = new Vec(direction.x, direction.y);
        if (vector.lengthSq() < 0.01) {
            this.setVelocity(0, 0);
            return;
        }
        vector.normalize();
        this.lastMove.copy(vector);
        this.setVelocity(vector.x * this.moveSpeed, vector.y * this.moveSpeed);
        this.rotation = rotateTo(this.rotation, vector.angle() + Math.PI / 2, this.turnRate * Math.min(delta, 50) / 1000);
    }
    refreshBuffs(now: number): void {
        for (const [type, expiresAt] of this.buffs) {
            if (now >= expiresAt)
                this.buffs.delete(type);
        }
        this.moveSpeed = this.baseSpeed * (this.buffs.has('speed') ? 1.45 : 1);
        this.fireDelay = this.baseFireDelay * (this.buffs.has('rapid') ? 0.52 : 1);
        this.bulletDamage = this.baseDamage * (this.buffs.has('damage') ? 1.65 : 1);
        this.projectileCount = this.baseProjectileCount + (this.buffs.has('double') ? 1 : 0);
        this.penetration = this.basePenetration + (this.buffs.has('pierce') ? 2 : 0);
        this.blastRadius = Math.max(this.baseBlastRadius, this.buffs.has('blast') ? 96 : 0);
        this.setAlpha(this.isStealthed(now) ? 0.24 : this.baseAlpha);
    }
    applyPowerUp(type: PowerUpType, now: number): void {
        const config = POWER_UPS[type];
        if (type === 'health') {
            this.health = Math.min(this.maxHealth, this.health + 42);
            return;
        }
        if (type === 'shield')
            this.shieldUntil = Math.max(this.shieldUntil, now + config.duration);
        else if (type === 'invincible')
            this.invincibleUntil = Math.max(this.invincibleUntil, now + config.duration);
        else
            this.buffs.set(type, now + config.duration);
        this.refreshBuffs(now);
    }
    getActiveBuffs(now: number): Array<{
        type: PowerUpType;
        remaining: number;
    }> {
        const result = Array.from(this.buffs.entries()).map(([type, expiresAt]) => ({ type, remaining: Math.max(0, expiresAt - now) }));
        if (this.shieldUntil > now)
            result.push({ type: 'shield', remaining: this.shieldUntil - now });
        if (this.invincibleUntil > now)
            result.push({ type: 'invincible', remaining: this.invincibleUntil - now });
        return result;
    }
    activateShield(now: number): boolean {
        if (this.shieldDuration <= 0 || now < this.skillReadyAt || !this.active)
            return false;
        this.shieldUntil = Math.max(this.shieldUntil, now + this.shieldDuration);
        this.skillReadyAt = now + this.shieldCooldown;
        this.scene.events.emit('player-skill');
        return true;
    }
    activateStealth(now: number): boolean {
        if (this.stealthDuration <= 0 || now < this.stealthReadyAt || !this.active)
            return false;
        this.stealthUntil = now + this.stealthDuration;
        this.stealthReadyAt = now + this.stealthCooldown;
        this.setAlpha(0.24);
        this.scene.events.emit('player-stealth');
        return true;
    }
    activateRepair(now: number): number {
        if (!this.active || this.repairAmount <= 0 || this.repairUsesRemaining <= 0 || now < this.repairReadyAt || this.health >= this.maxHealth)
            return 0;
        const restored = Math.min(this.repairAmount, this.maxHealth - this.health);
        this.health += restored;
        this.repairUsesRemaining--;
        this.repairReadyAt = now + this.repairCooldown;
        return restored;
    }
    mitigateDamage(amount: number): number {
        return Math.max(1, amount * (1 - clamp(this.defense, -50, 80) / 100));
    }
    hasShieldModule(): boolean {
        return this.shieldDuration > 0;
    }
    hasStealthModule(): boolean {
        return this.stealthDuration > 0;
    }
    hasRepairModule(): boolean {
        return this.repairAmount > 0 && this.repairUses > 0;
    }
    isShielded(now: number): boolean {
        return now < this.shieldUntil;
    }
    isStealthed(now: number): boolean {
        return now < this.stealthUntil;
    }
    isInvincible(now: number): boolean {
        return now < this.invincibleUntil;
    }
}
