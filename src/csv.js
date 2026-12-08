import { resolveTransactionPricing } from './utils/transactionPricing';

const parseCSVLine = (text, delimiter = ',') => {
    const result = [];
    let cell = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        if (char === '"') inQuotes = !inQuotes;
        else if (char === delimiter && !inQuotes) {
            result.push(cell.trim());
            cell = '';
        } else {
            cell += char;
        }
    }
    result.push(cell.trim());
    return result;
};

export const extractSymbol = (currencyStr) => {
    if (!currencyStr) return null;
    const str = currencyStr.trim();
    const match = str.match(/\((.*?)\)/);
    let sym = '';
    if (match) {
        const contentInParens = match[1];
        const contentOutside = str.split('(')[0].trim();
        sym = (contentOutside.length > 0 && contentOutside.length <= 5)
            ? contentOutside
            : contentInParens;
    } else {
        sym = str.split(' ')[0];
    }
    return sym.replace(/[*#@!]/g, '').trim().toUpperCase();
};

function parseDateToUtcIso(dateRaw) {
    const raw = String(dateRaw || '').trim();
    if (!raw) return null;

    const dateOnly = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (dateOnly) {
        const year = Number(dateOnly[1]);
        const month = Number(dateOnly[2]);
        const day = Number(dateOnly[3]);
        return toValidatedUtcIso(year, month, day, 0, 0, 0);
    }

    const naiveDateTime = raw.match(
        /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/
    );
    if (naiveDateTime) {
        const year = Number(naiveDateTime[1]);
        const month = Number(naiveDateTime[2]);
        const day = Number(naiveDateTime[3]);
        const hour = Number(naiveDateTime[4]);
        const minute = Number(naiveDateTime[5]);
        const second = Number(naiveDateTime[6] || 0);
        return toValidatedUtcIso(year, month, day, hour, minute, second);
    }

    const datePrefix = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (datePrefix && !isValidCalendarDate(
        Number(datePrefix[1]),
        Number(datePrefix[2]),
        Number(datePrefix[3])
    )) {
        return null;
    }

    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
        return parsed.toISOString();
    }

    return null;
}

function toValidatedUtcIso(year, month, day, hour, minute, second) {
    if (
        !Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day) ||
        !Number.isInteger(hour) || !Number.isInteger(minute) || !Number.isInteger(second)
    ) {
        return null;
    }

    if (!isValidCalendarDate(year, month, day)) return null;
    const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
    if (
        date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day || date.getUTCHours() !== hour ||
        date.getUTCMinutes() !== minute || date.getUTCSeconds() !== second
    ) {
        return null;
    }
    return date.toISOString();
}

function isValidCalendarDate(year, month, day) {
    if (month < 1 || month > 12 || day < 1 || day > 31) return false;
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function parsePositiveFiniteNumber(raw) {
    const text = String(raw ?? '').trim();
    if (!/^(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return null;
    const value = Number(text);
    return Number.isFinite(value) && value > 0 ? value : null;
}

function parseNumericCell(raw) {
    const text = String(raw ?? '').trim();
    if (!text) return NaN;

    // Accept common spreadsheet values such as "€1,234.50" while still
    // rejecting missing or non-numeric cells.
    const normalized = text
        .replace(/[,\s]/g, '')
        .replace(/^[^\d+\-.]*/, '')
        .replace(/[^\d.]*$/, '');
    const value = Number(normalized);
    return Number.isFinite(value) ? value : NaN;
}

const SKIP_REASONS = {
    EMPTY: 'empty_row',
    MISSING_REQUIRED: 'missing_required_fields',
    INVALID_AMOUNT: 'invalid_amount',
    INVALID_DATE: 'invalid_date',
    INVALID_SYMBOL: 'invalid_symbol',
};

export function parseDeltaCsvWithReport(csvText) {
    const report = {
        imported: 0,
        skipped: 0,
        reasons: {
            [SKIP_REASONS.EMPTY]: 0,
            [SKIP_REASONS.MISSING_REQUIRED]: 0,
            [SKIP_REASONS.INVALID_AMOUNT]: 0,
            [SKIP_REASONS.INVALID_DATE]: 0,
            [SKIP_REASONS.INVALID_SYMBOL]: 0,
        },
    };

    // Remove BOM if present
    if (csvText.charCodeAt(0) === 0xFEFF) {
        csvText = csvText.slice(1);
    }
    
    // Normalize line endings
    csvText = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    
    // Detect delimiter (comma or tab)
    const firstLine = csvText.split('\n')[0];
    const delimiter = firstLine.includes('\t') ? '\t' : ',';
    
    const lines = csvText.split('\n');
    
    // Try to find header row - look for common column names
    // Skip first row if it looks like column labels (A, B, C, etc.)
    let startRow = 0;
    if (lines[0] && (lines[0].match(/^[A-Z]\t[A-Z]\t/) || lines[0].match(/^[A-Z],[A-Z],/))) {
        startRow = 1; // Skip Excel column header row
    }
    
    const headerIndex = lines.findIndex((line, idx) => {
        if (idx < startRow) return false;
        const lower = line.toLowerCase();
        return lower.includes('base amount') || 
               lower.includes('amount') && lower.includes('date') ||
               lower.includes('way') && lower.includes('currency');
    });
    
    if (headerIndex === -1) {
        // Show first few lines to help debug
        const preview = lines.slice(0, 5).join('\n');
        throw new Error(`Invalid CSV format. Could not find header row.\n\nFile preview:\n${preview}`);
    }

    const headers = parseCSVLine(lines[headerIndex].toLowerCase(), delimiter);
    const getIdx = (t) => headers.findIndex((h) => h.includes(t));
    const findIdx = (...names) => {
        for (const name of names) {
            const index = headers.findIndex((h) => h === name || h.includes(name));
            if (index >= 0) return index;
        }
        return -1;
    };

    // More flexible column matching. Some exports provide a unit price
    // instead of a quote total, so accept both representations.
    const idx = {
        baseAmount: headers.findIndex((h) => h.includes('base amount') || h === 'amount'),
        currency: headers.findIndex((h) =>
            h.includes('base currency') ||
            h.includes('base currency (name)') ||
            h.includes('currency (name)') ||
            (h.includes('currency') && !h.includes('quote') && !h.includes('fee'))
        ),
        way: getIdx('way') >= 0 ? getIdx('way') : getIdx('type'),
        date: getIdx('date'),
        quoteAmount: findIdx('quote amount', 'total paid', 'amount paid', 'total cost', 'cost incl', 'total'),
        unitPrice: findIdx('price per coin', 'unit price', 'price'),
        quoteCurrency: findIdx('quote currency', 'quote currency (name)'),
    };
    
    // Validate required fields
    if (idx.baseAmount === -1 || idx.currency === -1 || idx.way === -1 || idx.date === -1) {
        const found = headers.join(', ');
        const missing = [];
        if (idx.baseAmount === -1) missing.push('base amount');
        if (idx.currency === -1) missing.push('base currency');
        if (idx.way === -1) missing.push('way/type');
        if (idx.date === -1) missing.push('date');
        throw new Error(`Missing required columns: ${missing.join(', ')}\n\nFound columns: ${found}`);
    }

    const txns = [];

    for (let i = headerIndex + 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) {
            report.skipped += 1;
            report.reasons[SKIP_REASONS.EMPTY] += 1;
            continue;
        }

        const cols = parseCSVLine(line, delimiter);

        const rawAmount = cols[idx.baseAmount];
        const rawCurrency = cols[idx.currency];
        const way = cols[idx.way]?.toUpperCase();
        const dateRaw = cols[idx.date];

        if (!rawAmount || !rawCurrency || !way || !dateRaw) {
            report.skipped += 1;
            report.reasons[SKIP_REASONS.MISSING_REQUIRED] += 1;
            continue;
        }

        const numericAmount = Number(rawAmount);
        if (Number.isFinite(numericAmount) && numericAmount === 0) {
            report.zeroAmountSync = (report.zeroAmountSync || 0) + 1;
            continue;
        }

        const amount = parsePositiveFiniteNumber(rawAmount);
        if (amount === null) {
            report.skipped += 1;
            report.reasons[SKIP_REASONS.INVALID_AMOUNT] += 1;
            continue;
        }

        const symbol = extractSymbol(rawCurrency);
        if (!symbol) {
            report.skipped += 1;
            report.reasons[SKIP_REASONS.INVALID_SYMBOL] += 1;
            continue;
        }

        const quoteAmt = idx.quoteAmount >= 0 ? parseNumericCell(cols[idx.quoteAmount]) : NaN;
        const unitPrice = idx.unitPrice >= 0 ? parseNumericCell(cols[idx.unitPrice]) : NaN;
        const quoteCur = extractSymbol(cols[idx.quoteCurrency] || '') || null;

        const dateISO = parseDateToUtcIso(dateRaw);
        if (!dateISO) {
            report.skipped += 1;
            report.reasons[SKIP_REASONS.INVALID_DATE] += 1;
            continue;
        }

        const pricing = resolveTransactionPricing({
            amount,
            quoteAmount: quoteAmt,
            unitPrice,
        });

        txns.push({
            dateISO,
            way,
            symbol,
            amount,
            quoteAmount: pricing.quoteAmount,
            quoteCurrency: quoteCur,
        });
        report.imported += 1;
    }

    // newest first
    txns.sort((a, b) => (a.dateISO < b.dateISO ? 1 : -1));
    return { txns, report };
}

export function parseDeltaCsvToTxns(csvText) {
    return parseDeltaCsvWithReport(csvText).txns;
}

export function computeHoldingsFromTxns(txns) {
    const holdings = {};
    for (const t of txns) {
        if (!holdings[t.symbol]) holdings[t.symbol] = 0;

        if (['BUY', 'DEPOSIT', 'RECEIVE'].includes(t.way)) holdings[t.symbol] += t.amount;
        if (['SELL', 'WITHDRAW', 'SEND'].includes(t.way)) holdings[t.symbol] -= t.amount;
    }

    // filter tiny dust/negatives
    const active = {};
    for (const [sym, qty] of Object.entries(holdings)) {
        if (qty > 0.0000001) active[sym] = qty;
    }
    return active;
}

/**
 * Export transactions to CSV in Delta format
 * @param {Array} transactions - Array of transaction objects from DB
 * @returns {string} CSV formatted string
 */
export function exportTransactionsToCSV(transactions) {
    // CSV Header matching Delta format
    const headers = [
        'Date',
        'Way',
        'Base amount',
        'Base currency (name)',
        'Quote amount',
        'Quote currency (name)',
        'Fee amount',
        'Fee currency (name)',
        'Notes'
    ];

    const rows = [headers.join(',')];

    for (const tx of transactions) {
        // Convert ISO date to readable format
        const date = new Date(tx.date_iso || tx.dateISO);
        const dateStr = date.toISOString();

        // Build CSV row
        const row = [
            dateStr,
            tx.way || 'BUY',
            tx.amount || 0,
            tx.symbol || '',
            tx.quote_amount || tx.quoteAmount || 0,
            tx.quote_currency || tx.quoteCurrency || 'EUR',
            tx.fees || 0,
            tx.fee_currency || tx.feeCurrency || 'EUR',
            tx.notes || ''
        ];

        // Escape values that contain commas
        const escapedRow = row.map(val => {
            const str = String(val);
            return str.includes(',') || str.includes('"') ? `"${str.replace(/"/g, '""')}"` : str;
        });

        rows.push(escapedRow.join(','));
    }

    return rows.join('\n');
}
