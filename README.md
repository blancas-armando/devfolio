<p align="center">
  <strong>A Bloomberg Terminal for your command line.</strong><br/>
  AI-powered financial analysis in a terminal-native interface.
</p>

<p align="center">
  <a href="#installation">Install</a> •
  <a href="#features">Features</a> •
  <a href="#architecture">Architecture</a> •
  <a href="#why-i-built-this">Why I Built This</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/node-%3E%3D20.0.0-brightgreen" alt="Node Version" />
  <img src="https://img.shields.io/badge/typescript-5.7-blue" alt="TypeScript" />
  <img src="https://img.shields.io/badge/license-MIT-green" alt="License" />
</p>

---

<img src="docs/assets/home.png" alt="DevFolio's opening screen: the logo, four starter tips and a command prompt." />

<img src="docs/assets/filings.png" alt="The filings command listing NVIDIA's ten most recent SEC filings, with form, date and size." />

## Why I Built This

I've worked in finance tech for most of my career. When tools like Claude Code and Gemini CLI started gaining traction, I got curious. Why does AI feel *better* in the terminal?

The only way I know how to understand something is to build it. So I picked a domain I know—financial data—and explored what an AI-native terminal experience could look like.

This is what I learned.

### What I Learned Building This

- **Terminal UI Architecture**: Building responsive, stateful UIs with React + Ink pushed me to think differently about component design
- **Multi-Provider AI Abstraction**: Designing a provider-agnostic AI layer with automatic fallback, streaming, and tool calling
- **Real-World API Integration**: Parsing messy financial data from Yahoo Finance, SEC EDGAR, and CoinGecko
- **RAG Implementation**: Building retrieval-augmented generation for SEC filing search using SQLite FTS5
- **Caching Strategies**: Multi-layer caching with different TTLs for quotes vs fundamentals vs AI responses

---

## Features

### Market Intelligence

| Feature | Description |
|---------|-------------|
| **AI Market Brief** | Daily market narrative with indices, sectors, and outlook |
| **Market Pulse** | What is moving now, with limits you set |
| **Alerts** | Big moves and upcoming earnings, sent to your webhook while DevFolio is open |
| **Live Mode** | 10-second quote refresh for active monitoring |
| **News Reader** | Financial news, marked positive or negative by its headline |

### Stock Analysis

| Feature | Description |
|---------|-------------|
| **Stock Profiles** | Company data, ASCII charts, metrics, AI quick takes |
| **Research Reports** | AI-generated deep-dive analysis |
| **Financial Statements** | Income, balance sheet, cash flow |
| **Stock Comparison** | Up to four stocks side by side, best values starred |
| **Earnings Analysis** | Historical earnings + SEC data |

### Options, Crypto, ETFs

| Feature | Description |
|---------|-------------|
| **Options Chains** | Calls and puts by expiry, with implied volatility, delta, theta and vega |
| **Cryptocurrency** | Top 50 via CoinGecko (free, no key) |
| **ETF Profiles** | Holdings, performance, expense ratios |

### SEC Filings

| Feature | Description |
|---------|-------------|
| **Filing Browser** | Read 10-K, 10-Q, 8-K directly in terminal |
| **AI Extraction** | Key section summarization |
| **RAG Search** | Full-text search over filings with FTS5 |

### AI Capabilities

| Feature | Description |
|---------|-------------|
| **Multi-Provider** | ChatGPT plan, Groq, OpenAI, Anthropic, Ollama |
| **Tool Calling** | AI can fetch live data during conversation |
| **Conversational Memory** | Multi-turn context with session persistence |
| **Preference Learning** | AI learns your investment style over time |

---

## Installation

```bash
# Run directly (no install)
npx devfolio-cli

# Or install globally
npm install -g devfolio-cli
```

### Setup

DevFolio works straight away: quotes, charts, news, SEC filings and crypto need no key. AI features use your paid ChatGPT plan or your own key. Type `setup` in DevFolio and pick one.

**ChatGPT plan (no key).** Choose ChatGPT and approve DevFolio in your browser. Requests count toward your plan's limits, which you can manage in [ChatGPT usage settings](https://chatgpt.com/settings/usage). OpenAI does not allow this for free ChatGPT accounts. To sign out, type `setup` and choose ChatGPT again.

**API key.** Any one of these works:

| Provider | Get a key | Environment variable |
|----------|-----------|----------------------|
| **Groq** (free tier, recommended) | [console.groq.com/keys](https://console.groq.com/keys) | `GROQ_API_KEY` |
| **OpenAI** | [platform.openai.com/api-keys](https://platform.openai.com/api-keys) | `OPENAI_API_KEY` |
| **Anthropic** | [console.anthropic.com](https://console.anthropic.com) | `ANTHROPIC_API_KEY` |
| **Ollama** (local, no key) | [ollama.ai](https://ollama.ai), then `ollama pull llama3.2` | `OLLAMA_URL` |

`setup` tests the key with a small request and saves it to `~/.devfolio/.env`. The model in use is shown under the prompt. DevFolio only uses the provider you picked, so a used-up limit never moves your questions to another account. Groq's free tier allows about 10 requests a minute and 100 a day. DevFolio does not read a `.env` file from the folder you start it in.

Prefer environment variables? Export the key before you start DevFolio:

```bash
export OPENAI_API_KEY=your_key_here
devfolio
```

A key saved by `setup` takes priority over an exported one.

An OpenAI API key uses API credit, not your ChatGPT plan. If DevFolio says your account has no credit, add some in the provider's billing settings.

### Privacy

To answer you, DevFolio sends your questions, recent chat history, saved preferences, watchlist and portfolio to the AI provider you chose. Looking up a symbol sends it to the market data source. Your keys, and your email address and sign-in tokens if you use ChatGPT, are stored only on your computer, in `~/.devfolio/`.

---

## Quick Start

```bash
# Start DevFolio
devfolio

# Get AI market analysis
> brief

# Look up a stock with 1-year chart
> s NVDA 1y

# AI research report
> r AAPL

# Compare stocks side by side
> cs AAPL MSFT GOOGL

# Check options chain
> options TSLA

# Read SEC filings
> filings AMZN
> filing 1

# Chat naturally
> what do you think about NVDA given the AI chip competition?
```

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
│  │  │  Tools│Memory│Stream  │  │    │  │    Filings│RAG│Search     │  │    │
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
│  │  │Watchlist │ │Portfolio │ │  Memory  │ │   Prefs  │ │ FTS5/RAG │   │    │
│  │  └──────────┘ └──────────┘ └──────────┘ └──────────┘ └──────────┘   │    │
│  └─────────────────────────────────────────────────────────────────────┘    │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Key Design Decisions

**Multi-Provider AI Abstraction**
```typescript
// Single interface, multiple backends
const response = await aiClient.complete({
  prompt: "Analyze AAPL",
  stream: true,
  tools: [lookupStock, compareStocks]
});
// Works with a ChatGPT plan, Groq, OpenAI, Anthropic, or Ollama
```

**Layered Caching**
```typescript
// Different TTLs for different data types
CACHE_TTL = {
  quote: 10_000,          // 10 seconds (real-time)
  fundamentals: 3600_000, // 1 hour (stable)
  news: 60_000,           // 1 minute
}
```

**RAG for SEC Filings**
```typescript
// Full-text search over chunked filings
const results = await ragSearch({
  query: "revenue guidance",
  symbol: "AAPL",
  limit: 5
});
// Uses SQLite FTS5 for fast retrieval
```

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

## Commands Reference

<details>
<summary><strong>Market Commands</strong></summary>

| Command | Description |
|---------|-------------|
| `b`, `brief` | AI market analysis |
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
| `s <SYM> [TF]` | Stock profile with chart |
| `r <SYM>` | AI research report |
| `e <SYM>` | Earnings analysis |
| `fin <SYM> [q]` | Financial statements, yearly or quarterly |
| `hist <SYM> [q]` | Returns, trends and margins over time |
| `cs <S1> <S2>...` | Compare up to four stocks |
| `comps <SYM> [PEERS]` | Size, returns and valuation next to similar companies, or the ones you name |
| `why <SYM>` | Explain price movement |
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
| `filings <SYM>` | SEC filings |
| `filing <N>` | Read filing |
| `filings <SYM> cache` | Index the latest filings for search |
| `filings <SYM> search <words>` | Search indexed filings |

</details>

---

## Data Sources

All market data is **free** with no API keys required:

| Data | Provider | Cost |
|------|----------|------|
| Stocks, ETFs, Options | Yahoo Finance | Free |
| SEC Filings | SEC EDGAR | Free |
| Cryptocurrency | CoinGecko | Free |

AI features need a paid ChatGPT plan or a key from any supported provider. Groq offers a generous free tier.

---

## Project Structure

```
src/
├── app/                    # Main application + routing
├── ai/                     # AI infrastructure
│   ├── providers/          # ChatGPT, Groq, OpenAI, Anthropic, Ollama
│   ├── client.ts           # Multi-provider orchestrator
│   ├── agent.ts            # Chat agent with tools
│   └── tools.ts            # AI function definitions
├── services/               # Data fetching layer
│   ├── market.ts           # Stocks, quotes, charts
│   ├── options.ts          # Options chains, Greeks
│   ├── sec.ts              # SEC EDGAR integration
│   ├── crypto.ts           # CoinGecko client
│   └── rag/                # RAG for filing search
├── views/                  # Full-page view components
├── components/             # Reusable UI components
├── db/                     # SQLite persistence
│   ├── memory.ts           # Chat memory
│   ├── preferences.ts      # Preference learning
│   └── watchlist.ts        # Portfolio data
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

<p align="center">
  Built by <a href="https://github.com/blancas-armando">Armando Blancas</a>
</p>
