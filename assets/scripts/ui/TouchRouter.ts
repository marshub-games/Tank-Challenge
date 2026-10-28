import { clamp, Vec } from '../core/Math';
export interface Point {
    x: number;
    y: number;
}
export interface Target {
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    radius?: number;
    hold?: boolean;
    enabled?: boolean;
    onClick: () => void;
}
type Capture = {
    target: Target;
    start: Point;
    last: Point;
};
export class TouchRouter {
    readonly movement = new Vec();
    readonly thumb = new Vec();
    readonly origin = new Vec(150, 500);
    readonly pressed = new Set<string>();
    targets: Target[] = [];
    joystickId: number | undefined;
    private captures = new Map<number, Capture>();
    joystickEnabled = false;
    zone = { left: 32, top: 290, right: 530, bottom: 620 };
    private radius = 70;
    private deadzone = 0.12;
    setTargets(targets: Target[]): void { this.reset(); this.targets = targets; }
    contains(t: Target, p: Point): boolean { return t.radius !== undefined ? Math.hypot(p.x - t.x, p.y - t.y) <= t.radius : Math.abs(p.x - t.x) <= t.width / 2 && Math.abs(p.y - t.y) <= t.height / 2; }
    down(id: number, p: Point): void {
        if (this.captures.has(id) || this.joystickId === id)
            return;
        const target = [...this.targets].reverse().find(t => t.enabled !== false && this.contains(t, p));
        if (target) {
            if (Array.from(this.captures.values()).some(c => c.target.id === target.id))
                return;
            this.captures.set(id, { target, start: { ...p }, last: { ...p } });
            this.pressed.add(target.id);
            if (target.hold)
                target.onClick();
            return;
        }
        const z = this.zone;
        if (!this.joystickEnabled || this.joystickId !== undefined || p.x < z.left || p.x > z.right || p.y < z.top || p.y > z.bottom)
            return;
        this.joystickId = id;
        this.origin.set(p.x, p.y);
        this.move(id, p);
    }
    move(id: number, p: Point): void {
        if (id === this.joystickId) {
            const delta = new Vec(p.x - this.origin.x, p.y - this.origin.y);
            const length = delta.length();
            if (length > this.radius)
                delta.scale(this.radius / length);
            this.thumb.copy(delta);
            const strength = clamp((Math.min(length / this.radius, 1) - this.deadzone) / (1 - this.deadzone), 0, 1);
            this.movement.copy(delta).normalize().scale(strength);
            return;
        }
        const c = this.captures.get(id);
        if (c) {
            c.last = { ...p };
            if (this.contains(c.target, p))
                this.pressed.add(c.target.id);
            else
                this.pressed.delete(c.target.id);
        }
    }
    up(id: number, p: Point, cancelled = false): void {
        if (id === this.joystickId) {
            this.joystickId = undefined;
            this.movement.set(0, 0);
            this.thumb.set(0, 0);
            return;
        }
        const c = this.captures.get(id);
        if (!c)
            return;
        this.captures.delete(id);
        this.pressed.delete(c.target.id);
        if (!cancelled && !c.target.hold && this.contains(c.target, p) && Math.hypot(p.x - c.start.x, p.y - c.start.y) <= 20)
            c.target.onClick();
    }
    reset(): void { this.joystickId = undefined; this.movement.set(0, 0); this.thumb.set(0, 0); this.captures.clear(); this.pressed.clear(); }
}
