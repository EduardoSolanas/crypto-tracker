import currencyCodes from 'currency-codes';

const COMMON_CURRENCY_CODES = [
    'EUR',
    'USD',
    'GBP',
    'CHF',
    'CAD',
    'AUD',
    'JPY',
    'CNY',
    'HKD',
    'SGD',
    'NZD',
    'SEK',
    'NOK',
    'DKK',
    'PLN',
    'CZK',
    'HUF',
    'RON',
    'BGN',
    'TRY',
    'BRL',
    'MXN',
    'ARS',
    'CLP',
    'COP',
    'PEN',
    'ZAR',
    'AED',
    'SAR',
    'ILS',
    'INR',
    'PKR',
    'THB',
    'VND',
    'IDR',
    'MYR',
    'PHP',
    'KRW',
    'TWD',
];

const COMMON_CURRENCY_RANK = new Map(
    COMMON_CURRENCY_CODES.map((code, index) => [code, index])
);

function buildDisplayName(code, locale) {
    const fallback = currencyCodes.code(code)?.currency || code;

    if (typeof Intl.DisplayNames !== 'function') {
        return fallback;
    }

    try {
        const names = new Intl.DisplayNames([locale || 'en'], { type: 'currency' });
        return names.of(code) || fallback;
    } catch (_e) {
        return fallback;
    }
}

export function getCurrencyOptions(locale) {
    return currencyCodes
        .codes()
        .map((code) => ({
            code,
            name: buildDisplayName(code, locale),
        }))
        .sort((a, b) => {
            const aRank = COMMON_CURRENCY_RANK.get(a.code) ?? Number.MAX_SAFE_INTEGER;
            const bRank = COMMON_CURRENCY_RANK.get(b.code) ?? Number.MAX_SAFE_INTEGER;
            if (aRank !== bRank) return aRank - bRank;

            const nameCompare = a.name.localeCompare(b.name);
            if (nameCompare !== 0) return nameCompare;
            return a.code.localeCompare(b.code);
        });
}
