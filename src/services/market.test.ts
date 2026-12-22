import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Database from 'better-sqlite3';
import { initializeSchema } from '../db/schema.js';
import { addHolding, getPortfolio } from '../db/portfolio.js';
import { clearCache, nullIfUnknownSymbol, yahooFinance } from './market/client.js';
import { findUnknownSymbols, getCompanyProfile, getEventsCalendar, getIntradayData, getPerformanceReturns, getQuote, getQuotes, searchSymbol } from './market.js';

let db: Database.Database;
vi.mock('../db/index.js', () => ({ getDb: () => db }));

const OUTAGE = new Error('Failed to get crumb, status 429');

function yahooReturns(...results: object[]) {
  vi.spyOn(yahooFinance, 'quote').mockResolvedValue(results as never);
}

beforeEach(() => {
  db = new Database(':memory:');
  initializeSchema(db);
  clearCache();
  vi.restoreAllMocks();
});

describe('quotes', () => {
  it('leaves out a symbol without a price instead of showing $0', async () => {
    yahooReturns({ symbol: 'NOPE' }, { symbol: 'AAPL', regularMarketPrice: 200, regularMarketChangePercent: 1.5 });

    const quotes = await getQuotes(['AAPL', 'NOPE']);

    expect(quotes).toHaveLength(1);
    expect(quotes[0]).toMatchObject({ symbol: 'AAPL', price: 200, changePercent: 1.5 });
  });

  it('keeps the order asked for', async () => {
    yahooReturns({ symbol: 'AAPL', regularMarketPrice: 1 }, { symbol: 'MSFT', regularMarketPrice: 2 });

    expect((await getQuotes(['MSFT', 'AAPL'])).map(quote => quote.symbol)).toEqual(['MSFT', 'AAPL']);
  });

  it('uses the last saved price during an outage', async () => {
    yahooReturns({ symbol: 'AAPL', regularMarketPrice: 200 });
    await getQuotes(['AAPL']);
    clearCache();
    vi.spyOn(yahooFinance, 'quote').mockRejectedValue(OUTAGE);

    expect((await getQuotes(['AAPL']))[0].price).toBe(200);
  });

  it('reports an outage, but returns nothing for an unknown symbol', async () => {
    vi.spyOn(yahooFinance, 'quote').mockRejectedValue(OUTAGE);
    await expect(getQuote('AAPL')).rejects.toThrow("Market data isn't available right now");

    vi.spyOn(yahooFinance, 'quote').mockResolvedValue(undefined as never);
    expect(await getQuote('ZZZZQ')).toBeNull();
    expect(nullIfUnknownSymbol(new Error('Quote not found for symbol: ZZZZQ'))).toBeNull();
  });
});

describe('checking symbols', () => {
  it('tells an unknown symbol from prices that could not be loaded', async () => {
    yahooReturns({ symbol: 'AAPL', regularMarketPrice: 200 });
    expect(await findUnknownSymbols(['AAPL', 'APPL'])).toEqual(['APPL']);

    vi.spyOn(yahooFinance, 'quote').mockRejectedValue(OUTAGE);
    await expect(findUnknownSymbols(['AAPL', 'MSFT'])).rejects.toThrow("Market data isn't available right now");
  });
});

describe('searching a company', () => {
  function yahooFinds(...quotes: Array<[symbol: string, quoteType: string, longname?: string]>) {
    vi.spyOn(yahooFinance, 'search').mockResolvedValue({
      quotes: [
        ...quotes.map(([symbol, quoteType, longname]) => ({ symbol, quoteType, longname, shortname: 'Short' })),
        { index: 'a startup', name: 'Not traded' },
      ],
    } as never);
  }

  it('leaves out what only shares the name', async () => {
    yahooFinds(['F', 'EQUITY', 'Ford Motor Company'], ['SF=F', 'FUTURE'], ['F.TO', 'EQUITY'], ['F-PD', 'EQUITY'], ['FORDX', 'ETF'], ['FORD', 'EQUITY']);
    expect(await searchSymbol('ford motor')).toEqual([{ symbol: 'F', name: 'Ford Motor Company' }, { symbol: 'FORD', name: 'Short' }]);
  });

  it('still finds a company listed only abroad', async () => {
    yahooFinds(['005930.KS', 'EQUITY', 'Samsung Electronics']);
    expect(await searchSymbol('samsung')).toEqual([{ symbol: '005930.KS', name: 'Samsung Electronics' }]);
  });

  it('finds nothing during an outage', async () => {
    vi.spyOn(yahooFinance, 'search').mockRejectedValue(OUTAGE);
    expect(await searchSymbol('tesla')).toEqual([]);
  });
});

function yahooChart(bars: Array<[string, number]>, meta: object = {}) {
  vi.spyOn(yahooFinance, 'chart').mockResolvedValue({
    meta: { gmtoffset: -18000, ...meta },
    quotes: bars.map(([date, close]) => ({ date: new Date(date), close, volume: 100 })),
  } as never);
}

describe('returns', () => {
  it('measures a week from the close seven days before the last trading day', async () => {
    yahooChart([
      ['2026-12-11T14:30:00Z', 50],
      ['2026-12-14T14:30:00Z', 100],
      ['2026-12-15T14:30:00Z', 80],
      ['2026-12-21T21:00:00Z', 110],
    ]);

    const returns = await getPerformanceReturns('AAPL');

    expect(returns.oneWeekReturn).toBeCloseTo(10);
    expect(returns.oneYearReturn).toBeNull(); // The prices don't go back that far
  });

  it("uses the exchange's dates: a Sydney morning is still the day before in UTC", async () => {
    yahooChart([
      ['2026-12-13T23:00:00Z', 100], // Monday the 14th in Sydney
      ['2026-12-14T23:00:00Z', 200], // Tuesday the 15th
      ['2026-12-22T05:10:00Z', 220], // Tuesday the 22nd, after the close
    ], { gmtoffset: 39600 });

    expect((await getPerformanceReturns('BHP.AX')).oneWeekReturn).toBeCloseTo(10);
  });
});

describe('company numbers', () => {
  function yahooCompany(summary: object, trailing: object = {}) {
    yahooChart([]);
    vi.spyOn(yahooFinance, 'quoteSummary').mockResolvedValue(summary as never);
    vi.spyOn(yahooFinance, 'fundamentalsTimeSeries').mockResolvedValue([
      { date: 1790726400, netIncome: 1, ...trailing },
    ] as never);
  }

  it('works out free cash flow and shows debt to equity as a ratio', async () => {
    yahooCompany(
      { price: { regularMarketPrice: 457, currency: 'USD' }, financialData: { financialCurrency: 'USD', freeCashflow: 3, debtToEquity: 28.465, profitMargins: 0 } },
      { operatingCashFlow: 196, capitalExpenditure: -136 }
    );

    expect(await getCompanyProfile('MSFT')).toMatchObject({
      operatingCashFlow: 196, capitalExpenditures: 136, freeCashFlow: 60, debtToEquity: 0.28465, profitMargin: null,
    });
  });

  it('has a price every few minutes for charts of 1 and 5 days', async () => {
    yahooCompany({ price: { regularMarketPrice: 102, currency: 'USD' } });
    const days = ['14', '15', '16', '17', '18', '21'];
    yahooChart(days.flatMap(day => [[`2026-12-${day}T14:30:00Z`, Number(day)], [`2026-12-${day}T14:35:00Z`, Number(day)]]));

    expect((await getCompanyProfile('AAPL', '1d'))?.historicalPrices).toEqual([21, 21]);
    expect((await getCompanyProfile('AAPL', '5d'))?.historicalPrices).toEqual([15, 15, 16, 16, 17, 17, 18, 18, 21, 21]);
    expect(vi.mocked(yahooFinance.chart).mock.calls.filter(([, options]) => options.interval === '5m')).toHaveLength(2);
  });

  it('treats a 52-week low of 0 as missing', async () => {
    yahooCompany({ price: { regularMarketPrice: 178_900, currency: 'KRW' }, summaryDetail: { fiftyTwoWeekHigh: 180_000, fiftyTwoWeekLow: 0 } });

    expect(await getCompanyProfile('005930.KS')).toMatchObject({ high52w: 180_000, low52w: null });
  });

  it('hides ratios that divide one currency by another', async () => {
    yahooCompany({
      price: { regularMarketPrice: 345, currency: 'USD' },
      summaryDetail: { priceToSalesTrailing12Months: 0.36, forwardPE: 14.7 },
      defaultKeyStatistics: { enterpriseValue: 11_953, enterpriseToRevenue: 2.4, enterpriseToEbitda: 3.3, priceToBook: 66 },
      financialData: { financialCurrency: 'TWD' },
    });

    expect(await getCompanyProfile('TSM')).toMatchObject({
      currency: 'USD', financialCurrency: 'TWD', forwardPE: 14.7,
      enterpriseValue: null, priceToSales: null, priceToBook: null, evToRevenue: null, evToEbitda: null,
    });
  });

  it('keeps the ratios of a London company that reports in pounds', async () => {
    yahooCompany({
      price: { regularMarketPrice: 531, currency: 'GBp' },
      summaryDetail: { priceToSalesTrailing12Months: 0.44 },
      defaultKeyStatistics: { enterpriseValue: 43, priceToBook: 285, forwardPE: 1500 },
      financialData: { financialCurrency: 'GBP' },
    });

    expect(await getCompanyProfile('TSCO.L')).toMatchObject({ priceToSales: 0.44, priceToBook: 2.85, enterpriseValue: 43, forwardPE: null });
  });

  it("hides a bank's revenue, which Yahoo has after loan losses, but not that of others", async () => {
    const bank = {
      price: { regularMarketPrice: 55, currency: 'USD', regularMarketTime: new Date('2026-12-18T21:00:00Z') },
      summaryProfile: { sector: 'Financial Services', industry: 'Banks - Diversified' },
      summaryDetail: { priceToSalesTrailing12Months: 3.5 },
      financialData: { financialCurrency: 'USD', totalRevenue: 115, revenueGrowth: 0.1, profitMargins: 0.3, returnOnEquity: 0.17 },
    };
    yahooCompany(bank);
    expect(await getCompanyProfile('BAC')).toMatchObject({
      revenue: null, revenueGrowth: null, profitMargin: null, priceToSales: null, returnOnEquity: 17, asOfDate: new Date('2026-12-18T21:00:00Z'),
    });

    clearCache();
    yahooCompany({ ...bank, financialData: { ...bank.financialData, ebitda: 40 } });
    expect(await getCompanyProfile('CME')).toMatchObject({ revenue: 115, priceToSales: 3.5 });
  });

  it('works out the operating margin with special charges', async () => {
    yahooCompany(
      { price: { regularMarketPrice: 40, currency: 'USD' }, financialData: { operatingMargins: 0.1 } },
      { costOfRevenue: 60, grossProfit: 40, operatingIncome: 10, totalOperatingIncomeAsReported: 3 }
    );

    expect((await getCompanyProfile('INTC'))?.operatingMargin).toBeCloseTo(3);
  });

  it("hides Berkshire's numbers that belong to its other shares", async () => {
    yahooCompany({
      price: { regularMarketPrice: 583, currency: 'USD' },
      defaultKeyStatistics: { enterpriseValue: -243, enterpriseToRevenue: -0.6, priceToBook: 0.001, bookValue: 536_413 },
      financialData: { financialCurrency: 'USD' },
    });

    expect(await getCompanyProfile('BRK-B')).toMatchObject({ enterpriseValue: null, evToRevenue: null, priceToBook: null, bookValue: null });
  });
});

describe('upcoming events', () => {
  afterEach(() => vi.useRealTimers());

  it('keeps an ex-dividend date that is today, and one date of an earnings range', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-22T15:00:00Z'), toFake: ['Date'] });
    vi.spyOn(yahooFinance, 'quoteSummary').mockResolvedValue({
      price: {},
      calendarEvents: {
        exDividendDate: new Date('2026-12-22T00:00:00Z'),
        earnings: { earningsDate: [new Date('2027-01-14T21:00:00Z'), new Date('2027-01-18T21:00:00Z')] },
      },
    } as never);

    const { earnings, dividends } = await getEventsCalendar(['AAPL']);

    expect(dividends).toHaveLength(1);
    expect(earnings.map(event => event.date)).toEqual([new Date('2027-01-14T21:00:00Z')]);
  });
});

describe('live data', () => {
  afterEach(() => vi.useRealTimers());

  it('shows the last session when the market is closed', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-20T15:00:00Z'), toFake: ['Date'] }); // A Sunday
    yahooChart(
      [['2026-12-17T20:55:00Z', 90], ['2026-12-18T14:30:00Z', 100], ['2026-12-18T20:55:00Z', 102]],
      { currentTradingPeriod: { regular: { start: new Date('2026-12-18T14:30:00Z'), end: new Date('2026-12-18T21:00:00Z') } } }
    );
    vi.spyOn(yahooFinance, 'quoteSummary').mockResolvedValue({
      price: { regularMarketPrice: 102, regularMarketVolume: 500, currency: 'USD', marketState: 'CLOSED' },
      summaryDetail: { averageVolume: 1000 },
    } as never);

    const data = await getIntradayData('AAPL');

    expect(data?.bars.map(bar => bar.price)).toEqual([100, 102]);
    expect(data).toMatchObject({ currentPrice: 102, currency: 'USD', marketState: 'CLOSED', relativeVolume: 0.5 });
  });
});

describe('portfolio', () => {
  it('keeps a holding without a price out of the totals', async () => {
    addHolding('AAPL', 10, 100);
    addHolding('NOPE', 10, 500);
    yahooReturns({ symbol: 'AAPL', regularMarketPrice: 150 });

    const portfolio = await getPortfolio();

    expect(portfolio).toMatchObject({ totalValue: 1500, totalCost: 1000, totalGainPercent: 50 });
    expect(portfolio.holdings.find(holding => holding.symbol === 'NOPE')?.currentPrice).toBeUndefined();
  });

  it('still lists the holdings during an outage', async () => {
    addHolding('AAPL', 10, 100);
    vi.spyOn(yahooFinance, 'quote').mockRejectedValue(OUTAGE);

    expect((await getPortfolio()).holdings).toHaveLength(1);
  });
});
