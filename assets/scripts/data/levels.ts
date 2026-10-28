import { EnemyType } from './enemies';
export interface LevelConfig {
    id: number;
    name: string;
    mapId: string;
    enemies: Partial<Record<EnemyType, number>>;
    aiDifficulty: number;
    dropChance: number;
    parTime: number;
}
const BATTLEFIELDS = ['BORDER', 'CROSSROADS', 'DEPOT', 'CANYON', 'REFINERY', 'BLACKROCK', 'ECHO MAZE', 'FOUNDRY', 'GARRISON', 'COMMAND'];
const OPERATIONS = ['RECON', 'FLANK', 'CAPTURE', 'SWEEP', 'SHOWDOWN'];
const createEnemyWave = (level: number): Partial<Record<EnemyType, number>> => {
    // Each roster slot has one matching reinforcement: level 1 is 3 + 3 = 6 hostiles.
    const rosterSize = 3 + Math.floor((level - 1) / 5);
    const boss = level % 10 === 0 ? 1 : 0;
    const elite = level >= 16 ? Math.min(3, 1 + Math.floor((level - 16) / 15)) : 0;
    const heavy = level >= 7 ? Math.min(3, 1 + Math.floor((level - 7) / 16)) : 0;
    const remaining = rosterSize - boss - elite - heavy;
    const assault = level >= 3 ? Math.min(4, Math.max(1, Math.ceil(remaining / 2))) : 0;
    const scout = Math.max(0, remaining - assault);
    return Object.fromEntries(([
        ['scout', scout], ['assault', assault], ['heavy', heavy], ['elite', elite], ['boss', boss]
    ] as Array<[
        EnemyType,
        number
    ]>).filter(([, count]) => count > 0).map(([type, count]) => [type, count * 2]));
};
export const LEVELS: LevelConfig[] = Array.from({ length: 50 }, (_, index) => {
    const id = index + 1;
    const enemies = createEnemyWave(id);
    const enemyCount = Object.values(enemies).reduce((sum, count) => sum + (count ?? 0), 0);
    return {
        id,
        name: `${BATTLEFIELDS[index % BATTLEFIELDS.length]} / ${OPERATIONS[Math.floor(index / BATTLEFIELDS.length)]}`,
        mapId: `sector-${id.toString().padStart(2, '0')}`,
        enemies,
        aiDifficulty: Math.min(12, 1 + Math.floor((id - 1) / 4)),
        dropChance: Math.min(0.6, 0.4 + id * 0.004),
        parTime: 55 + id * 3 + enemyCount * 5
    };
});
export const getLevel = (level: number): LevelConfig => LEVELS[Math.max(0, Math.min(LEVELS.length - 1, level - 1))];
