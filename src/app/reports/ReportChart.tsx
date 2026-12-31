import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ChartType } from "@/reports/definition";
import { PREVIOUS_SERIES, type ChartData, type ChartSeries } from "@/reports/present";
import { compactMoney, money, seriesColor } from "./reportFormat";

export interface ChartSelection {
  pointIndex: number;
  /** The clicked series, when the chart has one series per second grouping. */
  series?: ChartSeries;
}

const valueKey = (key: string) => `v_${key}`;
// Recharts sorts legend items by name by default; a constant key keeps data order (stable sort).
const keepOrder = () => 0;

export function ReportChart({
  data,
  chart,
  currency,
  height = 320,
  onSelect,
}: {
  data: ChartData;
  chart: Exclude<ChartType, "table">;
  currency: string;
  height?: number;
  onSelect?: (selection: ChartSelection) => void;
}) {
  const rows = data.points.map((point) => ({
    label: point.label,
    ...Object.fromEntries(Object.entries(point.values).map(([k, v]) => [valueKey(k), v])),
  }));
  const formatValue = (value: unknown) => money(Number(value), currency);
  const tooltip = <Tooltip formatter={formatValue} cursor={{ fillOpacity: 0.1 }} />;
  const axisTick = { fontSize: 12 };
  const showLegend = data.series.length > 1;
  const clickable = onSelect ? "cursor-pointer" : undefined;

  if (chart === "pie" || chart === "donut") {
    const slices = data.points
      .map((point, index) => ({
        index,
        label: point.label,
        color: point.color,
        value: data.series
          .filter((s) => s.key !== PREVIOUS_SERIES)
          .reduce((sum, s) => sum + (point.values[s.key] ?? 0), 0),
      }))
      .filter((slice) => slice.value > 0);
    return (
      <ResponsiveContainer width="100%" height={height}>
        <PieChart>
          <Pie
            data={slices}
            dataKey="value"
            nameKey="label"
            innerRadius={chart === "donut" ? "55%" : 0}
            outerRadius="80%"
            paddingAngle={chart === "donut" ? 1 : 0}
            isAnimationActive={false}
            className={clickable}
            onClick={(_, i) => onSelect?.({ pointIndex: slices[i].index })}
          >
            {slices.map((slice, i) => (
              <Cell key={slice.index} fill={seriesColor("", slice.color, i)} />
            ))}
          </Pie>
          {tooltip}
          <Legend wrapperStyle={{ fontSize: 12 }} itemSorter={keepOrder} />
        </PieChart>
      </ResponsiveContainer>
    );
  }

  if (chart === "line") {
    return (
      <ResponsiveContainer width="100%" height={height}>
        <LineChart
          data={rows}
          className={clickable}
          onClick={(state) => {
            const index = Number(state?.activeTooltipIndex);
            if (Number.isInteger(index) && index >= 0) onSelect?.({ pointIndex: index });
          }}
        >
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="label" tick={axisTick} />
          <YAxis tick={axisTick} width={72} tickFormatter={(v) => compactMoney(v, currency)} />
          {tooltip}
          {showLegend && <Legend wrapperStyle={{ fontSize: 12 }} itemSorter={keepOrder} />}
          {data.series.map((s, i) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={valueKey(s.key)}
              name={s.label}
              stroke={seriesColor(s.key, s.color, i)}
              strokeWidth={2}
              strokeDasharray={s.key === PREVIOUS_SERIES ? "5 4" : undefined}
              dot={rows.length <= 40}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="label" tick={axisTick} />
        <YAxis tick={axisTick} width={72} tickFormatter={(v) => compactMoney(v, currency)} />
        {tooltip}
        {showLegend && <Legend wrapperStyle={{ fontSize: 12 }} itemSorter={keepOrder} />}
        {data.series.map((s, i) => (
          <Bar
            key={s.key}
            dataKey={valueKey(s.key)}
            name={s.label}
            fill={seriesColor(s.key, s.color, i)}
            stackId={chart === "stacked_bar" && s.key !== PREVIOUS_SERIES ? "stack" : undefined}
            isAnimationActive={false}
            className={clickable}
            onClick={(_, index) =>
              onSelect?.({ pointIndex: index, series: s.groupKey === undefined ? undefined : s })
            }
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
