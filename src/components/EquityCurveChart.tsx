import { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';

export interface EquityPoint {
  idx: number;
  drawId: string;
  equity: number;
}

export default function EquityCurveChart({
  data,
  startBankroll,
  height = 240,
}: {
  data: EquityPoint[];
  startBankroll: number;
  height?: number;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hover, setHover] = useState<EquityPoint | null>(null);

  useEffect(() => {
    if (!svgRef.current || data.length < 2) return;
    const width = 760;
    const margin = { top: 14, right: 16, bottom: 26, left: 62 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();

    const x = d3.scaleLinear().domain([0, data.length - 1]).range([0, innerW]);
    const minY = Math.min(startBankroll * 0.9, d3.min(data, (d) => d.equity) ?? 0);
    const maxY = Math.max(startBankroll * 1.1, d3.max(data, (d) => d.equity) ?? startBankroll);
    const y = d3.scaleLinear().domain([minY, maxY]).nice().range([innerH, 0]);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const lastEq = data[data.length - 1].equity;
    const strokeCol = lastEq >= startBankroll ? '#10b981' : '#f43f5e';

    // Gridlines
    g.append('g')
      .call(d3.axisLeft(y).ticks(5).tickSize(-innerW).tickFormat((d) => `₦${d3.format('.2s')(Number(d))}`))
      .call((grp) => grp.select('.domain').remove())
      .call((grp) => grp.selectAll('line').attr('stroke', '#1e293b').attr('stroke-dasharray', '2,2'))
      .call((grp) => grp.selectAll('text').attr('fill', '#64748b').attr('font-size', '10px'));

    // Start bankroll reference line
    g.append('line')
      .attr('x1', 0)
      .attr('x2', innerW)
      .attr('y1', y(startBankroll))
      .attr('y2', y(startBankroll))
      .attr('stroke', '#f59e0b')
      .attr('stroke-dasharray', '4,4')
      .attr('stroke-opacity', 0.65);

    const area = d3.area<EquityPoint>()
      .x((d) => x(d.idx))
      .y0(innerH)
      .y1((d) => y(d.equity))
      .curve(d3.curveMonotoneX);

    const defs = svg.append('defs');
    const grad = defs.append('linearGradient').attr('id', 'eqGrad').attr('x1', '0').attr('y1', '0').attr('x2', '0').attr('y2', '1');
    grad.append('stop').attr('offset', '0%').attr('stop-color', strokeCol).attr('stop-opacity', 0.28);
    grad.append('stop').attr('offset', '100%').attr('stop-color', strokeCol).attr('stop-opacity', 0.0);

    g.append('path').datum(data).attr('fill', 'url(#eqGrad)').attr('d', area);

    const line = d3.line<EquityPoint>()
      .x((d) => x(d.idx))
      .y((d) => y(d.equity))
      .curve(d3.curveMonotoneX);

    g.append('path')
      .datum(data)
      .attr('fill', 'none')
      .attr('stroke', strokeCol)
      .attr('stroke-width', 2)
      .attr('d', line);

    // Interactive hover overlay
    const marker = g.append('circle').attr('r', 4).attr('fill', strokeCol).attr('stroke', '#fff').attr('stroke-width', 1.5).style('display', 'none');

    g.append('rect')
      .attr('width', innerW)
      .attr('height', innerH)
      .attr('fill', 'transparent')
      .on('mousemove', (event) => {
        const [mx] = d3.pointer(event);
        const idx = Math.max(0, Math.min(data.length - 1, Math.round(x.invert(mx))));
        const pt = data[idx];
        if (!pt) return;
        setHover(pt);
        marker.style('display', null).attr('cx', x(pt.idx)).attr('cy', y(pt.equity));
      })
      .on('mouseleave', () => {
        setHover(null);
        marker.style('display', 'none');
      });
  }, [data, startBankroll, height]);

  if (data.length < 2) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-center text-xs text-slate-500">
        Not enough settled trades to render equity curve yet.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-400">D3.js Equity Curve ({data.length - 1} trades)</span>
        <span className="mono-num font-semibold text-slate-200">
          {hover
            ? `Draw #${hover.drawId} → ₦${Math.round(hover.equity).toLocaleString()}`
            : `Latest: ₦${Math.round(data[data.length - 1].equity).toLocaleString()}`}
        </span>
      </div>
      <svg ref={svgRef} viewBox={`0 0 760 ${height}`} className="w-full h-auto overflow-visible rounded-xl border border-slate-800 bg-[#080c14]" />
    </div>
  );
}
