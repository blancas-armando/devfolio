export const tools = [
  {
    type: 'function' as const,
    function: {
      name: 'show_dashboard',
      description: 'Show the main dashboard with watchlist and portfolio summary',
      parameters: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'add_to_watchlist',
      description: 'Add one or more stock symbols to the watchlist',
      parameters: {
        type: 'object',
        properties: {
          symbols: {
            type: 'array',
            items: { type: 'string' },
            description: 'Stock ticker symbols to add (e.g., ["AAPL", "NVDA"])',
          },
        },
        required: ['symbols'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'remove_from_watchlist',
      description: 'Remove one or more stock symbols from the watchlist',
      parameters: {
        type: 'object',
        properties: {
          symbols: {
            type: 'array',
            items: { type: 'string' },
            description: 'Stock ticker symbols to remove',
          },
        },
        required: ['symbols'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'lookup_stock',
      description: 'Get the price, valuation, growth, margins, returns, dividend and analyst targets of a stock. Growth, margins, yields and returns are percentages. A field that is not there is unknown.',
      parameters: {
        type: 'object',
        properties: {
          symbol: {
            type: 'string',
            description: 'Stock ticker symbol (e.g., "AAPL")',
          },
        },
        required: ['symbol'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'add_holding',
      description: 'Add a stock position to the portfolio',
      parameters: {
        type: 'object',
        properties: {
          symbol: {
            type: 'string',
            description: 'Stock ticker symbol',
          },
          shares: {
            type: 'number',
            description: 'Number of shares',
          },
          cost_basis: {
            type: 'number',
            description: 'Cost per share in dollars',
          },
        },
        required: ['symbol', 'shares', 'cost_basis'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'sell_holding',
      description: 'Record that the user sold shares, or remove shares from the portfolio. Only call it when they say so.',
      parameters: {
        type: 'object',
        properties: {
          symbol: { type: 'string', description: 'Stock ticker symbol' },
          shares: { type: 'number', description: 'Number of shares sold. For a whole position, the number they own' },
        },
        required: ['symbol', 'shares'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'show_portfolio',
      description: 'Display portfolio holdings and performance',
      parameters: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_news',
      description: 'Get financial news, optionally for a specific stock',
      parameters: {
        type: 'object',
        properties: {
          symbol: {
            type: 'string',
            description: 'Optional stock symbol to get news for',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'lookup_etf',
      description: 'Look up an ETF fund to see its holdings, sector allocation, performance, and expense ratio. Use this for ETF tickers like VTI, SPY, QQQ, VOO, etc.',
      parameters: {
        type: 'object',
        properties: {
          symbol: {
            type: 'string',
            description: 'ETF ticker symbol (e.g., "VTI", "SPY", "QQQ")',
          },
        },
        required: ['symbol'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'compare_etfs',
      description: 'Compare two or three ETFs side by side - expense ratios, performance, holdings, and risk metrics',
      parameters: {
        type: 'object',
        properties: {
          symbols: {
            type: 'array',
            items: { type: 'string' },
            description: 'ETF ticker symbols to compare (2-3 symbols, e.g., ["VTI", "SPY"])',
            minItems: 2,
            maxItems: 3,
          },
        },
        required: ['symbols'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'compare_stocks',
      description: 'Compare two to four stocks side by side - valuation ratios (P/E, P/S, PEG), growth metrics, profitability margins, financial health, and analyst ratings. Use this when the user wants to decide between multiple stock options.',
      parameters: {
        type: 'object',
        properties: {
          symbols: {
            type: 'array',
            items: { type: 'string' },
            description: 'Stock ticker symbols to compare (2-4 symbols, e.g., ["AAPL", "MSFT", "GOOGL", "NVDA"])',
            minItems: 2,
            maxItems: 4,
          },
        },
        required: ['symbols'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_comps',
      description: 'Get the size, returns and valuation of a company next to similar companies, with the middle value of the peers',
      parameters: {
        type: 'object',
        properties: {
          symbol: { type: 'string', description: 'Stock ticker symbol' },
          peers: { type: 'array', items: { type: 'string' }, description: 'Only when the user names the companies to compare with' },
        },
        required: ['symbol'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_filings',
      description: 'List SEC filings with their dates. Says nothing about what is in them',
      parameters: {
        type: 'object',
        properties: {
          symbol: {
            type: 'string',
            description: 'Stock ticker symbol (e.g., "AAPL")',
          },
        },
        required: ['symbol'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'read_filing',
      description: 'Get passages about a topic from the latest SEC report of a company, or from its latest filing of one form. The only source for what a filing says.',
      parameters: {
        type: 'object',
        properties: {
          symbol: { type: 'string', description: 'Stock ticker symbol' },
          topic: { type: 'string', description: 'The words to look for, as the filing would write them, such as "data center demand"' },
          form: { type: 'string', enum: ['10-K', '10-Q', '20-F', '40-F', '8-K', '6-K'], description: 'Leave out for the latest yearly or quarterly report' },
        },
        required: ['symbol', 'topic'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_events',
      description: 'Get earnings and ex-dividend dates in the next 30 days',
      parameters: {
        type: 'object',
        properties: {
          symbols: { type: 'array', items: { type: 'string' }, description: 'Stock ticker symbols' },
        },
        required: ['symbols'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_market',
      description: 'Get the main indices, sectors, VIX and biggest movers among large companies',
      parameters: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_options',
      description: 'Get a summary of the options on a stock for the nearest expiry - call and put volume, put/call ratio, implied volatility and unusual activity',
      parameters: {
        type: 'object',
        properties: {
          symbol: {
            type: 'string',
            description: 'Stock ticker symbol (e.g., "AAPL")',
          },
        },
        required: ['symbol'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_crypto',
      description: 'Get the price and 24-hour change of a cryptocurrency in US dollars',
      parameters: {
        type: 'object',
        properties: {
          symbol: {
            type: 'string',
            description: 'Coin symbol (e.g., "BTC", "ETH")',
          },
        },
        required: ['symbol'],
      },
    },
  },
];

export type { ToolName } from './schemas.js';
