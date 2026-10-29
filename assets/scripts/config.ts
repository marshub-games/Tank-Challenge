export const GAME_WIDTH = 648;
export const GAME_HEIGHT = 1152;
export const TILE_SIZE = 64;
export const MAP_COLS = 36;
export const MAP_ROWS = 18;
export const MAP_WIDTH = MAP_COLS * TILE_SIZE;
export const MAP_HEIGHT = MAP_ROWS * TILE_SIZE;
export type Team = 'player' | 'enemy';
export type AIState = 'PATROL' | 'CHASE' | 'ATTACK' | 'EVADE' | 'RETURN';
export interface PointLike {
    x: number;
    y: number;
}
