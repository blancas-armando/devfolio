import { useEffect, useReducer } from 'react';
import { useStdout } from 'ink';

export type WindowSize = { columns: number; rows: number };

/** The size of the terminal window; the component redraws when the window is resized */
export function useWindowSize(): WindowSize {
  const { stdout } = useStdout();
  const [, redraw] = useReducer((count: number) => count + 1, 0);

  useEffect(() => {
    // Every panel on screen listens, and Node prints a warning above ten listeners
    stdout.setMaxListeners(0);
    stdout.on('resize', redraw);
    return () => {
      stdout.off('resize', redraw);
    };
  }, [stdout]);

  return { columns: stdout.columns || 80, rows: stdout.rows || 24 };
}
