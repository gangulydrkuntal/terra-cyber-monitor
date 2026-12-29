import {useEffect, useRef} from 'react';
import * as echarts from 'echarts';

export const INK = {text: '#e8edf5', muted: '#8d99ae', grid: 'rgba(255,255,255,0.07)', axis: 'rgba(255,255,255,0.18)'};

/** Plain text for chart tooltips, as in the map tooltips. */
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

const base = {
  backgroundColor: 'transparent',
  textStyle: {color: INK.text, fontFamily: 'Inter, system-ui, sans-serif'},
  animationDuration: 500,
  tooltip: {backgroundColor: 'rgba(12,18,32,0.96)', borderColor: 'rgba(255,255,255,0.12)', textStyle: {color: INK.text, fontSize: 12}, confine: true},
};

export default function Chart({option, height = 220, onClick, onBrush}) {
  const el = useRef(null), inst = useRef(null), cb = useRef({});
  cb.current = {onClick, onBrush};
  useEffect(() => {
    inst.current = echarts.init(el.current, null, {renderer: 'canvas'});
    inst.current.on('click', p => cb.current.onClick && cb.current.onClick(p));
    inst.current.on('datazoom', () => {
      if (!cb.current.onBrush) return;
      const o = inst.current.getOption(); const dz = o.dataZoom && o.dataZoom[0];
      if (dz) cb.current.onBrush(dz.startValue, dz.endValue);
    });
    const ro = new ResizeObserver(() => inst.current && inst.current.resize());
    ro.observe(el.current);
    return () => { ro.disconnect(); inst.current.dispose(); };
  }, []);
  useEffect(() => { inst.current.setOption({...base, ...option}, {notMerge: true}); }, [option]);
  return <div ref={el} style={{width: '100%', height}} />;
}

export const axisStyle = {
  axisLine: {lineStyle: {color: INK.axis}}, axisTick: {show: false},
  axisLabel: {color: INK.muted, fontSize: 11}, splitLine: {lineStyle: {color: INK.grid}},
};

/** Horizontal bar list; selected categories stay bright, others dim when a selection exists. */
export function barOption(entries, {color = '#338ced', selected, valueName = 'Incidents', fmt = v => v} = {}) {
  const rows = [...entries].reverse();
  return {
    grid: {left: 8, right: 36, top: 4, bottom: 4, containLabel: true},
    tooltip: {...base.tooltip, trigger: 'item', formatter: p => `${esc(p.name)}<br/><b>${fmt(p.value)}</b> ${valueName}`},
    xAxis: {type: 'value', ...axisStyle, axisLabel: {show: false}, splitLine: {show: false}},
    yAxis: {type: 'category', data: rows.map(r => r[0]), ...axisStyle, axisLine: {show: false},
      axisLabel: {color: INK.text, fontSize: 11, width: 150, overflow: 'truncate'}},
    series: [{type: 'bar', barMaxWidth: 14, data: rows.map(r => ({value: r[1], itemStyle: {color, opacity: !selected || !selected.size || selected.has(r[0]) ? 1 : 0.3, borderRadius: [0, 4, 4, 0]}})),
      label: {show: true, position: 'right', color: INK.muted, fontSize: 11, formatter: p => fmt(p.value)}}],
  };
}
