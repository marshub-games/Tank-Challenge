import { storage } from './Storage';
import { translations } from './Translations';

export const choices = ['auto', 'en', 'id', 'pt'] as const;
type Choice = typeof choices[number];
type Language = Exclude<Choice, 'auto'>;
const key = 'iron-vector-language';
export let preference: Choice = 'auto';
let current: Language = 'en';

export function detectLanguage(locale?: string): Language {
    const code = locale?.trim().toLowerCase().split(/[-_]/)[0];
    return code === 'id' || code === 'in' ? 'id' : code === 'pt' ? 'pt' : 'en';
}

export function loadLanguage(api: any, fallback?: string, choice?: Choice): void {
    if (choice) storage.setItem(key, choice);
    const saved = storage.getItem(key);
    preference = choices.find(option => option === saved) ?? 'auto';
    if (preference !== 'auto') { current = preference; return; }
    let locale: string | undefined;
    try { locale = api?.getSystemInfoSync?.()?.language; } catch { /* Use browser or engine locale. */ }
    current = detectLanguage(typeof locale === 'string' && locale.trim() ? locale : fallback);
}

export function t(value: string): string {
    if (current === 'en') return value;
    const index = current === 'id' ? 0 : 1;
    if (value.startsWith('+') && value.includes(' COINS  /  ')) {
        const [amount, mission] = value.split(' COINS  /  ');
        return `${amount} ${t('COINS')}  /  ${t(mission)}`;
    }
    return translations[value]?.[index] ?? value;
}

export function levelTitle(name: string): string {
    return name.split(' / ').map(t).join(' / ');
}

export function perkText(perk: string): string {
    return perk.replace(/[A-Za-z]+(?: [A-Za-z]+)*/g, t);
}
