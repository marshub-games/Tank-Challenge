export type EnemyType = 'scout' | 'assault' | 'heavy' | 'elite' | 'boss';
export interface EnemyConfig {
    type: EnemyType;
    name: string;
    texture: string;
    health: number;
    speed: number;
    bulletSpeed: number;
    bulletDamage: number;
    fireDelay: number;
    projectileCount: number;
    score: number;
    coins: number;
    scale: number;
}
export const ENEMIES: Record<EnemyType, EnemyConfig> = {
    scout: { type: 'scout', name: 'Scout Tank', texture: 'tank-enemy-scout', health: 46, speed: 146, bulletSpeed: 390, bulletDamage: 9, fireDelay: 1220, projectileCount: 1, score: 90, coins: 4, scale: 0.92 },
    assault: { type: 'assault', name: 'Assault Tank', texture: 'tank-enemy', health: 82, speed: 118, bulletSpeed: 430, bulletDamage: 12, fireDelay: 980, projectileCount: 1, score: 140, coins: 6, scale: 1 },
    heavy: { type: 'heavy', name: 'Heavy Tank', texture: 'tank-enemy-heavy', health: 165, speed: 84, bulletSpeed: 360, bulletDamage: 20, fireDelay: 1320, projectileCount: 1, score: 240, coins: 10, scale: 1.12 },
    elite: { type: 'elite', name: 'Elite Tank', texture: 'tank-enemy-elite', health: 210, speed: 132, bulletSpeed: 470, bulletDamage: 17, fireDelay: 690, projectileCount: 2, score: 360, coins: 16, scale: 1.08 },
    boss: { type: 'boss', name: 'Fortress Overlord', texture: 'tank-enemy-boss', health: 820, speed: 92, bulletSpeed: 450, bulletDamage: 22, fireDelay: 560, projectileCount: 3, score: 1500, coins: 60, scale: 1.5 }
};
