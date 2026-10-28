import { claimRevisitReward, getGarageState, RevisitMission, REVISIT_REWARD_COINS } from '../data/garage';

type Completion = (message?: string) => void;
type TikTokApi = Record<string, any>;
const methods = {
    sidebar: { start: 'startEntranceMission', reward: 'getEntranceMissionReward' },
    shortcut: { start: 'addShortcut', reward: 'getShortcutMissionReward' }
} as const;

// Each mission is granted at most once in the same persisted garage record as the coins.
export class RevisitRewards {
    private checking = new Set<RevisitMission>();
    private loginState: 'idle' | 'pending' | 'ready' = 'idle';
    private loginWaiters: Array<(ready: boolean) => void> = [];
    private disposed = false;
    constructor(private readonly api: () => TikTokApi | undefined, private readonly changed: Completion) {}
    supported(mission: RevisitMission): boolean {
        const api = this.api(), pair = methods[mission];
        if (!api || typeof api.canIUse !== 'function') return false;
        try { return !!api.canIUse(pair.start) && !!api.canIUse(pair.reward) && typeof api[pair.start] === 'function' && typeof api[pair.reward] === 'function'; }
        catch { return false; }
    }
    claimed(mission: RevisitMission): boolean { return getGarageState().revisitRewards[mission]; }
    refresh(reportUnavailable = false, only?: RevisitMission): void {
        const outstanding = (['sidebar', 'shortcut'] as const).filter(m => (!only || m === only) && this.supported(m) && !this.claimed(m));
        if (!outstanding.length) return;
        this.login(ready => {
            if (!ready || this.disposed) { if (reportUnavailable && !this.disposed) this.changed('Unable to check rewards. Please try again.'); return; }
            for (const mission of outstanding) this.check(mission, reportUnavailable);
        });
    }
    start(mission: RevisitMission): void {
        if (!this.supported(mission)) { this.changed('This feature is unavailable on this device.'); return; }
        try {
            this.api()![methods[mission].start]({
                success: () => { if (!this.disposed && mission === 'shortcut') this.refresh(true, mission); },
                fail: () => { if (!this.disposed) this.changed('Could not open the TikTok guide. Please try again.'); }
            });
        } catch { this.changed('Could not open the TikTok guide. Please try again.'); }
    }
    dispose(): void { this.disposed = true; this.loginWaiters = []; }
    private login(done: (ready: boolean) => void): void {
        if (this.loginState === 'ready') { done(true); return; }
        this.loginWaiters.push(done);
        if (this.loginState === 'pending') return;
        const api = this.api();
        // Older adapters may omit login; let the mission API report availability.
        if (typeof api?.login !== 'function') { this.finishLogin(false); return; }
        this.loginState = 'pending';
        let finished = false;
        const finish = (ready: boolean) => {
            if (finished) return;
            finished = true; clearTimeout(timer); this.finishLogin(ready);
        };
        const timer = setTimeout(() => finish(false), 12000);
        try { api.login({ success: (result: any) => finish(!!result?.code), fail: () => finish(false) }); }
        catch { finish(false); }
    }
    private finishLogin(ready: boolean): void {
        this.loginState = ready ? 'ready' : 'idle';
        const waiters = this.loginWaiters.splice(0);
        if (!this.disposed) for (const done of waiters) done(ready);
    }
    private check(mission: RevisitMission, reportUnavailable: boolean): void {
        if (this.checking.has(mission) || this.claimed(mission) || !this.supported(mission)) return;
        this.checking.add(mission);
        let finished = false;
        const finish = (result?: any, failed = false) => {
            if (finished) return;
            finished = true; clearTimeout(timer); this.checking.delete(mission);
            if (this.disposed) return;
            if (result?.canReceiveReward === true && claimRevisitReward(mission))
                this.changed(`+${REVISIT_REWARD_COINS} COINS  /  ${mission === 'sidebar' ? 'PROFILE REWARD' : 'HOME SCREEN REWARD'}`);
            else if (reportUnavailable) this.changed(failed ? 'Unable to check rewards. Please try again.' : 'Reward not ready yet. Complete the steps and return.');
        };
        const timer = setTimeout(() => finish(undefined, true), 12000);
        try { this.api()![methods[mission].reward]({ success: (result: any) => finish(result), fail: () => finish(undefined, true) }); }
        catch { finish(undefined, true); }
    }
}
