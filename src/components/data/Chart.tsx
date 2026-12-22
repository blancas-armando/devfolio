/**
 * Chart Component
 *
 * ASCII chart wrapper using asciichart library.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import asciichart from 'asciichart';
import { palette, semantic } from '../../design/tokens.js';
import { generateSparkline } from '../../design/symbols.js';
import { samplePoints } from './samplePoints.js';

export interface ChartProps {
  /** Data points */
  data: number[];
  /** Chart width (used to sample data) */
  width?: number;
  /** Chart height in rows */
  height?: number;
  /** Chart color */
  color?: string;
  /** Show axis labels */
  showAxis?: boolean;
  /** Label for the chart */
  label?: string;
  /** Padding */
  padding?: string;
}

export function Chart({
  data,
  width,
  height = 8,
  color,
  showAxis = false,
  label,
  padding = '      ',
}: ChartProps): React.ReactElement {
  if (data.length < 2) {
    return (
      <InkBox>
        <Text color={palette.textTertiary}>Insufficient data for chart</Text>
      </InkBox>
    );
  }

  // Determine color based on trend
  const trend = data[data.length - 1] - data[0];
  const chartColor = color ?? (trend >= 0 ? semantic.gain : semantic.loss);

  const chartData = width ? samplePoints(data, width) : data;

  // Generate ASCII chart
  const chart = asciichart.plot(chartData, {
    height,
    padding,
    format: (x: number) => x.toFixed(2).padStart(8),
  });

  return (
    <InkBox flexDirection="column">
      {label && (
        <InkBox marginBottom={1}>
          <Text color={palette.textSecondary}>{label}</Text>
        </InkBox>
      )}
      <Text color={chartColor}>{chart}</Text>
    </InkBox>
  );
}

// Mini sparkline chart
export interface SparklineProps {
  /** Data points */
  data: number[];
  /** Color */
  color?: string;
  /** Label */
  label?: string;
}

export function Sparkline({
  data,
  color,
  label,
}: SparklineProps): React.ReactElement {
  if (data.length < 2) {
    return <Text color={palette.textTertiary}>-</Text>;
  }

  // Determine color based on trend
  const trend = data[data.length - 1] - data[0];
  const sparkColor = color ?? (trend >= 0 ? semantic.gain : semantic.loss);

  const sparkline = generateSparkline(data);

  return (
    <InkBox>
      {label && (
        <>
          <Text color={palette.textSecondary}>{label} </Text>
        </>
      )}
      <Text color={sparkColor}>{sparkline}</Text>
    </InkBox>
  );
}

// Mini chart in a row (for tables)
export interface InlineChartProps {
  data: number[];
  width?: number;
}

export function InlineChart({
  data,
  width = 10,
}: InlineChartProps): React.ReactElement {
  if (data.length < 2) {
    return <Text color={palette.textMuted}>{'-'.repeat(width)}</Text>;
  }

  const trend = data[data.length - 1] - data[0];
  const color = trend >= 0 ? semantic.gain : semantic.loss;

  return <Text color={color}>{generateSparkline(samplePoints(data, width))}</Text>;
}
