// Editor-only markup. The preview uses exactly the same pure model as the engine.
const TemperatureEditor = (() => {
  const esc = (s: string) =>
    String(s).replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const fields = [
    ['start', 'Fresh-set temperature', '°C', -20, 180],
    ['low', 'Working range: from', '°C', 0, 149],
    ['high', 'Working range: to', '°C', 1, 150],
    ['warm', 'Warm-up per eligible lap', '°C / lap', 0, 50],
    ['cool', 'Cooling in pits / neutralisations', '°C / min', 0, 120],
    ['coldWear', 'Maximum extra wear when cold', '%', 0, 200],
    ['hotWear', 'Maximum extra wear when hot', '%', 0, 200]
  ];
  function chart(value: unknown, code: string) {
    const T = TyreWear.Temperature,
      cfg = T.clean(value, [code]),
      s = cfg.tyres[code],
      points = (kind: string) => {
        let t = s.start;
        return [t, ...Array.from({ length: 24 }, () => (t = T.lap(cfg, code, t, kind, 'dry')))];
      };
    const series: [string, string, number[]][] = [
        ['Normal', '#71b0ec', points('normal')],
        ['Full Push', '#ed799e', points('push')],
        ['Full Save', '#54c69e', points('save')]
      ],
      lo = Math.min(0, s.start - 5),
      hi = Math.max(s.high + 20, ...series.flatMap(x => x[2])) + 5;
    const x = (i: number) => 45 + (i * 490) / 24,
      y = (t: number) => 185 - ((t - lo) / (hi - lo)) * 155;
    return `<svg viewBox="0 0 560 225" role="img" aria-label="Simulated tyre warm-up over 24 eligible laps, dry weather. Blue normal, pink push, green save."><rect x="45" y="${y(s.high)}" width="490" height="${y(s.low) - y(s.high)}" fill="currentColor" opacity=".08"/>${[lo, s.low, s.high, hi].map(t => `<path d="M45 ${y(t)}H535" stroke="currentColor" opacity=".15"/><text x="40" y="${y(t) + 4}" text-anchor="end">${Math.round(t)}°</text>`).join('')}${series.map(([_label, color, values]) => `<polyline fill="none" stroke="${color}" stroke-width="3" points="${values.map((t: number, i: number) => x(i) + ',' + y(t)).join(' ')}"/>`).join('')}${[0, 6, 12, 18, 24].map(i => `<text x="${x(i)}" y="207" text-anchor="middle">${i}</text>`).join('')}<text x="290" y="223" text-anchor="middle">Eligible laps · dry conditions</text></svg><div class="tt-legend">${series.map(([label, color, v]) => `<span style="--tt-line:${color}">${label}: ${Math.round(v[24])}°C · temperature modifier ×${T.view(cfg, code, v[24]).multiplier.toFixed(2)}</span>`).join('')}</div><p class="muted">Shaded band: working range. These multipliers show only the extra temperature wear, not total tyre use. Push & Save applies its tyre saving separately: for example, a ×0.70 saving with a ×1.02 cold penalty gives ×0.714 overall (28.6% less wear), before weather and other effects. Push and Save require an active Push & Save System and eligible pace data. This is a gameplay simulation, not a physical measurement.</p>`;
  }
  function html(value: unknown, tyres: unknown, selected = 'M') {
    const catalog = Wx.withTyres(tyres).TYRES,
      cfg = TyreWear.Temperature.clean(
        value,
        catalog.map((x: SF.TyreDef) => x.code)
      ),
      code = catalog.some((x: SF.TyreDef) => x.code === selected) ? selected : catalog[0].code,
      s = cfg.tyres[code];
    return `<div class="tt-editor"><section class="tt-panel"><h4>Ambient conditions</h4><label class="tt-choose">Temperature source<select data-tt-source><option value="weather"${cfg.ambientSource === 'weather' ? ' selected' : ''}>Weather System air temperature</option><option value="manual"${cfg.ambientSource === 'manual' ? ' selected' : ''}>Own temperatures below</option></select></label><p class="muted">Weather mode inherits air temperatures from the active Weather System and converts Fahrenheit to Celsius. The values below are used in manual mode, and dry is the fallback without Weather. The preview uses these values.</p><div class="tt-fields">${Object.entries(
      cfg.ambient
    )
      .map(
        ([k, v]) =>
          `<label>${esc(k[0].toUpperCase() + k.slice(1))}<span><input type="number" data-tt-ambient="${k}" value="${v}" min="-20" max="60" step="0.1" required> °C</span></label>`
      )
      .join(
        ''
      )}</div></section><section class="tt-panel"><label class="tt-choose">Compound<select data-tt-select>${catalog.map((t: SF.TyreDef) => `<option value="${esc(t.code)}"${t.code === code ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label><div class="tt-fields">${fields.map(([k, label, unit, min, max]) => `<label>${label}<span><input type="number" data-tt-code="${esc(code)}" data-tt-key="${k}" value="${s[k]}" min="${min}" max="${max}" step="0.1" required> ${unit}</span></label>`).join('')}</div><p class="muted">Warm-up moves toward the pace target by at most this many degrees each eligible lap. Zero disables that warming or cooling. Extra wear rises gradually outside the working range, capped at the chosen percentage.</p><button type="button" class="btn" data-tt-reset="${esc(code)}">Reset this compound’s temperatures</button></section><section class="tt-panel tt-preview"><h4>Warm-up preview</h4><div id="tt-chart">${chart(cfg, code)}</div></section></div>`;
  }
  return { html, chart };
})();
