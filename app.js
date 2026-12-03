// Nur-Lese-Anzeige der HA-Übersicht. Daten: geheimer Gist, von HA jede Minute aktualisiert.
const DATEN = "https://gist.githubusercontent.com/RoyalTarget/f9832b91288808b13a203ac1635b6232/raw/data.json";
const TAKT_MS = 30000;

let slots = [], overlays = [];
const $ = (id) => document.getElementById(id);

// ---------- Formatierung ----------
const zahl = (v, dec) => Number(v).toLocaleString("de-DE", { minimumFractionDigits: dec, maximumFractionDigits: dec });
const zeitpunkt = (t) => new Date(String(t).replace(/(\.\d{3})\d+/, "$1")).getTime();   // Safari kennt keine Mikrosekunden
const num = (s, e) => { const v = parseFloat(s[e]); return Number.isFinite(v) ? v : null; };
// Kalendertage statt fester 24 h (26.10.2026: Zeitumstellung 25.10. = 25-h-Tag, Mitternacht/Tageskopf lagen 1 h daneben)
const tagPlus = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
function watt(v) {
  if (v === null) return "–";
  return Math.abs(v) >= 1000 ? zahl(v / 1000, 2) + " kW" : zahl(v, 0) + " W";
}

// ---------- Schema ----------
function baueSchema() {
  const w = $("werte");
  for (const s of slots) {
    const beschriftung = !s.entity && s.id.endsWith("_l");
    if (!s.entity && !beschriftung) continue;
    const el = document.createElement("div");
    if (beschriftung) el.textContent = s.prefix;
    el.className = "wert " + s.anchor + (s.id.startsWith("rl_") ? " rl" : "");
    el.style.left = s.left + "%";
    el.style.top = s.top + "%";
    el.style.color = s.color;
    // 06.11.2026 (Nutzer, Schema D2): eigene Schriftgröße (Schema-Einheiten, 16 = Standard) und Stärke je Feld
    if (s.fs) el.style.fontSize = (s.fs * 1.3333 / 16).toFixed(4) + "cqw";
    if (s.w) el.style.fontWeight = s.w;
    el.id = "slot_" + s.id;
    w.appendChild(el);
  }
  const o = $("overlays");
  overlays.forEach((ov, i) => {
    const img = document.createElement("img");
    img.src = "img/" + ov.img + "?v=" + (ov.v || 50);   // 06.11.2026: eigene Kennung je Bild möglich (Schema D2)   // Cache-Kennung der Schema-Grafiken (wie ?vN im Dashboard, 30.09.2026)
    img.alt = "";
    img.hidden = true;
    img.id = "ov_" + i;
    o.appendChild(img);
  });
  // Schaltkriterien (30.09.2026): unsichtbare Zonen über den Geräten, Text per Mouse-over/Antippen (data-tip, Payload sk)
  const Y0 = 62, SW = 1200, SH = 658;
  for (const [k, x0, y0, x1, y1] of [["wp", 40, 80, 200, 200], ["puffer", 290, 128, 402, 402], ["hk", 718, 338, 802, 462],
      ["bwwp", 898, 488, 1012, 702], ["entf", 288, 606, 442, 702], ["zirk", 1030, 595, 1060, 625]]) {
    const z = document.createElement("div"); z.className = "sk-zone"; z.id = "sk_" + k;
    Object.assign(z.style, { left: x0 / SW * 100 + "%", top: (y0 - Y0) / SH * 100 + "%", width: (x1 - x0) / SW * 100 + "%", height: (y1 - y0) / SH * 100 + "%" });
    w.appendChild(z); }
}

function bedingung(c, s) {
  if (c.length === 2) return s[c[0]] === c[1];
  const v = num(s, c[0]);
  if (v === null) return false;
  if (c[1] !== null && !(v > c[1])) return false;
  if (c[2] !== null && !(v < c[2])) return false;
  return true;
}

function zeigeSchema(s, sk, A = {}) {
  for (const sl of slots) {
    if (!sl.entity) continue;
    // 14.11.2026 (Nutzer): Klima-Zeilen über den Geschoss-Kästen – Text aus Attributen von sensor.schema_klima_* (schema_klima.yaml),
    // nur im passenden Modus (sl.m: 0 aus · 1 heizt · 2 kühlt · 3 Lüfter); Bauskript homeassistant/schema/klima/klima_schema.py
    if (sl.attr) { const m = Math.round(num(s, sl.entity) ?? -1); $("slot_" + sl.id).textContent = (sl.m || []).includes(m) ? String(((A[sl.entity] || {})[sl.attr]) ?? "") : ""; continue; }
    let v = num(s, sl.entity), unit = sl.unit, dec = sl.dec;
    // elektrische WP-Leistung kommt in W
    if (sl.entity === "sensor.wp_leistung_elektrisch_gesamt") { unit = "W"; dec = 0; }
    const txt = v === null ? "—" : zahl(v, dec) + (unit ? " " + unit : "");
    // 23.10.2026: WP-Geräusch nur zeigen, wenn der Verdichter läuft (0 = steht)
    // Farbe wie sensor.wp_schall_stufe: grün ≥ 5 dB unter Grenzwert (nachts 35, tags 50), orange bis Grenzwert, rot darüber
    if (sl.id === "schall") { const el = $("slot_" + sl.id), h = new Date().getHours(), gw = h >= 22 || h < 6 ? 35 : 50;
      el.textContent = v > 0 ? txt : ""; el.style.color = v <= gw - 5 ? "#22c55e" : v <= gw ? "#f59e0b" : "#ef4444";
      if (v > 0) { el.setAttribute("data-tip", schallTip(v, num(s, "sensor.wp_schall_messungen") || 0)); el.style.cursor = "help"; } else el.removeAttribute("data-tip"); continue; }
    // 06.11.2026: AZ-Plakette – Farbe nach Güte (grün ab 4, gelb 3–4, rot darunter), ohne Wert/Stillstand leer
    if (sl.id === "d2_az") { const el = $("slot_" + sl.id); el.textContent = v !== null && v > 0.05 ? zahl(v, 2) : "";
      el.style.color = v >= 4 ? "#86efac" : v >= 3 ? "#fde68a" : "#fca5a5"; continue; }
    // 23.11.2026 (Nutzer): Verdichter % statt Stellgröße – gleiche Rechnung wie sensor.wp_verdichter_prozent (schema_werte.yaml), bei Änderung beide anpassen.
    // % = (Stellgröße − 42) ÷ 28, mind. 37 % (Minimum 25 Hz bis Stellgröße ~53), > 72 = 100 % + Heizstab Stufe 1/2/3 (Wolf S. 142: ≤ 81,8 / ≤ 94,4 / darüber)
    if (sl.id === "d2_stg") { const el = $("slot_" + sl.id);
      if (v === null || v < 0.5) { el.textContent = ""; el.removeAttribute("data-tip"); continue; }
      const p = Math.max(37, Math.min(100, Math.round((v - 42) / 28 * 100))), st = v <= 72 ? 0 : v <= 81.8 ? 1 : v <= 94.4 ? 2 : 3;
      el.textContent = st ? "100 % + Heizstab " + st : p + " %";
      el.setAttribute("data-tip", "<b>Verdichter " + el.textContent + "</b><br>UVR-Stellgröße jetzt: " + Math.round(v) + " (F10-Regler, 0–10 V an die Wolf)<br>"
        + "Verdichter % = Drehzahl ÷ 68 Hz (= Stellgröße 70, voll). Unter 37 % (25 Hz) kann der Verdichter nicht drosseln – das gilt von Stellgröße 44 bis ~53.<br>"
        + "Über 70 kommt der WP-Heizstab dazu: Stufe 1 = 3 kW, 2 = 6 kW, 3 = 9 kW (rote Felder).<br>Die Wolf-App zeigt eine eigene %-Skala (bei Volllast ~71 %).");
      el.style.cursor = "help"; continue; }
    // 06.11.2026: Vollast-Timer – wie lange die WP schon am Anschlag fährt (sensor.wp_vollast_minuten, Stellgröße ≥ 69); sonst leer, dann zeigt overlays „70 = voll“
    if (sl.id === "d2_voll") { const m = v === null || (num(s, "sensor.cmi_wp_stellgroesse") ?? 0) > 72 ? 0 : Math.floor(v); $("slot_" + sl.id).textContent = m < 1 ? "" : m < 60 ? "seit " + m + " min" : "seit " + Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") + " min"; continue; }
    // 02.11.2026: Puffer-Bilanz (Ø 15 min, WP − Heizkreis): + grün = Puffer lädt, − orange = Puffer gibt ab, sonst grau
    if (sl.id === "puf_b") { const el = $("slot_" + sl.id); el.textContent = v === null ? "" : (v >= 0.1 ? "+" : "") + txt;
      el.style.color = v === null ? sl.color : v >= 0.1 ? "#22c55e" : v <= -0.1 ? "#f59e0b" : "#9ca3af";
      el.setAttribute("data-tip", "Puffer-Bilanz, Mittel 15 min: WP-Ladekreis minus Heizkreis.<br>+ = Puffer wird geladen · − = Heizkreis holt Wärme aus dem Puffer");
      el.style.cursor = "help"; continue; }
    // 18.11.2026 (Nutzer): RL bei stehendem Wasser – HK-Pumpe aus → alle Kreise grau „–“; exakt zu → grau „zu“ (WZ/WiGa-Shelly aus,
    // Emil: Shelly RL OG 2 an der Thermostat-Phase stromlos = Stellantriebe (NC) zu). Wie sensor.rl_status_* (dashboard_hilfe.yaml) und Wärmebild.
    if (/^sensor\.rl_/.test(sl.entity || "")) { const el = $("slot_" + sl.id), RLZ = { "sensor.rl_wz_1": "switch.wz_antriebe", "sensor.rl_wz_2": "switch.wz_antriebe",
        "sensor.rl_wohnzimmer": "switch.wiga_antriebe", "sensor.rl_wz_aussen": "switch.wiga_antriebe", "sensor.rl_wz_5": "switch.wiga_antriebe",
        "sensor.rl_dg_3": "binary_sensor.gz_waermeanforderung", "sensor.rl_dg_4": "binary_sensor.lz_waermeanforderung",
        "sensor.rl_bad_fussboden": "binary_sensor.bad_dg_waermeanforderung", "sensor.rl_bad_wand": "binary_sensor.bad_dg_waermeanforderung",
        "sensor.rl_og_bad": "binary_sensor.bad_og_waermeanforderung", "sensor.rl_og_bad_wand": "binary_sensor.bad_og_waermeanforderung",
        "sensor.rl_yoga": "binary_sensor.yoga_waermeanforderung", "sensor.rl_og_flur": "binary_sensor.yoga_waermeanforderung" };   // 20.11.2026: GZ/LZ, 22.11.2026: Bad DG über die Minis an der Gira-Phase (off = zu)
      const pAus = s["binary_sensor.cmi_hk_pumpe"] === "off", emil = sl.entity === "sensor.rl_og_5" || sl.entity === "sensor.rl_og_6";
      const zu = (RLZ[sl.entity] && s[RLZ[sl.entity]] === "off") || (emil && v === null && s["binary_sensor.cmi_hk_pumpe"] === "on");
      if (pAus || zu) { el.textContent = pAus ? "–" : "zu"; el.style.color = pAus ? "#6b7280" : "#9ca3af"; continue; }
      el.style.color = sl.color; }
    $("slot_" + sl.id).textContent = (sl.prefix || "") + txt;
  }
  overlays.forEach((ov, i) => { $("ov_" + i).hidden = !ov.conds.every((c) => bedingung(c, s)); });
  for (const [k, t] of Object.entries(sk || {})) { const z = $("sk_" + k); if (z && t) z.setAttribute("data-tip", escH(t).replace(/\n/g, "<br>")); }
}

// ---------- Energiefluss ----------
// 21.10.2026 (Nutzer): wie die power-flow-card-plus der Übersicht – 4 größte Verbraucher als Kreise (ab 10 W), MDI-Icons,
// Haus mit Glow in der Farbe der Hauptquelle + Quellen-Ring, Netz/Akku mit beiden Richtungen, darunter „außerdem an“ + Rest.
// Gruppen = Kopie packages/flow_gruppen.yaml, Liste = Kopie Liste I der Dashboard-Karte → bei neuem Verbraucher beide nachziehen.
const P = { pv: [185, 62], netz: [55, 170], haus: [310, 170], batt: [185, 280] };
const IND_POS = [[310, 62], [310, 280], [425, 62], [425, 280]];
const IND_LINIE = ["M310,128 L310,96", "M310,212 L310,246", "M352,166 C395,166 425,140 425,96", "M352,174 C395,174 425,200 425,246"];
const IND_FARBE = ["#d0cc5b", "#964cb5", "#b54c9d", "#5bd0cc"];
const LINIEN = {
  pv_haus: "M185,96 C185,148 225,164 268,164",
  pv_netz: "M185,96 C185,148 145,164 89,164",
  pv_batt: "M185,96 L185,246",
  netz_haus: "M89,170 L268,170",
  batt_haus: "M185,246 C185,192 225,176 268,176",
  netz_batt: "M89,176 C145,176 185,192 185,246",
};
// 16.10.2026 (Nutzer): Farben wie „Woher kommt der Strom“ (HK_F): Sonne gelb · Netz orange · Einspeisung grün · Akku lädt hellblau / entlädt blau
const FARBE = { pv: "#facc15", netz: "#f97316", export: "#22c55e", batt: "#93c5fd", entladen: "#3b82f6", haus: "#5bc0de" };
const MDI = {
  haus: "M12 3L2 12H5V20H19V12H22L12 3M11.5 18V14H9L12.5 7V11H15L11.5 18Z",
  pv: "M11.45,2V5.55L15,3.77L11.45,2M10.45,8L8,10.46L11.75,11.71L10.45,8M2,11.45L3.77,15L5.55,11.45H2M10,2H2V10C2.57,10.17 3.17,10.25 3.77,10.25C7.35,10.26 10.26,7.35 10.27,3.75C10.26,3.16 10.17,2.57 10,2M17,22V16H14L19,7V13H22L17,22Z",
  netz: "M8.28,5.45L6.5,4.55L7.76,2H16.23L17.5,4.55L15.72,5.44L15,4H9L8.28,5.45M18.62,8H14.09L13.3,5H10.7L9.91,8H5.38L4.1,10.55L5.89,11.44L6.62,10H17.38L18.1,11.45L19.89,10.56L18.62,8M17.77,22H15.7L15.46,21.1L12,15.9L8.53,21.1L8.3,22H6.23L9.12,11H11.19L10.83,12.35L12,14.1L13.16,12.35L12.81,11H14.88L17.77,22M11.4,15L10.5,13.65L9.32,18.13L11.4,15M14.68,18.12L13.5,13.64L12.6,15L14.68,18.12Z",
  batt: "M16 20H8V6H16M16.67 4H15V2H9V4H7.33C6.6 4 6 4.6 6 5.33V20.67C6 21.4 6.6 22 7.33 22H16.67C17.41 22 18 21.41 18 20.67V5.33C18 4.6 17.4 4 16.67 4M15 16H9V19H15V16M15 7H9V10H15V7M15 11.5H9V14.5H15V11.5Z",
  wp: "M19 3H5C3.9 3 3 3.9 3 5V19C3 20.1 3.9 21 5 21H19C20.1 21 21 20.1 21 19V5C21 3.9 20.1 3 19 3M12.75 7.08C13.57 7.2 14.32 7.5 14.95 8L12.75 10.19V7.08M11.25 7.08V10.19L9.05 8C9.68 7.5 10.43 7.2 11.25 7.08M8 9.05L10.19 11.25H7.08C7.2 10.43 7.5 9.68 8 9.05M7.08 12.75H10.19L8 14.95C7.5 14.32 7.2 13.57 7.08 12.75M11.25 16.92C10.43 16.8 9.68 16.5 9.05 16L11.25 13.81V16.92M12 13C11.45 13 11 12.55 11 12S11.45 11 12 11 13 11.45 13 12 12.55 13 12 13M12.75 16.92V13.81L14.95 16C14.32 16.5 13.57 16.8 12.75 16.92M16 14.95L13.81 12.75H16.92C16.8 13.57 16.5 14.32 16 14.95M13.81 11.25L16 9.05C16.5 9.69 16.8 10.44 16.92 11.25H13.81Z",
  bwwp: "M8 2C6.89 2 6 2.89 6 4V16C6 17.11 6.89 18 8 18H9V20H6V22H9C10.11 22 11 21.11 11 20V18H13V20C13 21.11 13.89 22 15 22H18V20H15V18H16C17.11 18 18 17.11 18 16V4C18 2.89 17.11 2 16 2H8M12 4.97A2 2 0 0 1 14 6.97A2 2 0 0 1 12 8.97A2 2 0 0 1 10 6.97A2 2 0 0 1 12 4.97M10 14.5H14V16H10V14.5Z",
  entf: "M12,3.25C12,3.25 6,10 6,14C6,17.32 8.69,20 12,20A6,6 0 0,0 18,14C18,10 12,3.25 12,3.25M14.47,9.97L15.53,11.03L9.53,17.03L8.47,15.97M9.75,10A1.25,1.25 0 0,1 11,11.25A1.25,1.25 0 0,1 9.75,12.5A1.25,1.25 0 0,1 8.5,11.25A1.25,1.25 0 0,1 9.75,10M14.25,14.5A1.25,1.25 0 0,1 15.5,15.75A1.25,1.25 0 0,1 14.25,17A1.25,1.25 0 0,1 13,15.75A1.25,1.25 0 0,1 14.25,14.5Z",
  spuel: "M18,2H6A2,2 0 0,0 4,4V20A2,2 0 0,0 6,22H18A2,2 0 0,0 20,20V4A2,2 0 0,0 18,2M10,4A1,1 0 0,1 11,5A1,1 0 0,1 10,6A1,1 0 0,1 9,5A1,1 0 0,1 10,4M7,4A1,1 0 0,1 8,5A1,1 0 0,1 7,6A1,1 0 0,1 6,5A1,1 0 0,1 7,4M18,20H6V8H18V20M14.67,15.33C14.69,16.03 14.41,16.71 13.91,17.21C12.86,18.26 11.15,18.27 10.09,17.21C9.59,16.71 9.31,16.03 9.33,15.33C9.4,14.62 9.63,13.94 10,13.33C10.37,12.5 10.81,11.73 11.33,11L12,10C13.79,12.59 14.67,14.36 14.67,15.33",
  wasch: "M14.83,11.17C16.39,12.73 16.39,15.27 14.83,16.83C13.27,18.39 10.73,18.39 9.17,16.83L14.83,11.17M6,2H18A2,2 0 0,1 20,4V20A2,2 0 0,1 18,22H6A2,2 0 0,1 4,20V4A2,2 0 0,1 6,2M7,4A1,1 0 0,0 6,5A1,1 0 0,0 7,6A1,1 0 0,0 8,5A1,1 0 0,0 7,4M10,4A1,1 0 0,0 9,5A1,1 0 0,0 10,6A1,1 0 0,0 11,5A1,1 0 0,0 10,4M12,8A6,6 0 0,0 6,14A6,6 0 0,0 12,20A6,6 0 0,0 18,14A6,6 0 0,0 12,8Z",
  trock: "M6,2H18A2,2 0 0,1 20,4V20A2,2 0 0,1 18,22H6A2,2 0 0,1 4,20V4A2,2 0 0,1 6,2M7,4A1,1 0 0,0 6,5A1,1 0 0,0 7,6A1,1 0 0,0 8,5A1,1 0 0,0 7,4M10,4A1,1 0 0,0 9,5A1,1 0 0,0 10,6A1,1 0 0,0 11,5A1,1 0 0,0 10,4M12,8A6,6 0 0,0 6,14A6,6 0 0,0 12,20A6,6 0 0,0 18,14A6,6 0 0,0 12,8M8.11,10.5H10C9.76,11.88 10,12.67 10.58,13.29C11.68,14.36 12.16,15.71 11.89,17.5H10C10.24,16.12 10,15.33 9.42,14.71C8.32,13.64 7.85,12.29 8.11,10.5M12.11,10.5H14C13.76,11.88 14,12.67 14.58,13.29C15.68,14.36 16.16,15.71 15.89,17.5H14C14.24,16.12 14,15.33 13.42,14.71C12.32,13.64 11.85,12.29 12.11,10.5Z",
  klima: "M6.59,0.66C8.93,-1.15 11.47,1.06 12.04,4.5C12.47,4.5 12.89,4.62 13.27,4.84C13.79,4.24 14.25,3.42 14.07,2.5C13.65,0.35 16.06,-1.39 18.35,1.58C20.16,3.92 17.95,6.46 14.5,7.03C14.5,7.46 14.39,7.89 14.16,8.27C14.76,8.78 15.58,9.24 16.5,9.06C18.63,8.64 20.38,11.04 17.41,13.34C15.07,15.15 12.53,12.94 11.96,9.5C11.53,9.5 11.11,9.37 10.74,9.15C10.22,9.75 9.75,10.58 9.93,11.5C10.35,13.64 7.94,15.39 5.65,12.42C3.83,10.07 6.05,7.53 9.5,6.97C9.5,6.54 9.63,6.12 9.85,5.74C9.25,5.23 8.43,4.76 7.5,4.94C5.37,5.36 3.62,2.96 6.59,0.66M5,16H7A2,2 0 0,1 9,18V24H7V22H5V24H3V18A2,2 0 0,1 5,16M5,18V20H7V18H5M12.93,16H15L12.07,24H10L12.93,16M18,16H21V18H18V22H21V24H18A2,2 0 0,1 16,22V18A2,2 0 0,1 18,16Z",
  kochen: "M6,14H8L11,17H9L6,14M4,4H5V3A1,1 0 0,1 6,2H10A1,1 0 0,1 11,3V4H13V3A1,1 0 0,1 14,2H18A1,1 0 0,1 19,3V4H20A2,2 0 0,1 22,6V19A2,2 0 0,1 20,21V22H17V21H7V22H4V21A2,2 0 0,1 2,19V6A2,2 0 0,1 4,4M18,7A1,1 0 0,1 19,8A1,1 0 0,1 18,9A1,1 0 0,1 17,8A1,1 0 0,1 18,7M14,7A1,1 0 0,1 15,8A1,1 0 0,1 14,9A1,1 0 0,1 13,8A1,1 0 0,1 14,7M20,6H4V10H20V6M4,19H20V12H4V19M6,7A1,1 0 0,1 7,8A1,1 0 0,1 6,9A1,1 0 0,1 5,8A1,1 0 0,1 6,7M13,14H15L18,17H16L13,14Z",
  licht: "M15 14V16A1 1 0 0 1 14 17H10A1 1 0 0 1 9 16V14A5 5 0 1 1 15 14M14 18H10V19A1 1 0 0 0 11 20H13A1 1 0 0 0 14 19M7 19V18H5V19A1 1 0 0 0 6 20H7.17A2.93 2.93 0 0 1 7 19M5 10A6.79 6.79 0 0 1 5.68 7A4 4 0 0 0 4 14.45V16A1 1 0 0 0 5 17H7V14.88A6.92 6.92 0 0 1 5 10M17 18V19A2.93 2.93 0 0 1 16.83 20H18A1 1 0 0 0 19 19V18M18.32 7A6.79 6.79 0 0 1 19 10A6.92 6.92 0 0 1 17 14.88V17H19A1 1 0 0 0 20 16V14.45A4 4 0 0 0 18.32 7Z",
  infra: "M12,3L2,12H5V20H19V12H22L12,3M12,8.5C14.34,8.5 16.46,9.43 18,10.94L16.8,12.12C15.58,10.91 13.88,10.17 12,10.17C10.12,10.17 8.42,10.91 7.2,12.12L6,10.94C7.54,9.43 9.66,8.5 12,8.5M12,11.83C13.4,11.83 14.67,12.39 15.6,13.3L14.4,14.47C13.79,13.87 12.94,13.5 12,13.5C11.06,13.5 10.21,13.87 9.6,14.47L8.4,13.3C9.33,12.39 10.6,11.83 12,11.83M12,15.17C12.94,15.17 13.7,15.91 13.7,16.83C13.7,17.75 12.94,18.5 12,18.5C11.06,18.5 10.3,17.75 10.3,16.83C10.3,15.91 11.06,15.17 12,15.17Z",
  kuehl: "M7,2H17A2,2 0 0,1 19,4V9H5V4A2,2 0 0,1 7,2M19,19A2,2 0 0,1 17,21V22H15V21H9V22H7V21A2,2 0 0,1 5,19V10H19V19M8,5V7H10V5H8M8,12V15H10V12H8Z",
  miner: "M14.79,10.62L3.5,21.9L2.1,20.5L13.38,9.21L14.79,10.62M19.27,7.73L19.86,7.14L19.07,6.35L19.71,5.71L18.29,4.29L17.65,4.93L16.86,4.14L16.27,4.73C14.53,3.31 12.57,2.17 10.47,1.37L9.64,3.16C11.39,4.08 13,5.19 14.5,6.5L14,7L17,10L17.5,9.5C18.81,11 19.92,12.61 20.84,14.36L22.63,13.53C21.83,11.43 20.69,9.47 19.27,7.73Z",
  tv: "M21,17H3V5H21M21,3H3A2,2 0 0,0 1,5V17A2,2 0 0,0 3,19H8V21H16V19H21A2,2 0 0,0 23,17V5A2,2 0 0,0 21,3Z",
  emil: "M22,18H17A1,1 0 0,1 16,17V7A1,1 0 0,1 17,6H22A1,1 0 0,1 23,7V17A1,1 0 0,1 22,18M22,8H17V9H22V8M22,10H17V11H22V10M9,15V17H10V18H5V17H6V15H2A1,1 0 0,1 1,14V7A1,1 0 0,1 2,6H13A1,1 0 0,1 14,7V14A1,1 0 0,1 13,15H9M12,8H3V13H12V8Z",
  kgeraete: "M16.13 15.13L18 3H14V2H10V3H5C3.9 3 3 3.9 3 5V9C3 10.1 3.9 11 5 11H7.23L7.87 15.13C6.74 16.05 6 17.43 6 19V20C6 21.1 6.9 22 8 22H16C17.1 22 18 21.1 18 20V19C18 17.43 17.26 16.05 16.13 15.13M5 9V5H6.31L6.93 9H5M12 19C11.45 19 11 18.55 11 18S11.45 17 12 17 13 17.45 13 18 12.55 19 12 19M14.29 14H9.72L8.33 5H15.67L14.29 14Z"
};
const summe = (s, l) => l.reduce((a, e) => a + Math.max(num(s, e) ?? 0, 0), 0);

function zeigeFluss(s) {
  const pv = Math.max(num(s, "sensor.pv_gesamt") ?? 0, 0);
  const netz = num(s, "sensor.em_540_netzmessgeraet_leistung") ?? 0;
  const batt = num(s, "sensor.venus_dc_batterie_leistung") ?? 0;
  const haus = num(s, "sensor.hausverbrauch") ?? 0;
  const soc = num(s, "sensor.venus_dc_batterie_ladestand");
  const bezug = Math.max(netz, 0), einsp = Math.max(-netz, 0);
  const laden = Math.max(batt, 0), entl = Math.max(-batt, 0);
  let rest = pv;
  const pvHaus = Math.min(rest, haus); rest -= pvHaus;
  const pvBatt = Math.min(rest, laden); rest -= pvBatt;
  const pvNetz = Math.min(rest, einsp);
  const netzBatt = Math.max(laden - pvBatt, 0);
  const netzHaus = Math.max(bezug - netzBatt, 0);
  const fluesse = [["pv_haus", pvHaus, FARBE.pv], ["pv_netz", pvNetz, FARBE.pv], ["pv_batt", pvBatt, FARBE.pv],
    ["netz_haus", netzHaus, FARBE.netz], ["batt_haus", entl, FARBE.entladen], ["netz_batt", netzBatt, FARBE.netz]];

  const an = (e) => s[e] === "on", w = (e) => num(s, e) ?? 0;
  const kochen = num(s, "sensor.kochen_anzeige") ?? num(s, "sensor.kochen_leistung");   // Rückfall bis kochen_anzeige existiert
  const ind = [
    ["Wärmepumpe", "wp", w("sensor.wp_leistung_elektrisch_gesamt"), "L1–L3" + (an("binary_sensor.cmi_anforderung_wp_ww_ladung") ? " · 🚿 WW" : "")],
    ["BWWP", "bwwp", w("sensor.keller_bwwp_shelly_leistung"), "L2" + (an("binary_sensor.bwwp_heizstab") ? " · ⚡ HZ" : "")],
    ["Entfeuchter", "entf", w("sensor.keller_entfeuchter_power"), "L2"],
    ["Spülmaschine", "spuel", w("sensor.kuche_spulmaschine_shelly_leistung"), "L1"],
    ["Waschmaschine", "wasch", w("sensor.keller_miele_waschmaschine_leistung"), "L2"],
    ["Trockner", "trock", w("sensor.keller_miele_trockner_leistung"), "L3"],
    ["Klima", "klima", w("sensor.klima_leistung_geschatzt"), "L2"],
    ["Kochen/Backen", "kochen", kochen ?? 0, ""],
    ["Licht", "licht", w("sensor.licht_leistung"), ""],
    ["Infrastruktur", "infra", summe(s, ["sensor.router_pi_leistung", "sensor.smart_home_leistung", "sensor.heizungstechnik_leistung"]), "immer an"],
    ["Kühlschränke", "kuehl", summe(s, ["sensor.kuche_kuhlschrank_shelly_leistung", "sensor.garage_kuhlschrank_shelly_leistung"]), "L2"],
    ["Miner", "miner", summe(s, ["sensor.smart_switch_23022384462303510d0248e1e9bb5091_power", "sensor.keller_iceriver_miner_power",
      "sensor.keller_miner_lufter_power", "sensor.bitaxe_leistung"]), "Keller"],
    ["Fernseher", "tv", summe(s, ["sensor.tv_sony_power", "sensor.tv_yoga_leistung"]),
      [w("sensor.tv_sony_power") > 20 ? "WZ" : "", w("sensor.tv_yoga_leistung") > 20 ? "Yoga " : ""].filter(Boolean).join(" + ")],
    ["Kinderzimmer PC", "emil", w("sensor.emils_schreibtisch_leistung"), ""],
    ["Küchengeräte", "kgeraete", summe(s, ["sensor.kueche_wasserkocher_leistung", "sensor.kueche_airfryer_leistung", "sensor.kueche_thermomix_leistung", "sensor.kueche_kaffeemaschine_power", "sensor.kueche_toaster_power"]),
      [["Wasserkocher", "sensor.kueche_wasserkocher_leistung"], ["Airfryer", "sensor.kueche_airfryer_leistung"], ["Thermomix", "sensor.kueche_thermomix_leistung"], ["Kaffee", "sensor.kueche_kaffeemaschine_power"], ["Toaster", "sensor.kueche_toaster_power"]]
        .filter(([, e]) => w(e) > 10).map(([n]) => n).join(" + ")],
  ].sort((a, b) => b[2] - a[2]);
  const kreise = ind.slice(0, 4).filter((x) => x[2] >= 10);

  const icon = (k, x, y, f, gr = 22) => `<path d="${MDI[k]}" fill="${f}" transform="translate(${x - gr / 2},${y - gr / 2}) scale(${gr / 24})"/>`;
  let svg = "";
  for (const d of Object.values(LINIEN)) svg += `<path class="linie" d="${d}" stroke="#6b7280"/>`;
  kreise.forEach((x, i) => { svg += `<path class="linie" d="${IND_LINIE[i]}" stroke="${IND_FARBE[i]}"/>`; });
  const punkt = (d, f, wt) => `<path class="punkt" d="${d}" stroke="${f}" style="animation-duration:${Math.max(0.6, 4 - wt / 1000).toFixed(2)}s"/>`;
  for (const [k, wt, f] of fluesse) if (wt >= 10) svg += punkt(LINIEN[k], f, wt);
  kreise.forEach((x, i) => { svg += punkt(IND_LINIE[i], IND_FARBE[i], x[2]); });

  const kreis = (x, y, r, f) => `<circle cx="${x}" cy="${y}" r="${r}" stroke="${f}"/>`;
  const txt = (x, y, t, cls = "", f = "") => `<text x="${x}" y="${y}"${cls ? ` class="${cls}"` : ""}${f ? ` style="fill:${f}"` : ""}>${t}</text>`;
  let k = `<g class="knoten">`;
  // PV
  k += kreis(...P.pv, 34, FARBE.pv) + icon("pv", P.pv[0], P.pv[1] - 8, FARBE.pv) + txt(P.pv[0], P.pv[1] + 18, watt(pv)) + txt(P.pv[0], P.pv[1] - 42, "PV", "klein");
  // Netz: beide Richtungen wie die Karte (← Einspeisung grün, → Bezug orange)
  const nf = einsp > bezug ? FARBE.export : FARBE.netz;
  k += kreis(...P.netz, 34, nf) + icon("netz", P.netz[0], P.netz[1] - 13, nf)
    + txt(P.netz[0], P.netz[1] + 9, "← " + watt(einsp), "zahl", FARBE.export) + txt(P.netz[0], P.netz[1] + 22, "→ " + watt(bezug), "zahl", FARBE.netz)
    + txt(P.netz[0], P.netz[1] + 48, "Netz", "klein");
  // Batterie: SoC oben, ↓ lädt / ↑ entlädt
  const bf = entl > laden ? FARBE.entladen : FARBE.batt;
  k += kreis(...P.batt, 34, bf) + txt(P.batt[0], P.batt[1] - 17, soc === null ? "–" : zahl(soc, 0) + " %", "zahl") + icon("batt", P.batt[0], P.batt[1] - 2, FARBE.batt, 18)
    + txt(P.batt[0], P.batt[1] + 15, "↓ " + watt(laden), "zahl", FARBE.batt) + txt(P.batt[0], P.batt[1] + 27, "↑ " + watt(entl), "zahl", FARBE.entladen)
    + txt(P.batt[0], P.batt[1] + 48, "Batterie", "klein");
  // Haus: Ring = Anteile der Quellen, Glow + Zahl in der Farbe der Hauptquelle
  const quellen = [[pvHaus, FARBE.pv], [netzHaus, FARBE.netz], [entl, FARBE.entladen]].filter(([v]) => v > 0);
  const qs = quellen.reduce((a, [v]) => a + v, 0);
  const haupt = qs > 0 ? quellen.reduce((a, b) => (b[0] > a[0] ? b : a))[1] : FARBE.haus;
  k += `<circle cx="${P.haus[0]}" cy="${P.haus[1]}" r="42" class="hausglow" style="filter:drop-shadow(0 0 6px ${haupt})" stroke="${haupt}"/>`;
  let ab = 0;
  for (const [v, f] of quellen) {
    const l = (v / qs) * 100;
    k += `<circle cx="${P.haus[0]}" cy="${P.haus[1]}" r="42" pathLength="100" class="ring" stroke="${f}" stroke-dasharray="${l} ${100 - l}" stroke-dashoffset="${-ab}" transform="rotate(-90 ${P.haus[0]} ${P.haus[1]})"/>`;
    ab += l;
  }
  k += icon("haus", P.haus[0], P.haus[1] - 10, "#e5e7eb", 26) + txt(P.haus[0], P.haus[1] + 20, watt(haus), "haus", haupt);   // ohne Beschriftung „Haus“ wie die Karte (Linie nach unten)
  // Einzelverbraucher (oben: Name über dem Kreis, unten: darunter)
  kreise.forEach(([n, ik, v, info], i) => {
    const [x, y] = IND_POS[i], f = IND_FARBE[i], oben = i % 2 === 0;
    k += kreis(x, y, 34, f) + (info ? txt(x, y - 14, escH(info), "info") : "") + icon(ik, x, y + (info ? 2 : -6), f, 20)
      + txt(x, y + (info ? 22 : 18), watt(v)) + txt(x, oben ? y - 42 : y + 48, escH(n), "klein");
  });
  $("fluss").innerHTML = svg + k + "</g>";

  // „außerdem an“ = Verbraucher ab 20 W, die keinen Kreis haben + Rest ungemessen (ohne Kochen/Licht ≈) – wie Dashboard-Zeile
  const weitere = ind.slice(4).filter((x) => x[2] >= 20).map(([n, , v]) => `${escH(n)} ${watt(v)}`);
  const ru = Math.max((num(s, "sensor.rest_ungemessen") ?? 0) - (num(s, "sensor.kochen_leistung") ?? 0) - (num(s, "sensor.licht_ungemessen") ?? 0), 0);
  $("verbraucher").innerHTML = `außerdem an: ${weitere.length ? weitere.join("  ·  ") : "nichts weiter"}  ·  Rest ungemessen ${watt(ru)}`;
}

// ---------- Batterie ----------
function bogen(a0, a1, r) {
  const p = (a) => [100 + r * Math.cos(a * Math.PI / 180), 100 - r * Math.sin(a * Math.PI / 180)];
  const [x0, y0] = p(a0), [x1, y1] = p(a1);
  return `M${x0.toFixed(1)},${y0.toFixed(1)} A${r},${r} 0 0 1 ${x1.toFixed(1)},${y1.toFixed(1)}`;
}
function zeigeBatterie(s, ap) {
  // 21.10.2026: Phasen + Akku-Reserve stehen nicht in kueche.json → aus data.json in den Teil „Energie jetzt“ geben;
  // Tacho + liegende Batterie sind seit 21.10.2026 abends raus (Nutzer: doppelt mit „Energie jetzt“) → Rest nur, falls noch vorhanden
  const ee = $("kueche_energie");
  if (ee && ee._h) { for (const e of ["sensor.venus_verbrauchsleistung_l1", "sensor.venus_verbrauchsleistung_l2", "sensor.venus_verbrauchsleistung_l3", "sensor.venus_aktiver_soc_grenzwert"])
    if (s[e] != null) ee._h.states[e] = { state: String(s[e]), attributes: {} }; try { ee._energie(); ee._phasen(); } catch (x) {} }
  if (!$("tacho")) return;
  const soc = num(s, "sensor.venus_dc_batterie_ladestand");
  const w = (p) => 180 - p * 1.8;
  let svg = `<path d="${bogen(w(0), w(20), 80)}" stroke="#db4437" stroke-width="18" fill="none"/>`
    + `<path d="${bogen(w(20), w(50), 80)}" stroke="#ffa600" stroke-width="18" fill="none"/>`
    + `<path d="${bogen(w(50), w(100), 80)}" stroke="#43a047" stroke-width="18" fill="none"/>`;
  if (soc !== null) {
    const a = w(Math.min(Math.max(soc, 0), 100)) * Math.PI / 180;
    // Nadel nur im Bogen, damit sie die Zahl in der Mitte nicht überdeckt
    const pt = (r) => `${(100 + r * Math.cos(a)).toFixed(1)},${(100 - r * Math.sin(a)).toFixed(1)}`;
    svg += `<polyline points="${pt(66)} ${pt(94)}" stroke="#e5e7eb" stroke-width="4" stroke-linecap="round"/>`;
  }
  svg += `<text x="100" y="96" text-anchor="middle" fill="#e5e7eb" font-size="26">${soc === null ? "–" : zahl(soc, 1) + " %"}</text>`;
  // Energie im Akku (30 kWh) und über der Reserve (28.09.2026)
  const res = num(s, "sensor.venus_aktiver_soc_grenzwert");
  if (soc !== null) svg += `<text x="100" y="126" text-anchor="middle" fill="#9ca3af" font-size="10.5">${zahl(soc * 0.3, 1)} von 30 kWh</text>`
    + (res !== null ? `<text x="100" y="140" text-anchor="middle" fill="#9ca3af" font-size="10.5">${zahl(Math.max(soc - res, 0) * 0.3, 1)} kWh über Reserve (${zahl(res, 0)} %)</text>` : "");
  // Akku-Zeiten (29.09.2026): Text aus sensor.akku_prognose, in HA fertig formatiert (d.ap)
  if (ap) svg += `<text x="100" y="156" text-anchor="middle" fill="#9ca3af" font-size="10.5">⏱ ${ap.replace(/[<>&]/g, "")}</text>`;
  $("tacho").innerHTML = svg;
  const b = num(s, "sensor.venus_dc_batterie_leistung");
  $("batt_laden").hidden = !(b > 50);
  $("batt_entladen").hidden = !(b < -50);
  $("batt_w").textContent = b === null ? "–" : zahl(b, 1) + " W";

  if ($("phasen")) $("phasen").innerHTML = [1, 2, 3].map((i) =>
    `<div class="phase"><div class="name">L${i}</div><div class="zahl">${watt(num(s, "sensor.venus_verbrauchsleistung_l" + i))}</div></div>`).join("");
}

// ---------- Stadtwerke-Zähler (06.10.2026, Nostalgie) ----------
// Gleiche Karte wie im Dashboard (lib/vgs_zaehler.js), hass-Ersatz aus data.json (s); Ablesung (input_number) fehlt hier → ohne „seit Ablesung“.
function zeigeZaehler(s) {
  if (!customElements.get("vgs-zaehler-card")) return;
  const st = {}; for (const [e, x] of Object.entries(s)) st[e] = { state: String(x), attributes: {} };
  for (const [id, art] of [["zaehler_strom", "strom"], ["zaehler_wasser", "wasser"]]) {
    const el = $(id); if (!el) continue;
    if (!el._cfg) { el.setConfig({ art }); el._cfg = true; }
    el.hass = { states: st };
  }
}

// ---------- Klima ----------
const MODUS = { off: ["Aus", ""], heat: ["Heizen", "heat"], cool: ["Kühlen", "cool"], heat_cool: ["Auto", "an"],
  dry: ["Entfeuchten", "an"], fan_only: ["Lüften", "an"] };
// 14.11.2026 (Nutzer: „Website im gleichen Stil“): wie vgs-klima-card im Dashboard (vgs_klima.js), aber NUR Anzeige (keine Knöpfe, öffentliche Seite),
// eine Zeile je Gerät: Punkt wie Klima-Zeilen im Schema (sensor.schema_klima_*: 0 aus · 1 heizt · 2 kühlt · 3 Lüfter), Name, Modus · kW (geschätzt),
// Ist (Daikin-Fühler), Soll, kWh heute, Modus-Symbole (aktiver farbig, Pfade aus @mdi/js 7.4.47). Fuß: Monat zusammen. Keine Personennamen (Kinderzimmer).
const KL_MODI = [["off", "#52525b", "aus"], ["heat", "rgba(239,68,68,.45)", "heizt"], ["cool", "rgba(59,130,246,.45)", "kühlt"],
  ["heat_cool", "rgba(139,92,246,.45)", "Auto"], ["dry", "rgba(6,182,212,.4)", "entfeuchtet"], ["fan_only", "rgba(34,197,94,.4)", "nur Lüfter"]];
const KL_ICON = {"off": "M16.56,5.44L15.11,6.89C16.84,7.94 18,9.83 18,12A6,6 0 0,1 12,18A6,6 0 0,1 6,12C6,9.83 7.16,7.94 8.88,6.88L7.44,5.44C5.36,6.88 4,9.28 4,12A8,8 0 0,0 12,20A8,8 0 0,0 20,12C20,9.28 18.64,6.88 16.56,5.44M13,3H11V13H13", "heat": "M17.66 11.2C17.43 10.9 17.15 10.64 16.89 10.38C16.22 9.78 15.46 9.35 14.82 8.72C13.33 7.26 13 4.85 13.95 3C13 3.23 12.17 3.75 11.46 4.32C8.87 6.4 7.85 10.07 9.07 13.22C9.11 13.32 9.15 13.42 9.15 13.55C9.15 13.77 9 13.97 8.8 14.05C8.57 14.15 8.33 14.09 8.14 13.93C8.08 13.88 8.04 13.83 8 13.76C6.87 12.33 6.69 10.28 7.45 8.64C5.78 10 4.87 12.3 5 14.47C5.06 14.97 5.12 15.47 5.29 15.97C5.43 16.57 5.7 17.17 6 17.7C7.08 19.43 8.95 20.67 10.96 20.92C13.1 21.19 15.39 20.8 17.03 19.32C18.86 17.66 19.5 15 18.56 12.72L18.43 12.46C18.22 12 17.66 11.2 17.66 11.2M14.5 17.5C14.22 17.74 13.76 18 13.4 18.1C12.28 18.5 11.16 17.94 10.5 17.28C11.69 17 12.4 16.12 12.61 15.23C12.78 14.43 12.46 13.77 12.33 13C12.21 12.26 12.23 11.63 12.5 10.94C12.69 11.32 12.89 11.7 13.13 12C13.9 13 15.11 13.44 15.37 14.8C15.41 14.94 15.43 15.08 15.43 15.23C15.46 16.05 15.1 16.95 14.5 17.5H14.5Z", "cool": "M20.79,13.95L18.46,14.57L16.46,13.44V10.56L18.46,9.43L20.79,10.05L21.31,8.12L19.54,7.65L20,5.88L18.07,5.36L17.45,7.69L15.45,8.82L13,7.38V5.12L14.71,3.41L13.29,2L12,3.29L10.71,2L9.29,3.41L11,5.12V7.38L8.5,8.82L6.5,7.69L5.92,5.36L4,5.88L4.47,7.65L2.7,8.12L3.22,10.05L5.55,9.43L7.55,10.56V13.45L5.55,14.58L3.22,13.96L2.7,15.89L4.47,16.36L4,18.12L5.93,18.64L6.55,16.31L8.55,15.18L11,16.62V18.88L9.29,20.59L10.71,22L12,20.71L13.29,22L14.7,20.59L13,18.88V16.62L15.5,15.17L17.5,16.3L18.12,18.63L20,18.12L19.53,16.35L21.3,15.88L20.79,13.95M9.5,10.56L12,9.11L14.5,10.56V13.44L12,14.89L9.5,13.44V10.56Z", "heat_cool": "M12.92 1.58L11.18 2.58L12.39 4.67L11.8 6.85L9 7.6L7.38 6L7.42 3.59L5.43 3.59L5.43 5.42L3.59 5.42L3.6 7.42L6 7.42L7.65 9.03L6.9 11.82L4.68 12.4L2.59 11.2L1.59 12.93L3.17 13.84L2.26 15.42L4 16.42L5.19 14.33L7.42 13.75L7.92 14.26L9.32 12.86L8.78 12.32L9.53 9.54L12.32 8.78L12.85 9.32L14.26 7.91L13.73 7.37L14.32 5.19L16.41 4L15.41 2.25L13.83 3.16L12.92 1.58M20.72 4L4 20.72L5.27 22L10.16 17.11C10.63 17.43 11.15 17.68 11.71 17.83C14.38 18.55 17.12 16.96 17.83 14.29C18.22 12.86 17.93 11.36 17.11 10.16L22 5.27L20.72 4M18.74 9C19.18 9.63 19.53 10.38 19.75 11.19C19.97 12 20.03 12.81 19.96 13.61L22.65 10.41L18.74 9M19.32 15.95C19 16.67 18.5 17.35 17.93 17.94C17.34 18.53 16.66 19 15.96 19.34L20.05 20.06L19.32 15.95M9 18.71L10.41 22.66L13.59 19.95C12.81 20 12 19.97 11.19 19.76C10.36 19.54 9.62 19.17 9 18.71Z", "dry": "M12,3.25C12,3.25 6,10 6,14C6,17.32 8.69,20 12,20A6,6 0 0,0 18,14C18,10 12,3.25 12,3.25M14.47,9.97L15.53,11.03L9.53,17.03L8.47,15.97M9.75,10A1.25,1.25 0 0,1 11,11.25A1.25,1.25 0 0,1 9.75,12.5A1.25,1.25 0 0,1 8.5,11.25A1.25,1.25 0 0,1 9.75,10M14.25,14.5A1.25,1.25 0 0,1 15.5,15.75A1.25,1.25 0 0,1 14.25,17A1.25,1.25 0 0,1 13,15.75A1.25,1.25 0 0,1 14.25,14.5Z", "fan_only": "M12,11A1,1 0 0,0 11,12A1,1 0 0,0 12,13A1,1 0 0,0 13,12A1,1 0 0,0 12,11M12.5,2C17,2 17.11,5.57 14.75,6.75C13.76,7.24 13.32,8.29 13.13,9.22C13.61,9.42 14.03,9.73 14.35,10.13C18.05,8.13 22.03,8.92 22.03,12.5C22.03,17 18.46,17.1 17.28,14.73C16.78,13.74 15.72,13.3 14.79,13.11C14.59,13.59 14.28,14 13.88,14.34C15.87,18.03 15.08,22 11.5,22C7,22 6.91,18.42 9.27,17.24C10.25,16.75 10.69,15.71 10.89,14.79C10.4,14.59 9.97,14.27 9.65,13.87C5.96,15.85 2,15.07 2,11.5C2,7 5.56,6.89 6.74,9.26C7.24,10.25 8.29,10.68 9.22,10.87C9.41,10.39 9.73,9.97 10.14,9.65C8.15,5.96 8.94,2 12.5,2Z"};
const KL_STIL = `<style>
  #klima{display:block;container-type:inline-size;background:var(--karte,#1c1c1e);border:1px solid var(--rand,#2e3138);border-radius:12px;padding:4px 14px 6px}
  #klima .row{display:grid;grid-template-columns:minmax(120px,1.3fr) 64px 110px 84px auto;align-items:center;gap:12px;padding:9px 0;border-bottom:1px solid var(--rand,#2e3138)}
  #klima .row:last-of-type{border-bottom:0}
  #klima .wer{display:flex;align-items:center;gap:10px;font-weight:500;min-width:0}
  #klima .wer small{display:block;color:var(--leise);font-weight:400;font-size:12.5px;white-space:nowrap}
  #klima .dot{width:10px;height:10px;border-radius:50%;flex:none}
  #klima .dot.aus{width:7px;height:7px;border:2px solid #71717a}
  #klima .dot.heat{background:#ef4444;box-shadow:0 0 0 4px rgba(239,68,68,.18);animation:klp 1.6s infinite}
  #klima .dot.cool{background:#3b82f6;box-shadow:0 0 0 4px rgba(59,130,246,.2);animation:klp 1.6s infinite}
  #klima .dot.fan{background:#22c55e;box-shadow:0 0 0 4px rgba(34,197,94,.18);animation:klp 1.6s infinite}
  @keyframes klp{50%{opacity:.45}}
  #klima .ist{font-size:21px;font-weight:500;white-space:nowrap}#klima .ist small{font-size:12.5px;color:var(--leise)}
  #klima .sw{text-align:center}#klima .sw small{display:block;color:var(--leise);font-size:11px;line-height:1}#klima .sw b{font-weight:500;white-space:nowrap}
  #klima .kwh{text-align:right;font-weight:500;white-space:nowrap}#klima .kwh small{display:block;color:var(--leise);font-weight:400;font-size:11.5px}
  #klima .mb{display:flex;gap:4px;justify-content:flex-end}
  #klima .mb span{width:34px;height:30px;border-radius:8px;display:grid;place-items:center;background:rgba(255,255,255,.05)}
  #klima .mb svg{width:18px;height:18px;fill:var(--leise)}#klima .mb span.on svg{fill:#fff}
  #klima .fuss{display:flex;justify-content:space-between;flex-wrap:wrap;gap:4px 12px;color:var(--leise);font-size:12.5px;padding:7px 0 3px}
  #klima .k2{display:none}
  @container (max-width:600px){
    #klima .row{grid-template-columns:1fr auto auto;grid-template-areas:"wer ist sw" "mb mb mb";row-gap:8px;column-gap:10px}
    #klima .wer{grid-area:wer}#klima .ist{grid-area:ist}#klima .sw{grid-area:sw}#klima .mb{grid-area:mb;justify-content:space-between}#klima .mb span{flex:1}
    #klima .kwh{display:none}#klima .k2{display:inline}
    #klima .wer small{white-space:normal;line-height:1.35}
  }
</style>`;
function zeigeKlima(s, a) {
  const box = $("klima"); if (!box) return;
  const g = [["Wintergarten", "wintergarten", "eg"], ["Kinderzimmer", "emil", "og"], ["Dachspitz", "dachspitz", "dg"]];
  const z1 = (v) => v === null ? "–" : zahl(v, 1), pf = [];
  const zeilen = g.map(([n, k, gs]) => {
    const e = `climate.${k}_room_temperature`, at = a[e] || {}, st = s[e], sc = `sensor.schema_klima_${gs}`, sa = a[sc] || {};
    if (st === undefined) pf.push("fehlt " + e);
    const m = KL_MODI.find((x) => x[0] === st), kw = sa.kw || "";
    const pk = { 0: "aus", 1: "heat", 2: "cool", 3: "fan" }[Math.round(num(s, sc) ?? 0)] || "aus";
    // 16.11.2026 (wie Dashboard vgs_klima.js): kW = Wärme (Strom × COP-Annahme) gelb, Kälte blau, Strom (Modell) dahinter
    const sw = num(s, `sensor.klima_${k}_leistung_geschatzt`);
    const kwT = kw ? `<span style="color:${pk === "cool" ? "#60a5fa" : "#facc15"}">${kw.replace(" ", "\u00a0")}\u00a0${pk === "cool" ? "Kälte" : "Wärme"}</span>` + (sw >= 20 ? ` · ${zahl(sw / 1000, 1)}\u00a0kW\u00a0Strom` : "") : "";
    const unter = st === "unavailable" ? "nicht erreichbar" : (m ? m[2] : (st ?? "–")) + (kwT ? " · " + kwT : "");
    const heute = num(s, `sensor.klima_${k}_betrieb_heute`);
    const sollTxt = at.soll == null || st === "fan_only" ? "–" : zahl(at.soll, 1) + " °C";
    const sym = KL_MODI.map(([x, f, t]) => `<span class="${x === st ? "on" : ""}" style="${x === st ? "background:" + f : ""}" data-tip="${t}"><svg viewBox="0 0 24 24"><path d="${KL_ICON[x]}"/></svg></span>`).join("");
    return `<div class="row"><div class="wer"><span class="dot ${pk}"></span><div>${n}<small>${unter}<span class="k2"> · ${z1(heute)}\u00a0kWh\u00a0heute</span></small></div></div>`
      + `<div class="ist">${at.ist == null ? "–" : zahl(at.ist, 0)}<small> °C</small></div>`
      + `<div class="sw"><small>Soll</small><b>${sollTxt}</b></div>`
      + `<div class="kwh">${z1(heute)} kWh<small>heute</small></div><div class="mb">${sym}</div></div>`;
  }).join("");
  const html = KL_STIL + zeilen + `<div class="fuss"><span>Monat zusammen ${z1(num(s, "sensor.klima_gesamt_monat"))} kWh</span><span>Ist = Daikin-Fühler (ganze Grad) · Strom = Modell, Wärme = Strom × COP (Annahme)</span></div>`;
  if (box.__h !== html) { box.__h = html; box.className = ""; box.innerHTML = html; }
  box.dataset.pruef = pf.length ? pf.join("; ") : "ok";
}

// ---------- Wasser ----------
function zeigeWasser(s) {
  const zv = num(s, "sensor.wasserzahler_stadtwerke"), hv = num(s, "sensor.wasser_heute_liter");
  const alarm = s["sensor.syr_connect_245124253_getala"];
  // 24.10.2026: sensor.syr_ventil (aus getvlv) – valve.…_getab zeigte beim automatischen Leckschutz „offen“
  const vz = s["sensor.syr_ventil"];
  const ventil = { offen: "Geöffnet", zu: "Geschlossen", "öffnet": "Öffnet", "schließt": "Schließt" }[vz] ?? "–";
  const k = (n, z, farbe) => `<div class="kachel"><div class="name">${n}</div><div class="zahl"${farbe ? ` style="color:${farbe}"` : ""}>${z}</div></div>`;
  $("wasser").innerHTML = k("Heute", hv === null ? "–" : zahl(hv, 0) + " L")
    + (alarm === "no_alarm" ? k("Alarm", "Kein Alarm", "var(--gruen)") : k("Alarm", alarm ?? "–", "var(--vl)"))
    + k("Ventil", ventil, vz === "zu" || vz === "schließt" ? "var(--vl)" : "");
}

// ---------- Großverbraucher & PV je Fläche ----------
function gvModus() { try { return localStorage.getItem("gv_modus") === "ohne" ? "ohne" : "echt"; } catch (e) { return "echt"; } }
function zeigeTabellen(s, k, lp, gh) {
  window.__gvArgs = [s, k, lp, gh];
  {
  // Großverbraucher gegliedert wie im Dashboard (29.09.2026): Gruppen mit Summe, € (Bezugspreis live), Ø/Tag über Tage mit Messung
  // (ab Folgemonat inkl. Vormonat lp), Jahr ≈ = Ø/Tag × 365; grüne Zeile = Anteil aus PV/Akku, Haus-€ = nur Netzbezug
  const preis = (num(s, "input_number.strompreis_bezug") ?? 0) / 100;
  const jetztMs = Date.now(), ms = new Date(); ms.setDate(1); ms.setHours(0, 0, 0, 0);
  const pms = new Date(ms); pms.setMonth(pms.getMonth() - 1);
  const avg = (m, l, start) => {
    if (m === null || m === undefined) return null;
    const st = start ? new Date(start).getTime() : null;
    const tage = (jetztMs - Math.max(ms.getTime(), st ?? 0)) / 864e5;
    const pt = (l || 0) > 0 ? (ms.getTime() - Math.max(pms.getTime(), st ?? 0)) / 864e5 : 0;
    return tage + Math.max(pt, 0) < 0.5 ? null : (m + (l || 0)) / (tage + Math.max(pt, 0));
  };
  const G = [
    ["🔥 Heizen", [["Wärmepumpe", "sensor.cmi_wp_leistung_elektrisch", "sensor.wp_strom_heute", "sensor.wp_strom_monat", "2026-09-22T17:14"],
      ["Klima Wintergarten", "sensor.klima_wintergarten_leistung_geschatzt", "sensor.klima_wintergarten_heute", "sensor.klima_wintergarten_monat", null],
      ["Klima Kinderzimmer", "sensor.klima_emil_leistung_geschatzt", "sensor.klima_emil_heute", "sensor.klima_emil_monat", null],
      ["Klima Dachspitz", "sensor.klima_dachspitz_leistung_geschatzt", "sensor.klima_dachspitz_heute", "sensor.klima_dachspitz_monat", null]]],
    ["🚿 Warmwasser", [["BWWP", "sensor.keller_bwwp_shelly_leistung", "sensor.keller_bwwp_shelly_bwwp_energie_heute", "sensor.bwwp_energie_monat", "2026-09-22T17:14"],
      ["↳ Verdichter", "sensor.bwwp_verdichter_leistung", "sensor.bwwp_verdichter_energie_heute", "verdichter", "2026-09-22T17:14", "teil"],
      ["↳ Heizstab ⚡", "sensor.bwwp_heizstab_leistung", "sensor.bwwp_heizstab_energie_heute", "sensor.bwwp_heizstab_energie_monat", "2026-09-22T17:14", "teil hz"]]],
    ["🏠 Haushaltsgeräte", [["Spülmaschine", "sensor.kuche_spulmaschine_shelly_leistung", "sensor.spulmaschine_energie_heute", "sensor.spulmaschine_energie_monat", "2026-09-22T17:37"],
      ["Waschmaschine", "sensor.keller_miele_waschmaschine_leistung", "sensor.waschmaschine_energie_heute", "sensor.waschmaschine_energie_monat", "2026-09-24T02:30"],
      ["Trockner", "sensor.keller_miele_trockner_leistung", "sensor.trockner_energie_heute", "sensor.trockner_energie_monat", "2026-09-24T02:30"],
      // 20.10.2026 (Nutzer): Reihenfolge Großgeräte → Kochen → Küchen-Kleingeräte → Kühlschränke (wie Dashboard)
      ["Kochen/Backen", "sensor.kochen_leistung", "sensor.kochen_energie_heute", "sensor.kochen_energie_monat", "2026-10-15T10:12"],
      // 20.10.2026: Wasserkocher mit eigenem Shelly (vorher in Kochen/Backen erkannt)
      ["Wasserkocher", "sensor.kueche_wasserkocher_leistung", "sensor.wasserkocher_energie_heute", "sensor.wasserkocher_energie_monat", "2026-10-20T11:08"],
      ["Airfryer", "sensor.kueche_airfryer_leistung", "sensor.airfryer_energie_heute", "sensor.airfryer_energie_monat", "2026-10-20T12:45"],
      ["Thermomix", "sensor.kueche_thermomix_leistung", "sensor.thermomix_energie_heute", "sensor.thermomix_energie_monat", "2026-10-20T12:45"],
      // 04.11.2026: Kaffeemaschine an VOCOlinc VP3 (HomeKit, W), kWh per Integrations-Helfer
      ["Kaffeemaschine", "sensor.kueche_kaffeemaschine_power", "sensor.kaffeemaschine_energie_heute", "sensor.kaffeemaschine_energie_monat", "2026-11-04T20:13"],
      ["Toaster", "sensor.kueche_toaster_power", "sensor.toaster_energie_heute", "sensor.toaster_energie_monat", "2026-11-04T21:58"],
      // 26.10.2026: Staubsauger = Schätzung aus dem Rest (wie Dashboard); Leistung jetzt steckt in Kochen/Backen → „–“
      ["Staubsauger", "binary_sensor.staubsauger_lauft_geschatzt", "sensor.staubsauger_energie_heute", "sensor.staubsauger_energie_monat", "2026-10-19T00:00"],
      ["Kühlschrank", "sensor.kuche_kuhlschrank_shelly_leistung", "sensor.kuhlschrank_energie_heute", "sensor.kuhlschrank_energie_monat", "2026-09-24T12:34"],
      ["Kühlschrank Garage", "sensor.garage_kuhlschrank_shelly_leistung", "sensor.kuhlschrank_garage_energie_heute", "sensor.kuhlschrank_garage_energie_monat", "2026-09-24T17:59"]]],
    // 20.10.2026 (Nutzer): Haustechnik → „Infrastruktur“ (läuft immer, nicht abschaltbar) inkl. Router & Netzwerk + Smart Home.
    // 19.10.2026 (Nutzer): Block Haustechnik = Victron-Anlage (Netzbezug über dem Hausverbrauch, Haus gesamt enthält sie) + Heizungstechnik
    ["⚙️ Infrastruktur", [["Victron-Anlage", "victron", "sensor.netz_an_victron_heute", "sensor.netz_an_victron_monat", "2026-10-01T00:00"],
      ["Heizungstechnik", "sensor.heizungstechnik_leistung", "sensor.heizungstechnik_energie_heute", "sensor.heizungstechnik_energie_monat", "2026-10-01T00:00"],
      // 19.10.2026 (Nutzer): Router & Netzwerk (Router, Repeater, Pi, Switch, Daikin-Hub) + Smart Home geschätzt, Monat ab 01.10. nachgetragen
      ["Router & Netzwerk", "sensor.router_pi_leistung", "sensor.router_pi_energie_heute", "sensor.router_pi_energie_monat", "2026-10-01T00:00"],
      ["Smart Home", "sensor.smart_home_leistung", "sensor.smart_home_energie_heute", "sensor.smart_home_energie_monat", "2026-10-01T00:00"]]],
    ["🔌 Sonstiges", [["Entfeuchter", "sensor.keller_entfeuchter_power", "sensor.entfeuchter_energie_heute", "sensor.entfeuchter_energie_monat", "2026-09-24T02:30"],
      ["Nerdaxe", "sensor.smart_switch_23022384462303510d0248e1e9bb5091_power", "sensor.nerdaxe_energie_heute", "sensor.nerdaxe_energie_monat", "2026-09-24T02:30"],
      ["Iceriver", "sensor.keller_iceriver_miner_power", "sensor.iceriver_energie_heute", "sensor.iceriver_energie_monat", "2026-09-24T02:30"],
      // 18.10.2026: Bitaxe ohne Mess-Plug, Leistung aus AxeOS (bitaxe.yaml); Startzeit = HA-Neustart
      ["Bitaxe", "sensor.bitaxe_leistung", "sensor.bitaxe_energie_heute", "sensor.bitaxe_energie_monat", "2026-10-18T20:19"],
      ["TV Sony", "sensor.tv_sony_power", "sensor.tv_sony_energie_heute", "sensor.tv_sony_energie_monat", "2026-09-29T22:44"],
      // 20.10.2026: TV Yoga (Toshiba, 275 W gemessen, an = Apple TV Yogazimmer wach)
      ["TV Yoga", "sensor.tv_yoga_leistung", "sensor.tv_yoga_energie_heute", "sensor.tv_yoga_energie_monat", "2026-10-20T13:15"],
      // 20.10.2026: Emils Schreibtisch (Shelly Plug M Gen3, PC/MacBook)
      ["Kinderzimmer PC", "sensor.emils_schreibtisch_leistung", "sensor.emil_schreibtisch_energie_heute", "sensor.emil_schreibtisch_energie_monat", "2026-10-20T08:42"],
      // 04.11.2026: Ladegeräte (gemessene, ladegeraete.yaml: Ladestation Lesezimmer an der Shelly-Leiste) – grau wie Grundlast
      ["Ladegeräte", "sensor.ladegeraete_leistung", "sensor.ladegeraete_energie_heute", "sensor.ladegeraete_energie_monat", "2026-11-04T15:51"],
      // 04.11.2026: Föhn Bad DG an VOCOlinc VP3
      ["Föhn Bad DG", "sensor.bad_dg_foehn_power", "sensor.foehn_energie_heute", "sensor.foehn_energie_monat", "2026-11-04T20:20"],
      // 15.10.2026: Licht = gemessene Lichter + ungemessene ≈ (licht_schaetzung.yaml); Startzeit = Template-Reload
      ["💡 Licht", "sensor.licht_leistung", "sensor.licht_energie_heute", "sensor.licht_energie_monat", "2026-10-01T00:00"]]]];
  const kv = (e) => (k[e] === undefined ? null : k[e]);
  // 01.11.2026 (Nutzer): Ø/Tag + Jahr aus ALLEN Daten seit Messbeginn, 30 Tage = echte Summe der letzten 30 Tage (verlauf.json vj = sensor.verbrauch_jahr,
  // je Zähler [Ø/Tag, 30 T, 30 T geschätzt, Jahr, Tage]); WP-Jahr wetterbereinigt (Gradtage) – wie Dashboard. Vorher Monat + Vormonat → fiel am 1. weg.
  const VJ = (VERLAUF && VERLAUF.vj && VERLAUF.vj.w) || {}, VW = (VERLAUF && VERLAUF.vj && VERLAUF.vj.wp) || {};
  const vjv = (h) => VJ[h === "sensor.wp_strom_heute" ? "wp_stromzahler" : String(h).replace("sensor.", "")] || null;
  const _hv = VJ.hausverbrauch_heute || null, _nv = VJ.netzbezug_monat || null, _vv = VJ.netz_an_victron_heute || [0, 0, 1, 0, 0], _wv = VJ.wp_stromzahler || [0, 0, 1, 0, 0];
  const wpk = _wv[3] - _wv[0] * 365;
  const GL_ZEILEN = ["Kühlschrank", "Kühlschrank Garage", "Victron-Anlage", "Heizungstechnik", "Router & Netzwerk", "Smart Home", "Ladegeräte"];
  // „echt bezahlt“ / „ohne PV“ (01.10.2026, wie im Dashboard): € je Gerät = kWh × Preis × Netzanteil des Geräts (Payload gh aus
  // sensor.geraete_herkunft: {h|m: {Leistungs-Entität: [kWh, davon Netz]}}); Ø/Jahr in den ersten 7 Monatstagen mit dem Ø-Netzanteil des Hauses
  const echt = gvModus() === "echt", GH = (gh && gh.h) || {}, GM = (gh && gh.m) || {};
  const hp0 = num(s, "sensor.hausverbrauch"), hh0 = kv("sensor.hausverbrauch_heute"), hm0 = kv("sensor.hausverbrauch_monat");
  const haStart = "2026-09-22T15:00", ha0 = _hv ? _hv[0] : null;
  const np = Math.max(num(s, "sensor.em_540_netzmessgeraet_leistung") ?? 0, 0);
  // 19.10.2026: Haus gesamt = Victron-Lasten + Victron-Anlage (Zeile in Sonstiges) → Rest = Haus − Geräte bleibt wie vorher
  const vp = hp0 === null ? null : Math.max(np - hp0, 0), vh = kv("sensor.netz_an_victron_heute") ?? 0, vm = kv("sensor.netz_an_victron_monat") ?? 0, va = _vv[0];
  const plus = (a, b) => (a === null ? null : a + b);
  const hp = plus(hp0, vp ?? 0), hh = plus(hh0, vh), hm = plus(hm0, vm), ha = plus(ha0, va);
  const nh = Math.max((num(s, "sensor.em_540_netzmessgeraet_verbrauch") ?? 0) - (num(s, "input_number.em540_bezug_mitternacht") ?? 0), 0);
  const nm = kv("sensor.netzbezug_monat"), na = _nv ? _nv[0] : null, n30 = _nv ? _nv[1] : null;
  const h30 = _hv ? _hv[1] + _vv[1] : null, hj = _hv ? _hv[3] + _vv[3] + wpk : null;
  const fh = hh > 0.05 ? Math.min(nh / hh, 1) : 0.5, fm = hm > 0.05 && nm !== null ? Math.min(nm / hm, 1) : 0.5, fa = ha > 0.05 && na !== null ? Math.min(na / ha, 1) : 0.5;
  const mTage = (jetztMs - ms.getTime()) / 864e5;
  const ant = (dd, key, fb) => { const x = dd[key]; return x && x[0] > 0.005 ? x[1] / x[0] : fb; };
  const anteile = (key) => echt ? [ant(GH, key, fh), ant(GM, key, fm), mTage >= 7 ? ant(GM, key, fm) : fa] : [1, 1, 1];
  const w0 = (v) => (v === null ? "–" : zahl(v, 0) + " W");
  const eur = (v) => zahl(v, 2) + " €";
  const zelle = (v, n = 2, e) => v === null ? "–" : `${zahl(v, n)}<span class="eur">${eur(e ?? v * preis)}</span>`;
  const jahr = (a, e, x = "") => a === null || a === undefined ? "–" : `${zahl(a, 0)}<span class="eur">${zahl(e ?? a * preis, 0)} €${x}</span>`;
  const z30 = (v, e, g) => v === null || v === undefined ? "–" : `${g ? "" : ""}${zahl(v, 1)}<span class="eur">${eur(e ?? v * preis)}</span>`;
  // 20.10.2026 (Nutzer): Infrastruktur-Zeilen zeigen, was drinsteckt (Helferwerte live, alle geschätzt) – wie Dashboard
  const tw = (e, an = true) => an ? Math.round(num(s, e) ?? 0) + "&nbsp;W" : "0&nbsp;W&nbsp;(aus)";   // 25.10.2026: „W“ dazu (Nutzer: „Kameras 12“ las sich wie 12 Kameras)
  const infT = (n, e, an) => n + "&nbsp;" + tw(e, an);
  const wpStill = (num(s, "sensor.wp_leistung_elektrisch_gesamt") ?? 0) < 50, hkAn = s["binary_sensor.cmi_hk_pumpe"] === "on", zpAn = s["binary_sensor.cmi_zirkulationspumpe"] === "on";
  const TEILE = {
    "Victron-Anlage": "MultiPlus-Eigenverbrauch + Akku-Nachladen · nur Netzbezug sichtbar",
    "Heizungstechnik": [infT("Regelung", "input_number.ht_regelung_w"), infT("Daikin-Standby", "input_number.ht_daikin_w"), infT("SYR/Wolf-Link/Leisten", "input_number.ht_sonst_w"),
      infT("Kellerlüfter", "input_number.ht_luefter_w"), infT("WP-Standby", "input_number.ht_wp_standby_w", wpStill), infT("HK-Pumpe", "input_number.ht_hk_pumpe_w", hkAn),
      infT("Stellantriebe", "input_number.ht_stellantriebe_w"), infT("Zirkulation", "input_number.ht_zirk_w", zpAn)].join(" · "),
    "Router & Netzwerk": [infT("FRITZ!Box WZ gemessen", "sensor.wz_router_leistung"), infT("Repeater Keller", "input_number.repeater_keller_w"), infT("Repeater Kinderzimmer", "input_number.repeater_emil_w"), infT("Router LZ gemessen", "sensor.lesezimmer_router_leistung"), infT("Pi", "input_number.pi_w"), infT("Switch", "input_number.switch_keller_w"), infT("Daikin-Hub", "input_number.daikin_hub_w")].join(" · "),
    "Smart Home": [infT("Kameras", "input_number.sh_kameras_w"), infT("HomeBase", "input_number.sh_homebase_w"), infT("Apple TV Yoga + HomePod", "input_number.sh_apple_w"), infT("TV-Ecke WZ gemessen", "sensor.tv_ecke_ohne_sony"),
      infT("Stecker-Eigenverbrauch", "input_number.sh_stecker_w"), infT("Roomba", "input_number.sh_roomba_w")].join(" · ") };
  // 27.10.2026 (Nutzer): jetzt-Leistung der Geräte grün, wenn ≥ 5 W (wie Dashboard)
  // 28.10.2026 (Nutzer): Sicherung im Tooltip (verlauf.json sg = sensor.sicherungen, Master Elektro/Hauptverteilung.md) – wie Dashboard
  const SG = (VERLAUF && VERLAUF.sg) || { g: {}, k: {} };
  const tipp = (n) => { const k = SG.g[n], si = k && k[1] !== "f" ? `Sicherung ${k[0]} ${SG.k[k[0]] || ""}${k[1] === "b" ? " (nur laut Beschriftung)" : k[1] === "n" ? " (laut Nutzer, nicht getestet)" : ""}` : "";
    return [TEILE[n] ? TEILE[n].replace(/&nbsp;/g, "\u00a0") : "", si].filter(Boolean).join(" · "); };
  const zeile = (cls, n, p, h, m, av, eh, em, ea, a30, e30, g30, aj, ej) => `<tr class="${cls}"><td>${n}${tipp(n) ? ` <span data-tip="${escH(tipp(n))}" style="cursor:help;color:#9ca3af">ⓘ</span>` : ""}</td><td>${/gruppe|haus|pvabzug|netz/.test(cls) ? w0(p) : `<span style="color:${p !== null && p >= 5 ? "#4ade80" : "#9ca3af"}">${w0(p)}</span>`}</td><td>${zelle(h, 2, eh)}</td><td>${zelle(m, 2, em)}</td><td>${zelle(av, 2, ea)}</td><td>${z30(a30, e30, g30)}</td><td>${jahr(aj, ej, n === "Wärmepumpe" && VW.wb ? " · wetterber." : "")}</td></tr>`;
  let html = "<tr><th></th><th>jetzt</th><th>heute</th><th>Monat</th><th>Ø/Tag</th><th>30 Tage</th><th>Jahr </th></tr>";
  let sp = 0, sh = 0, sa = 0, s30 = 0, sj = 0; const gruppen = [];
  for (const [gn, items] of G) {
    let gp = 0, gh = 0, gm = 0, ga = 0, geh = 0, gem = 0, gea = 0, g30 = 0, gg30 = false, gj = 0, ge30 = 0, gej = 0, zeilen = "";
    for (const [n, p, h, m, st, cls] of items) {
      let mv, l;
      if (m === "verdichter") { const b = kv("sensor.bwwp_energie_monat"), z = kv("sensor.bwwp_heizstab_energie_monat");
        mv = b === null || z === null ? null : Math.max(b - z, 0); l = (lp["sensor.bwwp_energie_monat"] || 0) - (lp["sensor.bwwp_heizstab_energie_monat"] || 0);
      } else { mv = kv(m); l = lp[m] || 0; }
      const pv = p === "victron" ? vp : p === "sensor.cmi_wp_leistung_elektrisch" ? num(s, "sensor.wp_leistung_elektrisch_gesamt") : num(s, p), hv = kv(h), vj = vjv(h), av = vj ? vj[0] : null, a30 = vj ? vj[1] : null, f30 = vj ? vj[2] === 1 : false, aj = vj ? vj[3] : null, [ah, am, aa] = p === "victron" ? [1, 1, 1] : anteile(p);
      const eh = (hv ?? 0) * preis * ah, em = (mv ?? 0) * preis * am, ea = (av ?? 0) * preis * aa, e30 = (a30 ?? 0) * preis * aa, ej = (aj ?? 0) * preis * aa;
      if (!cls) { gp += pv ?? 0; gh += hv ?? 0; gm += mv ?? 0; ga += av ?? 0; geh += eh; gem += em; gea += ea; g30 += a30 ?? 0; gg30 = gg30 || f30; gj += aj ?? 0; ge30 += e30; gej += ej; }
      // 19.10.2026 (Nutzer): Grundlast-Anteile grau hinterlegt (wie Dashboard)
      zeilen += zeile((cls || "") + (cls && cls.includes("hz") && s["binary_sensor.bwwp_heizstab"] === "on" ? " an" : "") + (GL_ZEILEN.includes(n) ? " gl" : ""), n, pv, hv, mv, av, eh, em, ea, a30, e30, f30, aj, ej);
    }
    gruppen.push([gn, gp, gh, gm, ga, zeilen, geh, gem, gea, g30, gg30, gj, ge30, gej]); sp += gp; sh += gh; sa += ga; s30 += g30; sj += gj;
  }
  const ra = ha === null ? null : Math.max(ha - sa, 0), r30 = h30 === null ? null : Math.max(h30 - s30, 0), rj = hj === null ? null : Math.max(hj - sj, 0), rh = hh === null ? null : Math.max(hh - sh, 0);
  const rm = ra === null ? null : ra * (jetztMs - Math.max(ms.getTime(), new Date(haStart).getTime())) / 864e5;
  // 14.10.2026: Kochen/Backen steckt im Rest (ungemessen) → live abziehen (kWh-Spalten: Rest = Haus − Geräte)
  const rp0 = num(s, "sensor.rest_ungemessen"), rp = rp0 === null ? null : Math.max(rp0 - (num(s, "sensor.kochen_leistung") ?? 0) - (num(s, "sensor.licht_ungemessen") ?? 0), 0), [rah, ram, raa] = anteile("sensor.rest_ungemessen");
  const reh = (rh ?? 0) * preis * rah, rem = (rm ?? 0) * preis * ram, rea = (ra ?? 0) * preis * raa, re30 = (r30 ?? 0) * preis * raa, rej = (rj ?? 0) * preis * raa;
  for (const [gn, gp, gh, gm, ga, zeilen, geh, gem, gea, g30, gg30, gj, ge30, gej] of gruppen) {
    const x = gn.includes("Sonstiges");
    html += zeile("gruppe", gn, gp + (x ? rp ?? 0 : 0), gh + (x ? rh ?? 0 : 0), gm + (x ? rm ?? 0 : 0), ga + (x ? ra ?? 0 : 0), geh + (x ? reh : 0), gem + (x ? rem : 0), gea + (x ? rea : 0),
      g30 + (x ? r30 ?? 0 : 0), ge30 + (x ? re30 : 0), gg30, gj + (x ? rj ?? 0 : 0), gej + (x ? rej : 0)) + zeilen
      + (x ? zeile("gl", "Rest (ungemessen)", rp, rh, rm, ra, reh, rem, rea, r30, re30, false, rj, rej) : "");
  }
  // Bilanz (01.10.2026; 19.10.2026 Victron-Anlage steht unter Sonstiges, Haus gesamt enthält sie): Haus gesamt − PV/Akku = aus dem Netz
  const neg = (v) => (v === null ? null : -v);
  const gg = (h, n) => (h === null || n === null ? null : Math.max(h - n, 0));
  // 17.11.2026 (Nutzer): Jahr Netz = Monatsmodell (verlauf.json fv.a.netz_jahr aus jahresprognose.jinja, seit 16.11.), PV/Akku = Haus − Netz; Rückfall alt = Ø PV × 365
  const _njm = VERLAUF && VERLAUF.fv && VERLAUF.fv.a && VERLAUF.fv.a.netz_jahr > 0 ? VERLAUF.fv.a.netz_jahr : null;
  const ga30 = gg(h30, n30), gaj0 = gg(ha, na) === null ? null : gg(ha, na) * 365;
  const nj = hj === null ? null : _njm !== null ? Math.min(_njm, hj) : gaj0 === null ? null : Math.max(hj - gaj0, 0), gaj = hj === null || nj === null ? null : Math.max(hj - nj, 0);
  html += zeile("haus", "Haus gesamt verbraucht<span class=\"eur\">inkl. Victron-Anlage · € = Wert, wenn alles aus dem Netz käme</span>", hp, hh, hm, ha, undefined, undefined, undefined, h30, undefined, false, hj)
    + zeile("pvabzug", "− davon aus PV/Akku<span class=\"eur\">gratis = gespart</span>", hp === null ? null : Math.max(hp - np, 0),
      neg(gg(hh, nh)), neg(gg(hm, nm)), neg(gg(ha, na)), undefined, undefined, undefined, neg(ga30), undefined, false, neg(gaj))
    + zeile("netz", "= aus dem Netz bezogen<span class=\"eur\">das wird bezahlt</span>", np, nh, nm, na, undefined, undefined, undefined, n30, undefined, false, nj);
  $("gross").innerHTML = html;
  // Grundlast (19.10.2026, Nutzer): Info-Zeile grau unter der Tabelle (immer an, nicht abschaltbar; steckt schon in den Zeilen oben)
  const glw = num(s, "sensor.grundlast"), glk = glw === null ? null : Math.round(glw * 8.76 / 10) * 10;
  const glHtml = glw === null ? "" : `<div class="grundlast">🌙 <b>Grundlast ${zahl(glw, 0)} W</b> · ${zahl(glk, 0)} kWh/Jahr · ${zahl(glk * preis, 0)} €<br><small>immer an, nicht abschaltbar: Kühlschränke, Netzwerk, Victron-Anlage, Pumpen, Regelung, Pi, Standby (ohne Wärmepumpen, Miner, Licht, Kochen) · Mittel nachts 0–5 Uhr · steckt schon in den Zeilen oben (grau hinterlegt) – nicht addieren</small></div>`;
  $("gross_fuss").innerHTML = glHtml + (echt ? `kWh · € = echt bezahlt: nur der Anteil, der beim Lauf aus dem Netz kam (minütlich je Gerät, Akku zählt als PV; ab 01.10.2026 gemessen; Ø/Tag und Jahr in den ersten 7 Monatstagen mit dem Ø-Netzanteil des Hauses = ${zahl(fa * 100, 0)} %), × ${zahl(preis * 100, 2)} ct`
      : `kWh · € = ohne PV: kWh × ${zahl(preis * 100, 2)} ct je Gerät, als käme alles aus dem Netz`)
    + ` · Bilanz unten: Haus gesamt (inkl. Victron-Anlage = Netzbezug über dem Hausverbrauch: Wechselrichter-Eigenverbrauch, Akku-Nachladen; ab 01.10.2026, Block Infrastechnik; was die Anlage aus dem Akku zieht, ist nicht sichtbar) − PV/Akku = aus dem Netz · Ø/Tag = alle Tage seit Messbeginn des Geräts${_hv ? ` (Haus seit ${zahl(_hv[4], 0)} Tagen)` : ""} · 30 Tage = echte Summe der letzten 30 Tage, bei weniger Messtagen Ø × 30 · Jahr = Ø/Tag × 365, Wärmepumpe wetterbereinigt über Gradtage${VW.mt ? ` (${VW.mt} Messtage mit ${VW.gt} Gradtagen → Normaljahr 3.438; linear wären es ${zahl(VW.lin || 0, 0)} kWh)` : ""}, Haus und Netz enthalten diese Bereinigung; PV/Akku-Anteil aus den bisherigen Tagen (fast nur Herbst) → Netz-Jahr eher zu hoch`;
  const um = $("gv_um");
  if (um && !um.__an) { um.__an = true;
    um.addEventListener("click", (ev) => { const b = ev.target.closest("button"); if (!b) return;
      try { localStorage.setItem("gv_modus", b.dataset.m); } catch (e) {}
      um.querySelectorAll("button").forEach((x) => x.classList.toggle("an", x === b)); if (window.__gvArgs) zeigeTabellen(...window.__gvArgs); }); }
  if (um) um.querySelectorAll("button").forEach((x) => x.classList.toggle("an", x.dataset.m === gvModus()));

  }
  const kw = (e) => (k[e] == null ? "–" : zahl(k[e], 2));
  const w0 = (e) => { const v = num(s, e); return v === null ? "–" : zahl(v, 0) + " W"; };
  const F = [
    ["Dach Ost", "RS 450 #2", "sensor.mppt2_leistung_pv_tracker_2_dach_ost", "sensor.mppt2_ertrag_tracker_2_dach_ost_heute", "sensor.mppt2_maximalleistung_tracker_2_dach_ost_heute"],
    ["Dach West", "RS 450 #5", "sensor.mppt2_leistung_pv_tracker_5_dach_west", "sensor.mppt2_ertrag_tracker_5_dach_west_heute", "sensor.mppt2_maximalleistung_tracker_5_dach_west_heute"],
    ["Fassade Süd oben", "RS 450 #3", "sensor.mppt2_leistung_pv_tracker_3_sued_oben", "sensor.mppt2_ertrag_tracker_3_sued_oben_heute", "sensor.mppt2_maximalleistung_tracker_3_sued_oben_heute"],
    ["Fassade Süd unten", "RS 450 #4", "sensor.mppt2_leistung_pv_tracker_4_sued_unten", "sensor.mppt2_ertrag_tracker_4_sued_unten_heute", "sensor.mppt2_maximalleistung_tracker_4_sued_unten_heute"],
    ["Gaube Ost", "MPPT1 250/70", "sensor.mppt1_gaube_ost_leistung_pv_ertrag", "sensor.mppt1_gaube_ost_ertrag_heute", "sensor.mppt1_gaube_ost_maximalleistung_heute"],
    ["Gaube West", "MPPT3 250/70", "sensor.mppt3_gaube_west_leistung_pv_ertrag", "sensor.mppt3_gaube_west_ertrag_heute", "sensor.mppt3_gaube_west_maximalleistung_heute"],
    ["Balkonkraftwerk", "EM111, Windfang West", "sensor.em111_bkw_gesamtleistung", "sensor.pv_balkonkraftwerk_heute", null],
  ];
  const sw = F.reduce((a, f) => a + (num(s, f[2]) ?? 0), 0);
  const sh = F.reduce((a, f) => a + (k[f[3]] ?? 0), 0);
  if ($("pvflaeche")) $("pvflaeche").innerHTML = "<tr><th>Fläche</th><th>jetzt</th><th>heute kWh</th><th>max heute</th></tr>"
    + F.map(([n, m, p, h, mx]) => `<tr><td>${n} <span class="klein">${m}</span></td><td>${w0(p)}</td><td>${kw(h)}</td><td>${mx ? w0(mx) : "–"}</td></tr>`).join("")
    + `<tr class="summe"><td>Summe</td><td>${zahl(sw, 0)} W</td><td>${zahl(sh, 2)}</td><td></td></tr>`;
}

// ---------- Wärmepumpen – Strom pro Tag (26.09.2026) ----------
// d.h = Tageswerte aus HA (gratis.yaml), heute wird mit Live-Werten ersetzt. wpg/bwg = PV/Akku („gratis“).
const f1 = (v) => zahl(v, 1);
function tagesListe(s, k, h) {
  const heute = new Date(), key = heute.getFullYear() + "-" + String(heute.getMonth() + 1).padStart(2, "0") + "-" + String(heute.getDate()).padStart(2, "0");
  const l = (h || []).filter((t) => t.d !== key);
  l.push({ d: key, wp: k["sensor.wp_strom_heute"] ?? k["sensor.cmi_wp_energie_heute"] ?? 0,   // 19.10.2026: inkl. Ersatz
    wpg: num(s, "sensor.wp_strom_gratis_heute") ?? 0,
    bw: k["sensor.keller_bwwp_shelly_bwwp_energie_heute"] ?? 0, bwg: num(s, "sensor.bwwp_strom_gratis_heute") ?? 0 });
  return l.map((t) => { const wpg = Math.min(t.wpg, t.wp), bwg = Math.min(t.bwg, t.bw);
    return { d: t.d, teile: [wpg, t.wp - wpg, bwg, t.bw - bwg], gratis: wpg + bwg, summe: t.wp + t.bw }; });
}
function kreis(cx, cy, r, p) {
  if (p >= 0.999) return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#22c55e"/>`;
  let t = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#ef4444"/>`;
  if (p > 0.001) { const a = 2 * Math.PI * p, x2 = cx + r * Math.sin(a), y2 = cy - r * Math.cos(a);
    t += `<path d="M${cx},${cy} L${cx},${cy - r} A${r},${r} 0 ${p > 0.5 ? 1 : 0} 1 ${x2.toFixed(1)},${y2.toFixed(1)} Z" fill="#22c55e"/>`; }
  return t;
}
function zeigeTage(s, k, h) {
  // blätterbar (30.09.2026): Standard die letzten 10 (Handy 7) Tage, Leiste darunter über alle Tage (bis 35), Griffe = zoomen
  window.__tageArgs = [s, k, h];
  const alle = tagesListe(s, k, h), N = alle.length, STD = Math.min(window.innerWidth < 600 ? 7 : 10, N), tw = window.__tageWin || { std: true };
  const nT = tw.std ? STD : Math.min(Math.max(Math.round(tw.n), 3), N), eT = tw.std ? N : Math.min(Math.max(Math.round(tw.e), nT), N);
  const tage = alle.slice(eT - nT, eT), WT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  const W = 700, H = 330, L = 34, R = 10, O = 78, U = 28, ph = H - O - U;
  const max = Math.max(4, ...tage.map((t) => t.summe)), schritt = max > 12 ? 4 : 2, ymax = Math.ceil(max / schritt) * schritt;
  const y = (v) => O + ph - v / ymax * ph, bw = (W - L - R) / tage.length, FARB = ["#3b82f6", "#1d4ed8", "#f87171", "#dc2626"];
  let svg = "";
  for (let v = 0; v <= ymax; v += schritt) svg += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#374151" stroke-dasharray="3 3"/>`
    + `<text x="${L - 6}" y="${y(v) + 4}" fill="#9ca3af" font-size="11" text-anchor="end">${v}</text>`;
  tage.forEach((t, i) => {
    const x0 = L + i * bw + bw * 0.2, b = bw * 0.6, cx = x0 + b / 2;
    let acc = 0;
    t.teile.forEach((v, j) => { if (v <= 0) return; const y1 = y(acc + v), y0 = y(acc); acc += v;
      svg += `<rect x="${x0.toFixed(1)}" y="${y1.toFixed(1)}" width="${b.toFixed(1)}" height="${(y0 - y1).toFixed(1)}" fill="${FARB[j]}"/>`; });
    const d = new Date(t.d + "T12:00:00"), jede = Math.ceil(36 / bw);
    if ((tage.length - 1 - i) % jede === 0) svg += `<text x="${cx}" y="${H - 8}" fill="#9ca3af" font-size="12" text-anchor="middle">${d.getDate()}.${d.getMonth() + 1}.</text>`;
    // Mouse-over je Tag (ganze Spalte)
    svg += `<rect x="${(L + i * bw).toFixed(1)}" y="${O - 70}" width="${bw.toFixed(1)}" height="${ph + 70}" fill="transparent"><title>${WT[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.\n`
      + `WP ${f1(t.teile[0] + t.teile[1])} kWh (PV/Akku ${f1(t.teile[0])} · Netz ${f1(t.teile[1])})\nBWWP ${f1(t.teile[2] + t.teile[3])} kWh (PV/Akku ${f1(t.teile[2])} · Netz ${f1(t.teile[3])})\n`
      + `Gesamt ${f1(t.summe)} kWh · gratis ${f1(t.gratis)} kWh${t.summe > 0 ? " (" + Math.round(t.gratis / t.summe * 100) + " %)" : ""}</title></rect>`;
    if (t.summe > 0 && bw >= 30) {
      const top = y(t.summe), lw = 40;
      svg += `<rect x="${cx - lw / 2}" y="${top - 24}" width="${lw}" height="18" rx="3" fill="#111827" stroke="#e5e7eb"/>`
        + `<text x="${cx}" y="${top - 10.5}" fill="#fff" font-size="13" font-weight="700" text-anchor="middle">${f1(t.summe)}</text>`;
      if (t.gratis >= 0.05) svg += `<text x="${cx}" y="${top - 30}" fill="#22c55e" font-size="13" font-weight="700" text-anchor="middle">${f1(t.gratis)}</text>`;
      svg += `<g>${kreis(cx, top - 56, 13, t.gratis / t.summe)}<title>PV/Akku ${f1(t.gratis)} kWh (${Math.round(t.gratis / t.summe * 100)} %) · Netz ${f1(t.summe - t.gratis)} kWh</title></g>`;
    }
  });
  if ($("tage")) $("tage").innerHTML = svg;   // Tagesbalken ersetzt durch das WP-Fenster (03.10.2026), Kreis bleibt
  if ($("tage")) { let u = $("tage_ueb");
    if (!u) { u = document.createElementNS("http://www.w3.org/2000/svg", "svg"); u.id = "tage_ueb"; u.setAttribute("class", "zeitleiste zl-ueb");
      u.style.cssText = "display:block;width:100%;height:auto;margin-top:4px"; $("tage").after(u);
      doppel($("tage"), () => { window.__tageWin = { std: true }; zeigeTage(...window.__tageArgs); }); }
    const mx = Math.max(1, ...alle.map((t) => t.summe));
    leiste(u, { lo: 0, hi: N, a: eT - nT, b: eT, minw: 3, UH: 24,
      inhalt: (UX, UW, UH) => alle.map((t, i) => { const x = UX(i) + 1, w = Math.max(UX(i + 1) - UX(i) - 2, 1), hg = (UH - 4) * t.summe / mx, hp = t.summe > 0 ? hg * t.gratis / t.summe : 0, dt = new Date(t.d + "T12:00:00");
        return `<rect x="${x}" y="${UH + 1 - hg}" width="${w}" height="${hg - hp}" fill="#ef4444" fill-opacity="0.8"/><rect x="${x}" y="${UH + 1 - hp}" width="${w}" height="${hp}" fill="#22c55e" fill-opacity="0.8"/>`
          + (dt.getDay() === 1 || i === N - 1 ? `<text x="${x + w / 2}" y="${UH + 15}" fill="#9ca3af" font-size="10" text-anchor="middle">${dt.getDate()}.${dt.getMonth() + 1}.</text>` : ""); }).join(""),
      setze: (a, b) => { window.__tageWin = { std: false, n: b - a, e: b }; zeigeTage(...window.__tageArgs); },
      std: () => { window.__tageWin = { std: true }; zeigeTage(...window.__tageArgs); } }); }

  // 30-Tage-Kreis
  if (!$("donut")) return;   // 30-Tage-Kreis ersetzt durch die Torte unter dem WP-Fenster (03.10.2026)
  const m = alle.slice(-30), g = m.reduce((a, t) => a + t.gratis, 0), sum = m.reduce((a, t) => a + t.summe, 0), p = sum > 0 ? g / sum : 0;
  const r = 90, u = 2 * Math.PI * r;
  $("donut").innerHTML = `<circle cx="110" cy="110" r="${r}" fill="none" stroke="#ef4444" stroke-width="30"/>`
    + `<circle cx="110" cy="110" r="${r}" fill="none" stroke="#22c55e" stroke-width="30" stroke-dasharray="${(u * p).toFixed(1)} ${u.toFixed(1)}" transform="rotate(-90 110 110)"/>`
    + `<text x="110" y="102" fill="#9ca3af" font-size="14" text-anchor="middle">gesamt</text>`
    + `<text x="110" y="128" fill="#e5e7eb" font-size="22" text-anchor="middle">${f1(sum)} kWh</text>`;
  $("donut_text").innerHTML = `<b>Letzte ${m.length} Tage</b> (WP + BWWP)<br>`
    + `<span style="color:#22c55e">●</span> PV / Akku (gratis): <b>${f1(g)} kWh</b> · ${Math.round(p * 100)} %<br>`
    + `<span style="color:#ef4444">●</span> Netz: <b>${f1(sum - g)} kWh</b> · ${Math.round((1 - p) * 100)} %`;
}

// ---------- PV-Überschuss (wie Übersicht, Stand 26.09.2026) ----------
function zeigePV(s) {
  const u = Math.max(num(s, "sensor.pv_uberschuss_verfugbar") ?? 0, 0), netz = num(s, "sensor.em_540_netzmessgeraet_leistung") ?? 0;
  const e = Math.max(-netz, 0), bez = Math.max(netz, 0), pv = num(s, "sensor.pv_gesamt") ?? 0;
  const soc = num(s, "sensor.venus_dc_batterie_ladestand") ?? 0, res = num(s, "sensor.venus_aktiver_soc_grenzwert") ?? 0;
  const ab = num(s, "sensor.venus_dc_batterie_leistung") ?? 0, akku = Math.max(ab, 0), ent = Math.max(-ab, 0);
  const kw = (w) => zahl(w / 1000, 1);
  // Tacho 0–4000 W
  const w = (v) => 180 - Math.min(v, 4000) / 4000 * 180;
  let t = [[0, 300, "#22c55e"], [300, 800, "#facc15"], [800, 2000, "#f97316"], [2000, 4000, "#ef4444"]]
    .map(([a, b, c]) => `<path d="${bogen(w(a), w(b), 80)}" stroke="${c}" stroke-width="18" fill="none"/>`).join("");
  const a = w(u) * Math.PI / 180, pt = (r) => `${(100 + r * Math.cos(a)).toFixed(1)},${(100 - r * Math.sin(a)).toFixed(1)}`;
  t += `<polyline points="${pt(66)} ${pt(94)}" stroke="#e5e7eb" stroke-width="4" stroke-linecap="round"/>`
    + `<text x="100" y="96" text-anchor="middle" fill="#e5e7eb" font-size="26">${watt(u)}</text>`
    + `<text x="100" y="124" text-anchor="middle" fill="#9ca3af" font-size="13">ungenutzt</text>`;
  $("pvtacho").innerHTML = t;
  const soctxt = "Akku " + zahl(soc, 0) + " %" + (res > 0 && soc <= res + 3 ? " (Reserve)" : "");
  const kopf = (farbe, txt, zeile) => `<h3 style="color:${farbe}">${txt}</h3><div class="grau">${zeile}</div>`;
  let h;
  if (u >= 300) {
    const col = u >= 2000 ? "#ef4444" : u >= 800 ? "#f97316" : "#facc15";
    h = kopf(col, kw(e) + " kW gehen ins Netz", soc >= 90 && akku > 50 ? `Akku fast voll (${zahl(soc, 0)} %), lädt noch ${kw(akku)} kW` : "");
    const G = [["🧺 Waschmaschine", "binary_sensor.waschmaschine_lauft", 2200], ["🍽️ Spülmaschine", "binary_sensor.spulmaschine_lauft", 2000],
      ["🌀 Trockner", "binary_sensor.trockner_lauft", 1000], ["❄️ Klima Wintergarten", "climate.wintergarten_room_temperature", 500],
      ["❄️ Klima Kinderzimmer", "climate.emil_room_temperature", 500], ["❄️ Klima Dachspitz", "climate.dachspitz_room_temperature", 500]];
    const l = G.filter(([, ent, wt]) => s[ent] === "off" && wt <= u + 300).map(([n, , wt]) => `${n} <span class="grau">~${kw(wt)} kW</span>`);
    h += l.length ? `<div style="margin-top:8px"><b>Jetzt einschalten:</b><br>${l.join("<br>")}</div>` : `<div class="grau" style="margin-top:8px">Alle passenden Geräte laufen schon.</div>`;
  } else if (pv < 30) {
    h = bez > 150 ? kopf("#60a5fa", "🌙 Keine Sonne – Strom aus dem Netz", `Netz ${kw(bez)} kW · ${soctxt}`)
      : kopf("#60a5fa", "🌙 Keine Sonne – Haus läuft aus dem Akku", `Akku gibt ${kw(ent)} kW · ${soctxt}` + (res > 0 ? `, Reserve ${zahl(res, 0)} %` : ""));
  } else if (bez > 150 && akku > 100 && res > 0 && soc <= res + 3) h = kopf("#60a5fa", "🔋 Akku an der Reserve – PV lädt ihn, Haus aus dem Netz",
      `PV ${kw(pv)} kW · +${kw(akku)} kW in den Akku · Netz ${kw(bez)} kW · ${soctxt} – der Victron gibt erst ab ${zahl(res + 3, 0)} % wieder Strom ans Haus`);
  else if (bez > 150) h = kopf("#f59e0b", "⛅ PV reicht nicht – Rest aus dem Netz", `PV ${kw(pv)} kW · Netz ${kw(bez)} kW · ${soctxt}`);
  else if (ent > 100) h = kopf("#f59e0b", "⛅ PV reicht nicht – Rest aus dem Akku", `PV ${kw(pv)} kW · Akku gibt ${kw(ent)} kW · ${soctxt}`);
  else if (akku > 100 && soc < 97) h = kopf("#22c55e", "🔋 Sonne lädt den Akku", `+${kw(akku)} kW in den Akku · ${soctxt} – ins Netz geht erst etwas, wenn er voll ist`);
  else h = kopf("#22c55e", "✓ Alles wird selbst verbraucht", `PV ${kw(pv)} kW · Einspeisung ${zahl(e, 0)} W · ${soctxt}`);
  $("pvtext").innerHTML = h + netzHeute(s, bez, e, akku, ent, soc);
}

// „Netz heute“ im VSI-Stil (29.09.2026, wie Dashboard): Säule von 0 bis Wert, oben Bezug, unten Einspeisung, log bis 40 kWh;
// rechts Symbol der aktuellen Lage (Strommast/Akku/Haus)
function netzHeute(s, bez, e, akku, ent, soc) {
  const bz = Math.max((num(s, "sensor.em_540_netzmessgeraet_verbrauch") ?? 0) - (num(s, "input_number.em540_bezug_mitternacht") ?? 0), 0);
  const ez = Math.max((num(s, "sensor.em_540_netzmessgeraet_einspeisung") ?? 0) - (num(s, "input_number.em540_einspeisung_mitternacht") ?? 0), 0);
  const pb = (num(s, "input_number.strompreis_bezug") ?? 0) / 100, pe = (num(s, "input_number.einspeiseverguetung") ?? 0) / 100;
  const c = 105, hh = 92, f = (v) => Math.min(Math.log(1 + v) / Math.log(41), 1);
  const farbe = (v) => (v < 2 ? "#22c55e" : v < 5 ? "#facc15" : v < 10 ? "#f97316" : "#ef4444");
  let g = `<rect x="30" y="${c - hh - 4}" width="24" height="${2 * hh + 8}" rx="6" fill="#262626" stroke="#3f3f46"/>`;
  for (const [v, sg] of [[bz, -1], [ez, 1]]) { const d = hh * f(v); g += `<rect x="42" y="${sg < 0 ? c - d : c}" width="12" height="${d}" fill="${farbe(v)}"/>`; }
  for (const m of [1, 2, 5, 10, 20, 40]) for (const y of [c - hh * f(m), c + hh * f(m)])
    g += `<line x1="30" x2="38" y1="${y}" y2="${y}" stroke="#d4d4d8" stroke-width="1.5"/><text x="25" y="${y + 4}" font-size="11" fill="#a1a1aa" text-anchor="end">${m}</text>`;
  g += `<line x1="26" x2="58" y1="${c}" y2="${c}" stroke="#fafafa" stroke-width="2.5"/><text x="22" y="${c + 4}" font-size="12" font-weight="700" fill="#fafafa" text-anchor="end">0</text>`;
  const txt = (y, t, sz, col, w = 400) => `<text x="90" y="${y}" font-size="${sz}" font-weight="${w}" fill="${col}">${t}</text>`;
  g += txt(40, "▲ Netzbezug heute", 15, "#a1a1aa") + txt(74, zahl(bz, 1) + " kWh", 30, farbe(bz), 700) + txt(96, "" + zahl(bz * pb, 2) + " € Kosten", 16, "#d4d4d8")
    + txt(130, "▼ Einspeisung heute", 15, "#a1a1aa") + txt(164, zahl(ez, 1) + " kWh", 30, farbe(ez), 700) + txt(186, "" + zahl(ez * pe, 2) + " € Vergütung", 16, "#d4d4d8");
  // Lage-Symbol
  const cx = 380; let lage, sc, cap;
  if (bez > 150) [lage, sc, cap] = ["netz", "#f97316", "aus dem Netz"];
  else if (e > 150) [lage, sc, cap] = ["netz", "#facc15", "ins Netz"];
  else if (akku > 100) [lage, sc, cap] = ["akku", "#22c55e", "Akku lädt"];
  else if (ent > 100) [lage, sc, cap] = ["akku", "#60a5fa", "Akku entlädt"];
  else [lage, sc, cap] = ["haus", "#22c55e", "alles selbst verbraucht"];
  g += `<style>@keyframes vp{0%,100%{opacity:1}50%{opacity:.35}}.vp{animation:vp 1.6s ease-in-out infinite}</style>`;
  if (lage === "netz") {
    const up = bez > 150;
    g += `<g fill="none" stroke="${sc}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M${cx - 18},150 L${cx - 5},62 L${cx},50 L${cx + 5},62 L${cx + 18},150"/>`
      + `<path d="M${cx - 30},80 H${cx + 30} M${cx - 22},98 H${cx + 22}"/><path d="M${cx - 8},80 L${cx + 10},98 M${cx + 8},80 L${cx - 10},98 M${cx - 11},98 L${cx + 14},125 M${cx + 11},98 L${cx - 14},125 M${cx - 14},125 L${cx + 17},148 M${cx + 14},125 L${cx - 17},148"/>`
      + `<path d="M${cx - 30},80 v8 M${cx + 30},80 v8 M${cx - 22},98 v8 M${cx + 22},98 v8" stroke-width="2"/></g>`
      + `<g class="vp" fill="${sc}"><path d="M${cx + 42},${up ? 70 : 130} l-9,${up ? 14 : -14} h6 v${up ? 26 : -26} h6 v${up ? -26 : 26} h6 z"/></g>`;
  } else if (lage === "akku") {
    const h = 80 * Math.min(Math.max(soc, 0), 100) / 100;
    g += `<rect x="${cx - 10}" y="52" width="20" height="8" rx="2" fill="${sc}"/><rect x="${cx - 26}" y="60" width="52" height="92" rx="8" fill="none" stroke="${sc}" stroke-width="3"/>`
      + `<rect x="${cx - 20}" y="${146 - h}" width="40" height="${h}" rx="4" fill="${sc}" opacity="0.35"/>`
      + (akku > 100 ? `<path class="vp" d="M${cx + 4},72 L${cx - 10},108 L${cx + 1},108 L${cx - 4},138 L${cx + 12},98 L${cx + 1},98 Z" fill="${sc}"/>`
        : `<g class="vp" fill="${sc}"><path d="M${cx + 44},130 l-9,-14 h6 v-26 h6 v26 h6 z"/></g>`);
  } else {
    g += `<g fill="none" stroke="${sc}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path d="M${cx - 34},98 L${cx},66 L${cx + 34},98"/><path d="M${cx - 26},92 V150 H${cx + 26} V92"/><path d="M${cx - 12},122 l8,9 l17,-19" stroke-width="3.5"/></g>`
      + `<g class="vp"><circle cx="${cx + 30}" cy="52" r="8" fill="#facc15"/><path d="M${cx + 30},38 v-5 M${cx + 44},52 h5 M${cx + 40},42 l4,-4 M${cx + 20},42 l-4,-4 M${cx + 40},62 l4,4" stroke="#facc15" stroke-width="2.5" stroke-linecap="round"/></g>`;
  }
  g += `<text x="${cx}" y="182" font-size="13" fill="#a1a1aa" text-anchor="middle">${cap}</text>`;
  return `<svg viewBox="0 0 460 210" style="width:100%;display:block;margin-top:10px" font-family="-apple-system,Helvetica,Arial,sans-serif">${g}</svg>`;
}

// ---------- Wasser-Grafiken (29.09.2026, wie Dashboard) ----------
function zeigeWasserGrafik(d) {
  if (!$("wheute")) return;   // ersetzt durch das Wasser-Fenster (03.10.2026)
  const s = d.s || {}, j = new Date().getFullYear();
  const breite = (id) => { const W = Math.max(Math.round($(id).getBoundingClientRect().width) || 1000, 300); return [W, W < 600]; };
  // 1) Zapfungen heute: Balken je Zapfung, Höhe = Liter, rot warm / blau kalt, Tooltip per <title>
  {
    const [W, schmal] = breite("wheute"), H = 200, L = 40, R = W - 10, T = 12, B = H - 26;
    $("wheute").setAttribute("viewBox", `0 0 ${W} ${H}`);
    const t0 = new Date(); t0.setHours(0, 0, 0, 0); const x0 = t0.getTime(), x1 = tagPlus(x0, 1);
    const X = (t) => L + (t - x0) / (x1 - x0) * (R - L);
    const z = (d.zp || []).map((p) => { const m = /^(\d+)\.(\d+)\. (\d+):(\d+)/.exec(p[0] || ""); if (!m) return null;
      return [new Date(j, m[2] - 1, m[1], m[3], m[4]).getTime() + (p[1] || 0) * 3e4, p]; }).filter((e) => e && e[0] >= x0 && e[0] < x1);
    const max = Math.max(20, ...z.map((e) => e[1][2] || 0)), top = Math.ceil(max / 20) * 20, Y = (v) => B - v / top * (B - T);
    let g = "";
    for (let v = 0; v <= top; v += top / 4) g += `<line x1="${L}" x2="${R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#374151" stroke-dasharray="3 4"/><text x="${L - 6}" y="${Y(v) + 4}" fill="#9ca3af" font-size="11" text-anchor="end">${Math.round(v)}</text>`;
    for (let hh = 0; hh <= 24; hh += schmal ? 6 : 2) g += `<text x="${X(x0 + hh * 36e5)}" y="${H - 8}" fill="#9ca3af" font-size="11" text-anchor="${hh === 24 ? "end" : hh === 0 ? "start" : "middle"}">${String(hh).padStart(2, "0")}:00</text>`;
    const jetzt = Date.now(); g += `<line x1="${X(jetzt)}" x2="${X(jetzt)}" y1="${T}" y2="${B}" stroke="#9ca3af" stroke-dasharray="4 4"/>`;
    const bw = schmal ? 4 : 7;
    for (const [t, p] of z) { const col = p[3] ? "#ef4444" : "#3b82f6";
      g += `<rect x="${X(t) - bw / 2}" y="${Y(p[2] || 0)}" width="${bw}" height="${Math.max(B - Y(p[2] || 0), 1.5)}" fill="${col}"><title>${p[0]} · ${p[1]} min · ${p[4] || (p[3] ? "warm" : "kalt")} · ${p[2]} l ${p[3] ? "warm" : "kalt"}${p[5] ? " · max " + p[5] + " l/h" : ""}</title></rect>`; }
    g += `<line x1="${L}" x2="${R}" y1="${B}" y2="${B}" stroke="#6b7280"/><text x="${L - 6}" y="${T - 2}" fill="#9ca3af" font-size="10" text-anchor="end">l</text>`;
    $("wheute").innerHTML = g;
  }
  // 2) Liter pro Tag, 14 Tage: gesamt aus Zählerstand-Differenz, warm/Duschen aus BWWP-Tageswerten, heute live
  {
    const [W, schmal] = breite("wtage"), H = 240, L = 44, R = W - 10, T = 28, B = H - 40;
    $("wtage").setAttribute("viewBox", `0 0 ${W} ${H}`);
    const key = (dt) => dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
    const wd = d.wd || [], stand = {}; for (const [k, v] of wd) stand[k] = v;
    const warm = {}, dusch = {}; for (const [k, w, n] of d.bt || []) { warm[k] = w; dusch[k] = n; }
    const heute = key(new Date()); warm[heute] = num(s, "sensor.warmwasser_heute_liter") ?? 0; dusch[heute] = num(s, "sensor.duschen_heute") ?? 0;
    const tage = []; for (let i = 13; i >= 0; i--) { const dt = new Date(); dt.setHours(12, 0, 0, 0); dt.setDate(dt.getDate() - i); tage.push(dt); }
    const vals = tage.map((dt) => { const k = key(dt), vk = new Date(dt); vk.setDate(vk.getDate() - 1); const kv = key(vk);
      let v1 = stand[k]; if (k === heute) v1 = num(s, "sensor.syr_connect_245124253_getvol") ?? v1;
      const ges = v1 !== undefined && stand[kv] !== undefined ? Math.max((v1 - stand[kv]) * 1000, 0) : null;
      const w = ges === null || warm[k] === undefined ? null : Math.min(warm[k], ges);
      return { dt, k, ges, w, n: dusch[k] }; });
    const max = Math.max(100, ...vals.map((v) => v.ges || 0)), top = Math.ceil(max / 200) * 200, Y = (v) => B - v / top * (B - T);
    const sw = (R - L) / 14, bw = sw * 0.6;
    let g = "";
    for (let v = 0; v <= top; v += top / 4) g += `<line x1="${L}" x2="${R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#374151" stroke-dasharray="3 4"/><text x="${L - 6}" y="${Y(v) + 4}" fill="#9ca3af" font-size="11" text-anchor="end">${Math.round(v)}</text>`;
    vals.forEach((v, i) => {
      const x = L + i * sw + (sw - bw) / 2, cx = x + bw / 2;
      if (v.ges !== null) {
        const tip = `<title>${v.dt.getDate()}.${v.dt.getMonth() + 1}.: ${Math.round(v.ges)} l${v.w !== null ? " (warm " + Math.round(v.w) + " l)" : ""}${v.n ? " · " + v.n + " Duschen" : ""}</title>`;
        if (v.w === null) g += `<rect x="${x}" y="${Y(v.ges)}" width="${bw}" height="${B - Y(v.ges)}" rx="3" fill="#6b7280">${tip}</rect>`;
        else g += `<rect x="${x}" y="${Y(v.w)}" width="${bw}" height="${B - Y(v.w)}" fill="#ef4444">${tip}</rect><rect x="${x}" y="${Y(v.ges)}" width="${bw}" height="${Y(v.w) - Y(v.ges)}" fill="#3b82f6">${tip}</rect>`;
        if (!schmal || i % 2 === 0 || i === 13) g += `<text x="${cx}" y="${Y(v.ges) - 6}" fill="#e5e7eb" font-size="${schmal ? 10 : 12}" font-weight="700" text-anchor="middle">${Math.round(v.ges)}</text>`;
      }
      if (!schmal || i % 2 === 1) g += `<text x="${cx}" y="${B + 16}" fill="#9ca3af" font-size="11" text-anchor="middle">${v.dt.getDate()}.${v.dt.getMonth() + 1}.</text>`;
      if (v.n) g += `<text x="${cx}" y="${B + 32}" fill="#e5e7eb" font-size="11" text-anchor="middle">🚿${v.n}</text>`;
    });
    g += `<line x1="${L}" x2="${R}" y1="${B}" y2="${B}" stroke="#6b7280"/><text x="${L - 6}" y="${T - 10}" fill="#9ca3af" font-size="10" text-anchor="end">l</text>`;
    $("wtage").innerHTML = g;
  }
}

// ---------- Fenster-Grafiken (03.10.2026, wie Dashboard /local/vgs_fenster.js) ----------
// Fenster über die geladenen Tage (Standard 5 Tage, Handy 2), im Feld ziehen = blättern, Leiste mit Griffen = zoomen,
// Doppeltippen = Standard; Dämmerung + Sonnenband, Mitternacht + Tageskopf (Datum + Wert), Tooltip über kreuz({html}).
// Konfiguration je SVG in FW[id] = {zurueck, vor, std, stdSchmal, hoehe, links, rechts, daten(), kopf(), leiste(), tip()}.
const FW = {};
const fwKey = (t) => { const d = new Date(t); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const fwNice = (m, n) => { const roh = Math.max(m, 1e-9) / n, p = Math.pow(10, Math.floor(Math.log10(roh))), f = roh / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p * n; };
function fensterZeichnen(id) {
  const c = FW[id], svgEl = $(id); if (!c || !svgEl) return;
  const W = Math.max(Math.round(svgEl.getBoundingClientRect().width) || 1000, 300), schmal = W < 600;
  const t0 = new Date(); t0.setHours(0, 0, 0, 0); const h0 = t0.getTime(), lo = tagPlus(h0, -c.zurueck), hi = tagPlus(h0, c.vor + 1);
  const sd = schmal ? c.stdSchmal : c.std, std = [h0 + sd[0] * 864e5, h0 + sd[1] * 864e5];
  let [x0, x1] = c.win && !c.win.std ? [c.win.von, c.win.bis] : std;
  const w = Math.min(Math.max(x1 - x0, 6 * 36e5), hi - lo); x1 = x0 + w; if (x0 < lo) { x0 = lo; x1 = lo + w; } if (x1 > hi) { x1 = hi; x0 = hi - w; }
  c.x0 = x0; c.x1 = x1; c.lo = lo; c.hi = hi;
  const H = c.hoehe, T = 80, B = H - 26, L = 44, R = W - 44;
  svgEl.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const X = (t) => L + (t - x0) / (x1 - x0) * (R - L), jetzt = Date.now();
  const hm = (t) => new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const mL = fwNice(c.links.max() * 1.05, 4), mR = fwNice(c.rechts.max() * 1.05, 4);
  const YL = (v) => B - Math.max(v, 0) / mL * (B - T), YR = (v) => B - Math.max(v, 0) / mR * (B - T);
  let svg = zlHimmel(id, x0, x1, L, R, T + 10, B, X, hm);   // Hintergrund ab T, Sonnenband T−16 … T
  for (let i = 0; i <= 4; i++) { const y = B - i / 4 * (B - T);
    svg += `<line x1="${L}" x2="${R}" y1="${y}" y2="${y}" stroke="#e5e7eb" stroke-opacity="0.12" stroke-dasharray="3 4"/>`
      + `<text x="${L - 6}" y="${y + 4}" fill="#9ca3af" font-size="11" text-anchor="end">${zahl(mL * i / 4, c.links.dec || 0)}</text>`
      + `<text x="${R + 6}" y="${y + 4}" fill="#9ca3af" font-size="11">${zahl(mR * i / 4, c.rechts.dec || 0)}</text>`; }
  svg += `<text x="${L - 6}" y="${T - 14}" fill="#9ca3af" font-size="10" text-anchor="end">${c.links.e}</text><text x="${R + 4}" y="${T - 14}" fill="#9ca3af" font-size="10">${c.rechts.e}</text>`;
  // Mitternacht hinter den Daten, Daten im Plotbereich beschnitten
  const mn = new Date(x0); mn.setHours(24, 0, 0, 0);
  for (let v = mn.getTime(); v < x1; v = tagPlus(v, 1)) svg += `<line x1="${X(v)}" x2="${X(v)}" y1="${T - 64}" y2="${B}" stroke="#e5e7eb" stroke-width="1.2" opacity="0.7"/>`;
  if (jetzt > x0 && jetzt < x1) svg += `<line x1="${X(jetzt)}" x2="${X(jetzt)}" y1="${T}" y2="${B}" stroke="#9ca3af" stroke-dasharray="4 4"/>`;
  svg += `<defs><clipPath id="${id}_clip"><rect x="${L}" y="${T - 12}" width="${R - L}" height="${B - T + 12}"/></clipPath></defs>`;
  svg += `<g clip-path="url(#${id}_clip)">${c.daten({ X, YL, YR, x0, x1, T, B, schmal })}</g>` + (c.oben ? c.oben({ X, YL, YR, x0, x1, T, B, schmal, L, R }) : "");
  // Stunden unten, Datum + Kopf oben je Tag
  const pxh = (R - L) / Math.max((x1 - x0) / 36e5, 0.1), sh = [1, 2, 3, 6, 12, 24].find((h) => h * pxh >= (schmal ? 50 : 45)) || 24;
  const st = new Date(x0); st.setMinutes(0, 0, 0); st.setHours(Math.ceil(st.getHours() / sh) * sh);
  for (let v = st.getTime(); v <= x1; v += sh * 36e5) { const h = new Date(v).getHours(); if (sh >= 24 || h === 0) continue;
    svg += `<text x="${X(v)}" y="${B + 16}" fill="#9ca3af" font-size="11" text-anchor="middle">${String(h).padStart(2, "0")}:00</text>`; }
  const WT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  for (let a0 = tagPlus(mn.getTime(), -1); a0 < x1; a0 = tagPlus(a0, 1)) { const a = Math.max(a0, x0), b = Math.min(tagPlus(a0, 1), x1), bw = X(b) - X(a);
    if (bw < 46) continue; const dt = new Date(a0 + 432e5), xm = (X(a) + X(b)) / 2, heute = a0 === h0;
    svg += `<text x="${xm}" y="${T - 52}" fill="${heute ? "#fff" : "#e5e7eb"}" font-size="12" font-weight="700" text-anchor="middle">${bw >= 90 ? WT[dt.getDay()] + " " : ""}${dt.getDate()}.${dt.getMonth() + 1}.</text>`;
    const k = c.kopf(a0, bw); if (k) svg += `<text x="${xm}" y="${T - 37}" fill="#9ca3af" font-size="11" text-anchor="middle">${k}</text>`;
    if (bw >= 70) svg += `<text x="${X(tagPlus(a0, 1) > x1 ? x1 : tagPlus(a0, 1)) - (tagPlus(a0, 1) > x1 ? 2 : 0)}" y="${B + 16}" fill="#9ca3af" font-size="11" text-anchor="${tagPlus(a0, 1) > x1 ? "end" : "middle"}"></text>`; }
  svgEl.innerHTML = svg;
  kreuz(svgEl, { L, R, T: T - 10, B, x0, x1, html: (t) => c.tip(t, { x0, x1 }) });
  // Leiste
  let u = $(id + "_ueb");
  if (!u) { u = document.createElementNS("http://www.w3.org/2000/svg", "svg"); u.id = id + "_ueb"; u.setAttribute("class", "zeitleiste zl-ueb"); svgEl.after(u); }
  const tage = []; for (let t = lo; t < hi; t = tagPlus(t, 1)) tage.push(t);
  const st2 = tage.map((t) => c.leiste(t) || []), mx = Math.max(1e-9, ...st2.map((l) => l.reduce((x, e) => x + (e.v > 0 ? e.v : 0), 0)));
  // c.spuren = [[Kürzel, Farbe, Zeile]] (03.12.2026, Nutzer, wie Dashboard vgs_fenster.js v9): Leiste zeigt die Läufe aus zlSeg statt Tagesbalken
  const spurInhalt = (UX, UW, UH) => { const NZ = Math.max(...c.spuren.map((r) => r[2])) + 1, zh = Math.min(9, (UH - 4 - (NZ - 1) * 3) / NZ);
    let g = tage.map((t, i) => { const dt = new Date(t), xm = (UX(t) + UX(tagPlus(t, 1))) / 2;
      return (i ? `<line x1="${UX(t)}" x2="${UX(t)}" y1="2" y2="${UH + 2}" stroke="#3f3f46" stroke-width="1"/>` : "")
        + (UW > 700 || dt.getDate() % 2 === 0 ? `<text x="${xm}" y="${UH + 15}" fill="${t === h0 ? "#e5e7eb" : "#9ca3af"}" font-size="10" text-anchor="middle"${t === h0 ? ' font-weight="700"' : ""}>${UW > 900 ? WT[dt.getDay()] + " " : ""}${dt.getDate()}.</text>` : ""); }).join("");
    for (const [k, farbe, z] of c.spuren) for (const [a, b] of (zlSeg[k] || [])) { if (b < lo || a > hi) continue; const xa = UX(Math.max(a, lo));
      g += `<rect x="${xa}" y="${4 + z * (zh + 3)}" width="${Math.max(UX(Math.min(b, hi)) - xa, 1)}" height="${zh}" rx="1" fill="${farbe}"/>`; }
    return g + (jetzt < hi ? `<line x1="${UX(jetzt)}" x2="${UX(jetzt)}" y1="1" y2="${UH + 3}" stroke="#e5e7eb" stroke-width="1.5"/>` : ""); };
  leiste(u, { lo, hi, a: x0, b: x1, minw: 6 * 36e5, UH: 34,
    inhalt: c.spuren ? spurInhalt : (UX, UW, UH) => tage.map((t, i) => { const x = UX(t) + 1.5, bw = Math.max(UX(tagPlus(t, 1)) - UX(t) - 3, 1), dt = new Date(t); let sum = 0, g = "";
      for (const e of st2[i]) { if (!(e.v > 0)) continue; const hh = (UH - 4) * e.v / mx; g += `<rect x="${x}" y="${UH + 1 - (sum + hh)}" width="${bw}" height="${Math.max(hh, 0.5)}" fill="${e.farbe}"/>`; sum += hh; }
      if (UW > 700 || dt.getDate() % 2 === 0) g += `<text x="${x + bw / 2}" y="${UH + 15}" fill="${t === h0 ? "#e5e7eb" : "#9ca3af"}" font-size="10" text-anchor="middle"${t === h0 ? ' font-weight="700"' : ""}>${UW > 900 ? WT[dt.getDay()] + " " : ""}${dt.getDate()}.</text>`;
      return g; }).join("") + (jetzt < hi ? `<line x1="${UX(jetzt)}" x2="${UX(jetzt)}" y1="1" y2="${UH + 3}" stroke="#e5e7eb" stroke-width="1.5"/>` : ""),
    setze: (a, b) => { c.win = { std: false, von: a, bis: b }; fensterZeichnen(id); },
    std: () => { c.win = { std: true }; fensterZeichnen(id); } });
  fwTorte(id);
  // Ziehen im Feld = verschieben (einmal anmelden)
  if (!svgEl.__fw) { svgEl.__fw = true; svgEl.style.touchAction = "pan-y"; svgEl.style.cursor = "grab"; let dr = null;
    svgEl.addEventListener("pointerdown", (ev) => { dr = { x: ev.clientX, a: FW[id].x0, b: FW[id].x1, moved: false }; });
    svgEl.addEventListener("pointermove", (ev) => { if (!dr) return; const dx = ev.clientX - dr.x; if (Math.abs(dx) > 5) dr.moved = true; if (!dr.moved) return;
      const r = svgEl.getBoundingClientRect(), vb = svgEl.viewBox.baseVal.width || r.width, pw = r.width * (vb - 88) / vb, dt = -dx / pw * (dr.b - dr.a);
      FW[id].win = { std: false, von: dr.a + dt, bis: dr.b + dt }; tipWeg();
      if (!svgEl.__raf) svgEl.__raf = requestAnimationFrame(() => { svgEl.__raf = null; fensterZeichnen(id); }); });
    const aus = () => { dr = null; }; svgEl.addEventListener("pointerup", aus); svgEl.addEventListener("pointercancel", aus); svgEl.addEventListener("pointerleave", aus);
    doppel(svgEl, () => { FW[id].win = { std: true }; fensterZeichnen(id); }); }
}
const fwKreis = (cx, cy, txt, torte) => `${torte !== undefined ? (torte === null ? `<circle cx="${cx}" cy="${cy}" r="7" fill="#6b7280"/>` : kreis(cx, cy, 7, torte)) : `<circle cx="${cx}" cy="${cy}" r="7" fill="#1c1c1c"/>`}`
  + `<circle cx="${cx}" cy="${cy}" r="7.5" fill="none" stroke="#e5e7eb" stroke-width="2"/>`
  + `<rect x="${cx - txt.length * 3.4 - 5}" y="${cy - 30}" width="${txt.length * 6.8 + 10}" height="18" rx="3" fill="#27272a" stroke="#9ca3af"/>`
  + `<text x="${cx}" y="${cy - 17}" fill="#f3f4f6" font-size="11" font-weight="700" text-anchor="middle">${txt}</text>`;
const fwBox = (s) => `<div style="line-height:1.55">${s}</div>`;

// ---------- Torte unter den Fenster-Grafiken (03.10.2026, wie Dashboard) ----------
// FW[id].torte = {start, einheit, dec, ringnamen, rechne(von, bis, modus) → {ringe: [[{n, v, f}]…], hinweis}}
// Knöpfe Fenster (= sichtbarer Bereich) · 7 Tage · 30 Tage · 365 Tage · Alles; Langzeitwerte aus verlauf.json „tl“.
const FW_TK = [["fenster", "Fenster"], ["woche", "7 Tage"], ["monat", "30 Tage"], ["jahr", "365 Tage"], ["alles", "Alles"]];   // 04.10.2026: rollierend → „x Tage“
let TL = {};   // Datum → {Kürzel: Wert} aus der Langzeitstatistik
// Spalten von „tl“ (SQL „Tageswerte lang“, 03.10.2026): [Datum, …] in dieser Reihenfolge; Liter bzw. kWh
const TL_K = ["a_dusche", "a_badewanne", "a_abspuelen", "a_warm_kurz", "a_wc", "a_kalt", "a_waschmaschine", "a_spuelmaschine", "vol",
  "cmi_wp", "keller_bwwp_shelly_energie", "klima_betrieb_heute", "wp_strom_gratis_heute", "bwwp_strom_gratis_heute",
  "haus", "netz", "einsp", "akku_ent", "akku_lad", "g_waschmaschine", "g_trockner", "g_spulmaschine", "g_kuhlschrank", "g_kuhlschrank_garage",
  "g_entfeuchter", "g_nerdaxe", "g_iceriver", "g_tv_sony",
  "h_pv", "h_akku", "h_netz", "ak_pv", "ak_netz", "g_kochen", "llwp_sch", "llwp_sch_netz",
  "w_heiz", "w_ww", "w_hk", "dk_el", "pv_gost", "pv_dost", "pv_soben", "pv_sunten", "pv_dwest", "pv_gwest", "pv_bkw", "t_aussen", "t_vl", "t_vl_soll"];   // 03.12.2026: Wärme/Daikin/PV je Fläche/Temperatur-Tagesmittel für die neuen Kacheln (Website_Kueche.md)   // 06.11.2026: LLWP-Schätzung gesamt/Netz (llwp_herkunft.yaml) für die PV/Netz-Aufteilung   // 14.10.2026: g_kochen = Kochen/Backen (Schätzung)   // 04.10.2026: haus_herkunft.yaml (Haus aus PV/Akku/Netz, Akku aus PV/Netz), ab 24.09.
function tlSetzen(v) { TL = {}; for (const r of (v && v.tl) || []) { if (!Array.isArray(r)) continue; const x = TL[r[0]] = {}; TL_K.forEach((k, i) => { if (r[i + 1] != null) x[k] = r[i + 1]; }); } }
const fwBogen = (cx, cy, r0, r1, a0, a1) => { if (a1 - a0 >= 2 * Math.PI - 1e-6) a1 = a0 + 2 * Math.PI - 1e-4;
  const p = (r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)], g = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = p(r1, a0), [x1, y1] = p(r1, a1), [x2, y2] = p(r0, a1), [x3, y3] = p(r0, a0);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r1} ${r1} 0 ${g} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}A${r0} ${r0} 0 ${g} 0 ${x3.toFixed(2)} ${y3.toFixed(2)}Z`; };
function fwTorte(id, cc) {
  const c = cc || FW[id], svgEl = $(id); if (!c || !c.torte || !svgEl) return;
  let box = $(id + "_torte");
  if (!box) { box = document.createElement("div"); box.id = id + "_torte"; box.className = "fw-torte";
    box.innerHTML = `<div class="fw-knoepfe">${FW_TK.map(([m, n]) => `<button data-m="${m}">${n}</button>`).join("")}<span class="fw-zeit"></span><button class="fw-det"></button></div>`
      + `<svg class="fw-tsvg" viewBox="0 0 200 200"></svg><div class="fw-liste"></div>`;
    ($(id + "_ueb") || svgEl).after(box);
    box.querySelectorAll("button[data-m]").forEach((b) => b.addEventListener("click", () => { c.tModus = b.dataset.m; fwTorte(id, cc); }));
    try { c.tOffen = localStorage.getItem("torte_" + id) === "1"; } catch (e) {}
    const um = () => { c.tOffen = !c.tOffen; try { localStorage.setItem("torte_" + id, c.tOffen ? "1" : "0"); } catch (e) {} fwTorte(id, cc); };
    box.querySelector(".fw-det").addEventListener("click", um); box.querySelector(".fw-tsvg").addEventListener("click", um); }
  const m = c.tModus || "alles", jetzt = Date.now(), h0 = new Date(); h0.setHours(0, 0, 0, 0);
  box.querySelectorAll("button[data-m]").forEach((b) => b.classList.toggle("an", b.dataset.m === m));
  const n = { woche: 7, monat: 30, jahr: 365 }[m];
  const [von, bis] = m === "fenster" ? [Math.max(c.x0, c.torte.start), Math.min(c.x1, jetzt)]
    : [n ? Math.max(h0.getTime() - (n - 1) * 864e5, c.torte.start) : c.torte.start, jetzt];
  const erg = c.torte.rechne(von, bis, m) || {}, e = c.torte.einheit, dec = c.torte.dec || 0;
  // Ring 1 = Gesamtbild, Ring 2 = Detail außen nur aufgeklappt (Klick auf Torte/„Details“, gemerkt je Grafik)
  const alle = (erg.ringe || []).map((r) => r.filter((x) => x.v > 0)), offen = !!c.tOffen;
  const ringe = alle.slice(0, offen ? 2 : 1).filter((r) => r.length), sum = (r) => r.reduce((a, x) => a + x.v, 0);
  const det = box.querySelector(".fw-det"); det.hidden = !(alle.length > 1 && alle[1].length);
  det.textContent = offen ? "Details ▴" : "Details: " + ((c.torte.ringnamen || [])[1] || "") + " ▾";
  const R = ringe.length > 1 ? [[46, 64], [68, 92]] : [[56, 92]];
  let svg = "";
  ringe.forEach((r, i) => { const t = sum(r); let a = 0;
    for (const x of r) { const w = x.v / t * 2 * Math.PI, [r0, r1] = R[i];
      svg += `<path d="${fwBogen(100, 100, r0, r1, a, a + w)}" fill="${x.f}" stroke="#1c1c1c" stroke-width="1.2"><title>${x.n}: ${zahl(x.v, dec)} ${e} (${Math.round(x.v / t * 100)} %)</title></path>`;
      if (x.v / t >= 0.07) { const am = a + w / 2, rm = (r0 + r1) / 2;
        svg += `<text x="${(100 + rm * Math.sin(am)).toFixed(1)}" y="${(100 - rm * Math.cos(am) + 4).toFixed(1)}" fill="#fff" font-size="${i ? 11 : 10}" font-weight="700" text-anchor="middle" pointer-events="none" style="paint-order:stroke" stroke="rgba(0,0,0,.45)" stroke-width="2.5">${Math.round(x.v / t * 100)} %</text>`; }
      a += w; } });
  if (!ringe.length) svg += `<circle cx="100" cy="100" r="74" fill="none" stroke="#3f3f46" stroke-width="36"/>`;
  svg += `<text x="100" y="96" fill="#e5e7eb" font-size="17" font-weight="700" text-anchor="middle">${ringe.length ? zahl(sum(ringe[0]), dec) : "–"}</text><text x="100" y="114" fill="#9ca3af" font-size="11" text-anchor="middle">${e}</text>`;
  box.querySelector(".fw-tsvg").innerHTML = svg;
  box.querySelector(".fw-liste").innerHTML = ringe.map((r, i) => { const t = sum(r);
    return `<div class="fw-rname">${(c.torte.ringnamen || [])[i] || ""}</div>`
      + r.map((x) => `<div class="fw-zeile"><i style="background:${x.f}"></i><span>${x.n}</span><b>${zahl(x.v, dec)} ${e}</b><em>${Math.round(x.v / t * 100)} %</em></div>`).join(""); }).join("")
    + (erg.hinweis ? `<div class="fw-hinweis">${erg.hinweis}</div>` : "");
  const f = (t) => new Date(t).toLocaleDateString("de-DE", { day: "numeric", month: "numeric" }), hm = (t) => new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  box.querySelector(".fw-zeit").textContent = f(von) === f(bis - 1) ? f(von) + (bis - von < 864e5 - 6e4 ? " " + hm(von) + "–" + hm(bis) : "")
    : `${f(von)} – ${f(bis - 1)} (${Math.max(Math.round((bis - von) / 864e5), 1)} Tage)`;
}
// Tage zwischen von und bis (lokale Mitternacht), mit Anteil des Tages im Bereich
function fwTage(von, bis) { const l = [], d = new Date(von), jetzt = Date.now(); d.setHours(0, 0, 0, 0);
  // Anteil bezogen auf den schon vergangenen Teil des Tages (heute stehen in den Tageswerten nur die bisherigen Stunden)
  for (let t = d.getTime(); t < bis; t = tagPlus(t, 1)) { const a = Math.max(t, von), b = Math.min(tagPlus(t, 1), bis), voll = Math.min(tagPlus(t, 1), jetzt) - t;
    if (b > a) l.push([fwKey(t), a, b, Math.min((b - a) / Math.max(voll, 6e4), 1)]); }
  return l; }
const WF_ART = [["Dusche", "Dusche", "#ef4444", 1, "a_dusche"], ["Badewanne?", "Badewanne", "#f97316", 1, "a_badewanne"], ["Abspülen / Becken?", "Abspülen", "#fb7185", 1, "a_abspuelen"],
  ["warm kurz", "warm kurz", "#fca5a5", 1, "a_warm_kurz"], ["WC?", "WC", "#60a5fa", 0, "a_wc"], ["kalt", "kalt sonst", "#2563eb", 0, "a_kalt"],
  ["Waschmaschine", "Waschmaschine", "#a78bfa", 0, "a_waschmaschine"], ["Spülmaschine", "Spülmaschine", "#2dd4bf", 0, "a_spuelmaschine"]];
// 08.10.2026 (Nutzer): Heißwasser ab Speicher je Zapfung – gemeinsam für Torte, Tagesbalken, Tooltip.
// heiß = warm_l aus dem Zapf-Protokoll, sonst Liter × (T_Nutzung − T_kalt) / (T_Speicher − T_kalt); T_Nutzung = Helfer (wwt), T = Median aus dem Protokoll
function wfT() { const evs = (WF && WF.ev) || []; if (WF && WF.__T && WF.__T.ev === evs) return WF.__T;
  const med = (a, d) => { a = a.filter((x) => typeof x === "number" && isFinite(x)).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : d; };
  const wt = (WF && WF.wwt) || [38, 40, 42], Tw = med(evs.map((e) => e.p && e.p.t_ww), 50), Tk = med(evs.map((e) => e.p && e.p.t_kw), 15);
  const T = { ev: evs, wt, Tw, Tk, fa: (a) => { const tn = Math.min(a === "Dusche" ? wt[0] : a === "Badewanne?" ? wt[1] : wt[2], Tw); return Tw - Tk > 5 ? Math.min(Math.max((tn - Tk) / (Tw - Tk), 0), 1) : 1; } };
  if (WF) WF.__T = T; return T; }
function wfHeiss(e) { return e.warm !== true ? 0 : e.p && e.p.warm_l > 0 ? Math.min(e.p.warm_l, e.l) : e.l * wfT().fa(e.art); }
function wfTag(k) { const r = { heiss: 0, misch: 0, kalt: 0, n: 0 };
  for (const e of (WF && WF.ev) || []) { if (e.warm == null || fwKey(e.t) !== k) continue; r.n++; if (e.warm) { const h = wfHeiss(e); r.heiss += h; r.misch += e.l - h; } else r.kalt += e.l; }
  return r.n ? r : null; }
function wfTagText(x, h) { const ges = x.ges || 0, r = Math.round;
  return `<br><span style="color:#ef4444">●</span> heiß ${r(h.heiss)} l (${ges ? r(h.heiss / ges * 100) : 0} %) · <span style="color:#93c5fd">●</span> zugemischt ${r(h.misch)} l · <span style="color:#2563eb">●</span> kalt ${r(Math.max(ges - h.heiss - h.misch, 0))} l`; }
// 08.10.2026 (Nutzer): am SYR vorbei – Garten (Gießplan, garten.yaml) + Küche kalt (Annahme) je Tag, verlauf.json „ga“ (t = abgeschlossene Tage, g/k = heute live)
function wfGK(k) { const ga = WF && WF.ga; if (!ga) return null; if (k === fwKey(Date.now())) return { g: ga.g || 0, k: ga.k || 0, s: ga.s || 0 };   // 09.10.2026: + Spülmaschine (geschätzt, am SYR vorbei)
  const x = (ga.t || {})[k], sp = (ga.st || {})[k] || 0; return x ? { g: x[0] || 0, k: x[1] || 0, s: sp } : sp ? { g: 0, k: 0, s: sp } : null; }
function wfTorteRechne(von, bis) {
  // Einzel-Zapfungen, soweit vorhanden (genau); davor Tageswerte der Langzeitstatistik (ganze Tage), Rest = ohne Aufteilung
  // 08.10.2026 (Nutzer): innen echtes Heißwasser ab Speicher (wie Dashboard): heiß = warm_l aus dem Protokoll, sonst Liter × (T_Nutzung − T_kalt) / (T_Speicher − T_kalt)
  const ab = WF && WF.kum.length ? WF.kum[0][0] : bis, art = {}, ring = { heiss: 0, misch: 0, kalt: 0, unb: 0 }; let ohne = 0;
  const evs = (WF && WF.ev) || [], { wt, Tw, fa } = wfT();
  for (const e of evs) { if (e.t < Math.max(von, ab) || e.t >= bis) continue; const a = WF_ART.find((x) => x[0] === e.art);
    if (a) art[a[1]] = (art[a[1]] || 0) + e.l; else ohne += e.l;
    if (e.warm === true) { const h = wfHeiss(e); ring.heiss += h; ring.misch += e.l - h; }
    else ring[e.warm === false ? "kalt" : "unb"] += e.l; }
  for (const [k, a, b, anteil] of fwTage(von, Math.min(ab, bis))) { const x = TL[k]; if (!x) continue;
    let s = 0; for (const q of WF_ART) { const v = (x[q[4]] || 0) * anteil; art[q[1]] = (art[q[1]] || 0) + v; if (q[3]) { const h = v * fa(q[0]); ring.heiss += h; ring.misch += v - h; } else ring.kalt += v; s += v; }
    const rest = Math.max((x.vol || 0) * anteil - s, 0); ohne += rest; ring.unb += rest; }
  for (const [k, , , anteil] of fwTage(von, bis)) { const x = wfGK(k); if (!x) continue;   // Garten + Küche kalt → kalt direkt
    art["Garten"] = (art["Garten"] || 0) + x.g * anteil; art["Küche kalt (Annahme)"] = (art["Küche kalt (Annahme)"] || 0) + x.k * anteil; art["Spülmaschine (geschätzt)"] = (art["Spülmaschine (geschätzt)"] || 0) + (x.s || 0) * anteil; ring.kalt += (x.g + x.k + (x.s || 0)) * anteil; }
  const gp = (WF && WF.ga && WF.ga.p) || [5.4, 10.5, 20], dz = (x) => String(x).replace(".", ",");
  const rd = (r) => r.map((x) => ({ ...x, v: Math.round(x.v) }));
  return { ringe: [rd([{ n: "heiß (Speicher)", v: ring.heiss, f: "#ef4444" }, { n: "kalt zugemischt", v: ring.misch, f: "#93c5fd" }, { n: "kalt direkt", v: ring.kalt, f: "#2563eb" }, { n: "ohne Aufteilung", v: ring.unb, f: "#6b7280" }]),
    rd(WF_ART.map((a) => ({ n: a[1], v: art[a[1]] || 0, f: a[2] })).concat([{ n: "Garten", v: art["Garten"] || 0, f: "#22c55e" }, { n: "Küche kalt (Annahme)", v: art["Küche kalt (Annahme)"] || 0, f: "#0ea5e9" }, { n: "Spülmaschine (geschätzt)", v: art["Spülmaschine (geschätzt)"] || 0, f: "#a78bfa" }]).sort((x, y) => y.v - x.v).concat([{ n: "ohne Aufteilung", v: ohne, f: "#6b7280" }]))],
    hinweis: "heiß = ab Speicher (~" + Math.round(Tw) + " °C); zugemischt = Kaltwasser in Dusche/Wanne/Becken (Annahme " + wt.join("/") + " °C)" + (ohne >= 1 ? " · grau = ohne Zuordnung (Warm-Erkennung ab 25.09.2026)" : "")
      + " · Garten = Eve-Laufzeit × l/min, vor 08.10. Gießplan (vorne " + dz(gp[0]) + " / hinten " + dz(gp[1]) + " l/min), Küche kalt = Annahme " + dz(gp[2]) + " l/Tag, Spülmaschine = " + dz(gp[3] ?? 9) + " l je Spülgang (Miele am Küchen-Kaltwasser) – alle am SYR vorbei" };
}
function wpTorteRechne(von, bis) {
  // je Tag: ganze Tage aus den Tageswerten (WPF.tage, davor Langzeitstatistik), angeschnittene Tage anteilig nach der Leistungskurve
  // 06.11.2026 (Nutzer: „grau ganz raus“): nur Teile mit PV/Netz-Aufteilung; LLWP-Anteil = Verhältnis der Schätzung (llwp_sch/_netz) auf die Cloud-kWh
  let wp = 0, bw = 0, ll = 0, gr = 0, llg = 0;
  const integ = (n, a, b) => { let s = 0; for (const [t, p] of (WPF && WPF.kw[n]) || []) { const x = Math.max(t, a), y = Math.min(t + 9e5, b); if (y > x) s += p * (y - x) / 36e5; } return s; };
  for (const [k, a, b, anteil] of fwTage(von, bis)) {
    const tg = (WPF && WPF.tage[k]) || null, x = TL[k] || {};
    const d = tg ? { wp: tg.wp || 0, bw: tg.bw || 0, ll: tg.ll || 0, gwp: tg.gwp, gbw: tg.gbw }
      : { wp: x.cmi_wp || 0, bw: x.keller_bwwp_shelly_energie || 0, ll: x.klima_betrieb_heute || 0, gwp: x.wp_strom_gratis_heute ?? null, gbw: x.bwwp_strom_gratis_heute ?? null };
    let f = { wp: 1, bw: 1, ll: 1 };
    if (anteil < 0.999) { const t0 = new Date(a); t0.setHours(0, 0, 0, 0); const ganz = t0.getTime() + 864e5;
      for (const n of ["wp", "bw", "ll"]) { const g = integ(n, t0.getTime(), Math.min(ganz, Date.now())), s = integ(n, a, b); f[n] = g > 0.01 ? s / g : anteil; } }
    if (d.gwp != null || d.gbw != null) { wp += d.wp * f.wp; bw += d.bw * f.bw; gr += Math.min((d.gwp || 0) * f.wp + (d.gbw || 0) * f.bw, d.wp * f.wp + d.bw * f.bw); }
    const sch = x.llwp_sch || 0; if (sch > 0.01) { const v = d.ll * f.ll; ll += v; llg += v * Math.max(1 - (x.llwp_sch_netz || 0) / sch, 0); } }
  const rd = (v) => Math.round(v * 10) / 10;
  return { ringe: [[{ n: "PV/Akku", v: rd(gr + llg), f: "#22c55e" }, { n: "Netz", v: rd(Math.max(wp + bw - gr, 0) + ll - llg), f: "#ef4444" }],
    [{ n: "WP", v: rd(wp), f: "#3b82f6" }, { n: "BWWP", v: rd(bw), f: "#f87171" }, { n: "LLWP (Daikin)", v: rd(ll), f: "#facc15" }]],
    hinweis: "" };
}


// Torten an Grafiken mit eigener Fensterlogik (03.10.2026): Stromherkunft (#herkunft) und Haushaltsgeräte (#zeitleiste2)
const FW_FREMD = {};
function fwTorteFremd(id, torte, x0, x1) { const c = FW_FREMD[id] = FW_FREMD[id] || { torte }; c.x0 = x0; c.x1 = x1; fwTorte(id, c); }
const rd1 = (v) => Math.round(v * 10) / 10;
const HK_TORTE = { start: new Date(2026, 8, 22).getTime(), einheit: "kWh", dec: 1, ringnamen: ["Haus bezieht", "PV-Strom geht"],
  rechne: (von, bis, m) => { let pv = 0, akku = 0, netz = 0, lad = 0, einsp = 0, nl = 0;
    if (m === "fenster") for (const r of hkDaten) { const a = Math.max(r[0], von), b = Math.min(r[0] + r[8], bis); if (b <= a) continue; const f = (b - a) / 3.6e9;
      pv += r[1] * f; akku += r[2] * f; netz += r[3] * f; lad += r[4] * f; einsp += r[5] * f; }
    else for (const [k, , , an] of fwTage(von, bis)) { const x = TL[k]; if (!x) continue;
      if (x.h_netz != null) { pv += (x.h_pv || 0) * an; akku += (x.h_akku || 0) * an; netz += x.h_netz * an; lad += (x.ak_pv || 0) * an; nl += (x.ak_netz || 0) * an; einsp += (x.einsp || 0) * an; continue; }
      const h = (x.haus || 0) * an, n = (x.netz || 0) * an, ak = Math.min((x.akku_ent || 0) * an, Math.max(h - n, 0));   // vor 24.09.2026: alte Näherung
      netz += n; akku += ak; pv += Math.max(h - n - ak, 0); lad += (x.akku_lad || 0) * an; einsp += (x.einsp || 0) * an; }
    return { ringe: [[{ n: "PV direkt", v: rd1(pv), f: "#facc15" }, { n: "Akku", v: rd1(akku), f: "#3b82f6" }, { n: "Netz", v: rd1(netz), f: "#f97316" }],
      [{ n: "ins Haus", v: rd1(pv), f: "#facc15" }, { n: "in den Akku", v: rd1(lad), f: "#93c5fd" }, { n: "Einspeisung", v: rd1(einsp), f: "#22c55e" }]],
      hinweis: "Akku = was im Haus ankommt (nach Wandlerverlust)" + (nl >= 0.05 ? ` · zusätzlich Netz → Akku ${rd1(nl).toFixed(1).replace(".", ",")} kWh (Nachladen an der Reserve)` : "") }; } };
const GER_TORTE = { start: new Date(2026, 8, 22).getTime(), einheit: "kWh", dec: 1, ringnamen: ["Gruppen", "je Gerät"],
  rechne: (von, bis) => {
    const G = [["Waschmaschine", "g_waschmaschine", "Wäsche", "#06b6d4"], ["Trockner", "g_trockner", "Wäsche", "#a855f7"], ["Spülmaschine", "g_spulmaschine", "Küche & Kühlen", "#22c55e"],
      ["Kühlschrank", "g_kuhlschrank", "Küche & Kühlen", "#86efac"], ["Kühlschrank Garage", "g_kuhlschrank_garage", "Küche & Kühlen", "#4ade80"], ["Entfeuchter", "g_entfeuchter", "Entfeuchter", "#f59e0b"],
      ["Nerdaxe", "g_nerdaxe", "Miner", "#f472b6"], ["Iceriver", "g_iceriver", "Miner", "#db2777"], ["TV", "g_tv_sony", "TV", "#94a3b8"],
      ["Kochen/Backen", "g_kochen", "Küche & Kühlen", "#ef4444"]];
    const FG = { "Wäsche": "#06b6d4", "Küche & Kühlen": "#22c55e", "Entfeuchter": "#f59e0b", "Miner": "#ec4899", "TV": "#94a3b8" }, je = {}, gr = {};
    for (const [k, , , an] of fwTage(von, bis)) { const x = TL[k]; if (!x) continue; for (const g of G) { const v = (x[g[1]] || 0) * an; je[g[0]] = (je[g[0]] || 0) + v; gr[g[2]] = (gr[g[2]] || 0) + v; } }
    return { ringe: [Object.entries(gr).map(([n, v]) => ({ n, v: rd1(v), f: FG[n] })).sort((a, b) => b.v - a.v),
      G.map((g) => ({ n: g[0], v: rd1(je[g[0]] || 0), f: g[3] })).sort((a, b) => b.v - a.v)],
      hinweis: "Tageswerte (stündlich aktualisiert); im Fenster anteilig nach Zeit" }; } };

// --- Wasser: jede Zapfung (Protokoll; davor aus dem SYR-Zählerverlauf rekonstruiert, Regeln wie zapfungen.yaml) ---
let WF = null;
function wasserFensterDaten(d, v) {
  const s = d.s || {}, jetzt = Date.now(), jahr = new Date().getFullYear(), mn = (t) => { const x = new Date(t); x.setHours(0, 0, 0, 0); return x.getTime(); };
  // Tage: gesamt aus Zählerstand am Tagesende (heute live), warm/Duschen aus BWWP-Tageswerten (heute live)
  const tage = {}, stand = {}; for (const [k, vv] of d.wd || []) stand[k] = vv;
  for (let t = tagPlus(mn(jetzt), -14); t <= mn(jetzt); t = tagPlus(t, 1)) { const k = fwKey(t), kv = fwKey(t - 864e5 + 36e5 * 2 - 36e5 * 2);
    const vk = fwKey(mn(t) - 1); let v1 = stand[k]; if (k === fwKey(jetzt)) v1 = num(s, "sensor.syr_connect_245124253_getvol") ?? v1;
    if (v1 !== undefined && stand[vk] !== undefined) tage[k] = { ges: Math.max(Math.round((v1 - stand[vk]) * 1000), 0) }; }
  for (const [k, wl, n] of d.bt || []) if (tage[k]) { tage[k].warm = wl; tage[k].dusch = n; }
  const hk = fwKey(jetzt); tage[hk] = { ges: Math.round(num(s, "sensor.wasser_heute_liter") ?? (tage[hk] || {}).ges ?? 0),
    warm: Math.round(num(s, "sensor.warmwasser_heute_liter") ?? 0), dusch: num(s, "sensor.duschen_heute") ?? 0 };
  // Protokoll
  const ev = [];
  // Binärsensoren → An-Phasen
  const ph = {}; for (const c of ["w", "m", "s"]) ph[c] = { ab: Infinity, an: [] };
  const bn = ((v && v.wv && v.wv.bn) || []).slice().sort((a, b) => a[1] - b[1]), offen = {};
  for (const [c, t, o] of bn) { const p = ph[c]; if (!p) continue; const ms = t * 1000; if (p.ab === Infinity) p.ab = ms;
    if (o && offen[c] == null) offen[c] = ms; else if (!o && offen[c] != null) { p.an.push([offen[c], ms]); offen[c] = null; } }
  for (const c in offen) if (offen[c] != null) ph[c].an.push([offen[c], jetzt]);
  const an = (p, a, b) => p.an.some(([x, y]) => x < b && y > a);
  // Warm-Regel (03.10.2026, wie zapfungen.yaml): warm nur mit Anstieg T.Warmwasser ≥ 0,5 K; Maschine läuft, nicht warm,
  // ≤ 25 l Waschmaschine → Maschine (3 min Toleranz; Spülmaschine seit 09.10.2026 nicht mehr – hängt am Küchen-Kaltwasser, am SYR vorbei); gilt auch für ältere Protokolleinträge ohne dww
  const T = []; if (v && v.wv && v.wv.ts) { let [t, x] = v.wv.ts; T.push([t * 1000, x / 10]); for (const [dt, dx] of v.wv.tw || []) { t += dt; x += dx; T.push([t * 1000, x / 10]); } }
  const anstieg = (a, b) => { let t0 = null, mx = null; for (const [t, x] of T) { if (t <= a) t0 = x; else if (t <= b + 12e4) mx = Math.max(mx ?? x, x); else break; }
    return t0 == null ? null : Math.max((mx ?? t0) - t0, 0); };
  const einordnen = (t0, t1, l, dauer, wBin) => { const b = t1 + 18e4, dw = wBin ? anstieg(t0, t1) : null, wRoh = wBin === null ? null : !!wBin && (dw === null || dw >= 0.5),
      // Nacht-WC (11.10.2026, wie zapfungen.yaml): 0–6 Uhr, warm erkannt, ≤ 12 l, ≤ 10 min = Spülung + Händewaschen → WC (kalt)
      nwc = wRoh === true && new Date(t0).getHours() < 6 && l <= 12 && dauer <= 10, warm = nwc ? false : wRoh;
    const g = t0 >= ph.m.ab && an(ph.m, t0 - 6e4, b) ? "Waschmaschine" : "";
    const art = warm === null ? "" : nwc ? "WC?" : g && !warm && l <= 25 ? g : warm && l >= 100 && l / dauer >= 11 ? "Badewanne?" : warm && l >= 30 && dauer >= 3 ? "Dusche"
      : warm && dauer >= 3 ? "Abspülen / Becken?" : warm ? "warm kurz" : l >= 3 && l <= 12 && dauer <= 3 ? "WC?" : "kalt";
    return { warm, art }; };
  for (const p of (v && v.zp) || d.zp || []) { const m = /^(\d+)\.(\d+)\. (\d+):(\d+)/.exec(p[0] || ""); if (!m) continue;
    const dt = new Date(jahr, m[2] - 1, m[1], m[3], m[4]); if (dt.getTime() > jetzt + 864e5) dt.setFullYear(jahr - 1);
    const a0 = dt.getTime(), a1 = a0 + Math.max((p[1] || 1) - 1, 0) * 6e4, e = p[6] != null ? { warm: !!p[3], art: p[4] } : einordnen(a0, a1, p[2], p[1] || 1, !!p[3]);
    ev.push({ t: a0 + (p[1] || 0) * 3e4, l: p[2], warm: e.warm, art: e.art, p: { start: p[0], dauer_min: p[1], max_lh: p[5], warm_l: p[7], t_ww: p[8], t_kw: p[9] } }); }
  const ab = ev.length ? Math.min(...ev.map((e) => e.t)) - 3e5 : Infinity;
  // Zählerverlauf → Rekonstruktion + Liter seit 0:00
  const pts = []; if (v && v.wv && v.wv.vs) { let [t, l] = v.wv.vs; pts.push([t * 1000, l]); for (const [dt, dl] of v.wv.vd || []) { t += dt; l += dl; pts.push([t * 1000, l]); } }
  const kum = [], ende = []; let basis = null, tag = null, prev = null, akt = null;
  const schliesse = () => { if (!akt || akt.l < 1 || akt.t1 >= ab) { akt = null; return; }
    const l = Math.round(akt.l), dauer = Math.max(Math.round((akt.t1 - akt.t0) / 6e4 + 1), 1), b = akt.t1 + 6e4;
    const { warm, art } = einordnen(akt.t0, akt.t1, l, dauer, akt.t0 >= ph.w.ab ? an(ph.w, akt.t0, b) : null);
    ev.push({ t: (akt.t0 + akt.t1) / 2, l, warm, art, nach: true, p: { dauer_min: dauer } }); akt = null; };
  for (const [t, vl] of pts) { const m = mn(t);
    if (m !== tag) { if (tag !== null && prev) { const w = Math.max(prev[1] - basis, 0); kum.push([m - 1, w], [m - 0.5, null]); ende.push([m - 1, w]); }
      tag = m; basis = prev ? prev[1] : vl; kum.push([m, 0]); }
    kum.push([t, Math.max(vl - basis, 0)]);
    if (prev) { const dv = vl - prev[1];
      if (dv > 0 && dv < 2000) { if (akt && t - akt.t1 <= 15e4) { akt.t1 = t; akt.l += dv; } else { schliesse(); akt = { t0: t - 6e4, t1: t, l: dv }; } }
      else if (akt && t - akt.t1 > 15e4) schliesse(); }
    prev = [t, vl]; }
  schliesse(); if (prev) { const w = Math.max(prev[1] - basis, 0), m0 = mn(jetzt);
    // 21.10.2026: noch keine Zapfung seit 0:00 → Vortag abschließen, Linie bei 0 beginnen
    if (m0 !== tag) { kum.push([m0 - 1, w], [m0 - 0.5, null], [m0, 0], [jetzt, 0]); ende.push([m0 - 1, w], [jetzt, 0]); }
    else { kum.push([jetzt, w]); ende.push([jetzt, w]); } }
  ev.sort((a, b) => a.t - b.t);
  for (const e of ev) { const k = fwKey(e.t), x = tage[k] = tage[k] || { ges: 0 }; x.arten = x.arten || {};
    if (e.art) { const a = x.arten[e.art] = x.arten[e.art] || { n: 0, l: 0 }; a.n++; a.l += e.l; }
    if (e.warm !== null) x.ev_warm = (x.ev_warm || 0) + (e.warm ? e.l : 0); }
  for (const x of Object.values(tage)) if (x.warm == null && x.ev_warm != null) x.warm = Math.min(x.ev_warm, x.ges);
  // 08.10.2026 (Nutzer): Gartenwasser (am SYR vorbei) als grüne Säulen + in Linie/Tageskreis, wie Dashboard.
  // gev: Vortage aus ga.l {d, t, l, was}, heute aus ga.h {t, l, was}; Tage nur mit Tagessumme (ga.t, vor 08.10.) → geschätzt 07:00 + 18:45
  const ga = (v && v.ga) || null, gev = [], hk2 = fwKey(jetzt);
  const gz = (dd, hm) => { const [y, mo, da] = dd.split("-").map(Number), [h, mi] = (hm || "12:00").split(":").map(Number); return new Date(y, mo - 1, da, h, mi).getTime(); };
  if (ga) { for (const x of ga.l || []) gev.push({ t: gz(x.d, x.t), l: x.l, was: x.was });
    for (const x of ga.h || []) gev.push({ t: gz(hk2, x.t), l: x.l, was: x.was });
    const mit = new Set(gev.map((e) => fwKey(e.t)));
    for (const [k, x] of Object.entries(ga.t || {})) { if (mit.has(k) || !(x && x[0] > 0)) continue;
      gev.push({ t: gz(k, "07:00"), l: x[0] / 2, was: "Gießplan morgens", est: true }, { t: gz(k, "18:45"), l: x[0] / 2, was: "Gießplan abends", est: true }); }
    gev.sort((a, b) => a.t - b.t); }
  for (const e of gev) { const x = tage[fwKey(e.t)]; if (x) x.gl = (x.gl || 0) + e.l; }
  let kumG = kum, endeG = ende;
  if (gev.length) { const gOff = (t) => { let sm = 0; const k = fwKey(t); for (const e of gev) if (e.t <= t && fwKey(e.t) === k) sm += e.l; return sm; };
    const syrBei = (t) => { let w = null; for (const [tt, vv] of kum) { if (tt > t) break; w = vv == null || fwKey(tt) !== fwKey(t) ? null : vv; } return w; };
    const zus = []; for (const e of gev) { const w = syrBei(e.t); if (w != null) zus.push([e.t - 1, w], [e.t, w]); }
    kumG = kum.concat(zus).sort((a, b) => a[0] - b[0]).map(([t, w]) => [t, w == null ? null : Math.round(w + gOff(t))]);
    endeG = ende.map(([t, w]) => [t, w == null ? null : Math.round(w + gOff(t))]); }
  return { tage, ev, kum: kumG, ende: endeG, gev, wwt: (v && v.wwt) || [38, 40, 42], ga };
}
const WF_IC = { "Dusche": "🚿", "Badewanne?": "🛁", "Waschmaschine": "🧺", "Spülmaschine": "🍽️", "WC?": "🚽", "Abspülen / Becken?": "🚰" };
function zeigeWasserFenster(d, v) {
  if (!$("wf")) return;
  WF = wasserFensterDaten(d, v);
  const F = (t) => { const x = new Date(t); return x.toLocaleString("de-DE", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }); };
  FW.wf = Object.assign(FW.wf || {}, { zurueck: 13, vor: 0, std: [-4, 1], stdSchmal: [-1, 1], hoehe: 330,
    torte: { start: new Date(2026, 8, 25).getTime(), einheit: "l", dec: 0, ringnamen: ["heiß / kalt", "wer hat es verbraucht"], rechne: wfTorteRechne },
    links: { e: "l", max: () => Math.max(20, ...WF.ev.map((e) => e.l), ...WF.gev.map((e) => e.l)) }, rechts: { e: "l", max: () => Math.max(100, ...WF.kum.map((p) => p[1] || 0)) },
    daten: ({ X, YL, YR, x0, x1, schmal }) => { let g = ""; const bw = schmal ? 3 : 4;
      for (const e of WF.ev) { if (e.t < x0 - 36e5 || e.t > x1 + 36e5) continue; const col = e.warm === true ? "#ef4444" : e.warm === false ? "#3b82f6" : "#9ca3af";
        g += `<rect x="${(X(e.t) - bw / 2).toFixed(1)}" y="${YL(e.l).toFixed(1)}" width="${bw}" height="${Math.max(YL(0) - YL(e.l), 1).toFixed(1)}" fill="${col}"/>`; }
      for (const e of WF.gev) { if (e.t < x0 - 36e5 || e.t > x1 + 36e5) continue;   // Garten (08.10.2026), geschätzte hell
        g += `<rect x="${(X(e.t) - bw / 2).toFixed(1)}" y="${YL(e.l).toFixed(1)}" width="${bw}" height="${Math.max(YL(0) - YL(e.l), 1).toFixed(1)}" fill="${e.est ? "#86efac" : "#22c55e"}"${e.est ? ' fill-opacity="0.55"' : ""}/>`; }
      let p = ""; for (const [t, l] of WF.kum) { if (l == null) { p += " "; continue; } p += (p === "" || p.endsWith(" ") ? "M" : "L") + X(t).toFixed(1) + " " + YR(l).toFixed(1); }
      return g + `<path d="${p.replace(/ M/g, "M").trim()}" fill="none" stroke="#e5e7eb" stroke-opacity="0.6" stroke-width="1.5"/>`; },
    oben: ({ X, YR, x0, x1 }) => WF.ende.filter(([t]) => t >= x0 - 5e3 && t <= x1 + 5e3).map(([t, l]) => { const x = WF.tage[fwKey(t - 1000)] || {};
      return fwKreis(X(t), YR(l), (x.ges ? x.ges + Math.round(x.gl || 0) : l) + " l"); }).join(""),
    kopf: (t, b) => { const x = WF.tage[fwKey(t)]; if (!x || !x.ges) return "";
      const IC = [["Dusche", "🚿"], ["Badewanne?", "🛁"], ["Waschmaschine", "🧺"], ["Spülmaschine", "🍽️"]], ar = x.arten || {};
      let ic = IC.filter(([a]) => ar[a]).map(([a, i]) => i + (ar[a].n > 1 && !/maschine/.test(a) ? ar[a].n : "")).join(" ");
      if (!ar["Dusche"] && x.dusch) ic = "🚿" + (x.dusch > 1 ? x.dusch : "") + (ic ? " " + ic : "");
      const gk = wfGK(fwKey(t)); if (gk && gk.g >= 1) ic += (ic ? " " : "") + "🌱";
      const ges = x.ges + Math.round(x.gl || 0);   // inkl. Garten (08.10.2026)
      return b >= 90 ? `${ges} l${ic ? " · " + ic : ""}` : `${ges} l`; },
    leiste: (t) => { const x = WF.tage[fwKey(t)]; if (!x) return []; const h = wfTag(fwKey(t));
      const gk = wfGK(fwKey(t)) || { g: 0, k: 0 }, z = [{ v: gk.k, farbe: "#0ea5e9" }, { v: gk.s || 0, farbe: "#a78bfa" }, { v: gk.g, farbe: "#22c55e" }];   // Küche kalt, Garten (08.10.2026)
      if (h) return [{ v: h.heiss, farbe: "#ef4444" }, { v: h.misch, farbe: "#93c5fd" }, { v: Math.max(x.ges - h.heiss - h.misch, 0), farbe: "#2563eb" }].concat(z);
      return (x.warm != null ? [{ v: Math.min(x.warm, x.ges), farbe: "#ef4444" }, { v: Math.max(x.ges - x.warm, 0), farbe: "#3b82f6" }] : [{ v: x.ges, farbe: "#6b7280" }]).concat(z); },
    tip: (t, { x0, x1 }) => { const tol = (x1 - x0) * 0.012, e0 = WF.ende.find(([te]) => Math.abs(te - t) < tol);
      if (e0) { const k = fwKey(e0[0] - 1000), x = WF.tage[k] || {}, ges = x.ges || 0, heute = k === fwKey(Date.now());
        const gl = Math.round(x.gl || 0);
        let s = `<b>${new Date(e0[0] - 1000).toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "numeric" })}${heute ? " (bis jetzt)" : ""}: ${ges + gl} l</b>${gl ? ` <span style="color:#9ca3af">(Haus ${ges} l + 🌱 Garten ${gl} l)</span>` : ""}`;
        const h = wfTag(k); if (h) s += wfTagText(x, h);
        else if (x.warm != null) s += `<br><span style="color:#ef4444">●</span> warm ${x.warm} l (${ges ? Math.round(x.warm / ges * 100) : 0} %) · <span style="color:#3b82f6">●</span> kalt ${Math.max(ges - x.warm, 0)} l`;
        const ar = Object.entries(x.arten || {}).filter(([a]) => WF_IC[a]).sort((a, b) => b[1].l - a[1].l);
        if (ar.length) s += "<br>" + ar.map(([a, vv]) => `${WF_IC[a]} ${a.replace("?", "")} ${/maschine/.test(a) ? vv.n + (vv.n === 1 ? " Füllung" : " Füllungen") : vv.n + "×"} · ${vv.l} l`).join("<br>");
        const gk = wfGK(k); if (gk && (gk.g >= 1 || gk.k >= 1 || gk.s >= 1)) s += `<br><span style="color:#22c55e">●</span> 🌱 Garten ${Math.round(gk.g)} l · <span style="color:#0ea5e9">●</span> Küche kalt ${Math.round(gk.k)} l${gk.s ? ` · <span style="color:#a78bfa">●</span> Spülmaschine ${Math.round(gk.s)} l` : ""}<br>mit Küche kalt <b>${Math.round(ges + gk.g + gk.k + (gk.s || 0))} l</b>`;
        return fwBox(s); }
      let gb = null; for (const e of WF.gev) if (!gb || Math.abs(e.t - t) < Math.abs(gb.t - t)) gb = e;   // Garten (08.10.2026)
      let b = null; for (const e of WF.ev) if (!b || Math.abs(e.t - t) < Math.abs(b.t - t)) b = e;
      if (gb && Math.abs(gb.t - t) <= (x1 - x0) * 0.01 && (!b || Math.abs(gb.t - t) < Math.abs(b.t - t)))
        return fwBox(`<b>${F(gb.t)}</b><br><span style="color:#22c55e">●</span> <b>🌱 Garten</b> · ${Math.round(gb.l)} l<br>${gb.was || ""}${gb.est ? '<br><span style="color:#9ca3af;font-size:11px">geschätzt aus der Tagessumme (vor der Eve-Messung)</span>' : ""}`);
      if (!b || Math.abs(b.t - t) > (x1 - x0) * 0.01) { const y = wertBei(WF.kum.filter((p) => p[1] != null), t, 36e5 * 6); return y == null ? "" : fwBox(`${F(t)}<br>seit 0:00: <b>${Math.round(y)} l</b>`); }
      const col = b.warm === true ? "#ef4444" : b.warm === false ? "#3b82f6" : "#9ca3af", art = b.warm === true ? "warm" : b.warm === false ? "kalt" : "warm/kalt unbekannt";
      return fwBox(`<b>${F(b.t)}</b> · ${b.p.dauer_min || "?"} min<br><span style="color:${col}">●</span> <b>${(b.art || art).replace("WC?", "WC")}</b> · ${b.l} l ${b.art ? art : ""}${b.p.max_lh ? " · max " + b.p.max_lh + " l/h" : ""}`
        + (b.warm === true ? `<br>davon ${Math.round(wfHeiss(b))} l heiß ab Speicher, ${Math.round(b.l - wfHeiss(b))} l kalt zugemischt` : "")
        + (b.nach ? '<br><span style="color:#9ca3af;font-size:11px">aus SYR-Verlauf nachträglich bestimmt</span>' : "")); } });
  fensterZeichnen("wf");
}

// --- Wärmepumpen – Strom: Fläche = Leistung (15-min-Mittel), Linie = kWh seit 0:00, Torte = PV/Akku-Anteil am Tagesende ---
let WPF = null;
function wpFensterDaten(d, v, s, k) {
  const jetzt = Date.now(), mn = (t) => { const x = new Date(t); x.setHours(0, 0, 0, 0); return x.getTime(); };
  const kw = { wp: [], bw: [], ll: [] };
  for (const [b, a, c, e] of (v && v.pw) || []) { const t = b * 900000;
    if (a != null) kw.wp.push([t, a / 100]); if (c != null) kw.bw.push([t, c / 100]); if (e != null) kw.ll.push([t, e / 100]); }
  // 01.12.2026 (Nutzer + Gemini-Entwurf): LLWP-Fläche = Daikin echt aus L2 statt Modell. pw-Spalte ll = Rest L2 (15-min-Mittel, W/10) nur wenn das Modell > 30 W, sonst null.
  // Ruhe-Grundlinie = Minimum ±90 min (−0,1…0,15 kW), < 0,1 kW = Thermo-Aus → 0, max. 1,8 kW; Stunden mit Cloud 0,0 → 0 (Fremdlast).
  // Energie = Cloud-Stunden (v.lh, SQL ordnet nach Abrufzeit: ⌊(t − 8 min)/1 h⌋ − 1 h, 01.12.), offene Stunden = Integral der Fläche.
  // Regeln gleich wie Dashboard (vgs_daikin_wiga.js vgsCloudStunden/vgsDaikinL2, Karte „Wärmepumpen – Strom“) – bei Änderung alle drei anpassen.
  let llE = [];
  { const ts = kw.ll.map((p) => p[0]), vv = kw.ll.map((p) => p[1]), out = [];
    for (let i = 0; i < ts.length; i++) { let b = Infinity; for (let j = i; j >= 0 && ts[j] >= ts[i] - 54e5; j--) b = Math.min(b, vv[j]); for (let j = i + 1; j < ts.length && ts[j] <= ts[i] + 54e5; j++) b = Math.min(b, vv[j]);
      b = Math.max(-0.1, Math.min(b, 0.15)); const d = vv[i] - b; out.push([ts[i], d < 0.1 ? 0 : Math.min(d, 1.8)]); }
    const cl = new Map(((v && v.lh) || []).map(([h, c]) => [h * 36e5, c / 100])); let bis = 0; for (const H of cl.keys()) bis = Math.max(bis, H + 36e5);
    const p0 = (v && v.pw && v.pw.length) ? v.pw[0][0] * 9e5 : Infinity;
    // 01.12.2026: Abgleich je Cloud-Stunde – L2 klar über Cloud (> 0,20 kWh, Fremdlast auf L2; Gemini: sauberes Max +0,164) → Fläche auf Cloud-Wert begrenzen (wie Dashboard)
    const LH = new Map(); for (const [t, x] of out) { const H = Math.floor(t / 36e5) * 36e5; LH.set(H, (LH.get(H) || 0) + x * 0.25); }
    kw.ll = out.map(([t, x]) => { const H = Math.floor(t / 36e5) * 36e5; if (H >= bis) return [t, x]; const c = cl.get(H), l = LH.get(H) || 0;
      return [t, !(c > 0) ? 0 : (l - c > 0.2 ? x * c / l : x)]; });
    llE = kw.ll.filter(([t]) => t >= bis).map(([t, x]) => [t, x * 0.25]); for (const [H, c] of cl) if (H < bis && H >= p0) llE.push([H + 27e5, c]); llE.sort((a, b) => a[0] - b[0]); }
  const tage = {};
  for (const t of tagesListe(s, k, d.h)) { const x = tage[t.d] = { wp: t.teile[0] + t.teile[1], bw: t.teile[2] + t.teile[3], gwp: t.teile[0], gbw: t.teile[2], ll: 0 }; }   // PV/Netz-Aufteilung je Tag aus warmepumpen_tageswerte (auch 22.–25.09. vorhanden)
  // Integral je Tag (kWh) aus den 15-min-Mitteln; LLWP-Tageswert nur daraus
  const integ = {}; for (const n of ["wp", "bw"]) for (const [t, p] of kw[n]) { const kk = fwKey(t), x = integ[kk] = integ[kk] || { wp: 0, bw: 0, ll: 0 }; x[n] += p * 0.25; }
  for (const [t, e] of llE) { const kk = fwKey(t), x = integ[kk] = integ[kk] || { wp: 0, bw: 0, ll: 0 }; x.ll += e; }
  for (const [kk, x] of Object.entries(integ)) { const tg = tage[kk] = tage[kk] || { wp: 0, bw: 0, gwp: null, gbw: null, ll: 0 }; tg.ll = x.ll; }
  // Linie: Integral, je Tag auf die Zählerwerte skaliert (damit Linie und Kreis zur Tagessumme passen)
  const kum = [], ende = [], alle = []; for (const n of ["wp", "bw"]) for (const [t, p] of kw[n]) alle.push([t, n, p]); for (const [t, e] of llE) alle.push([t, "ll", e]);
  alle.sort((a, b) => a[0] - b[0]); let tag = null, sum = 0, letzt = null;
  for (const [t, n, p] of alle) { const m = mn(t), kk = fwKey(t), i = integ[kk] || {}, tg = tage[kk] || {};
    if (m !== tag) { if (tag !== null) { const tn = tagPlus(tag, 1); kum.push([tn - 1, sum], [tn - 0.5, null]); ende.push([tn - 1, sum]); } tag = m; sum = 0; kum.push([m, 0]); }
    sum += n === "ll" ? p : p * 0.25 * (i[n] > 0.05 && tg[n] > 0 ? tg[n] / i[n] : 1); letzt = Math.min(t + 9e5, jetzt); kum.push([letzt, sum]); }
  if (tag !== null) { const tn = tagPlus(tag, 1); if (tn <= jetzt) ende.push([tn - 1, sum]); else ende.push([letzt, sum]); }
  return { kw, tage, kum, ende };
}
function zeigeWpFenster(d, v) {
  if (!$("wpf")) return;
  const s = d.s || {}, k = d.k || {};
  WPF = wpFensterDaten(d, v, s, k);
  const f1 = (x) => zahl(Math.round((x || 0) * 10) / 10, 1), pct = (a, b) => b > 0 && a != null ? Math.round(Math.min(a / b, 1) * 100) + " %" : "–";
  const FARBE = { wp: "#3b82f6", bw: "#f87171", ll: "#facc15" };
  FW.wpf = Object.assign(FW.wpf || {}, { zurueck: 13, vor: 0, std: [-4, 1], stdSchmal: [-1, 1], hoehe: 330,
    spuren: [["wp", "#3b82f6", 0], ["bw", "#f87171", 1], ["hz", "#dc2626", 1], ["ll", "#facc15", 2]],   // 03.12.2026 Nutzer: Leiste = Läufe, „Wärmequellen“ entfällt
    torte: { start: new Date(2026, 8, 22).getTime(), einheit: "kWh", dec: 1, ringnamen: ["woher", "je Gerät"], rechne: wpTorteRechne },
    links: { e: "kW", dec: 1, max: () => 3.5 },   // 18.10.2026 (Nutzer): fest 3,5 kW – sonst skaliert eine WP-Heizstabspitze (~11 kW) aus den 14 Tagen alles klein
    rechts: { e: "kWh", max: () => Math.max(4, ...WPF.kum.map((p) => p[1] || 0)) },
    daten: ({ X, YL, x0, x1 }) => { let g = "";
      for (const n of ["ll", "wp", "bw"]) { const p = WPF.kw[n].filter(([t, w]) => w > 0.005 && t >= x0 - 18e5 && t <= x1 + 9e5); /* 23.10.2026: Stillstand ohne Nulllinie */ if (!p.length) continue;
        let dd = "", offen = false;
        for (let i = 0; i < p.length; i++) { const [t, w] = p[i], nx = i + 1 < p.length ? p[i + 1][0] : t + 9e5, lueck = i > 0 && t - p[i - 1][0] > 9e5 * 1.5;
          if (!offen || lueck) { if (offen) dd += `L${X(p[i - 1][0] + 9e5).toFixed(1)} ${YL(0)}Z`; dd += `M${X(t).toFixed(1)} ${YL(0)}`; offen = true; }
          dd += `L${X(t).toFixed(1)} ${YL(w).toFixed(1)}L${X(Math.min(nx, t + 9e5)).toFixed(1)} ${YL(w).toFixed(1)}`; }
        if (offen) dd += `L${X(p[p.length - 1][0] + 9e5).toFixed(1)} ${YL(0)}Z`;
        g += `<path d="${dd}" fill="${FARBE[n]}" fill-opacity="0.45" stroke="${FARBE[n]}" stroke-width="1.2"/>`; }
      return g; },
    oben: ({ X, YR, x0, x1 }) => { let g = "", p = "";
      for (const [t, l] of WPF.kum) { if (l == null) { p += " "; continue; } if (t < x0 - 864e5 || t > x1 + 864e5) continue; p += (p === "" || p.endsWith(" ") ? "M" : "L") + X(t).toFixed(1) + " " + YR(l).toFixed(1); }
      g += `<g clip-path="url(#wpf_clip)"><path d="${p.replace(/ +/g, " ").replace(/ M/g, "M").trim()}" fill="none" stroke="#e5e7eb" stroke-opacity="0.6" stroke-width="1.5"/></g>`;
      for (const [t, l] of WPF.ende) { if (t < x0 - 5e3 || t > x1 + 5e3) continue; const x = WPF.tage[fwKey(t - 1000)] || {}, tot = (x.wp || 0) + (x.bw || 0);
        const gr = x.gwp == null && x.gbw == null ? null : (x.gwp || 0) + (x.gbw || 0);
        g += fwKreis(X(t), YR(l), f1(tot + (x.ll || 0)) + " kWh", gr == null || !(tot > 0) ? null : Math.min(Math.max(gr / tot, 0), 1)); }
      return g; },
    kopf: (t, b) => { const x = WPF.tage[fwKey(t)]; if (!x) return ""; const ges = (x.wp || 0) + (x.bw || 0) + (x.ll || 0); if (!(ges > 0)) return "";
      const teile = [["WP", x.wp], ["BWWP", x.bw]].concat(x.ll > 0.05 ? [["LLWP", x.ll]] : []);
      if (b >= 60 * teile.length + 40) return teile.map(([n, vv]) => `${n} ${f1(vv)} kWh`).join(" · ");
      if (b >= 150) return teile.map(([n, vv]) => `${n} ${f1(vv)}`).join(" · ") + " kWh";
      return f1(ges) + " kWh"; },
    leiste: (t) => { const x = WPF.tage[fwKey(t)]; if (!x) return []; const gw = Math.min(x.gwp || 0, x.wp || 0), gb = Math.min(x.gbw || 0, x.bw || 0);
      return [{ v: gw, farbe: "#3b82f6" }, { v: (x.wp || 0) - gw, farbe: "#1d4ed8" }, { v: gb, farbe: "#f87171" }, { v: (x.bw || 0) - gb, farbe: "#dc2626" }, { v: x.ll || 0, farbe: "#facc15" }]; },
    tip: (t, { x0, x1 }) => { const tol = (x1 - x0) * 0.012, e0 = WPF.ende.find(([te]) => Math.abs(te - t) < tol);
      if (e0) { const kk = fwKey(e0[0] - 1000), x = WPF.tage[kk] || {}, heute = kk === fwKey(Date.now());
        const ges = (x.wp || 0) + (x.bw || 0) + (x.ll || 0), gr = x.gwp == null && x.gbw == null ? null : (x.gwp || 0) + (x.gbw || 0);
        let h = `<b>${new Date(e0[0] - 1000).toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "numeric" })}${heute ? " (bis jetzt)" : ""}: ${f1(ges)} kWh</b>`;
        if (gr != null) h += `<br><span style="color:#22c55e">●</span> PV/Akku ${f1(gr)} kWh (${pct(gr, (x.wp || 0) + (x.bw || 0))}) · <span style="color:#ef4444">●</span> Netz ${f1((x.wp || 0) + (x.bw || 0) - gr)} kWh`;
        h += `<br><span style="color:#3b82f6">●</span> WP ${f1(x.wp)} kWh${x.gwp != null ? " · PV/Akku " + pct(x.gwp, x.wp) : ""}`;
        h += `<br><span style="color:#f87171">●</span> BWWP ${f1(x.bw)} kWh${x.gbw != null ? " · PV/Akku " + pct(x.gbw, x.bw) : ""}`;
        if (x.ll > 0.05) h += `<br><span style="color:#facc15">●</span> LLWP ${f1(x.ll)} kWh`;
        return fwBox(h); }
      const at = (a) => { let r = 0; for (const [tt, vv] of a) { if (tt <= t && t < tt + 9e5) r = vv; if (tt > t) break; } return r; };
      const bw = at(WPF.kw.bw), ll = at(WPF.kw.ll), y = wertBei(WPF.kum.filter((p) => p[1] != null), t, 9e5);
      let h = `<b>${new Date(t).toLocaleString("de-DE", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}</b>`
        + `<br><span style="color:#3b82f6">●</span> WP ${f1(at(WPF.kw.wp))} kW · <span style="color:#f87171">●</span> BWWP ${f1(bw)} kW${bw > 1 ? " (Heizstab)" : ""}`
        + (ll > 0.05 ? `<br><span style="color:#facc15">●</span> LLWP ${f1(ll)} kW` : "") + (y != null ? `<br><span style="color:#9ca3af">seit 0:00: ${f1(y)} kWh</span>` : "");
      const lauf = (zlSeg.wp || []).find(([a, b]) => t >= a && t <= b);
      if (lauf) { const info = zlLauf.find((x) => x[0] === "wp" && Math.abs(x[1] - lauf[0]) <= 6 * 6e4);
        h += `<hr style="border:0;border-top:1px solid #52525b;margin:5px 0"><b>WP-Lauf ${new Date(lauf[0]).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}–${lauf[2] ? "läuft" : new Date(lauf[1]).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}</b>`
          + (info ? `<br>${info[2]}` : ""); }
      // 03.12.2026 (Nutzer, „Wärmequellen“ entfällt): BWWP-/LLWP-Lauf wie im Dashboard
      const hmz = (x) => new Date(x).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }), dau = (ms) => { const m = Math.round(ms / 6e4); return m >= 60 ? Math.floor(m / 60) + " h " + (m % 60) + " min" : m + " min"; };
      for (const [k, n, f] of [["bw", "BWWP", "#f87171"], ["ll", "LLWP", "#facc15"]]) { const q = (zlSeg[k] || []).find(([a, b]) => t >= a && t <= b); if (!q) continue;
        const hs = k === "bw" && (zlSeg.hz || []).some(([a, b]) => b > q[0] && a < q[1]);
        const txt = k === "ll" ? zlLlwp(q[0], q[1], q[2]) : (zlKurz("bw", q[0]) || (() => { let e = 0; for (const [tt, p] of WPF.kw.bw) { const ov = Math.min(tt + 9e5, q[1]) - Math.max(tt, q[0]); if (ov > 0) e += p * ov / 36e5; } return e > 0.05 ? f1(e) + " kWh" : ""; })());
        h += `<hr style="border:0;border-top:1px solid #52525b;margin:5px 0"><b><span style="color:${f}">●</span> ${n}-Lauf ${hmz(q[0])}–${q[2] ? "läuft" : hmz(q[1])}</b> · ${dau(q[1] - q[0])}${txt ? "<br>Strom " + txt : ""}${hs ? " · mit Heizstab" : ""}`; }
      return fwBox(h); } });
  fensterZeichnen("wpf");
}
window.addEventListener("resize", () => { for (const id of Object.keys(FW)) fensterZeichnen(id); });

// ---------- „Wann starten?“ (29.09.2026, wie Dashboard) ----------
// Tagesbericht (09.10.2026, Nutzer): Zeile oben aus d.tb (meldet die Druck-Ansicht um 9 Uhr), Bild von 9 Uhr unten (bericht/tagesbericht.png, lädt HA hoch)
function zeigeTagesbericht(d) {
  const tb = d && d.tb, zl = $("tb_zeile"), sek = $("tb_sek"), img = $("tb_bild");
  if (!tb || !tb.d) { if (zl) zl.hidden = true; if (sek) sek.hidden = true; return; }
  const z1 = (v, n) => (v == null ? "–" : zahl(v, n)), esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // Etiketten wie im Dashboard (09.10.2026): Pfeil + % farbig nach gut/schlecht, keine Warnschilder
  const pf = (p, bew) => p == null ? "" : `<i class="${bew > 0 ? "gut" : bew < -1 ? "rot" : bew < 0 ? "schl" : "neu"}">${p > 0 ? "▲" : "▼"} ${Math.abs(p)} %</i>`;
  const KURZ = { Entfeuchter: "Entf.", Waschmaschine: "Wäsche", "Spülmaschine": "Spüli", Grundlast: "Grundl.", Trockner: "Trockn." };
  const chips = (tb.etk || []).map(([t, w, p, bew]) => `<span class="et"><span class="l"><span class="lg">${esc(t)}</span><span class="kz">${esc(KURZ[t] || t)}</span></span> <b>${esc(w)}</b>${pf(p, bew)}</span>`).join("")
    + (tb.gas != null ? `<span class="et gasl"><span class="l">💶 Gas</span> <b>+${z1(tb.gas, 2)} €</b></span>` : "");
  zl.innerHTML = `<b class="tz">Gestern ${esc(tb.wt)}</b>${chips}${tb.bf ? `<span class="et bf"><span class="l">🔎 offen</span> <b>${tb.bf} Befund${tb.bf > 1 ? "e" : ""}</b></span>` : ""}<span class="pf">›</span>`;
  zl.hidden = false; sek.hidden = false;
  if (!zl.__an) { zl.__an = true; zl.addEventListener("click", () => sek.scrollIntoView({ behavior: "smooth", block: "start" })); }
  const src = "bericht/tagesbericht.png?v=" + encodeURIComponent(tb.d);
  if (img.getAttribute("src") !== src) img.setAttribute("src", src);
}

function zeigeWann(d) {
  // 07.10.2026: Ampel-Karte (lib/vgs_wann.js, dieselbe Datei wie im Dashboard) – Modell aus d.ws / d.af / d.am
  const el = $("wann_karte"); if (!el) return;
  const KEY = [["Wasch", "waschmaschine"], ["Trock", "trockner"], ["Spül", "spulmaschine"]];
  const ICON_N = {waschmaschine: "Waschmaschine", trockner: "Trockner", spulmaschine: "Spülmaschine"};
  const ws = d.ws || [];
  const geraete = KEY.map(([such, k]) => {
    const r = ws.find((x) => String(x[0]).includes(such)) || [];
    const [, st, kj, kb, er, start, , kwh, u0] = r;
    return { k, n: ICON_N[k], zustand: st || "unavailable", laeuft: st === "läuft", seit: null,
      kj, kb, er, start: start ? zeitpunkt(start) : null, kwh, u0 };
  });
  el.modell = { geraete: geraete.map((g) => ({ ...g, i: window.vgsWann ? window.vgsWann.icon(g.k) : "" })),   // Symbolpfade aus der Karte
    fenster: d.af ? { ...d.af, start: zeitpunkt(d.af.start), ende: zeitpunkt(d.af.ende) } : null,
    maxSoc: d.am ? d.am[0] : null, maxZeit: d.am && d.am[1] ? zeitpunkt(d.am[1]) : null };
}

// ---------- Zeitleisten 48 h mit Verschieben über 14 Tage (29.09.2026) ----------
// d.zl = [Kürzel, Unix-s, 1/0] aus dem SQL-Helfer (15 Tage). Oben 48 h, darunter 14-Tage-Leiste: ziehen/tippen verschiebt,
// „Jetzt“ springt zurück. Dämmerung + Sonnenkurve (sonnenhoehe), Mitternacht Linie + Datum mittig, Tooltips per <title>.
const ZL = {
  zeitleiste: [["WP", ["wp"], ["#3b82f6"]], ["BWWP", ["bw", "hz"], ["#f87171", "#dc2626"], ["", " Heizstab"]], ["LLWP", ["ll"], ["#facc15"]]],
  zeitleiste2: [["Waschmaschine", ["wa"], ["#06b6d4"]], ["Trockner", ["tr"], ["#a855f7"]], ["Spülmaschine", ["sp"], ["#22c55e"]], ["Entfeuchter", ["en"], ["#f59e0b"]], ["Kochen/Backen", ["ko"], ["#ef4444"]]],
};
const zlEnde = {};            // Fensterende je Leiste (ms), null = live
let zlSeg = {};               // Kürzel → [[von, bis, läuft]]
let zlLauf = [];              // [Kürzel, Start ms, Text] aus den Lauf-Protokollen (03.10.2026)
const zlInfo = (c, a) => { const c2 = c === 'hz' ? 'bw' : c; const r = zlLauf.find((x) => x[0] === c2 && Math.abs(x[1] - a) <= 6 * 6e4); return r ? '\n' + r[2] : ''; };
// Kurzwert im Balken (08.10.2026, Nutzer, wie Dashboard): WP „AZ x,x“, BWWP „x,x kWh“ aus dem Lauf-Protokoll
const zlKurz = (c, a) => { if (c !== 'wp' && c !== 'bw') return ''; const r = zlLauf.find((x) => x[0] === c && Math.abs(x[1] - a) <= 6 * 6e4); if (!r) return '';
  const m = c === 'wp' ? /AZ (-?[\d,.]+)/.exec(r[2]) : /^(-?[\d,.]+) kWh/.exec(r[2]); if (!m) return '';
  const v = parseFloat(m[1].replace(',', '.')); return isFinite(v) ? (c === 'wp' ? 'AZ ' : '') + v.toFixed(1).replace('.', ',') + (c === 'wp' ? '' : ' kWh') : ''; };
// LLWP (18.10.2026, Nutzer): kein Lauf-Protokoll → kWh wie im Dashboard aus der Leistung (15-min-Mittel WPF.kw.ll, anteilig je Überlappung)
const zlLlwp = (a, b, lauf) => { const pts = (WPF && WPF.kw && WPF.kw.ll) || []; if (!pts.length) return '';
  let e = 0; for (const [t, p] of pts) { const ov = Math.min(t + 9e5, b) - Math.max(t, a); if (ov > 0) e += p * ov / 36e5; }
  return e > 0.05 ? (lauf ? 'bisher ' : '') + e.toFixed(1).replace('.', ',') + ' kWh' : ''; };
// Kurzfazit zum Wärmebild (03.10.2026): d.ft = Markdown-Text aus sensor.fbh_kurzfazit (**fett**, <small>, Absätze)
function zeigeFazit(d) {
  const el = $("fbh_fazit"); if (!el) return; const t = d.ft || "";
  el.hidden = !t; if (!t) return;
  const sicher = escH(t).replace(/&lt;small&gt;/g, "<small>").replace(/&lt;\/small&gt;/g, "</small>");
  el.innerHTML = sicher.split(/\n\s*\n/).map((p) => "<p>" + p.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>") + "</p>").join("");
}

function zeigeZeitleiste(d) {
  const z = (d.zl || []).slice().sort((a, b) => a[1] - b[1]), jetzt = Date.now(), seg = {};
  const codes = [...new Set(z.map((r) => r[0]))];
  for (const c of codes) {
    const ev = z.filter((r) => r[0] === c).map((r) => [r[1] * 1000, r[2]]);
    const st = ev.length ? [[ev[0][0] - 1, ev[0][1] ? 0 : 1]].concat(ev) : [];
    seg[c] = [];
    for (let j = 0; j < st.length; j++) {
      if (!st[j][1] || (j > 0 && st[j - 1][1])) continue;
      let b = jetzt, lauf = true;
      for (let m = j + 1; m < st.length; m++) if (!st[m][1]) { b = st[m][0]; lauf = false; break; }
      seg[c].push([st[j][0], b, lauf]);
    }
    // Aussetzer < 2 min (Template-Reload, kurz „nicht verfügbar“) überbrücken – sonst zerfällt ein Lauf in Stücke
    // mit sichtbaren Nahtstrichen (30.09.2026, wie im Dashboard)
    const m = [];
    for (const g of seg[c]) { const l = m[m.length - 1]; if (l && g[0] - l[1] < 12e4) { l[1] = g[1]; l[2] = g[2]; } else m.push(g.slice()); }
    seg[c] = m;
  }
  zlSeg = seg; window.__zlSonne = d.sn;
  // Lauf-Infos (03.10.2026): d.lr = [Kürzel, „TT.MM. HH:MM“, Text] → Tooltip des passenden Balkens (Start ±6 min)
  zlLauf = (d.lr || []).map(([c, s, txt]) => { const m = /^(\d+)\.(\d+)\. (\d+):(\d+)/.exec(s || ""); if (!m) return null;
    const j = new Date().getFullYear(), t0 = new Date(j, +m[2] - 1, +m[1], +m[3], +m[4]).getTime();
    return [c, t0 > Date.now() + 864e5 ? new Date(j - 1, +m[2] - 1, +m[1], +m[3], +m[4]).getTime() : t0, txt]; }).filter(Boolean);
  for (const id of Object.keys(ZL)) if ($(id)) zeichneZL(id);
  if (FW.wpf && FW.wpf.x0 != null) fensterZeichnen("wpf");   // Leiste mit Läufen (03.12.2026)
}
// Sonnenhöhe in Grad (Näherung ±0,5°) – Ort grob München, bewusst ohne genaue Adresse
function sonnenhoehe(t) {
  const R = Math.PI / 180, LAT = 48.14 * R, LON = 11.58, n = (t - 946728000000) / 864e5;
  const L = (280.46 + 0.9856474 * n) * R, G = (357.528 + 0.9856003 * n) * R;
  const la = L + (1.915 * Math.sin(G) + 0.02 * Math.sin(2 * G)) * R, ep = (23.439 - 4e-7 * n) * R;
  const ra = Math.atan2(Math.cos(ep) * Math.sin(la), Math.cos(la)), de = Math.asin(Math.sin(ep) * Math.sin(la));
  const H = ((18.697374558 + 24.06570982441908 * n) * 15 + LON) * R - ra;
  return Math.asin(Math.sin(LAT) * Math.sin(de) + Math.cos(LAT) * Math.cos(de) * Math.cos(H)) / R;
}
// Gemeinsamer Rahmen der Zeitleisten (29.09.2026): Dämmerung + Sonnenkurve bzw. Stunden, Mitternacht, Datum, Jetzt-Linie
function zlHimmel(id, x0, ende, L, R, T, y2, X, hm) {
  let svg = "";
  // Dämmerung + Sonnenkurve (29.09.2026, wie Dashboard): Hintergrund weich nach Sonnenhöhe (−6°…+6°), darüber Band mit der Sonnenhöhe
  const N = Math.min(400, Math.max(40, Math.round((R - L) / 4))), pts = [];
  let stops = "";
  for (let i = 0; i <= N; i++) { const t = x0 + (ende - x0) * i / N, h = sonnenhoehe(t); pts.push([X(t), h]);
    const b = Math.min(Math.max((h + 6) / 12, 0), 1), s = b * b * (3 - 2 * b);
    const c = [20 + (42 - 20) * s, 27 + (62 - 27) * s, 54 + (104 - 54) * s].map(Math.round);
    stops += `<stop offset="${(i / N).toFixed(4)}" stop-color="rgb(${c})" stop-opacity="1"/>`; }
  svg += `<defs><linearGradient id="${id}_dd" x1="0" x2="1" y1="0" y2="0">${stops}</linearGradient></defs>`;
  svg += `<rect x="${L}" y="${T - 10}" width="${R - L}" height="${y2 - T + 10}" fill="url(#${id}_dd)"/>`;   // ab Horizontlinie, ohne Lücke
  const Y0 = T - 10, SY = (h) => Y0 - Math.max(h, 0) / 65 * 16;
  svg += `<line x1="${L}" x2="${R}" y1="${Y0}" y2="${Y0}" stroke="#e5e7eb" stroke-opacity="0.15"/>`;
  svg += `<path d="M${pts[0][0].toFixed(1)} ${Y0}${pts.map(([x, h]) => `L${x.toFixed(1)} ${SY(h).toFixed(1)}`).join("")}L${pts[pts.length - 1][0].toFixed(1)} ${Y0}Z" fill="#facc15" fill-opacity="0.28" stroke="#fbbf24" stroke-width="1.2" stroke-opacity="0.8" stroke-linejoin="round"/>`;
  const tagB = (R - L) / Math.max((ende - x0) / 864e5, 0.01), kurz = tagB < 180;   // Auf-/Untergangszeit ab 110 px je Tag (03.10.2026, wie Dashboard), schmal ohne ☀
  if (tagB >= 110)
    for (let i = 1; i < pts.length; i++) { const [xa, ha] = pts[i - 1], [xb, hb] = pts[i]; if ((ha < 0) === (hb < 0)) continue;
      const x = xa + (xb - xa) * ha / (ha - hb), auf = hb >= 0, t = x0 + (x - L) / (R - L) * (ende - x0);
      svg += `<text x="${x + (auf ? -4 : 4)}" y="${Y0 - 2}" fill="#fbbf24" fill-opacity="0.85" font-size="${kurz ? 9 : 10}" text-anchor="${auf ? "end" : "start"}">${auf ? (kurz ? "↑" : "☀↑ ") : ""}${hm(t)}${auf ? "" : (kurz ? "↓" : " ↓")}</text>`; }
  return svg;
}
function zlAchse(x0, ende, L, R, T, y2, schmal, X, tg) {
  let svg = ""; const jetzt = Date.now();
  // Stundenraster passend zur Fensterbreite (30.09.2026: Fenster jetzt 3 h … 14 Tage): Abstand ≥ 45 px (schmal 50 px), ab 24 h nur Datum
  const pxh = (R - L) / Math.max((ende - x0) / 36e5, 0.1), sh = [1, 2, 3, 6, 12, 24].find((h) => h * pxh >= (schmal ? 50 : 45)) || 24;
  const schritt = sh * 36e5, t = new Date(x0); t.setMinutes(0, 0, 0); t.setHours(Math.ceil(t.getHours() / sh) * sh);
  for (let v = t.getTime(); sh < 24 && v <= ende; v += schritt) { const h = new Date(v).getHours();
    svg += `<line x1="${X(v)}" x2="${X(v)}" y1="${y2 - 4}" y2="${y2 + 2}" stroke="#6b7280"/><text x="${X(v)}" y="${y2 + 18}" fill="#9ca3af" font-size="${schmal ? 11 : 12}" text-anchor="middle">${String(h).padStart(2, "0")}:00</text>`; }
  const mn = new Date(x0); mn.setHours(24, 0, 0, 0);
  for (let v = mn.getTime(); v < ende; v = tagPlus(v, 1)) svg += `<line x1="${X(v)}" x2="${X(v)}" y1="${T - 26}" y2="${y2}" stroke="#e5e7eb" stroke-width="1.2" opacity="0.8"/>`;
  for (let t0 = tagPlus(mn.getTime(), -1); t0 < ende; t0 = tagPlus(t0, 1)) { const a = Math.max(t0, x0), b = Math.min(tagPlus(t0, 1), ende);
    if (X(b) - X(a) >= 70) svg += `<text x="${(X(a) + X(b)) / 2}" y="${T - 30}" fill="#e5e7eb" font-size="12" font-weight="700" text-anchor="middle">${tg(t0 + 432e5)}</text>`;
    else if (X(b) - X(a) >= 22) svg += `<text x="${(X(a) + X(b)) / 2}" y="${T - 30}" fill="#e5e7eb" font-size="11" font-weight="700" text-anchor="middle">${new Date(t0 + 432e5).getDate()}.</text>`; }
  if (ende >= jetzt - 6e4) svg += `<line x1="${X(jetzt)}" x2="${X(jetzt)}" y1="${T - 4}" y2="${y2}" stroke="#9ca3af" stroke-dasharray="4 4"/>`;
  return svg;
}
// Doppeltippen/-klicken = Standardansicht (30.09.2026): Maus + Touch (iOS feuert bei Touch kein dblclick), Zeit aus ev.timeStamp
function doppel(e, fn) { let t0 = 0, x0 = 0, xd = 0;
  e.addEventListener("pointerdown", (ev) => { xd = ev.clientX; });
  e.addEventListener("pointerup", (ev) => { if (Math.abs(ev.clientX - xd) > 8) { t0 = 0; return; } const t = ev.timeStamp || Date.now();
    if (t - t0 < 450 && Math.abs(ev.clientX - x0) < 30) { t0 = 0; fn(); } else { t0 = t; x0 = ev.clientX; } });
  e.addEventListener("dblclick", fn); }
// gelbe Griffe links/rechts am Rahmen = Leiste ist zoombar (wie Videoschnitt bei Apple)
const griffe = (xa, xb, h) => `<rect x="${xa - 3.5}" y="0" width="7" height="${h + 4}" rx="2" fill="#facc15"/><rect x="${xb - 3.5}" y="0" width="7" height="${h + 4}" rx="2" fill="#facc15"/>`
  + `<line x1="${xa}" x2="${xa}" y1="${h / 2 - 4}" y2="${h / 2 + 8}" stroke="#1c1c1c" stroke-width="1.4" pointer-events="none"/><line x1="${xb}" x2="${xb}" y1="${h / 2 - 4}" y2="${h / 2 + 8}" stroke="#1c1c1c" stroke-width="1.4" pointer-events="none"/>`   // 22.11.2026 (Nutzer): Griffstrich wie Wärmebild/vgs_fenster
  + `<line x1="${xa}" x2="${xa}" y1="${h / 2 - 4}" y2="${h / 2 + 8}" stroke="#1c1c1c" stroke-width="1.4"/><line x1="${xb}" x2="${xb}" y1="${h / 2 - 4}" y2="${h / 2 + 8}" stroke="#1c1c1c" stroke-width="1.4"/>`;

// ---------- Mouse-over (30.09.2026) ----------
// Sofort sichtbar (Maus) bzw. per Antippen (iPhone). SVG-<title> werden automatisch in data-tip umgebaut (der Browser-Tooltip
// käme erst nach ~1 s und am iPhone nie). Kurven mit kreuz(): senkrechte Linie + alle Werte zu diesem Zeitpunkt.
const TIP = document.createElement("div"); TIP.id = "tip"; document.body.appendChild(TIP);
let tipUhr = null;
const escH = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
function tipZeig(html, cx, cy, dauer) {
  TIP.innerHTML = html; TIP.style.display = "block"; const w = TIP.offsetWidth, h = TIP.offsetHeight;
  TIP.style.left = Math.min(Math.max(cx - w / 2, 6), window.innerWidth - w - 6) + "px";
  TIP.style.top = (cy - h - 16 < 6 ? cy + 20 : cy - h - 16) + "px";
  clearTimeout(tipUhr); if (dauer) tipUhr = setTimeout(tipWeg, dauer); }
function tipWeg() { TIP.style.display = "none"; clearTimeout(tipUhr); document.querySelectorAll(".kz-linie").forEach((l) => l.remove()); }
function titelUmbau(n) {
  const l = n.tagName === "title" ? [n] : (n.querySelectorAll ? n.querySelectorAll("title") : []);
  for (const t of l) { const p = t.parentNode; if (!p || !p.closest || !p.closest("svg")) continue;
    p.setAttribute("data-tip", escH(t.textContent).replace(/\n/g, "<br>")); t.remove(); } }
new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) titelUmbau(n); })
  .observe(document.body, { childList: true, subtree: true });
titelUmbau(document.body);
const tipZiel = (ev) => { const e = document.elementFromPoint(ev.clientX, ev.clientY); return e && e.closest ? e.closest("[data-tip]") : null; };
const kzZiel = (ev) => { const e = document.elementFromPoint(ev.clientX, ev.clientY), s = e && e.closest ? e.closest("svg") : null; return s && s.__kz ? s : null; };
document.addEventListener("pointermove", (ev) => { if (ev.pointerType !== "mouse" || ev.buttons) return;
  const k = kzZiel(ev); if (k) { kreuzZeig(k, ev); return; }
  document.querySelectorAll(".kz-linie").forEach((l) => l.remove());
  const e = tipZiel(ev); if (e) tipZeig(e.getAttribute("data-tip"), ev.clientX, ev.clientY); else if (TIP.style.display === "block") tipWeg(); }, { passive: true });
let tipDown = null;
document.addEventListener("pointerdown", (ev) => { tipDown = [ev.clientX, ev.clientY]; }, { passive: true, capture: true });
document.addEventListener("pointerup", (ev) => { if (ev.pointerType === "mouse" || !tipDown) return;
  if (Math.hypot(ev.clientX - tipDown[0], ev.clientY - tipDown[1]) > 10) return;   // gezogen/gewischt → kein Tooltip
  // 08.10.2026 (Nutzer): Tippen = Tooltip auf, nochmal tippen = zu (statt nach 6 s von selbst weg)
  if (TIP.style.display === "block") { tipWeg(); return; }
  const k = kzZiel(ev); if (k) { kreuzZeig(k, ev); return; }
  const e = tipZiel(ev); if (e) tipZeig(e.getAttribute("data-tip"), ev.clientX, ev.clientY); else tipWeg(); }, { passive: true, capture: true });
window.addEventListener("scroll", () => { if (TIP.style.display === "block") tipWeg(); }, { passive: true });

// Fadenkreuz für Zeitkurven: cfg = {L, R, T, B, x0, x1, reihen: [{n, f, p: [[ms, Wert]], e, d, gap}]}
function kreuz(el, cfg) { el.__kz = cfg; }
function wertBei(p, t, gap) {
  if (!p || !p.length) return null; let lo = 0, hi = p.length - 1;
  if (t < p[0][0] - gap || t > p[hi][0] + gap) return null;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p[m][0] <= t) lo = m; else hi = m; }
  const a = p[lo], b = p[hi];
  if (t <= a[0]) return t >= a[0] - gap ? a[1] : null; if (t >= b[0]) return t <= b[0] + gap ? b[1] : null;
  if (b[0] - a[0] > gap * 2) return Math.abs(t - a[0]) <= gap ? a[1] : (Math.abs(b[0] - t) <= gap ? b[1] : null);
  if (a[1] === null || b[1] === null) return a[1] ?? b[1];
  return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]); }
function kreuzZeig(el, ev, dauer) {
  const c = el.__kz, pt = el.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
  const q = pt.matrixTransform(el.getScreenCTM().inverse());
  if (q.x < c.L || q.x > c.R || q.y < c.T - 10 || q.y > c.B + 10) { tipWeg(); return; }
  const t = c.x0 + (q.x - c.L) / (c.R - c.L) * (c.x1 - c.x0), dt = new Date(t);
  if (c.html) { const h = c.html(t); if (!h) { tipWeg(); return; }   // Fenster-Grafiken (03.10.2026): eigener Tooltip-Inhalt
    let l = el.querySelector(".kz-linie"); if (!l) { l = document.createElementNS("http://www.w3.org/2000/svg", "line"); l.setAttribute("class", "kz-linie"); el.appendChild(l); }
    for (const [k, v] of [["x1", q.x], ["x2", q.x], ["y1", c.T], ["y2", c.B], ["stroke", "#e5e7eb"], ["stroke-width", "1.2"], ["stroke-dasharray", "3 3"], ["pointer-events", "none"]]) l.setAttribute(k, v);
    tipZeig(h, ev.clientX, ev.clientY, dauer); return; }
  const kopf = `${["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"][dt.getDay()]} ${dt.getDate()}.${dt.getMonth() + 1}. ${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
  const z = c.reihen.map((r) => [r, wertBei(r.p, t, r.gap || 45 * 6e4)]).filter(([, v]) => v !== null && !isNaN(v));
  if (!z.length) { tipWeg(); return; }
  let l = el.querySelector(".kz-linie"); if (!l) { l = document.createElementNS("http://www.w3.org/2000/svg", "line"); l.setAttribute("class", "kz-linie"); el.appendChild(l); }
  for (const [k, v] of [["x1", q.x], ["x2", q.x], ["y1", c.T], ["y2", c.B], ["stroke", "#e5e7eb"], ["stroke-width", "1.2"], ["stroke-dasharray", "3 3"], ["pointer-events", "none"]]) l.setAttribute(k, v);
  tipZeig(`<b>${kopf}</b>` + z.map(([r, v]) => `<br><span style="color:${r.f}">●</span> ${r.n}: <b>${zahl(v, r.d ?? 1)}</b> ${r.e || ""}`).join(""), ev.clientX, ev.clientY, dauer); }

// Übersichtsleiste mit weißem Rahmen + gelben Griffen (zoombar), gemeinsam für Tagesbalken und Stromherkunft (30.09.2026).
// c = {lo, hi, a, b, minw, UH, inhalt(UX, UW, UH) → SVG, setze(a, b), std()}. Rahmen ziehen = verschieben, Griffe = zoomen,
// daneben tippen = springen, Doppelklick/-tippen = Standard.
function leiste(u, c) {
  const UW = Math.max(Math.round(u.getBoundingClientRect().width) || 1000, 300), UH = c.UH || 26;
  u.setAttribute("viewBox", `0 0 ${UW} ${UH + 18}`);
  const UX = (v) => 8 + (v - c.lo) / (c.hi - c.lo) * (UW - 16), xa = UX(c.a), xb = UX(c.b);
  u.innerHTML = `<rect x="8" y="2" width="${UW - 16}" height="${UH}" rx="3" fill="#27272a"/>` + c.inhalt(UX, UW, UH)
    + `<rect x="${xa}" y="1" width="${Math.max(xb - xa, 2)}" height="${UH + 2}" rx="3" fill="#e5e7eb" fill-opacity="0.12" stroke="#e5e7eb" stroke-width="1.5"/>` + griffe(xa, xb, UH);
  u.__c = c; u.__UW = UW;
  if (u.__an) return; u.__an = true; u.style.touchAction = "none"; u.style.cursor = "pointer";
  let gm = null;
  const lage = (ev) => { const c = u.__c, W = u.__UW, r = u.getBoundingClientRect();
    const zt = (x) => c.lo + ((x - r.left) / r.width * W - 8) / (W - 16) * (c.hi - c.lo), xt = (v) => r.left + (8 + (v - c.lo) / (c.hi - c.lo) * (W - 16)) / W * r.width;
    return { t: zt(ev.clientX), a: c.a, b: c.b, xa: xt(c.a), xb: xt(c.b), tol: ev.pointerType === "touch" ? 18 : 8 }; };
  const setzeW = (a, b) => { u.__neu = [a, b]; if (!u.__raf) u.__raf = requestAnimationFrame(() => { u.__raf = null; u.__c.setze(...u.__neu); }); };
  u.addEventListener("pointerdown", (ev) => { const q = lage(ev), mitte = (q.xa + q.xb) / 2, eng = q.xb - q.xa < 3 * q.tol;
    if (Math.abs(ev.clientX - q.xa) <= q.tol && (!eng || ev.clientX < mitte)) gm = { m: "l" };
    else if (Math.abs(ev.clientX - q.xb) <= q.tol) gm = { m: "r" };
    else if (ev.clientX > q.xa && ev.clientX < q.xb) gm = { m: "m", off: q.t - q.a, w: q.b - q.a };
    else { const w = q.b - q.a; gm = { m: "m", off: w / 2, w }; setzeW(q.t - w / 2, q.t + w / 2); }
    try { u.setPointerCapture(ev.pointerId); } catch (e) {} });
  u.addEventListener("pointermove", (ev) => { const q = lage(ev), mw = u.__c.minw;
    if (!gm) { u.style.cursor = Math.abs(ev.clientX - q.xa) <= q.tol || Math.abs(ev.clientX - q.xb) <= q.tol ? "ew-resize" : (ev.clientX > q.xa && ev.clientX < q.xb ? "grab" : "pointer"); return; }
    if (gm.m === "l") setzeW(Math.min(q.t, q.b - mw), q.b); else if (gm.m === "r") setzeW(q.a, Math.max(q.t, q.a + mw)); else setzeW(q.t - gm.off, q.t - gm.off + gm.w); });
  u.addEventListener("pointerup", () => { gm = null; }); u.addEventListener("pointercancel", () => { gm = null; });
  doppel(u, () => { if (u.__raf) { cancelAnimationFrame(u.__raf); u.__raf = null; } u.__c.std(); }); }

function zeichneZL(id) {
  const Q = ZL[id], jetzt = Date.now(), ende = zlEnde[id] ?? jetzt, x0 = ende - 48 * 36e5;
  const svgEl = $(id), W = Math.max(Math.round(svgEl.getBoundingClientRect().width) || 1000, 300), schmal = W < 600;
  const H = 34, T = 48, hoehe = T + Q.length * (H + 10) + 26;
  svgEl.setAttribute("viewBox", `0 0 ${W} ${hoehe}`);
  const L = 8, R = W - 8, X = (t) => L + (t - x0) / (ende - x0) * (R - L), y2 = T + Q.length * (H + 10);
  const hm = (t) => new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const tg = (t) => new Date(t).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
  const dau = (ms) => { const m = Math.round(ms / 6e4); return m >= 60 ? Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") + " min" : m + " min"; };
  let svg = "";
  svg += zlHimmel(id, x0, ende, L, R, T, y2, X, hm);
  Q.forEach(([name, codes, farben, zus], i) => {
    const y = T + i * (H + 10);
    svg += `<line x1="${L}" x2="${R}" y1="${y + H / 2}" y2="${y + H / 2}" stroke="#6b7280" stroke-width="1"/>`;   // dünne Linie je Zeile statt grauer Spur
    codes.forEach((c, k) => {
      for (const [a, b, lauf] of zlSeg[c] || []) {
        if (b <= x0 || a >= ende) continue;
        const aa = Math.max(a, x0), bb = Math.min(b, ende);
        // Tooltip (08.10.2026, Nutzer): Kennzahl (WP AZ, BWWP kWh) fett weiß auf schwarz in der Kopfzeile statt im Balken
        const kz = c === 'll' ? zlLlwp(a, b, lauf) : lauf ? '' : zlKurz(c, a);
        let info = lauf ? '' : zlInfo(c, a).replace(/^\n/, '');
        if (kz && c === 'wp') info = info.replace(/ · AZ -?[\d,.]+/, ''); else if (kz && c === 'bw') info = info.replace(/^-?[\d,.]+ kWh( · )?/, '');
        const tipH = `<b>${escH(name + (zus ? zus[k] : ""))}</b> ${tg(a)} ${hm(a)}–${lauf ? "läuft" : hm(b)} (${dau(b - a)})`
          + (kz ? ` <b style="color:#fff;background:#000;border:1px solid #52525b;padding:0 6px;border-radius:4px;margin-left:4px;white-space:nowrap">${kz}</b>` : "")
          + (info ? `<br><span style="color:#9ca3af">${escH(info)}</span>` : "");
        svg += `<rect x="${X(aa)}" y="${y + 6}" width="${Math.max(X(bb) - X(aa), 1.5)}" height="${H - 12}" fill="${farben[k]}" data-tip="${tipH.replace(/"/g, "&quot;")}"></rect>`;
      }
    });
  });
  svg += zlAchse(x0, ende, L, R, T, y2, schmal, X, tg);
  svgEl.innerHTML = svg;
  // 14-Tage-Leiste unter dem Feld: antippen/ziehen = Fenster dorthin (29.09.2026)
  const u = $(id + "_ueb");
  if (u) {
    const UW = Math.max(Math.round(u.getBoundingClientRect().width) || 1000, 300), UH = 6 + Q.length * 6;
    u.setAttribute("viewBox", `0 0 ${UW} ${UH + 18}`);
    const u0 = jetzt - 14 * 864e5, UX = (tt) => 8 + (tt - u0) / (jetzt - u0) * (UW - 16);
    let g = `<rect x="8" y="2" width="${UW - 16}" height="${UH}" fill="#27272a" rx="3"/>`;
    Q.forEach(([, codes, farben], i) => codes.forEach((c, k) => { for (const [a, b] of zlSeg[c] || []) { if (b < u0) continue;
      g += `<rect x="${UX(Math.max(a, u0))}" y="${5 + i * 6}" width="${Math.max(UX(b) - UX(Math.max(a, u0)), 1)}" height="4" fill="${farben[k]}"/>`; } }));
    for (let v = new Date(u0).setHours(24, 0, 0, 0); v < jetzt; v = tagPlus(v, 1)) { const dt = new Date(v);
      g += `<line x1="${UX(v)}" x2="${UX(v)}" y1="2" y2="${UH + 2}" stroke="#52525b"/>`;
      if (!schmal || dt.getDate() % 2 === 0) g += `<text x="${UX(v + 432e5)}" y="${UH + 15}" fill="#9ca3af" font-size="10" text-anchor="middle">${dt.getDate()}.${dt.getMonth() + 1}.</text>`; }
    g += `<rect x="${UX(x0)}" y="1" width="${UX(ende) - UX(x0)}" height="${UH + 2}" fill="#e5e7eb" fill-opacity="0.12" stroke="#e5e7eb" stroke-width="1.5" rx="3"/>`;
    u.innerHTML = g;
    if (!u.__zl) { u.__zl = true; let off = null;   // 30.09.2026: im Rahmen ziehen = verschieben, daneben tippen = dorthin springen
      const zeit = (ev) => { const r = u.getBoundingClientRect(), j2 = Date.now(), v0 = j2 - 14 * 864e5; return v0 + ((ev.clientX - r.left) / r.width * UW - 8) / (UW - 16) * (j2 - v0); };
      const setze = (e2) => { const j2 = Date.now(), erst = Math.min(...Object.values(zlSeg).flat().map((s) => s[0]), j2);
        e2 = Math.min(Math.max(e2, j2 - 13 * 864e5, erst + 48 * 36e5), j2); zlEnde[id] = e2 >= j2 - 30 * 6e4 ? null : e2;
        const b = $(id + "_jetzt"); if (b) b.hidden = zlEnde[id] === null;
        if (!u.__raf) u.__raf = requestAnimationFrame(() => { u.__raf = null; zeichneZL(id); }); };
      u.addEventListener("pointerdown", (ev) => { const tt = zeit(ev), e = zlEnde[id] ?? Date.now();
        if (tt >= e - 48 * 36e5 && tt <= e) off = e - tt; else { off = 24 * 36e5; setze(tt + off); }
        try { u.setPointerCapture(ev.pointerId); } catch (e) {} });
      u.addEventListener("pointermove", (ev) => { if (off !== null) { const e = zlEnde[id] ?? Date.now(), n = zeit(ev) + off; if (Math.abs(n - e) > 6e4) setze(n); } });
      u.addEventListener("pointerup", () => { off = null; }); u.addEventListener("pointercancel", () => { off = null; });
      doppel(u, () => { if (u.__raf) { cancelAnimationFrame(u.__raf); u.__raf = null; } zlEnde[id] = null; const b = $(id + "_jetzt"); if (b) b.hidden = true; zeichneZL(id); }); }
  }
  if (id === "zeitleiste2") try { fwTorteFremd(id, GER_TORTE, x0, Math.min(ende, Date.now())); } catch (e) { console.warn("ger-torte", e); }
  // Ziehen/Wischen im Feld verschiebt das Fenster (29.09.2026), begrenzt auf Datenbeginn und jetzt
  if (!svgEl.__zl) {
    svgEl.__zl = true; svgEl.style.touchAction = "pan-y"; svgEl.style.cursor = "grab"; let dr = null;
    svgEl.addEventListener("pointerdown", (ev) => { dr = { x: ev.clientX, ende: zlEnde[id] ?? Date.now(), moved: false }; try { svgEl.setPointerCapture(ev.pointerId); } catch (e) {} });
    svgEl.addEventListener("pointermove", (ev) => { if (!dr) return; const dx = ev.clientX - dr.x; if (Math.abs(dx) > 5) dr.moved = true; if (!dr.moved) return;
      const breite = svgEl.getBoundingClientRect().width - 16, jetzt2 = Date.now();
      const erst = Math.min(...Object.values(zlSeg).flat().map((s) => s[0]), jetzt2);
      const e2 = Math.min(Math.max(dr.ende - dx / breite * 48 * 36e5, erst + 48 * 36e5, jetzt2 - 14 * 864e5), jetzt2);
      zlEnde[id] = e2 >= jetzt2 - 6e4 ? null : e2; const b = $(id + "_jetzt"); if (b) b.hidden = zlEnde[id] === null;
      if (!svgEl.__raf) svgEl.__raf = requestAnimationFrame(() => { svgEl.__raf = null; zeichneZL(id); }); });
    const aus = () => { dr = null; };
    svgEl.addEventListener("pointerup", aus); svgEl.addEventListener("pointercancel", aus);
    doppel(svgEl, () => { if (svgEl.__raf) { cancelAnimationFrame(svgEl.__raf); svgEl.__raf = null; } zlEnde[id] = null; const b = $(id + "_jetzt"); if (b) b.hidden = true; zeichneZL(id); });
    const b = $(id + "_jetzt"); if (b) b.addEventListener("click", () => { zlEnde[id] = null; b.hidden = true; zeichneZL(id); });
  }
}


// ---------- Woher kommt der Strom (29.09.2026) ----------
// d.hk = 10-min-Mittel 48 h [Unix-s, Haus W, Akku W (+ = laden), Netz W (+ = Bezug)]. Oben Anteile PV/Akku/Netz am Haus,
// unten Akku lädt / Einspeisung. Gleicher Rahmen wie die Zeitleisten (Dämmerung, Sonnenkurve), Tooltips per <title>.
const HK_F = { pv: "#facc15", akku: "#3b82f6", netz: "#f97316", laden: "#93c5fd", einsp: "#22c55e" };
let hkDaten = [];
function zeigeHerkunft(d) {
  // wie Dashboard: gleitendes 30-min-Mittel (3 × 10 min), Anteile < 8 % weg, Rest auf 5 % gerundet; unten erst ab 150 W
  const roh = (d.hk || []).slice().sort((x, y) => x[0] - y[0]);
  hkDaten = roh.map((v, i) => {
    const f = roh.filter((w, j) => Math.abs(j - i) <= 1 && Math.abs(w[0] - v[0]) <= 600);
    const mw = (k) => f.reduce((x, w) => x + (w[k] || 0), 0) / f.length;
    const h = Math.max(mw(1), 0), batt = mw(2), netz = mw(3), pvg = Math.max(mw(4), 0);
    // Aufteilung wie packages/haus_herkunft.yaml (04.10.2026): Akku = Rest nach PV, also AC-seitig nach Wandlerverlust
    const n = Math.min(Math.max(netz, 0), h), lad = Math.max(batt, 0), na = Math.min(Math.max(netz - h, 0), lad);
    const pvh = Math.min(h - n, Math.max(pvg - (lad - na) - Math.max(-netz, 0), 0));
    let q = [pvh, Math.max(h - n - pvh, 0), n]; const s = q[0] + q[1] + q[2];
    if (s > 0) { q = q.map((x) => (x / s < 0.08 ? 0 : x)); const s2 = q.reduce((x, y) => x + y, 0) || 1; q = q.map((x) => Math.round(x / s2 * 20) / 20 * s); }
    const laden = batt >= 150 ? batt : 0, einsp = -netz >= 150 ? -netz : 0;
    return [v[0] * 1000, q[0], q[1], q[2], laden, einsp, h, pvg, v[5] ? 36e5 : 6e5];   // ältere Tage Stundenmittel (30.09.2026)
  });
  if ($("herkunft")) zeichneHK();
}
function zeichneHK() {
  const svgEl = $("herkunft"), W = Math.max(Math.round(svgEl.getBoundingClientRect().width) || 1000, 300), schmal = W < 600;
  // blätterbar (30.09.2026): 14 Tage geladen, Standard 48 h bis jetzt; Leiste darunter mit Griffen, Ziehen im Feld, Doppeltippen = Standard
  const jetzt = Date.now(), lo = hkDaten.length ? Math.min(hkDaten[0][0], jetzt - 48 * 36e5) : jetzt - 48 * 36e5, hw = window.__hkWin || { live: true, br: 48 * 36e5 };
  const br = Math.min(Math.max(hw.br, 3 * 36e5), jetzt - lo), ende = hw.live ? jetzt : Math.min(Math.max(hw.bis, lo + br), jetzt), x0 = ende - br;
  window.__hkX = [x0, ende, lo];
  const T = 48, y2 = T + 88, L = 8, R = W - 8;
  svgEl.setAttribute("viewBox", `0 0 ${W} ${y2 + 26}`);
  const X = (t) => L + (t - x0) / (ende - x0) * (R - L);
  const hm = (t) => new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const tg = (t) => new Date(t).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
  const kw = (w) => (w / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " kW";
  const L1 = [T + 6, T + 28], L2 = [T + 50, T + 72], p =   // gleich dick wie die anderen Zeitleisten
    { pv: "", akku: "", netz: "", laden: "", einsp: "" };
  let svg = zlHimmel("herkunft", x0, ende, L, R, T, y2, X, hm), tips = "";
  for (const [y0, y1] of [L1, L2]) svg += `<line x1="${L}" x2="${R}" y1="${(y0 + y1) / 2}" y2="${(y0 + y1) / 2}" stroke="#6b7280" stroke-width="1"/>`;
  const r = (k, a, b, y0, y1) => { if (y1 - y0 > 0.2) p[k] += `M${a.toFixed(1)} ${y0.toFixed(1)}H${b.toFixed(1)}V${y1.toFixed(1)}H${a.toFixed(1)}Z`; };
  for (const [t, pv, akku, netz, laden, einsp, haus, pvg, dur] of hkDaten) {
    if (t + dur < x0 || t > ende) continue;
    const a = Math.max(X(t), L), b = Math.min(X(t + dur) + 0.6, R); if (b <= a) continue;
    const s = pv + akku + netz;
    if (s > 20) { let y = L1[1]; for (const [k, v] of [["pv", pv], ["akku", akku], ["netz", netz]]) { const dy = v / s * (L1[1] - L1[0]); r(k, a, b, y - dy, y); y -= dy; } }
    const u = laden + einsp;
    if (u > 0) { let y = L2[1]; for (const [k, v] of [["laden", laden], ["einsp", einsp]]) { const dy = v / u * (L2[1] - L2[0]); r(k, a, b, y - dy, y); y -= dy; } }
    const pz = (v) => (s > 0 ? " (" + Math.round(v / s * 100) + " %)" : "");
    tips += `<rect x="${a}" y="${L1[0]}" width="${b - a}" height="${L2[1] - L1[0]}" fill="transparent"><title>${tg(t)} ${hm(t)} · Haus ${kw(haus)}\nPV ${kw(pv)}${pz(pv)} · Akku ${kw(akku)}${pz(akku)} · Netz ${kw(netz)}${pz(netz)}${laden > 0 ? "\nAkku lädt " + kw(laden) + " (aus " + (pvg >= laden * 0.8 ? "PV" : pvg > 100 ? "PV + Netz" : "Netz") + ", PV gesamt " + kw(pvg) + ")" : ""}${einsp > 0 ? "\nEinspeisung " + kw(einsp) : ""}\n${dur > 6e5 ? "Stundenmittel" : "30-min-Mittel"}</title></rect>`;
  }
  for (const k of Object.keys(p)) if (p[k]) svg += `<path d="${p[k]}" fill="${HK_F[k]}" shape-rendering="crispEdges"/>`;
  svg += zlAchse(x0, ende, L, R, T, y2, schmal, X, tg) + tips;
  svgEl.innerHTML = svg;
  const hkSetze = (a, b) => { const j = Date.now(); window.__hkWin = { live: b >= j - 6e4, br: b - a, bis: b }; zeichneHK(); };
  const hkStd = () => { window.__hkWin = { live: true, br: 48 * 36e5 }; zeichneHK(); };
  try { fwTorteFremd("herkunft", HK_TORTE, x0, Math.min(ende, Date.now())); } catch (e) { console.warn("hk-torte", e); }
  let u = $("herkunft_ueb");
  if (!u) { u = document.createElementNS("http://www.w3.org/2000/svg", "svg"); u.id = "herkunft_ueb"; u.setAttribute("class", "zeitleiste zl-ueb");
    u.style.cssText = "display:block;width:100%;height:auto;margin-top:4px"; svgEl.after(u);
    // Ziehen im Feld verschiebt (wie Zeitleisten), Doppeltippen = Standard
    svgEl.style.touchAction = "pan-y"; svgEl.style.cursor = "grab"; let dr = null;
    svgEl.addEventListener("pointerdown", (ev) => { const [a, b] = window.__hkX; dr = { x: ev.clientX, a, b, moved: false }; });
    svgEl.addEventListener("pointermove", (ev) => { if (!dr) return; const dx = ev.clientX - dr.x; if (Math.abs(dx) > 5) dr.moved = true; if (!dr.moved) return;
      const r = svgEl.getBoundingClientRect(), k = (dr.b - dr.a) / (r.width - 16), lo2 = window.__hkX[2], j = Date.now();
      let b = Math.min(Math.max(dr.b - dx * k, lo2 + (dr.b - dr.a)), j); window.__hkWin = { live: b >= j - 6e4, br: dr.b - dr.a, bis: b };
      if (!svgEl.__raf) svgEl.__raf = requestAnimationFrame(() => { svgEl.__raf = null; zeichneHK(); }); });
    const aus = () => { dr = null; }; svgEl.addEventListener("pointerup", aus); svgEl.addEventListener("pointercancel", aus); svgEl.addEventListener("pointerleave", aus);
    doppel(svgEl, () => { if (svgEl.__raf) { cancelAnimationFrame(svgEl.__raf); svgEl.__raf = null; } hkStd(); }); }
  leiste(u, { lo, hi: jetzt, a: x0, b: ende, minw: 3 * 36e5, UH: 24,
    inhalt: (UX, UW, UH) => { let g = "";
      for (const [t, pv, akku, netz, , , , , dur] of hkDaten) { const s = pv + akku + netz; if (s <= 20) continue; const x = UX(t), w = Math.max(UX(t + dur) - x, 0.8); let y = UH + 1;
        for (const [k, v] of [["pv", pv], ["akku", akku], ["netz", netz]]) { const dy = v / s * (UH - 4); if (dy > 0.2) g += `<rect x="${x.toFixed(1)}" y="${(y - dy).toFixed(1)}" width="${w.toFixed(1)}" height="${dy.toFixed(1)}" fill="${HK_F[k]}"/>`; y -= dy; } }
      for (let v = new Date(lo).setHours(24, 0, 0, 0); v < jetzt; v = tagPlus(v, 1)) { const dt = new Date(v);
        g += `<line x1="${UX(v)}" x2="${UX(v)}" y1="2" y2="${UH + 2}" stroke="#18181b" stroke-width="1"/>`;
        if (UW > 600 || dt.getDate() % 2 === 0) g += `<text x="${UX(v + 432e5)}" y="${UH + 15}" fill="#9ca3af" font-size="10" text-anchor="middle">${dt.getDate()}.${dt.getMonth() + 1}.</text>`; }
      return g; },
    setze: hkSetze, std: hkStd });
}

// ---------- PV-Prognose (VRM) + Ist, vorgestern bis übermorgen ----------
function zeigePrognose(d) {
  const pr = d.pr || [], pi = d.pi || [], pz = d.pz || {};
  const f = (v, n = 1) => (v === undefined || v === null || isNaN(parseFloat(v))) ? "–" : zahl(parseFloat(v), n);
  // Tabelle + Hinweis
  const m = parseFloat(pz.morgen), rest = parseFloat(pz.rest);
  let spitze = "mittags";
  if (pz.spitze_morgen && !isNaN(Date.parse(pz.spitze_morgen)))
    spitze = new Date(pz.spitze_morgen).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr";
  let hinweis = "⛅ Morgen mittelmäßig – große Verbraucher in die Mittagsstunden legen.";
  if (m >= 18) hinweis = `☀️ <b>Morgen sonnig</b> – Wäsche, Trockner & Spülmaschine am besten mittags (Spitze ${spitze}).`;
  else if (m < 8) hinweis = `☁️ <b>Morgen wenig Sonne</b> – große Verbraucher lieber heute laufen lassen${rest >= 5 ? " (heute noch " + f(rest) + " kWh)" : ""}.`;
  $("progtext").innerHTML = `<table class="tab"><tr><th></th><th>PV erwartet</th><th>davon noch</th><th>bisher</th><th>Verbrauch </th></tr>`
    + `<tr><td><b>Heute</b></td><td><b>${f(pz.heute)} kWh</b></td><td>${f(pz.rest)}</td><td>${f(pz.ist)}</td><td>${f(pz.vb_heute, 0)}</td></tr>`
    + `<tr><td><b>Morgen</b></td><td><b>${f(pz.morgen)} kWh</b></td><td></td><td></td><td>${f(pz.vb_morgen, 0)}</td></tr></table>`
    + `<p class="hinweis">${hinweis}</p>`;
  // Kurve (30.09.2026: blätterbar −4 … +7 Tage, Standard vorgestern … übermorgen; Ziehen im Feld / Tagesleiste darunter,
  // Doppelklick = Standard). Messwerte durchgezogen, Prognosen ab jetzt kräftig gestrichelt, Vergangenheit blass.
  window.__progD = d;
  const W = 1000, H = 330, L = 44, R = 956, T = 30, B = 290;   // T 12 → 30 (28.11.2026: Platz für Sonnenbogen)
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const LO = tagPlus(t0.getTime(), -4), HI = tagPlus(t0.getTime(), 8), FEN = 5 * 864e5;
  if (!window.__progWin) window.__progWin = { std: true, von: 0, breite: FEN };
  // Breite variabel (Griffe am Rahmen der Tagesleiste, 30.09.2026): 12 h … ganzer Bereich
  // 08.10.2026 (Nutzer, wie Dashboard): iPhone hochkant Standard heute + morgen, sonst 5 Tage
  const HOCH = window.matchMedia("(max-width: 767px) and (orientation: portrait)");
  if (!window.__progMq) { window.__progMq = true; HOCH.addEventListener("change", () => { if (window.__progWin && window.__progWin.std && window.__progD) zeigePrognose(window.__progD); }); }
  const BR = window.__progWin.std ? (HOCH.matches ? 2 * 864e5 : FEN) : Math.min(Math.max(window.__progWin.breite || FEN, 12 * 36e5), HI - LO);
  let x0 = window.__progWin.std ? t0.getTime() - (HOCH.matches ? 0 : 2 * 864e5) : window.__progWin.von;
  x0 = Math.min(Math.max(x0, LO), HI - BR); const x1 = x0 + BR; window.__progX = [x0, x1];
  const X = (t) => L + (t - x0) / (x1 - x0) * (R - L);
  const halb = 18e5, jetzt = Date.now(), h0 = Math.floor(jetzt / 36e5) * 36e5;
  const fp = pr.filter((p) => p[0] + halb >= x0 - 36e5 && p[0] + halb <= x1 + 36e5);
  const ip = pi.filter((p) => p[0] + halb >= x0 - 36e5 && p[0] + halb <= x1 + 36e5);
  let max = 1;
  fp.forEach((p) => { max = Math.max(max, p[1] / 1000, p[2] / 1000); });
  ip.forEach((p) => { max = Math.max(max, p[1], p[2]); });
  max = Math.ceil(max);
  const Y = (v) => B - v / max * (B - T), Ys = (v) => B - v / 100 * (B - T);
  const linie = (pts) => pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1)).join("");
  let svg = `<defs><clipPath id="pkclip"><rect x="${L}" y="0" width="${R - L}" height="${B + 1}"/></clipPath></defs>`;
  // 28.11.2026 (Nutzer): Tag/Nacht wie Dashboard
  const hmT = (t) => new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  svg += zlHimmel("progk", x0, x1, L, R, T + 10, B, X, hmT);
  for (let i = 0; i <= max; i += (max > 6 ? 2 : 1))
    svg += `<line x1="${L}" x2="${R}" y1="${Y(i)}" y2="${Y(i)}" stroke="#374151" stroke-dasharray="3 4"/>`
      + `<text x="${L - 6}" y="${Y(i) + 4}" fill="#9ca3af" font-size="12" text-anchor="end">${i}</text>`;
  for (let v = 0; v <= 100; v += 20)
    svg += `<text x="${R + 6}" y="${Ys(v) + 4}" fill="#9ca3af" font-size="12">${v}</text>`;
  svg += `<text x="${L - 6}" y="${T - 2}" fill="#9ca3af" font-size="11" text-anchor="end">kW</text>`
    + `<text x="${R + 6}" y="${T - 2}" fill="#9ca3af" font-size="11">%</text>`;
  const tage = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  { const m0 = new Date(x0); m0.setHours(0, 0, 0, 0);
    for (let t = m0.getTime(); t <= x1; t = tagPlus(t, 1)) {
      if (t >= x0) svg += `<line x1="${X(t)}" x2="${X(t)}" y1="${T}" y2="${B}" stroke="#4b5563"/>`;
      const a = Math.max(t, x0), b = Math.min(tagPlus(t, 1), x1), dt = new Date(t);
      if (X(b) - X(a) > 60) svg += `<text x="${(X(a) + X(b)) / 2}" y="${B + 22}" fill="${t === t0.getTime() ? '#e5e7eb' : '#9ca3af'}" font-size="13" ${t === t0.getTime() ? 'font-weight="700"' : ''} text-anchor="middle">${tage[dt.getDay()]} ${dt.getDate()}.${dt.getMonth() + 1}.</text>`;
    } }
  let g = ""; const KZ = [], KZt = (arr) => arr.filter((p) => p[1] !== null && p[1] !== undefined);
  if (ip.length) KZ.push({ n: "PV", f: "#f59e0b", e: "kW", d: 2, p: KZt(ip.map((p) => [p[0] + halb, p[1]])) },
    { n: "Verbrauch", f: "#ef4444", e: "kW", d: 2, p: KZt(ip.map((p) => [p[0] + halb, p[2]])) },
    { n: "Akku", f: "#3b82f6", e: "%", d: 0, p: KZt(ip.map((p) => [p[0] + halb, p[3]])) });
  const flaeche = (idx, farbe, deck) => {
    if (!ip.length) return "";
    const pts = ip.map((p) => [X(p[0] + halb), Y(p[idx])]);
    return `<path d="${linie(pts)}L${pts[pts.length - 1][0]},${B}L${pts[0][0]},${B}Z" fill="${farbe}" fill-opacity="${deck}"/>`
      + `<path d="${linie(pts)}" fill="none" stroke="${farbe}" stroke-width="2"/>`;
  };
  g += flaeche(2, "#ef4444", 0.25) + flaeche(1, "#f59e0b", 0.35);
  // Prognose geteilt: Vergangenheit dünn/blass, ab der laufenden Stunde kräftig
  const zwei = (pts, farbe, blass, breite) => {
    const alt = pts.filter((p) => p[0] < h0 + 36e5), neu = pts.filter((p) => p[0] + 36e5 >= h0);
    let s = "";
    if (alt.length > 1) s += `<path d="${linie(alt.map((p) => [X(p[0] + halb), Y(p[1])]))}" fill="none" stroke="${blass}" stroke-width="1.2" stroke-dasharray="4 4"/>`;
    if (neu.length > 1) s += `<path d="${linie(neu.map((p) => [X(p[0] + halb), Y(p[1])]))}" fill="none" stroke="${farbe}" stroke-width="${breite}" stroke-dasharray="7 5"/>`;
    return s;
  };
  if (fp.length) {
    g += zwei(fp.map((p) => [p[0], p[2] / 1000]), "#f87171", "#7f3b3b", 2);
    { const em = new Map();
      (d.va || []).forEach((p) => { if (p[0] < h0) em.set(p[0], p[1]); });
      (d.ve || []).forEach((p) => { if (p[0] >= h0) em.set(p[0], p[1]); });
      const ep = [...em.entries()].sort((a, b) => a[0] - b[0]).filter((p) => p[0] + halb >= x0 - 36e5 && p[0] + halb <= x1 + 36e5).map((p) => [p[0], p[1] / 1000]);
      g += zwei(ep, "#22c55e", "#1f6b3a", 2); KZ.push({ n: "Verbrauch Prognose eigen", f: "#22c55e", e: "kW", d: 2, p: ep.map((p) => [p[0] + halb, p[1]]) }); }
    g += zwei(fp.map((p) => [p[0], p[1] / 1000]), "#fbbf24", "#7c6320", 2.5);
    KZ.push({ n: "PV Prognose", f: "#fbbf24", e: "kW", d: 2, p: fp.map((p) => [p[0] + halb, p[1] / 1000]) },
      { n: "Verbrauch Prognose Victron", f: "#f87171", e: "kW", d: 2, p: fp.map((p) => [p[0] + halb, p[2] / 1000]) });
  }
  if (ip.length) g += `<path d="${linie(ip.map((p) => [X(p[0] + halb), Ys(p[3])]))}" fill="none" stroke="#3b82f6" stroke-width="2.5"/>`;
  // Akku-Prognose nur Zukunft (wie im Dashboard): PV-Prognose (heute mit Tageskorrektur) − eigene Verbrauchsprognose d.ve
  // (sonst VRM), 30 kWh, Wirkungsgrad 0,95 je Richtung, Reserve live; gestrichelt hellblau
  {
    const s = d.s || {}, soc = num(s, "sensor.venus_dc_batterie_ladestand"), res = num(s, "sensor.venus_aktiver_soc_grenzwert") ?? 50;
    const pvm = new Map(pr.map((p) => [p[0], p[1]])), ve = d.ve || [], vbm = new Map(ve.length >= 24 ? ve : pr.map((p) => [p[0], p[2]]));
    if (soc !== null) {
      const cap = 30, eta = 0.95, emin = res / 100 * cap, jn = jetzt, tt0 = new Date(); tt0.setHours(0, 0, 0, 0);
      let prog = 0; for (const [t, w] of pvm) if (t >= tt0.getTime() && t < h0) prog += w || 0; prog += (pvm.get(h0) || 0) * ((jn - h0) / 36e5);
      const ist = Math.max(num(s, "sensor.pv_ertrag_heute") ?? 0, num(s, "sensor.pv_ertrag_tag_max") ?? 0);
      const morgen = tt0.getTime() + 864e5; let tag = 0; for (const [t, w] of pvm) if (t >= tt0.getTime() && t < morgen) tag += w || 0;
      // gewichtet mit dem vergangenen Anteil der Tages-PV (30.09.2026)
      const k0 = prog >= 2000 ? Math.min(Math.max(ist * 1000 / prog, 0.5), 1.3) : 1, k = 1 + (k0 - 1) * (tag > 0 ? Math.min(prog / tag, 1) : 0);
      let e = soc / 100 * cap; const pts = [[X(jn), Ys(soc)]], akt = [[jn, soc]];
      for (let i = 0; i < 192; i++) { const ms = h0 + i * 36e5, l = i === 0 ? (h0 + 36e5 - jn) / 36e5 : 1; if (!vbm.has(ms) || ms > x1 + 36e5) break;
        const dd = ((pvm.get(ms) || 0) * (ms < morgen ? k : 1) - (vbm.get(ms) || 0)) / 1000 * l;
        e = dd >= 0 ? Math.min(e + dd * eta, cap) : Math.max(e + dd / eta, emin); pts.push([X(ms + 36e5), Ys(e / cap * 100)]); akt.push([ms + 36e5, e / cap * 100]); }
      if (akt.length > 1) KZ.push({ n: "Akku Prognose", f: "#93c5fd", e: "%", d: 0, gap: 90 * 6e4, p: akt });
      if (pts.length > 1) g += `<path d="${linie(pts)}" fill="none" stroke="#93c5fd" stroke-width="2.2" stroke-dasharray="7 5"/>`;
    }
  }
  if (jetzt > x0 && jetzt < x1) g += `<line x1="${X(jetzt)}" x2="${X(jetzt)}" y1="${T}" y2="${B}" stroke="#9ca3af" stroke-dasharray="4 4"/>`;
  svg += `<g clip-path="url(#pkclip)">${g}</g>`;
  const el = $("progkurve");
  el.innerHTML = svg;
  kreuz(el, { L, R, T, B, x0, x1, reihen: KZ });
  // Tagesleiste darunter: PV je Tag (gemessen kräftig, Prognose hell gestrichelt), Verbrauch roter Strich, Rahmen = Ausschnitt
  { const tg = (arr, idx, f, nur) => { const o = {}; for (const p of arr) { if (nur && !nur(p[0])) continue; const dt = new Date(p[0]); const k = dt.getFullYear() * 1e4 + (dt.getMonth() + 1) * 100 + dt.getDate();
        o[k] = (o[k] || 0) + (p[idx] || 0) * f; } return o; };
    const key = (t) => { const dt = new Date(t); return dt.getFullYear() * 1e4 + (dt.getMonth() + 1) * 100 + dt.getDate(); };
    const pvI = tg(pi, 1, 1), vbI = tg(pi, 2, 1), pvP = tg(pr, 1, 0.001), vbP = tg(d.ve || [], 1, 0.001);
    const UW = 1000, UH = 34, U = (t) => 8 + (t - LO) / (HI - LO) * (UW - 16), heute = t0.getTime();
    const tl = []; for (let t = LO; t < HI; t = tagPlus(t, 1)) tl.push(t);
    const pvW = (t) => { const k = key(t), a = pvI[k] ?? 0, p = pvP[k] ?? 0; return t < heute ? [a, 0] : t === heute ? [a, Math.max(p - a, 0)] : [0, p]; };
    const vbW = (t) => { const k = key(t); return t < heute ? vbI[k] : (vbP[k] ?? vbI[k]); };
    let mx = 10; tl.forEach((t) => { const [a, b] = pvW(t); mx = Math.max(mx, a + b, vbW(t) || 0); });
    const UY = (v) => 2 + UH - v / mx * UH, bw = (UW - 16) / tl.length - 4;
    let u = `<rect x="8" y="2" width="${UW - 16}" height="${UH}" rx="3" fill="#27272a"/>`;
    tl.forEach((t) => { const x = U(t) + 2, [a, b] = pvW(t), v = vbW(t), dt = new Date(t);
      if (a > 0) u += `<rect x="${x}" y="${UY(a)}" width="${bw}" height="${UH + 2 - UY(a)}" fill="#f59e0b"/>`;
      if (b > 0) u += `<rect x="${x}" y="${UY(a + b)}" width="${bw}" height="${UY(a) - UY(a + b)}" fill="#fbbf24" fill-opacity="0.35" stroke="#fbbf24" stroke-opacity="0.7" stroke-dasharray="2 2"/>`;
      if (v) u += `<line x1="${x}" x2="${x + bw}" y1="${UY(v)}" y2="${UY(v)}" stroke="#ef4444" stroke-width="2" ${t > heute ? 'stroke-dasharray="3 2"' : ''}/>`;
      u += `<text x="${x + bw / 2}" y="${UH + 17}" fill="${t === heute ? '#e5e7eb' : '#9ca3af'}" font-size="12" ${t === heute ? 'font-weight="700"' : ''} text-anchor="middle">${tage[dt.getDay()]} ${dt.getDate()}.</text>`; });
    u += `<line x1="${U(jetzt)}" x2="${U(jetzt)}" y1="1" y2="${UH + 3}" stroke="#e5e7eb" stroke-width="1.5"/>`;
    u += `<rect x="${U(x0)}" y="1" width="${U(x1) - U(x0)}" height="${UH + 2}" rx="3" fill="#e5e7eb" fill-opacity="0.10" stroke="#e5e7eb" stroke-width="1.5"/>`;
    u += griffe(U(x0), U(x1), UH);   // gelbe Griffe = zoombar
    let ub = $("progueb");
    if (!ub) { ub = document.createElementNS("http://www.w3.org/2000/svg", "svg"); ub.id = "progueb"; ub.setAttribute("viewBox", "0 0 1000 58");
      ub.style.cssText = "display:block;width:100%;height:auto;margin-top:4px;cursor:pointer;touch-action:none"; el.after(ub);
      // Griffe (30.09.2026): Rand des Rahmens ziehen = schmaler/breiter (zoomen), im Rahmen ziehen = verschieben, daneben tippen = springen
      let gm = null; const MINW = 12 * 36e5;
      const lage = (ev) => { const r = ub.getBoundingClientRect(), tt0 = new Date(); tt0.setHours(0, 0, 0, 0);
        const lo = tagPlus(tt0.getTime(), -4), hi = tagPlus(tt0.getTime(), 8), [a, b] = window.__progX;
        const zt = (x) => lo + ((x - r.left) / r.width * 1000 - 8) / (1000 - 16) * (hi - lo), xt = (t) => r.left + (8 + (t - lo) / (hi - lo) * (1000 - 16)) / 1000 * r.width;
        return { t: zt(ev.clientX), a, b, xa: xt(a), xb: xt(b), tol: ev.pointerType === "touch" ? 18 : 8 }; };
      const setze = (von, bis) => { window.__progWin = { std: false, von, breite: bis - von };
        if (!ub.__raf) ub.__raf = requestAnimationFrame(() => { ub.__raf = null; zeigePrognose(window.__progD); }); };
      ub.addEventListener("pointerdown", (ev) => { const q = lage(ev), mitte = (q.xa + q.xb) / 2, schmal = q.xb - q.xa < 3 * q.tol;
        if (Math.abs(ev.clientX - q.xa) <= q.tol && (!schmal || ev.clientX < mitte)) gm = { m: "l" };
        else if (Math.abs(ev.clientX - q.xb) <= q.tol) gm = { m: "r" };
        else if (ev.clientX > q.xa && ev.clientX < q.xb) gm = { m: "m", off: q.t - q.a, w: q.b - q.a };
        else { const w = q.b - q.a; gm = { m: "m", off: w / 2, w }; setze(q.t - w / 2, q.t + w / 2); }
        try { ub.setPointerCapture(ev.pointerId); } catch (e) {} });
      ub.addEventListener("pointermove", (ev) => { const q = lage(ev);
        if (!gm) { ub.style.cursor = Math.abs(ev.clientX - q.xa) <= q.tol || Math.abs(ev.clientX - q.xb) <= q.tol ? "ew-resize" : (ev.clientX > q.xa && ev.clientX < q.xb ? "grab" : "pointer"); return; }
        if (gm.m === "l") setze(Math.min(q.t, q.b - MINW), q.b);
        else if (gm.m === "r") setze(q.a, Math.max(q.t, q.a + MINW));
        else setze(q.t - gm.off, q.t - gm.off + gm.w); });
      ub.addEventListener("pointerup", () => { gm = null; }); ub.addEventListener("pointercancel", () => { gm = null; });
      doppel(ub, () => { if (ub.__raf) { cancelAnimationFrame(ub.__raf); ub.__raf = null; } window.__progWin = { std: true, von: 0, breite: FEN }; zeigePrognose(window.__progD); }); }
    ub.innerHTML = u; }
  // Ziehen im Feld (einmalig anmelden)
  if (!el.__drag) { el.__drag = true; el.style.touchAction = "pan-y"; el.style.cursor = "grab";
    let dr = null;
    el.addEventListener("pointerdown", (ev) => { const [a, b] = window.__progX; dr = { x: ev.clientX, von: a, br: b - a, moved: false }; });
    el.addEventListener("pointermove", (ev) => { if (!dr) return; const dx = ev.clientX - dr.x; if (Math.abs(dx) > 5) dr.moved = true; if (!dr.moved) return;
      const r = el.getBoundingClientRect(), pw = r.width * (956 - 44) / 1000;
      window.__progWin = { std: false, von: dr.von - dx / pw * dr.br, breite: dr.br };
      if (!el.__raf) el.__raf = requestAnimationFrame(() => { el.__raf = null; zeigePrognose(window.__progD); }); });
    const ende = () => { dr = null; };
    el.addEventListener("pointerup", ende); el.addEventListener("pointerleave", ende); el.addEventListener("pointercancel", ende);
    doppel(el, () => { if (el.__raf) { cancelAnimationFrame(el.__raf); el.__raf = null; } window.__progWin = { std: true, von: 0, breite: FEN }; zeigePrognose(window.__progD); }); }
}

// ---------- Temperaturen innen/außen + Vorhersage, vorgestern bis übermorgen ----------
function zeigeTemperaturen(d) {
  const pi = (d.pi || []).filter((p) => p.length >= 6), wt = d.wt || [];
  const L = 44, R = 956, T = 26, B = 260;
  const t0 = new Date(); t0.setHours(0, 0, 0, 0); const x0 = t0.getTime() - 2 * 864e5, x1 = x0 + 5 * 864e5;
  const X = (t) => L + (t - x0) / (x1 - x0) * (R - L), halb = 18e5;
  const ip = pi.filter((p) => p[0] + halb >= x0 && p[0] + halb <= x1);
  const jetzt = Date.now();
  // Vorhersage an den gemessenen Wert angeglichen (30.09.2026): Abweichung jetzt, klingt über 12 h ab (met.no nachts 3,5–5 K zu warm)
  const ist = num(d.s || {}, "sensor.cmi_t_aussen");
  const wv = wt.filter((p) => p[0] <= jetzt), wn = wt.filter((p) => p[0] > jetzt && p[0] <= x1);
  const pj = wv.length && wn.length ? wv[wv.length - 1][1] + (wn[0][1] - wv[wv.length - 1][1]) * (jetzt - wv[wv.length - 1][0]) / (wn[0][0] - wv[wv.length - 1][0]) : null;
  const off = ist !== null && pj !== null ? ist - pj : 0;
  const fp = (ist !== null ? [[jetzt, ist]] : []).concat(wn.map(([t, w]) => [t, w + off * Math.max(0, 1 - (t - jetzt) / 432e5)]));
  const werte = ip.flatMap((p) => [p[4], p[5]]).concat(fp.map((p) => p[1])).filter((v) => typeof v === "number");
  if (!werte.length) { $("tempkurve").innerHTML = ""; return; }
  const lo = Math.min(0, Math.floor(Math.min(...werte) / 5) * 5), hi = Math.max(30, Math.ceil(Math.max(...werte) / 5) * 5);   // ab 0 °C (29.09.2026)
  const Y = (v) => B - (v - lo) / (hi - lo || 1) * (B - T);
  const linie = (pts) => pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1)).join("");
  // 28.11.2026 (Nutzer): Tag/Nacht wie Dashboard („Dämmerung“ + Sonnenbogen)
  const hmT = (t) => new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  let svg = zlHimmel("tempk", x0, x1, L, R, T + 10, B, X, hmT);
  for (let v = lo; v <= hi; v += 5)
    svg += `<line x1="${L}" x2="${R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#374151" stroke-dasharray="3 4"/>`
      + `<text x="${L - 6}" y="${Y(v) + 4}" fill="#9ca3af" font-size="12" text-anchor="end">${v}</text>`;
  svg += `<text x="${L - 6}" y="${T - 12}" fill="#9ca3af" font-size="11" text-anchor="end">°C</text>`;
  const tage = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  for (let i = 0; i <= 5; i++) {
    const t = x0 + i * 864e5, dt = new Date(t);
    svg += `<line x1="${X(t)}" x2="${X(t)}" y1="${T}" y2="${B}" stroke="#4b5563"/>`;
    if (i < 5) svg += `<text x="${X(t + 432e5)}" y="${B + 22}" fill="#9ca3af" font-size="13" text-anchor="middle">${tage[dt.getDay()]} ${dt.getDate()}.${dt.getMonth() + 1}.</text>`;
  }
  if (ip.length) {
    const au = ip.map((p) => [X(p[0] + halb), Y(p[4])]);
    svg += `<path d="${linie(au)}L${au[au.length - 1][0]},${B}L${au[0][0]},${B}Z" fill="#3b82f6" fill-opacity="0.2"/>`
      + `<path d="${linie(au)}" fill="none" stroke="#3b82f6" stroke-width="2.2"/>`;
  }
  if (fp.length) svg += `<path d="${linie(fp.map((p) => [X(p[0]), Y(p[1])]))}" fill="none" stroke="#93c5fd" stroke-width="2.2" stroke-dasharray="7 5"/>`;
  if (ip.length) svg += `<path d="${linie(ip.map((p) => [X(p[0] + halb), Y(p[5])]))}" fill="none" stroke="#ef4444" stroke-width="2.5"/>`;
  if (jetzt > x0 && jetzt < x1) svg += `<line x1="${X(jetzt)}" x2="${X(jetzt)}" y1="${T}" y2="${B}" stroke="#9ca3af" stroke-dasharray="4 4"/>`;
  if (lo < 0) svg += `<line x1="${L}" x2="${R}" y1="${Y(0)}" y2="${Y(0)}" stroke="#d4d4d8" stroke-width="1.5"/>`;
  // aktueller Außenwert (OAT) als Punkt am Ende der Außen-Kurve
  const oat = num(d.s || {}, "sensor.cmi_t_aussen");
  if (oat !== null && jetzt > x0 && jetzt < x1) { const ax = X(jetzt), ay = Y(oat);
    if (ip.length) { const l = ip[ip.length - 1]; svg += `<line x1="${X(l[0] + halb)}" y1="${Y(l[4])}" x2="${ax}" y2="${ay}" stroke="#3b82f6" stroke-width="2.2"/>`; }
    svg += `<circle cx="${ax}" cy="${ay}" r="19" fill="#3b82f6" stroke="#fff" stroke-width="2"/><text x="${ax}" y="${ay + 4}" fill="#fff" font-size="11.5" font-weight="700" text-anchor="middle">${zahl(oat, 1)}°</text>`; }
  $("tempkurve").innerHTML = svg;
  kreuz($("tempkurve"), { L, R, T, B, x0, x1, reihen: [
    { n: "Außen", f: "#3b82f6", e: "°C", p: ip.map((p) => [p[0] + halb, p[4]]).concat(oat !== null ? [[jetzt, oat]] : []) },
    { n: "Innen", f: "#ef4444", e: "°C", p: ip.map((p) => [p[0] + halb, p[5]]) },
    { n: "Außen Prognose", f: "#93c5fd", e: "°C", p: fp, gap: 90 * 6e4 }] });
}

// ---------- Als Nächstes (06.10.2026) ----------
// Gleiche Karte wie im Dashboard (lib/vgs_schwellen.js). Sie erwartet ein hass-Objekt → Ersatz aus data.json (s) + verlauf.json (ns).
// Ohne callWS gibt es keine Tendenz-Pfeile (Verlauf ist hier nicht abrufbar).
function zeigeSchwellen(d, v) {
  const el = $("schwellen"); if (!el || !customElements.get("vgs-schwellen-card")) return;
  const ns = (v && v.ns) || {}, st = {};
  // 19.11.2026: + fh.s (verlauf.json) – WiGa Ecke/Mitte für „Ventile WiGa“ (roter Punkt fehlte)
  for (const [e, x] of Object.entries({ ...(d.s || {}), ...((v && v.fh && v.fh.s) || {}), ...(ns.s || {}) })) st[e] = { state: String(x), attributes: {} };
  st["sensor.naechster_start"] = { state: "", attributes: { geraete: ns.g || {} } };
  // 24.11.2026: Daikin-Soll (data.json a.soll) als Attribut für die Modulations-Grafik im Daikin-ⓘ
  const kla = (d.a || {})["climate.wintergarten_room_temperature"];
  if (st["climate.wintergarten_room_temperature"] && kla) st["climate.wintergarten_room_temperature"].attributes = { temperature: kla.soll, current_temperature: kla.ist };
  if (!el._cfg) { el.setConfig({ titel: false }); el._cfg = true; }
  // Tendenz-Pfeile (06.10.2026): HA schickt je Fühler 1-min-Proben der letzten 31 min (ns.h) → als Verlauf an die Karte,
  // zeitlich so verschoben, dass die jüngste Probe „jetzt“ ist (verlauf.json kommt nur alle 5 min)
  const h = ns.h || {};
  const callWS = async (m) => {
    if (m.type !== "history/history_during_period") throw new Error("Anzeigeseite: nicht unterstützt");
    const neu = Math.max(0, ...Object.values(h).flatMap((l) => l.map((x) => x[0]))), dt = neu ? Date.now() / 1000 - neu : 0, r = {};
    for (const e of m.entity_ids || []) if (h[e] && h[e].length) r[e] = h[e].map(([t, w]) => ({ s: String(w), lu: t + dt }));
    return r;
  };
  if (el._hver !== v) { el._hver = v; el._trendT = 0; }   // neue Proben → Karte rechnet Tendenz neu
  el.hass = { states: st, callWS };
}

// 16.10.2026 (Nutzer): Küchen-Ansicht (iPad-Startseite im Dashboard) ganz oben – gleiche Karte (lib/vgs_kueche.js, Attribut ohne-tuer),
// hass-Ersatz aus kueche.json (HA schickt jede Minute: s = [Zustand, Attribute], k = Tageswerte 34 Tage, tk = Temperatur-Stundenmittel 37 h).
// callWS beantwortet nur recorder/statistics_during_period: change = Summe der Tageswerte im Zeitraum, mean = Stundenwerte.
let KUECHE = null;
function zeigeKueche() {
  const el = $("kueche"); if (!el || !KUECHE || !customElements.get("vgs-kueche-card")) return;
  const st = {};
  for (const [e, x] of Object.entries(KUECHE.s || {})) st[e] = { state: String(x[0]), attributes: x[1] || {}, last_changed: "" };
  const tag = (d) => { const z = new Date(d); return `${z.getFullYear()}-${String(z.getMonth() + 1).padStart(2, "0")}-${String(z.getDate()).padStart(2, "0")}`; };
  const callWS = async (m) => {
    if (m.type !== "recorder/statistics_during_period") throw new Error("Anzeigeseite: nicht unterstützt");
    const r = {}, ids = (m.statistic_ids || []).map((i) => i.replace(/^sensor\./, ""));
    if ((m.types || []).includes("mean")) {
      for (const [i, t, v] of KUECHE.tk || []) if (ids.includes(i)) (r["sensor." + i] = r["sensor." + i] || []).push({ start: t * 1000, mean: v });
      return r;
    }
    const von = tag(m.start_time), bis = m.end_time ? tag(m.end_time) : "9999";
    for (const [i, d, v] of KUECHE.k || []) if (ids.includes(i) && d >= von && d < bis) (r["sensor." + i] = r["sensor." + i] || [{ change: 0 }])[0].change += v;
    return r;
  };
  const neu = !el.hass;
  const hs = { states: st, config: { latitude: 48.14, longitude: 11.58 }, callWS };
  el.hass = hs;
  const ee = $("kueche_energie"); if (ee) ee.hass = hs;
  const hv = $("hv"); if (hv && KUECHE.hv && customElements.get("vgs-hv-card")) hv.daten = KUECHE.hv;   // 01.11.2026: Hauptverteilung live (Schnappschuss je Minute)   // 21.10.2026: Teil „Energie jetzt“ in der Batterie-Spalte (hass hat keinen Getter)
  if (!neu && el._kT !== KUECHE.t) { el._kT = KUECHE.t; el._statZeit = 0; try { el._ladeStat(); el._ladeTemp(); } catch (e) {} }
  el._kT = KUECHE.t;
}

// ---------- Laden ----------
// 22.10.2026 (Nutzer): „Früher ↔ heute“ wie im Reiter Wärme. Torten = gleiche Karte (lib/vgs_ring.js, Konfiguration = Kopie aus dem Dashboard),
// Tabelle = in HA fertig gerendertes Markdown (sensor.frueher_heute_vergleich, Attribut md → verlauf.json fv.md) → hier nur Tabelle/Fett/Absätze umsetzen.
const RING_F = { title: "früher", entity: "sensor.frueher_heute_vergleich", unter: "Gas + Strom",
  segments: [{ attr: "frueher_haus", name: "Hausstrom", color: "#fbbf24" }, { attr: "frueher_ww", name: "Warmwasser", color: "#60a5fa" }, { attr: "frueher_heiz", name: "Heizung", color: "#ef4444" }] };
const RING_H = { title: "heute ", entity: "sensor.frueher_heute_vergleich",
  segments: [{ attr: "haus_h", name: "Hausstrom", color: "#fbbf24" }, { attr: "ww_h", name: "Warmwasser", color: "#60a5fa" }, { attr: "heiz_h", name: "Heizung", color: "#ef4444" }],
  pv: { attr: ["haus_pv", "ww_pv", "heiz_pv"], netz: ["haus_netz", "ww_netz", "heiz_netz"] } };
function mdHtml(md) {   // nur was die HA-Vorlage benutzt: Pipe-Tabelle, **fett**, <br>, <sub>, <font color>, &nbsp;, Absätze
  const frei = (t) => escH(t).replace(/&lt;(\/?)(br|sub|b|small)&gt;/g, "<$1$2>").replace(/&lt;font color="(#[0-9a-fA-F]{3,6})"&gt;/g, '<font color="$1">')
    .replace(/&lt;\/font&gt;/g, "</font>").replace(/&amp;nbsp;/g, "&nbsp;").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  const zeilen = md.split("\n"), out = []; let tab = null, ausr = [];
  const zellen = (l) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((x) => x.trim());
  for (const l of zeilen) {
    if (/^\s*\|/.test(l)) {
      const c = zellen(l);
      if (c.every((x) => /^:?-+:?$/.test(x))) { ausr = c.map((x) => x.endsWith(":") ? "right" : "left"); continue; }
      if (!tab) { tab = { kopf: c, rows: [] }; continue; } tab.rows.push(c); continue; }
    if (tab) { out.push(tabHtml(tab, ausr, frei)); tab = null; }
    if (l.trim()) out.push("<p>" + frei(l) + "</p>"); }
  if (tab) out.push(tabHtml(tab, ausr, frei));
  return out.join(""); }
function tabHtml(t, a, frei) {
  const z = (c, tag) => c.map((x, i) => `<${tag} style="text-align:${a[i] || "left"}">${frei(x)}</${tag}>`).join("");
  return `<table><tr>${z(t.kopf, "th")}</tr>${t.rows.map((r) => `<tr>${z(r, "td")}</tr>`).join("")}</table>`; }
// Tooltip WP-Geräusch (23.10.2026, Nutzer: ein plakativer Wert = gegenüber, alles andere hier) – andere Orte aus demselben Wert:
// 3 m frei +7,5 dB (K0 3 statt 6), Schallleistung +25 dB, Haustür 3,5 m +9,1 dB, Schlafzimmer 14 m −2,9 dB
function schallTip(g, mz) {
  const h = new Date().getHours(), dz = (x) => zahl(x, 0), l = (t) => `<span style="color:#9ca3af">${t}</span>`;
  return `<b>Geräusch der Wärmepumpe</b><br>Häuser gegenüber · 10 m: <b>${dz(g)} dB(A)</b> ${l(`(Grenze ${h >= 22 || h < 6 ? "nachts 35" : "tags 50"})`)}<br>`
    + `in 3 m, frei aufgestellt: ${dz(g + 7.5)} dB(A) ${l("(Datenblatt nachts 32)")}<br>Schallleistung (EN 12102): ${dz(g + 25)} dB(A) ${l("(Datenblatt 52 · Förder-Grenze 55)")}<br>`
    + `Haustür Nachbarhaus · 3,5 m: ${dz(g + 9.1)} dB(A) ${l("(zählt nicht)")}<br>Schlafzimmer Nachbarhaus · 14 m: &lt; ${dz(g - 2.9)} dB(A)<br>`
    + l(`Geschätzt aus Verdichterleistung + Herstellertabelle${mz > 0 ? ` · ${dz(mz)} eigene Messungen` : ""}. Maßgeblich (TA Lärm): vor dem nächsten Wohn-/Schlafraumfenster.`); }

// WP-Geräusch (23.10.2026, Nutzer: „Fakten pro WP“): jetzt (aus sensor.wp_schall_gegenueber, andere Orte per −20·log(Abstand)),
// Nächte 22–6 Uhr als Säulen (verlauf.json ws.n = [Datum, max, typisch, Minuten > 35, Laufzeit]). Keine Hausnummern/Namen.
function zeigeSchall(s, v) {
  // 16.11.2026 (Nutzer: Rechnung reicht, Messen zu aufwendig – „Website so wie Desktop“): nur noch Zeile + Nacht-Säulen,
  // Linie „volle Leistung 33“ (Wolf 100 % = 58 dB(A) Schallleistung → 33 dB(A) gegenüber), keine Jetzt-Tabelle/Messstand mehr.
  const box = $("ws_box"); if (!box) return;
  const ws = (v && v.ws) || {}, n = (ws.n || []).slice(-30), dz = (x) => zahl(x, 1);
  const tg = (d) => d.slice(8, 10) + "." + d.slice(5, 7) + ".";
  let html = `<p style="color:var(--leise);font-size:13px;margin:0 0 6px">Häuser gegenüber, gerechnet aus der Verdichterleistung (Herstellertabelle + Abstand). `
    + (n.length ? `Lauteste Minute der letzten ${n.length} Nächte <b style="color:var(--text)">${dz(Math.max(...n.map((x) => x[1])))} dB(A)</b> · ` : "")
    + `auch bei voller Verdichterleistung höchstens <b style="color:var(--text)">33 dB(A)</b> · Grenzwert nachts <b style="color:var(--text)">35 dB(A)</b></p>`;
  if (n.length) {
    // 19.11.2026 (Nutzer: „dem Desktop anpassen“): volle Kartenbreite wie „Wer hilft der WP?“ (vorher max. 760 px)
    const W = Math.round(Math.max(300, Math.min(1400, box.clientWidth || 600))), H = W > 900 ? 220 : 170, L = 28, R = 6, T = 10, B = 24, y0 = 10, y1 = 40, bw = (W - L - R) / n.length;
    const Y = (x) => T + (y1 - Math.max(y0, Math.min(y1, x))) / (y1 - y0) * (H - T - B);
    let sv = "";
    for (const y of [10, 20, 30, 40]) sv += `<line x1="${L}" x2="${W - R}" y1="${Y(y)}" y2="${Y(y)}" stroke="var(--rand)"/><text x="${L - 4}" y="${Y(y) + 4}" text-anchor="end">${y}</text>`;
    n.forEach((x, i) => { const xl = L + i * bw;
      sv += `<rect x="${(xl + bw * 0.15).toFixed(1)}" y="${Y(x[1]).toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" height="${(Y(y0) - Y(x[1])).toFixed(1)}" fill="#38bdf8" data-tip="${tg(x[0])} 22–6 Uhr<br>lauteste Minute ${dz(x[1])} dB(A)<br>typisch ${dz(x[2])} dB(A) · WP ${zahl(x[4] / 60, 1)} h"/>`;
      if (i % Math.ceil(n.length / 8) === 0) sv += `<text x="${(xl + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${tg(x[0])}</text>`; });
    sv += `<polyline points="${n.map((x, i) => `${(L + i * bw + bw / 2).toFixed(1)},${Y(x[2]).toFixed(1)}`).join(" ")}" fill="none" stroke="#1d4ed8" stroke-width="3" style="pointer-events:none"/>`;
    sv += `<line x1="${L}" x2="${W - R}" y1="${Y(33)}" y2="${Y(33)}" stroke="#f59e0b" stroke-width="1.5" stroke-dasharray="5 4"/><text x="${L + 4}" y="${Y(33) + 13}" fill="#f59e0b">volle Leistung 33</text>`;
    sv += `<line x1="${L}" x2="${W - R}" y1="${Y(35)}" y2="${Y(35)}" stroke="#ef4444" stroke-width="2"/><text x="${W - R}" y="${Y(35) - 4}" text-anchor="end" fill="#ef4444">Grenzwert nachts 35</text>`;
    html += `<div style="overflow-x:auto"><svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;display:block;font:11px sans-serif;fill:var(--leise)">${sv}</svg></div>`
      + `<p style="color:var(--leise);font-size:12.5px;margin-top:2px"><span style="color:#38bdf8">■</span> lauteste Minute je Nacht · <span style="color:#1d4ed8">━</span> typisch (Mittel im Lauf) · <span style="color:#f59e0b">┅</span> volle Verdichterleistung · <span style="color:#ef4444">━</span> Grenzwert nachts (reines Wohngebiet, TA Lärm)</p>`;
  }
  if (box.__h !== html) { box.__h = html; box.innerHTML = html; }
}

// 13.11.2026 (Nutzer): „Wer hilft der WP?“ je Tag – Minuten WP am Anschlag (blau), Daikin Regel (gelb) / von Hand (hellgelb),
// WP-Heizstab im Heizbetrieb (rot), Außen-Tiefstwert als Linie (rechte Achse). Daten verlauf.json wh {h: heute, t: Tage} (waermehilfe.yaml).
// 14.11.2026 (Nutzer): jede Minute zählt nur einmal (Heizstab > Daikin > WP allein) → Säulenhöhe = echte Stunden; ub = Daikin + WP trotzdem am Anschlag.
function zeigeWerHilft(v) {
  const box = $("wh_box"); if (!box) return;
  const wh = (v && v.wh) || {}, L = [...(wh.t || [])]; if (wh.h && wh.h.d) L.unshift(wh.h);
  // 02.12.2026 Einheitliche Zeitwahl: 7 Tage · 14 Tage · alles (Standard alles, je Gerät gemerkt) – gleich wie vgs_werhilft.js
  let wa = 0; try { const w = localStorage.getItem("vgsWerHilft"); wa = w == null ? 0 : +w; } catch (e) { /* ohne Speicher */ }
  const n = L.filter((x) => x && x.d).sort((a, b) => a.d < b.d ? -1 : 1).slice(-31).slice(-(wa || 31));
  if (!n.length) { box.innerHTML = '<p style="color:var(--leise)">Noch keine Daten.</p>'; return; }
  const W = Math.round(Math.max(300, Math.min(1400, box.clientWidth || 600))), H = 230, Lr = 34, R = 34, T = 20, B = 24, bw = (W - Lr - R) / n.length;
  const mx = Math.max(120, ...n.map((x) => (x.gr || 0) + (x.da || 0) + (x.dh || 0) + (x.hs || 0)));
  const sch = [60, 120, 180, 240, 360].find((k) => Math.ceil(mx / k) <= 5) || 360, top = Math.ceil(mx / sch) * sch, Y = (m) => T + (1 - m / top) * (H - T - B), Yt = (t) => T + (1 - (t + 8) / 20) * (H - T - B);
  const tg = (d) => d.slice(8, 10) + "." + d.slice(5, 7) + ".", hm = (m) => m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`;
  let sv = "";
  for (let y = 0; y <= top; y += sch) sv += `<line x1="${Lr}" x2="${W - R}" y1="${Y(y)}" y2="${Y(y)}" stroke="var(--rand)"/><text x="${Lr - 4}" y="${Y(y) + 4}" text-anchor="end">${y ? zahl(y / 60) + " h" : "0"}</text>`;
    sv += `<text x="${Lr - 4}" y="9" text-anchor="end" style="font-size:10px">Dauer</text><text x="${W - R + 4}" y="9" style="font-size:10px">außen</text>`;   // 13.11.2026 Nutzer: Achsen klarer – Stunden statt Minuten + Achsentitel
  for (const t of [-8, 0, 12]) sv += `<text x="${W - R + 4}" y="${Yt(t) + 4}">${t}°</text>`;
  sv += `<line x1="${Lr}" x2="${W - R}" y1="${Yt(0)}" y2="${Yt(0)}" stroke="#60a5fa" stroke-dasharray="3 4" opacity=".6"/>`;
  // 14.11.2026 (Nutzer): Stapel von unten: WP allein (blau) · WP am Anschlag + Daikin (schraffiert blau/gelb, Hand blau/hellgelb) · Daikin, WP unter Limit (gelb/hellgelb) · Heizstab (rot)
  // Höhe je Teil = Y(0) − Y(m) (vorher y0 − Y(m) → obere Teile zu kurz, Heizstab negativ). Selbstprüfung → box.dataset.pruef (UI-Check). Gleich wie vgs_werhilft.js.
  const heuteD = new Date().toISOString().slice(0, 10), pf = [], bisher = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  sv += `<defs><pattern id="whr" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#eab308"/><rect width="3" height="6" fill="#3b82f6"/></pattern>`
    + `<pattern id="whh" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#fde68a"/><rect width="3" height="6" fill="#3b82f6"/></pattern></defs>`;
  n.forEach((x, i) => { const xl = Lr + i * bw; let y0 = Y(0);
    const ub = x.ub || 0, uh = x.uh || 0, teile = [
      [x.hs || 0, "#ef4444", "Heizstab (WP am Anschlag)"],
      [x.gr || 0, "#3b82f6", "WP am Anschlag allein"],
      [ub - uh, "url(#whr)", "WP am Anschlag + Daikin (Regel)"],
      [uh, "url(#whh)", "WP am Anschlag + Daikin (von Hand)"],
      [(x.da || 0) - (ub - uh), "#eab308", "Daikin (Regel), WP unter Limit"],
      [(x.dh || 0) - uh, "#fde68a", "Daikin (von Hand), WP unter Limit"]];   // 14.11.2026 (Nutzer): Heizstab unten – rot+blau+schraffiert = WP am Anschlag, schraffiert+gelb = Daikin

    const ges = teile.reduce((a, t) => a + t[0], 0); let summe = 0;
    const sw = (c) => c.startsWith("url") ? `<svg width="10" height="10" style="vertical-align:-1px"><rect width="10" height="10" fill="${c}"/></svg>` : `<span style="color:${c}">■</span>`;
    const tip = escH(`<b>${tg(x.d)}</b>${x.ta != null ? ` · außen tiefst ${zahl(x.ta, 1)} °C` : ""}`
      + `<br><b>am Limit oder mit Hilfe: ${hm(ges)}</b> von ${x.d === heuteD ? "bisher " + hm(bisher()) : "24 h"}`
      + [...teile].reverse().filter((t) => t[0] > 0).map((t) => `<br>${sw(t[1])} ${t[2]}: ${hm(t[0])}`).join("")).replace(/"/g, "&quot;");
    for (const [m, c] of teile) { if (m < 0) pf.push(`${x.d} Teil < 0`); if (m <= 0) continue; const h = Y(0) - Y(m); summe += h;
      sv += `<rect x="${(xl + bw * 0.12).toFixed(1)}" y="${(y0 - h).toFixed(1)}" width="${(bw * 0.76).toFixed(1)}" height="${h.toFixed(1)}" fill="${c}" data-tip="${tip}"/>`; y0 -= h; }
    if (Math.abs(summe - (Y(0) - Y(ges))) > 0.5) pf.push(`${x.d} Höhe ≠ Summe`); if (ges > 1440) pf.push(`${x.d} > 24 h`);
    sv += `<rect x="${xl.toFixed(1)}" y="${T}" width="${bw.toFixed(1)}" height="${H - T - B}" fill="transparent" data-tip="${tip}"/>`;
    if (i % Math.ceil(n.length / 8) === 0) sv += `<text x="${(xl + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${tg(x.d)}</text>`; });
  // 13.11.2026 (Nutzer): weißer Strich = Daikin-Regel aktiv seit 04.11.2026 ca. 10:45 (daikin_regel.yaml)
  const ri = n.findIndex((x) => x.d === '2026-11-04'); if (ri >= 0) { const xr = (Lr + (ri + 10.75 / 24) * bw).toFixed(1);
    sv += `<line x1="${xr}" x2="${xr}" y1="${T - 2}" y2="${Y(0)}" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 3" style="pointer-events:none"/><text x="${(+xr + 4).toFixed(1)}" y="${T + 8}" style="font-size:10px;fill:#fff;pointer-events:none">Regel ab 04.11.</text>`; }
  const p = n.map((x, i) => x.ta == null ? null : `${(Lr + i * bw + bw / 2).toFixed(1)},${Yt(x.ta).toFixed(1)}`).filter(Boolean);
  sv += `<polyline points="${p.join(" ")}" fill="none" stroke="#cbd5e1" stroke-width="1.5" stroke-dasharray="3 3" style="pointer-events:none"/>`;
  sv += n.map((x, i) => x.ta == null ? "" : `<circle cx="${(Lr + i * bw + bw / 2).toFixed(1)}" cy="${Yt(x.ta).toFixed(1)}" r="2.6" fill="${x.ta < 0 ? "#60a5fa" : "#cbd5e1"}" style="pointer-events:none"/>`).join("");
  const sum = (k) => n.reduce((a, x) => a + (x[k] || 0), 0);
  const wt = (d) => ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"][new Date(d + "T12:00").getDay()], d0 = n[0].d, d1 = n[n.length - 1].d;
  const zw = `<div class="zw">${[[7, "7 Tage"], [14, "14 Tage"], [0, "alles"]].map(([k, t]) => `<button data-w="${k}" aria-pressed="${k === wa}">${t}</button>`).join("")}<span class="zt">${wt(d0)} ${tg(d0)} – ${d1 === heuteD ? "heute" : wt(d1) + " " + tg(d1)}</span></div>`;
  const html = zw + `<div style="overflow-x:auto"><svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;display:block;font:11px sans-serif;fill:var(--leise)">${sv}</svg></div>`
    + `<p style="color:var(--leise);font-size:12.5px;margin-top:2px"><span style="color:#ef4444">■</span> Heizstab · <span style="color:#3b82f6">■</span> WP am Anschlag allein · <svg width="10" height="10" style="vertical-align:-1px"><rect width="10" height="10" fill="url(#whr)"/></svg> WP am Anschlag + Daikin · <span style="color:#eab308">■</span> Daikin, WP unter Limit (hell = von Hand) · <span style="color:#cbd5e1">┅</span> außen Tiefstwert (rechte Achse, °C) · Säule = Stunden am Limit oder mit Hilfe, jede Minute einmal</p>`
    + `<p style="color:var(--leise);font-size:12.5px">${n.length} Tage: WP am Anschlag allein ${hm(sum("gr"))} · WP am Anschlag + Daikin ${hm(sum("ub"))} · Daikin, WP unter Limit ${hm(sum("da") + sum("dh") - sum("ub"))} · Heizstab ${hm(sum("hs"))}. Läuft die WP an ihrer Leistungsgrenze, springt die Daikin im Wintergarten ein. Der WP-Heizstab ist erst unter −2 °C außen freigegeben.</p>`;
  if (box.__h !== html) { box.__h = html; box.innerHTML = html;
    box.querySelectorAll(".zw button").forEach((bt) => bt.addEventListener("click", () => { try { localStorage.setItem("vgsWerHilft", bt.dataset.w); } catch (e) { /* ohne Speicher */ } zeigeWerHilft(v); })); }
  box.dataset.pruef = pf.length ? pf.join("; ") : "ok"; if (pf.length) console.warn("werhilft Prüfung:", pf);
}

// 15.11.2026 (Nutzer: „eine Grafik für die BWWP, Leistung mit rein“): dieselbe Karte wie im Dashboard (lib/vgs_bwwp_temp.js v3) –
// hass aus verlauf.json: bw (SQL sensor.bwwp_temp_verlauf: bt [Block, T2, WW, W BWWP, W Heizstab], bn), ns.g.bwwp (Start-Schwelle), ns.s (UVR-Sollwerte).
// 15.11.2026 (Nutzer, Kundenfragen): Wärmekosten – dieselbe Karte wie im Dashboard (lib/vgs_waermekosten.js), Daten verlauf.json wk
// 16.11.2026: Funktion war beim Umbau zeigeBwwpTemp (15.11. 13:45) versehentlich mit gelöscht worden → Karte ohne Daten; wiederhergestellt.
function zeigeWaermeKosten(v) {
  const el = $("wk_karte"); if (!el || !el.setConfig || !v || !v.wk) return;
  if (!el.__cfg) { el.setConfig({}); el.__cfg = true; }
  el.hass = { states: { "sensor.waerme_kosten": { last_updated: JSON.stringify(v.wk), attributes: v.wk } } };
}

function zeigeBwwpTemp(v) {
  const el = $("bwt_karte"); if (!el || !el.setConfig || !v || !v.bw) return;
  if (!el.__cfg) { el.setConfig({}); el.__cfg = true; }
  const ns = v.ns || {}, ss = ns.s || {}, st = { "sensor.bwwp_temp_verlauf": { last_updated: String((v.bw.bt || []).length) + JSON.stringify((v.bw.bt || []).slice(-1)), attributes: v.bw },
    "sensor.naechster_start": { last_updated: JSON.stringify((ns.g || {}).bwwp || {}), attributes: { geraete: ns.g || {} } } };
  for (const e of ["input_number.uvr_ww_soll", "input_number.uvr_ww_diff_aus", "input_number.uvr_ww_diff_ein", "input_number.bwwp_soll_et"]) st[e] = { state: ss[e], last_updated: String(ss[e]) };
  el.hass = { states: st };
}

function zeigeFrueher(v, s = {}) {
  const fv = (v && v.fv) || {};
  const h = { states: { "sensor.frueher_heute_vergleich": { state: "", attributes: fv.a || {} } } };
  if (fv.a) for (const [id, cfg] of [["ring_frueher", RING_F], ["ring_heute", RING_H]]) { const el = $(id); if (!el || !el.setConfig) continue;
    if (!el._c) el.setConfig(cfg); el.hass = h; }
  const t = $("frueher_tab"); if (t && fv.md && t.__md !== fv.md) { t.__md = fv.md; t.innerHTML = mdHtml(fv.md); }
  const fw = (v && v.fw) || {};
  const hk = { states: { "sensor.web_texte_warme": { state: "", attributes: { kpi: fw.kpi, punkte: fw.punkte } } } };
  for (const [id, teil] of [["kz_start", "start"], ["kz_kacheln", "kacheln"], ["kz_faktor", "faktor"], ["kz_punkte", "punkte"]]) { const el = $(id); if (!el || !el.setConfig || !(teil === "punkte" ? fw.punkte : fw.kpi)) continue;
    if (!el._c) el.setConfig({ teil });
    el.hass = teil === "start" ? { states: { ...hk.states, ...Object.fromEntries(["sensor.ht_wohnzimmer_temperatur", "sensor.cmi_t_aussen"].filter((e) => s[e] !== undefined && s[e] !== null).map((e) => [e, { state: String(s[e]) }])) } } : hk; }   // 12.11.2026: Startkachel zeigt Raum/außen live (data.json s)
  for (const [id, md] of [["gas_tab", fw.gas], ["az_tab", fw.az], ["bwwp_tab", fw.bwwp]]) { const el = $(id); if (el && md && el.__md !== md) { el.__md = md; el.innerHTML = mdHtml(md); } } }

// 16.11.2026 (Nutzer): „Heizung – Wer braucht, wer liefert? · 48 h“ – gleiche Karte wie im Dashboard (lib/vgs_heizbedarf.js),
// Daten aus der eigenen Gist-Datei heizung.json (HA alle 10 min, SQL sensor.heizung_bedarf_verlauf: d, bn)
let HEIZUNG = null, HEIZUNG_T = 0;
function zeigeHeizbedarf(hz) {
  const el = $("hb_karte"); if (!el || !el.setConfig || !hz || !hz.d) return;
  if (!el.__cfg) { el.setConfig({}); el.__cfg = true; }
  el.hass = { states: { "sensor.heizung_bedarf_verlauf": { last_updated: String(hz.t), attributes: { d: hz.d, bn: hz.bn || [] } } } };
}

let VERLAUF = null, VERLAUF_T = 0, TAGE = null, TAGE_T = 0;
async function holen() {
  try {
    const r = await fetch(DATEN + "?t=" + Date.now(), { cache: "no-store" });
    const d = await r.json();
    if (!VERLAUF || Date.now() - VERLAUF_T > 12e4) try {   // Verlaufsdaten der Fenster-Grafiken (03.10.2026), HA schickt alle 5 min
      VERLAUF = await (await fetch(DATEN.replace("data.json", "verlauf.json") + "?t=" + Date.now(), { cache: "no-store" })).json(); VERLAUF_T = Date.now(); } catch (e) {}
    // 03.12.2026: Tagestabelle aus eigener Gist-Datei tage.json (kommt mit heizung.json alle 10 min), Rückfall verlauf.json
    if (!TAGE || Date.now() - TAGE_T > 24e4) try {
      TAGE = await (await fetch(DATEN.replace("data.json", "tage.json") + "?t=" + Date.now(), { cache: "no-store" })).json(); TAGE_T = Date.now(); } catch (e) {}
    tlSetzen(TAGE && TAGE.tl ? TAGE : VERLAUF);
    try { KUECHE = await (await fetch(DATEN.replace("data.json", "kueche.json") + "?t=" + Date.now(), { cache: "no-store" })).json(); zeigeKueche(); } catch (e) { console.warn("kueche", e); }
    const s = d.s || {}, a = d.a || {};
    // 18.11.2026: + ns.s aus verlauf.json (Zonen-Schalter WZ/WiGa für RL „zu“)
    // 19.11.2026: Kommentar stand mitten in der Zeile → Batterie/Klima/Wasser/Tabellen liefen seit 18.11. nicht mehr
    zeigeSchema({ ...s, ...(((VERLAUF || {}).ns || {}).s || {}) }, d.sk, a); zeigeFluss(s); zeigeBatterie(s, d.ap); zeigeKlima(s, a); zeigeWasser(s); zeigeTabellen(s, d.k || {}, d.lp || {}, d.gh);
    zeigeTage(s, d.k || {}, d.h); zeigePV(s); zeigePrognose(d); zeigeTemperaturen(d); zeigeZeitleiste(d); zeigeFazit(d); zeigeHerkunft(d); zeigeWann(d); zeigeWasserGrafik(d); zeigeTagesbericht(d);
    try { zeigeWasserFenster(d, VERLAUF); } catch (e) { console.warn("wf", e); }
    try { zeigeWpFenster(d, VERLAUF); for (const id of Object.keys(ZL)) if ($(id)) zeichneZL(id); } catch (e) { console.warn("wpf", e); }   // Zeitleiste neu: LLWP-kWh brauchen WPF (18.10.2026)
    try { zeigeSchwellen(d, VERLAUF); } catch (e) { console.warn("schwellen", e); }
    try { zeigeFrueher(VERLAUF, s); } catch (e) { console.warn("frueher", e); }
    try { zeigeSchall(s, VERLAUF); } catch (e) { console.warn("schall", e); }
    try { zeigeWerHilft(VERLAUF); } catch (e) { console.warn("werhilft", e); }
    try { zeigeBwwpTemp(VERLAUF); } catch (e) { console.warn("bwwptemp", e); }
    if (!HEIZUNG || Date.now() - HEIZUNG_T > 24e4) try {
      HEIZUNG = await (await fetch(DATEN.replace("data.json", "heizung.json") + "?t=" + Date.now(), { cache: "no-store" })).json(); HEIZUNG_T = Date.now(); } catch (e) {}
    try { zeigeHeizbedarf(HEIZUNG); } catch (e) { console.warn("heizbedarf", e); }
    try { zeigeWaermeKosten(VERLAUF); } catch (e) { console.warn("waermekosten", e); }
    try { zeigeZaehler(s); } catch (e) { console.warn("zaehler", e); }
    const t = new Date(d.t), alt = (Date.now() - t) / 60000;
    // 13.10.2026 (Nutzer): hängt die Lieferung aus dem Haus, deutlich sagen seit wann (Datum + Dauer) – vorher nur „Stand 22:29 · Daten veraltet“
    const uhr = t.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    const wann = (t.toDateString() === new Date().toDateString() ? "" : t.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" }) + " ") + uhr;
    $("stand").textContent = "Stand " + wann + (alt > 5 ? " · Daten veraltet" : "");
    $("stand").classList.toggle("alt", alt > 5);
    const hw = $("alt_hinweis");
    if (hw) {
      hw.hidden = !(alt > 15);
      if (alt > 15) {
        const tg = Math.floor(alt / 1440), st = Math.floor((alt % 1440) / 60), mi = Math.round(alt % 60);
        const dauer = tg ? tg + (tg === 1 ? " Tag " : " Tagen ") + st + " h" : st ? st + " h " + mi + " min" : mi + " min";
        hw.textContent = "⚠️ Die Anzeige hängt: Das Haus liefert seit " + wann + " Uhr keine neuen Daten (seit " + dauer
          + "). Alle Werte auf dieser Seite sind so alt – nicht der aktuelle Zustand der Anlage.";
      }
    }
  } catch (e) {
    $("stand").textContent = "Keine Verbindung – neuer Versuch läuft";
    $("stand").classList.add("alt");
  }
}

(async () => {
  [slots, overlays] = await Promise.all([fetch("slots.json").then((r) => r.json()), fetch("overlays.json").then((r) => r.json())]);
  baueSchema();
  holen();
  setInterval(holen, TAKT_MS);
})();
