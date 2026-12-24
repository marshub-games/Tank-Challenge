import { storage } from '../platform/Storage';
export type EquipmentSlot = 'turret' | 'loader' | 'tracks' | 'armor' | 'shield' | 'stealth' | 'repair' | 'paint';
export type ProjectileStyle = 'shell' | 'piercing' | 'pellet' | 'laser' | 'rail' | 'plasma';
export interface Loadout {
    turret: string;
    loader: string;
    tracks: string;
    armor: string;
    shield: string;
    stealth: string;
    repair: string;
    paint: string;
}
export interface AccessoryConfig {
    id: string;
    slot: EquipmentSlot;
    name: string;
    code: string;
    description: string;
    cost: number;
    accent: number;
    perks: string[];
    health?: number;
    defense?: number;
    speedMultiplier?: number;
    turnMultiplier?: number;
    attackDisplay?: number;
    projectileDamage?: number;
    fireDelayMultiplier?: number;
    projectileCount?: number;
    projectileSpeed?: number;
    projectileSpread?: number;
    projectileLifetime?: number;
    penetration?: number;
    blastRadius?: number;
    projectileStyle?: ProjectileStyle;
    magazineCapacity?: number;
    reloadTime?: number;
    shieldDuration?: number;
    shieldCooldown?: number;
    stealthDuration?: number;
    stealthCooldown?: number;
    repairAmount?: number;
    repairUses?: number;
    repairCooldown?: number;
    tint?: number;
}
export interface TankStats {
    health: number;
    attack: number;
    fireRate: number;
    speed: number;
    defense: number;
    turnRate: number;
}
export interface CombatProfile extends TankStats {
    projectileDamage: number;
    fireDelay: number;
    projectileCount: number;
    projectileSpeed: number;
    projectileSpread: number;
    projectileLifetime: number;
    penetration: number;
    blastRadius: number;
    projectileStyle: ProjectileStyle;
    magazineCapacity: number;
    reloadTime: number;
    reloadRate: number;
    shieldDuration: number;
    shieldCooldown: number;
    stealthDuration: number;
    stealthCooldown: number;
    repairAmount: number;
    repairUses: number;
    repairCooldown: number;
    tint: number;
}
export interface GarageState {
    version: 5;
    coins: number;
    owned: Record<EquipmentSlot, string[]>;
    equipped: Loadout;
    revisitRewards: { sidebar: boolean; shortcut: boolean };
}
const STORAGE_KEY = 'iron-vector-garage-v1';
const MIN_ACTIVE_SKILL_COOLDOWN = 15000;
export const SLOT_META: Record<EquipmentSlot, {
    name: string;
    code: string;
    description: string;
    accent: number;
}> = {
    turret: { name: 'Turret', code: 'TURRET', description: 'Defines weapon type and firing rhythm', accent: 0xe66c4f },
    loader: { name: 'Loader', code: 'LOADER', description: 'Sets magazine size and reload speed', accent: 0xf0b95f },
    tracks: { name: 'Tracks', code: 'TRACKS', description: 'Changes movement speed and turning response', accent: 0x62b9df },
    armor: { name: 'Armor', code: 'ARMOR', description: 'Adds health and protection at a mobility cost', accent: 0xc69468 },
    shield: { name: 'Shield', code: 'SHIELD', description: 'Reduces damage and enables an active barrier', accent: 0x67d8c9 },
    stealth: { name: 'Cloak', code: 'CLOAK', description: 'Briefly breaks enemy detection and targeting', accent: 0xb08bea },
    repair: { name: 'Repair', code: 'REPAIR', description: 'Restores armor a limited number of times per run', accent: 0x83d482 },
    paint: { name: 'Paint', code: 'PAINT', description: 'Changes tank battlefield color', accent: 0xe2b65c }
};
export const TURRETS: AccessoryConfig[] = [
    { id: 'standard', slot: 'turret', name: 'Standard Cannon', code: 'M1 / STANDARD', description: 'Balanced single shot with reliable range, damage, and fire rate.', cost: 0, accent: 0xd8ae59, perks: ['Single shell', 'Steady range'], attackDisplay: 34, projectileDamage: 34, fireDelayMultiplier: 1, projectileCount: 1, projectileSpeed: 520, projectileSpread: 0, projectileLifetime: 3200, penetration: 0, projectileStyle: 'shell' },
    { id: 'piercer', slot: 'turret', name: 'Piercer Cannon', code: 'AP-7 / PIERCER', description: 'High velocity armor piercing rounds hit multiple targets but fire more slowly.', cost: 65, accent: 0xf0c75e, perks: ['Pierces 3 targets', 'Shell speed +25%'], attackDisplay: 46, projectileDamage: 46, fireDelayMultiplier: 1.28, projectileCount: 1, projectileSpeed: 660, projectileSpread: 0, projectileLifetime: 3400, penetration: 3, projectileStyle: 'piercing' },
    { id: 'scatter', slot: 'turret', name: 'Scatter Turret', code: 'SG-5 / SCATTER', description: 'Fires five pellets in a fan for strong close range bursts.', cost: 78, accent: 0xef8258, perks: ['5 pellets / shot', 'Wide spread'], attackDisplay: 65, projectileDamage: 13, fireDelayMultiplier: 1.72, projectileCount: 5, projectileSpeed: 470, projectileSpread: 0.16, projectileLifetime: 820, penetration: 0, projectileStyle: 'pellet' },
    { id: 'laser', slot: 'turret', name: 'Pulse Laser', code: 'LX-4 / PULSE', description: 'Fast energy beams keep targets under pressure with rapid fire.', cost: 110, accent: 0x63e8ff, perks: ['High speed beam', 'Fire rate +82%'], attackDisplay: 28, projectileDamage: 28, fireDelayMultiplier: 0.55, projectileCount: 1, projectileSpeed: 1250, projectileSpread: 0, projectileLifetime: 760, penetration: 1, projectileStyle: 'laser' },
    { id: 'howitzer', slot: 'turret', name: 'Thunder Howitzer', code: 'HW-9 / THUNDER', description: 'Heavy explosive shells damage nearby targets on impact.', cost: 132, accent: 0xffa44e, perks: ['Blast radius 110', 'Heavy single shot'], attackDisplay: 54, projectileDamage: 54, fireDelayMultiplier: 1.82, projectileCount: 1, projectileSpeed: 390, projectileSpread: 0, projectileLifetime: 2100, penetration: 0, blastRadius: 110, projectileStyle: 'shell' },
    { id: 'twin', slot: 'turret', name: 'Gemini Autocannon', code: 'AC-2 / GEMINI', description: 'Twin barrels deliver dense fire while moving.', cost: 148, accent: 0x7fd7a6, perks: ['2 shells / shot', 'Fire rate +22%'], attackDisplay: 44, projectileDamage: 22, fireDelayMultiplier: 0.78, projectileCount: 2, projectileSpeed: 610, projectileSpread: 0.07, projectileLifetime: 2500, penetration: 0, projectileStyle: 'shell' },
    { id: 'railgun', slot: 'turret', name: 'Skyline Railgun', code: 'RG-1 / SKYLINE', description: 'Charged tungsten rounds pierce heavy targets along the firing line.', cost: 188, accent: 0x72dcff, perks: ['Attack 78', 'Pierces 7 targets'], attackDisplay: 78, projectileDamage: 78, fireDelayMultiplier: 2.15, projectileCount: 1, projectileSpeed: 1500, projectileSpread: 0, projectileLifetime: 1100, penetration: 7, projectileStyle: 'rail' },
    { id: 'plasma', slot: 'turret', name: 'Nova Plasma Cannon', code: 'PL-6 / NOVA', description: 'Rapid plasma bursts combine steady fire with a small splash radius.', cost: 210, accent: 0x8e8cff, perks: ['Blast radius 58', 'Fire rate +33%'], attackDisplay: 42, projectileDamage: 42, fireDelayMultiplier: 0.67, projectileCount: 1, projectileSpeed: 760, projectileSpread: 0, projectileLifetime: 1500, penetration: 0, blastRadius: 58, projectileStyle: 'plasma' }
];
export const LOADERS: AccessoryConfig[] = [
    { id: 'standard', slot: 'loader', name: 'Standard Magazine', code: 'LD-10 / STANDARD', description: 'Ten round magazine with dependable round by round reloading.', cost: 0, accent: 0xd8ae59, perks: ['10 round capacity', '1.0 s / round'], magazineCapacity: 10, reloadTime: 1000 },
    { id: 'quick', slot: 'loader', name: 'Quick Loader', code: 'LD-06 / QUICK', description: 'Smaller magazine with faster feeding for hit and run combat.', cost: 52, accent: 0x75d7ae, perks: ['6 round capacity', '0.55 s / round'], magazineCapacity: 6, reloadTime: 550 },
    { id: 'drum', slot: 'loader', name: 'Drum Magazine', code: 'LD-16 / DRUM', description: 'Large rotating drum sustains fire, but each round reloads slowly.', cost: 78, accent: 0xd5a261, perks: ['16 round capacity', '1.3 s / round'], magazineCapacity: 16, reloadTime: 1300 },
    { id: 'cycler', slot: 'loader', name: 'Cycle Loader', code: 'LD-12 / CYCLER', description: 'Dual feed system balances capacity and reload speed.', cost: 112, accent: 0x67d8c9, perks: ['12 round capacity', '0.72 s / round'], magazineCapacity: 12, reloadTime: 720 },
    { id: 'siege', slot: 'loader', name: 'Siege Ammo Rack', code: 'LD-20 / SIEGE', description: 'Heavy protected rack holds the most shells for powerful turrets.', cost: 146, accent: 0xd58b58, perks: ['20 round capacity', '1.65 s / round'], magazineCapacity: 20, reloadTime: 1650 },
    { id: 'autoloader', slot: 'loader', name: 'Magnetic Autoloader', code: 'LD-08 / AUTO', description: 'Magnetic feed reloads quickly at the cost of magazine size.', cost: 188, accent: 0x72dcff, perks: ['8 round capacity', '0.38 s / round'], magazineCapacity: 8, reloadTime: 380 }
];
export const TRACKS: AccessoryConfig[] = [
    { id: 'standard', slot: 'tracks', name: 'Standard Tracks', code: 'TR-01 / FIELD', description: 'Balanced drivetrain for dependable movement.', cost: 0, accent: 0x91a291, perks: ['Balanced speed', 'Balanced turning'] },
    { id: 'ranger', slot: 'tracks', name: 'Ranger Tracks', code: 'TR-12 / RANGER', description: 'Light tracks and a faster drive boost sprint and reposition speed.', cost: 48, accent: 0x62b9df, perks: ['Speed +15%', 'Turning +18%'], speedMultiplier: 1.15, turnMultiplier: 1.18 },
    { id: 'vector', slot: 'tracks', name: 'Vector Drive', code: 'TR-22 / VECTOR', description: 'Independent drive helps the hull change direction quickly.', cost: 72, accent: 0x78d8c4, perks: ['Speed +8%', 'Turning +45%'], speedMultiplier: 1.08, turnMultiplier: 1.45 },
    { id: 'heavy', slot: 'tracks', name: 'Siege Tracks', code: 'TR-40 / SIEGE', description: 'Wide tracks and reinforced suspension trade agility for protection.', cost: 80, accent: 0xc29d72, perks: ['Health +20', 'Defense +6%'], health: 20, defense: 6, speedMultiplier: 0.92, turnMultiplier: 0.86 },
    { id: 'gale', slot: 'tracks', name: 'Gale Tracks', code: 'TR-52 / GALE', description: 'Light composite tracks maximize straight line speed with less defense.', cost: 96, accent: 0x62d7f0, perks: ['Speed +25%', 'Defense -4%'], defense: -4, speedMultiplier: 1.25, turnMultiplier: 1.12 },
    { id: 'crab', slot: 'tracks', name: 'Crab Drive', code: 'TR-61 / CRAB', description: 'Four independent drives enable near stationary hull turns.', cost: 118, accent: 0x7ce0bd, perks: ['Turning +75%', 'Speed -2%'], speedMultiplier: 0.98, turnMultiplier: 1.75 },
    { id: 'levitate', slot: 'tracks', name: 'Levitation Drive', code: 'TR-74 / LEVITATE', description: 'Magnetic assistance reduces drag and improves speed and turning.', cost: 156, accent: 0x8ac7ff, perks: ['Speed +22%', 'Turning +35%'], health: -10, speedMultiplier: 1.22, turnMultiplier: 1.35 },
    { id: 'behemoth', slot: 'tracks', name: 'Behemoth Tracks', code: 'TR-90 / BEHEMOTH', description: 'Heavy load bearing tracks trade mobility for exceptional survival.', cost: 184, accent: 0xd0a77e, perks: ['Health +35', 'Defense +10%'], health: 35, defense: 10, speedMultiplier: 0.82, turnMultiplier: 0.70 }
];
export const ARMORS: AccessoryConfig[] = [
    { id: 'standard', slot: 'armor', name: 'Standard Armor', code: 'AR-01 / STANDARD', description: 'Basic rolled armor balances weight and protection.', cost: 0, accent: 0xa9977e, perks: ['Base health', 'Base mobility'], health: 0, defense: 0, speedMultiplier: 1, turnMultiplier: 1 },
    { id: 'ceramic', slot: 'armor', name: 'Ceramic Armor', code: 'AR-12 / CERAMIC', description: 'Light ceramic layers improve protection with minimal speed loss.', cost: 48, accent: 0xd2c3a0, perks: ['Health +18', 'Defense +7% / Speed -2%'], health: 18, defense: 7, speedMultiplier: 0.98, turnMultiplier: 0.98 },
    { id: 'spaced', slot: 'armor', name: 'Spaced Armor', code: 'AR-24 / SPACED', description: 'Outer armor panels soften impacts but add weight.', cost: 72, accent: 0xb99a76, perks: ['Health +34', 'Defense +12% / Speed -6%'], health: 34, defense: 12, speedMultiplier: 0.94, turnMultiplier: 0.94 },
    { id: 'era', slot: 'armor', name: 'Reactive Armor', code: 'AR-38 / ERA', description: 'Modular reactive blocks counter incoming rounds at moderate weight.', cost: 98, accent: 0xd08a62, perks: ['Health +46', 'Defense +17% / Speed -9%'], health: 46, defense: 17, speedMultiplier: 0.91, turnMultiplier: 0.90 },
    { id: 'titanium', slot: 'armor', name: 'Titanium Armor', code: 'AR-51 / TITANIUM', description: 'Titanium honeycomb improves durability while adding noticeable weight.', cost: 132, accent: 0xa9b7bf, perks: ['Health +52', 'Defense +19% / Speed -12%'], health: 52, defense: 19, speedMultiplier: 0.88, turnMultiplier: 0.88 },
    { id: 'composite', slot: 'armor', name: 'Composite Armor', code: 'AR-66 / COMPOSITE', description: 'Layered sloped armor boosts survival at a clear mobility cost.', cost: 158, accent: 0xc6a06f, perks: ['Health +72', 'Defense +25% / Speed -16%'], health: 72, defense: 25, speedMultiplier: 0.84, turnMultiplier: 0.83 },
    { id: 'tungsten', slot: 'armor', name: 'Tungsten Armor', code: 'AR-80 / TUNGSTEN', description: 'Dense tungsten plates withstand heavy frontal fire but slow travel.', cost: 194, accent: 0x8c9691, perks: ['Health +96', 'Defense +31% / Speed -23%'], health: 96, defense: 31, speedMultiplier: 0.77, turnMultiplier: 0.75 },
    { id: 'bastion', slot: 'armor', name: 'Bastion Armor', code: 'AR-99 / BASTION', description: 'Extreme siege armor turns the tank into a mobile fortress.', cost: 238, accent: 0xe0ad70, perks: ['Health +125', 'Defense +38% / Speed -32%'], health: 125, defense: 38, speedMultiplier: 0.68, turnMultiplier: 0.65 }
];
export const SHIELDS: AccessoryConfig[] = [
    { id: 'none', slot: 'shield', name: 'No Shield', code: 'SH-00 / EMPTY', description: 'Remove the shield module and return to the base hull.', cost: 0, accent: 0x718078, perks: ['No energy draw'] },
    { id: 'reactive', slot: 'shield', name: 'Reactive Shield', code: 'SH-10 / REACTIVE', description: 'Passively reduces damage and deploys a short energy barrier.', cost: 52, accent: 0x76cba9, perks: ['Defense +14%', 'Shield 2.2 s / CD 30 s'], health: 15, defense: 14, shieldDuration: 2200, shieldCooldown: 30000 },
    { id: 'aegis', slot: 'shield', name: 'Aegis Generator', code: 'SH-24 / AEGIS', description: 'Efficient generator improves durability and barrier duration.', cost: 86, accent: 0x62ded1, perks: ['Defense +22%', 'Shield 3.2 s / CD 27 s'], health: 28, defense: 22, shieldDuration: 3200, shieldCooldown: 27000 },
    { id: 'fortress', slot: 'shield', name: 'Fortress Matrix', code: 'SH-40 / FORTRESS', description: 'Heavy barrier matrix improves health, damage reduction, and duration.', cost: 110, accent: 0x85a9d8, perks: ['Health +55 / Defense +32%', 'Shield 4.2 s / CD 24 s'], health: 55, defense: 32, shieldDuration: 4200, shieldCooldown: 24000 },
    { id: 'prism', slot: 'shield', name: 'Prism Deflector', code: 'SH-52 / PRISM', description: 'Light deflector trades barrier duration for faster recharge.', cost: 128, accent: 0x78e7dd, perks: ['Defense +18%', 'Shield 1.6 s / CD 22 s'], health: 8, defense: 18, shieldDuration: 1600, shieldCooldown: 22000 },
    { id: 'absorber', slot: 'shield', name: 'Energy Absorber', code: 'SH-63 / ABSORB', description: 'Layered absorber provides passive defense and an active barrier.', cost: 152, accent: 0x69c9ff, perks: ['Defense +26%', 'Shield 2.8 s / CD 20 s'], health: 22, defense: 26, shieldDuration: 2800, shieldCooldown: 20000 },
    { id: 'guardian', slot: 'shield', name: 'Guardian Field', code: 'SH-78 / GUARDIAN', description: 'Advanced field balances durability, duration, and recharge.', cost: 178, accent: 0x8fa6ff, perks: ['Health +40 / Defense +29%', 'Shield 3.6 s / CD 17 s'], health: 40, defense: 29, shieldDuration: 3600, shieldCooldown: 17000 },
    { id: 'titan', slot: 'shield', name: 'Titan Dome', code: 'SH-99 / TITAN', description: 'Flagship shield core delivers maximum armor and fastest recharge.', cost: 230, accent: 0xf0d082, perks: ['Health +70 / Defense +42%', 'Shield 5.0 s / CD 15 s'], health: 70, defense: 42, shieldDuration: 5000, shieldCooldown: 15000 }
];
export const STEALTHS: AccessoryConfig[] = [
    { id: 'none', slot: 'stealth', name: 'No Cloak', code: 'CL-00 / EMPTY', description: 'Remove optical stealth gear and free the active module slot.', cost: 0, accent: 0x718078, perks: ['No energy draw'] },
    { id: 'ghost', slot: 'stealth', name: 'Ghost Shroud', code: 'CL-08 / GHOST', description: 'Refracts the hull outline to briefly break enemy targeting.', cost: 55, accent: 0xa58ddd, perks: ['Cloak 1.8 s', 'CD 30 s'], stealthDuration: 1800, stealthCooldown: 30000 },
    { id: 'spectre', slot: 'stealth', name: 'Spectre Array', code: 'CL-18 / SPECTRE', description: 'Layered optics extend the time you can break contact.', cost: 88, accent: 0xb878ea, perks: ['Cloak 2.7 s', 'CD 27 s'], stealthDuration: 2700, stealthCooldown: 27000 },
    { id: 'phantom', slot: 'stealth', name: 'Phantom Camo', code: 'CL-32 / PHANTOM', description: 'Advanced stealth also boosts drive output while active.', cost: 128, accent: 0xe19cff, perks: ['Cloak 3.8 s / Speed +5%', 'CD 24 s'], speedMultiplier: 1.05, stealthDuration: 3800, stealthCooldown: 24000 },
    { id: 'mist', slot: 'stealth', name: 'Mist Refractor', code: 'CL-41 / MIST', description: 'Quick cycling cloak breaks enemy lock at critical moments.', cost: 76, accent: 0x9ca8cf, perks: ['Cloak 1.3 s', 'CD 22 s'], stealthDuration: 1300, stealthCooldown: 22000 },
    { id: 'hunter', slot: 'stealth', name: 'Hunter Field', code: 'CL-55 / HUNTER', description: 'Extra drive power helps approach or escape while cloaked.', cost: 142, accent: 0xc287e8, perks: ['Cloak 2.1 s / Speed +8%', 'CD 20 s'], speedMultiplier: 1.08, stealthDuration: 2100, stealthCooldown: 20000 },
    { id: 'null', slot: 'stealth', name: 'Null Veil', code: 'CL-72 / NULL', description: 'Erases heat signature and outline for a longer window.', cost: 188, accent: 0x8d78df, perks: ['Cloak 4.5 s', 'CD 17 s'], stealthDuration: 4500, stealthCooldown: 17000 },
    { id: 'mirage', slot: 'stealth', name: 'Mirage Array', code: 'CL-90 / MIRAGE', description: 'Flagship cloak combines duration, speed, and fast recharge.', cost: 224, accent: 0xf09cff, perks: ['Cloak 3.2 s / Speed +12%', 'CD 15 s'], speedMultiplier: 1.12, stealthDuration: 3200, stealthCooldown: 15000 }
];
export const REPAIRS: AccessoryConfig[] = [
    { id: 'none', slot: 'repair', name: 'No Repair Kit', code: 'RP-00 / EMPTY', description: 'Remove field repair gear and disable active armor restoration.', cost: 0, accent: 0x718078, perks: ['No equipment load'], repairAmount: 0, repairUses: 0, repairCooldown: 0 },
    { id: 'field-kit', slot: 'repair', name: 'Field Repair Kit', code: 'RP-08 / FIELD KIT', description: 'Basic tools quickly patch armor breaches.', cost: 0, accent: 0x83c67f, perks: ['Restores 32 / use', '2 uses / run'], repairAmount: 32, repairUses: 2, repairCooldown: 6500 },
    { id: 'emergency', slot: 'repair', name: 'Emergency Injector', code: 'RP-14 / EMERGENCY', description: 'One heavy sealant charge restores a large amount of armor.', cost: 42, accent: 0xe2b865, perks: ['Restores 72 / use', '1 use / run'], repairAmount: 72, repairUses: 1, repairCooldown: 1000 },
    { id: 'nanogel', slot: 'repair', name: 'Nanogel Capsules', code: 'RP-27 / NANOGEL', description: 'Small smart material doses patch light damage multiple times.', cost: 68, accent: 0x78d8a5, perks: ['Restores 24 / use', '4 uses / run'], repairAmount: 24, repairUses: 4, repairCooldown: 4500 },
    { id: 'welder', slot: 'repair', name: 'Auto Weld Arm', code: 'RP-41 / AUTOWELD', description: 'Onboard arm repairs damaged armor with balanced uses and output.', cost: 96, accent: 0x6fd6c4, perks: ['Restores 48 / use', '3 uses / run'], repairAmount: 48, repairUses: 3, repairCooldown: 6000 },
    { id: 'overdrive', slot: 'repair', name: 'Overdrive Bay', code: 'RP-58 / OVERDRIVE', description: 'High pressure foam rebuilds large armor sections in a crisis.', cost: 132, accent: 0x72c7f0, perks: ['Restores 82 / use', '2 uses / run'], repairAmount: 82, repairUses: 2, repairCooldown: 8000 },
    { id: 'phoenix', slot: 'repair', name: 'Phoenix Core', code: 'RP-76 / PHOENIX', description: 'Single use reconstruction can restore a tank near destruction.', cost: 178, accent: 0xf09b62, perks: ['Restores 140 / use', '1 use / run'], repairAmount: 140, repairUses: 1, repairCooldown: 1000 },
    { id: 'atlas', slot: 'repair', name: 'Atlas Repair Swarm', code: 'RP-92 / ATLAS', description: 'Micro drones stand ready for repeated battlefield repairs.', cost: 218, accent: 0x9ce47e, perks: ['Restores 64 / use', '4 uses / run'], repairAmount: 64, repairUses: 4, repairCooldown: 5500 }
];
export const PAINTS: AccessoryConfig[] = [
    { id: 'field', slot: 'paint', name: 'Field Green', code: 'PT-01 / FIELD', description: 'Standard low visibility armored corps color.', cost: 0, accent: 0x789270, perks: ['Default finish'], tint: 0xffffff },
    { id: 'desert', slot: 'paint', name: 'Desert Sand', code: 'PT-07 / DESERT', description: 'Warm sandstone hull coating.', cost: 32, accent: 0xd9ad68, perks: ['Desert finish'], tint: 0xffd58a },
    { id: 'arctic', slot: 'paint', name: 'Arctic Blue', code: 'PT-11 / ARCTIC', description: 'Cool pale blue coating for cold weather operations.', cost: 44, accent: 0x8dccec, perks: ['Arctic finish'], tint: 0xb8e5ff },
    { id: 'crimson', slot: 'paint', name: 'Crimson Red', code: 'PT-19 / CRIMSON', description: 'High visibility red finish for elite units.', cost: 58, accent: 0xe66a58, perks: ['Elite finish'], tint: 0xff7565 },
    { id: 'night', slot: 'paint', name: 'Night Violet', code: 'PT-27 / NIGHT', description: 'Violet sheen for night operations.', cost: 72, accent: 0xa58de0, perks: ['Night finish'], tint: 0xa49cff },
    { id: 'cobalt', slot: 'paint', name: 'Cobalt Storm', code: 'PT-35 / COBALT', description: 'Deep blue metallic finish with cool reflections.', cost: 86, accent: 0x5999e8, perks: ['Cobalt finish'], tint: 0x72a8ff },
    { id: 'hazard', slot: 'paint', name: 'Hazard Yellow', code: 'PT-42 / HAZARD', description: 'High contrast industrial test vehicle finish.', cost: 92, accent: 0xf2c648, perks: ['Prototype finish'], tint: 0xffd45d },
    { id: 'ivory', slot: 'paint', name: 'Ivory White', code: 'PT-50 / IVORY', description: 'Clean pale armor coating for ceremonial units.', cost: 108, accent: 0xe6e3cf, perks: ['Ceremonial finish'], tint: 0xf3f0d9 },
    { id: 'toxic', slot: 'paint', name: 'Toxic Green', code: 'PT-66 / TOXIC', description: 'Bright high energy fluorescent green finish.', cost: 126, accent: 0x8ce65c, perks: ['Fluorescent finish'], tint: 0x9cff72 },
    { id: 'obsidian', slot: 'paint', name: 'Obsidian Black', code: 'PT-88 / OBSIDIAN', description: 'Low reflection gray armor with cool edge highlights.', cost: 150, accent: 0x6f8291, perks: ['Obsidian finish'], tint: 0x778593 }
];
export const ACCESSORIES: Record<EquipmentSlot, AccessoryConfig[]> = {
    turret: TURRETS, loader: LOADERS, tracks: TRACKS, armor: ARMORS, shield: SHIELDS, stealth: STEALTHS, repair: REPAIRS, paint: PAINTS
};
export const DEFAULT_LOADOUT: Loadout = {
    turret: 'standard', loader: 'standard', tracks: 'standard', armor: 'standard', shield: 'none', stealth: 'none', repair: 'field-kit', paint: 'field'
};
const defaultOwned = (): Record<EquipmentSlot, string[]> => ({
    turret: ['standard'], loader: ['standard'], tracks: ['standard'], armor: ['standard'], shield: ['none'], stealth: ['none'], repair: ['none', 'field-kit'], paint: ['field']
});
const defaultState = (): GarageState => ({
    version: 5, coins: 0, owned: defaultOwned(), equipped: { ...DEFAULT_LOADOUT }, revisitRewards: { sidebar: false, shortcut: false }
});
const validId = (slot: EquipmentSlot, id: unknown): id is string => (typeof id === 'string' && ACCESSORIES[slot].some((item) => item.id === id));
const sanitizeOwned = (slot: EquipmentSlot, value: unknown): string[] => {
    const defaults = defaultOwned()[slot];
    const source = Array.isArray(value) ? value : [];
    return Array.from(new Set([...defaults, ...source.filter((id): id is string => validId(slot, id))]));
};
export const getGarageState = (): GarageState => {
    const fallback = defaultState();
    try {
        const raw = storage.getItem(STORAGE_KEY);
        if (!raw)
            return fallback;
        const parsed = JSON.parse(raw) as Record<string, any>;
        const owned = defaultOwned();
        if (Number(parsed.version) >= 2 && parsed.owned) {
            for (const slot of Object.keys(ACCESSORIES) as EquipmentSlot[])
                owned[slot] = sanitizeOwned(slot, parsed.owned[slot]);
        }
        else {
            owned.paint = sanitizeOwned('paint', parsed.unlockedPaints);
            if (Number(parsed.upgrades?.shell) > 0)
                owned.turret.push('piercer');
            if (Number(parsed.upgrades?.loader) > 0)
                owned.turret.push('laser');
            if (Number(parsed.upgrades?.tracks) > 0)
                owned.tracks.push('ranger');
            if (Number(parsed.upgrades?.armor) > 0)
                owned.shield.push('reactive');
        }
        const legacyLoadout: Loadout = {
            ...DEFAULT_LOADOUT,
            paint: validId('paint', parsed.selectedPaint) && owned.paint.includes(parsed.selectedPaint) ? parsed.selectedPaint : 'field'
        };
        const equippedSource = Number(parsed.version) >= 2 && parsed.equipped ? parsed.equipped : legacyLoadout;
        const equipped = { ...DEFAULT_LOADOUT };
        for (const slot of Object.keys(ACCESSORIES) as EquipmentSlot[]) {
            const candidate = equippedSource[slot];
            if (validId(slot, candidate) && owned[slot].includes(candidate))
                equipped[slot] = candidate;
        }
        return { version: 5, coins: Math.max(0, Math.floor(Number(parsed.coins) || 0)), owned, equipped,
            revisitRewards: { sidebar: parsed.revisitRewards?.sidebar === true, shortcut: parsed.revisitRewards?.shortcut === true } };
    }
    catch {
        return fallback;
    }
};
export const saveGarageState = (state: GarageState): GarageState => {
    try {
        storage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
    catch { /* Keep the current session playable. */ }
    return state;
};
export const addGarageCoins = (amount: number): GarageState => {
    const state = getGarageState();
    state.coins += Math.max(0, Math.floor(amount));
    return saveGarageState(state);
};
export type RevisitMission = 'sidebar' | 'shortcut';
export const REVISIT_REWARD_COINS = 100;
export const claimRevisitReward = (mission: RevisitMission): boolean => {
    const state = getGarageState();
    if (state.revisitRewards[mission]) return false;
    state.revisitRewards[mission] = true;
    state.coins += REVISIT_REWARD_COINS;
    saveGarageState(state);
    return true;
};
export const getAccessory = (slot: EquipmentSlot, id: string): AccessoryConfig => (ACCESSORIES[slot].find((item) => item.id === id) ?? ACCESSORIES[slot][0]);
export function adEligible(slot: EquipmentSlot, id: string): boolean {
    return ACCESSORIES[slot].filter(item => item.cost > 0).slice(0, 2).some(item => item.id === id);
}
export function unlockAfterAd(slot: EquipmentSlot, id: string): GarageState {
    const state = getGarageState();
    if (!adEligible(slot, id) || state.owned[slot].includes(id)) return state;
    state.owned[slot].push(id);
    state.equipped[slot] = id;
    return saveGarageState(state);
}
export const purchaseAccessory = (slot: EquipmentSlot, id: string): {
    success: boolean;
    reason?: 'not-found' | 'coins';
    state: GarageState;
} => {
    const state = getGarageState();
    const item = ACCESSORIES[slot].find((candidate) => candidate.id === id);
    if (!item)
        return { success: false, reason: 'not-found', state };
    if (!state.owned[slot].includes(id)) {
        if (state.coins < item.cost)
            return { success: false, reason: 'coins', state };
        state.coins -= item.cost;
        state.owned[slot].push(id);
    }
    state.equipped[slot] = id;
    return { success: true, state: saveGarageState(state) };
};
export const equipAccessory = (slot: EquipmentSlot, id: string): {
    success: boolean;
    state: GarageState;
} => {
    const state = getGarageState();
    if (!validId(slot, id) || !state.owned[slot].includes(id))
        return { success: false, state };
    state.equipped[slot] = id;
    return { success: true, state: saveGarageState(state) };
};
export const unequipAccessory = (slot: 'shield' | 'stealth' | 'repair'): GarageState => equipAccessory(slot, 'none').state;
export const getCombatProfile = (loadout: Loadout): CombatProfile => {
    const turret = getAccessory('turret', loadout.turret);
    const loader = getAccessory('loader', loadout.loader);
    const tracks = getAccessory('tracks', loadout.tracks);
    const armor = getAccessory('armor', loadout.armor);
    const shield = getAccessory('shield', loadout.shield);
    const stealth = getAccessory('stealth', loadout.stealth);
    const repair = getAccessory('repair', loadout.repair);
    const paint = getAccessory('paint', loadout.paint);
    const configs = [turret, tracks, armor, shield, stealth];
    const speedMultiplier = configs.reduce((value, item) => value * (item.speedMultiplier ?? 1), 1);
    const turnMultiplier = configs.reduce((value, item) => value * (item.turnMultiplier ?? 1), 1);
    const health = 120 + configs.reduce((value, item) => value + (item.health ?? 0), 0);
    const defense = configs.reduce((value, item) => value + (item.defense ?? 0), 0);
    const fireDelay = 260 * (turret.fireDelayMultiplier ?? 1);
    return {
        health,
        attack: turret.attackDisplay ?? turret.projectileDamage ?? 34,
        fireRate: 1000 / fireDelay,
        speed: 190 * speedMultiplier,
        defense,
        turnRate: 330 * turnMultiplier,
        projectileDamage: turret.projectileDamage ?? 34,
        fireDelay,
        projectileCount: turret.projectileCount ?? 1,
        projectileSpeed: turret.projectileSpeed ?? 520,
        projectileSpread: turret.projectileSpread ?? 0,
        projectileLifetime: turret.projectileLifetime ?? 3200,
        penetration: turret.penetration ?? 0,
        blastRadius: turret.blastRadius ?? 0,
        projectileStyle: turret.projectileStyle ?? 'shell',
        magazineCapacity: loader.magazineCapacity ?? 10,
        reloadTime: loader.reloadTime ?? 1000,
        reloadRate: 1000 / (loader.reloadTime ?? 1000),
        shieldDuration: shield.shieldDuration ?? 0,
        shieldCooldown: (shield.shieldDuration ?? 0) > 0 ? Math.max(MIN_ACTIVE_SKILL_COOLDOWN, shield.shieldCooldown ?? MIN_ACTIVE_SKILL_COOLDOWN) : 0,
        stealthDuration: stealth.stealthDuration ?? 0,
        stealthCooldown: (stealth.stealthDuration ?? 0) > 0 ? Math.max(MIN_ACTIVE_SKILL_COOLDOWN, stealth.stealthCooldown ?? MIN_ACTIVE_SKILL_COOLDOWN) : 0,
        repairAmount: repair.repairAmount ?? 0,
        repairUses: repair.repairUses ?? 0,
        repairCooldown: repair.repairCooldown ?? 0,
        tint: paint.tint ?? 0xffffff
    };
};
export const getEquippedProfile = (state = getGarageState()): CombatProfile => getCombatProfile(state.equipped);
