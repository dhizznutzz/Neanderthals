"use client";

import { useState } from "react";

export interface Bar {
  label: string;
  sublabel?: string;
  value: number;
}

const W = 720;
const H = 240;
const PAD = { top: 20, right: 12, bottom: 44, left: 34 };

/** Rounded data-end anchored to the baseline: only the top corners are rounded,
 *  so the bar still reads as sitting on zero. */
function barPath(x: number, y: number, w: number, h: number, r = 4): string {
  const rr = Math.max(0, Math.min(r, w / 2, h));
  return [
    `M ${x} ${y + h}`,
    `L ${x} ${y + rr}`,
    `Q ${x} ${y} ${x + rr} ${y}`,
    `L ${x + w - rr} ${y}`,
    `Q ${x + w} ${y} ${x + w} ${y + rr}`,
    `L ${x + w} ${y + h}`,
    "Z",
  ].join(" ");
}

/** Single-series vertical bars. One series, so no legend — the title names it. */
export function BarChart({
  data,
  color = "var(--panacea-cyan-deep)",
  valueSuffix = "",
}: {
  data: Bar[];
  color?: string;
  valueSuffix?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);

  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const max = Math.max(1, ...data.map((d) => d.value));
  // Round the top of the scale up so gridlines land on whole numbers.
  const niceMax = max <= 4 ? 4 : Math.ceil(max / 4) * 4;
  const step = plotW / Math.max(1, data.length);
  const barW = Math.min(46, step * 0.56);

  const ticks = [0, niceMax / 4, niceMax / 2, (niceMax * 3) / 4, niceMax];

  if (data.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-[var(--panacea-ink-muted)]">
        No data for this range.
      </p>
    );
  }

  return (
    // The SVG scales with its container, so on a narrow screen an 11px label
    // would shrink to about 5px and become unreadable. A min-width plus a scroll
    // container keeps type legible and lets the chart scroll instead of the page.
    <div className="-mx-1 overflow-x-auto px-1">
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-auto w-full min-w-[560px]"
      role="img"
      aria-label={`Bar chart: ${data.map((d) => `${d.label} ${d.value}`).join(", ")}`}
    >
      {/* Recessive grid: present enough to read values off, quiet enough to ignore. */}
      {ticks.map((t) => {
        const y = PAD.top + plotH - (t / niceMax) * plotH;
        return (
          <g key={t}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y}
              y2={y}
              stroke="var(--panacea-line)"
              strokeWidth={1}
            />
            <text
              x={PAD.left - 8}
              y={y + 4}
              textAnchor="end"
              className="fill-[var(--panacea-ink-muted)]"
              style={{ fontSize: 11 }}
            >
              {Math.round(t)}
            </text>
          </g>
        );
      })}

      {data.map((d, i) => {
        const h = (d.value / niceMax) * plotH;
        const x = PAD.left + i * step + (step - barW) / 2;
        const y = PAD.top + plotH - h;
        const active = hover === i;

        return (
          <g
            key={d.label + i}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            {/* Hit target is the whole column, not just the bar. */}
            <rect
              x={PAD.left + i * step}
              y={PAD.top}
              width={step}
              height={plotH}
              fill="transparent"
            />
            {active ? (
              <rect
                x={PAD.left + i * step + 1}
                y={PAD.top}
                width={step - 2}
                height={plotH}
                fill="var(--panacea-tint)"
                rx={6}
              />
            ) : null}

            {d.value > 0 ? (
              <path
                d={barPath(x, y, barW, h)}
                fill={color}
                opacity={hover === null || active ? 1 : 0.55}
              />
            ) : null}

            {/* Direct label only where there is something to read. */}
            {d.value > 0 ? (
              <text
                x={x + barW / 2}
                y={y - 6}
                textAnchor="middle"
                className="fill-[var(--panacea-navy)]"
                style={{ fontSize: 11, fontWeight: 600 }}
              >
                {d.value}
                {valueSuffix}
              </text>
            ) : null}

            <text
              x={PAD.left + i * step + step / 2}
              y={H - PAD.bottom + 18}
              textAnchor="middle"
              className="fill-[var(--panacea-navy)]"
              style={{ fontSize: 11, fontWeight: active ? 600 : 400 }}
            >
              {d.label}
            </text>
            {d.sublabel ? (
              <text
                x={PAD.left + i * step + step / 2}
                y={H - PAD.bottom + 32}
                textAnchor="middle"
                className="fill-[var(--panacea-ink-muted)]"
                style={{ fontSize: 10 }}
              >
                {d.sublabel}
              </text>
            ) : null}
          </g>
        );
      })}

      {/* Baseline sits above the grid so bars read as anchored to zero. */}
      <line
        x1={PAD.left}
        x2={W - PAD.right}
        y1={PAD.top + plotH}
        y2={PAD.top + plotH}
        stroke="var(--panacea-navy)"
        strokeWidth={1}
        opacity={0.25}
      />
    </svg>
    </div>
  );
}
