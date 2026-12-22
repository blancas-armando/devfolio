/**
 * Input Components
 *
 * Components for command input, tab completion,
 * and user interaction.
 */

// Hooks
export { useHistory, type UseHistoryResult } from './hooks.js';

// Completions
export { getCompletions, POPULAR_SYMBOLS, SCREEN_PRESETS } from './completions.js';

// Tab completion components
export {
  TabCompleter,
  VerticalCompleter,
  InlineCompletion,
  type TabCompleterProps,
  type VerticalCompleterProps,
  type InlineCompletionProps,
} from './TabCompleter.js';

// Input box components
export {
  InputBox,
  MinimalInput,
  InputArea,
  type InputBoxProps,
  type MinimalInputProps,
  type InputAreaProps,
} from './InputBox.js';

// Command input
export { CommandInput, type CommandInputProps } from './CommandInput.js';
