// vgs-waerme-k-card (27.11.2026, Nutzer: „6 kWh pro K festhalten“; Umbau 28.11.2026: Zeitraum-Knöpfe + Übersichtsleiste wie Daikin-Karte,
// kurze Zeiträume stündlich mit 6-h-Mittel als Fläche (Idee Gemini-Entwurf 72 h, Nutzer: „ruhiger“). Reiter Heizung.
// Zweck: Braucht das Haus so viel Wärme, wie der Spread (Raumsoll − außen) erwarten lässt? Erwartung = k × (Soll F6 − außen).
// Ebenen: oben Temperatur (Spread als Fläche), Mitte gebraucht (Heizkreis + Daikin, Aufteilung im Tooltip), unten Abweichung in %.
// Modus Tage (> 8 Tage sichtbar): Tagesstatistik hk_warmezahler + klima_betrieb_heute (change, Cloud), cmi_t_aussen/cmi_t_raum (mean).
// Modus Stunden (≤ 8 Tage): Stundenmittel hk_leistung + klima_*_leistung_geschatzt; Daikin je Tag auf den Cloud-Tageswert skaliert
//   (Modell lag 25.–27.11. +24 % über Cloud, Gemini-Fund); Fläche = gleitendes 6-h-Mittel (12 h Vorlauf, kein Randfehler), Stunden dünn, Erwartung gestrichelt.
// k, COP, Soll-Verlauf F6 aus sensor.waerme_je_k (packages/waerme_k.yaml). Nur volle Tage im Tagesmodus. Nacht = Sonnenunter- bis -aufgang (München, gerechnet).
// Bedienung = Dashboard-Standard: Knöpfe, Leiste (Rahmen schieben, Griffe), im Diagramm ziehen = zoomen, doppelt tippen = zurück; Touch: tippen = Tooltip auf/zu.
// Selbstprüfung → this.dataset.pruef. Kopie auf der Website (anzeige/lib, Konfiguration nurTage: Tageswerte aus tage.json).
(() => {
  const START = '2026-10-07', LAT = 48.12, LON = 11.5;
  const ID = { hk: 'sensor.hk_warmezahler', kl: 'sensor.klima_betrieb_heute', ta: 'sensor.cmi_t_aussen', ti: 'sensor.cmi_t_raum',
    hkp: 'sensor.hk_leistung', p1: 'sensor.klima_wintergarten_leistung_geschatzt', p2: 'sensor.klima_emil_leistung_geschatzt', p3: 'sensor.klima_dachspitz_leistung_geschatzt' };
  const C = { aus: '#3b82f6', inn: '#ef4444', hk: '#f5a524', dk: '#facc15', plus: '#e11d48', minus: '#16a34a', gl: 'rgba(160,160,170,.16)', mu: 'var(--secondary-text-color,#9ca3af)' };
  const z = (v, d = 1) => v == null || !isFinite(v) ? '–' : Number(v).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const sg = (v) => Math.abs(v) < 0.5 ? '±0' : (v > 0 ? '+' : '−') + z(Math.abs(v), 0);
  const tag = (t) => new Date(t).toLocaleDateString('sv-SE'), WT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const dm = (t) => { const d = new Date(t); return `${d.getDate()}.${d.getMonth() + 1}.`; };
  const H = 36e5, TG = 864e5;
  // Sonnenauf-/-untergang (NOAA vereinfacht), Ortszeit-ms
  const sonne = (d0) => { const d = new Date(d0), n = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / TG);
    const g = 2 * Math.PI / 365 * (n - 1), eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    const de = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    const la = LAT * Math.PI / 180, ha = Math.acos(Math.cos(90.833 * Math.PI / 180) / (Math.cos(la) * Math.cos(de)) - Math.tan(la) * Math.tan(de)) * 180 / Math.PI;
    const mitte = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); return [mitte + (720 - 4 * (LON + ha) - eq) * 6e4, mitte + (720 - 4 * (LON - ha) - eq) * 6e4]; };

  // Sonnenhöhe in Grad (wie vgs_fenster.js „Dämmerung“, 29.09.2026) → Hintergrund nach Sonnenhöhe + Sonnenbogen
  const hoehe = (t, latG, lon) => { const R = Math.PI / 180, LAT = latG * R, n = (t - 946728000000) / TG;
    const L = (280.46 + 0.9856474 * n) * R, G = (357.528 + 0.9856003 * n) * R;
    const la = L + (1.915 * Math.sin(G) + 0.02 * Math.sin(2 * G)) * R, ep = (23.439 - 4e-7 * n) * R;
    const ra = Math.atan2(Math.cos(ep) * Math.sin(la), Math.cos(la)), de = Math.asin(Math.sin(ep) * Math.sin(la));
    const Hh = ((18.697374558 + 24.06570982441908 * n) * 15 + lon) * R - ra;
    return Math.asin(Math.sin(LAT) * Math.sin(de) + Math.cos(LAT) * Math.cos(de) * Math.cos(Hh)) / R; };

  class VgsWaermeK extends HTMLElement {
    setConfig(c) { this._c = c || {}; if (!this.shadowRoot) this.attachShadow({ mode: 'open' }); }
    getCardSize() { return 11; }
    getGridOptions() { return { columns: 'full' }; }
    set hass(h) {
      this._h = h;
      if (!this._ro) { this._ro = new ResizeObserver(() => { const w = this.getBoundingClientRect().width; if (this._T && Math.abs(w - (this._w || 0)) > 20) this._zeichne(); }); this._ro.observe(this); }
      const j = Date.now(), heute = tag(j); if (!this._geladen || j - this._geladen > 30 * 60e3 || this._tag !== heute) { this._geladen = j; this._tag = heute; this._lade(); }
    }
    async _lade() {
      const h = this._h, pf = [], heute0 = new Date(); heute0.setHours(0, 0, 0, 0); const st = new Date(START + 'T00:00:00').toISOString();
      const cfg = (h.states['sensor.waerme_je_k'] || {}).attributes || {};
      const K = Number(cfg.k), COP = Number(cfg.cop_daikin); let SV = cfg.soll_verlauf;
      if (typeof SV === 'string') { try { SV = JSON.parse(SV.replace(/'/g, '"')); } catch (e) { SV = null; } }
      if (!isFinite(K) || !isFinite(COP) || !Array.isArray(SV) || !SV.length) pf.push('sensor.waerme_je_k fehlt/unvollständig');
      let A = {}, B = {}, S = {}, CC = {};
      // 28.11.2026 (Nutzer + Gemini-Entwurf): Stunden mit Cloud-Wert (Jahreszähler Heizen der 3 Daikin, Stunde h+1 gehört zu h, ~1 h Verzug) statt Modell × Tagesfaktor
      const CLH = ['sensor.wintergarten_climatecontrol_jahrlicher_stromverbrauch_heizung', 'sensor.emil_climatecontrol_jahrlicher_stromverbrauch_heizung', 'sensor.dachspitz_climatecontrol_jahrlicher_stromverbrauch_heizung'];
      try { CC = await h.callWS({ type: 'recorder/statistics_during_period', start_time: st, statistic_ids: CLH, period: 'hour', types: ['change'] }); } catch (e) { CC = {}; }
      try {
        [A, B, S] = await Promise.all([
          h.callWS({ type: 'recorder/statistics_during_period', start_time: st, end_time: heute0.toISOString(), statistic_ids: [ID.hk, ID.kl], period: 'day', types: ['change'] }),
          h.callWS({ type: 'recorder/statistics_during_period', start_time: st, end_time: heute0.toISOString(), statistic_ids: [ID.ta, ID.ti], period: 'day', types: ['mean'] }),
          h.callWS({ type: 'recorder/statistics_during_period', start_time: st, statistic_ids: [ID.hkp, ID.p1, ID.p2, ID.p3, ID.ta, ID.ti], period: 'hour', types: ['mean'] })]);
      } catch (e) { pf.push('Daten nicht lesbar: ' + (e.message || e.code || e)); }
      const ms = (p) => typeof p.start === 'number' ? p.start : new Date(p.start).getTime();
      const mapT = (arr, f) => { const m = {}; for (const p of arr || []) { if (p.start == null || ms(p) >= heute0.getTime() || p[f] == null) continue; m[tag(ms(p))] = p[f]; } return m; };
      const mapH = (arr) => { const m = new Map(); for (const p of arr || []) if (p.start != null && p.mean != null) m.set(ms(p), p.mean); return m; };
      const hk = mapT(A[ID.hk], 'change'), kl = mapT(A[ID.kl], 'change'), ta = mapT(B[ID.ta], 'mean'), ti = mapT(B[ID.ti], 'mean');
      const soll = (d) => { let s = null; for (const [ab, w] of SV || []) if (ab <= d) s = Number(w); return s; };
      // Tage
      const T = [];
      for (const d of Object.keys(hk).sort()) {
        if (d < START || ta[d] == null || !(hk[d] > 0)) continue;
        const s = soll(d), dk = (kl[d] || 0) * COP, ist = hk[d] + dk, e = K * (s - ta[d]), t = new Date(d + 'T12:00:00').getTime();
        T.push({ t, d, ta: ta[d], ti: ti[d], soll: s, hk: hk[d], dk, ist, e, p: e > 0 ? (ist / e - 1) * 100 : null });
      }
      // Stunden: Daikin aus Cloud-Stunden (seit 28.11.2026), letzte/laufende Stunde Modell je Tag auf Cloud skaliert
      const Hh = mapH(S[ID.hkp]), P = [ID.p1, ID.p2, ID.p3].map((i) => mapH(S[i])), Ha = mapH(S[ID.ta]), Hi = mapH(S[ID.ti]);
      const modTag = {}; for (const [t] of Hh) { const d = tag(t); let w = 0; for (const m of P) w += (m.get(t) || 0); modTag[d] = (modTag[d] || 0) + w / 1000; }
      const fak = {}; let fLetzt = 1; for (const d of Object.keys(modTag).sort()) { if (kl[d] != null && modTag[d] > 0.5) { fak[d] = Math.max(0.5, Math.min(1.5, kl[d] / modTag[d])); fLetzt = fak[d]; } else fak[d] = fLetzt; }
      const ck = {}; for (const id of CLH) for (const p of (CC[id] || [])) { if (p.change == null || p.start == null) continue; ck[ms(p)] = (ck[ms(p)] || 0) + p.change; }
      const nun = Date.now(), U = [];
      for (const [t, v] of [...Hh].sort((a, b) => a[0] - b[0])) {
        if (!Ha.has(t)) continue; const d = tag(t), s = soll(d); let w = 0; for (const m of P) w += (m.get(t) || 0);
        const c = ck[t + H], cl = c != null && t + 2 * H <= nun;
        const dk = cl ? Math.max(0, c) * COP : w / 1000 * fak[d] * COP; U.push({ t: t + H / 2, d, ta: Ha.get(t), ti: Hi.get(t), soll: s, hk: v, dk, ist: v + dk, e: 0, q: cl ? 'cloud' : 'modell' });
      }
      for (const u of U) u.e = K / 24 * (u.soll - u.ta); // kW je Stunde = k [kWh/K·Tag] ÷ 24 × Spread
      for (let i = 0; i < U.length; i++) { let a = 0, b = 0, c = 0, n = 0; for (let j = i; j >= 0 && U[i].t - U[j].t < 6 * H - 1; j--) { a += U[j].ist; b += U[j].e; c += U[j].dk; n++; } U[i].g = a / n; U[i].gd = c / n; U[i].ge = b / n; U[i].p = U[i].ge > 0 ? (U[i].g / U[i].ge - 1) * 100 : null; U[i].p1 = U[i].e > 0 ? (U[i].ist / U[i].e - 1) * 100 : null; }
      // Selbstprüfung
      for (const r of T) { if (r.hk < 0 || r.dk < 0) pf.push(dm(r.t) + ' Teil < 0'); if (Math.abs(r.hk + r.dk - r.ist) > 0.01) pf.push(dm(r.t) + ' Summe ≠ Teile'); if (r.ist > 300) pf.push(dm(r.t) + ' > 300 kWh'); if (r.soll == null) pf.push(dm(r.t) + ' kein Soll'); }
      for (const u of U.slice(-72)) if (u.ist > 15 || u.ist < 0) { pf.push('Stunde unplausibel ' + new Date(u.t).toLocaleString('de-DE')); break; }
      if (T.length < 2) pf.push('zu wenige Tage (' + T.length + ')');
      this._T = T; this._U = U; this._K = K; this._COP = COP; this._ab = cfg.ab || '2026-10-23'; this._pf = pf;
      const t1 = U.length ? U[U.length - 1].t + H / 2 : Date.now(), t0 = T.length ? T[0].t - TG / 2 : t1 - 30 * TG;
      this._g0 = t0; this._g1 = t1;
      if (!this._von || this._bis >= (this._altG1 || t1) - H) { const w = this._bis && this._von ? this._bis - this._von : (Number(this._c.tage) > 0 ? Number(this._c.tage) * TG : t1 - t0); this._bis = t1; this._von = Math.max(t0, t1 - w); }
      this._altG1 = t1;
      this._zeichne();
    }
    _setze(w) { this._bis = this._g1; this._von = Math.max(this._g0, this._g1 - (w || (this._g1 - this._g0))); this._zeichne(); }
    _zeichne() {
      const Sh = this.shadowRoot; if (!Sh) return; const pf = (this._pf || []).slice();
      const css = `<style>:host{display:block;height:100%}ha-card{display:flex;flex-direction:column;height:100%;padding:12px 16px 10px;box-sizing:border-box;position:relative}
        .kopf{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px}
        
        /* Zeitwahl-Stil (01.12.2026) – gleicher Block in jeder Karte mit Zeitknöpfen, bei Änderung überall gleich ändern */
        .zw{display:flex;flex-wrap:wrap;align-items:center;gap:4px}.zw>span{display:flex;flex-wrap:wrap;align-items:center;gap:4px}.zw button{font:500 12px system-ui,-apple-system,sans-serif;line-height:1.35;padding:4px 10px;border-radius:999px;border:1px solid #3a3a40;background:transparent;color:var(--primary-text-color,#e5e7eb);cursor:pointer}
        .zw button[aria-pressed=true]{background:#facc15;color:#111;border-color:#facc15}.zw button.pf{padding:4px 9px;color:var(--secondary-text-color,#9ca3af)}.zw button:disabled{opacity:.35;cursor:default}
        .zw button.zb{color:#facc15;border-color:#facc15}.zw .zt{color:var(--secondary-text-color,#9ca3af);font-size:12.5px;margin-left:6px}
        .k{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:2px 0 8px}.k>div{background:rgba(127,127,127,.10);border-radius:10px;padding:8px 10px}
        .k span{display:block;font-size:12px;color:${C.mu};line-height:1.4;white-space:nowrap}.k b{display:block;font-size:20px;line-height:1.3;white-space:nowrap;font-variant-numeric:tabular-nums}
        .g{flex:1 1 auto}svg{display:block;font-family:system-ui,sans-serif}#g{touch-action:pan-y}#u{width:100%;height:auto;touch-action:none;margin-top:2px}
        .ax{fill:${C.mu};font-size:11px;font-variant-numeric:tabular-nums}
        .tt{fill:${C.mu};font-size:11.5px}.ad{fill:var(--primary-text-color,#e5e7eb);font-size:12px;font-weight:600}
        .leg{display:flex;flex-wrap:wrap;gap:2px 14px;font-size:12.5px;margin-top:6px}.leg span{white-space:nowrap}.leg i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:5px;vertical-align:-2px}
        .hw{font-size:12px;color:${C.mu};margin-top:6px;line-height:1.45}
        #tip{position:absolute;pointer-events:none;background:rgba(20,20,22,.96);color:#fff;border:1px solid #3f3f46;border-radius:8px;padding:7px 10px;font-size:12.5px;line-height:1.5;display:none;white-space:nowrap;box-shadow:0 6px 20px rgba(0,0,0,.35);z-index:3;font-variant-numeric:tabular-nums}
        @media (max-width:560px){.k b{font-size:17px}.k span{font-size:11px}.k>div{padding:7px 8px}}
        @media (max-width:420px){.k>div{min-width:0}.k span{white-space:normal}}   /* 04.12.2026: Website iPhone stand die 3. Kachel 13 px über (UI-Check Querscrollen) */</style>`;
      if (!this._T || !this._T.length) { Sh.innerHTML = css + `<ha-card><div class="hw">${pf.length ? pf.join(' · ') : 'lädt …'}</div></ha-card>`; this.dataset.pruef = pf.length ? pf.join(' · ') : 'lädt'; return; }
      if (!Sh.getElementById('g')) {
        Sh.innerHTML = css + `<ha-card><div class="kopf zw"><span class="btn" id="btn"></span><span id="zr"></span><span class="zt" id="unt"></span></div><div class="k" id="k"></div><div class="g"><svg id="g"></svg></div>
          <svg id="u" viewBox="0 0 1000 46"></svg><div class="leg" id="leg"></div><div class="hw" id="hw"></div><div id="tip"></div></ha-card>`;
        this._bind();
      }
      const $ = (i) => Sh.getElementById(i), t0 = this._von, t1 = this._bis, span = t1 - t0, std = !this._c.nurTage && span <= 8 * TG + H;   // nurTage (Website 03.12.2026): nur Tageswerte, kein 72 h
      const R = std ? this._U.filter((r) => r.t >= t0 - H && r.t <= t1 + H) : this._T.filter((r) => r.t >= t0 - TG / 2 && r.t <= t1 + TG / 2);
      const wpx = this._w = this.getBoundingClientRect().width || 900, schmal = wpx < 600;
      // Maße/Stil nach Gemini-Entwurf 72 h (Nutzer 28.11.: „sieht noch besser aus“): Ebenen-Titel, Nacht nur in den Ebenen, Tag-Strich oben, Achse Uhrzeit + Tag
      const W = Math.max(320, Math.round(wpx - 32)), L = 44, Rr = 26, T0 = std ? 40 : 22, HT = schmal ? 112 : 118, GT = 24, T = T0 + HT + GT, H1 = schmal ? 174 : 182, G = 26, H2 = schmal ? 86 : 84;
      const T2 = T + H1 + G, HB = T2 + H2, X = (t) => L + (t - t0) / span * (W - L - Rr);
      const tmin = Math.min(...R.map((r) => r.ta)) < -5 ? -10 : -5, tmax = 25, YT = (v) => T0 + HT - (v - tmin) / (tmax - tmin) * HT;
      const mx = Math.max(...R.map((r) => std ? Math.max(r.ist, r.ge) : Math.max(r.ist, r.e))), ymx = std ? Math.max(8, Math.ceil(mx / 2) * 2) : Math.max(160, Math.ceil(mx / 40) * 40), ys = std ? 2 : 40;
      const Y = (v) => T + H1 - Math.max(0, v) / ymx * H1, pm = 35, c2 = T2 + H2 / 2, Y2 = (v) => c2 - Math.max(-pm, Math.min(pm, v)) / pm * (H2 / 2);
      const n = R.length, line = (f, yf) => R.map((r, i) => (i ? 'L' : 'M') + X(r.t).toFixed(1) + ',' + yf(f(r)).toFixed(1)).join('');
      const back = (f, yf) => R.map((r, i) => i).reverse().map((i) => 'L' + X(R[i].t).toFixed(1) + ',' + yf(f(R[i])).toFixed(1)).join('');
      const fl = (f, yf, yb) => `${line(f, yf)}L${X(R[n - 1].t).toFixed(1)},${yb}L${X(R[0].t).toFixed(1)},${yb}Z`, tit = (y, a, b) => `<text class="tt" x="${L}" y="${y}">${schmal ? b : a}</text>`;
      let s = `<defs><linearGradient id="gh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.hk}" stop-opacity=".6"/><stop offset="1" stop-color="${C.hk}" stop-opacity=".28"/></linearGradient>
        <clipPath id="ob2"><rect x="${L}" y="${T2}" width="${W - L - Rr}" height="${H2 / 2}"/></clipPath><clipPath id="un2"><rect x="${L}" y="${c2}" width="${W - L - Rr}" height="${H2 / 2}"/></clipPath><clipPath id="fe"><rect x="${L}" y="0" width="${W - L - Rr}" height="${HB}"/></clipPath></defs>`;
      // 28.11.2026 ~01:50 (Nutzer, Variante C): blauer Tag/Nacht-Verlauf, aber dunkel (Nacht rgb 14/17/28 → Tag 32/38/56) + kräftigere Flächen – vorher B/hell ließ Flächen verschwimmen.
      // Tag/Nacht (Stundenmodus) wie vgs_fenster.js: Hintergrund der drei Ebenen nach Sonnenhöhe (Nacht bläulich dunkel, Tag heller, −6° … +6°),
      // Sonnenbogen über der Temperatur (Horizont = Grundlinie, 65° = volle Höhe) + Auf-/Untergangszeit ab 110 px je Tag
      if (std) { const lat = ((this._h.config || {}).latitude) ?? LAT, lon = ((this._h.config || {}).longitude) ?? LON, N = Math.min(400, Math.max(40, Math.round((W - L - Rr) / 4))), pts = [];
        let st = ''; for (let i = 0; i <= N; i++) { const t = t0 + span * i / N, hh = hoehe(t, lat, lon); pts.push([X(t), hh]);
          const q = Math.min(Math.max((hh + 6) / 12, 0), 1), sm = q * q * (3 - 2 * q), col = [20 + 22 * sm, 27 + 35 * sm, 54 + 50 * sm].map(Math.round);
          st += `<stop offset="${(i / N).toFixed(4)}" stop-color="rgb(${col})"/>`; }
        s += `<defs><linearGradient id="dn" x1="${L}" x2="${W - Rr}" y1="0" y2="0" gradientUnits="userSpaceOnUse">${st}</linearGradient></defs>`;
        { let st2 = ''; for (let i = 0; i <= N; i++) { const hh = pts[i][1], q = Math.min(Math.max((hh + 6) / 12, 0), 1), sm = q * q * (3 - 2 * q); st2 += `<stop offset="${(i / N).toFixed(4)}" stop-color="rgb(${[14 + 18 * sm, 17 + 21 * sm, 28 + 28 * sm].map(Math.round)})"/>`; }
          s += `<defs><linearGradient id="dn2" x1="${L}" x2="${W - Rr}" y1="0" y2="0" gradientUnits="userSpaceOnUse">${st2}</linearGradient></defs>`;
          for (const [y, h] of [[T0, HT], [T, H1], [T2, H2]]) s += `<rect x="${L}" y="${y}" width="${W - L - Rr}" height="${h}" fill="url(#dn2)"/>`; }
        const Y0 = T0 - 2, BH = 16, YS = (hh) => Y0 - Math.max(hh, 0) / 65 * BH; let dp = `M${pts[0][0].toFixed(1)} ${Y0}`;
        for (const [x, hh] of pts) dp += `L${x.toFixed(1)} ${YS(hh).toFixed(1)}`; dp += `L${pts[pts.length - 1][0].toFixed(1)} ${Y0}Z`;
        s += `<line x1="${L}" x2="${W - Rr}" y1="${Y0}" y2="${Y0}" stroke="#e5e7eb" stroke-opacity=".15"/><path d="${dp}" fill="#facc15" fill-opacity=".28" stroke="#fbbf24" stroke-width="1.2" stroke-opacity=".8" stroke-linejoin="round"/>`;
        const tagB = (W - L - Rr) / (span / TG), kurz = tagB < 180;
        if (tagB >= 110) for (let i = 1; i < pts.length; i++) { const [xa, ha] = pts[i - 1], [xb, hb] = pts[i]; if ((ha < 0) === (hb < 0)) continue;
          const x = xa + (xb - xa) * ha / (ha - hb), auf = hb >= 0, t = t0 + (x - L) / (W - L - Rr) * span, hm = new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
          s += `<text x="${(x + (auf ? -4 : 4)).toFixed(1)}" y="${Y0 - 2}" fill="#fbbf24" fill-opacity=".85" font-size="${kurz ? 9 : 10}px" text-anchor="${auf ? 'end' : 'start'}">${auf ? (kurz ? '↑' : '☀↑ ') : ''}${hm}${auf ? '' : (kurz ? '↓' : ' ↓')}</text>`; } }
      // Mitternacht
      const mn = []; for (let d = new Date(t0); ;) { d = new Date(d); d.setHours(24, 0, 0, 0); if (d.getTime() >= t1) break; mn.push(d.getTime()); }
      if (std) for (const m of mn) s += `<line x1="${X(m).toFixed(1)}" x2="${X(m).toFixed(1)}" y1="${T0}" y2="${HB}" stroke="rgba(156,163,175,.30)" stroke-dasharray="3 4"/>`;
      // Ebene 1: Temperatur
      for (let v = tmin; v <= tmax; v += 5) s += `<line x1="${L}" x2="${W - Rr}" y1="${YT(v)}" y2="${YT(v)}" stroke="${v === 0 ? 'rgba(200,205,212,.72)' : C.gl}" stroke-width="${v === 0 ? 1.3 : 1}" ${v % 10 && v ? 'opacity=".55"' : ''}/>` + (!schmal || v % 10 === 0 || v === tmin ? `<text class="ax" x="${L - 6}" y="${YT(v) + 3.5}" text-anchor="end">${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}°</text>` : '');
      s += tit(std ? 12 : T0 - 9, `Temperatur (°C, ${std ? 'Stundenmittel' : 'Tagesmittel'}) · blaue Fläche = Spread (Raumsoll − außen)`, 'Temperatur · Fläche = Spread');
      s += `<g clip-path="url(#fe)"><path d="${line((r) => r.soll, YT)}${back((r) => r.ta, YT)}Z" fill="${C.aus}" opacity=".32"/>`;
      s += `<path d="${line((r) => r.ta, YT)}" fill="none" stroke="${C.aus}" stroke-width="1.9" stroke-linejoin="round"/>`;
      if (R.every((r) => r.ti != null)) s += `<path d="${line((r) => r.ti, YT)}" fill="none" stroke="${C.inn}" stroke-width="1.6" stroke-linejoin="round"/>`;
      s += `<path d="${line((r) => r.soll, YT)}" fill="none" stroke="${C.inn}" stroke-width="1.2" stroke-dasharray="5 4" opacity=".78"/></g>`;
      // Ebene 2: Wärme
      for (let v = 0; v <= ymx; v += ys) s += `<line x1="${L}" x2="${W - Rr}" y1="${Y(v)}" y2="${Y(v)}" stroke="${C.gl}"/><text class="ax" x="${L - 6}" y="${Y(v) + 3.5}" text-anchor="end">${v}</text>`;
      s += std ? tit(T - 8, 'Wärme ins Haus (kW) · 6-h-Mittel gegen Erwartung (dünn: Stundenwerte)', 'Wärme (kW) · 6-h-Mittel gegen Erwartung') : tit(T - 8, 'Wärme ins Haus (kWh je Tag) · gebraucht gegen Erwartung', 'Wärme (kWh je Tag) gegen Erwartung');
      const F = std ? (r) => r.g : (r) => r.ist;
      s += `<g clip-path="url(#fe)"><path d="${fl(F, Y, Y(0))}" fill="url(#gh)"/>`;
      // 03.12.2026 (Gemini-Entwurf Website, Nutzer ok): Daikin-Anteil oben auf der Fläche gelb – ersetzt auf der Website „Wer hilft der WP?“
      const D = std ? (r) => r.gd || 0 : (r) => r.dk || 0;
      if (R.some((r) => D(r) > 0.05)) s += `<path d="${line(F, Y)}${back((r) => Math.max(0, F(r) - D(r)), Y)}Z" fill="${C.dk}" fill-opacity=".55"/>`;
      if (std) s += `<path d="${line((r) => r.ist, Y)}" fill="none" stroke="${C.hk}" stroke-width="1.2" stroke-linejoin="round" opacity=".34"/>`;
      s += `<path d="${line(F, Y)}" fill="none" stroke="${C.hk}" stroke-width="2" stroke-linejoin="round"/>`;
      s += `<path d="${line((r) => std ? r.ge : r.e, Y)}" fill="none" stroke="rgba(229,231,235,.86)" stroke-width="1.4" stroke-dasharray="5 4" stroke-linejoin="round"/>`;
      s += '</g>';
      // Ebene 3: Abweichung
      s += `<rect x="${L}" y="${Y2(10)}" width="${W - L - Rr}" height="${Y2(-10) - Y2(10)}" fill="rgba(160,160,170,.11)"/>`;
      for (const v of [-30, -10, 0, 10, 30]) s += `<line x1="${L}" x2="${W - Rr}" y1="${Y2(v)}" y2="${Y2(v)}" stroke="${v === 0 ? 'rgba(200,205,212,.45)' : C.gl}" ${v ? 'stroke-dasharray="2 4"' : 'stroke-width="1.1"'}/>` + (v % 30 === 0 ? `<text class="ax" x="${L - 6}" y="${Y2(v) + 3.5}" text-anchor="end">${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}&nbsp;%</text>` : '');
      s += std ? tit(T2 - 8, 'Abweichung von der Erwartung (%) · 6-h-Mittel (dünn: Stundenwerte)', 'Abweichung · 6-h-Mittel (dünn: 1 h)') : tit(T2 - 8, 'Abweichung von der Erwartung (%) · je Tag', 'Abweichung je Tag');
      const Pp = (r) => r.p == null ? 0 : r.p, pa = fl(Pp, Y2, c2);
      s += `<g clip-path="url(#fe)"><path d="${pa}" fill="${C.plus}" opacity=".58" clip-path="url(#ob2)"/><path d="${pa}" fill="${C.minus}" opacity=".58" clip-path="url(#un2)"/>`;
      if (std) s += `<path d="${line((r) => r.p1 == null ? 0 : r.p1, Y2)}" fill="none" stroke="rgba(209,213,219,.30)" stroke-width="1.2" stroke-linejoin="round"/>`;
      s += `<path d="${line(Pp, Y2)}" fill="none" stroke="rgba(229,231,235,.65)" stroke-width="1.2" stroke-linejoin="round"/></g>`;
      // Achse unten
      const spanT = span / TG;
      if (std) {
        const hs = schmal ? 12 : spanT <= 3.5 ? 6 : 12;
        for (let t = new Date(t0).setMinutes(0, 0, 0); t <= t1; t += H) { const h = new Date(t).getHours(); if (h && h % hs === 0 && X(t) > L + 10 && X(t) < W - Rr - 10) s += `<line x1="${X(t)}" x2="${X(t)}" y1="${HB}" y2="${HB + 4}" stroke="${C.gl}"/><text class="ax" x="${X(t)}" y="${HB + 15}" text-anchor="middle">${String(h).padStart(2, '0')}:00</text>`; }
        const bd = [t0, ...mn, t1]; for (let k = 0; k < bd.length - 1; k++) { if (bd[k + 1] - bd[k] < 6 * H) continue; const d = new Date(bd[k] + H); s += `<text class="ad" x="${X((bd[k] + bd[k + 1]) / 2)}" y="${HB + 30}" text-anchor="middle">${schmal && spanT > 3.5 ? d.getDate() + '.' : WT[d.getDay()] + ' ' + dm(d)}</text>`; }
      } else for (const m of mn) { const d = new Date(m), x = X(m), zeig = spanT <= 45 ? [1, 8, 15, 22].includes(d.getDate()) : d.getDate() === 1 || d.getDate() === 15;
        if (zeig && x > L + 14 && x < W - Rr - 14) s += `<line x1="${x}" x2="${x}" y1="${HB}" y2="${HB + 4}" stroke="${C.gl}"/><text class="ax" x="${x}" y="${HB + 15}" text-anchor="middle">${dm(d)}</text>`; }
      for (let i = 1; i < n; i++) if (R[i - 1].soll !== R[i].soll) s += `<line x1="${X(R[i].t)}" x2="${X(R[i].t)}" y1="${T0}" y2="${HB}" stroke="${C.mu}" stroke-dasharray="3 4" opacity=".7"/><text class="ax" x="${X(R[i].t) + 5}" y="${T + 12}">Soll ${z(R[i].soll, R[i].soll % 1 ? 1 : 0)}</text>`;
      // Punkte mit Zahl am rechten Rand (nur wenn bis jetzt)
      const dot = (x, y, f, t, r = 17) => `<g pointer-events="none"><circle cx="${x}" cy="${y}" r="${r}" fill="${f}" stroke="#fff" stroke-width="2"/><text x="${x}" y="${y + 3.5}" text-anchor="middle" fill="${f === C.hk ? '#111' : '#fff'}" font-size="10.5" font-weight="700">${t}</text></g>`;
      const zl = R[n - 1];
      if (t1 >= this._g1 - H) s += dot(X(zl.t), YT(zl.ta), C.aus, z(zl.ta) + '°') + dot(X(zl.t), Y(F(zl)), C.hk, std ? z(F(zl)) : z(F(zl), 0)) + (zl.p != null ? dot(X(zl.t), Y2(zl.p), zl.p >= 0 ? C.plus : C.minus, sg(zl.p) + '%', 15) : '');
      s += `<rect id="sel" y="${T}" height="${H1}" fill="rgba(250,204,21,.12)" stroke="#facc15" display="none"/><line id="cur" y1="${T0}" y2="${HB}" stroke="var(--primary-text-color)" stroke-opacity=".35" display="none"/>`;
      const HG = HB + (std ? 36 : 22), svg = $('g'); svg.setAttribute('width', W); svg.setAttribute('height', HG); svg.setAttribute('viewBox', `0 0 ${W} ${HG}`); svg.innerHTML = s;
      this._geo = { W, L, Rr, t0, t1, R, std, X };
      // Kacheln: sichtbarer Zeitraum · letzte 24 h (Stunden) bzw. 7 Tage · gestern
      const sum = (a, f) => a.reduce((x, r) => x + f(r), 0), fak = std ? 1 : 1;
      const imZ = std ? this._U.filter((r) => r.t >= t0 && r.t <= t1) : this._T.filter((r) => r.t >= t0 && r.t <= t1);
      const lz = std ? (this._U.slice(-24)) : this._T.slice(-7), gT = this._T[this._T.length - 1];
      const nZ = std ? Math.round(imZ.length) + ' h' : imZ.length + ' Tage';
      const kach = [[`Zeitraum (${nZ})`, imZ, std], [std ? 'letzte 24 Stunden' : 'letzte 7 Tage', lz, std], std ? ['letzte 6 Stunden', this._U.slice(-6), true] : [`gestern ${dm(gT.t)}`, [gT], false]].map(([t, a, st]) => {
        const i = sum(a, (r) => r.ist) * (st ? 1 : fak), e = sum(a, (r) => r.e), p = e > 0 ? (i / e - 1) * 100 : 0;
        return `<div><span>${t}</span><b style="color:${p >= 0 ? C.plus : C.minus}">${sg(p)}&nbsp;%</b><span>${z(i, 0)} statt ${z(e, 0)}&nbsp;kWh</span></div>`; }).join('');
      $('k').innerHTML = kach;
      { const a = new Date(t0), b = new Date(t1), f = (d) => `${WT[d.getDay()]} ${dm(d)}${std ? ' ' + String(d.getHours()).padStart(2, '0') + ':00' : ''}`; $('unt').innerHTML = `${f(a)} – ${f(b)} · Erwartung ${z(this._K)}&nbsp;kWh je K und Tag × (Raumsoll − außen)`; }
      $('leg').innerHTML = `<span><i style="background:${C.aus}"></i>außen (CMI)</span><span><i style="background:${C.inn}"></i>innen (WZ)</span><span><i style="background:none;border-top:2px dashed ${C.inn};height:0;border-radius:0;width:16px"></i>Raumsoll F6</span>`
        + (std ? `<span><i style="background:${C.hk}"></i>gebraucht, 6-h-Mittel</span><span><i style="background:${C.dk}"></i>davon Daikin</span><span><i style="background:none;border-top:1.5px solid rgba(245,165,36,.6);height:0;border-radius:0;width:16px"></i>Stundenwerte (dünn)</span><span><i style="background:none;border-top:2px dashed rgba(229,231,235,.86);height:0;border-radius:0;width:16px"></i>erwartet</span>`
          : `<span><i style="background:${C.hk}"></i>Heizkreis (WP)</span><span><i style="background:${C.dk}"></i>Daikin (Strom × COP)</span><span><i style="background:none;border-top:2px dashed rgba(229,231,235,.86);height:0;border-radius:0;width:16px"></i>erwartet</span>`)
        + `<span><i style="background:${C.plus};opacity:.7"></i>mehr als erwartet</span><span><i style="background:${C.minus};opacity:.7"></i>weniger als erwartet</span><span><i style="background:rgba(160,160,170,.35)"></i>±10&nbsp;% normal</span>` + (std ? `<span><i style="background:linear-gradient(90deg,rgb(14,17,28),rgb(32,38,56),rgb(14,17,28))"></i>Tag/Nacht nach Sonnenhöhe</span>` : '');
      $('hw').innerHTML = (std ? 'Stunden: Fläche = gleitendes 6-h-Mittel (Stundenwerte schwanken durch WP-Regelung, Abtauen, Estrich, Abend-Gewinne), unten Abweichung des 6-h-Mittels. Daikin je Tag auf den Cloud-Zähler abgeglichen. '
          : 'Jeder Punkt = ein Tag. Kleinere blaue Fläche oben → kleinere Fläche in der Mitte. Unten: gebraucht gegen erwartet – was die Rechnung nicht erklärt (Sonne, Lüften, Wind). ')
        + `Erwartung ${z(this._K)}&nbsp;kWh je K und Tag × Spread, Daikin-Wärme = Strom × COP&nbsp;${z(this._COP)} (geschätzt), ohne Warmwasser. Leiste: Rahmen schieben, Griffe = breiter/schmaler · im Diagramm ziehen = zoomen · <b>doppelt tippen = alles</b>.`;
      const B = [['72 h', 3 * TG], ['7 Tage', 7 * TG], ['30 Tage', 30 * TG], ['alles', 0]].filter((b) => !this._c.nurTage || b[1] !== 3 * TG), am = t1 >= this._g1 - H;
      const an = B.findIndex((b) => am && (b[1] ? Math.abs(span - b[1]) < H : Math.abs(t0 - this._g0) < H));
      $('btn').innerHTML = B.map((b, i) => `<button data-i="${i}" aria-pressed="${i === an}">${b[0]}</button>`).join('');
      Sh.querySelectorAll('#btn button').forEach((b) => { b.onclick = () => this._setze(B[b.dataset.i][1]); });
      $('zr').innerHTML = an < 0 ? '<button class="zb" id="zb">↺ alles</button>' : ''; if (an < 0) $('zb').onclick = () => this._setze(0);
      this._leiste();
      this.dataset.pruef = pf.length ? pf.slice(0, 3).join(' · ') : 'ok';
    }
    _leiste() {
      const U = this.shadowRoot.getElementById('u'), g0 = this._g0, g1 = this._g1, X0 = 44, X1 = 990, xu = (t) => X0 + (X1 - X0) * (t - g0) / (g1 - g0);
      let u = `<rect x="${X0}" y="4" width="${X1 - X0}" height="34" fill="#232327" rx="3"/>`; const mx = Math.max(...this._T.map((r) => r.ist), 1);
      for (const r of this._T) { const hh = Math.max(1, r.ist / mx * 30), w = Math.max(.8, (X1 - X0) * TG / (g1 - g0) - 1); u += `<rect x="${xu(r.t - TG / 2) + .5}" y="${38 - hh}" width="${w}" height="${hh}" fill="#ca8a04"/>`; }
      for (let t = new Date(g0); ;) { t = new Date(t); t.setDate(t.getDate() + 1); t.setHours(0, 0, 0, 0); if (t.getTime() > g1) break; if (t.getDate() === 1) u += `<line x1="${xu(t.getTime())}" x2="${xu(t.getTime())}" y1="4" y2="38" stroke="#71717a"/>`; }
      const a = xu(this._von), b = xu(this._bis); u += `<rect x="${a}" y="2" width="${Math.max(b - a, 2)}" height="38" rx="3" fill="#e5e7eb" fill-opacity=".12" stroke="#e5e7eb" stroke-width="1.5"/>`;
      [a, b].forEach((q) => { u += `<rect x="${q - 3.5}" y="0" width="7" height="42" rx="2" fill="#facc15"/><line x1="${q}" x2="${q}" y1="15" y2="27" stroke="#1c1c1c" stroke-width="1.4" pointer-events="none"/>`; });
      U.innerHTML = u;
    }
    _bind() {
      const Sh = this.shadowRoot, svg = Sh.getElementById('g'), U = Sh.getElementById('u'), tip = Sh.getElementById('tip'), card = Sh.querySelector('ha-card');
      let dz = null, last = 0, offen = false, ld = null; const MIN = 12 * H;
      const tX = (e) => { const G = this._geo, bb = svg.getBoundingClientRect(); return G.t0 + ((e.clientX - bb.left) * G.W / bb.width - G.L) / (G.W - G.L - G.Rr) * (G.t1 - G.t0); };
      const weg = () => { tip.style.display = 'none'; const c = Sh.getElementById('cur'); if (c) c.setAttribute('display', 'none'); offen = false; };
      const zeig = (e) => { const G = this._geo, t = tX(e); if (t < G.t0 || t > G.t1 || !G.R.length) { weg(); return false; }
        let r = G.R[0]; for (const q of G.R) if (Math.abs(q.t - t) < Math.abs(r.t - t)) r = q;
        const c = Sh.getElementById('cur'), x = G.X(r.t); c.setAttribute('x1', x); c.setAttribute('x2', x); c.removeAttribute('display'); const d = new Date(r.t - (G.std ? H / 2 : 0));
        tip.innerHTML = G.std
          ? `<b>${WT[d.getDay()]} ${dm(d)} ${d.getHours()}:00–${d.getHours() + 1}:00</b> · außen ${z(r.ta)}&nbsp;°C · innen ${z(r.ti)}<br>Heizkreis ${z(r.hk, 2)} + Daikin ${z(r.dk, 2)} = <b>${z(r.ist, 2)}&nbsp;kW</b> · erwartet ${z(r.e, 2)}&nbsp;kW<br>6-h-Mittel ${z(r.g, 2)} statt ${z(r.ge, 2)}&nbsp;kW · <b style="color:${r.p >= 0 ? C.plus : C.minus}">${r.p == null ? '–' : sg(r.p) + '&nbsp;%'}</b>`
          : `<b>${WT[d.getDay()]} ${dm(d)}</b> · außen ${z(r.ta)}&nbsp;°C · Soll ${z(r.soll)} · innen ${z(r.ti)}<br>Heizkreis ${z(r.hk)} + Daikin ${z(r.dk)} (Strom × COP&nbsp;${z(this._COP)}) = <b>${z(r.ist)}&nbsp;kWh</b><br>erwartet ${z(this._K)} × ${z(r.soll - r.ta)}&nbsp;K = ${z(r.e)}&nbsp;kWh · <b style="color:${r.p >= 0 ? C.plus : C.minus}">${r.p == null ? '–' : sg(r.p) + '&nbsp;%'}</b>`;
        tip.style.display = 'block'; const cr = card.getBoundingClientRect(), px = e.clientX - cr.left, py = e.clientY - cr.top;
        tip.style.left = (px + 14 + tip.offsetWidth > cr.width ? Math.max(0, px - 14 - tip.offsetWidth) : px + 14) + 'px'; tip.style.top = Math.max(0, Math.min(cr.height - tip.offsetHeight - 4, py + 14)) + 'px'; return true; };
      svg.addEventListener('pointerdown', (e) => { if (!this._T) return; const nw = Date.now(); if (nw - last < 350) { last = 0; dz = null; weg(); this._setze(0); return; } last = nw; dz = { t: tX(e), x: e.clientX }; });
      svg.addEventListener('pointermove', (e) => { if (!this._T) return;
        if (dz && e.pointerType === 'mouse' && Math.abs(e.clientX - dz.x) > 8) { weg(); const G = this._geo, sel = Sh.getElementById('sel'), xx = (q) => G.L + (q - G.t0) / (G.t1 - G.t0) * (G.W - G.L - G.Rr), t = tX(e);
          sel.removeAttribute('display'); sel.setAttribute('x', xx(Math.min(dz.t, t))); sel.setAttribute('width', Math.abs(xx(t) - xx(dz.t))); return; }
        if (e.pointerType === 'mouse') zeig(e); });
      svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { weg(); dz = null; const s = Sh.getElementById('sel'); if (s) s.setAttribute('display', 'none'); } });
      svg.addEventListener('pointerup', (e) => { if (!dz) return; const d = dz; dz = null;
        if (e.pointerType === 'mouse' && Math.abs(e.clientX - d.x) > 8) { const t = tX(e), a = Math.max(this._g0, Math.min(d.t, t)), b = Math.min(this._g1, Math.max(d.t, t)); if (b - a > MIN) { this._von = a; this._bis = b; } this._zeichne(); return; }
        if (e.pointerType === 'mouse') return; if (offen) weg(); else offen = zeig(e); });
      const tU = (e) => { const r = U.getBoundingClientRect(); return this._g0 + ((e.clientX - r.left) / r.width * 1000 - 44) / (990 - 44) * (this._g1 - this._g0); };
      U.addEventListener('pointerdown', (e) => { if (!this._T) return; const t = tU(e), tol = (this._g1 - this._g0) * 0.015; U.setPointerCapture(e.pointerId); weg();
        ld = { m: Math.abs(t - this._von) < tol ? 'a' : Math.abs(t - this._bis) < tol ? 'b' : (t > this._von && t < this._bis ? 'v' : 'j'), t, von: this._von, bis: this._bis };
        if (ld.m === 'j') { const w = this._bis - this._von; this._von = Math.max(this._g0, Math.min(this._g1 - w, t - w / 2)); this._bis = this._von + w; this._zeichne(); } });
      U.addEventListener('pointermove', (e) => { if (!ld) return; const t = tU(e), w = ld.bis - ld.von;
        if (ld.m === 'v') { this._von = Math.max(this._g0, Math.min(this._g1 - w, ld.von + t - ld.t)); this._bis = this._von + w; }
        else if (ld.m === 'a') this._von = Math.max(this._g0, Math.min(this._bis - MIN, t)); else if (ld.m === 'b') this._bis = Math.min(this._g1, Math.max(this._von + MIN, t)); this._zeichne(); });
      U.addEventListener('pointerup', () => { ld = null; });
    }
  }
  if (!customElements.get('vgs-waerme-k-card')) customElements.define('vgs-waerme-k-card', VgsWaermeK);
  window.customCards = window.customCards || []; window.customCards.push({ type: 'vgs-waerme-k-card', name: 'VGS Wärme erwartet gegen gebraucht' });
})();
