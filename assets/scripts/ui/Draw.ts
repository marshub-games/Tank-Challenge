import { t } from '../platform/Language';
import { Node, UITransform, Graphics, Color, Label, Layers } from 'cc';
export const color = (hex: number, alpha = 255): Color => new Color(hex >> 16 & 255, hex >> 8 & 255, hex & 255, alpha);
export function node(parent: Node, name: string, x = 0, y = 0, w = 0, h = 0): Node {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D;
    parent.addChild(n);
    n.setPosition(x, -y);
    n.addComponent(UITransform).setContentSize(w, h);
    return n;
}
export function rect(g: Graphics, x: number, y: number, w: number, h: number, hex: number, alpha = 255, r = 0): void { g.fillColor = color(hex, alpha); if (r)
    g.roundRect(x, -y - h, w, h, r);
else
    g.rect(x, -y - h, w, h); g.fill(); }
export function circle(g: Graphics, x: number, y: number, r: number, hex: number, alpha = 255): void { g.fillColor = color(hex, alpha); g.circle(x, -y, r); g.fill(); }
export function line(g: Graphics, x: number, y: number, bx: number, by: number, hex: number, width = 1, alpha = 255): void { g.strokeColor = color(hex, alpha); g.lineWidth = width; g.moveTo(x, -y); g.lineTo(bx, -by); g.stroke(); }
export function ring(g: Graphics, x: number, y: number, r: number, hex: number, width = 2, alpha = 255): void { g.strokeColor = color(hex, alpha); g.lineWidth = width; g.circle(x, -y, r); g.stroke(); }
export function panel(parent: Node, x: number, y: number, w: number, h: number, fill = 0x17231e, border = 0x3b4c40): Node { const n = node(parent, 'Panel', x, y, w, h); const g = n.addComponent(Graphics); rect(g, -w / 2, -h / 2, w, h, fill, 255, 8); g.strokeColor = color(border); g.lineWidth = 1; g.roundRect(-w / 2, -h / 2, w, h, 8); g.stroke(); return n; }
export function text(parent: Node, value: string, x: number, y: number, size = 20, hex = 0xdde4d5, width = 800): Label { const n = node(parent, 'Text', x, y, width, size * 1.5); const l = n.addComponent(Label); l.string = t(value); l.fontSize = size; l.lineHeight = size * 1.35; l.color = color(hex); l.fontFamily = 'Arial'; l.enableWrapText = false; l.overflow = Label.Overflow.SHRINK; return l; }
export function drawTank(g: Graphics, body = 0x789270, accent = 0xc8d5a0): void {
    rect(g, -22, -24, 12, 48, 0x111713, 255, 4);
    rect(g, 10, -24, 12, 48, 0x111713, 255, 4);
    for (let y = -20; y <= 20; y += 8) {
        line(g, -20, y, -12, y, 0x607065, 2);
        line(g, 12, y, 20, y, 0x607065, 2);
    }
    rect(g, -14, -22, 28, 44, body, 255, 6);
    rect(g, -3.5, -35, 7, 35, 0x28372b, 255, 2);
    rect(g, -2, -35, 4, 8, accent);
    circle(g, 0, 0, 11, accent);
    circle(g, 0, 0, 6, 0x26332b);
    rect(g, -9, 16, 18, 3, accent);
}
