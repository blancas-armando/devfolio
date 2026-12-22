/**
 * ASCIIChart Component
 *
 * Clean ASCII line chart with date labels on x-axis.
 * Uses asciichart library for smooth line rendering.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import asciichart from 'asciichart';
import { palette, semantic } from '../../design/tokens.js';
import { formatMoney } from '../../utils/format.js';
import { samplePoints } from './samplePoints.js';

export interface DataPoint {
  date: Date;
  value: number;
}

export interface ASCIIChartProps {
  /** Data points with dates and values */
  data: DataPoint[];
  /** Chart width in characters */
  width?: number;
  /** Chart height in rows */
  height?: number;
  /** Show date axis labels */
  showDateAxis?: boolean;
  /** Chart title/label */
  label?: string;
  /** Color override (auto-detects trend if not provided) */
  color?: string;
  /** Currency of the values on the price axis */
  currency?: string;
}

// Block characters for sparklines
const BLOCKS = [' ', '\u2581', '\u2582', '\u2583', '\u2584', '\u2585', '\u2586', '\u2587', '\u2588'];

// Format date for x-axis label
function formatDateLabel(date: Date, totalDays: number): string {
  if (totalDays <= 1) {
    return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  if (totalDays > 90) {
    return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  }
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Decimals that keep every label on the axis different: "$1.62", not "$2" five times */
function axisDecimals(values: number[], height: number): number {
  const step = (Math.max(...values) - Math.min(...values)) / height;
  if (step >= 1 || step === 0) return step === 0 ? 2 : 0;
  return Math.max(2, Math.ceil(-Math.log10(step)));
}

export function ASCIIChart({
  data,
  width = 50,
  height = 8,
  showDateAxis = true,
  label,
  color,
  currency = 'USD',
}: ASCIIChartProps): React.ReactElement {
  if (data.length < 2) {
    return (
      <InkBox>
        <Text color={palette.textTertiary}>Insufficient data for chart</Text>
      </InkBox>
    );
  }

  // Determine chart color based on trend
  const trend = data[data.length - 1].value - data[0].value;
  const chartColor = color ?? (trend >= 0 ? semantic.gain : semantic.loss);

  const values = data.map(point => point.value);
  const decimals = axisDecimals(values, height);
  const formatLabel = (value: number): string => formatMoney(value, currency, decimals);
  const labelWidth = Math.max(...values.map(value => formatLabel(value).length));
  const axisWidth = labelWidth + 2; // A space and the axis line
  const chartValues = samplePoints(values, width - axisWidth + 1);

  // Generate chart using asciichart library (clean smooth lines)
  const chart = asciichart.plot(chartValues, {
    height,
    offset: 2, // One cell for the whole label, one for the axis line
    format: (value: number) => formatLabel(value).padStart(labelWidth) + ' ',
  });

  // Generate date axis
  const startDate = data[0].date;
  const endDate = data[data.length - 1].date;
  const totalDays = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
  const startLabel = formatDateLabel(startDate, totalDays);
  const endLabel = formatDateLabel(endDate, totalDays);
  const lineWidth = chartValues.length - 1;
  const dateAxis = `${startLabel} ${endLabel.padStart(lineWidth - startLabel.length - 1)}`;

  return (
    <InkBox flexDirection="column">
      {label && (
        <InkBox marginBottom={1}>
          <Text color={palette.textSecondary}>{label}</Text>
        </InkBox>
      )}

      {/* Chart from asciichart library */}
      <Text color={chartColor}>{chart}</Text>

      {/* Date labels */}
      {showDateAxis && (
        <InkBox>
          <Text color={palette.textTertiary}>{' '.repeat(axisWidth)}{dateAxis}</Text>
        </InkBox>
      )}
    </InkBox>
  );
}

// Simplified sparkline with dates
export interface SparklineWithDatesProps {
  data: DataPoint[];
  width?: number;
  showRange?: boolean;
}

export function SparklineWithDates({
  data,
  width = 20,
  showRange = false,
}: SparklineWithDatesProps): React.ReactElement {
  if (data.length < 2) {
    return <Text color={palette.textMuted}>{'-'.repeat(width)}</Text>;
  }

  const trend = data[data.length - 1].value - data[0].value;
  const color = trend >= 0 ? semantic.gain : semantic.loss;

  const sampledData = samplePoints(data, width);
  const values = sampledData.map(d => d.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  const sparkline = sampledData.map(d => {
    const normalized = (d.value - min) / range;
    const idx = Math.floor(normalized * 7);
    return BLOCKS[idx + 1];
  }).join('');

  return (
    <InkBox>
      <Text color={color}>{sparkline}</Text>
      {showRange && (
        <>
          <Text color={palette.textMuted}> </Text>
          <Text color={palette.textTertiary}>
            ${min.toFixed(0)}-${max.toFixed(0)}
          </Text>
        </>
      )}
    </InkBox>
  );
}

export default ASCIIChart;
