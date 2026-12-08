const EPSILON = 1e-12;

function firstPositiveValue(...values) {
    for (const value of values) {
        const number = Number(value);
        if (Number.isFinite(number) && number > EPSILON) {
            return number;
        }
    }
    return 0;
}

/**
 * Resolve the two pricing representations used by imports and manual entry:
 * - amount + unit price -> total paid
 * - amount + total paid -> unit price
 *
 * The actual total paid wins when both values are available because it may
 * include fees or execution differences.
 */
export function resolveTransactionPricing(transaction = {}) {
    const amount = firstPositiveValue(
        transaction.amount,
        transaction.base_amount,
        transaction.baseAmount
    );

    const unitPrice = firstPositiveValue(
        transaction.unitPrice,
        transaction.unit_price,
        transaction.pricePerCoin,
        transaction.price_per_coin,
        transaction.price,
        transaction.purchasePrice,
        transaction.purchase_price
    );

    const totalPaid = firstPositiveValue(
        transaction.quoteAmount,
        transaction.quote_amount,
        transaction.totalPaid,
        transaction.total_paid,
        transaction.amountPaid,
        transaction.amount_paid,
        transaction.totalCost,
        transaction.total_cost,
        transaction.costInclFee,
        transaction.cost_incl_fee,
        transaction.cost,
        transaction.total
    );

    const quoteAmount = totalPaid > EPSILON
        ? totalPaid
        : (amount > EPSILON && unitPrice > EPSILON ? amount * unitPrice : 0);

    const resolvedUnitPrice = quoteAmount > EPSILON && amount > EPSILON
        ? quoteAmount / amount
        : unitPrice;

    return {
        amount,
        quoteAmount,
        unitPrice: resolvedUnitPrice,
    };
}

