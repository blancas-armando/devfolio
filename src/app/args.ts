/** Shown above the app when someone types a command after "devfolio" */
export const COMMAND_HINT = 'Commands are typed inside the app, for example: s AAPL';

const helpText = (version: string): string => `DevFolio ${version}: research stocks from your terminal

Usage: devfolio

Commands are typed inside the app. Try "s AAPL" for a stock or "help" for the list.

  -h, --help     Show this help
  -v, --version  Show the version

More: https://github.com/blancas-armando/devfolio`;

/** What to print instead of opening the app, or null to open it */
export function answerArgs(args: string[], version: string): string | null {
  if (args.includes('--help') || args.includes('-h')) return helpText(version);
  if (args.includes('--version') || args.includes('-v')) return version;
  return null;
}
