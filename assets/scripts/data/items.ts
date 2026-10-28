export type PowerUpType = 'health' | 'shield' | 'speed' | 'rapid' | 'damage' | 'double' | 'pierce' | 'blast' | 'invincible';
export interface PowerUpConfig {
    type: PowerUpType;
    name: string;
    shortName: string;
    color: number;
    duration: number;
    weight: number;
}
export const POWER_UPS: Record<PowerUpType, PowerUpConfig> = {
    health: { type: 'health', name: 'Field Repair', shortName: 'HP', color: 0x72d47b, duration: 0, weight: 16 },
    shield: { type: 'shield', name: 'Energy Shield', shortName: 'SH', color: 0x5bdad2, duration: 6500, weight: 12 },
    speed: { type: 'speed', name: 'Turbo Boost', shortName: 'SPD', color: 0x65bfff, duration: 9000, weight: 11 },
    rapid: { type: 'rapid', name: 'Rapid Fire', shortName: 'RPM', color: 0xffc45d, duration: 9000, weight: 12 },
    damage: { type: 'damage', name: 'High Explosive', shortName: 'DMG', color: 0xff765c, duration: 9000, weight: 11 },
    double: { type: 'double', name: 'Double Shot', shortName: 'x2', color: 0xe6a6ff, duration: 8500, weight: 9 },
    pierce: { type: 'pierce', name: 'Armor Piercing', shortName: 'AP', color: 0xf2e9b2, duration: 8500, weight: 8 },
    blast: { type: 'blast', name: 'Blast Radius', shortName: 'AOE', color: 0xff9f43, duration: 8000, weight: 7 },
    invincible: { type: 'invincible', name: 'Phase Armor', shortName: 'INV', color: 0xffffff, duration: 4200, weight: 5 }
};
export const POWER_UP_LIST = Object.values(POWER_UPS);
