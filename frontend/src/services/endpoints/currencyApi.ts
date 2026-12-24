import { baseApi } from "../baseApi";

export interface ExchangeRates {
  base: string;
  asOfDate?: string | null;
  fetchedAtUtc: string;
  source: string;
  isLive: boolean;
  isStale: boolean;
  rates: Record<string, number>;
}

export const currencyApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    getExchangeRates: b.query<ExchangeRates, void>({
      query: () => ({ url: "/currency/rates" }),
    }),
  }),
});

export const { useGetExchangeRatesQuery } = currencyApi;
