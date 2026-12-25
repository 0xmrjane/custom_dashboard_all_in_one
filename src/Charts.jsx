import { useEffect, useRef } from 'react';
import { createChart, CrosshairMode } from 'lightweight-charts';

const base = {
  layout: { attributionLogo: false, background: { color: '#161a1e' }, textColor: '#8594aa', fontFamily: 'Inter, Segoe UI, sans-serif', fontSize: 12 },
  grid: { vertLines: { color: '#23282f' }, horzLines: { color: '#23282f' } },
  crosshair: { mode: CrosshairMode.Normal },
  rightPriceScale: { borderColor: '#2b3139' },
  timeScale: { borderColor: '#2b3139', timeVisible: true, rightOffset: 4 },
  handleScroll: true,
  handleScale: true,
};

function useChart(container, createSeries, data, height, precision = 2) {
  const fitted = useRef(false);
  const chartRef = useRef(null);
  const seriesRef = useRef(null);
  useEffect(() => {
    if (!container.current) return;
    const chart = createChart(container.current, { ...base, width: container.current.clientWidth, height });
    chartRef.current = chart;
    seriesRef.current = createSeries(chart);
    seriesRef.current.applyOptions({priceFormat:{type:"price",precision,minMove:10 ** -precision}});
    const resize = new ResizeObserver(() => chart.applyOptions({ width: container.current?.clientWidth || 300 }));
    resize.observe(container.current);
    return () => { resize.disconnect(); chart.remove(); chartRef.current = null; seriesRef.current = null; };
  }, [container, createSeries, height, precision]);
  useEffect(() => {
    if (seriesRef.current && data.length) {
      seriesRef.current.setData(data);
      if (!fitted.current && data.length > 1) {
        chartRef.current?.timeScale().fitContent();
        fitted.current = true;
      }
    }
  }, [data]);
}

const candleSeries = chart => chart.addCandlestickSeries({ upColor: '#0ecb81', downColor: '#f6465d', borderVisible: false, wickUpColor: '#0ecb81', wickDownColor: '#f6465d' });
const equitySeries = chart => chart.addAreaSeries({ lineColor: '#fcd535', topColor: 'rgba(252, 213, 53, .28)', bottomColor: 'rgba(252, 213, 53, .01)', lineWidth: 2, priceFormat: { type: 'price', precision: 2, minMove: 0.01 } });

export function CandleChart({ data, precision }) {
  const container = useRef(null);
  useChart(container, candleSeries, data, 354, precision);
  return <div className="chart" ref={container} role="img" aria-label="กราฟแท่งเทียน" />;
}

export function EquityChart({ points }) {
  const container = useRef(null);
  const data = points.filter(p => Number.isFinite(Number(p.equity)) && p.time_msc).map(p => ({ time: Math.floor(Number(p.time_msc) / 1000), value: Number(p.equity) })).filter((p, i, a) => i === 0 || p.time > a[i - 1].time);
  useChart(container, equitySeries, data, 236);
  return <div className="chart equity-chart" ref={container} role="img" aria-label="กราฟ Equity ของกลยุทธ์ที่เลือก" />;
}
