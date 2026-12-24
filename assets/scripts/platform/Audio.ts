import { Node, AudioClip, AudioSource, resources } from 'cc';
import { storage } from './Storage';
export class AudioDirector {
    private music: AudioSource;
    private sfx: AudioSource;
    private clips = new Map<string, AudioClip>();
    private pending = new Set<string>();
    private last = new Map<string, number>();
    private desired = '';
    private unlocked = false;
    muted = storage.getItem('iron-vector-muted') === '1';
    private disposed = false;
    constructor(node: Node) { this.music = node.addComponent(AudioSource); this.sfx = node.addComponent(AudioSource); this.music.loop = true; this.music.volume = 0.22; }
    unlock(): void { if (this.unlocked)
        return; this.unlocked = true; this.playMusic(this.desired || 'music-menu'); }
    playMusic(name: string): void { this.desired = name; if (!this.unlocked || this.muted || this.disposed)
        return; if (this.music.clip === this.clips.get(name) && this.music.playing)
        return; this.load(name, clip => { if (this.disposed || this.muted || this.desired !== name)
        return; this.music.stop(); this.music.clip = clip; this.music.play(); }); }
    play(name: string, now = Date.now()): void { if (!this.unlocked || this.muted || this.disposed || now - (this.last.get(name) ?? -Infinity) < 60)
        return; this.last.set(name, now); this.load(name, clip => { if (!this.disposed && !this.muted)
        this.sfx.playOneShot(clip, 0.45); }); }
    private load(name: string, done: (clip: AudioClip) => void): void { const cached = this.clips.get(name); if (cached) {
        done(cached);
        return;
    } if (this.pending.has(name))
        return; this.pending.add(name); resources.load('audio/' + name, AudioClip, (error, clip) => { this.pending.delete(name); if (this.disposed)
        return; if (error) {
        console.warn('Audio unavailable:', name, error.message);
        return;
    } this.clips.set(name, clip); done(clip); }); }
    pause(): void { this.music.pause(); }
    resume(): void { if (!this.muted && this.unlocked)
        this.playMusic(this.desired); }
    toggle(): boolean {
        this.muted = !this.muted;
        storage.setItem('iron-vector-muted', this.muted ? '1' : '0');
        if (this.muted) { this.music.stop(); this.sfx.stop(); }
        else this.resume();
        return this.muted;
    }
    destroy(): void { this.disposed = true; this.music.stop(); this.sfx.stop(); }
}
