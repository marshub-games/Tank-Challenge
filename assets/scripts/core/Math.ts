export const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));
export const between = (min: number, max: number): number => min + Math.random() * (max - min);
export const linear = (a: number, b: number, t: number): number => a + (b - a) * t;
export const randomItem = <T>(items: T[]): T => items[Math.floor(Math.random() * items.length)];
export function distance(a: {
    x: number;
    y: number;
}, b: {
    x: number;
    y: number;
}): number;
export function distance(x: number, y: number, bx: number, by: number): number;
export function distance(a: any, b: any, c?: number, d?: number): number { return typeof a === 'number' ? Math.hypot(a - c!, b - d!) : Math.hypot(a.x - b.x, a.y - b.y); }
export const wrapAngle = (a: number): number => ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
export const rotateTo = (a: number, b: number, step: number): number => a + clamp(wrapAngle(b - a), -step, step);
export class Vec {
    constructor(public x = 0, public y = 0) { }
    set(x: number, y: number): this { this.x = x; this.y = y; return this; }
    copy(v: {
        x: number;
        y: number;
    }): this { return this.set(v.x, v.y); }
    clone(): Vec { return new Vec(this.x, this.y); }
    lengthSq(): number { return this.x * this.x + this.y * this.y; }
    length(): number { return Math.hypot(this.x, this.y); }
    normalize(): this { const n = this.length(); return n ? this.scale(1 / n) : this; }
    scale(v: number): this { this.x *= v; this.y *= v; return this; }
    negate(): this { return this.scale(-1); }
    dot(v: Vec): number { return this.x * v.x + this.y * v.y; }
    angle(): number { return Math.atan2(this.y, this.x); }
    rotate(a: number): this { const x = this.x; this.x = x * Math.cos(a) - this.y * Math.sin(a); this.y = x * Math.sin(a) + this.y * Math.cos(a); return this; }
}
