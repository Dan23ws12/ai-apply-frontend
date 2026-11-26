import { useEffect, useMemo, useState } from 'react';
import { Bar, Line } from 'react-chartjs-2';
import { AlertTriangle, CalendarDays, CalendarRange, Coins, FileText, Hash, Loader2, Search, Sparkles, Wallet } from 'lucide-react';
import { getApiSpendByMonth, getSpendingData, type AiAction, type ApiSpendMonth, type Money, type SpendingData } from '../api/spending';
import { useSettings } from '../context/SettingsContext';
import { ChartCard, Meter, type LegendItem } from '../components/charts/ChartCard';
import { barStyle, baseOptions, useChartTheme, type ChartTheme } from '../components/charts/chartSetup';
import {
  ACTION_LABELS, ACTION_ORDER, PROVIDER_LABELS, PROVIDER_ORDER, RANGE_OPTIONS, avgPerApplicationByBucket, compact,
  distinctApplications, groupTotals, isoDay, makeBuckets, rangeDates, searchCredits, sumByBucket, totalTokens, usd,
  type RangeKey,
} from '../utils/spending';

/** Colour follows the usage type (fixed slot), never its rank. "Other" is neutral gray. */
const actionColor = (a: AiAction, t: ChartTheme) => (a === 'OTHER' ? t.muted : t.series[ACTION_ORDER.indexOf(a)]!);

export function SpendingPage() {
  const theme = useChartTheme();
  const [range, setRange] = useState<RangeKey>('30d');
  const [data, setData] = useState<SpendingData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { from, to } = useMemo(() => rangeDates(range), [range]);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    getSpendingData(isoDay(from), isoDay(to)).then(
      (d) => !cancelled && setData(d),
      (e) => !cancelled && setError(e instanceof Error ? e.message : 'Could not load spending data'),
    );
    return () => {
      cancelled = true;
    };
  }, [from, to]);

  return (
    <div className="page page-wide">
      <header className="page-header page-header-row">
        <div>
          <h1>Spending</h1>
          <p className="page-subtitle">AI token usage, job search requests and what they cost. Costs are estimates; your provider invoices are final.</p>
        </div>
        <div className="segmented" role="radiogroup" aria-label="Date range">
          {RANGE_OPTIONS.map((o) => (
            <label key={o.value} className={range === o.value ? 'active' : ''}>
              <input type="radio" name="range" value={o.value} checked={range === o.value} onChange={() => setRange(o.value)} />
              {o.label}
            </label>
          ))}
        </div>
      </header>

      <ApiSpendCards />

      {error ? (
        <p className="banner banner-error" role="alert"><AlertTriangle size={16} /> {error}</p>
      ) : !data ? (
        <div className="center"><Loader2 className="spin" /> <span className="muted">Loading spending…</span></div>
      ) : (
        <SpendingContent data={data} theme={theme} from={from} to={to} />
      )}
    </div>
  );
}

function SpendingContent({ data, theme, from, to }: { data: SpendingData; theme: ChartTheme; from: Date; to: Date }) {
  const { tokenUsage, searchUsage } = data;
  const buckets = useMemo(() => makeBuckets(from, to), [from, to]);
  const per = buckets.size === 'week' ? 'week' : 'day';

  const actions = ACTION_ORDER.filter((a) => tokenUsage.some((r) => r.action === a));
  const actionLegend: LegendItem[] = actions.map((a) => ({ label: ACTION_LABELS[a], color: actionColor(a, theme) }));
  const providers = PROVIDER_ORDER.filter((p) => searchUsage.some((r) => r.provider === p));
  const providerLegend: LegendItem[] = providers.map((p) => ({ label: PROVIDER_LABELS[p], color: theme.series[PROVIDER_ORDER.indexOf(p)]! }));

  // ---- KPIs ----
  const totalCost = tokenUsage.reduce((s, r) => s + (r.estimatedCostUsd ?? 0), 0);
  const tokens = tokenUsage.reduce((s, r) => s + totalTokens(r), 0);
  const apps = distinctApplications(tokenUsage);
  const appRows = tokenUsage.filter((r) => r.applicationId);
  const avgTokensPerApp = apps ? appRows.reduce((s, r) => s + totalTokens(r), 0) / apps : 0;
  const avgCostPerApp = apps ? appRows.reduce((s, r) => s + (r.estimatedCostUsd ?? 0), 0) / apps : 0;
  const credits = searchCredits(searchUsage);

  // ---- Series ----
  const tokensOverTime = sumByBucket(tokenUsage, buckets, (r) => r.action, totalTokens);
  const avgOverTime = avgPerApplicationByBucket(tokenUsage, buckets);
  const requestsOverTime = sumByBucket(searchUsage, buckets, (r) => r.provider, () => 1);
  const creditsOverTime = sumByBucket(searchUsage, buckets, (r) => r.provider, (r) => r.credits);
  const costOverTime = sumByBucket(tokenUsage, buckets, () => 'all' as const, (r) => r.estimatedCostUsd ?? 0).get('all') ?? buckets.keys.map(() => 0);
  const cumulativeCost = costOverTime.reduce<number[]>((acc, v) => [...acc, (acc.at(-1) ?? 0) + v], []);

  const costByAction = groupTotals(tokenUsage, (r) => r.action, (r) => r.estimatedCostUsd ?? 0);
  const callsByAction = groupTotals(tokenUsage, (r) => r.action, () => 1);
  const costByActionSorted = actions.map((a) => [a, costByAction.get(a) ?? 0] as const).sort((x, y) => y[1] - x[1]);
  const costByModel = [...groupTotals(tokenUsage, (r) => r.model, (r) => r.estimatedCostUsd ?? 0)].sort((x, y) => y[1] - x[1]);
  const tokensByModel = groupTotals(tokenUsage, (r) => r.model, totalTokens);

  const stackedBars = (series: Map<string, number[]>, keys: string[], label: (k: string) => string, color: (k: string) => string) => ({
    labels: buckets.labels,
    datasets: keys.map((k) => ({ label: label(k), data: series.get(k) ?? buckets.keys.map(() => 0), ...barStyle(color(k), theme, true) })),
  });

  const bucketTable = (series: Map<string, number[]>, keys: string[], label: (k: string) => string, fmt: (n: number) => string) => ({
    columns: [per === 'week' ? 'Week' : 'Day', ...keys.map(label), 'Total'],
    rows: buckets.labels.map((l, i) => {
      const values = keys.map((k) => series.get(k)?.[i] ?? 0);
      return [l, ...values.map(fmt), fmt(values.reduce((a, b) => a + b, 0))];
    }),
  });

  const budgetsWarning = data.budgets.filter((b) => b.warning);

  return (
    <>
      {budgetsWarning.length > 0 && (
        <div className="banner banner-warning" role="status">
          <AlertTriangle size={18} />
          <span>
            {budgetsWarning.map((b) => `${b.name}: ${b.percentUsed}% of ${usd(b.limitUsd, 0)} used this month`).join(' · ')}
          </span>
        </div>
      )}

      <div className="kpi-grid">
        <Kpi icon={Wallet} label="Estimated AI cost" value={usd(totalCost)} />
        <Kpi icon={Coins} label="Total tokens" value={compact(tokens)} />
        <Kpi icon={Sparkles} label="AI calls" value={tokenUsage.length.toLocaleString()} />
        <Kpi icon={FileText} label="Avg tokens / application" value={compact(avgTokensPerApp)} sub={`${apps.toLocaleString()} application${apps === 1 ? '' : 's'}`} />
        <Kpi icon={Hash} label="Avg cost / application" value={usd(avgCostPerApp, 3)} />
        <Kpi icon={Search} label="Job requests" value={searchUsage.length.toLocaleString()} sub={`${credits.toLocaleString()} credits`} />
      </div>

      <div className="chart-grid">
        <ChartCard
          className="span-2"
          title="Total token usage over time"
          description={`Tokens per ${per} (input, output and prompt cache), by usage type.`}
          legend={actionLegend}
          table={bucketTable(tokensOverTime, actions, (a) => ACTION_LABELS[a as AiAction], compact)}
          height={300}
        >
          <Bar
            data={stackedBars(tokensOverTime, actions, (a) => ACTION_LABELS[a as AiAction], (a) => actionColor(a as AiAction, theme))}
            options={baseOptions<'bar'>(theme, { stacked: true, formatValue: compact, showFooterTotal: true })}
          />
        </ChartCard>

        <ChartCard
          title="Average token usage per application"
          description={`Tokens per application each ${per}, by usage type.`}
          legend={actionLegend}
          table={bucketTable(avgOverTime, actions, (a) => ACTION_LABELS[a as AiAction], compact)}
        >
          <Bar
            data={stackedBars(avgOverTime, actions, (a) => ACTION_LABELS[a as AiAction], (a) => actionColor(a as AiAction, theme))}
            options={baseOptions<'bar'>(theme, { stacked: true, formatValue: compact, showFooterTotal: true })}
          />
        </ChartCard>

        <ChartCard
          title="Job requests over time"
          description={`Job search API requests per ${per}, by provider.`}
          legend={providerLegend}
          table={{
            columns: [per === 'week' ? 'Week' : 'Day', ...providers.flatMap((p) => [`${PROVIDER_LABELS[p]} requests`, `${PROVIDER_LABELS[p]} credits`])],
            rows: buckets.labels.map((l, i) => [
              l,
              ...providers.flatMap((p) => [requestsOverTime.get(p)?.[i] ?? 0, creditsOverTime.get(p)?.[i] ?? 0]),
            ]),
          }}
        >
          <Bar
            data={stackedBars(requestsOverTime, providers, (p) => PROVIDER_LABELS[p as keyof typeof PROVIDER_LABELS], (p) => theme.series[PROVIDER_ORDER.indexOf(p as never)]!)}
            options={baseOptions<'bar'>(theme, { stacked: true, formatValue: (n) => Math.round(n).toLocaleString(), showFooterTotal: true })}
          />
        </ChartCard>

        <ChartCard
          title="Cumulative estimated AI cost"
          description="Running total of estimated AI spending over the selected range."
          table={{
            columns: [per === 'week' ? 'Week' : 'Day', 'Cost', 'Running total'],
            rows: buckets.labels.map((l, i) => [l, usd(costOverTime[i]!), usd(cumulativeCost[i]!)]),
          }}
        >
          <Line
            data={{
              labels: buckets.labels,
              datasets: [{
                label: 'Running total',
                data: cumulativeCost,
                borderColor: theme.series[0],
                backgroundColor: theme.series[0],
                borderWidth: 2,
                pointRadius: 0,
                pointHoverRadius: 5,
                pointHoverBorderColor: theme.surface,
                pointHoverBorderWidth: 2,
              }],
            }}
            options={baseOptions<'line'>(theme, { formatValue: (n) => usd(n, n < 10 ? 2 : 0) })}
          />
        </ChartCard>

        <ChartCard
          title="Estimated cost by usage type"
          description="Which steps of the pipeline cost the most."
          table={{
            columns: ['Usage type', 'Calls', 'Estimated cost', 'Avg per call'],
            rows: costByActionSorted.map(([a, c]) => [ACTION_LABELS[a], callsByAction.get(a) ?? 0, usd(c), usd(c / (callsByAction.get(a) || 1), 4)]),
          }}
          height={240}
        >
          <Bar
            data={{
              labels: costByActionSorted.map(([a]) => ACTION_LABELS[a]),
              datasets: [{
                label: 'Estimated cost',
                data: costByActionSorted.map(([, c]) => c),
                ...barStyle(theme.series[0]!, theme, false),
                backgroundColor: costByActionSorted.map(([a]) => actionColor(a, theme)),
                hoverBackgroundColor: costByActionSorted.map(([a]) => actionColor(a, theme)),
                borderRadius: { topRight: 4, bottomRight: 4, topLeft: 0, bottomLeft: 0 },
              }],
            }}
            options={baseOptions<'bar'>(theme, { horizontal: true, formatValue: (n) => usd(n, n < 10 ? 2 : 0) })}
          />
        </ChartCard>

        <ChartCard
          title="Estimated cost by model"
          description="Which models the AI spending goes to."
          table={{
            columns: ['Model', 'Tokens', 'Estimated cost'],
            rows: costByModel.map(([m, c]) => [m, compact(tokensByModel.get(m) ?? 0), usd(c)]),
          }}
          height={240}
        >
          <Bar
            data={{
              labels: costByModel.map(([m]) => m),
              datasets: [{
                label: 'Estimated cost',
                data: costByModel.map(([, c]) => c),
                ...barStyle(theme.series[0]!, theme, false),
                borderRadius: { topRight: 4, bottomRight: 4, topLeft: 0, bottomLeft: 0 },
              }],
            }}
            options={baseOptions<'bar'>(theme, { horizontal: true, formatValue: (n) => usd(n, n < 10 ? 2 : 0) })}
          />
        </ChartCard>

        <section className="card chart-card">
          <header className="chart-card-header">
            <div>
              <h2 className="section-title">Budgets &amp; quotas this month</h2>
              <p className="muted chart-desc">Monthly spending limits and job search API credits included in your plans.</p>
            </div>
          </header>
          <div className="meter-grid">
            {data.budgets.map((b) => (
              <Meter
                key={b.id}
                label={b.name}
                value={b.spentUsd}
                max={b.limitUsd}
                detail={`${usd(b.spentUsd)} of ${usd(b.limitUsd, 0)} (${b.percentUsed ?? 0}%)`}
                status={b.overLimit ? 'critical' : b.warning ? 'warning' : 'ok'}
              />
            ))}
            {data.searchQuotas.map((q) => (
              <Meter
                key={q.provider}
                label={`${q.service ?? PROVIDER_LABELS[q.provider]} credits`}
                value={q.creditsUsed}
                max={q.includedUnits ?? 0}
                detail={q.includedUnits ? `${q.creditsUsed.toLocaleString()} of ${q.includedUnits.toLocaleString()} credits (${q.percentOfQuota}%)` : `${q.creditsUsed.toLocaleString()} credits (no quota set)`}
                status={(q.percentOfQuota ?? 0) >= 100 ? 'critical' : (q.percentOfQuota ?? 0) >= 80 ? 'warning' : 'ok'}
              />
            ))}
            {data.budgets.length === 0 && data.searchQuotas.length === 0 && <p className="muted">No budgets or quotas set up yet.</p>}
          </div>
        </section>
      </div>
    </>
  );
}

function Kpi({ icon: Icon, label, value, sub }: { icon: typeof Wallet; label: string; value: string; sub?: string }) {
  return (
    <div className="card kpi">
      <span className="kpi-label"><Icon size={16} /> {label}</span>
      <span className="kpi-value">{value}</span>
      {sub && <span className="kpi-sub">{sub}</span>}
    </div>
  );
}

/** Two decimals, in Canadian dollars. */
const cad = (n: number) =>
  n.toLocaleString('en-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Total spent on API calls (Claude API + job search APIs) in CAD for the current month and
 * the current year. Not affected by the date-range filter.
 */
function ApiSpendCards() {
  const { settings } = useSettings();
  const rate = settings.usdToCad;
  const year = new Date().getFullYear();
  const [months, setMonths] = useState<ApiSpendMonth[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getApiSpendByMonth(year).then(
      (m) => !cancelled && setMonths(m),
      (e) => !cancelled && setError(e instanceof Error ? e.message : 'Could not load API spending'),
    );
    return () => {
      cancelled = true;
    };
  }, [year]);

  if (error) return <p className="banner banner-error" role="alert"><AlertTriangle size={16} /> {error}</p>;

  // CAD stays as is, USD is converted; other currencies can't be converted and are reported.
  const unconverted = new Set<string>();
  const toCad = (m: Money) => {
    if (m.currency === 'CAD') return m.amount;
    if (m.currency === 'USD') return m.amount * rate;
    unconverted.add(m.currency);
    return 0;
  };
  const totals = (list: ApiSpendMonth[]) => {
    const claude = list.reduce((s, m) => s + m.claudeUsd * rate, 0);
    const search = list.reduce((s, m) => s + m.jobSearch.reduce((t, p) => t + toCad(p), 0), 0);
    return { claude, search, total: claude + search };
  };

  const now = new Date();
  const monthName = now.toLocaleDateString('en-CA', { month: 'long', year: 'numeric' });
  const current = months ? totals(months.slice(-1)) : null;
  const previous = months && months.length > 1 ? totals(months.slice(-2, -1)) : null;
  const ytd = months ? totals(months) : null;
  const yearSpan = `${new Date(year, 0, 1).toLocaleDateString('en-CA', { month: 'short' })} – ${now.toLocaleDateString('en-CA', { month: 'short' })} ${year}`;

  return (
    <>
      <div className="spend-grid">
        <SpendCard
          icon={CalendarDays}
          title="API spending this month"
          period={monthName}
          t={current}
          extra={previous ? `Last month: ${cad(previous.total)} CAD` : undefined}
        />
        <SpendCard icon={CalendarRange} title="API spending this year" period={yearSpan} t={ytd} />
      </div>
      {months && (
        <p className="spend-note muted">
          Claude API is estimated from token usage; job search APIs are your recorded payments. US dollars converted at
          1 USD = {rate.toFixed(2)} CAD (change it in Settings).
          {unconverted.size > 0 && ` Payments in ${[...unconverted].join(', ')} are not included.`}
        </p>
      )}
    </>
  );
}

function SpendCard({ icon: Icon, title, period, t, extra }: {
  icon: typeof Wallet;
  title: string;
  period: string;
  t: { claude: number; search: number; total: number } | null;
  extra?: string;
}) {
  return (
    <section className="card spend-card" aria-busy={!t}>
      <div className="spend-head">
        <span className="kpi-label"><Icon size={16} /> {title}</span>
        <span className="spend-period">{period}</span>
      </div>
      {t ? (
        <>
          <p className="spend-total">{cad(t.total)} <span className="spend-currency">CAD</span></p>
          <dl className="spend-breakdown">
            <div><dt>Claude API</dt><dd>{cad(t.claude)}</dd></div>
            <div><dt>Job search APIs</dt><dd>{cad(t.search)}</dd></div>
          </dl>
          {extra && <p className="kpi-sub">{extra}</p>}
        </>
      ) : (
        <div className="center"><Loader2 className="spin" size={18} /></div>
      )}
    </section>
  );
}
