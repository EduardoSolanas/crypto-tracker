import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import CoinScreen, { TransactionItem } from '../CoinScreen';

const mockUseLocalSearchParams = jest.fn();
const mockFetchCandles = jest.fn();

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key, fallback, options) => {
            const opts = (fallback && typeof fallback === 'object') ? fallback : options;
            if (key === 'coin.priceLabel') return `Price (${opts.sym}/${opts.currency})`;
            if (key === 'coin.status') return `${opts.symbol} Overview`;
            return typeof fallback === 'string' ? fallback : key;
        },
    }),
}));

jest.mock('expo-router', () => ({
    router: {
        push: jest.fn(),
        back: jest.fn(),
    },
    useLocalSearchParams: () => mockUseLocalSearchParams(),
}));

jest.mock('../../cryptoCompare', () => ({
    fetchPortfolioPrices: jest.fn(async () => ([
        {
            symbol: 'BTC',
            quantity: 1,
            price: 50000,
            value: 50000,
            change24h: 2.5,
            imageUrl: null,
        },
    ])),
    fetchCandles: (...args) => mockFetchCandles(...args),
    fetchFxRates: jest.fn(async () => ({ EUR: 1, USD: 0.9 })),
    fetchHistoricalFxRates: jest.fn(async () => ({})),
}));

jest.mock('../../db', () => ({
    getMeta: jest.fn(async () => 'EUR'),
    getHoldingsMap: jest.fn(async () => ({ BTC: 1, ETH: 1 })),
    listTransactionsBySymbol: jest.fn(async () => []),
}));

jest.mock('../../utils/theme', () => ({
    useTheme: () => ({
        colors: {
            background: '#000',
            text: '#fff',
            textSecondary: '#999',
            surface: '#111',
            surfaceElevated: '#222',
            primary: '#3b82f6',
            primaryInverse: '#fff',
            border: '#333',
        },
    }),
}));

jest.mock('../../components/CoinIcon', () => {
    const React = require('react');
    const { View } = require('react-native');
    return function MockCoinIcon() {
        return <View testID="coin-icon" />;
    };
});

jest.mock('react-native-wagmi-charts', () => {
    const React = require('react');
    const { View } = require('react-native');

    function LineChartComponent({ children }) {
        return React.createElement(View, { testID: 'line-chart' }, children);
    }
    LineChartComponent.Provider = ({ children }) => React.createElement(View, null, children);
    LineChartComponent.Path = () => null;

    function CandlestickChartComponent({ children }) {
        return React.createElement(View, { testID: 'candlestick-chart' }, children);
    }
    CandlestickChartComponent.Provider = ({ children }) => React.createElement(View, null, children);
    CandlestickChartComponent.Candles = () => null;

    return {
        LineChart: LineChartComponent,
        CandlestickChart: CandlestickChartComponent,
    };
});

describe('CoinScreen graph ranges', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockFetchCandles.mockResolvedValue([
            {
                time: Math.floor(Date.now() / 1000) - 3600,
                open: 49500,
                high: 50500,
                low: 49000,
                close: 50000,
            },
            {
                time: Math.floor(Date.now() / 1000),
                open: 50000,
                high: 51000,
                low: 49800,
                close: 50800,
            },
        ]);
    });

    it('uses master timeframe params and instant slicing for per-coin graph', async () => {
        mockUseLocalSearchParams.mockReturnValue({ symbol: 'BTC' });

        const { getByText } = render(<CoinScreen />);

        await waitFor(() => {
            expect(mockFetchCandles).toHaveBeenCalledWith('BTC', 'EUR', 'hour', 168, 1);
        });

        // Switch from the default Transactions tab to Overview & Chart
        fireEvent.press(getByText('Overview & Chart'));

        // Tapping 1W should slice instantly without firing another network request
        mockFetchCandles.mockClear();
        fireEvent.press(getByText('1W'));

        expect(mockFetchCandles).not.toHaveBeenCalled();

        // Tapping ALL fetches daily master series
        fireEvent.press(getByText('ALL'));

        await waitFor(() => {
            expect(mockFetchCandles).toHaveBeenCalledWith('BTC', 'EUR', 'day', 2000, 1);
        });
    });

    it('accepts legacy id param as symbol fallback', async () => {
        mockUseLocalSearchParams.mockReturnValue({ id: 'ETH' });

        render(<CoinScreen />);

        await waitFor(() => {
            expect(mockFetchCandles).toHaveBeenCalledWith('ETH', 'EUR', 'hour', 168, 1);
        });
    });

    it('keeps fractional holdings visible in the owned summary', async () => {
        const cryptoCompare = require('../../cryptoCompare');
        const db = require('../../db');
        mockUseLocalSearchParams.mockReturnValue({ symbol: 'BTC' });
        db.getHoldingsMap.mockResolvedValue({ BTC: 0.001234 });
        cryptoCompare.fetchPortfolioPrices.mockResolvedValueOnce([{
            symbol: 'BTC',
            quantity: 0.001234,
            price: 50000,
            value: 61.7,
            change24h: 2.5,
            imageUrl: null,
        }]);

        const { getByText } = render(<CoinScreen />);

        await waitFor(() => {
            expect(getByText('0.001234')).toBeTruthy();
        });
    });

    it('opens on the Transactions tab by default', async () => {
        const db = require('../../db');
        mockUseLocalSearchParams.mockReturnValue({ symbol: 'BTC' });
        db.listTransactionsBySymbol.mockResolvedValue([{
            id: 1,
            date_iso: '2024-04-29T16:12:09.000Z',
            way: 'BUY',
            amount: 0.6426,
            quote_amount: 40000,
            quote_currency: 'EUR',
        }]);

        const { getByText, queryByText } = render(<CoinScreen />);

        // Transactions content is visible without tapping the tab first
        await waitFor(() => {
            expect(getByText('New Transaction')).toBeTruthy();
        });
        expect(getByText('BUY')).toBeTruthy();
        expect(getByText('0.642600')).toBeTruthy();

        // Chart range pills belong to the Overview tab, which is not shown yet
        expect(queryByText('1W')).toBeNull();

        fireEvent.press(getByText('Overview & Chart'));
        expect(getByText('1W')).toBeTruthy();
    });

    it('opens the edit screen when a transaction is tapped', async () => {
        const { router } = require('expo-router');
        const db = require('../../db');
        mockUseLocalSearchParams.mockReturnValue({ symbol: 'BTC' });
        db.listTransactionsBySymbol.mockResolvedValue([{
            id: 7,
            date_iso: '2024-04-29T16:12:09.000Z',
            way: 'BUY',
            amount: 0.6426,
            quote_amount: 40000,
            quote_currency: 'EUR',
        }]);

        const { getByText } = render(<CoinScreen />);

        await waitFor(() => {
            expect(getByText('BUY')).toBeTruthy();
        });

        fireEvent.press(getByText('BUY'));

        expect(router.push).toHaveBeenCalledWith({
            pathname: '/add-transaction',
            params: { id: 7, symbol: 'BTC' },
        });
    });
});

describe('TransactionItem pricing', () => {
    const colors = {
        surface: '#111',
        border: '#333',
        success: '#22c55e',
        error: '#ef4444',
        successBg: '#123',
        errorBg: '#321',
        text: '#fff',
        textSecondary: '#999',
    };

    const t = (key, fallback, options) => {
        const translationOptions = typeof fallback === 'object' ? fallback : options;
        if (key === 'coin.priceLabel') {
            return `Price (${translationOptions.sym}/${translationOptions.currency})`;
        }
        return typeof fallback === 'string' ? fallback : key;
    };

    const transaction = {
        id: 1,
        date_iso: '2024-04-29T16:12:09.000Z',
        way: 'BUY',
        amount: 0.5,
        quote_amount: 30000,
        quote_currency: 'USDC',
    };

    it('converts the saved total and derived unit price when FX is available', () => {
        const { getByText } = render(
            <TransactionItem
                transaction={transaction}
                sym="BTC"
                currency="EUR"
                coinPrice={50000}
                onShowOptions={jest.fn()}
                colors={colors}
                fxRates={{ USDC: 0.9 }}
                historicalFxRate={0.8}
                t={t}
            />
        );

        expect(getByText(/48,000/)).toBeTruthy();
        expect(getByText(/24,000/)).toBeTruthy();
        expect(getByText(/4\.17%/)).toBeTruthy();
    });

    it('keeps the original quote currency instead of showing zero when FX is unavailable', () => {
        const { getByText } = render(
            <TransactionItem
                transaction={transaction}
                sym="BTC"
                currency="EUR"
                coinPrice={50000}
                onShowOptions={jest.fn()}
                colors={colors}
                fxRates={{}}
                t={t}
            />
        );

        expect(getByText('Price (BTC/USDC)')).toBeTruthy();
        expect(getByText(/60,000/)).toBeTruthy();
        expect(getByText(/30,000/)).toBeTruthy();
        expect(getByText('—')).toBeTruthy();
    });

    it('calls onEdit when the transaction card is pressed', () => {
        const onEdit = jest.fn();
        const { getByText } = render(
            <TransactionItem
                transaction={transaction}
                sym="BTC"
                currency="EUR"
                coinPrice={50000}
                onShowOptions={jest.fn()}
                onEdit={onEdit}
                colors={colors}
                fxRates={{ USDC: 0.9 }}
                t={t}
            />
        );

        fireEvent.press(getByText('BUY'));

        expect(onEdit).toHaveBeenCalledWith(transaction);
    });
});
