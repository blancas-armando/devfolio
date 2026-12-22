/**
 * What to say when a symbol leads nowhere. It suggests companies, but never picks one for the user.
 */

import { isSymbol, toSymbol } from '../cli/commands.js';
import { findUnknownSymbols, searchSymbol } from '../services/market.js';
import { createErrorBlock, type ErrorOutputBlock } from './types.js';

/** "s goldman sachs": a command that takes a symbol, followed by words that could be a name */
const COMMAND_WITH_NAME = /^(s|stock|fin|financials|statements|hist|history|filings|sec|options|chain|add)\s+(\p{L}[\p{L}.&' -]*)$/iu;

/** Whether the symbol doesn't exist. False when that can't be checked right now. */
async function isUnknown(name: string): Promise<boolean> {
  if (!isSymbol(name)) return true;
  const unknown = await findUnknownSymbols([toSymbol(name)]).catch(() => []);
  return unknown.length > 0;
}

/** "No symbol TESLA. Did you mean TSLA (Tesla, Inc.)?", with the command to type instead */
export async function createUnknownSymbolBlock(name: string, command: string, ending = ''): Promise<ErrorOutputBlock> {
  const problem = `No symbol ${name.toUpperCase()}`;
  const matches = await searchSymbol(name);
  if (matches.length === 0) return createErrorBlock(problem, ['Use the ticker symbol, like NFLX for Netflix']);

  const companies = matches.map(match => `${match.symbol} (${match.name})`).join(' or ');
  return createErrorBlock(`${problem}. Did you mean ${companies}?`, undefined, matches.map(({ symbol }) => `${command} ${symbol}${ending}`));
}

/** For a command that found nothing: the symbol is wrong, or it exists but has no such data */
export async function createNothingFoundBlock(name: string, command: string, noData: string): Promise<ErrorOutputBlock> {
  return await isUnknown(name) ? createUnknownSymbolBlock(name, command) : createErrorBlock(noData);
}

/** For a line that no command accepts, such as "s goldman sachs"; null when it doesn't hold a company name */
export async function findCompanyInLine(line: string): Promise<ErrorOutputBlock | null> {
  const withoutWatchlist = line.replace(/\s+to\s+(?:my\s+|the\s+)?watchlist[.!]?$/i, '');
  const [, command, name] = withoutWatchlist.match(COMMAND_WITH_NAME) ?? [];
  if (!command) return null;

  const block = await createUnknownSymbolBlock(name, command.toLowerCase());
  // Several words without a match are more likely a mistake in the command than a name
  return block.tryCommands || !name.includes(' ') ? block : null;
}
