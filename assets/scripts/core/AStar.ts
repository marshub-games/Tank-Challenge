import { Vec, clamp, between, randomItem, distance as measureDistance, linear, rotateTo, wrapAngle } from './Math';
import { PointLike, TILE_SIZE } from '../config';
interface SearchNode extends PointLike {
    g: number;
    h: number;
    parent?: SearchNode;
}
export class AStar {
    readonly rows: number;
    readonly cols: number;
    private readonly walkableCells: PointLike[] = [];
    private readonly componentByCell = new Map<string, number>();
    private readonly componentCells = new Map<number, PointLike[]>();
    private readonly layout: string[];
    constructor(layout: string[]) {
        this.layout = [...layout];
        this.rows = layout.length;
        this.cols = layout[0].length;
        this.buildComponents();
    }
    isWalkable(col: number, row: number): boolean {
        return row >= 0 && row < this.rows && col >= 0 && col < this.cols && this.layout[row][col] === '.';
    }
    worldToGrid(x: number, y: number): PointLike {
        return {
            x: clamp(Math.floor(x / TILE_SIZE), 0, this.cols - 1),
            y: clamp(Math.floor(y / TILE_SIZE), 0, this.rows - 1)
        };
    }
    gridToWorld(col: number, row: number): PointLike {
        return { x: col * TILE_SIZE + TILE_SIZE / 2, y: row * TILE_SIZE + TILE_SIZE / 2 };
    }
    findPath(startWorld: PointLike, endWorld: PointLike): PointLike[] {
        const start = this.worldToGrid(startWorld.x, startWorld.y);
        const end = this.worldToGrid(endWorld.x, endWorld.y);
        if (!this.isWalkable(end.x, end.y))
            return [];
        const open: SearchNode[] = [{ ...start, g: 0, h: this.heuristic(start, end) }];
        const bestCost = new Map<string, number>([[this.key(start.x, start.y), 0]]);
        const closed = new Set<string>();
        while (open.length > 0) {
            open.sort((a, b) => (a.g + a.h) - (b.g + b.h));
            const current = open.shift()!;
            const currentKey = this.key(current.x, current.y);
            if (closed.has(currentKey))
                continue;
            closed.add(currentKey);
            if (current.x === end.x && current.y === end.y) {
                return this.reconstruct(current).slice(1).map((cell) => this.gridToWorld(cell.x, cell.y));
            }
            for (const next of this.neighbors(current)) {
                const key = this.key(next.x, next.y);
                if (closed.has(key))
                    continue;
                const nextCost = current.g + 1;
                if (nextCost >= (bestCost.get(key) ?? Infinity))
                    continue;
                bestCost.set(key, nextCost);
                open.push({ ...next, g: nextCost, h: this.heuristic(next, end), parent: current });
            }
        }
        return [];
    }
    hasLineOfSight(from: PointLike, to: PointLike): boolean {
        const distance = measureDistance(from.x, from.y, to.x, to.y);
        const steps = Math.max(1, Math.ceil(distance / 14));
        for (let i = 1; i < steps; i++) {
            const t = i / steps;
            const cell = this.worldToGrid(linear(from.x, to.x, t), linear(from.y, to.y, t));
            if (!this.isWalkable(cell.x, cell.y))
                return false;
        }
        return true;
    }
    randomWalkable(origin?: PointLike): PointLike {
        const originCell = origin ? this.worldToGrid(origin.x, origin.y) : undefined;
        const component = originCell ? this.componentByCell.get(this.key(originCell.x, originCell.y)) : undefined;
        const cells = component === undefined ? this.walkableCells : this.componentCells.get(component) ?? this.walkableCells;
        const cell = randomItem(cells);
        return this.gridToWorld(cell.x, cell.y);
    }
    randomWalkableNear(origin: PointLike, radiusInCells: number): PointLike {
        const originCell = this.worldToGrid(origin.x, origin.y);
        const component = this.componentByCell.get(this.key(originCell.x, originCell.y));
        const componentCells = component === undefined ? this.walkableCells : this.componentCells.get(component) ?? this.walkableCells;
        const nearbyCells = componentCells.filter((cell) => (Math.abs(cell.x - originCell.x) + Math.abs(cell.y - originCell.y) <= radiusInCells));
        const cell = randomItem(nearbyCells.length > 0 ? nearbyCells : [originCell]);
        return this.gridToWorld(cell.x, cell.y);
    }
    nearestWalkable(origin: PointLike): PointLike {
        const cell = this.worldToGrid(origin.x, origin.y);
        let nearest = this.walkableCells[0];
        let bestDistance = Infinity;
        for (const candidate of this.walkableCells) {
            const distance = Math.abs(candidate.x - cell.x) + Math.abs(candidate.y - cell.y);
            if (distance < bestDistance) {
                bestDistance = distance;
                nearest = candidate;
            }
        }
        return this.gridToWorld(nearest.x, nearest.y);
    }
    isReachable(from: PointLike, to: PointLike): boolean {
        const start = this.worldToGrid(from.x, from.y);
        const end = this.worldToGrid(to.x, to.y);
        const startComponent = this.componentByCell.get(this.key(start.x, start.y));
        return startComponent !== undefined && startComponent === this.componentByCell.get(this.key(end.x, end.y));
    }
    openCell(col: number, row: number): void {
        if (row <= 0 || row >= this.rows - 1 || col <= 0 || col >= this.cols - 1 || this.isWalkable(col, row))
            return;
        const line = this.layout[row].split('');
        line[col] = '.';
        this.layout[row] = line.join('');
        this.buildComponents();
    }
    private neighbors(node: PointLike): PointLike[] {
        return [
            { x: node.x + 1, y: node.y },
            { x: node.x - 1, y: node.y },
            { x: node.x, y: node.y + 1 },
            { x: node.x, y: node.y - 1 }
        ].filter((cell) => this.isWalkable(cell.x, cell.y));
    }
    private buildComponents(): void {
        this.walkableCells.length = 0;
        this.componentByCell.clear();
        this.componentCells.clear();
        let component = 0;
        for (let row = 0; row < this.rows; row++) {
            for (let col = 0; col < this.cols; col++) {
                if (!this.isWalkable(col, row))
                    continue;
                const cell = { x: col, y: row };
                this.walkableCells.push(cell);
                const startKey = this.key(col, row);
                if (this.componentByCell.has(startKey))
                    continue;
                const cells: PointLike[] = [];
                const queue: PointLike[] = [cell];
                this.componentByCell.set(startKey, component);
                while (queue.length > 0) {
                    const current = queue.shift()!;
                    cells.push(current);
                    for (const neighbor of this.neighbors(current)) {
                        const neighborKey = this.key(neighbor.x, neighbor.y);
                        if (this.componentByCell.has(neighborKey))
                            continue;
                        this.componentByCell.set(neighborKey, component);
                        queue.push(neighbor);
                    }
                }
                this.componentCells.set(component, cells);
                component++;
            }
        }
    }
    private reconstruct(node: SearchNode): PointLike[] {
        const path: PointLike[] = [];
        let cursor: SearchNode | undefined = node;
        while (cursor) {
            path.unshift({ x: cursor.x, y: cursor.y });
            cursor = cursor.parent;
        }
        return path;
    }
    private heuristic(a: PointLike, b: PointLike): number {
        return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    }
    private key(x: number, y: number): string {
        return `${x},${y}`;
    }
}
