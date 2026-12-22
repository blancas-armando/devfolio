/**
 * CommandInput Component
 *
 * The main input component combining text input,
 * tab completion, and history navigation.
 */

import React, { useMemo, useRef, useState } from 'react';
import { Box as InkBox, Text, useInput, useStdin } from 'ink';
import { InputArea, type BoxWidth } from './InputBox.js';
import { TabCompleter } from './TabCompleter.js';
import { getCompletions } from './completions.js';
import { editLine, lineOf, type Line } from './editLine.js';
import { loadWatchlist, useHistory } from './hooks.js';
import { KeyHintGroup, keyHintPresets } from '../core/KeyHint.js';
import { palette } from '../../design/tokens.js';

// Stable hint arrays to prevent rerenders
const DEFAULT_HINTS = [keyHintPresets.submit, keyHintPresets.tab, keyHintPresets.help];
const CANCEL_HINTS = [keyHintPresets.cancel];

export interface CommandInputProps {
  /** Called when command is submitted */
  onSubmit: (command: string) => void;
  /** Placeholder text */
  placeholder?: string;
  /** Whether input is disabled */
  disabled?: boolean;
  /** Show bordered input box */
  showBorder?: boolean;
  /** Show status hints */
  showHints?: boolean;
  /** Model name to display */
  modelName?: string;
  width?: BoxWidth;
}

type InputState = {
  line: Line;
  /** What the user typed, kept while Tab swaps completions into the line */
  typed: string;
  showCompletions: boolean;
  /** -1 while nothing is picked */
  completionIndex: number;
  /** -1 while not looking at earlier commands */
  historyIndex: number;
  /** The unfinished line to come back to from the history */
  savedInput: string;
};

const EMPTY_INPUT: InputState = {
  line: lineOf(''),
  typed: '',
  showCompletions: false,
  completionIndex: -1,
  historyIndex: -1,
  savedInput: '',
};

const textOf = ({ line }: InputState): string => line.before + line.after;

const completionsFor = (typed: string): string[] => (typed ? getCompletions(typed, loadWatchlist()) : []);

function pickCompletion(state: InputState, completions: string[], step: 1 | -1): InputState {
  if (completions.length === 0) return state;

  const count = completions.length;
  const nothingPicked = state.completionIndex === -1;
  const completionIndex = nothingPicked && step === -1 ? count - 1 : (state.completionIndex + step + count) % count;
  return { ...state, showCompletions: true, completionIndex, line: lineOf(completions[completionIndex]) };
}

/** Step 1 goes to an older command, -1 to a newer one */
function pickHistory(state: InputState, history: string[], step: 1 | -1): InputState {
  const historyIndex = state.historyIndex + step;
  if (historyIndex < -1 || historyIndex >= history.length) return state;

  const savedInput = state.historyIndex === -1 ? textOf(state) : state.savedInput;
  return { ...state, historyIndex, savedInput, line: lineOf(historyIndex === -1 ? savedInput : history[historyIndex]) };
}

export function CommandInput({
  onSubmit,
  placeholder = 'Type command or ask anything...',
  disabled = false,
  showBorder = true,
  showHints = true,
  modelName,
  width = 'standard',
}: CommandInputProps): React.ReactElement {
  const [state, setState] = useState(EMPTY_INPUT);
  // Several keys can arrive before the next render, and each has to see what the one before it did
  const latest = useRef(EMPTY_INPUT);
  const { history, reload: reloadHistory } = useHistory();
  const { isRawModeSupported } = useStdin();

  const completions = useMemo(() => completionsFor(state.typed), [state.typed]);

  const update = (next: InputState): void => {
    latest.current = next;
    setState(next);
  };

  const submit = (): void => {
    const command = textOf(latest.current).trim();
    if (!command || disabled) return;

    onSubmit(command);
    reloadHistory();
    update(EMPTY_INPUT);
  };

  useInput((input, key) => {
    const current = latest.current;

    if (key.return) {
      submit();
    } else if (key.escape) {
      update(current.showCompletions ? { ...current, showCompletions: false, completionIndex: -1 } : EMPTY_INPUT);
    } else if (key.tab) {
      if (!disabled) update(pickCompletion(current, completionsFor(current.typed), key.shift ? -1 : 1));
    } else if (key.upArrow || key.downArrow) {
      if (disabled) return;
      const suggestions = current.showCompletions ? completionsFor(current.typed) : [];
      update(suggestions.length > 0
        ? pickCompletion(current, suggestions, key.upArrow ? -1 : 1)
        : pickHistory(current, history, key.upArrow ? 1 : -1));
    } else {
      const line = editLine(current.line, input, key);
      const text = line.before + line.after;
      update(text === textOf(current)
        ? { ...current, line }
        : { ...EMPTY_INPUT, line, typed: text, showCompletions: text.length > 0 });
    }
  }, { isActive: isRawModeSupported });

  // Build status hints (using stable array reference)
  const statusLeft = showHints ? (
    <KeyHintGroup hints={disabled ? CANCEL_HINTS : DEFAULT_HINTS} />
  ) : null;

  const statusRight = modelName ? (
    <Text color={palette.textTertiary}>{modelName}</Text>
  ) : null;

  const { before, after } = state.line;
  const underCursor = [...after][0] ?? '';

  return (
    <InkBox flexDirection="column">
      {/* Tab completions */}
      <TabCompleter
        completions={completions}
        selectedIndex={state.completionIndex}
        visible={state.showCompletions}
      />

      {/* Input area */}
      <InputArea
        width={width}
        showBorder={showBorder}
        statusLeft={statusLeft}
        statusRight={statusRight}
      >
        <InkBox flexGrow={1}>
          <Text>
            {before}
            <Text inverse>{underCursor || ' '}</Text>
            {after.slice(underCursor.length)}
            {!before && !after && <Text color={palette.textTertiary}>{placeholder}</Text>}
          </Text>
        </InkBox>
      </InputArea>
    </InkBox>
  );
}
