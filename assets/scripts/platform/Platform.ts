import { sys, view } from 'cc';
export function miniGame(): any { const g = globalThis as any; return g.TTMinis?.game ?? g.tt ?? g.wx; }
export function safeInsets(width: number, height: number, rotated = false): {
    left: number;
    right: number;
    top: number;
    bottom: number;
} {
    const api = miniGame();
    let info: any;
    try {
        info = api?.getWindowInfo?.() ?? api?.getSystemInfoSync?.();
    }
    catch { /* Browser preview uses Cocos screen information. */ }
    if (info?.safeArea) {
        const a = info.safeArea;
        const w = info.windowWidth ?? info.screenWidth, h = info.windowHeight ?? info.screenHeight;
        if (w > 0 && h > 0 && [a.left, a.right, a.top, a.bottom].every(Number.isFinite)) {
            if (rotated && h > w)
                return { left: Math.max(20, (h - a.bottom) / h * width), right: Math.max(20, a.top / h * width), top: Math.max(8, a.left / w * height), bottom: Math.max(14, (w - a.right) / w * height) };
            if (!rotated || w >= h)
                return { left: Math.max(20, a.left / w * width), right: Math.max(20, (w - a.right) / w * width), top: Math.max(8, a.top / h * height), bottom: Math.max(14, (h - a.bottom) / h * height) };
        }
    }
    const safe = sys.getSafeAreaRect();
    const visible = view.getVisibleSize();
    if (rotated)
        return { left: Math.max(20, safe.y), right: Math.max(20, visible.height - safe.y - safe.height), top: Math.max(8, safe.x), bottom: Math.max(14, visible.width - safe.x - safe.width) };
    return { left: Math.max(20, safe.x), right: Math.max(20, visible.width - safe.x - safe.width), top: Math.max(8, visible.height - safe.y - safe.height), bottom: Math.max(14, safe.y) };
}
export function launchLevel(): number | undefined { try {
    const q = miniGame()?.getLaunchOptionsSync?.()?.query;
    const n = Number(q?.level);
    return Number.isInteger(n) && n >= 1 && n <= 50 ? n : undefined;
}
catch {
    return undefined;
} }

// A clockwise portrait scene rendered on a landscape surface maps its top to
// the physical right edge. Rotate the safe-area margins along with the scene.
export function portraitSafeInsetsOnLandscape(width: number, height: number): { left: number; right: number; top: number; bottom: number } {
    try {
        const api = miniGame(), info = api?.getWindowInfo?.() ?? api?.getSystemInfoSync?.();
        const a = info?.safeArea, w = info?.windowWidth ?? info?.screenWidth, h = info?.windowHeight ?? info?.screenHeight;
        if (a && w > h && h > 0 && [a.left, a.right, a.top, a.bottom].every(Number.isFinite))
            return { left: Math.max(20, a.top / h * width), right: Math.max(20, (h - a.bottom) / h * width), top: Math.max(8, (w - a.right) / w * height), bottom: Math.max(14, a.left / w * height) };
    } catch { /* Use the Cocos safe-area rectangle below. */ }
    const safe = sys.getSafeAreaRect(), visible = view.getVisibleSize();
    return { left: Math.max(20, visible.height - safe.y - safe.height), right: Math.max(20, safe.y), top: Math.max(8, visible.width - safe.x - safe.width), bottom: Math.max(14, safe.x) };
}
