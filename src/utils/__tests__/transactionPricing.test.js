import { resolveTransactionPricing } from '../transactionPricing';

describe('transactionPricing', () => {
    it('calculates the total paid from amount and unit price', () => {
        const pricing = resolveTransactionPricing({
            amount: 0.5,
            price: 60000,
        });

        expect(pricing.quoteAmount).toBe(30000);
        expect(pricing.unitPrice).toBe(60000);
    });

    it('calculates the historical unit price from amount and total paid', () => {
        const pricing = resolveTransactionPricing({
            amount: 0.25,
            quote_amount: 15000,
        });

        expect(pricing.quoteAmount).toBe(15000);
        expect(pricing.unitPrice).toBe(60000);
    });

    it('prefers the actual total when both total and unit price are present', () => {
        const pricing = resolveTransactionPricing({
            amount: 1,
            quoteAmount: 60500,
            unitPrice: 60000,
        });

        expect(pricing.quoteAmount).toBe(60500);
        expect(pricing.unitPrice).toBe(60500);
    });

    it('accepts common camelCase and snake_case aliases', () => {
        expect(resolveTransactionPricing({
            baseAmount: 2,
            total_paid: 1000,
        })).toMatchObject({
            amount: 2,
            quoteAmount: 1000,
            unitPrice: 500,
        });

        expect(resolveTransactionPricing({
            amount: 2,
            price_per_coin: 500,
        })).toMatchObject({
            amount: 2,
            quoteAmount: 1000,
            unitPrice: 500,
        });
    });

    it('does not invent a price when neither pricing representation exists', () => {
        expect(resolveTransactionPricing({ amount: 2 })).toEqual({
            amount: 2,
            quoteAmount: 0,
            unitPrice: 0,
        });
    });
});
