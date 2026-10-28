import { MAP_COLS, MAP_ROWS, TILE_SIZE } from '../config';
export interface MapPoint {
    x: number;
    y: number;
}
export interface MapConfig {
    id: string;
    name: string;
    layout: string[];
    playerSpawn: MapPoint;
    enemySpawns: MapPoint[];
}
// B is permanent steel; C is a destructible cargo wall.
type ObstacleTile = 'B' | 'C';
interface ObstacleBlock {
    x: number;
    y: number;
    width: number;
    height: number;
    tile: ObstacleTile;
}
const COLS = MAP_COLS;
const ROWS = MAP_ROWS;
const world = (col: number, row: number): MapPoint => ({
    x: col * TILE_SIZE + TILE_SIZE / 2,
    y: row * TILE_SIZE + TILE_SIZE / 2
});
const PLAYER_SPAWN = world(Math.floor(COLS / 2), Math.floor(ROWS / 2));
// Keep these perimeter road cells open for circulation around every battlefield.
const PERIMETER_ROAD_POINTS: MapPoint[] = [
    world(2, 1), world(7, 1), world(12, 1), world(23, 1), world(29, 1), world(33, 1),
    world(34, 5), world(34, 9), world(34, 14),
    world(33, 16), world(27, 16), world(22, 16), world(13, 16), world(7, 16), world(2, 16),
    world(1, 13), world(1, 8), world(1, 4)
];
// Enemy entrances are confined to the two upper corners.
const UPPER_CORNER_SPAWNS: MapPoint[] = [
    world(2, 1), world(33, 1), world(7, 1), world(29, 1)
];
const block = (x: number, y: number, width: number, height: number, tile: ObstacleTile): ObstacleBlock => ({ x, y, width, height, tile });
const buildLayout = (structures: ObstacleBlock[]): string[] => {
    const grid: string[][] = Array.from({ length: ROWS }, (_, row) => (Array.from({ length: COLS }, (_, col) => row === 0 || row === ROWS - 1 || col === 0 || col === COLS - 1 ? '#' : '.')));
    for (const item of structures) {
        for (let y = item.y; y < item.y + item.height; y++) {
            for (let x = item.x; x < item.x + item.width; x++) {
                const centerSafeZone = x >= 16 && x <= 19 && y >= 7 && y <= 10;
                if (!centerSafeZone && x > 0 && x < COLS - 1 && y > 0 && y < ROWS - 1) {
                    grid[y][x] = 'B';
                }
            }
        }
    }
    // Destructible cells are deliberate breach points: never turn an entire wall into breakable crates.
    for (const item of structures.filter((structure) => structure.tile === 'C')) {
        const horizontal = item.width >= item.height;
        const runLength = horizontal ? item.width : item.height;
        const breachCount = runLength >= 5 ? 2 : 1;
        const center = Math.floor((runLength - 1) / 2);
        for (let offset = 0; offset < breachCount; offset++) {
            const runOffset = center + offset;
            const x = horizontal ? item.x + runOffset : item.x + Math.floor((item.width - 1) / 2);
            const y = horizontal ? item.y + Math.floor((item.height - 1) / 2) : item.y + runOffset;
            const centerSafeZone = x >= 16 && x <= 19 && y >= 7 && y <= 10;
            if (!centerSafeZone && x > 0 && x < COLS - 1 && y > 0 && y < ROWS - 1 && grid[y]?.[x] === 'B')
                grid[y][x] = 'C';
        }
    }
    // Intersecting structures can merge into one longer wall. Keep at most two breach cells
    // in every continuous horizontal or vertical wall run, with the most central cells retained.
    const trimRun = (cells: string[], write: (index: number, value: string) => void) => {
        let start = 0;
        while (start < cells.length) {
            if (cells[start] !== 'B' && cells[start] !== 'C') {
                start++;
                continue;
            }
            let end = start;
            while (end + 1 < cells.length && (cells[end + 1] === 'B' || cells[end + 1] === 'C'))
                end++;
            const center = (start + end) / 2;
            const breaches = Array.from({ length: end - start + 1 }, (_, offset) => start + offset)
                .filter((index) => cells[index] === 'C')
                .sort((a, b) => Math.abs(a - center) - Math.abs(b - center));
            breaches.slice(2).forEach((index) => write(index, 'B'));
            start = end + 1;
        }
    };
    for (let y = 0; y < ROWS; y++)
        trimRun(grid[y], (x, value) => { grid[y][x] = value; });
    for (let x = 0; x < COLS; x++)
        trimRun(grid.map((row) => row[x]), (y, value) => { grid[y][x] = value; });
    return grid.map((row) => row.join(''));
};
const rotateSpawns = (offset: number): MapPoint[] => (UPPER_CORNER_SPAWNS.map((_, index) => UPPER_CORNER_SPAWNS[(index + offset) % UPPER_CORNER_SPAWNS.length]));
const BASE_MAPS: Record<string, MapConfig> = {
    training: {
        id: 'training', name: 'Border Training Ground', playerSpawn: PLAYER_SPAWN, enemySpawns: rotateSpawns(0),
        layout: buildLayout([
            // Open firing lanes with simple staggered barricades.
            block(4, 4, 7, 1, 'C'), block(13, 4, 3, 1, 'B'),
            block(21, 4, 7, 1, 'C'), block(30, 4, 2, 1, 'B'),
            block(5, 7, 8, 1, 'B'), block(23, 7, 8, 1, 'B'),
            block(4, 11, 6, 1, 'C'), block(12, 11, 4, 1, 'B'),
            block(20, 11, 4, 1, 'B'), block(26, 11, 6, 1, 'C'),
            block(8, 14, 5, 1, 'B'), block(23, 14, 5, 1, 'B'),
            block(18, 1, 1, 3, 'B'), block(1, 9, 4, 1, 'C')
        ])
    },
    crossroads: {
        id: 'crossroads', name: 'Iron Crossroads', playerSpawn: PLAYER_SPAWN, enemySpawns: rotateSpawns(3),
        layout: buildLayout([
            // Four fortified quadrants leave a broad cross-shaped kill zone.
            block(7, 3, 1, 5, 'B'), block(7, 10, 1, 5, 'B'),
            block(28, 3, 1, 5, 'B'), block(28, 10, 1, 5, 'B'),
            block(9, 5, 7, 1, 'C'), block(20, 5, 7, 1, 'C'),
            block(9, 12, 7, 1, 'C'), block(20, 12, 7, 1, 'C'),
            block(12, 3, 1, 2, 'B'), block(23, 3, 1, 2, 'B'),
            block(12, 13, 1, 2, 'B'), block(23, 13, 1, 2, 'B'),
            block(18, 1, 1, 4, 'B'), block(17, 13, 1, 4, 'C')
        ])
    },
    depot: {
        id: 'depot', name: 'Abandoned Depot', playerSpawn: PLAYER_SPAWN, enemySpawns: rotateSpawns(6),
        layout: buildLayout([
            // Large warehouse footprints create streets and loading yards.
            block(4, 3, 6, 3, 'C'), block(12, 3, 4, 2, 'B'),
            block(21, 3, 6, 3, 'C'), block(29, 3, 3, 2, 'B'),
            block(4, 8, 4, 3, 'B'), block(10, 7, 5, 2, 'C'),
            block(21, 8, 4, 3, 'B'), block(27, 7, 5, 2, 'C'),
            block(4, 12, 6, 2, 'C'), block(12, 11, 4, 3, 'B'),
            block(21, 11, 6, 3, 'C'), block(29, 12, 3, 2, 'B'),
            block(1, 6, 5, 1, 'B'), block(31, 10, 4, 1, 'C')
        ])
    },
    canyon: {
        id: 'canyon', name: 'Canyon Blockade', playerSpawn: PLAYER_SPAWN, enemySpawns: rotateSpawns(8),
        layout: buildLayout([
            // Alternating cliff bands form long north-south pursuit routes.
            block(5, 3, 2, 8, 'B'), block(5, 13, 2, 2, 'B'),
            block(10, 6, 2, 9, 'C'), block(14, 3, 2, 4, 'B'),
            block(21, 11, 2, 4, 'B'), block(25, 3, 2, 9, 'C'),
            block(30, 3, 2, 2, 'B'), block(30, 7, 2, 8, 'B'),
            block(18, 1, 1, 5, 'B'), block(18, 12, 1, 5, 'C')
        ])
    },
    refinery: {
        id: 'refinery', name: 'Furnace Refinery', playerSpawn: PLAYER_SPAWN, enemySpawns: rotateSpawns(2),
        layout: buildLayout([
            // Pipe galleries connect separated processing-tank clusters.
            block(4, 4, 10, 1, 'B'), block(22, 4, 10, 1, 'B'),
            block(6, 5, 1, 4, 'B'), block(11, 5, 2, 3, 'C'),
            block(23, 5, 2, 3, 'C'), block(29, 5, 1, 4, 'B'),
            block(4, 9, 3, 3, 'C'), block(10, 9, 4, 3, 'C'),
            block(22, 9, 4, 3, 'C'), block(29, 9, 3, 3, 'C'),
            block(3, 13, 9, 1, 'B'), block(24, 13, 9, 1, 'B'),
            block(17, 1, 1, 4, 'C'), block(1, 3, 5, 1, 'B'), block(31, 6, 4, 1, 'C')
        ])
    },
    fortress: {
        id: 'fortress', name: 'Blackrock Fortress', playerSpawn: PLAYER_SPAWN, enemySpawns: rotateSpawns(5),
        layout: buildLayout([
            // Broken outer and inner rings support circling and gate assaults.
            block(7, 3, 10, 1, 'B'), block(19, 3, 10, 1, 'B'),
            block(7, 14, 10, 1, 'B'), block(19, 14, 10, 1, 'B'),
            block(6, 4, 1, 4, 'B'), block(6, 10, 1, 4, 'B'),
            block(29, 4, 1, 4, 'B'), block(29, 10, 1, 4, 'B'),
            block(11, 6, 5, 1, 'C'), block(20, 6, 5, 1, 'C'),
            block(11, 11, 5, 1, 'C'), block(20, 11, 5, 1, 'C'),
            block(10, 7, 1, 4, 'C'), block(25, 7, 1, 4, 'C'),
            block(17, 1, 1, 3, 'B'), block(18, 14, 1, 3, 'B'),
            block(1, 9, 5, 1, 'C'), block(30, 8, 5, 1, 'C')
        ])
    },
    maze: {
        id: 'maze', name: 'Echo Maze', playerSpawn: PLAYER_SPAWN, enemySpawns: rotateSpawns(7),
        layout: buildLayout([
            // Staggered horizontal walls create a slalom without sealed rooms.
            block(4, 3, 9, 1, 'B'), block(16, 3, 7, 1, 'C'), block(26, 3, 6, 1, 'B'),
            block(3, 6, 6, 1, 'C'), block(12, 6, 6, 1, 'B'), block(21, 6, 8, 1, 'C'),
            block(7, 11, 8, 1, 'C'), block(18, 11, 7, 1, 'B'), block(28, 11, 5, 1, 'C'),
            block(3, 14, 8, 1, 'B'), block(14, 14, 7, 1, 'C'), block(24, 14, 8, 1, 'B'),
            block(9, 4, 1, 2, 'B'), block(27, 12, 1, 2, 'B'),
            block(1, 5, 6, 1, 'C'), block(29, 8, 6, 1, 'B'),
            block(24, 1, 1, 4, 'C'), block(11, 13, 1, 4, 'B')
        ])
    },
    foundry: {
        id: 'foundry', name: 'Redflame Foundry', playerSpawn: PLAYER_SPAWN, enemySpawns: rotateSpawns(10),
        layout: buildLayout([
            // Offset furnace bays form diagonal advances and oblique sightlines.
            block(4, 3, 4, 2, 'C'), block(9, 5, 4, 2, 'B'), block(12, 8, 3, 2, 'C'),
            block(4, 10, 4, 2, 'B'), block(8, 13, 5, 2, 'C'),
            block(28, 3, 4, 2, 'B'), block(23, 5, 4, 2, 'C'), block(21, 8, 3, 2, 'B'),
            block(28, 10, 4, 2, 'C'), block(23, 13, 5, 2, 'B'),
            block(11, 3, 5, 1, 'B'), block(20, 14, 5, 1, 'B'),
            block(18, 1, 1, 4, 'C'), block(17, 13, 1, 4, 'B'),
            block(1, 9, 4, 1, 'B'), block(32, 12, 3, 1, 'C')
        ])
    },
    citadel: {
        id: 'citadel', name: 'Elite Garrison', playerSpawn: PLAYER_SPAWN, enemySpawns: rotateSpawns(12),
        layout: buildLayout([
            // Layered defensive lines become denser toward the central plaza.
            block(3, 3, 12, 1, 'B'), block(21, 3, 12, 1, 'B'),
            block(6, 6, 10, 1, 'C'), block(20, 6, 10, 1, 'C'),
            block(6, 11, 10, 1, 'C'), block(20, 11, 10, 1, 'C'),
            block(3, 14, 12, 1, 'B'), block(21, 14, 12, 1, 'B'),
            block(4, 7, 1, 4, 'B'), block(31, 7, 1, 4, 'B'),
            block(12, 7, 2, 2, 'B'), block(22, 9, 2, 2, 'B'),
            block(18, 1, 1, 3, 'C'), block(1, 9, 4, 1, 'B'), block(31, 8, 4, 1, 'C')
        ])
    },
    command: {
        id: 'command', name: 'Final Command Bastion', playerSpawn: PLAYER_SPAWN, enemySpawns: rotateSpawns(15),
        layout: buildLayout([
            // A command bunker with four open gates and offset outer defenses.
            block(3, 3, 5, 1, 'C'), block(11, 3, 5, 1, 'B'),
            block(20, 3, 5, 1, 'B'), block(28, 3, 5, 1, 'C'),
            block(9, 5, 7, 1, 'B'), block(20, 5, 7, 1, 'B'),
            block(8, 6, 1, 3, 'B'), block(8, 10, 1, 3, 'B'),
            block(27, 6, 1, 3, 'B'), block(27, 10, 1, 3, 'B'),
            block(11, 12, 5, 1, 'C'), block(20, 12, 5, 1, 'C'),
            block(3, 14, 7, 1, 'B'), block(13, 14, 4, 1, 'C'),
            block(19, 14, 4, 1, 'C'), block(26, 14, 7, 1, 'B'),
            block(12, 7, 3, 2, 'C'), block(21, 9, 3, 2, 'C'),
            block(18, 1, 1, 4, 'B'), block(17, 13, 1, 4, 'B'),
            block(1, 9, 6, 1, 'C'), block(29, 8, 6, 1, 'C')
        ])
    }
};
const transformLayout = (layout: string[], variant: number): string[] => {
    if (variant === 1)
        return layout.map((line) => line.split("").reverse().join(''));
    if (variant === 2)
        return [...layout].reverse();
    if (variant === 3)
        return [...layout].reverse().map((line) => line.split("").reverse().join(''));
    return [...layout];
};
const carveVariantOpenings = (source: string[], seed: number, count: number): string[] => {
    const grid = source.map((line) => line.split(""));
    for (let opening = 0; opening < count; opening++) {
        const candidates: MapPoint[] = [];
        for (let y = 3; y < ROWS - 3; y++) {
            for (let x = 3; x < COLS - 3; x++) {
                if (grid[y][x] !== 'B')
                    continue;
                const exits = [grid[y][x + 1], grid[y][x - 1], grid[y + 1][x], grid[y - 1][x]].filter((cell) => cell === '.').length;
                if (exits >= 2)
                    candidates.push({ x, y });
            }
        }
        if (candidates.length === 0)
            break;
        candidates.sort((a, b) => (((a.x * 37 + a.y * 61 + seed * 17 + opening * 29) % 997) -
            ((b.x * 37 + b.y * 61 + seed * 17 + opening * 29) % 997)));
        const selected = candidates[0];
        grid[selected.y][selected.x] = '.';
    }
    return grid.map((line) => line.join(''));
};
const clearReservedCells = (source: string[]): string[] => {
    const grid = source.map((line) => line.split(""));
    for (const point of [PLAYER_SPAWN, ...PERIMETER_ROAD_POINTS]) {
        const x = Math.floor(point.x / TILE_SIZE);
        const y = Math.floor(point.y / TILE_SIZE);
        grid[y][x] = '.';
    }
    return grid.map((line) => line.join(''));
};
const ROMAN_PHASES = ['I', 'II', 'III', 'IV', 'V'];
const baseMapList = Object.values(BASE_MAPS);
export const MAPS: Record<string, MapConfig> = Object.fromEntries(Array.from({ length: 50 }, (_, index) => {
    const level = index + 1;
    const base = baseMapList[index % baseMapList.length];
    const variant = Math.floor(index / baseMapList.length);
    const id = `sector-${level.toString().padStart(2, '0')}`;
    return [id, {
            id,
            name: `${base.name} · ${ROMAN_PHASES[variant]}`,
            playerSpawn: PLAYER_SPAWN,
            enemySpawns: rotateSpawns((index * 5 + variant * 3) % UPPER_CORNER_SPAWNS.length),
            layout: clearReservedCells(carveVariantOpenings(transformLayout(base.layout, variant), level, variant))
        } satisfies MapConfig];
}));
const validateMap = (config: MapConfig): void => {
    const layout = config.layout;
    const toCell = (point: MapPoint): MapPoint => ({
        x: Math.floor(point.x / TILE_SIZE),
        y: Math.floor(point.y / TILE_SIZE)
    });
    if (Math.abs(COLS / ROWS - 2) > 0.1)
        throw new Error('Battlefield aspect ratio must remain close to 2:1');
    if (layout.length !== ROWS || layout.some((line) => line.length !== COLS)) {
        throw new Error('Map ' + config.id + ' must be ' + COLS + 'x' + ROWS);
    }
    for (const corner of [{ x: 1, y: 1 }, { x: COLS - 2, y: 1 }, { x: 1, y: ROWS - 2 }, { x: COLS - 2, y: ROWS - 2 }]) {
        if (layout[corner.y][corner.x] !== '.')
            throw new Error('Map ' + config.id + ' blocks a corner route');
    }
    for (let y = 7; y <= 10; y++) {
        for (let x = 16; x <= 19; x++) {
            if (layout[y][x] !== '.')
                throw new Error('Map ' + config.id + ' blocks the center safe zone');
        }
    }
    const columns = Array.from({ length: COLS }, (_, x) => layout.map((line) => line[x]).join(''));
    const longWallSegments = [...layout, ...columns].reduce((total, line) => total + (line.match(/[BC]{5,}/g)?.length ?? 0), 0);
    if (longWallSegments < 4)
        throw new Error('Map ' + config.id + ' needs more continuous wall structures');
    const destructibleWalls = layout.reduce((total, line) => total + line.split("").filter((cell) => cell === 'C').length, 0);
    if (destructibleWalls < 4)
        throw new Error('Map ' + config.id + ' needs more destructible breach cells');
    if ([...layout, ...columns].some((line) => ((line.match(/[BC]+/g) ?? []).some((wallRun) => wallRun.split("").filter((cell) => cell === 'C').length > 2)))) {
        throw new Error('Map ' + config.id + ' places too many destructible cells in one wall section');
    }
    const connectedEdges = [
        layout[1], layout[ROWS - 2], columns[1], columns[COLS - 2]
    ].filter((edge) => /[BC]/.test(edge)).length;
    if (connectedEdges < 1)
        throw new Error('Map ' + config.id + ' needs a wall connected to a map edge');
    const playerCell = toCell(config.playerSpawn);
    if (layout[playerCell.y]?.[playerCell.x] !== '.')
        throw new Error('Map ' + config.id + ' has an invalid player spawn');
    if (config.enemySpawns.length === 0)
        throw new Error('Map ' + config.id + ' has no enemy spawns');
    for (const spawn of config.enemySpawns) {
        const cell = toCell(spawn);
        if (cell.y > 4 || (cell.x > 7 && cell.x < COLS - 7)) {
            throw new Error('Map ' + config.id + ' has an enemy spawn outside the upper corners');
        }
        if (layout[cell.y]?.[cell.x] !== '.')
            throw new Error('Map ' + config.id + ' has an invalid enemy spawn');
    }
    const walkable: MapPoint[] = [];
    for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
            if (layout[y][x] !== '.')
                continue;
            walkable.push({ x, y });
            const exits = [
                layout[y]?.[x + 1], layout[y]?.[x - 1], layout[y + 1]?.[x], layout[y - 1]?.[x]
            ].filter((cell) => cell === '.').length;
            if (exits < 2)
                throw new Error('Map ' + config.id + ' contains a dead-end road cell at ' + x + ',' + y);
        }
    }
    const start = walkable[0];
    const visited = new Set<string>([start.x + ',' + start.y]);
    const queue = [start];
    while (queue.length) {
        const current = queue.shift()!;
        for (const next of [
            { x: current.x + 1, y: current.y }, { x: current.x - 1, y: current.y },
            { x: current.x, y: current.y + 1 }, { x: current.x, y: current.y - 1 }
        ]) {
            const key = next.x + ',' + next.y;
            if (next.y < 0 || next.y >= ROWS || next.x < 0 || next.x >= COLS || layout[next.y][next.x] !== '.' || visited.has(key))
                continue;
            visited.add(key);
            queue.push(next);
        }
    }
    if (visited.size !== walkable.length)
        throw new Error('Map ' + config.id + ' contains unreachable road cells');
};
Object.values(MAPS).forEach(validateMap);
const uniqueLayouts = new Set(Object.values(MAPS).map((config) => config.layout.join('\n')));
if (uniqueLayouts.size !== Object.keys(MAPS).length)
    throw new Error('Every level must use a distinct battlefield layout');
