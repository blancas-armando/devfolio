<h1 align="center">DevFolio</h1>

<p align="center">
  Research stocks from your terminal, with quotes, options and searchable SEC filings.<br/>
  No account needed, and it works with the AI you already have.
</p>

<p align="center">
  <a href="#install">Install</a> •
  <a href="#setup">Setup</a> •
  <a href="#features">Features</a> •
  <a href="#commands-reference">Commands</a> •
  <a href="#why-i-built-this">Why I Built This</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/node-%3E%3D22.0.0-brightgreen" alt="Node Version" />
  <img src="https://img.shields.io/badge/typescript-5.7-blue" alt="TypeScript" />
  <img src="https://img.shields.io/badge/license-MIT-green" alt="License" />
</p>

<img src="docs/assets/filings.png" alt="The filings command listing NVIDIA's ten most recent SEC filings, with form, date and size." />

<img src="docs/assets/home.png" alt="DevFolio's opening screen: the logo, four starter tips and a command prompt." />

---

## Install

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install -g devfolio-cli
devfolio
```

Or try it without installing: `npx devfolio-cli`

Then type commands inside DevFolio:

```
> s NVDA 1y                 a stock with a 1-year chart
> cs AAPL MSFT GOOGL        stocks side by side
> options TSLA              options activity
> filings AMZN              SEC filings, then: filing 1
> add AAPL MSFT             add to your watchlist
> help                      the everyday commands
```

---

## Setup

DevFolio works straight away: quotes, charts, news, SEC filings and crypto need no key. AI features use your paid ChatGPT plan or your own key. Type `setup` in DevFolio and pick one.

**ChatGPT plan (no key).** Choose ChatGPT and approve DevFolio in your browser. Requests count toward your plan's limits, which you can manage in [ChatGPT usage settings](https://chatgpt.com/settings/usage). OpenAI does not allow this for free ChatGPT accounts. To sign out, type `setup` and choose ChatGPT again.

**API key.** Any one of these works:

| Provider | Get a key | Environment variable |
|----------|-----------|----------------------|
| **Groq** (free tier, recommended) | [console.groq.com/keys](https://console.groq.com/keys) | `GROQ_API_KEY` |
| **OpenAI** | [platform.openai.com/api-keys](https://platform.openai.com/api-keys) | `OPENAI_API_KEY` |
| **Anthropic** | [console.anthropic.com](https://console.anthropic.com) | `ANTHROPIC_API_KEY` |
| **Ollama** (local, no key) | [ollama.ai](https://ollama.ai), then `ollama pull llama3.2` | `OLLAMA_URL` |

`setup` tests the key with a small request and saves it to `~/.devfolio/.env`. The model in use is shown under the prompt. DevFolio only uses the provider you picked in `setup`, so a used-up limit never moves your questions to another account. Groq's free tier allows about 10 requests a minute and 100 a day. DevFolio does not read a `.env` file from the folder you start it in.

Prefer environment variables? Export the key before you start DevFolio:

```bash
export OPENAI_API_KEY=your_key_here
devfolio
```

A key saved by `setup` takes priority over an exported one. If you export several keys, also set `DEVFOLIO_PROVIDER` to the one to use: `groq`, `openai`, `anthropic` or `ollama`.

An OpenAI API key uses API credit, not your ChatGPT plan. If DevFolio says your account has no credit, add some in the provider's billing settings.

### Privacy

To answer you, DevFolio sends your questions, recent chat history, saved preferences, watchlist and portfolio to the AI provider you chose. Looking up a symbol sends it to the data source, and opening a stock asks Clearbit for the company's logo. Your keys, and your email address and sign-in tokens if you use ChatGPT, are stored only on your computer, in `~/.devfolio/`.

At most once a day, DevFolio asks the npm registry for its latest version number, so it can tell you about updates. The request contains nothing about you or how you use DevFolio. To turn it off, set `NO_UPDATE_NOTIFIER=1`.

---

## Features

Everything works without AI unless it says otherwise.

### Stocks

| Feature | What you get |
|---------|-------------|
| **Stock profiles** | Price, chart, valuation, financials and related stocks, plus a short AI take if connected |
| **Comparison** | Up to four stocks side by side, best values starred |
| **Financial statements** | Income, balance sheet and cash flow, yearly or quarterly |
| **Earnings** | Whether past results beat estimates, what analysts expect next, and recent filings |
| **Research reports** | A written report on a company (needs AI) |

### SEC filings

| Feature | What you get |
|---------|-------------|
| **Read filings** | The text of 10-K, 10-Q and 8-K filings in the terminal, with a link to the rest of long ones |
| **Search filings** | Find words in a company's latest filings, after `filings AAPL cache` |

### Market

| Feature | What you get |
|---------|-------------|
| **Market brief** | Indexes, sectors, movers and headlines, plus AI commentary if connected |
| **Pulse** | What is moving now, with limits you set |
| **Live mode** | Quotes that refresh about every 10 seconds |
| **News** | Headlines for the market or one stock, and articles to read in the terminal |
| **Alerts** | Big moves and upcoming earnings, sent to your webhook while DevFolio is open |

### Options, crypto and ETFs

| Feature | What you get |
|---------|-------------|
| **Options chains** | Calls and puts by expiry, with implied volatility, delta, theta and vega |
| **Crypto** | The 50 largest coins |
| **ETF profiles** | Holdings, performance and expense ratios |

### Ask in your own words (needs AI)

| Feature | What you get |
|---------|-------------|
| **Chat** | Ask a question, and the AI can look up current data to answer it |
| **Your choice of AI** | ChatGPT plan, Groq, OpenAI, Anthropic or Ollama |
| **Memory** | Conversations carry on, and DevFolio remembers preferences you mention, such as "I prefer dividend stocks" |

---

## Data Sources

| Data | Source |
|------|--------|
| Stocks, ETFs, options, news | Yahoo Finance, unofficially |
| SEC filings | SEC EDGAR |
| Crypto | CoinGecko |

None of these needs an account or a key.

**Yahoo Finance has no official public API.** DevFolio uses [yahoo-finance2](https://github.com/gadicc/yahoo-finance2), which is not connected to Yahoo. It can stop working at any time, prices can be delayed or wrong, and the data is for personal use only. DevFolio is not investment advice.

---

## Commands Reference

Type `help` in DevFolio for the everyday commands, or `help all` for every one.

<details>
<summary><strong>Market Commands</strong></summary>

| Command | Description |
|---------|-------------|
| `b`, `brief` | Market summary, with AI commentary if connected |
| `pulse` | What is moving right now |
| `pulse set <key> <N>` | Change a limit: `vix`, `drop`, `rise` or `mover` |
| `alert webhook add <url>` | Send alerts to an address of yours |
| `live [SYM...]` | Live mode (10s refresh) |
| `news [SYM]`, `read <N>` | News, read an article |
| `screen <preset>` | Stock screener |

</details>

<details>
<summary><strong>Stock Commands</strong></summary>

| Command | Description |
|---------|-------------|
| `s <SYM> [TF]` | Stock profile with chart, like `s AAPL 1y` |
| `r <SYM>` | AI research report (needs AI) |
| `e <SYM>` | Earnings analysis |
| `fin <SYM> [q]` | Financial statements, yearly or quarterly |
| `hist <SYM> [q]` | Returns, trends and margins over time |
| `cs <S1> <S2>...` | Compare up to four stocks |
| `comps <SYM> [PEERS]` | Size, returns and valuation next to similar companies, or the ones you name |
| `why <SYM>` | Explain price movement (needs AI) |
| `group save <name>` | Save the comparison you just made |
| `groups`, `group load <name>` | List saved comparisons, open one |

</details>

<details>
<summary><strong>Options, Crypto & ETFs</strong></summary>

| Command | Description |
|---------|-------------|
| `options <SYM>` | Options overview |
| `chain <SYM> [date]` | Full options chain |
| `crypto` | Top 50 cryptocurrencies |
| `c <SYM>` | Crypto profile |
| `etf <SYM>` | ETF profile |
| `compare <E1> <E2> [E3]` | Compare two or three ETFs |

</details>

<details>
<summary><strong>Portfolio & SEC</strong></summary>

| Command | Description |
|---------|-------------|
| `w`, `watchlist` | View watchlist |
| `p`, `portfolio` | View portfolio |
| `add <SYM>...`, `rm <SYM>...` | Change your watchlist |
| `add 10 AAPL at 150` | Add shares you own |
| `sold 5 AAPL` | Take out shares you sold |
| `filings <SYM>` | SEC filings |
| `filing <N>` | Read a filing from that list |
| `filings <SYM> cache` | Index the latest filings for search |
| `filings <SYM> search <words>` | Search indexed filings |

</details>

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              DevFolio Architecture                          │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐    │
│  │                         Terminal UI (Ink + React)                    │    │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐   │    │
│  │  │  Views   │ │ Widgets  │ │  Input   │ │  Output  │ │  Layout  │   │    │
│  │  └──────────┘ └──────────┘ └──────────┘ └──────────┘ └──────────┘   │    │
│  └─────────────────────────────────────────────────────────────────────┘    │
│                                     │                                       │
│                    ┌────────────────┴────────────────┐                      │
│                    ▼                                 ▼                      │
│  ┌─────────────────────────────┐    ┌─────────────────────────────────┐    │
│  │      AI Infrastructure      │    │         Data Services           │    │
│  │  ┌───────────────────────┐  │    │  ┌───────────────────────────┐  │    │
│  │  │   Provider Adapters   │  │    │  │    Market Data Service    │  │    │
│  │  │  Groq│OpenAI│Anthropic│  │    │  │  Yahoo Finance│CoinGecko  │  │    │
│  │  └───────────────────────┘  │    │  └───────────────────────────┘  │    │
│  │  ┌───────────────────────┐  │    │  ┌───────────────────────────┐  │    │
│  │  │     Chat Agent        │  │    │  │      SEC EDGAR Service    │  │    │
│  │  │     Tools│Memory      │  │    │  │      Filings│Search       │  │    │
│  │  └───────────────────────┘  │    │  └───────────────────────────┘  │    │
│  │  ┌───────────────────────┐  │    │  ┌───────────────────────────┐  │    │
│  │  │  Sign in with ChatGPT │  │    │  │     Options Service       │  │    │
│  │  │  Paid plan│No API key  │  │    │  │   Chains│Greeks│IV        │  │    │
│  │  └───────────────────────┘  │    │  └───────────────────────────┘  │    │
│  └─────────────────────────────┘    └─────────────────────────────────┘    │
│                    │                                 │                      │
│                    └────────────────┬────────────────┘                      │
│                                     ▼                                       │
│  ┌─────────────────────────────────────────────────────────────────────┐    │
│  │                     Persistence Layer (SQLite)                       │    │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐   │    │
│  │  │Watchlist │ │Portfolio │ │  Memory  │ │   Prefs  │ │ Filings  │   │    │
│  │  └──────────┘ └──────────┘ └──────────┘ └──────────┘ └──────────┘   │    │
│  └─────────────────────────────────────────────────────────────────────┘    │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Key Design Decisions

- **One interface for every AI provider.** Each has a small adapter in `src/ai/providers/`, so features don't depend on which one you use.
- **Different cache times for different data.** Quotes are kept for 10 seconds, news for a minute and price history for five minutes.
- **Filing search on your computer.** Filings are split into passages and searched with SQLite's full-text search (FTS5).

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| **Runtime** | Node.js 20+ |
| **Language** | TypeScript 5.7 |
| **UI Framework** | React 18 + Ink 5 (terminal rendering) |
| **Market Data** | yahoo-finance2, CoinGecko |
| **SEC Data** | SEC EDGAR API |
| **AI Providers** | ChatGPT plan, Groq, OpenAI, Anthropic, Ollama |
| **Database** | SQLite 3 (better-sqlite3) with FTS5 |
| **Validation** | Zod |
| **Build** | tsup (esbuild) |
| **Testing** | Vitest |

---

## Project Structure

```
src/
├── app/                    # Main application + routing
├── ai/                     # AI infrastructure
│   ├── providers/          # ChatGPT, Groq, OpenAI, Anthropic, Ollama
│   ├── client.ts           # Picks the provider to use
│   ├── agent.ts            # Chat agent with tools
│   └── tools.ts            # AI function definitions
├── services/               # Data fetching layer
│   ├── market.ts           # Stocks, quotes, charts
│   ├── options.ts          # Options chains, Greeks
│   ├── sec.ts              # SEC EDGAR integration
│   ├── crypto.ts           # CoinGecko client
│   └── rag/                # Filing search
├── views/                  # Full-page view components
├── components/             # Reusable UI components
├── db/                     # SQLite persistence
│   ├── memory.ts           # Chat memory
│   ├── preferences.ts      # Preference learning
│   ├── portfolio.ts        # Shares you own
│   └── watchlist.ts        # Watchlist
├── alerts/                 # Alert system
├── hooks/                  # React hooks
├── design/                 # Design tokens
└── utils/                  # Utilities
```

---

## Development

```bash
git clone https://github.com/blancas-armando/devfolio.git
cd devfolio
npm install

# Development
npm run dev

# Type check
npm run typecheck

# Test
npm test

# Build
npm run build
```

---

## License

MIT

---

## Why I Built This

I've worked in finance tech for most of my career. When tools like Claude Code and Gemini CLI started gaining traction, I got curious. Why does AI feel *better* in the terminal?

The only way I know how to understand something is to build it. So I picked a domain I know—financial data—and explored what an AI-native terminal experience could look like.

This is what I learned.

### What I Learned Building This

- **Terminal UI Architecture**: Building responsive, stateful UIs with React + Ink pushed me to think differently about component design
- **Multi-Provider AI Abstraction**: Designing a provider-agnostic AI layer with streaming and tool calling
- **Real-World API Integration**: Parsing messy financial data from Yahoo Finance, SEC EDGAR, and CoinGecko
- **RAG Implementation**: Building retrieval-augmented generation for SEC filing search using SQLite FTS5
- **Caching Strategies**: Multi-layer caching with different TTLs for quotes vs fundamentals vs AI responses

---

<p align="center">
  Built by <a href="https://github.com/blancas-armando">Armando Blancas</a>
</p>
