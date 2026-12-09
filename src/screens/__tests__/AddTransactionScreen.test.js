import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AddTransactionScreen from '../../../app/add-transaction';

const mockUseLocalSearchParams = jest.fn(() => ({ id: '1' }));

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key, options) => key === 'addTransaction.pricePerCoinLabel'
            ? `Price per Coin (${options.currency})`
            : ({
                'addTransaction.saveTransaction': 'Save Transaction',
                'addTransaction.manualEntry': 'Manual entry',
                'addTransaction.currencyLabel': 'Currency',
                'addTransaction.currencyHint': 'The currency you paid or received in',
                'settings.selectCurrency': 'Select Currency',
                'general.cancel': 'Cancel',
            }[key] || key),
    }),
}));

jest.mock('expo-router', () => ({
    router: { back: jest.fn() },
    useLocalSearchParams: () => mockUseLocalSearchParams(),
}));

jest.mock('../../../src/db', () => ({
    initDb: jest.fn().mockResolvedValue(undefined),
    getMeta: jest.fn().mockResolvedValue('EUR'),
    getTransactionById: jest.fn().mockResolvedValue({
        id: 1,
        symbol: 'BTC',
        way: 'BUY',
        amount: 2,
        quote_amount: 100,
        quote_currency: 'USD',
        date_iso: '2024-01-01T00:00:00.000Z',
    }),
    updateTransaction: jest.fn().mockResolvedValue(undefined),
    insertTransactions: jest.fn().mockResolvedValue(undefined),
    syncHoldingsForSymbol: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../../src/utils/theme', () => ({
    useTheme: () => ({
        colors: {
            background: '#000', text: '#fff', textSecondary: '#999', surface: '#111',
            surfaceElevated: '#222', primary: '#3b82f6', primaryInverse: '#fff',
            border: '#333', borderLight: '#333', success: '#22c55e', error: '#ef4444',
        },
    }),
}));

describe('AddTransactionScreen edit currency', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockUseLocalSearchParams.mockReturnValue({ id: '1' });
    });

    it('retains the existing transaction quote currency when saved', async () => {
        const { getByText } = render(<AddTransactionScreen />);
        const db = require('../../../src/db');

        await waitFor(() => expect(getByText('Price per Coin (USD)')).toBeTruthy());
        fireEvent.press(getByText('Save Transaction'));

        await waitFor(() => {
            expect(db.updateTransaction).toHaveBeenCalledWith('1', expect.objectContaining({
                quoteCurrency: 'USD',
            }));
        });
    });

    it('shows a visible currency selector with the current currency', async () => {
        const { getByTestId, getByText } = render(<AddTransactionScreen />);

        await waitFor(() => expect(getByText('Price per Coin (USD)')).toBeTruthy());
        expect(getByTestId('currency-selector')).toBeTruthy();
        expect(getByText('USD')).toBeTruthy();
        expect(getByText('Currency')).toBeTruthy();
    });

    it('saves the currency picked in the selector', async () => {
        const { findByTestId, getByTestId, getByText } = render(<AddTransactionScreen />);
        const db = require('../../../src/db');

        await waitFor(() => expect(getByText('Price per Coin (USD)')).toBeTruthy());

        fireEvent.press(getByTestId('currency-selector'));
        fireEvent.press(await findByTestId('currency-option-GBP'));

        await waitFor(() => expect(getByText('Price per Coin (GBP)')).toBeTruthy());

        fireEvent.press(getByText('Save Transaction'));

        await waitFor(() => {
            expect(db.updateTransaction).toHaveBeenCalledWith('1', expect.objectContaining({
                quoteCurrency: 'GBP',
            }));
        });
    });

    it('caps the price per coin input to 2 decimal places', async () => {
        mockUseLocalSearchParams.mockReturnValue({});
        const { getAllByPlaceholderText, getByDisplayValue } = render(<AddTransactionScreen />);

        const priceInput = getAllByPlaceholderText('0.00')[1];
        fireEvent.changeText(priceInput, '60000.999');

        expect(getByDisplayValue('60000.99')).toBeTruthy();
    });

    it('caps the loaded unit price to 2 decimal places when editing', async () => {
        const db = require('../../../src/db');
        db.getTransactionById.mockResolvedValueOnce({
            id: 1,
            symbol: 'BTC',
            way: 'BUY',
            amount: 3,
            quote_amount: 100,
            quote_currency: 'USD',
            date_iso: '2024-01-01T00:00:00.000Z',
        });

        const { getByDisplayValue } = render(<AddTransactionScreen />);

        await waitFor(() => expect(getByDisplayValue('33.33')).toBeTruthy());
    });

    // Every transaction-type button must select that type and save with the
    // correct quote calculation: buy-group adds the fee, sell-group deducts it.
    const typeCases = [
        { type: 'BUY', expectedQuote: 210 },
        { type: 'SELL', expectedQuote: 190 },
        { type: 'DEPOSIT', expectedQuote: 210 },
        { type: 'WITHDRAW', expectedQuote: 190 },
        { type: 'RECEIVE', expectedQuote: 210 },
        { type: 'SEND', expectedQuote: 190 },
    ];

    for (const { type, expectedQuote } of typeCases) {
        it(`saves a ${type} transaction from its type button`, async () => {
            mockUseLocalSearchParams.mockReturnValue({});
            const { getAllByPlaceholderText, getByPlaceholderText, getByText } = render(<AddTransactionScreen />);
            const db = require('../../../src/db');

            fireEvent.press(getByText(type));

            fireEvent.changeText(getByPlaceholderText('BTC'), 'BTC');
            const numericInputs = getAllByPlaceholderText('0.00');
            fireEvent.changeText(numericInputs[0], '2'); // amount
            fireEvent.changeText(numericInputs[1], '100'); // price per coin
            fireEvent.changeText(numericInputs[2], '10'); // fee

            fireEvent.press(getByText('Save Transaction'));

            await waitFor(() => {
                expect(db.insertTransactions).toHaveBeenCalledWith([
                    expect.objectContaining({
                        way: type,
                        symbol: 'BTC',
                        amount: 2,
                        quoteAmount: expectedQuote,
                        quoteCurrency: 'EUR',
                    }),
                ]);
            });
        });
    }

    it('defaults a new transaction to the saved currency and allows stablecoins', async () => {
        mockUseLocalSearchParams.mockReturnValue({});
        const { findByTestId, getAllByPlaceholderText, getByPlaceholderText, getByTestId, getByText } = render(<AddTransactionScreen />);
        const db = require('../../../src/db');

        await waitFor(() => expect(getByText('Price per Coin (EUR)')).toBeTruthy());
        expect(getByText('EUR')).toBeTruthy();

        fireEvent.press(getByTestId('currency-selector'));
        fireEvent.changeText(getByTestId('currency-search'), 'USDC');
        fireEvent.press(await findByTestId('currency-option-USDC'));

        await waitFor(() => expect(getByText('Price per Coin (USDC)')).toBeTruthy());

        fireEvent.changeText(getByPlaceholderText('BTC'), 'BTC');
        const numericInputs = getAllByPlaceholderText('0.00');
        fireEvent.changeText(numericInputs[0], '0.5');
        fireEvent.changeText(numericInputs[1], '60000');

        fireEvent.press(getByText('Save Transaction'));

        await waitFor(() => {
            expect(db.insertTransactions).toHaveBeenCalledWith([
                expect.objectContaining({ quoteCurrency: 'USDC', amount: 0.5 }),
            ]);
        });
    });
});
