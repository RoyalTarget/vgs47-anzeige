// „Wer schaltet wann?“ – Schwellen-Leisten (04.10.2026, Nutzerwunsch: Temperaturen + Ein/Aus-Logik von BWWP, Heizstab, WW-Ladung, Heizkreis, WP auf einen Blick)
// Je Zeile: Fühler-Istwert als Punkt auf einer Skala, Ein-Schwelle (darunter = Bereich „an“) und Aus-Schwelle (darüber = aus), dazwischen hält der Zustand.
// Schwellen live: gelernte Werte aus sensor.naechster_start (geraete.*), Nennwerte aus den Helfern in ww_ladung.yaml / naechster_start.yaml.
// Tendenz-Pfeile (05.10.2026, Nutzerwunsch): Steigung der letzten 30 min je Fühler (History, alle 5 min), Pfeil am Punkt,
//   orange = bewegt sich auf die nächste Schaltschwelle zu (läuft → Aus, aus → Ein), grau = davon weg; Doppelpfeil ab 1 K/h, unter 0,15 K/h kein Pfeil.
// 06.10.2026 (Nutzerwunsch): „Als Nächstes“ integriert – Kopfzeile je Einheit = Zustand + nächstes Ereignis mit Uhrzeit (sensor.naechster_start),
//   darunter die Spur; alle Erklärtexte nur noch per ⓘ / Antippen. Entfeuchter als eigene Spur (Feuchte, umgekehrt: an oberhalb).
// Karte: type: custom:vgs-schwellen-card · Optionen: titel (Text oder false; Standard „Wann schaltet was?“, bis 22.10.2026 „Als Nächstes“)
// Auch auf der Anzeigeseite (06.10.2026, Kopie anzeige/lib/vgs_schwellen.js): app.js baut ein hass-Ersatzobjekt aus data.json + verlauf.json „ns“;
//   dort ohne Tendenz-Pfeile (kein callWS → _ladeTrend scheitert still).
// 28.11.2026: WiGa-Ventile zu nur bei Heizstab-Freigabe + Daikin, sonst nach WiGa Mitte (wiga_mitte_auf/zu). 08.12.2026: Außen-Block oben (aussenHtml) statt wigaGrafik() im ⓘ.
// 18.11.2026 (Nutzer, Entwurf ok): Zeilen „Ventile Wohnzimmer“ + „Ventile WiGa“ unter Daikin (wz_zone/wiga_zone: auf < Soll − 0,2, zu > Soll + 0,2), AUF/ZU, gemeinsame Skala ohne Verbindungslinie.
(() => {
  if (customElements.get('vgs-schwellen-card')) return;
  const z = (v, n = 1) => (v == null || isNaN(v) ? '–' : Number(v).toFixed(n).replace('.', ','));
  const num = (h, e) => { const s = h.states[e]; const v = s ? parseFloat(s.state) : NaN; return isNaN(v) ? null : v; };
  const on = (h, e) => h.states[e] && h.states[e].state === 'on';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);

  const E_T2 = 'sensor.cmi_bwwp_mitte', E_T11 = 'sensor.cmi_t_speicher_mitte', E_FE = 'sensor.keller_ht_feuchte';
  const TREND_E = ['sensor.cmi_t_aussen', 'sensor.cmi_t_puffer_oben', 'sensor.cmi_t_puffer_mitte', E_T2, E_T11, E_FE];
  const TREND_MIN = 0.15;   // K/h bzw. %/h – darunter gilt der Wert als ruhig
  // Steigung je h: Treppenverlauf der letzten 30 min im 1-min-Raster, lineare Regression
  function steigung(hist, jetzt) {
    if (!hist || !hist.length) return null;
    const t0 = jetzt - 30 * 60e3, pts = [];
    let k = 0, v = parseFloat(hist[0].s);
    for (let t = t0; t <= jetzt; t += 60e3) {
      while (k < hist.length && (hist[k].lu ?? hist[k].lc) * 1000 <= t) { const w = parseFloat(hist[k].s); if (!isNaN(w)) v = w; k++; }
      if (!isNaN(v)) pts.push([(t - t0) / 3600e3, v]);
    }
    if (pts.length < 10) return null;
    const n = pts.length, mx = pts.reduce((a, p) => a + p[0], 0) / n, my = pts.reduce((a, p) => a + p[1], 0) / n;
    const sxx = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0), sxy = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0);
    return sxx ? sxy / sxx : null;
  }
  // relevante Schwelle: läuft → Aus, aus → Ein; normal: steigend = auf Aus zu; umgekehrt (inv, Entfeuchter): fallend = auf Aus zu
  const aufZu = (r, tr) => (r.inv ? -tr : tr) > 0 === !!r.an;
  const ein = (r) => r.u === '%' ? ' %' : ' K';
  const proH = (r) => r.u === '%' ? ' %/h' : ' K/h';

  // Uhrzeit wie bisher in „Als Nächstes“: ≈ [morgen/Wochentag] HH:MM (in N min).
  // 09.10.2026 (Nutzer: „nicht absehbar“ klingt nach „keine Ahnung“): ohne Zeit zeigt die Kopfzeile die Bedingung (nx.ohne)
  function zeit(iso) {
    const t = iso ? new Date(iso) : null;
    if (!t || isNaN(t)) return 'ohne feste Zeit';
    const jetzt = new Date(), m = Math.round((t - jetzt) / 60e3), mo = new Date(jetzt.getTime() + 864e5);
    const tag = t.toDateString() === jetzt.toDateString() ? '' : t.toDateString() === mo.toDateString() ? 'morgen ' : ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][t.getDay()] + ' ';
    const hm = String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0');
    return `${tag}${hm}${m < 1 ? ' (gleich)' : m < 120 ? ` (in ${m} min)` : ''}`;
  }
  const bald = (iso) => !!iso && !isNaN(new Date(iso)) && new Date(iso) - Date.now() < 30 * 60e3;
  // nx = {an, was ('an'/'aus'/Text), iso, bald, zusatz, info}
  const nxAn = (an, iso, info, zusatz, ohne) => ({an, was: an ? 'aus' : 'an', iso, bald: !an && bald(iso), zusatz, info, ohne});
  const hatZeit = (iso) => !!iso && !isNaN(new Date(iso));

  // 08.12.2026 (Nutzer, Entwurf ok): WP-Heizstab im Heizbetrieb = Jochens Kaskade (UVR F14/15/16, seit 07.12. 19:11).
  // Fühler = WP-VL − VL-Soll (A9 − A22): Zähler läuft unter −1 K, steht erst wieder ab Soll (± 0). Stufen nach 20/40/60 min.
  // Quellen: sensor.cmi_kaskade_max (A34, 70/75/85/95), binary_sensor.cmi_kaskade_mangel (D13), sensor.wp_heizstab_zaehler (Minuten, schema_werte.yaml).
  const EHZ = {ein: -1, aus: 0, stufen: [20, 40, 60]};
  function ehzZeile(h) {
    const vl = num(h, 'sensor.cmi_t_warmepumpe_vl'), so = num(h, 'sensor.cmi_hk_vorlauf_soll');
    const d = vl != null && so != null ? Math.round((vl - so) * 10) / 10 : null;
    const km = num(h, 'sensor.cmi_kaskade_max') ?? 70, fr = km > 90 ? 3 : km > 80 ? 2 : km > 70.5 ? 1 : 0;
    const mangel = on(h, 'binary_sensor.cmi_kaskade_mangel'), zs = h.states['sensor.wp_heizstab_zaehler'], min = num(h, 'sensor.wp_heizstab_zaehler') ?? 0;
    const za = (zs && zs.attributes) || {}, wpAn = on(h, 'binary_sensor.wp_lauft');
    const vp = h.states['sensor.wp_verdichter_prozent'], laeuft = vp ? Number(vp.attributes.stufe) || 0 : 0;
    // 08.12.2026 (Gemini-Kritik): Restzeit nach freigegebener Stufe (wie schema_werte wp_heizstab_hinweis), WW-Ladung sperrt den Zähler
    const wwL = on(h, 'binary_sensor.cmi_anforderung_wp_ww_ladung');
    const was = wwL ? 'WW-Ladung · Zähler gesperrt, beginnt danach neu'
      : mangel ? (fr >= 3 ? 'alle Stufen frei' : `Stufe ${fr + 1} frei in ${Math.max(20 * (fr + 1) - min, 1)} min`) + ' · Zähler stoppt, wenn VL das Soll erreicht'
      : `Zähler steht · startet, wenn VL ${z(-EHZ.ein)} K unter Soll fällt`;
    const hm = (iso) => { const t = iso ? new Date(iso) : null; return t && !isNaN(t) ? `${t.getDate()}.${t.getMonth() + 1}. ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}` : ''; };
    const lz = !('letzter_von' in za) ? '' : za.letzter_von ? `Letzter Lauf: ${hm(za.letzter_von)}–${hm(za.letzter_bis).split(' ')[1] || ''} (${z(za.letzter_min, 0)} min, ${Number(za.letzter_max) > 70.5 ? 'bis Stufe ' + (Number(za.letzter_max) > 90 ? 3 : Number(za.letzter_max) > 80 ? 2 : 1) : 'ohne Stufe'})` : 'Letzter Lauf: noch keiner seit dem Einbau';
    // Zähler-Leiste 0–60 min, Striche bei 20/40/60
    const X = (m) => Math.min(100, m / 60 * 100);
    const leiste = `<div class="ehz"><div class="ehzl">Zähler Kaskade (min seit VL unter Soll − 1 K)</div><div class="ehzb">${mangel ? `<div class="ehzf" style="width:${X(min)}%"><span>${min} min</span></div>` : ''}`
      + EHZ.stufen.map((m, i) => `<div class="ehzm" style="left:${X(m)}%"><span>${m}${i === 0 ? ' min' : ''} · Stufe ${i + 1}</span></div>`).join('') + `</div><div class="ehzt">${esc(lz)}${laeuft ? `${lz ? ' · ' : ''}⚡ jetzt Stufe ${laeuft} am Netz` : ''}</div></div>`;
    return {
      titel: '⚡ WP-Heizstab (Heizen)', fuehler: 'WP-VL − Soll', u: 'K', tech: 'UVR F14 Vergleich (an < −1,0, aus ≥ ±0) · F15 Kaskade 20/40/60 min · F16 Maximum 70/75/85/95 → F10-Obergrenze · CMI A34 + D13 · sensor.wp_heizstab_zaehler',
      an: fr > 0, ein: EHZ.ein, aus: EHZ.aus, wEin: 'Zähler läuft', wAus: 'steht',
      gesperrt: !wpAn && !mangel ? 'WP läuft nicht – Zähler nur im Heizbetrieb' : null,
      nx: {an: fr > 0, anTxt: `STUFE ${fr} FREI`, was, keineZeit: true, info: `jetzt: VL ${z(vl)} · Soll ${z(so)} °C · Kaskade-Max ${z(km, 0)}${mangel ? ` · Zähler ${min} min` : ''}`},
      punkte: [{n: 'VL − Soll', v: d, haupt: true, e: 'sensor.cmi_t_warmepumpe_vl'}],
      unter: leiste,
      info: `Liegt der WP-Vorlauf 1 K unter dem Soll, läuft ein Zähler. Nach 20 min darf Stufe 1 (~3 kW), nach 40 min Stufe 2 (~6 kW), nach 60 min Stufe 3 (~9 kW; kW laut Wolf, nicht gemessen). „Frei“ heißt: die Stellgröße darf über 70 (Verdichter 100 %) – der Heizstab läuft nur, wenn die WP das auch braucht. Der Zähler steht erst wieder, wenn der Vorlauf das Soll voll erreicht (schraffiert); dann fallen alle Stufen sofort ab. Während der WW-Ladung gesperrt (Zähler beginnt danach neu), keine Außentemperatur-Grenze.`,
    };
  }

  function zeilen(h) {
    const g = (h.states['sensor.naechster_start'] || {attributes: {}}).attributes.geraete || {};
    const bw = g.bwwp || {}, wp = g.wp || {}, hk = g.hk || {}, en = g.entf || {};
    const t2 = num(h, 'sensor.cmi_bwwp_mitte'), t11 = num(h, 'sensor.cmi_t_speicher_mitte');
    const po = num(h, 'sensor.cmi_t_puffer_oben'), pm = num(h, 'sensor.cmi_t_puffer_mitte');
    const sollWp = num(h, 'input_number.bwwp_soll_wp') ?? 55, sollPv = num(h, 'input_number.bwwp_soll_wp_pv') ?? 57;
    const et = num(h, 'input_number.bwwp_soll_et') ?? 38;
    const ws = num(h, 'input_number.uvr_ww_soll') ?? 35;
    const wEin = ws + (num(h, 'input_number.uvr_ww_diff_ein') ?? -1), wAus = ws + (num(h, 'input_number.uvr_ww_diff_aus') ?? 10);
    const fT2 = ((h.states['input_select.uvr_ww_fuehler'] || {}).state || '').startsWith('T2');
    const ventil = (h.states['sensor.wolf_3_way_diverter_valve_htg_dhw'] || {}).state;
    const hzOn = on(h, 'binary_sensor.cmi_bwwp_heizstab') || on(h, 'binary_sensor.bwwp_heizstab');
    const f9 = num(h, 'sensor.cmi_wp_heizen_soll'), f7 = num(h, 'sensor.cmi_hk_vorlauf_soll');
    const dEin = num(h, 'input_number.uvr_wp_diff_ein') ?? 1, dAus = num(h, 'input_number.uvr_wp_diff_aus') ?? 5;
    const wpBasis = f9 > 10 ? f9 : (f7 > 10 ? f7 : null);

    // ---------- Als Nächstes (Texte aus der früheren Markdown-Karte, 29.09./03.10.2026) ----------
    const pg = hk.eta_quelle === 'trend' ? ` · Zeit aus dem Trend am Fühler (${z(hk.trend)} K/h), früher als die Wetterprognose` : ' · Zeit aus der Wetterprognose, Abweichung zum Fühler ' + z(hk.versatz) + ' K eingerechnet';
    const nxHk = hk.an
      ? nxAn(true, hk.eta, `aus, wenn außen ≥ ${z(hk.stop)} °C (gelernt; UVR: 10-min-Mittel > 20 °C) · jetzt ${z(hk.wert)} °C${hk.eta2 ? ` · danach wieder an ${zeit(hk.eta2)} (≤ ${z(hk.start)} °C)` : ''}${pg}`, '', `läuft durch – Prognose bleibt unter ${z(hk.stop)} °C`)
      : nxAn(false, hk.eta, `an, wenn außen ≤ ${z(hk.start)} °C (gelernt) · jetzt ${z(hk.wert)} °C${hk.eta2 ? ` · danach wieder aus ${zeit(hk.eta2)} (≥ ${z(hk.stop)} °C)` : ''}${pg}`, '', `bleibt aus – Prognose bleibt über ${z(hk.start)} °C`);
    const sollTxt = (d) => wp.soll != null ? `Soll ${z(wp.soll)} + ${z(d - wp.soll)} K` : 'gelernt';
    let nxWp;
    if (wp.an) nxWp = nxAn(true, wp.eta, `aus, wenn Puffer mitte > ${z(wp.stop)} °C (${sollTxt(wp.stop)}) oder der Heizkreis ausgeht · jetzt ${z(wp.wert)} °C${wp.rate != null ? ` · ${wp.rate >= 0 ? 'steigt' : 'fällt'} ${z(Math.abs(wp.rate))} K/h` : ''}${wp.grund === 'heizkreis' ? ` · ${z(wp.stop)} °C werden bis dahin voraussichtlich nicht erreicht` : ''}${wp.durch ? ` · rechnerisch erst ${zeit(wp.eta_lang)} – mehr als 6 h voraus, daher keine Uhrzeit` : ''}`, wp.grund === 'heizkreis' ? 'mit dem Heizkreis' : '',
      // 20.10.2026: Ende > 6 h voraus (Puffer steigt kaum) → „läuft durch“ statt Uhrzeit (naechster_start.yaml wp.durch)
      wp.durch ? `läuft durch – Puffer steigt kaum (${wp.rate > 0 ? '+' : ''}${z(wp.rate)} K/h), aus bei mitte > ${z(wp.stop)} °C` : `aus bei Puffer mitte > ${z(wp.stop)} °C`);
    // 07.10.2026: zwei Zeiten – Heizkreis-Start und danach Puffer oben unter der Schwelle (eta_nach_hk, naechster_start.yaml)
    else if (wp.wartet_hk) {
      const zwei = wp.eta_nach_hk && hk.eta && Math.abs(new Date(wp.eta_nach_hk) - new Date(hk.eta)) > 10 * 60e3;
      nxWp = {an: false, was: zwei ? `an frühestens mit dem Heizkreis ${zeit(hk.eta)}, dann bei Puffer oben < ${z(wp.start)}` : 'an mit dem Heizkreis',
        iso: zwei ? wp.eta_nach_hk : hk.eta, bald: !zwei && bald(hk.eta), ohne: 'an mit dem Heizkreis',
        info: `an, wenn der Heizkreis läuft und Puffer oben < ${z(wp.start)} °C (${sollTxt(wp.start)}) · jetzt ${z(wp.wert)} °C${zwei ? ` · bis zum Heizkreis-Start ${wp.rate < 0 ? 'fällt ' + z(-wp.rate) + ' K/h' : 'fällt kaum'}, danach · ${z(num(h, 'input_number.puffer_abkuehlung_heizen') ?? 2.4)} K/h (Mittel bei laufendem Heizkreis)` : ''}`};
    }
    else if (wp.vor_hk_aus_nicht) nxWp = {an: false, was: 'Puffer reicht, bis der Heizkreis ausgeht', iso: hk.eta, ohne: 'Puffer reicht, bis der Heizkreis ausgeht', info: `an, wenn Puffer oben < ${z(wp.start)} °C (${sollTxt(wp.start)}) · jetzt ${z(wp.wert)} °C · ${wp.rate < 0 ? `fällt ${z(-wp.rate)} K/h${wp.eta_puffer ? ' → rechnerisch ' + zeit(wp.eta_puffer) : ''}` : 'fällt gerade nicht'}${hk.eta2 ? ` · Heizkreis wieder an ${zeit(hk.eta2)}` : ''}`};
    else nxWp = nxAn(false, wp.eta, `an, wenn Puffer oben < ${z(wp.start)} °C (${sollTxt(wp.start)}) · jetzt ${z(wp.wert)} °C · ${wp.rate < 0 ? `fällt ${z(-wp.rate)} K/h` : 'fällt gerade nicht'}`, '', `an bei Puffer oben < ${z(wp.start)} °C`);
    const bwF = bw.fuehler === 'T2' ? 'Speicher (BWWP-Fühler T2)' : 'Speicher mitte';
    let nxBw;
    if (bw.an) nxBw = nxAn(true, bw.eta, `aus, wenn ${bwF} · ${z(bw.stop)} °C (mit PV ${z(bw.stop_pv)} °C) · jetzt ${z(bw.wert)} °C · ${bw.rate != null && bw.rate >= 0 ? 'steigt ' + z(bw.rate) : 'fällt ' + z(-(bw.rate || 0))} K/h${hzOn ? ' · ⚡ Heizstab an' : ''}`, '', `aus bei Speicher ${z(bw.stop)} °C`);
    else { const ue = bw.ueblich && (!bw.eta || new Date(bw.ueblich) < new Date(bw.eta)), fr = ue ? bw.ueblich : bw.eta;
      nxBw = nxAn(false, fr, `an, wenn ${bwF} < ${z(bw.start)} °C (Soll ${z(sollWp, 0)} − 3 K) · jetzt ${z(bw.wert)} °C · ${bw.rate != null && bw.rate < 0 ? 'fällt ' + z(-bw.rate) + ' K/h' : 'fällt gerade nicht'}${hatZeit(bw.eta) ? ` · nur durch Abkühlen ${zeit(bw.eta)}` : ''} · übliche Startzeit = Median der letzten Starts (Duschen ziehen vor)`, ue && bw.ueblich !== bw.eta ? 'übliche Startzeit' : '', `an bei Speicher < ${z(bw.start)} °C`); }
    const pvab = num(h, 'input_number.entfeuchter_pv_ein_ab') ?? 52, sonne = (num(h, 'sensor.pv_gesamt') ?? 0) >= 300;
    let nxEn;
    if (!en.automatik) nxEn = {an: !!en.an, was: 'Automatik aus', iso: null, keineZeit: true, info: 'Automatik aus (input_boolean.entfeuchter_automatik)'};
    else if (en.an) nxEn = nxAn(true, en.eta, `aus, wenn Keller < ${z(en.stop, 0)} % · jetzt ${z(en.wert, 0)} % · ${z(en.rate)} %/h${on(h, 'input_boolean.entfeuchter_pv_lauf') ? ' · PV-Lauf' : ''}`, '', `aus bei Keller < ${z(en.stop, 0)} %`);
    else { const pv = sonne && en.wert != null && en.wert >= pvab;
      nxEn = nxAn(false, pv ? null : en.eta, `an, wenn Keller > ${z(en.start, 0)} %${sonne ? ` oder mit PV-Überschuss ab ${z(pvab, 0)} %` : ` (keine Sonne – PV-Lauf erst wieder tagsüber ab ${z(pvab, 0)} %)`} · jetzt ${z(en.wert, 0)} % · ${en.rate > 0 ? 'steigt ' + z(en.rate) + ' %/h' : 'steigt gerade nicht'}${sonne ? ` · PV-Freigabe: ${en.pv_freigabe ? 'ja' : 'Einspeisung ' + z(en.einspeisung, 0) + ' von 500 W'}` : ''}`, '', `an bei Keller > ${z(en.start, 0)} %`);
      if (pv) { nxEn.was = 'an jetzt mit PV-Überschuss möglich'; nxEn.keineZeit = true; nxEn.bald = true; } }

    // Treffsicherheit (09.10.2026, sensor.prognose_treffer): wie gut stimmte die Zeit 1 h vorher? (Website: Sensor fehlt → nichts)
    const TS = ((h.states['sensor.prognose_treffer'] || {}).attributes || {}).statistik || null;
    const tq = (d) => { const x = TS && TS[d]; if (!TS) return '';
      if (!x || !x.n) return '';   // 08.12.2026: „noch keine Daten“ stand 2 Monate da – weglassen
      return ` · Treffsicherheit (Zeit 1 h vorher, ${x.n} Schaltungen/14 Tage): typisch ±${x.abw} min, ${x.quote15} % auf ±15 min genau` + (Math.abs(x.verzerrung) >= 10 ? `, meist ${Math.abs(x.verzerrung)} min zu ${x.verzerrung > 0 ? 'spät' : 'früh'} geschätzt` : ''); };
    for (const [nx, d] of [[nxHk, 'hk'], [nxWp, 'wp'], [nxBw, 'bwwp'], [nxEn, 'entf']]) if (nx && typeof nx.info === 'string') nx.info += tq(d);

    // ---------- Daikin WiGa (06.11.2026, Nutzer: „Daikin mit rein, OAT haben wir oben schon“) – gleiche Außen-Skala wie die FBH ----------
    // Schwellen aus packages/daikin_regel.yaml (dort fest im Code) → bei Änderung DK nachziehen
    const DK = {ein: num(h, 'input_number.daikin_ein_unter') ?? 2, aus: num(h, 'input_number.daikin_aus_ueber') ?? 5, stgEin: 69, stgAus: 60, minLauf: 60};   // 08.12.2026: Aus-Schwelle live (Helfer) · 10.12.2026: Ein-Schwelle live (daikin_ein_unter)
    const dkDa = !!h.states['input_select.daikin_regel_modus'];   // Website: erst nach rest_command.reload vorhanden
    let dkZeile = null;
    if (dkDa) {
      const dkSt = (h.states['climate.wintergarten_room_temperature'] || {}).state, dkAn = dkSt === 'heat';
      const o30 = num(h, 'sensor.daikin_regel_oat_30_min'), o60 = num(h, 'sensor.daikin_regel_oat_60_min');
      const s30 = num(h, 'sensor.daikin_regel_stellgrosse_30_min'), s60 = num(h, 'sensor.daikin_regel_stellgrosse_60_min');
      const modus = (h.states['input_select.daikin_regel_modus'] || {}).state, regel = on(h, 'input_boolean.daikin_regel');
      const anschlag = on(h, 'binary_sensor.daikin_regel_wp_am_anschlag'), hsHz = on(h, 'binary_sensor.daikin_regel_heizstab_heizbetrieb');
      const dkSoll = num(h, 'input_number.daikin_regel_soll');
      const seitS = (h.states['input_datetime.daikin_regel_seit'] || {}).state, seit = seitS ? new Date(String(seitS).replace(' ', 'T')) : null;
      const hm = (t) => t && !isNaN(t) ? String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0') : '–';
      const plus = (min) => seit && !isNaN(seit) ? new Date(seit.getTime() + min * 60e3) : null;
      // 06.11.2026 (Nutzer): eigene Zeile wie die anderen Geräte, Kopfzeile = Zustand + was als Nächstes; nur die Skala teilt sie mit dem Heizkreis (skala: 'aussen')
      let was;
      if (!regel) was = 'Regel aus – schaltet nicht selbst';
      else if (dkSt == null || dkSt === 'unavailable' || dkSt === 'unknown') was = 'nicht erreichbar';
      else if (dkSt !== 'off' && dkSt !== 'heat') was = `läuft als ${dkSt === 'cool' ? 'Kühlen' : dkSt === 'fan_only' ? 'Lüften' : dkSt} – Regel greift nur beim Heizen`;
      else if (modus === 'Hand-Pause') was = `von Hand aus – Regel ruht bis ${hm(plus(60))}`;
      else if (modus === 'Hand an') was = `von Hand an – spätestens ${hm(plus(180))} aus`;
      else if (dkAn) { const fr60 = plus(DK.minLauf);
        was = hsHz ? 'läuft, solange der WP-Heizstab heizt' : anschlag ? 'läuft, solange die WP am Anschlag ist'
          : `aus bei außen > ${z(DK.aus)} °C und Stellgröße < ${DK.stgAus} (jetzt ${z(s60, 0)})${fr60 && fr60 > new Date() ? ` · frühestens ${hm(fr60)}` : ''}`; }
      else was = `an bei außen < ${DK.ein} °C oder Stellgröße ≥ ${DK.stgEin} (jetzt ${z(s30, 0)})`;
      const nxDk = {an: dkSt !== 'off' && dkSt != null && dkSt !== 'unavailable' && dkSt !== 'unknown', was, keineZeit: true,
        info: `jetzt: außen Mittel 30 min ${z(o30)} / 60 min ${z(o60)} °C · Stellgröße Mittel 30 min ${z(s30)} / 60 min ${z(s60)} · Modus ${modus}${hsHz ? ' · WP-Heizstab heizt' : ''}`};
      dkZeile = {
        titel: '🌀 Daikin WiGa', skala: 'aussen', fuehler: 'Außen-Mittel', tech: 'packages/daikin_regel.yaml · Außen = sensor.cmi_t_aussen (wie UVR), Mittel 30 min fürs An, 60 min fürs Aus',
        an: dkAn, ein: DK.ein, aus: DK.aus, nx: nxDk, gesperrt: !regel ? 'Regel aus' : modus === 'Hand-Pause' ? was : null,
        punkte: [{n: dkAn ? '30 min' : 'Mittel 30 min', v: o30, haupt: !dkAn, e: 'sensor.cmi_t_aussen'}, {n: dkAn ? 'Mittel 60 min' : '60 min', v: o60, haupt: dkAn, e: 'sensor.cmi_t_aussen'}],
        info: `Daikin im Wintergarten springt vor dem WP-Heizstab ein. An, wenn außen (Mittel 30 min) < ${z(DK.ein)} °C ODER die WP am Anschlag ist (Stellgröße 30-min-Mittel ≥ ${DK.stgEin}, ohne Abtauen/WW-Ladung) ODER der WP-Heizstab im Heizbetrieb läuft. `
          + `Aus erst, wenn außen (Mittel 60 min) > +${z(DK.aus)} °C UND Stellgröße (60 min und jetzt) < ${DK.stgAus} UND mind. ${DK.minLauf} min gelaufen UND nicht kurz nach Abtauen (10 min) oder WW-Ladung (30 min) – nie, solange die WP am Anschlag ist oder der Heizstab heizt. `
          + `Das Soll stellt die Regel selbst (Zeile Daikin-Soll). Von Hand aus → Regel ruht 1 h; von Hand an → spätestens nach 3 h aus.`,
        grafik: on(h, 'input_boolean.daikin_soll_modulieren') || !h.states['input_boolean.daikin_soll_modulieren'] ? (() => {
          const kl = h.states['climate.wintergarten_room_temperature'] || {}, ist = Number((kl.attributes || {}).temperature);
          const tsS = (h.states['input_datetime.daikin_soll_schritt'] || {}).state, ts = tsS ? new Date(String(tsS).replace(' ', 'T')) : null;
          const ab = [ts, seit].filter((d) => d && !isNaN(d)).map((d) => d.getTime() + 15 * 60e3);
          const nae = ab.length ? new Date(Math.max(...ab)) : null;
          const let_ = (h.states['input_text.daikin_soll_letzter'] || {}).state;
          MODL.rp = !!h.connection; MODL.ziel = num(h, 'input_number.daikin_mitte_ziel');
          return modGrafik(num(h, 'sensor.ht_wiga_mitte_temperatur'), num(h, 'sensor.ht_wohnzimmer_temperatur'), num(h, 'sensor.ht_a_temperatur'),
            isFinite(ist) && ist > 0 ? ist : null, num(h, 'input_number.wz_soll'), dkAn, let_ && let_ !== 'unknown' && let_ !== 'unavailable' ? let_ : '',
            nae && nae > new Date() ? hm(nae) : (dkAn ? 'jetzt' : ''),
            (() => { const tw = h.states['sensor.tuer_wiga_stellung'] || {}, lc = tw.last_changed ? new Date(tw.last_changed) : null;
              return ['Offen', 'Gekippt'].includes(tw.state) || (tw.state === 'Geschlossen' && lc && !isNaN(lc) && Date.now() - lc < 1800e3); })());
        })() : '<div class="tech">Soll-Modulation ist ausgeschaltet (input_boolean.daikin_soll_modulieren) – Soll bleibt fest.</div>',
      };
    }

    // ---------- Zonen-Ventile EG (18.11.2026, Nutzer: „wo sehe ich, bei welcher Temperatur WZ/WiGa auf und zu gehen?“) ----------
    // Regel packages/wz_zone.yaml + wiga_zone.yaml: auf < Soll − 0,2, zu > Soll + 0,2, dazwischen hält. WiGa: Soll Daikin, solange Daikin heizt.
    // 24.11.2026 abends (Nutzer, „einfach“): Daikin läuft oder Hand-Pause → WiGa-Ventile zu; nur Frostschutz Ecke < 16,0 auf, > 17,0 zu (Lüften-Pause 30 min).
    // 28.11.2026 (Nutzer + Gemini, Boden kalt): zu nur noch bei WP-Heizstab-Freigabe (≤ −2 / > −1) UND Daikin heizt/Hand-Pause; sonst nach Ecke.
    // 06.12.2026 (Nutzer): Frost-zu, Frostschutz Ecke und Ladefenster abgeschaltet. Eine Regel für WiGa + WZ: nach Raum (Soll erreicht → zu,
    // nicht erreicht → auf); außen (30-min-Mittel) < ventile_takt_unter (2 °C) zusätzlich jede Stunde wiga_takt_auf_min auf (WiGa ab :00, WZ ab :30).
    // 06.12.2026 23:50 (Variante E): WZ wieder nur nach Raum (kein Takt). WiGa: Mitte auf < 20,6 / zu > 21,8; unter 2 °C Takt 30 von 90 min
    // (wiga_takt_auf_min / wiga_takt_zyklus_min, ab Mitternacht); bei Heizstab-Freigabe + Daikin NUR im Takt offen (Frost-zu, Frostschutz Ecke < 16).
    const ZB = 0.2, zonen = [];
    for (const zz of [
      {k: 'wz', titel: '🛋️ Ventile Wohnzimmer', fuehler: 'Wohnzimmer', e: 'sensor.ht_wohnzimmer_temperatur', sw: 'switch.wz_antriebe', zu: 'input_boolean.wz_ventile_zu',
        soll: num(h, 'input_number.wz_soll'), sollTxt: 'WZ-Soll', tech: 'packages/wz_zone.yaml · Shelly 2PM .159 O1 · Kreise WZ 1 + WZ 2'},
      {k: 'wiga', titel: '🌿 Ventile WiGa', fuehler: 'WiGa Ecke', e: 'sensor.ht_a_temperatur', sw: 'switch.wiga_antriebe', zu: 'input_boolean.wiga_ventile_zu',
        dkAn: (h.states['climate.wintergarten_room_temperature'] || {}).state === 'heat' || (h.states['input_select.daikin_regel_modus'] || {}).state === 'Hand-Pause', tech: 'packages/wiga_zone.yaml · Shelly 2PM .159 O2 · Kreise WG I, WG A, WG W'},
    ]) {
      if (!h.states[zz.sw]) continue;
      if (zz.k === 'wiga') {
        zz.frei = on(h, 'binary_sensor.wiga_frost_modus');   // 08.12.2026: Frost-Modus statt Heizstab-Freigabe
        // nach WiGa Mitte (auf < wiga_mitte_auf, zu > wiga_mitte_zu, gleicher Fühler wie Daikin-Modulation); ohne Mitte-Wert Ersatz Ecke nach wiga_soll ± 0,2.
        zz.mAuf = num(h, 'input_number.wiga_mitte_auf'); zz.mZu = num(h, 'input_number.wiga_mitte_zu');
        zz.mitteDa = num(h, 'sensor.ht_wiga_mitte_temperatur') != null && zz.mAuf != null && zz.mZu != null;
        if (!zz.mitteDa) { zz.fuehler = 'WiGa Ecke'; zz.e = 'sensor.ht_a_temperatur'; zz.soll = num(h, 'input_number.wiga_soll'); zz.sollTxt = 'Ersatz-Soll Ecke'; }
        else { zz.fuehler = 'WiGa Mitte'; zz.e = 'sensor.ht_wiga_mitte_temperatur'; zz.soll = (zz.mAuf + zz.mZu) / 2; zz.sollTxt = 'Grenzen Mitte'; }
      }
      // Takt nur WiGa (06.12.2026 23:50): tMin von zyk min, Zyklus ab Mitternacht
      const oat = num(h, 'sensor.daikin_regel_oat_30_min'), tMin = num(h, 'input_number.wiga_takt_auf_min') ?? 30, zyk = num(h, 'input_number.wiga_takt_zyklus_min') ?? 90, schw = num(h, 'input_number.ventile_takt_unter') ?? 2;
      const minus = zz.k === 'wiga' && oat != null && oat < schw && tMin > 0 && zyk > 0;
      const jd = new Date(), mT = jd.getHours() * 60 + jd.getMinutes(), pos = zyk > 0 ? mT % zyk : 0, imTakt = minus && pos < tMin;
      const hmM = (m) => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
      const naechstAuf = hmM(mT - pos + zyk), taktEnde = hmM(mT - pos + tMin);
      const frostZu = zz.k === 'wiga' && on(h, 'input_boolean.wiga_frost_zu');
      const regelAuf = on(h, zz.k === 'wiga' ? 'input_boolean.wiga_regel_auf' : 'input_boolean.wz_regel_auf');
      const abS = zz.k === 'wiga' ? (h.states['input_datetime.wiga_auf_bis'] || {}).state : null, aufBis = abS ? new Date(String(abS).replace(' ', 'T')) : null;
      const handAuf = aufBis && !isNaN(aufBis) && aufBis > new Date(), hmA = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      if (zz.soll == null) continue;
      const an = on(h, zz.sw), handZu = on(h, zz.zu), t = num(h, zz.e);
      const mitteRegel = zz.k === 'wiga' && zz.mitteDa;
      // 08.12.2026: WZ bei Frost (außen 30 min < ventile_takt_unter) offen bis Notbremse wz_frost_zu (23,5), auf < −0,3 (wz_zone.yaml)
      const wzFrost = zz.k === 'wz' && oat != null && oat < schw,
        wzPause = wzFrost && on(h, 'input_boolean.wiga_frost_zu') && pos < tMin + 5,   // C1+ (08.12.2026, wz_zone.yaml)
        fz = num(h, 'input_number.wz_frost_zu') ?? 23.5;
      const ein = mitteRegel ? zz.mAuf : wzFrost ? fz - 0.3 : zz.soll - ZB, aus = mitteRegel ? zz.mZu : wzFrost ? fz : zz.soll + ZB;
      const taktZusatz = '';   // 08.12.2026: Takt steht als Zusatzzeile unter dem Balken
      const was = handZu ? 'von Hand zu – Regel ruht'
        : handAuf ? `von Hand auf bis ${hmA(aufBis)}`
        : wzPause ? `Wechsel: WiGa ist dran – WZ auf um ${hmM(mT - pos + tMin + 5)}`
        : wzFrost ? (an ? `Kälte: zu erst über ${z(fz)} °C` : `Kälte: zu über ${z(fz)} – auf bei < ${z(fz - 0.3)} °C`)
        : frostZu && an ? `Wechsel: WiGa ist dran – zu um ${taktEnde}`
        : frostZu && !an ? `Wechsel: WZ ist dran – WiGa auf um ${naechstAuf}`
        : an && imTakt && !regelAuf ? `Kälte: mindestens auf bis ${taktEnde}`
        : (an ? `zu bei ${zz.fuehler} > ${z(aus)} °C` : `auf bei ${zz.fuehler} < ${z(ein)} °C`) + taktZusatz;
      const pk = [{n: zz.fuehler.replace('WiGa ', ''), v: t, haupt: true, e: zz.e}];   // 12.12.2026: Punkt „Mitte“ wie in der Daikin-Leiste
      if (zz.k === 'wiga') pk.push(zz.e === 'sensor.ht_a_temperatur' ? {n: 'Mitte', v: num(h, 'sensor.ht_wiga_mitte_temperatur'), e: 'sensor.ht_wiga_mitte_temperatur'} : {n: 'Ecke', v: num(h, 'sensor.ht_a_temperatur'), e: 'sensor.ht_a_temperatur'});
      zonen.push({
        titel: zz.titel, wEin: 'auf', wAus: 'zu', fuehler: zz.fuehler, tech: zz.tech, an, ein, aus,
        nx: {an, was, keineZeit: true, anTxt: 'AUF', ausTxt: 'ZU', info: `jetzt: ${zz.fuehler} ${z(t)} °C · ${mitteRegel ? `auf < ${z(ein)} · zu > ${z(aus)} °C` : zz.sollTxt + ' ' + z(zz.soll) + ' °C'}${minus ? ` · außen ${z(oat)} °C → Takt ${z(tMin, 0)} von ${z(zyk, 0)} min` : ''}`},
        gesperrt: handZu ? 'von Hand zu' : null, punkte: pk,
        info: (zz.k === 'wiga' ? `Ventile (Boden) auf unter ${z(zz.mAuf)}, zu über ${z(zz.mZu)} °C WiGa Mitte, dazwischen bleibt es. Die Daikin (Luft) regelt am selben Fühler schon vorher herunter (Deckel 21,3). `
              + `Außen unter ${z(schw)} °C (Mittel 30 min): zusätzlich mind. ${z(tMin, 0)} von ${z(zyk, 0)} min auf, ab 00:00 – damit der Estrich nicht auskühlt. Frost-Modus (≤ −2 °C) + Daikin heizt: NUR noch im Takt auf; Ecke < 16 °C → auf. `
              + `Ohne Mitte-Wert nach Ecke ${z(num(h, 'input_number.wiga_soll'))} ± ${z(ZB)} °C, ohne beide Werte auf. Grauer Punkt = anderer WiGa-Fühler.`
            : `Ventile auf, wenn ${zz.fuehler} < Soll − ${z(ZB)} K, zu, wenn > Soll + ${z(ZB)} K; dazwischen bleibt es, wie es ist – wie ein normales Raumthermostat. Unter ${z(schw)} °C außen (Mittel 30 min) immer offen, zu erst über ${z(fz)} °C (Notbremse), wieder auf unter ${z(fz - 0.3)} °C – sonst kühlt der Boden aus und das Wiederöffnen zieht den Vorlauf herunter (Heizstab). Ist die WiGa im Frost-Takt (Frost-Modus + Daikin), macht das WZ während des WiGa-Fensters + 5 min Pause (${z(tMin + 5, 0)} von ${z(zyk, 0)} min) – nie beide gleichzeitig offen. Ohne Messwert oder > 2 h ohne Meldung: zur Sicherheit auf.`),
        grafik: '',   // 08.12.2026: Übersicht jetzt im Block „Wer heizt wann nach außen?“
      });
    }
    // gemeinsame Skala für beide Zonen, aber ohne Verbindungslinie (die gibt es nur für skala-Schlüssel, Nutzer-Entwurf 18.11.)
    if (zonen.length) { const zv = zonen.flatMap(werte); if (zv.length) { const lh = bereich(zv); zonen.forEach((r) => { r.lohi = lh; }); } }

    const hkRow = {
        titel: '♨️ Heizkreis', skala: 'aussen', fuehler: 'Außentemperatur', tech: 'UVR Funktion 7 · Heizkreis-Pumpe PMG', an: hk.an, ein: hk.start, aus: hk.stop, nx: nxHk,
        punkte: [{n: 'außen', v: hk.wert ?? num(h, 'sensor.cmi_t_aussen'), haupt: true, e: 'sensor.cmi_t_aussen'}],
        info: `Heizung an, wenn es außen ≤ ${z(hk.start)} °C hat, aus ab ${z(hk.stop)} °C (gelernt; UVR: Heizgrenze Mittelwert > 20 °C, 10-min-Mittel). Vorlauf-Soll ${f7 > 10 ? z(f7) + ' °C' : '– (aus)'}.`,
        grafik: heizkurve(hk.wert ?? num(h, 'sensor.cmi_t_aussen'), f7),
        kurveTxt: 'Heizkurve: je Grad kälter +0,53 K Vorlauf (+10 °C → 28,0, −20 °C → 44,0, min. 28, max. 48). Die Kurve gibt nur den Heizkreis vor; die WP lädt den Puffer, wenn Puffer oben unter dieses Soll + 1 K fällt.',
      };

    // ---------- 08.12.2026 (Nutzer: „Takt/nur Takt versteh ich nicht“, Heizkreis doppelt, Daikin-Soll fehlt, alter Stil ruhiger):
    // nach Fühler gruppiert – je Gruppe EIN Fühler, EINE Skala, rote Punkte verbunden. Außen → WiGa Mitte → WZ → Erzeuger.
    const o30 = num(h, 'sensor.daikin_regel_oat_30_min') ?? num(h, 'sensor.cmi_t_aussen'), schwT = num(h, 'input_number.ventile_takt_unter') ?? 2;
    const tMinT = num(h, 'input_number.wiga_takt_auf_min') ?? 30, zykT = num(h, 'input_number.wiga_takt_zyklus_min') ?? 90, fzT = num(h, 'input_number.wz_frost_zu') ?? 23.5;
    const dkHeizt = (h.states['climate.wintergarten_room_temperature'] || {}).state === 'heat', frostM = on(h, 'binary_sensor.wiga_frost_modus');
    const jdT = new Date(), mTT = jdT.getHours() * 60 + jdT.getMinutes(), posT = zykT > 0 ? mTT % zykT : 0;
    const hmT = (m) => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
    const kalt = o30 != null && o30 < schwT, imFenster = posT < tMinT;
    const fenster = imFenster ? `Fenster offen bis ${hmT(mTT - posT + tMinT)}` : `nächstes Fenster ${hmT(mTT - posT + zykT)}–${hmT(mTT - posT + zykT + tMinT)}`;
    const G_A = {gruppe: 'aussen', gtitel: '🌡️ Außentemperatur', ginfo: `Alle Zeilen hängen an der Außentemperatur (Mittel 30 min, Daikin-Aus Mittel 60 min). Roter Punkt = jetzt, kräftig = gilt gerade, schraffiert = bleibt, wie es ist.`, gnx: {ohnePill: true, keineZeit: true, was: `jetzt ${z(o30)} °C (Mittel 30 min) – wer schaltet nach außen?`}};
    const P30 = [{n: '30 min', v: o30, haupt: true, e: 'sensor.cmi_t_aussen'}];
    const taktBand = kalt && zykT > 0 ? (() => { const P = (m) => m / zykT * 100, wzP = on(h, 'input_boolean.wiga_frost_zu');
      return `<div class="tk"><div class="tkl">90-min-Takt ab 00:00 · jetzt Minute ${posT} · ${fenster}</div><div class="tkb">`
        + `<div style="width:${P(tMinT)}%;background:rgba(255,140,0,.55);border-radius:5px 0 0 5px"></div>`
        + (wzP ? `<div style="width:${P(5)}%;background:rgba(127,127,127,.2)"></div><div style="width:${P(zykT - tMinT - 5)}%;background:rgba(127,127,127,.35);border-radius:0 5px 5px 0"></div>` : `<div style="width:${P(zykT - tMinT)}%;background:rgba(127,127,127,.12);border-radius:0 5px 5px 0"></div>`)
        + `<div class="pkt haupt" style="left:${P(posT)}%"></div></div><div class="tka"><span>0</span><span>${tMinT} WiGa auf${wzP ? ' · +5 Pause · dann WZ auf' : ''}</span><span>${zykT} min</span></div></div>`; })() : '';
    // WiGa Mitte: Daikin-Soll (Modulation) + Ventile nach Raum – gleicher Fühler, Daikin regelt zuerst (Band 20,25–20,75), Ventile erst bei 21,8 zu
    const mi = num(h, 'sensor.ht_wiga_mitte_temperatur'), ec = num(h, 'sensor.ht_a_temperatur'), zi = num(h, 'input_number.daikin_mitte_ziel') ?? 20.5;
    const te = mi != null && ec != null ? Math.min(mi, ec + 2.5) : mi;
    const dkS = Number((((h.states['climate.wintergarten_room_temperature'] || {}).attributes) || {}).temperature);
    const zuW = te != null && (te > zi + 0.25 || (mi != null && mi >= zi + 0.8)), zuK = te != null && te < zi - 0.25 && !(mi != null && mi >= zi + 0.8);
    const wigaZ0 = zonen.find((r) => r.titel.includes('WiGa'));
    const G_M = {gruppe: 'wigam', gtitel: '🌿 WiGa Mitte', ginfo: `Gleicher Fühler für Luft und Boden: zuerst stellt die Daikin ihr Soll (Ziel ${z(zi)} ± 0,25 °C), erst ab ${z(wigaZ0 ? wigaZ0.aus : 21.8)} °C gehen die Ventile zu.`, gnx: {ohnePill: true, keineZeit: true, was: `jetzt ${z(mi)} °C · Ecke ${z(ec)} °C – erst regelt die Daikin, dann die Ventile`}};
    const wigaZ = zonen.find((r) => r.titel.includes('WiGa')), wzZ = zonen.find((r) => r.titel.includes('Wohnzimmer'));
    const mitteLanes = dkZeile && wigaZ && mi != null ? [
      {abschnitt: '2 · Räume', titel: 'Daikin-Soll', kurz: 'Daikin-Soll (alle 15 min ein Schritt)', ...G_M, fuehler: 'Führungswert', ein: zi - 0.25, aus: zi + 0.25, wEin: 'wärmer', wAus: 'kühler', aus2: zi + 0.8, aus2n: 'Deckel', aus2info: `gestrichelt: Deckel Mitte ≥ ${z(zi + 0.8, 2)} °C → immer kühler`, dez: 2, lab: true, nxt: `wärmer unter ${z(zi - 0.25, 2)}, kühler über ${z(zi + 0.25, 2)} °C · gestrichelt: Deckel Mitte ≥ ${z(zi + 0.8, 2)} °C → immer kühler`,
        an: dkHeizt && zuK, punkte: (() => {   // 08.12.2026 (Nutzer): gleich auf (±0,05) → beide nennen; Ecke maßgeblich → nur Wert fett + Rechnung grau; Mitte maßgeblich → Ecke grau daneben
          // 12.12.2026 (Nutzer: „weniger Text“): nur „Mitte“ / „Ecke korr.“ (= Ecke + 2,5), fett = zählt (niedrigerer), grau = zählt nicht; Rechnung nur im Tooltip
          const ek = ec != null ? ec + 2.5 : null, gleich = ek != null && mi != null && Math.abs(mi - ek) < 0.05;
          const tip = ek != null ? `Ecke ${z(ec)} + 2,5 = ${z(ek, 2)} (Ecke korr.) · Mitte ${z(mi, 2)} · es zählt der niedrigere Wert` : null;
          if (gleich) return [{n: 'Mitte = Ecke korr.', v: te, haupt: true, tip, e: 'sensor.ht_wiga_mitte_temperatur'}];
          if (te !== mi) return [{n: 'Ecke korr.', v: te, haupt: true, tip, e: 'sensor.ht_a_temperatur'}, ...(mi != null ? [{n: 'Mitte', v: mi, tip, e: 'sensor.ht_wiga_mitte_temperatur'}] : [])];
          return [{n: 'Mitte', v: mi, haupt: true, tip, e: 'sensor.ht_wiga_mitte_temperatur'}, ...(ek != null ? [{n: 'Ecke korr.', v: ek, tip, e: 'sensor.ht_a_temperatur'}] : [])]; })(),
        nx: {an: dkHeizt, anTxt: `SOLL ${z(dkS)}`, ausTxt: 'DAIKIN AUS', keineZeit: true, was: (() => { const mod = on(h, 'input_boolean.daikin_soll_modulieren') || !h.states['input_boolean.daikin_soll_modulieren'];
          const tw = h.states['sensor.tuer_wiga_stellung'] || {}, lc = tw.last_changed ? new Date(tw.last_changed) : null;
          const lft = ['Offen', 'Gekippt'].includes(tw.state) || (tw.state === 'Geschlossen' && lc && !isNaN(lc) && Date.now() - lc < 1800e3);
          return !dkHeizt ? 'ruht – nur wenn die Daikin heizt' : !mod ? 'Soll fest – Anpassung ausgeschaltet'
            : zuW ? (dkS <= 18 ? 'zu warm, Soll schon am Minimum 18' : 'zu warm → kühler stellen')
            : zuK ? (lft ? 'zu kühl, aber Lüften-Pause → hält' : dkS >= 24 ? 'zu kühl, Soll schon am Maximum 24' : 'zu kühl → wärmer stellen')
            : `hält (Ziel ${z(zi)} ± 0,25)`; })()},
        info: `Die Daikin stellt ihr Soll (18–24 °C) alle 15 min um 0,5 bzw. 1,0 K: maßgeblich ist der niedrigere von Mitte und Ecke korr. (= Ecke + 2,5, jetzt ${z(te)}). Warum der niedrigere: Die Ecke am kalten Glas kühlt zuerst aus; mit Daikin liegt sie typisch 2,5 K unter der Mitte. Ist sie kälter als das, fehlt dort Wärme, auch wenn die Mitte schon passt – so wird keine Stelle im WiGa zu kalt. Unter ${z(zi - 0.25)} wärmer, über ${z(zi + 0.25)} kühler, dazwischen halten. Deckel (gestrichelt): Mitte ab ${z(zi + 0.8)} °C immer kühler. Ziel ${z(zi)} °C (input_number.daikin_mitte_ziel).`, grafik: dkZeile.grafik},
      {...wigaZ, ...G_M, kurz: 'WiGa-Ventile nach Raum', lohi: null, lab: true, punkte: wigaZ.punkte.filter((p) => p.haupt)},
    ] : [];
    if (wzZ) { delete wzZ.lohi; if (!mitteLanes.length) wzZ.abschnitt = '2 · Räume';
      if (kalt) { wzZ.aus2 = num(h, 'input_number.wz_soll'); wzZ.aus2n = 'normal'; wzZ.aus2info = `gestrichelt: normales Soll ${z(wzZ.aus2)} °C (gilt über ${z(schwT)} °C außen)`; } }
    // 08.12.2026 abends (Nutzer: „Außen-Block verwirrend, Ventile doppelt“): Erzeuger zuerst (Heizkreis + Daikin an/aus auf gemeinsamer Außen-Skala,
    // Punkte verbunden), dann Räume als drei gleiche Balken (Daikin Luft · Ventile WiGa Boden · Ventile WZ Boden); Kälte-Regeln als Zusatzzeilen
    // braun = gilt gerade, grau = gilt gerade nicht (Gemini-Entwurf e3).
    // Zusatzregeln: gilt gerade = braun und offen; gilt gerade nicht = grau, eingeklappt (Nutzer 08.12.2026: „nur bei Bedarf sehen“)
    // iPhone (Nutzer 08.12.2026): nur Name + Bedingung, Erklärtext per Antippen (.zx, Klasse offen über _offen)
    const zr = (akt, name, txt, tag, bl) => { const m = txt.match(/^(\([^)]*\)):?\s*([\s\S]*)$/), k = 'zx-' + name.replace(/[^A-Za-z]/g, '') + '-' + txt.length;
      return {akt, name, html: `<div class="zr${akt ? ' an' : ''}${akt && bl ? ' bl' : ''}" data-z="${k}"><span><b style="white-space:nowrap">${name}</b> ${m ? `<span style="white-space:nowrap">${m[1]}</span><span class="zx">: ${m[2]}</span><span class="zi"> ⓘ</span>` : txt}</span><span class="zt">${tag || (akt ? 'aktiv' : 'inaktiv')}</span></div>`}; };
    const zusatz = (key, liste) => ({unter: liste.filter((x) => x.akt).map((x) => x.html).join(''),
      unterZu: liste.filter((x) => !x.akt).map((x) => x.html).join(''), unterNamen: liste.filter((x) => !x.akt).map((x) => x.name), unterKey: key});
    const nStart = mTT - posT + zykT, inMin = zykT - posT;
    const timer = imFenster ? `⏱ auf bis ${hmT(mTT - posT + tMinT)}` : `⏱ ${hmT(nStart)}–${hmT(nStart + tMinT)} · in ${inMin} min`;
    // 08.12.2026 (Gemini-Kritik): Wechsel = Merker der Regel (wiga_frost_zu), nicht geschätzt; Hand zu → alle Zusätze inaktiv
    const wgHandZu = on(h, 'input_boolean.wiga_ventile_zu'), wzHandZu = on(h, 'input_boolean.wz_ventile_zu');
    const frostDk = on(h, 'input_boolean.wiga_frost_zu');
    // 08.12.2026 (Nutzer: „was passiert unter −2 °C? einheitlich beschreiben“): unter −2 °C wechseln sich WiGa und WZ ab (wiga_zone frost_zu + wz_zone C1+),
    // gleicher Text an beiden Balken. „Daikin heizt“ entfällt im Text: daikin_aktiv ist bei Automatik immer wahr (nur Regel aus → kein Wechsel, steht im ⓘ).
    const wzAbMin = tMinT + 5, wechsel = `(unter −2 °C, Ende über −1 °C): WiGa und WZ wechseln sich ab – alle ${z(zykT, 0)} min erst WiGa ${z(tMinT, 0)} min auf, 5 min beide zu, dann darf das WZ ${z(zykT - wzAbMin, 0)} min auf (bis ${z(fzT)} °C). Nie beide Böden gleichzeitig, damit der Vorlauf hält und der Heizstab seltener anspringt; die Daikin heizt dann die Luft`;
    const wTimer = posT < tMinT ? `⏱ WiGa auf bis ${hmT(mTT - posT + tMinT)}` : posT < wzAbMin ? `⏱ WZ auf ab ${hmT(mTT - posT + wzAbMin)}` : `⏱ WiGa auf ab ${hmT(nStart)}`;
    // 08.12.2026 (Nutzer: „Ventile sind wegen H&T eh auf – zählt dann nicht, blass?“): Zusatzregel gilt, wirkt aber gerade nicht → blass
    const wgRaumAuf = on(h, 'input_boolean.wiga_regel_auf');   // Merker der Regel: Raum will auf (wiga_zone.yaml, unabhängig vom Takt)
    const wzT = wzZ ? (wzZ.punkte.find((p) => p.haupt) || {}).v : null, wzRaumAuf = wzT != null && wzT < (num(h, 'input_number.wz_soll') ?? 22.5) - 0.2;
    const unterWg = zusatz('zu-wg', [
      zr(kalt && !frostDk && !wgHandZu, 'Kälte', `(unter ${z(schwT, 0)} °C): nach Raum, aber mindestens ${z(tMinT, 0)} von ${z(zykT, 0)} min auf – damit der Estrich nicht auskühlt`, kalt && !frostDk ? (wgRaumAuf ? 'STBY – Raumtemperatur hält offen' : timer) : null, wgRaumAuf),
      zr(frostDk && !wgHandZu, 'Wechsel', wechsel + `. Ecke unter 16 °C → WiGa trotzdem auf`, frostDk ? wTimer : null)]);
    const unterWz = zusatz('zu-wz', [
      zr(kalt && !frostDk && !wzHandZu, 'Kälte', `(unter ${z(schwT, 0)} °C): offen bis ${z(fzT)} °C statt ${z(num(h, 'input_number.wz_soll'))} ± 0,2 – der Boden kühlt sonst aus`, wzRaumAuf ? 'STBY – Raumtemperatur hält offen' : null, wzRaumAuf),
      zr(frostDk && !wzHandZu, 'Wechsel', wechsel, frostDk ? wTimer : null)]);
    const ohneGr = (r) => { const x = {...r}; for (const k of ['gruppe', 'gtitel', 'gnx', 'ginfo', 'kurz', 'abschnitt', 'lohi']) delete x[k]; return x; };
    const raeume = [];
    if (mitteLanes.length) raeume.push({...ohneGr(mitteLanes[0]), titel: '🌀 Daikin WiGa (Luft)', skala: 'wigam'});
    if (wigaZ) raeume.push({...ohneGr(wigaZ), titel: '🌿 Ventile WiGa (Boden)', skala: mitteLanes.length ? 'wigam' : null, ...unterWg, punkte: mitteLanes.length ? wigaZ.punkte.filter((p) => p.haupt) : wigaZ.punkte});
    if (wzZ) raeume.push({...ohneGr(wzZ), titel: '🛋️ Ventile Wohnzimmer (Boden)', ...unterWz});
    if (raeume.length) raeume[0].abschnitt = '2 · Räume';
    const dkErz = dkZeile ? {...dkZeile, titel: '🌀 Daikin WiGa (an/aus)', skala: 'aussen', grafik: '',
      ...(() => { const ans = on(h, 'binary_sensor.daikin_regel_wp_am_anschlag'), hsz = on(h, 'binary_sensor.daikin_regel_heizstab_heizbetrieb'), s30 = num(h, 'sensor.daikin_regel_stellgrosse_30_min');
        return zusatz('zu-dk', [zr(ans || hsz, 'WP am Anschlag', `(Stellgröße ab 69): Daikin geht auch über ${z(num(h, 'input_number.daikin_ein_unter') ?? 2)} °C an und bleibt an, ebenso solange der WP-Heizstab heizt`, !(ans || hsz) ? null : hsz && !ans ? 'Heizstab heizt' : `Stellgröße ${s30 != null ? z(s30, 0) : '–'}`)]); })()} : null;
    return [
      {...hkRow, abschnitt: '1 · Erzeuger', skala: 'aussen'},
      ...(dkErz ? [dkErz] : []),
      {
        titel: '🔥 Wärmepumpe', fuehler: wp.an ? 'Puffer Mitte' : 'Puffer oben', tech: 'UVR Funktion 9 · Start nach Puffer oben, Stopp nach Puffer mitte', an: on(h, 'binary_sensor.wp_lauft'), nx: nxWp,
        ein: wp.start, aus: wp.stop, gesperrt: !hk.an && !wp.an ? 'wartet, bis der Heizkreis läuft' : null,
        punkte: [{n: 'oben', v: po, haupt: !wp.an, e: 'sensor.cmi_t_puffer_oben'}, {n: 'mitte', v: pm, haupt: !!wp.an, e: 'sensor.cmi_t_puffer_mitte'}],
        info: `Lädt den Heizungspuffer. Start, wenn Puffer oben < Soll + ${z(dEin)} K, Stopp, wenn Puffer Mitte > Soll + ${z(dAus)} K – nur solange der Heizkreis läuft. Soll = ${wpBasis ? z(wpBasis) + ' °C' : 'Heizkurve (jetzt aus)'}${wp.quelle === 'gelernt' ? '; ohne Soll gelernte Schwellen' : ''}.`,
      },
      ehzZeile(h),
      ...raeume,
      {
        abschnitt: '3 · Warmwasser & Keller', titel: 'BWWP', kurz: 'BWWP-Verdichter', gruppe: 'bwwp', gtitel: '🚿 BWWP', ginfo: 'Alle Stufen hängen am selben Speicherfühler – fällt er, springt zuerst die obere Stufe ein.', fuehler: 'Speicher', tech: 'Wolf FHS-HE, schaltet selbst nach ihrem Fühler T2 · grauer Punkt = UVR-Fühler T11', an: on(h, 'binary_sensor.bwwp_lauft') && !(hzOn && (num(h, 'sensor.bwwp_verdichter_leistung') ?? 1) < 80),
        ein: bw.start, aus: bw.stop, aus2: bw.stop_pv, aus2n: 'PV', nx: nxBw,
        punkte: [{n: 'Speicher', v: t2, haupt: true, e: E_T2}, {n: '2. Fühler', v: t11, e: E_T11}],
        info: `Schaltet nach ihrem eigenen Speicherfühler: Soll ${z(sollWp, 0)} → an < ${z(bw.start)}, aus > ${z(bw.stop)} °C; mit PV-Freigabe Soll ${z(sollPv, 0)} → aus > ${z(bw.stop_pv)} °C (gelernt, gestrichelt). Grauer Punkt = zweiter Fühler der UVR im selben Speicher, nur zum Vergleich.`,
      },
      {
        titel: 'WP lädt BWWP nach', kurz: 'WP lädt nach', gruppe: fT2 ? 'bwwp' : null, fuehler: fT2 ? 'Speicher' : '2. Fühler', tech: `UVR Funktion 11 · Ausgang A5 · Fühler ${fT2 ? 'T2 (BWWP)' : 'T11 (UVR)'}`, an: on(h, 'binary_sensor.cmi_anforderung_wp_ww_ladung'),
        ein: wEin, aus: wAus, extra: ventil && ventil !== 'Heizen' && ventil !== 'unavailable' ? `Wolf-Ventil: ${ventil}` : null,
        punkte: fT2 ? [{n: 'Speicher', v: t2, haupt: true, e: E_T2}] : [{n: '2. Fühler', v: t11, haupt: true, e: E_T11}, {n: 'Speicher', v: t2, e: E_T2}],
        info: `Die WP lädt den BWWP-Speicher über den Wärmetauscher nach: an bei Speicher < ${z(wEin)} °C, aus > ${z(wAus)} °C (Soll ${z(ws)}). Die WP kommt vor dem Heizstab (< ${z(et - 1)} °C): sie ist schneller (~8 kW) und effizienter; der Heizstab ist nur noch Reserve, wenn der Speicher trotzdem weiter abfällt.`,
      },
      {
        titel: 'Heizstab BWWP', kurz: 'Heizstab', gruppe: 'bwwp', fuehler: 'Speicher', tech: 'Heizstab der BWWP, Fühler T2', an: hzOn, ein: et - 1, aus: et + 1,
        punkte: [{n: 'Speicher', v: t2, haupt: true, e: E_T2}],
        info: `Heizstab der BWWP (~1,9 kW) erst bei T2 < ${z(et - 1)} °C, aus > ${z(et + 1)} °C (T min ${z(et, 0)} °C). Passiert nur nach viel Zapfung.`,
      },
      {
        titel: '💧 Entfeuchter', fuehler: 'Keller-Feuchte', u: '%', dez: 0, inv: true, tech: 'packages/entfeuchter.yaml · Keller H&T', an: on(h, 'binary_sensor.entfeuchter_lauft'), nx: nxEn,
        ein: en.start, aus: en.stop, aus2: pvab, aus2n: 'PV ab', gesperrt: en.automatik === false ? 'Automatik aus' : null,
        punkte: [{n: 'Keller', v: en.wert ?? num(h, E_FE), haupt: true, e: E_FE}],
        info: `An über ${z(en.start, 0)} % immer, zwischen ${z(pvab, 0)} und ${z(en.start, 0)} % nur mit PV-Überschuss (gestrichelt), aus unter ${z(en.stop, 0)} %.`,
      },
    ];
  }

  const werte = (r) => [r.ein, r.aus, r.aus2, ...r.punkte.map((p) => p.v)].filter((v) => v != null && !isNaN(v));
  function bereich(vals) {
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const pad = Math.max(2, (hi - lo) * 0.15); return [Math.floor(lo - pad), Math.ceil(hi + pad)];
  }

  // g (Gruppe, 05.10.2026): {lo, hi, erste, letzte} – gemeinsame Skala, Punkt-Beschriftung nur in der ersten Spur, Skala nur unter der letzten
  function leiste(r, g, trends) {
    const vals = werte(r);
    if (!vals.length) return '<div class="leer">keine Werte</div>';
    const [lo, hi] = g ? [g.lo, g.hi] : r.lohi || bereich(vals);   // lohi: gemeinsame Skala getrennter Zeilen (skala-Schlüssel, 06.11.2026)
    const x = (v) => ((v - lo) / (hi - lo)) * 100, d = r.dez ?? 1;
    // r.lab (06.11.2026): Spur mit eigenem Fühler in einer Gruppe (Daikin) → eigene Punkt-Beschriftung, voller Abstand
    const ohneLab = g && !g.erste && !r.lab;
    let s = `<div class="spur${ohneLab ? ' folge' : ''}">`;
    // Zonen: normal an links der Ein-Schwelle; umgekehrt (inv) rechts davon, Halte-Bereich jeweils zwischen Ein und Aus
    if (r.ein != null) s += r.inv ? `<div class="zone an inv" style="left:${x(r.ein)}%;right:0"></div>` : `<div class="zone an" style="left:0;width:${x(r.ein)}%"></div>`;
    if (r.ein != null && r.aus != null) { const a = Math.min(r.ein, r.aus), b = Math.max(r.ein, r.aus); s += `<div class="zone halt" style="left:${x(a)}%;width:${x(b) - x(a)}%"></div>`; }
    const mark = (v, txt, cls, rand) => v == null ? '' : `<div class="mark ${cls}" style="left:${x(v)}%">${txt == null ? '' : `<span style="transform:translateX(${rand === 'l' ? '-100%' : rand === 'r' ? '0' : '-50%'})">${txt} ${z(v, d)}</span>`}</div>`;
    // Beschriftungen nach Lage sortiert; eng beieinander (< 22 % der Breite): linke nach links, rechte nach rechts schieben
    const ms = [{v: r.ein, txt: (r.wEin || (r.inv ? 'an' : 'an')) + (r.inv ? ' >' : ' <'), cls: 'm-ein'}, {v: r.aus, txt: (r.wAus || 'aus') + (r.inv ? ' <' : ' >'), cls: 'm-aus'}];   // wEin/wAus: Ventile auf/zu (18.11.2026)
    if (r.aus2 != null) ms.push({v: r.aus2, txt: g && !r.aus2lab ? null : r.aus2n, cls: 'm-aus2'});   // Gruppe: PV-Schwelle nur gestrichelt, Wert im ⓘ-Text
    const sm = ms.filter((m) => m.v != null && m.txt != null).sort((a, c) => a.v - c.v);
    for (let i = 1; i < sm.length; i++) if (Math.abs(x(sm[i].v) - x(sm[i - 1].v)) < 22) { if (!sm[i - 1].rand) sm[i - 1].rand = 'l'; sm[i].rand = 'r'; }
    for (const m of ms) s += mark(m.v, m.txt, m.cls, m.rand);
    // zwei Punkte eng beieinander (< 25 % der Breite, 05.10.2026): linke Beschriftung endet am Punkt, rechte beginnt dort
    const pk = r.punkte.filter((p) => p.v != null), engP = pk.length > 1 && Math.abs(x(pk[0].v) - x(pk[1].v)) < 25;
    const links = engP ? [...pk].sort((a, c) => a.v - c.v)[0] : null;
    // 06.11.2026 (Nutzer: „Mittel 30 min 2,7 / 60 min 2,8“ zu gedrängt): je Seite 10 px Abstand zum Punkt statt 2 px
    for (const p of pk) { const tr = !engP ? '-50%' : p === links ? 'calc(-100% - 10px)' : '10px';
      const txt = ohneLab ? '' : `<span style="transform:translateX(${tr})">${p.n ? esc(p.n) + ' ' : ''}${z(p.v, d)}${p.rech ? ` <small>${esc(p.rech)}</small>` : ''}</span>`;
      const tg = trends && p.e ? trends[p.e] : null;
      let pf = '';
      // Pfeil nur am entscheidenden Punkt, immer seitlich (06.10.2026: unter dem Punkt war er nicht zu erkennen);
      // gezeichnetes Dreieck statt ▸ (Glyphe saß unter der Mitte), dunkler Rand → liegt sichtbar über einem Nachbarpunkt
      if (p.haupt && tg != null && Math.abs(tg) >= TREND_MIN) {
        const zu = aufZu(r, tg), dbl = Math.abs(tg) >= 1, w = dbl ? 16 : 9;
        const dd = tg > 0 ? 'M1.5 1.5 L7.5 6 L1.5 10.5Z' + (dbl ? ' M8.5 1.5 L14.5 6 L8.5 10.5Z' : '') : 'M7.5 1.5 L1.5 6 L7.5 10.5Z' + (dbl ? ' M14.5 1.5 L8.5 6 L14.5 10.5Z' : '');
        pf = `<svg class="pf ${tg > 0 ? 'r' : 'l'} ${zu ? 'zu' : ''}" width="${w}" height="12" viewBox="0 0 ${w} 12"><path d="${dd}"/></svg>`;
      }
      const tt = `${esc(p.n)} ${z(p.v, d)} ${r.u || '°C'}${tg != null ? ` · ${tg >= 0 ? '+' : '−'}${z(Math.abs(tg))}${proH(r)} (30 min)` : ''}`
      const tt2 = p.tip ? esc(p.tip) + (tg != null ? ` · ${tg >= 0 ? '+' : '−'}${z(Math.abs(tg))}${proH(r)} (30 min)` : '') : tt;
      s += `<div class="pkt ${p.haupt ? 'haupt' : ''}" style="left:${x(p.v)}%" title="${tt2}">${txt}${pf}</div>`; }
    s += '</div>' + (g && !g.letzte ? '<div class="abst"></div>' : `<div class="skala"><span>${lo}</span><span>${hi} ${r.u || '°C'}</span></div>`);
    return s;
  }

  // Abstand zur Schaltschwelle + Tendenz (früher eigene Zeile „→ …“, seit 06.10.2026 im ⓘ-Text)
  function naechstes(r, trends) {
    const h = r.punkte.find((p) => p.haupt) || r.punkte[0];
    const v = h && h.v, d = r.dez ?? 1, u = r.u || '°C';
    if (v == null || r.ein == null || r.aus == null) return '';
    const tr = trends && h.e ? trends[h.e] : null;
    let t = '';
    if (tr != null && Math.abs(tr) >= TREND_MIN) {
      t = ` · ${tr > 0 ? 'steigt' : 'fällt'} ${z(Math.abs(tr))}${proH(r)}`;
      const rest = (r.an ? r.aus - v : v - r.ein) * (r.inv ? -1 : 1);
      if (!r.gesperrt && aufZu(r, tr) && rest > 0) { const std = rest / Math.abs(tr);
        if (std <= 24) t += ` · ${std < 1 ? Math.max(1, Math.round(std * 60)) + ' min' : z(std) + ' h'}`; }
    }
    if (r.gesperrt) return r.gesperrt + t;
    const gr = r.inv ? ['<', '>'] : ['>', '<'];
    if (r.an) return `aus bei ${r.fuehler} ${gr[0]} ${z(r.aus, d)} ${u} · noch ${z(Math.abs(r.aus - v), d)}${ein(r)}` + t;
    if (r.inv ? v > r.ein : v < r.ein) return `jenseits der Einschalt-Schwelle – startet gleich` + t;
    return `an erst bei ${r.fuehler} ${gr[1]} ${z(r.ein, d)} ${u} · noch ${z(Math.abs(v - r.ein), d)}${ein(r)}` + t;
  }

  // 19.11.2026 (Nutzer, Entwurf ok): Linien-Icons wie im Küchen-Panel statt Emoji – Emoji am Titelanfang wird ersetzt
  const ICON = {
    '♨️': ['#fb923c', '<path d="M3 20h18"/><path d="M5 16V7a2 2 0 0 1 4 0v9a2 2 0 0 0 4 0V7a2 2 0 0 1 4 0v9a2 2 0 0 0 2 2"/>'],
    '🌀': ['#22d3ee', '<rect x="3" y="5" width="18" height="8" rx="2"/><path d="M7 16c0 2-1 3-1 4M12 16v4M17 16c0 2 1 3 1 4"/>'],
    '🛋️': ['#a78bfa', '<path d="M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M3 11h18v6H3zM5 17v2M19 17v2"/>'],
    '🌿': ['#4ade80', '<path d="M5 19c0-8 5-14 15-14 0 10-6 15-14 15"/><path d="M5 19l8-8"/>'],
    '🔥': ['#ef4444', '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="12" r="4"/><path d="M9 8v8M5 12h8M16 9h2M16 12h2M16 15h2"/>'],
    '🌡️': ['#e53935', '<path d="M14 14.76V5a2 2 0 0 0-4 0v9.76a4 4 0 1 0 4 0z"/>'],
    '⚡': ['#f59e0b', '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'],
    '🚿': ['#60a5fa', '<rect x="6" y="2" width="12" height="20" rx="5"/><path d="M12 8c1.5 2 2.5 3.2 2.5 4.6a2.5 2.5 0 0 1-5 0c0-1.4 1-2.6 2.5-4.6z"/>'],
    '💧': ['#94a3b8', '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8"/><path d="M12 10c1.5 2 2.5 3.2 2.5 4.6a2.5 2.5 0 0 1-5 0c0-1.4 1-2.6 2.5-4.6z"/>'],
  };
  function titelHtml(titel) {
    for (const [em, [c, p]] of Object.entries(ICON)) {
      if (String(titel).startsWith(em + ' ')) return `<svg class="ico" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>${esc(titel.slice(em.length + 1))}`;
    }
    return esc(titel);
  }

  // Kopfzeile „Als Nächstes“: Titel [AN] → aus ≈ 14:00 (Zusatz) ⓘ
  function kopfNx(titel, nx, ib) {
    if (!nx) return `<span class="kl"><span class="t">${titelHtml(titel)}</span></span>${ib}`;
    const st = nx.ohnePill ? '' : nx.an ? `<span class="zs an">${nx.anTxt || 'AN'}</span>` : `<span class="zs">${nx.ausTxt || 'AUS'}</span>`;   // anTxt/ausTxt: Ventile AUF/ZU (18.11.2026)
    const ohne = !nx.keineZeit && nx.ohne && !hatZeit(nx.iso);
    const wann = nx.keineZeit || ohne ? '' : ` <b class="${nx.bald ? 'bald' : ''}">${esc(zeit(nx.iso))}</b>`;
    const was = ohne ? esc(nx.ohne) : nx.keineZeit && nx.bald ? `<b class="bald">${esc(nx.was)}</b>` : esc(nx.was);
    return `<span class="kl"><span class="t">${titelHtml(titel)}</span> <span class="nx">${st}${st ? ' → ' : ''}${was}${wann}${nx.zusatz ? ` <span class="f">(${esc(nx.zusatz)})</span>` : ''}</span></span>${ib}`;
  }
  const infoBlock = (offen, teile, tech, html) => `<div class="i" ${offen ? '' : 'hidden'}>${teile.filter(Boolean).map(esc).join('<br>')}${tech ? `<br><span class="tech">${esc(tech)}</span>` : ''}${html || ''}</div>`;

  // Heizkurve F7 (06.10.2026, Nutzerwunsch): Parameter von den CMI-Fotos 02.10.2026 – NICHT live, bei Änderung hier nachziehen.
  // 15.11.2026 (Jochen, Nutzer-Foto 10:45): Kurve −0,5 K → +10 °C 27,5 / −20 °C 44,5, Min 28 (vorher 28 / 45).
  // 14.12.2026 11:08 (Nutzer, Schwenk): +10 °C 28,0 / −20 °C 44,0 (mild wärmer, −5 °C gleich).
  // Gerade durch (+10 °C → 28,0) und (−20 °C → 44,0), Min 28, Heizgrenze 10-min-Mittel > 20 °C aus (an < 19). Raumeinfluss 15 % verschiebt leicht.
  // Kandidat (Wochenauswertung): +10-Punkt 27, Heizgrenze 17 – nur gestrichelt zum Vergleich.
  const HK = {p1: [10, 28], p2: [-20, 44], min: 28, max: 48, grenze: 20, kand: {p1: [10, 27], grenze: 17}};
  const hkSoll = (a, p1 = HK.p1, grenze = HK.grenze) => a > grenze ? null : a <= HK.p2[0] ? HK.p2[1]
    : Math.min(HK.max, p1[1] + (p1[0] - a) * (HK.p2[1] - p1[1]) / (p1[0] - HK.p2[0]));  // ohne Min – Min 28 gilt erst nach der Verschiebung (pfad); 14.12.2026: über +10 °C geht die Gerade weiter (gemessen 17./18.11.: 12,4 °C → 29,4 statt flach 30,7)
  // 24.11.2026 (Nutzer: „mit Werten alleine kriege ich das nicht hin“, Entwurf ok): Daikin-Soll-Modulation als Feld WiGa Mitte × WZ.
  // Schwellen = packages/daikin_regel.yaml „Daikin-Soll modulieren“ (Ziel/Bremse seit 29.11. aus Helfern, Abstände ±0,25/±0,75/+0,3/−0,2 fest) → bei Änderung MOD nachziehen.
  // 29.11.2026: Ziel Mitte + WZ-Bremse live aus input_number.daikin_mitte_ziel / daikin_wz_bremse (vorher fest 20,0 / +0,2)
  // 06.12.2026 23:50 (Variante E): Feld jetzt WiGa Mitte × WiGa Ecke (statt WZ) – Führungswert = schlechterer von Mitte und Ecke + 2,5,
  // Deckel Mitte ≥ Ziel + 0,8 (21,3) → runter; WZ-Bremse entfernt. Schwellen = daikin_regel.yaml (t_eff, deckel, gross_*) → bei Änderung hier nachziehen.
  let modNr = 0; const MODL = {ziel: null, rp: false};
  const MODG = {W: 340, H: 214, L: 34, R: 10, T: 16, B: 26, x0: 18.5, x1: 22, y0: 15.5, y1: 19.5};   // Geometrie Feld (auch für 24-h-Replay), y = Ecke
  function modGrafik(mitte, wz, ecke, soll, wzSoll, dkAn, letzter, naechster, lueften) {
    const MOD = {ziel: MODL.ziel ?? 20.5, band: 0.25, gross: 0.75, off: 2.5, deckel: 0.8, deckel2: 1.25, min: 18, max: 24};
    const id = 'mg' + (++modNr), {W, H, L, R, T, B, x0, x1, y0, y1} = MODG;
    const X = (a) => L + (a - x0) / (x1 - x0) * (W - L - R), Y = (v) => T + (y1 - v) / (y1 - y0) * (H - T - B);
    const cl = (v, a, b) => Math.max(a, Math.min(b, v));
    const mK = MOD.ziel - MOD.band, mK2 = MOD.ziel - MOD.gross, mW = MOD.ziel + MOD.band, mW2 = MOD.ziel + MOD.gross;
    const eK = mK - MOD.off, eK2 = mK2 - MOD.off, eW = mW - MOD.off, eW2 = mW2 - MOD.off, dk = MOD.ziel + MOD.deckel, dk2 = MOD.ziel + MOD.deckel2;
    const rect = (a, b, c, d, f) => `<rect x="${X(a)}" y="${Y(d)}" width="${X(b) - X(a)}" height="${Y(c) - Y(d)}" fill="${f}"/>`;
    const b1 = 'rgba(30,136,229,.25)', b2 = 'rgba(30,136,229,.55)', r1 = 'rgba(255,152,0,.28)', r2 = 'rgba(255,112,0,.6)';
    const sp = `<pattern id="${id}s" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="rgba(127,127,127,.12)"/><line x1="0" y1="0" x2="0" y2="6" stroke="rgba(127,127,127,.55)" stroke-width="2"/></pattern>`;
    let g = rect(x0, x1, y0, y1, 'rgba(127,127,127,.10)');
    // zu kühl: Mitte < 20,25 ODER Ecke < 17,75 (kräftig: ≤ 19,75 / ≤ 17,25) – nur links vom Deckel
    g += rect(x0, Math.min(mK, dk), y0, y1, b1) + rect(x0, dk, y0, eK, b1) + rect(x0, mK2, y0, y1, b2) + rect(x0, dk, y0, eK2, b2);
    // zu warm: Mitte > 20,75 UND Ecke > 18,25 (kräftig ≥ 21,25 / ≥ 18,75) · Deckel Mitte ≥ 21,3 immer runter (kräftig ≥ 21,75)
    g += rect(mW, x1, eW, y1, r1) + rect(mW2, x1, eW2, y1, r2) + rect(dk, x1, y0, y1, r1) + rect(dk2, x1, y0, y1, r2);
    for (const v of [16, 17, 18, 19]) g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="rgba(127,127,127,.18)"/><text x="${L - 4}" y="${Y(v) + 3}" text-anchor="end">${z(v)}</text>`;
    for (const a of [19, 19.5, 20, 20.5, 21, 21.5, 22]) g += `<line x1="${X(a)}" x2="${X(a)}" y1="${T}" y2="${H - B}" stroke="rgba(127,127,127,.18)"/><text x="${X(a)}" y="${H - B + 12}" text-anchor="middle">${z(a)}</text>`;
    g += `<rect x="${X(mK)}" y="${Y(y1)}" width="${X(mW) - X(mK)}" height="${Y(eK) - Y(y1)}" fill="none" stroke="#43a047" stroke-width="1.2" stroke-dasharray="3 2"/>`;
    const lab = (x, y, s, c) => `<text x="${x}" y="${y}" text-anchor="middle" style="font-weight:600;fill:${c}">${s}</text>`;
    g += lab((X(x0) + X(mK2)) / 2, Y(19.1), '+1,0', '#fff') + lab((X(mK2) + X(mK)) / 2, Y(19.1), '+0,5', '#1e88e5') + lab((X(mK) + X(mW)) / 2, Y(19.1), 'halten', '#43a047');
    g += lab((X(mW) + X(dk)) / 2, Y(19.1), '−', '#ef6c00') + lab((X(dk) + X(x1)) / 2, Y(17.2), 'Deckel', '#ef6c00');
    g += lab((X(mK) + X(dk)) / 2, Y((y0 + eK) / 2) + 3, 'Ecke kalt: +0,5 / +1,0', '#1e88e5');
    if (mitte != null && ecke != null) {
      const cx = X(cl(mitte, x0, x1)), cy = Y(cl(ecke, y0, y1)), li = mitte > 21.2;
      g += `<g class="mj"><circle cx="${cx}" cy="${cy}" r="5" fill="#e53935" stroke="#fff" stroke-width="1.2"/><text x="${cx + (li ? -8 : 8)}" y="${cy - 8}" text-anchor="${li ? 'end' : 'start'}" style="font-weight:600;fill:#e53935">jetzt</text></g>`;
    }
    g += `<text x="${W - R}" y="${H - 2}" text-anchor="end">WiGa Mitte °C</text><text x="4" y="${T - 2}">WiGa Ecke °C</text>`;
    // was die Regel als Nächstes macht (gleiche Reihenfolge wie „ziel“ in daikin_regel.yaml)
    let ziel = soll, txt;
    if (soll == null || mitte == null || ecke == null) txt = 'Werte fehlen';
    else {
      const te = Math.min(mitte, ecke + MOD.off), dc = mitte >= dk;
      const zuW = te > mW || dc, zuK = te < mK && !dc, gW = te >= mW2 || mitte >= dk2, gK = te <= mK2;
      if (zuW) { ziel = Math.max(MOD.min, soll - (gW ? 1 : 0.5)); txt = ziel === soll ? `zu warm, aber schon am unteren Ende ${MOD.min}` : `zu warm → ${z(soll)} → ${z(ziel)}`; }
      else if (zuK && lueften) txt = `zu kühl, aber Lüften-Pause (WiGa-Tür offen oder vor < 30 min zu) → hält ${z(soll)}`;
      else if (zuK) { ziel = Math.min(MOD.max, soll + (gK ? 1 : 0.5)); txt = ziel === soll ? `zu kühl, aber schon am oberen Ende ${MOD.max}` : `zu kühl → ${z(soll)} → ${z(ziel)}`; }
      else txt = `passt → hält ${z(soll)}`;
      if (!dkAn) { txt = `Daikin aus – beim nächsten Start: Mitte unter ${z(mK2, 2)} → 22, sonst letztes Soll (${z(soll)})`; ziel = soll; }
    }
    const sx = (a) => L + (a - MOD.min) / (MOD.max - MOD.min) * (W - L - R), farbe = ziel < soll ? '#ef6c00' : '#1e88e5';
    let s = `<defs><marker id="${id}p" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="${farbe}"/></marker></defs>`
      + `<rect x="${sx(MOD.min)}" y="10" width="${sx(MOD.max) - sx(MOD.min)}" height="10" rx="3" fill="rgba(127,127,127,.15)"/>`;
    for (let a = MOD.min; a <= MOD.max + 1e-9; a += 0.5) s += `<line x1="${sx(a)}" x2="${sx(a)}" y1="8" y2="22" stroke="rgba(127,127,127,.35)"/>` + (a % 1 === 0 ? `<text x="${sx(a)}" y="34" text-anchor="middle">${a}</text>` : '');
    if (soll != null && ziel !== soll) s += `<line x1="${sx(soll)}" x2="${sx(ziel)}" y1="15" y2="15" stroke="${farbe}" stroke-width="2.5" marker-end="url(#${id}p)"/>`;
    if (soll != null) s += `<circle cx="${sx(cl(soll, MOD.min, MOD.max))}" cy="15" r="5" fill="${dkAn ? '#e53935' : '#9ca3af'}" stroke="#fff" stroke-width="1.2"/>`;
    s += `<text x="4" y="18">Soll</text>`;
    // 24.11.2026 abends: Ecke-Leiste = nur noch Frostschutz der WiGa-Ventile (auf < 16, zu > 17, dazwischen bleibt es)
    const ex = (a) => L + (a - 15) / 5 * (W - L - R);
    let e = `<defs>${sp.replace(`id="${id}s"`, `id="${id}e"`)}</defs><rect x="${ex(15)}" y="10" width="${ex(16) - ex(15)}" height="10" fill="rgba(67,160,71,.5)"/>`
      + `<rect x="${ex(16)}" y="10" width="${ex(17) - ex(16)}" height="10" fill="url(#${id}e)"/><rect x="${ex(17)}" y="10" width="${ex(20) - ex(17)}" height="10" fill="rgba(127,127,127,.12)"/>`;
    for (const a of [15, 16, 17, 18, 19, 20]) e += `<text x="${ex(a)}" y="34" text-anchor="middle">${a}</text>`;
    if (ecke != null) e += `<circle cx="${ex(cl(ecke, 15, 20))}" cy="15" r="5" fill="#e53935" stroke="#fff" stroke-width="1.2"/>`;
    e += `<text x="4" y="18">Ecke</text>`;
    const st = 'style="width:100%;max-width:520px;display:block;margin-top:6px;font:9px sans-serif;fill:#9ca3af"';
    return `<div class="hkurve"><div style="margin-top:10px;font-weight:600">Wie stellt die Regel das Daikin-Soll? (alle 15 min ein Schritt)</div>`
      + `<svg class="modfeld" viewBox="0 0 ${W} ${H}" ${st}>${g}<g class="rp"></g></svg>`
      // 03.12.2026 (Nutzer: „24-h-Replay, nur Spielerei“): Knopf spielt die letzten 24 h ab (Spur 3 h, ▲/▼ Soll-Schritte), nur im Dashboard
      + (MODL.rp ? `<div class="rpz"><button class="rpb" data-rp="1">▶ 24 h abspielen</button><span class="rpt tech"></span></div>` : '')
      + `<div class="tech"><b style="color:#e53935">●</b> jetzt: Mitte ${z(mitte)} · Ecke ${z(ecke)} °C · Ablesen: Feld unter dem Punkt = nächster Schritt. Es zählt der schlechtere Wert von Mitte und Ecke + 2,5 (Ecke ${z(eK, 2)} zählt wie Mitte ${z(mK, 2)}). Blau = Daikin wärmer stellen, Orange = kühler, grün umrandet = Ziel (Mitte ${z(MOD.ziel)} ± ${z(MOD.band, 2)}, Ecke ab ${z(eK, 2)}). Deckel: Mitte ab ${z(dk)} °C immer kühler, auch wenn die Ecke noch kalt ist. Kräftige Farbe = großer Schritt 1,0 K.</div>`
      + `<div style="margin-top:8px;font-weight:600">→ ${txt}</div>`
      + `<svg viewBox="0 0 ${W} 38" ${st}>${s}</svg>`
      + `<div class="tech">Daikin-Soll bleibt zwischen ${MOD.min} und ${MOD.max}${letzter ? ' · letzter Schritt ' + letzter : ''}${dkAn && naechster ? ' · nächster frühestens ' + naechster : ''}</div>`
      + `<svg viewBox="0 0 ${W} 38" ${st}>${e}</svg>`
      + `<div class="tech">Leiste Ecke = Frostschutz der WiGa-Ventile: Bei Frost-Modus + Daikin ist die WiGa nur im Takt offen; fällt die Ecke trotzdem <span style="color:#43a047">unter 16</span> → Ventile auf, schraffiert 16–17 → bleibt, wie es ist, über 17 → wieder zu. Beim Lüften (Tür offen oder vor < 30 min zu) wartet der Frostschutz, und die Daikin wird nicht wärmer gestellt.</div></div>`;
  }

  // 08.12.2026 (Nutzer, Entwurf entwurf_wann_aussen ok, Aufbau nach Gemini): „Wer heizt wann nach außen?“ – ein Block oben, gemeinsame Außen-Achse
  // (mind. −6 … +6 °C), je Gerät ein Balken mit rotem Punkt; Punkte gestrichelt verbunden (Daikin sitzt im Betrieb auf dem 60-min-Mittel → Linie
  // knickt, wenn es hinterherhinkt), Tendenzpfeil 30 min (orange = auf eine Schwelle dieses Balkens zu). Ersetzt wigaGrafik() + Frost-Zeile.
  // Schwellen live: daikin_aus_ueber, ventile_takt_unter, wz_frost_zu, wiga_mitte_auf/zu, wz_soll, Takt-Helfer; Frost-Modus −2/−1 fest (schema_werte.yaml).
  const ABC = {hk: '#fb923c', dk: '#22d3ee', wg: '#4ade80', wz: '#f472b6', takt: '#a78bfa'};
  function aussenDaten(h) {
    const g = ((h.states['sensor.naechster_start'] || {}).attributes || {}).geraete || {}, hk = g.hk || {};
    const o30 = num(h, 'sensor.daikin_regel_oat_30_min') ?? num(h, 'sensor.cmi_t_aussen'), o60 = num(h, 'sensor.daikin_regel_oat_60_min') ?? o30;
    const tMin = num(h, 'input_number.wiga_takt_auf_min') ?? 30, zyk = num(h, 'input_number.wiga_takt_zyklus_min') ?? 90;
    const jd = new Date(), pos = zyk > 0 ? (jd.getHours() * 60 + jd.getMinutes()) % zyk : 0;
    return {o30, o60, hkAn: !!hk.an, hkStop: hk.stop, dkDa: !!h.states['input_select.daikin_regel_modus'],
      dkAn: (h.states['climate.wintergarten_room_temperature'] || {}).state === 'heat', dkAus: num(h, 'input_number.daikin_aus_ueber') ?? 3,
      wgDa: !!h.states['switch.wiga_antriebe'], wgAuf: on(h, 'switch.wiga_antriebe'), wzDa: !!h.states['switch.wz_antriebe'], wzAuf: on(h, 'switch.wz_antriebe'),
      frost: on(h, 'binary_sensor.wiga_frost_modus'), frostZu: on(h, 'input_boolean.wiga_frost_zu'), schw: num(h, 'input_number.ventile_takt_unter') ?? 2,
      wzFz: num(h, 'input_number.wz_frost_zu') ?? 23.5, wzSoll: num(h, 'input_number.wz_soll'), mAuf: num(h, 'input_number.wiga_mitte_auf'), mZu: num(h, 'input_number.wiga_mitte_zu'),
      s30: num(h, 'sensor.daikin_regel_stellgrosse_30_min'), s60: num(h, 'sensor.daikin_regel_stellgrosse_60_min'),
      tMin, zyk, pos};
  }
  function aussenHtml(o, trends, offen) {
    if (o.o30 == null) return '';
    const lo = Math.min(-6, Math.floor(Math.min(o.o30, o.o60) - 1)), hi = Math.max(6, Math.ceil(Math.max(o.o30, o.o60) + 1));
    const X = (v) => (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo) * 100, tr = trends ? trends['sensor.cmi_t_aussen'] : null;
    const pfeil = (pv, schwellen) => {
      if (tr == null || Math.abs(tr) < TREND_MIN) return '';
      const zu = schwellen.some((t) => (tr > 0 ? t > pv && t - pv <= 3 : t < pv && pv - t <= 3)), dbl = Math.abs(tr) >= 1, w = dbl ? 16 : 9;
      const dd = tr > 0 ? 'M1.5 1.5 L7.5 6 L1.5 10.5Z' + (dbl ? ' M8.5 1.5 L14.5 6 L8.5 10.5Z' : '') : 'M7.5 1.5 L1.5 6 L7.5 10.5Z' + (dbl ? ' M14.5 1.5 L8.5 6 L14.5 10.5Z' : '');
      return `<svg class="pf ${tr > 0 ? 'r' : 'l'} ${zu ? 'zu' : ''}" width="${w}" height="12" viewBox="0 0 ${w} 12"><path d="${dd}"/></svg>`; };
    const lane = (ico, name, st, an, wie, segs, pv, pn) => {
      let s = `<div class="al"><span class="t lt">${titelHtml(ico + ' ' + name)}</span><span class="zs${an ? ' an' : ''}">${st}</span>${wie ? `<span class="f">${esc(wie)}</span>` : ''}</div><div class="as">`;
      for (const [a, b, k, t] of segs) {
        const akt = pv >= a && pv < b, cls = k === 'h' ? 'h' : k === 'aus' ? 'aus' : '';
        s += `<div class="sg ${cls}" style="left:${X(a)}%;width:${X(b) - X(a)}%;${cls ? '' : `background:${ABC[k]};opacity:${akt ? 1 : 0.4}`}"></div>`;
        if (t) { const m = (X(a) + X(b)) / 2, l = m < 10 ? X(a) : m > 90 ? X(b) : m, tf = m < 10 ? '0' : m > 90 ? '-100%' : '-50%';
          s += `<div class="sl${akt ? ' akt' : ''}" style="left:${l}%;transform:translateX(${tf})">${esc(t)}</div>`; }
      }
      const sw = segs.map((x) => x[0]).filter((v) => v > lo);
      return s + `<div class="pkt haupt abp" style="left:${X(pv)}%" title="${esc(pn)} ${z(pv)} °C${tr != null ? ` · ${tr >= 0 ? '+' : '−'}${z(Math.abs(tr))} K/h (30 min)` : ''}">${pfeil(pv, sw)}</div></div>`; };
    // 08.12.2026 (Nutzer: „kann die Karte nicht auf Anhieb erklären“, Gemini-Entwurf gekürzt): ein Gerät = ein Balken, Heizkreis → Erzeuger
    const hm = (m) => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
    const jm = new Date().getHours() * 60 + new Date().getMinutes(), fAuf = o.zyk > 0 && o.pos < o.tMin;
    const fTxt = fAuf ? `Fenster offen bis ${hm(jm - o.pos + o.tMin)}` : `nächstes Fenster ${hm(jm - o.pos + o.zyk)}`;
    const kalt = o.o30 < o.schw, nurTakt = o.frost && o.dkAn;
    let s = `<div class="z abk" data-z="ab"><div class="kopf"><span class="kl"><span class="t">${titelHtml('🌡️ Kälte-Regeln nach Außentemperatur')}</span></span><span class="ib">ⓘ</span></div><div class="ab">`;
    s += `<div class="jt" style="left:${X(o.o30)}%">jetzt ${z(o.o30)} °C</div>`;
    if (o.dkDa) s += lane('🌀', 'Daikin WiGa', o.dkAn ? 'HEIZT' : 'AUS', o.dkAn,
      o.dkAn ? `aus erst über ${z(o.dkAus)} °C (60 min) und Stellgröße unter 60 (jetzt ${z(o.s60, 0)})` : `an unter 0 °C oder WP am Anschlag: Stellgröße ab 69 (jetzt ${z(o.s30, 0)})`,
      [[lo, 0, 'dk', 'an'], [0, o.dkAus, 'h', o.dkAn ? 'bleibt an' : 'bleibt aus'], [o.dkAus, hi, 'aus', 'aus']], o.dkAn ? o.o60 : o.o30, o.dkAn ? 'Mittel 60 min' : 'Mittel 30 min');
    if (o.wgDa) s += lane('🌿', 'Ventile WiGa', o.wgAuf ? 'AUF' : 'ZU', o.wgAuf,
      nurTakt ? `nur ${z(o.tMin, 0)} von ${z(o.zyk, 0)} min auf · ${fTxt}` : kalt ? `nach Raum + mind. ${z(o.tMin, 0)} von ${z(o.zyk, 0)} min auf · ${fTxt}` : `nach Raum (WiGa Mitte auf < ${z(o.mAuf)}, zu > ${z(o.mZu)} °C)`,
      [[lo, -2, 'takt', `nur ${z(o.tMin, 0)}/${z(o.zyk, 0)} min`], [-2, -1, 'h', ''], [-1, o.schw, 'takt', `Raum + mind. ${z(o.tMin, 0)}/${z(o.zyk, 0)}`], [o.schw, hi, 'wg', 'nach Raum']], o.o30, 'Mittel 30 min');
    if (o.wzDa) s += lane('🛋️', 'Ventile WZ', o.wzAuf ? 'AUF' : 'ZU', o.wzAuf,
      nurTakt ? 'im Wechsel mit der WiGa (deren Fenster + 5 min zu)' : kalt ? `offen, zu erst über ${z(o.wzFz)} °C` : `nach Raum (${z(o.wzSoll)} ± 0,2 °C)`,
      [[lo, -2, 'wz', 'Wechsel mit WiGa'], [-2, -1, 'h', ''], [-1, o.schw, 'wz', `offen bis ${z(o.wzFz)}`], [o.schw, hi, 'wg', 'nach Raum']], o.o30, 'Mittel 30 min');
    s += '<div class="ax">';
    for (const t of [...new Set([-2, -1, 0, o.schw, o.dkAus])].filter((t) => t > lo && t < hi)) s += `<i style="left:${X(t)}%"></i><span style="left:${X(t)}%">${t < 0 ? '−' + z(-t, 0) : t > 0 ? '+' + z(t, 0) : '0'}</span>`;
    s += '<span class="axe">außen °C</span></div></div>';
    if (kalt && o.zyk > 0) {
      const P = (m) => m / o.zyk * 100, wzP = o.frostZu;
      s += `<div class="tk"><div class="tkl">WiGa-Takt (unter +${z(o.schw, 0)} °C): alle ${z(o.zyk, 0)} min ab 00:00 · jetzt Minute ${o.pos}</div><div class="tkb">`
        + `<div style="width:${P(o.tMin)}%;background:${ABC.takt};border-radius:5px 0 0 5px"></div>`
        + (wzP ? `<div style="width:${P(5)}%;background:rgba(127,127,127,.3)"></div><div style="width:${P(o.zyk - o.tMin - 5)}%;background:${ABC.wz};border-radius:0 5px 5px 0"></div>`
          : `<div style="width:${P(o.zyk - o.tMin)}%;background:${ABC.wg};opacity:.45;border-radius:0 5px 5px 0"></div>`)
        + `<div class="pkt haupt" style="left:${P(o.pos)}%"></div></div><div class="tka"><span>0</span><span>${z(o.tMin, 0)}${wzP ? ' + 5' : ''}</span><span>${z(o.zyk, 0)} min</span></div>`
        + `<div class="f"><b style="color:${ABC.takt}">■</b> WiGa sicher auf ${wzP ? `· 5 min Pause · <b style="color:${ABC.wz}">■</b> WZ auf, WiGa zu` : `· <b style="color:${ABC.wg}">■</b> WiGa nach Raum · WZ taktet nicht`}</div></div>`;
    }
    s += `<div class="f abfn"><b>Nicht nach außen:</b> Heizkreis (Heizgrenze${o.hkStop != null ? ' ' + z(o.hkStop) + ' °C' : ''}) und WP-Heizstab → Abschnitt Erzeuger.</div>`;
    s += infoBlock(offen, [
      `Ein Balken je Gerät, alle auf derselben Außentemperatur (Mittel 30 min; Daikin im Betrieb Mittel 60 min). Roter Punkt = jetzt, kräftig = gilt gerade, schraffiert = bleibt, wie es war.`,
      `Daikin: an unter 0 °C oder wenn die WP am Anschlag läuft (Stellgröße 30 min ab 69, auch über 3 °C) oder der WP-Heizstab heizt; aus erst über +${z(o.dkAus)} °C (60 min) und Stellgröße unter 60 und mind. 60 min gelaufen.`,
      `Ventile WiGa: unter +${z(o.schw)} °C zusätzlich ${z(o.tMin, 0)} von ${z(o.zyk, 0)} min sicher auf, damit der Estrich nicht auskühlt. Frost (≤ −2 °C, aus über −1) + Daikin heizt: nur noch im Takt auf, die Luft macht die Daikin; Ecke < 16 °C → auf.`,
      `Ventile WZ: unter +${z(o.schw)} °C offen, zu erst über ${z(o.wzFz)} °C (auf unter ${z(o.wzFz - 0.3)}). Bei Frost + Daikin im Wechsel: im WiGa-Fenster + 5 min zu, nie beide gleichzeitig offen.`,
    ], 'daikin_regel.yaml · wiga_zone.yaml · wz_zone.yaml · schema_werte.yaml (Frost-Modus)', '');
    return s + '</div>';
  }

  function heizkurve(au, f7) {
    const W = 320, H = 150, L = 30, R = 8, T = 10, B = 24, x0 = -20, x1 = 25, y0 = 20, y1 = 50;
    const X = (a) => L + (a - x0) / (x1 - x0) * (W - L - R), Y = (v) => T + (y1 - v) / (y1 - y0) * (H - T - B);
    // 23.10.2026 (Nutzer): Kurve live mitschieben – Abstand echtes Soll (A22) ↔ Grundkurve beim jetzigen Außenwert = Parallelverschiebung
    // durch Raumsoll (F6, seit 23.10. 22,5 statt 21) + Raumeinfluss 15 %; gezeichnet bis Max 48 / Min 28
    const off = au != null && f7 != null && f7 > 10 && hkSoll(au) != null ? f7 - hkSoll(au) : 0, mitOff = Math.abs(off) >= 0.5;
    const pfad = (p1, gr, d = 0) => { const pts = []; for (let a = x0; a <= gr + 1e-9; a += 0.5) pts.push(`${X(a).toFixed(1)},${Y(Math.min(HK.max, Math.max(HK.min, hkSoll(a, p1, gr) + d))).toFixed(1)}`); return pts.join(' '); };
    let g = '';
    for (const v of [25, 30, 35, 40, 45]) g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="rgba(127,127,127,.18)"/><text x="${L - 4}" y="${Y(v) + 3}" text-anchor="end">${v}</text>`;
    for (const a of [-20, -10, 0, 10, 20]) g += `<line x1="${X(a)}" x2="${X(a)}" y1="${T}" y2="${H - B}" stroke="rgba(127,127,127,.18)"/><text x="${X(a)}" y="${H - B + 12}" text-anchor="middle">${a}</text>`;
    g += `<rect x="${X(HK.grenze)}" y="${T}" width="${X(x1) - X(HK.grenze)}" height="${H - T - B}" fill="rgba(127,127,127,.12)"/><text x="${(X(HK.grenze) + X(x1)) / 2}" y="${T + 12}" text-anchor="middle">aus</text>`;
    // 23.10.2026 (Nutzer: „wie liest man das?“): bei verschobener Kurve nur noch Grundkurve grau gepunktet, Kandidat ausgeblendet (lag fast deckungsgleich)
    if (mitOff) g += `<polyline points="${pfad(HK.p1, HK.grenze)}" fill="none" stroke="#9ca3af" stroke-width="1.4" stroke-dasharray="2 3"/>`;
    else g += `<polyline points="${pfad(HK.kand.p1, HK.kand.grenze)}" fill="none" stroke="#9ca3af" stroke-width="1.3" stroke-dasharray="4 3"/>`;
    g += `<polyline points="${pfad(HK.p1, HK.grenze, mitOff ? off : 0)}" fill="none" stroke="#ff9800" stroke-width="2.2"/>`;
    if (au != null) {
      const an = f7 != null && f7 > 10, v = an ? f7 : y0;
      g += `<circle cx="${X(Math.max(x0, Math.min(x1, au)))}" cy="${Y(Math.max(y0, Math.min(y1, v)))}" r="4.5" fill="#e53935" stroke="#fff" stroke-width="1"/>`;
      // Beschriftung rechts oberhalb (Kurve fällt nach rechts → dort frei); ganz rechts (> 15 °C) links unterhalb
      const links = au > 15;
      g += `<text x="${X(Math.max(x0, Math.min(x1, au))) + (links ? -8 : 9)}" y="${Y(Math.max(y0, Math.min(y1, v))) + (links ? 16 : -9)}" text-anchor="${links ? 'end' : 'start'}" fill="#e53935" style="font-weight:600">${an ? z(f7) + ' °C' : 'aus'} bei ${z(au)} °C</text>`;
    }
    g += `<text x="${W - R}" y="${H - 2}" text-anchor="end">außen °C</text><text x="4" y="${T - 1}">VL °C</text>`;
    return `<div class="hkurve"><svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:520px;display:block;margin-top:6px;font:9px sans-serif;fill:#9ca3af">${g}</svg>`
      + (mitOff
        ? `<div class="tech"><b style="color:#ff9800">━</b> Vorlauf-Soll, das die UVR jetzt fährt · <b style="color:#e53935">●</b> jetzt · <b style="color:#9ca3af">┈</b> Grundkurve wie eingestellt (+10 °C → 28,0, −20 °C → 44,0, min. 28)<br>`
          + `Die orange Kurve liegt ${z(Math.abs(off))} K ${off > 0 ? 'über' : 'unter'} der Grundkurve: das Raumsoll (F6, je Grad über 20 °C +1,6 K) verschiebt sie parallel; der Raumeinfluss 15 % wirkt erst ab 1 K Abweichung WZ ↔ Raumsoll. Ablesen: Außentemperatur unten suchen, senkrecht hoch bis Orange → Vorlauf links.</div></div>`
        : `<div class="tech"><b style="color:#ff9800">━</b> Heizkurve (Vorlauf-Soll der UVR) · <b style="color:#e53935">●</b> jetzt (echtes Soll) · <b>╌</b> Kandidat: +10-Punkt 27 °C, Heizgrenze 17 °C</div></div>`);
  }

  class VgsSchwellen extends HTMLElement {
    setConfig(c) { this._c = c || {}; }
    getCardSize() { return 8; }
    getGridOptions() { return {columns: 'full', min_rows: 6}; }
    set hass(h) {
      this._hass = h;
      const rs = zeilen(h); this._ab = aussenDaten(h);
      if (!this._trendT || Date.now() - this._trendT > 5 * 60e3) this._ladeTrend();
      const key = JSON.stringify(rs) + JSON.stringify(this._ab) + JSON.stringify(this._trend || {}) + Math.floor(Date.now() / 60e3);
      if (key === this._key) return; this._key = key;
      if (!this._root) {
        this._root = this.attachShadow({mode: 'open'}); this._offen = new Set();
        // Zeile antippen → Erklärung + Fachbegriffe ein/aus
        this._root.addEventListener('click', (ev) => {
          if (ev.composedPath().some((x) => x.dataset && x.dataset.rp)) { ev.stopPropagation(); this._rpKlick(); return; }
          const z = ev.composedPath().find((x) => x.dataset && x.dataset.z != null); if (!z) return;
          const i = z.dataset.z; this._offen.has(i) ? this._offen.delete(i) : this._offen.add(i);
          this._key = null; this.hass = this._hass;
        });
      }
      const titel = this._c.titel === false ? '' : (this._c.titel || 'Wann schaltet was?');
      // 28.11.2026 (Nutzer: Reiter Heizung springt am Seitenende zurück, gemessen _rad_mess.mjs: immer genau Kartenhöhe 1022 px vor dem Ende):
      // beim Neuaufbau per innerHTML ist die Karte kurz leer → WebKit kürzt die Seite und klemmt die Scrollposition. Höhe halten, bis neu gezeichnet.
      { this.style.display = 'block'; const h0 = this.getBoundingClientRect().height; if (h0 > 50) this.style.minHeight = Math.round(h0) + 'px';
        clearTimeout(this._mhT); this._mhT = setTimeout(() => { this.style.minHeight = ''; }, 400); }
      this._root.innerHTML = `<style>
        ha-card{display:block;padding:12px 16px 8px;position:relative;isolation:isolate;--vgs-bg:var(--ha-card-background,var(--card-background-color,#1c1c1c))}
        .skl{position:absolute;left:0;top:0;z-index:-1;pointer-events:none;overflow:visible}   /* 06.11.2026 Linie zwischen Zeilen gleicher Skala, hinter allem */
        .skl line{stroke:var(--primary-text-color);stroke-opacity:.6;stroke-width:1;stroke-dasharray:3 3}   /* gleich wie .jl (Nutzer: einheitlich gestrichelt) */
        .t,.nx,.ib,.pkt span,.mark span,.skala span{background:var(--vgs-bg)}   /* Text deckt die Linie ab */   /* display:block für die Anzeigeseite (dort ist ha-card ein unbekanntes Element) */
        [hidden]{display:none!important}
        .kl{flex:1;min-width:0}
        .kt{display:flex;justify-content:space-between;align-items:center;gap:8px;cursor:pointer}
        h2{margin:0;font-size:20px;font-weight:400;color:var(--primary-text-color)}
        .z{padding:10px 0 6px;border-top:1px solid var(--divider-color)}
        .z:first-of-type{border-top:0}
        .kopf{display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap}
        .t{font-weight:500;color:var(--primary-text-color)}.ico{vertical-align:-5px;margin-right:6px}
        .nx{color:var(--primary-text-color);font-size:14px}
        .nx b{font-weight:600}.nx b.bald,.bald{color:#facc15}
        .zs{display:inline-block;font-size:12px;font-weight:600;letter-spacing:.3px;padding:1px 9px;border-radius:10px;background:rgba(127,127,127,.22);color:#9ca3af;vertical-align:1px}.zs.an{background:rgba(34,197,94,.25);color:#86efac}   /* Pille AN/AUS überall gleich (Nutzer 06.10.2026) */
        .f{color:var(--secondary-text-color);font-size:12px;font-weight:400}
        .st{font-size:12px;padding:1px 8px;border-radius:10px;background:var(--divider-color);color:var(--secondary-text-color);white-space:nowrap}
        .st.an{background:rgba(34,197,94,.22);color:#22c55e}   /* läuft = grün (Nutzer 05.10.2026) */
        .st.wart{background:rgba(120,120,120,.15)}
        .spur{position:relative;height:10px;margin:30px 4px 0;border-radius:5px;background:rgba(127,127,127,.12)}
        .zone{position:absolute;top:0;bottom:0}
        .zone.an{background:rgba(255,140,0,.32);border-radius:5px 0 0 5px}.zone.an.inv{border-radius:0 5px 5px 0}
        .zone.halt{background:repeating-linear-gradient(135deg,rgba(127,127,127,.22) 0 4px,transparent 4px 8px)}
        .mark{position:absolute;top:-6px;bottom:-6px;width:0;border-left:2px solid var(--secondary-text-color)}
        .mark span{position:absolute;top:22px;left:0;padding:0 3px;font-size:11px;white-space:nowrap;color:var(--secondary-text-color)}
        .mark.m-ein{border-color:#ff9800}.mark.m-ein span{color:#ff9800}
        .mark.m-aus2{border-left-style:dashed}
        .pkt{position:absolute;top:50%;box-sizing:border-box;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:var(--secondary-text-color);border:2px solid var(--card-background-color,#1c1c1c)}
        .pkt{z-index:2}.pkt.haupt{z-index:3;width:16px;height:16px;margin:-8px 0 0 -8px;background:#e53935}
        .pkt span{position:absolute;bottom:14px;left:50%;transform:translateX(-50%);font-size:11px;white-space:nowrap;color:var(--secondary-text-color)}
        .pkt.haupt span{font-size:12px;font-weight:600;color:var(--primary-text-color)}.pkt span small{font-size:11px;font-weight:400;color:var(--secondary-text-color)}
        .spur.folge{margin-top:12px}
        .pf{position:absolute;top:50%;margin-top:-6px;display:block;overflow:visible;color:var(--secondary-text-color);pointer-events:none}
        .pf path{fill:currentColor;stroke:var(--card-background-color,#1c1c1c);stroke-width:2.5px;stroke-linejoin:round;paint-order:stroke}
        .pf.r{left:calc(100% + 2px)}.pf.l{right:calc(100% + 2px)}
        .pf.zu{color:#ff9800}
        .grp{position:relative}.jl{position:absolute;width:0;border-left:1px dashed var(--primary-text-color);opacity:.6;pointer-events:none;z-index:1}   /* 01.11.2026 Jetzt-Linie durch die Punkte der Gruppe */
        .lane{cursor:pointer;padding:6px 0 2px 10px;border-left:2px solid var(--divider-color);margin-top:6px}
        .t.lt{font-size:13px}
        .abst{height:22px}
        .lane .skala{margin-top:24px}
        .skala{display:flex;justify-content:space-between;font-size:10px;color:var(--secondary-text-color);margin:18px 4px 0;opacity:.7}
        .i{font-size:12px;color:var(--secondary-text-color);margin-top:4px;line-height:1.4}
        .ib{cursor:pointer;color:var(--secondary-text-color);font-size:13px;padding:0 4px}.z{cursor:pointer}.tech{opacity:.7;font-size:11px}
        .rpz{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:4px 0 2px}.rpb{background:rgba(127,127,127,.15);color:var(--primary-text-color);border:1px solid var(--divider-color);border-radius:8px;padding:4px 10px;font-size:12px;cursor:pointer}.rpb.on{border-color:#e53935}.rpt{opacity:.85}
        .ehz{margin:14px 4px 0}.ehzl{font-size:11px;color:var(--secondary-text-color);margin-bottom:4px}
        .ehzb{position:relative;height:14px;border-radius:7px;background:rgba(127,127,127,.12);margin-bottom:24px}
        .ehzf{position:absolute;left:0;top:0;bottom:0;border-radius:7px;background:#fb923c;min-width:38px}.ehzf span{position:absolute;right:6px;top:0;bottom:0;display:flex;align-items:center;font-size:10px;line-height:1;font-weight:700;color:#111;white-space:nowrap}
        .ehzm{position:absolute;top:-4px;bottom:-4px;border-left:2px solid #ff9800}.ehzm span{position:absolute;top:22px;transform:translateX(-50%);font-size:11px;color:var(--secondary-text-color);white-space:nowrap;background:var(--vgs-bg);padding:0 3px}
        .ehzm:last-child span{transform:translateX(-100%)}
        .ehzt{font-size:11px;color:var(--secondary-text-color)}
        .ab{position:relative;margin:4px 4px 0;padding-top:20px}
        .jt{position:absolute;top:0;transform:translateX(-50%);font-size:12px;font-weight:600;background:var(--vgs-bg);padding:0 4px;white-space:nowrap;color:var(--primary-text-color)}
        .al{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:12px 0 5px;width:max-content;max-width:100%;background:var(--vgs-bg);padding-right:4px}
        .al .t .ico{width:18px;height:18px;vertical-align:-4px}
        .as{position:relative;height:12px;margin-bottom:20px;border-radius:5px;background:rgba(127,127,127,.12)}
        .sg{position:absolute;top:0;bottom:0}.sg:first-child{border-radius:5px 0 0 5px}.sg~.sg{box-shadow:inset 2px 0 0 rgba(255,255,255,.85)}
        .sg.aus{background:rgba(127,127,127,.25)}.sg.h{background:repeating-linear-gradient(135deg,rgba(127,127,127,.3) 0 4px,transparent 4px 8px)}
        .sl{position:absolute;top:15px;font-size:11px;white-space:nowrap;color:var(--secondary-text-color);background:var(--vgs-bg);padding:0 3px}.sl.akt{color:var(--primary-text-color);font-weight:600}
        .as .pkt.haupt{width:14px;height:14px;margin:-7px 0 0 -7px}
        .ax{position:relative;height:26px;font-size:10px;color:var(--secondary-text-color)}
        .ax span{position:absolute;top:2px;transform:translateX(-50%);background:var(--vgs-bg)}.ax i{position:absolute;top:-3px;height:4px;border-left:1px solid #6b7280}
        .ax .axe{left:auto;right:0;top:14px;transform:none}
        .zr{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;line-height:1.35;color:var(--secondary-text-color);background:rgba(127,127,127,.08);border-left:3px solid rgba(127,127,127,.45);border-radius:4px;padding:5px 8px;margin:4px 0 6px}.zr.an{background:rgba(255,140,0,.13);border-left-color:#ff9800;color:var(--primary-text-color)}.zt{flex:none;font-size:11px;font-weight:700;padding:1px 8px;border-radius:9px;background:rgba(127,127,127,.2);white-space:nowrap}.zr.an .zt{background:rgba(255,140,0,.32)}.zr.an.bl{background:rgba(255,140,0,.05);border-left-color:rgba(255,140,0,.4);color:var(--secondary-text-color)}.zr.an.bl .zt{background:rgba(127,127,127,.2);font-weight:600}.zi{display:none;color:var(--secondary-text-color)}@media (max-width:600px){.zr .zx{display:none}.zr .zi{display:inline}.zr.offen .zx{display:inline}.zr.offen .zi{display:none}.zr.offen{flex-direction:column;align-items:flex-start}.zrz .zr .zx{display:inline}.zrz .zr .zi{display:none}.zr{cursor:pointer}}.zrk{font-size:12px;color:var(--secondary-text-color);padding:2px 0 4px 2px;cursor:pointer}
        .tk{margin:6px 4px 0}.tkl{font-size:11px;color:var(--secondary-text-color);margin-bottom:4px}
        .tkb{position:relative;height:12px;display:flex;border-radius:5px}.tkb .pkt.haupt{width:14px;height:14px;margin:-7px 0 0 -7px}
        .tka{display:flex;justify-content:space-between;font-size:10px;color:var(--secondary-text-color);margin:3px 0 2px}
        .abfn{margin:8px 4px 2px;line-height:1.45}.abfn b{color:var(--primary-text-color);font-weight:500}
        .abs{font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--secondary-text-color);margin:14px 4px 2px;padding-bottom:3px;border-bottom:1px solid var(--divider-color)}.abs:first-child{margin-top:4px}
        svg.gl{position:absolute;left:0;top:0;pointer-events:none;overflow:visible;z-index:1}svg.gl line{stroke:var(--primary-text-color);stroke-opacity:.6;stroke-width:1;stroke-dasharray:3 3}
        .lane .spur{z-index:auto}.lane .pkt{z-index:2}.nxl{font-size:12.5px;color:var(--primary-text-color);font-weight:400}.nxl b{font-weight:600}
        .lane .kopf{flex-wrap:nowrap}
        .leg{display:flex;gap:14px;flex-wrap:wrap;font-size:11px;color:var(--secondary-text-color);margin:4px 0}
        .leg i{display:inline-block;width:14px;height:8px;border-radius:2px;margin-right:4px;vertical-align:middle}
      </style><ha-card>
        <div class="kt" data-z="leg">${titel ? `<h2>${esc(titel)}</h2>` : '<span></span>'}<span class="ib">${this._offen.has('leg') ? 'Legende ▴' : 'ⓘ Legende'}</span></div>
        <div class="leg" ${this._offen.has('leg') ? '' : 'hidden'}><span><i style="background:rgba(255,140,0,.32)"></i>hier schaltet es ein</span><span><i style="background:repeating-linear-gradient(135deg,rgba(127,127,127,.35) 0 3px,transparent 3px 6px)"></i>dazwischen bleibt es, wie es ist</span><span><i style="background:#e53935;border-radius:50%;width:8px"></i>entscheidende Temperatur / Feuchte</span><span><b style="color:#ff9800">▸</b> Tendenz 30 min: orange = auf den Schaltpunkt zu, grau = davon weg (▸▸ ≥ 1 K/h)</span><span>Uhrzeit = Prognose, gelb = in &lt; 30 min</span><span><i style="background:rgba(255,140,0,.13);border-left:3px solid #ff9800"></i>Zusatzregel gilt gerade (blass = gilt, Raum hält ohnehin offen)</span><span>ⓘ / Zeile antippen = Erklärung</span></div>
        ${this._bloecke(rs)}`;
      requestAnimationFrame(() => this._linien());
      if (this._rp && this._rp.aktiv) this._rpZeige();   // Neuaufbau hat das Replay-Overlay gelöscht
      if (!this._ro) { this._ro = new ResizeObserver(() => this._linien()); this._ro.observe(this); }
    }

    // 01.11.2026 (Nutzer): gestrichelte senkrechte Linie (wie Victron-Grafik) verbindet die roten Punkte einer Gruppe (gleicher Fühler, gleiche Skala)
    _linien() {
      if (!this._root) return;
      // 06.11.2026 (Nutzer): rote Punkte getrennter Zeilen mit gleicher Skala (Heizkreis ↔ Daikin, skala 'aussen') dünn verbinden –
      // Punkt zu Punkt, also schräg, wenn das Daikin-Mittel der Außentemperatur hinterherhinkt
      const card = this._root.querySelector('ha-card');
      if (card) {
        // 21.11.2026: Beschriftungen am Rand (z. B. „aus > 20,4“, lange Daikin-Texte) nie über die Karte hinaus – nach innen schieben
        const kb = card.getBoundingClientRect(), RAND = 4;
        card.querySelectorAll('.mark span, .pkt span').forEach((e) => { e.style.marginLeft = ''; const b = e.getBoundingClientRect(); if (!b.width) return;
          const d = b.right > kb.right - RAND ? kb.right - RAND - b.right : b.left < kb.left + RAND ? kb.left + RAND - b.left : 0;
          if (d) e.style.marginLeft = `${Math.round(d)}px`; });
        // 08.12.2026 (Nutzer: WZ „auf < 23,2“ unter „zu > 23,5“): Schwellen-Beschriftungen einer Leiste dürfen sich nicht überdecken –
        // rechte nach rechts schieben, passt sie nicht mehr in die Karte, die linke nach links
        const leisten = new Map(); card.querySelectorAll('.mark span').forEach((e) => { const l = e.parentElement.parentElement; if (!leisten.has(l)) leisten.set(l, []); leisten.get(l).push(e); });
        for (const sp of leisten.values()) { const bx = sp.map((e) => [e, e.getBoundingClientRect()]).filter(([, b]) => b.width).sort((u, w) => u[1].left - w[1].left);
          for (let i = 1; i < bx.length; i++) { const [e0, b0] = bx[i - 1], [e1, b1] = bx[i], ov = b0.right + 6 - b1.left; if (ov <= 0) continue;
            if (b1.right + ov <= kb.right - RAND) { e1.style.marginLeft = `${(parseFloat(e1.style.marginLeft) || 0) + Math.round(ov)}px`; bx[i][1] = e1.getBoundingClientRect(); }
            else e0.style.marginLeft = `${(parseFloat(e0.style.marginLeft) || 0) - Math.round(ov)}px`; } }
        card.querySelectorAll(':scope > .skl').forEach((x) => x.remove());
        const cb = card.getBoundingClientRect(), sk = {};
        card.querySelectorAll('.z[data-sk]').forEach((z) => { const p = z.querySelector('.pkt.haupt'); const b = p && p.getBoundingClientRect();
          if (b && b.width) (sk[z.dataset.sk] = sk[z.dataset.sk] || []).push([b.left + b.width / 2 - cb.left, b.top + b.height / 2 - cb.top]); });
        // 08.12.2026: Außen-Block – alle roten Punkte der Balken verbinden (Daikin auf dem 60-min-Mittel → Knick)
        card.querySelectorAll('.abk .abp').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width) (sk['_ab'] = sk['_ab'] || []).push([b.left + b.width / 2 - cb.left, b.top + b.height / 2 - cb.top]); });
        for (const k in sk) { const p = sk[k].sort((a, b) => a[1] - b[1]); if (p.length < 2) continue;
          const NS = 'http://www.w3.org/2000/svg', sv = document.createElementNS(NS, 'svg');
          sv.setAttribute('class', 'skl'); sv.setAttribute('width', cb.width); sv.setAttribute('height', cb.height);
          for (let i = 1; i < p.length; i++) { const l = document.createElementNS(NS, 'line');
            l.setAttribute('x1', p[i - 1][0]); l.setAttribute('y1', p[i - 1][1]); l.setAttribute('x2', p[i][0]); l.setAttribute('y2', p[i][1]); sv.appendChild(l); }
          card.appendChild(sv); }
      }
      // 08.12.2026: Punkte einer Gruppe immer verbinden – Punkt zu Punkt (schräg, wenn ein Mittelwert hinterherhinkt)
      this._root.querySelectorAll('.z.grp').forEach((g) => {
        g.querySelectorAll(':scope > svg.gl').forEach((x) => x.remove());
        const gb = g.getBoundingClientRect();
        const p = [...g.querySelectorAll('.spur .pkt.haupt')].map((e) => e.getBoundingClientRect()).filter((b) => b.width).map((b) => [b.left + b.width / 2 - gb.left, b.top + b.height / 2 - gb.top]);
        if (p.length < 2) return;
        const NS = 'http://www.w3.org/2000/svg', sv = document.createElementNS(NS, 'svg'); sv.setAttribute('class', 'gl'); sv.setAttribute('width', gb.width); sv.setAttribute('height', gb.height);
        for (let i = 1; i < p.length; i++) { const l = document.createElementNS(NS, 'line'); l.setAttribute('x1', p[i - 1][0]); l.setAttribute('y1', p[i - 1][1]); l.setAttribute('x2', p[i][0]); l.setAttribute('y2', p[i][1]); sv.appendChild(l); }
        g.appendChild(sv);
      });
    }

    // 03.12.2026: 24-h-Replay im Daikin-Feld (wie tools/zeitraffer.py, kompakt): 5-min-Raster, 20 s Ablauf, Spur 3 h
    async _rpKlick() {
      const r = this._rp;
      if (r && r.aktiv) { r.laeuft = !r.laeuft; r.last = 0; if (r.laeuft) { if (r.pos >= r.P.length - 1) r.pos = 0; requestAnimationFrame((t) => this._rpTick(t)); } this._rpZeige(); return; }
      const b = this._root.querySelector('.rpb'); if (b) b.textContent = 'lädt …';
      try {
        const t1 = Date.now(), t0 = t1 - 24 * 3600e3, st = new Date(t0).toISOString(), en = new Date(t1).toISOString();
        const E_M = 'sensor.ht_wiga_mitte_temperatur', E_W = 'sensor.ht_a_temperatur', E_K = 'climate.wintergarten_room_temperature';   // 06.12.: y = Ecke
        const [a, k] = await Promise.all([
          this._hass.callWS({type: 'history/history_during_period', start_time: st, end_time: en, entity_ids: [E_M, E_W], minimal_response: true, no_attributes: true}),
          this._hass.callWS({type: 'history/history_during_period', start_time: st, end_time: en, entity_ids: [E_K], significant_changes_only: false})]);
        const ts = (x) => 1000 * (x.lu ?? x.lc), reihe = (l, f) => (l || []).map((x) => [ts(x), f(x)]).filter((x) => x[1] != null && isFinite(x[0])).sort((p, q) => p[0] - q[0]);
        const zahl = (x) => { const v = parseFloat(x.s); return isNaN(v) ? null : v; };
        const R = {m: reihe(a[E_M], zahl), w: reihe(a[E_W], zahl), an: reihe(k[E_K], (x) => x.s === 'unavailable' || x.s === 'unknown' ? null : x.s === 'heat'),
          s: reihe(k[E_K], (x) => { const v = Number((x.a || {}).temperature); return x.s === 'unavailable' || !(v > 0) ? null : v; })};
        // Attribute kommen nur bei Änderung mit – fehlende Soll-Werte = letzter bekannter (reihe filtert null)
        const wert = (l, t) => { let v = l.length ? l[0][1] : null; for (const [u, x] of l) { if (u > t) break; v = x; } return v; };
        const P = []; for (let t = t0; t <= t1; t += 5 * 60e3) P.push({t, m: wert(R.m, t), w: wert(R.w, t), an: wert(R.an, t), s: wert(R.s, t)});
        const sch = []; for (let i = 1; i < P.length; i++) if (P[i].s != null && P[i - 1].s != null && P[i].s !== P[i - 1].s) sch.push({i, d: P[i].s - P[i - 1].s});
        if (!P.some((p) => p.m != null && p.w != null)) throw new Error('keine Daten');
        this._rp = {P, sch, pos: 0, laeuft: true, aktiv: true, last: 0};
        requestAnimationFrame((t) => this._rpTick(t));
      } catch (e) { const b2 = this._root.querySelector('.rpb'); if (b2) b2.textContent = '▶ 24 h abspielen (Verlauf nicht geladen)'; }
    }
    _rpTick(t) {
      const r = this._rp; if (!r || !r.laeuft || !this.isConnected) return;
      const dt = r.last ? Math.min(100, t - r.last) : 0; r.last = t; r.pos += dt / 20000 * (r.P.length - 1);
      if (r.pos >= r.P.length - 1) { r.pos = r.P.length - 1; r.laeuft = false; clearTimeout(r.endT);
        r.endT = setTimeout(() => { if (this._rp === r && !r.laeuft) { this._rp = null; this._rpZeige(); } }, 4000); }
      this._rpZeige(); if (r.laeuft) requestAnimationFrame((u) => this._rpTick(u));
    }
    _rpZeige() {
      const sv = this._root && this._root.querySelector('svg.modfeld'); if (!sv) return;
      const g = sv.querySelector('g.rp'), mj = sv.querySelector('g.mj'), b = this._root.querySelector('.rpb'), lt = this._root.querySelector('.rpt'), r = this._rp;
      if (!r) { if (g) g.innerHTML = ''; if (mj) mj.style.opacity = ''; if (b) { b.textContent = '▶ 24 h abspielen'; b.classList.remove('on'); } if (lt) lt.textContent = ''; return; }
      const {W, H, L, R, T, B, x0, x1, y0, y1} = MODG, cl = (v, a, c) => Math.max(a, Math.min(c, v));
      const X = (v) => L + (cl(v, x0, x1) - x0) / (x1 - x0) * (W - L - R), Y = (v) => T + (y1 - cl(v, y0, y1)) / (y1 - y0) * (H - T - B);
      const i = Math.round(r.pos), SP = 36, P = r.P; let s = '';
      for (let k = Math.max(1, i - SP); k <= i; k++) { const a = P[k - 1], c = P[k]; if (a.m == null || a.w == null || c.m == null || c.w == null) continue;
        s += `<line x1="${X(a.m).toFixed(1)}" y1="${Y(a.w).toFixed(1)}" x2="${X(c.m).toFixed(1)}" y2="${Y(c.w).toFixed(1)}" stroke="${c.an ? '#e53935' : '#9ca3af'}" stroke-width="2" stroke-linecap="round" opacity="${(0.12 + 0.75 * (1 - (i - k) / SP)).toFixed(2)}"/>`; }
      for (const q of r.sch) if (q.i <= i && q.i > i - SP) { const p = P[q.i]; if (p.m == null || p.w == null) continue;
        const cx = X(p.m).toFixed(1), cy = Y(p.w), op = (0.3 + 0.7 * (1 - (i - q.i) / SP)).toFixed(2);
        s += q.d > 0 ? `<path d="M${cx} ${(cy - 5).toFixed(1)}l4 7h-8z" fill="#1e88e5" stroke="#fff" stroke-width=".6" opacity="${op}"/>` : `<path d="M${cx} ${(cy + 5).toFixed(1)}l4 -7h-8z" fill="#ef6c00" stroke="#fff" stroke-width=".6" opacity="${op}"/>`; }
      const p = P[i];
      if (p.m != null && p.w != null) s += `<circle cx="${X(p.m).toFixed(1)}" cy="${Y(p.w).toFixed(1)}" r="5.5" fill="${p.an ? '#e53935' : '#9ca3af'}" stroke="#fff" stroke-width="1.3"/>`;
      if (g) g.innerHTML = s; if (mj) mj.style.opacity = '.2';
      if (b) { b.textContent = r.laeuft ? '⏸ Pause' : r.pos >= P.length - 1 ? '↺ nochmal' : '▶ weiter'; b.classList.add('on'); }
      const d = new Date(p.t), hh = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      if (lt) lt.innerHTML = `<b>${['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][d.getDay()]} ${hh}</b> · Mitte ${z(p.m)} · Ecke ${z(p.w)} °C · Daikin <b style="color:${p.an ? '#e53935' : '#9ca3af'}">${p.an ? 'läuft' : 'aus'}</b>${p.s != null ? ', Soll ' + z(p.s) : ''}`;
    }

    async _ladeTrend() {
      this._trendT = Date.now();
      try {
        const jetzt = Date.now();
        const res = await this._hass.callWS({type: 'history/history_during_period', start_time: new Date(jetzt - 31 * 60e3).toISOString(),
          entity_ids: TREND_E, minimal_response: true, no_attributes: true});
        const tr = {};
        for (const e of TREND_E) { const m = steigung(res[e], jetzt); if (m != null) tr[e] = Math.round(m * 100) / 100; }
        this._trend = tr; this._key = null; this.hass = this._hass;
      } catch (e) { this._trendT = Date.now() - 4 * 60e3; }   // Fehler: in 1 min erneut
    }

    _zx(html) { return (html || '').replace(/<div class="zr([^"]*)" data-z="([^"]+)"/g, (m0, c, k) => `<div class="zr${c}${this._offen.has(k) ? ' offen' : ''}" data-z="${k}"`); }

    _zeile(r, i) {
      const k = String(i);
      return `<div class="z" data-z="${k}"${r.skala ? ` data-sk="${esc(r.skala)}"` : ''}>
          <div class="kopf">${kopfNx(r.titel, r.nx, '<span class="ib">ⓘ</span>')}</div>
          ${leiste(r, null, this._trend)}${this._zx(r.unter)}${r.unterZu ? (this._offen.has(r.unterKey) ? `<div class="zrk" data-z="${r.unterKey}">▾ ausblenden</div><div class="zrz">${this._zx(r.unterZu)}</div>` : `<div class="zrk" data-z="${r.unterKey}">▸ ${esc(r.unterNamen.join(' · ').replace(/:$/, ''))} – gilt gerade nicht</div>`) : ''}
          ${infoBlock(this._offen.has(k), [r.nx && r.nx.info, '→ ' + (r.nxt != null ? r.nxt : naechstes(r, this._trend)) + (r.extra ? ' · ' + r.extra : ''), r.info, r.kurveTxt, 'Kriterium: ' + r.fuehler], r.tech, this._offen.has(k) ? r.grafik : '')}</div>`;
    }

    // BWWP-Gruppe (Nutzer 05.10.2026): alle Stufen am selben Speicherfühler → ein Block, gemeinsame Skala, Temperatur nur einmal
    _bloecke(rs) {
      let out = '', i = 0;
      const sk = {};
      for (const r of rs) if (r.skala) (sk[r.skala] = sk[r.skala] || []).push(...werte(r));
      for (const r of rs) if (r.skala && sk[r.skala].length) r.lohi = bereich(sk[r.skala]);
      while (i < rs.length) {
        const gr = rs[i].gruppe;
        if (rs[i].abschnitt) out += `<div class="abs">${esc(rs[i].abschnitt)}</div>`;   // 08.12.2026: Abschnitte 1 Außen · 2 Räume · 3 Erzeuger · 4 Warmwasser & Keller (Gemini-Gliederung)
        if (!gr) { out += this._zeile(rs[i], i); i++; continue; }
        const idx = []; while (i < rs.length && rs[i].gruppe === gr) idx.push(i++);
        const [lo, hi] = bereich(idx.flatMap((k) => werte(rs[k])));
        const r0 = rs[idx[0]], gk = 'g' + idx[0];
        out += `<div class="z grp"><div class="kopf" data-z="${gk}">${kopfNx(r0.gtitel || r0.titel, r0.gnx || r0.nx, '<span class="ib">ⓘ</span>')}</div>
          ${infoBlock(this._offen.has(gk), [r0.gnx ? '' : r0.nx && r0.nx.info, r0.ginfo], '')}`;
        idx.forEach((k, j) => { const r = rs[k], of = this._offen.has(String(k));
          out += `<div class="lane" data-z="${k}"><div class="kopf"><span class="kl"><span class="t lt">${esc(r.kurz || r.titel)} <span class="ib">ⓘ</span></span>${(r.kurzinfo || (r.gruppe !== 'bwwp' && r.nx && r.nx.was)) ? `<br><span class="nxl">${esc(r.kurzinfo || r.nx.was)}${r.nx && !r.nx.keineZeit && hatZeit(r.nx.iso) ? ' <b>' + esc(zeit(r.nx.iso)) + '</b>' : ''}</span>` : ''}</span>
            ${r.nx && r.gruppe !== 'bwwp' ? (r.nx.an ? `<span class="zs an">${esc(r.nx.anTxt || 'AN')}</span>` : `<span class="zs">${esc(r.nx.ausTxt || 'AUS')}</span>`) : r.an ? '<span class="zs an">AN</span>' : '<span class="zs">AUS</span>'}</div>
            ${leiste(r, {lo, hi, erste: j === 0, letzte: j === idx.length - 1}, this._trend)}${r.unter || ''}
            ${infoBlock(of, [r.gruppe !== 'bwwp' && r.nx && r.nx.info, (r.nxt != null ? '→ ' + r.nxt : (() => { const t = [naechstes(r, this._trend), r.aus2 != null ? (r.aus2info || `gestrichelt: mit PV aus > ${z(r.aus2)} °C`) : '', r.extra || ''].filter(Boolean).join(' · '); return t ? '→ ' + t : ''; })()), r.info, r.kurveTxt], r.tech, of ? r.grafik : '')}</div>`; });
        out += '</div>';
      }
      return out + '</ha-card>';
    }
  }
  customElements.define('vgs-schwellen-card', VgsSchwellen);
  window.customCards = window.customCards || [];
  window.customCards.push({type: 'vgs-schwellen-card', name: 'VGS Wann schaltet was?'});
})();
