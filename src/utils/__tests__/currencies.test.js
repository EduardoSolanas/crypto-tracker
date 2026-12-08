import { getCurrencyOptions } from '../currencies';

describe('getCurrencyOptions', () => {
    it('puts GBP and other common currencies at the top of the selector', () => {
        const options = getCurrencyOptions('en');

        expect(options.slice(0, 6).map((option) => option.code)).toEqual([
            'EUR',
            'USD',
            'GBP',
            'CHF',
            'CAD',
            'AUD',
        ]);
    });

    it('keeps the full currency list available after the common currencies', () => {
        const options = getCurrencyOptions('en');
        const codes = options.map((option) => option.code);

        expect(codes).toContain('GBP');
        expect(codes).toContain('JPY');
        expect(codes).toContain('BRL');
        expect(codes).toContain('INR');
        expect(codes.length).toBeGreaterThan(150);
        expect(new Set(codes).size).toBe(codes.length);
    });

    it('uses localized display names when Intl supports them', () => {
        const options = getCurrencyOptions('de');
        const gbp = options.find((option) => option.code === 'GBP');

        expect(gbp?.name).toBeTruthy();
        expect(gbp?.code).toBe('GBP');
    });
});
