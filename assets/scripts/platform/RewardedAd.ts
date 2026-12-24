export type RewardedAdOutcome = 'completed' | 'incomplete' | 'unavailable';

// A fresh ad instance is used for every attempt. Never reward on show() success.
export function showRewardedReviveAd(apiProvider: () => any, adUnitId: string, done: (outcome: RewardedAdOutcome) => void): void {
    const api = apiProvider();
    if (!adUnitId.trim() || !api || typeof api.createRewardedVideoAd !== 'function') { done('unavailable'); return; }
    try {
        if (typeof api.canIUse === 'function' && !api.canIUse('createRewardedVideoAd')) { done('unavailable'); return; }
        const ad = api.createRewardedVideoAd({ adUnitId: adUnitId.trim() });
        if (!ad || typeof ad.onClose !== 'function' || typeof ad.onError !== 'function' || typeof ad.show !== 'function') { done('unavailable'); return; }
        let finished = false;
        const cleanup = () => {
            try { ad.offClose?.(onClose); } catch { /* Optional on older runtimes. */ }
            try { ad.offError?.(onError); } catch { /* Optional on older runtimes. */ }
        };
        const finish = (outcome: RewardedAdOutcome) => { if (finished) return; finished = true; cleanup(); done(outcome); };
        const onClose = (result?: { isEnded?: boolean }) => finish(result?.isEnded === true ? 'completed' : 'incomplete');
        const onError = () => finish('unavailable');
        ad.onClose(onClose);
        ad.onError(onError);
        try { const shown = ad.show(); if (shown && typeof shown.catch === 'function') shown.catch(onError); }
        catch { onError(); }
    } catch { done('unavailable'); }
}
