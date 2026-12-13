
import AsyncStorage from '@react-native-async-storage/async-storage';

export const CURRENCIES = [
  { code: 'USD', name: 'US Dollar', symbol: '$' },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'GBP', name: 'British Pound', symbol: '£' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$' },
  { code: 'PHP', name: 'Philippine Peso', symbol: '₱' },
  { code: 'KRW', name: 'South Korean Won', symbol: '₩' },
] as const;

export type CurrencyCode =
  (typeof CURRENCIES)[number]['code'];

const CURRENCY_STORAGE_KEY = '@shift-and-pay/currency-v1';

export const DEFAULT_CURRENCY: CurrencyCode = 'USD';

export function isCurrencyCode(
  value: string
): value is CurrencyCode {
  return CURRENCIES.some(
    (currency) => currency.code === value
  );
}

export async function loadCurrency(): Promise<CurrencyCode> {
  const savedCurrency = await AsyncStorage.getItem(
    CURRENCY_STORAGE_KEY
  );

  if (savedCurrency && isCurrencyCode(savedCurrency)) {
    return savedCurrency;
  }

  return DEFAULT_CURRENCY;
}

export async function saveCurrency(
  currency: CurrencyCode
): Promise<void> {
  await AsyncStorage.setItem(
    CURRENCY_STORAGE_KEY,
    currency
  );
}

export function formatCurrency(
  amount: number,
  currency: CurrencyCode
): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  }).format(amount);
}

// Clean up typed amounts before validating them:
// full-width digits from Japanese keyboards
// (１２３０) become 1230, thousands separators
// and spaces are removed, and a full-width
// decimal point becomes ".".
export function normalizeAmountInput(
  value: string
): string {
  return value
    .replace(/[０-９]/g, (digit) =>
      String.fromCharCode(digit.charCodeAt(0) - 0xfee0)
    )
    .replace(/[．。]/g, '.')
    .replace(/[,，、\s　]/g, '');
}
