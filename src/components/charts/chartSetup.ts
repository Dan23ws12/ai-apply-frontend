import { useEffect, useState } from 'react';
import {
  BarElement, CategoryScale, Chart as ChartJS, Filler, Legend, LinearScale, LineElement, PointElement, Tooltip,
  type ChartOptions, type ScriptableContext, type TooltipItem,
} from 'chart.js';

type Item = TooltipItem<'bar' | 'line'>;

ChartJS.register(CategoryScale, LinearScale, BarElement, LineElement, PointElement, Tooltip, Legend, Filler);

/** Colours read from the CSS tokens in index.css, so charts follow light/dark mode. */
export interface ChartTheme {
  series: string[];
  surface: string;
  text: string;
  muted: string;
  grid: string;
  axis: string;
}

function readTheme(): ChartTheme {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    series: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => v(`--series-${i}`)),
    surface: v('--surface'),
    text: v('--text'),
    muted: v('--chart-muted'),
    grid: v('--chart-grid'),
    axis: v('--chart-axis'),
  };
}

/** Re-reads the chart colours when the OS theme or the app's theme setting changes. */
export function useChartTheme(): ChartTheme {
  const [theme, setTheme] = useState(readTheme);
  useEffect(() => {
    const update = () => setTheme(readTheme());
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', update);
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => {
      mq.removeEventListener('change', update);
      observer.disconnect();
    };
  }, []);
  return theme;
}

/** Rounds only the data end of the topmost visible, non-zero segment of a stacked bar. */
export function stackedTopRadius(ctx: ScriptableContext<'bar'>) {
  const { chart, datasetIndex, dataIndex } = ctx;
  for (let i = chart.data.datasets.length - 1; i > datasetIndex; i--) {
    if (chart.isDatasetVisible(i) && Number(chart.data.datasets[i]!.data[dataIndex]) > 0) return 0;
  }
  return { topLeft: 4, topRight: 4, bottomLeft: 0, bottomRight: 0 };
}

/** Shared bar dataset styling: thin bars with a 2px surface gap between stacked segments. */
export function barStyle(color: string, theme: ChartTheme, stacked: boolean) {
  return {
    backgroundColor: color,
    hoverBackgroundColor: color,
    borderColor: theme.surface,
    borderWidth: stacked ? { top: 2, right: 0, bottom: 0, left: 0 } : 0,
    borderSkipped: 'start' as const,
    borderRadius: stacked ? stackedTopRadius : 4,
    maxBarThickness: 28,
    categoryPercentage: 0.7,
    barPercentage: 0.9,
  };
}

export function baseOptions<T extends 'bar' | 'line'>(
  theme: ChartTheme,
  opts: { stacked?: boolean; horizontal?: boolean; formatValue: (n: number) => string; showFooterTotal?: boolean },
): ChartOptions<T> {
  const valueAxis = {
    stacked: opts.stacked,
    beginAtZero: true,
    border: { display: false },
    grid: { color: theme.grid, drawTicks: false },
    ticks: { color: theme.muted, padding: 8, maxTicksLimit: 6, callback: (v: string | number) => opts.formatValue(Number(v)) },
  };
  const categoryAxis = {
    stacked: opts.stacked,
    border: { color: theme.axis },
    grid: { display: false },
    ticks: { color: theme.muted, maxRotation: 0, autoSkipPadding: 12 },
  };
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 300 },
    indexAxis: opts.horizontal ? 'y' : 'x',
    interaction: { mode: 'index', intersect: false, axis: opts.horizontal ? 'y' : 'x' },
    plugins: {
      legend: { display: false }, // HTML legend in ChartCard
      tooltip: {
        backgroundColor: theme.surface,
        titleColor: theme.text,
        bodyColor: theme.text,
        footerColor: theme.text,
        borderColor: theme.axis,
        borderWidth: 1,
        padding: 10,
        boxPadding: 4,
        usePointStyle: true,
        filter: (item: Item) => Number(item.raw) !== 0 || !opts.stacked,
        callbacks: {
          label: (item: Item) => ` ${(item.dataset as { label?: string }).label ? `${(item.dataset as { label?: string }).label}: ` : ''}${opts.formatValue(Number(item.raw))}`,
          footer: opts.showFooterTotal
            ? (items: Item[]) => `Total: ${opts.formatValue(items.reduce((s: number, i: Item) => s + Number(i.raw), 0))}`
            : undefined,
        },
      },
    },
    scales: opts.horizontal ? { x: valueAxis, y: categoryAxis } : { x: categoryAxis, y: valueAxis },
  } as unknown as ChartOptions<T>;
}
