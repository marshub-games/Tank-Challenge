import { storage } from '../platform/Storage';
import { LEVELS } from './levels';
export const UNLOCK_ALL_LEVELS = true;
export interface LevelProgress {
    level: number;
    unlocked: boolean;
    cleared: boolean;
    stars: number;
    best: number;
}
const readNumber = (key: string, fallback = 0): number => {
    try {
        const value = Number(storage.getItem(key));
        return Number.isFinite(value) ? value : fallback;
    }
    catch {
        return fallback;
    }
};
export const getUnlockedLevel = (): number => {
    return Math.max(1, Math.min(LEVELS.length, readNumber('iron-vector-unlocked', 1)));
};
export const getCampaignProgress = (): LevelProgress[] => {
    const unlockedLevel = getUnlockedLevel();
    return LEVELS.map((config) => {
        const best = Math.max(0, readNumber(`iron-vector-best-${config.id}`));
        const stars = Math.max(0, Math.min(3, readNumber(`iron-vector-stars-${config.id}`)));
        const explicitlyCleared = readNumber(`iron-vector-cleared-${config.id}`) === 1;
        return {
            level: config.id,
            unlocked: UNLOCK_ALL_LEVELS || config.id <= unlockedLevel,
            cleared: explicitlyCleared || best > 0 || config.id < unlockedLevel,
            stars,
            best
        };
    });
};
export const saveLevelResult = (level: number, score: number, stars: number): LevelProgress => {
    const previous = getCampaignProgress()[level - 1];
    const best = Math.max(previous?.best ?? 0, score);
    const bestStars = Math.max(previous?.stars ?? 0, stars);
    const nextUnlocked = Math.min(LEVELS.length, Math.max(getUnlockedLevel(), level + 1));
    try {
        storage.setItem(`iron-vector-best-${level}`, String(best));
        storage.setItem(`iron-vector-stars-${level}`, String(bestStars));
        storage.setItem(`iron-vector-cleared-${level}`, '1');
        storage.setItem('iron-vector-unlocked', String(nextUnlocked));
    }
    catch {
        // Progress remains available for the current result when storage is unavailable.
    }
    return { level, unlocked: true, cleared: true, stars: bestStars, best };
};
