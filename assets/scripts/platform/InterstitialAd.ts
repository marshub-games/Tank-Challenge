import { INTERSTITIAL_AD_UNIT_ID } from './AdConfig';

export class InterstitialAd {
    private release?: () => void;
    get busy(): boolean { return !!this.release; }
    dispose(): void { this.release?.(); }

    show(host: any = globalThis): void {
        if (this.busy) return;
        const api = host.TTMinis?.game ?? host.tt;
        if (typeof api?.createInterstitialAd !== 'function') return;
        let ad: any;
        const finish = () => {
            if (this.release !== finish) return;
            this.release = undefined;
            try { ad?.offClose?.(finish); } catch { /* Optional SDK methods. */ }
            try { ad?.offError?.(finish); } catch { /* Optional SDK methods. */ }
            try { ad?.destroy?.(); } catch { /* Already released. */ }
        };
        this.release = finish;
        try {
            ad = api.createInterstitialAd({ adUnitId: INTERSTITIAL_AD_UNIT_ID });
            ad.onClose(finish);
            ad.onError(finish);
            ad.show()?.catch?.(finish);
        } catch { finish(); }
    }
}
