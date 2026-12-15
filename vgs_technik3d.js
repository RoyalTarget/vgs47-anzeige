// Technik-Schicht fürs pv3d (Entwurf T1, 05.12.2026): umgezogen aus schema3d.html (Gemini-Bühne v2, Nutzer 03.12.2026).
// GEBAUT von bau_modul.py aus schema3d.html – Geräte, Rohre, Fluss, Tafeln, Führungslinien, Namen, Kamera-Ansichten.
// Die Geometrie hängt in pv3ds Haus-Gruppe (inner, Hauskoordinaten), Tafeln/Linien in einem Shadow-DOM über der Leinwand.
// pv3d ruft: start(), ende(), daten(st), schritt(jetzt) → läuft noch?, nachRender(), treffer(ray), hover(tag, ev), klick(tag), groesse(w, h), stopAnim().
import * as THREE from './lib/three.module.min.js';

export function technikInit(ctx) {
const { inner, cam, controls, anfordern, tip } = ctx;
const host = document.createElement('div'); host.id = 'technik';
host.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:6;display:none';
document.body.appendChild(host);
const sr = host.attachShadow({ mode: 'open' });
sr.innerHTML = `<style>  :host {
    --bg: #0c1118;
    --panel: rgba(30, 32, 37, 0.95);
    --panel-hover: rgba(20, 30, 44, 0.96);
    --border: #3a3d44;
    --border-hi: rgba(250, 204, 21, 0.72);
    --fg: #eef2f6;
    --muted: #94a3b8;
    --dim: #64748b;
    --red: #f87171;
    --red-strong: #ef4444;
    --blue: #60a5fa;
    --blue-strong: #3b82f6;
    --cyan: #22d3ee;
    --magenta: #e879f9;
    --yellow: #facc15;
    --amber: #f59e0b;
    --green: #4ade80;
    --ink-dark: #111827;
  }
  * { box-sizing: border-box; }

  /* ---------- Top Bar ---------- */
  #topbar {
    position: absolute;
    top: 0; left: 0; right: 0;
    height: 46px;
    pointer-events: auto;
    padding: 0 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    background: linear-gradient(180deg, rgba(10, 15, 23, 0.95) 0%, rgba(10, 15, 23, 0.78) 100%);
    border-bottom: 1px solid var(--border);
    z-index: 30;
    backdrop-filter: blur(8px);
  }
  .tb-left, .tb-right { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .tb-title {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-weight: 700;
    font-size: 14px;
    letter-spacing: -0.01em;
    white-space: nowrap;
  }
  .tb-meta {
    color: var(--muted);
    font-size: 11.5px;
    white-space: nowrap;
  }
  #statusPills {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: nowrap;
    overflow: hidden;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
    border: 1px solid var(--border);
    background: rgba(30, 41, 59, 0.75);
    color: var(--fg);
    white-space: nowrap;
  }
  .pill.p-warn { background: var(--amber); border-color: #fbbf24; color: var(--ink-dark); }
  .pill.p-yellow { background: var(--yellow); border-color: #fde047; color: var(--ink-dark); }
  .pill.p-heat { background: rgba(239, 68, 68, 0.2); border-color: rgba(248, 113, 113, 0.65); color: #fecaca; }
  .pill.p-cool { background: rgba(59, 130, 246, 0.22); border-color: rgba(96, 165, 250, 0.65); color: #bfdbfe; }
  .pill.p-ok { background: rgba(34, 197, 94, 0.18); border-color: rgba(74, 222, 128, 0.55); color: #bbf7d0; }
  .pill.p-ww { background: rgba(232, 121, 249, 0.18); border-color: rgba(232, 121, 249, 0.6); color: #f5d0fe; }

  .seg {
    display: inline-flex;
    align-items: center;
    background: rgba(15, 23, 42, 0.9);
    border: 1px solid rgba(100, 116, 139, 0.45);
    border-radius: 8px;
    padding: 2px;
    gap: 2px;
  }
  .seg button {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 26px;
    padding: 0 10px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    font: 600 12px system-ui, -apple-system, sans-serif;
    cursor: pointer;
    transition: background 0.15s, color 0.15s;
  }
  .seg button:hover { color: var(--fg); background: rgba(148, 163, 184, 0.12); }
  .seg button.aktiv {
    background: var(--yellow);
    color: var(--ink-dark);
  }
  .seg-subtle button.aktiv {
    background: #334155;
    color: #f8fafc;
  }

  /* ---------- 3D Stage & Leader SVG ---------- */
  #view3d {
    position: absolute;
    inset: 46px 0 0 0;
    overflow: hidden;
    pointer-events: none;
  }
  #view3d[hidden] { display: none; }
  #canvas3d {
    display: block;
    width: 100%;
    height: 100%;
    cursor: grab;
    touch-action: none;
  }
  #canvas3d:active { cursor: grabbing; }
  #leaders {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    z-index: 5;
  }

  /* ---------- Left & Right Telemetry Rails ---------- */
  .rail {
    position: absolute;
    top: 10px;
    bottom: 46px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    z-index: 10;
    pointer-events: none;
  }
  #railLeft { left: 10px; width: 282px; }
  #railRight { right: 10px; width: 312px; }

  .card {
    pointer-events: auto;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 9px 12px 10px;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.42);
    transition: border-color 0.15s, background 0.15s, box-shadow 0.15s;
    cursor: pointer;
  }
  .card:hover, .card.hi {
    background: var(--panel-hover);
    border-color: var(--border-hi);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
  }
  .card.focused {
    border-color: var(--yellow);
    box-shadow: 0 0 0 1px rgba(250, 204, 21, 0.35), 0 8px 24px rgba(0, 0, 0, 0.6);
  }
  .card-hd {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    margin-bottom: 5px;
  }
  .card-title {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 15px;
    font-weight: 600;
    letter-spacing: 0;
    color: #d4d4d8;
  }
  .card-sub {
    font-size: 10.5px;
    color: var(--muted);
    white-space: nowrap;
  }

  /* Hero KPI row */
  .kpi-row {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }
  .kpi-main {
    display: flex;
    align-items: baseline;
    gap: 4px;
    line-height: 1;
  }
  .kpi-val {
    font-size: 30px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--yellow);
  }
  .kpi-unit {
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
  }
  .kpi-az {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
  }
  .az-badge {
    display: inline-flex;
    align-items: baseline;
    gap: 4px;
    padding: 3px 9px;
    border-radius: 9px;
    font-weight: 700;
    font-size: 20px;
    line-height: 1.15;
    border: 1px solid transparent;
  }
  .az-badge.az-g { background: #13261b; border-color: #14532d; color: #86efac; }
  .az-badge.az-y { background: #2a2412; border-color: #713f12; color: #fde68a; }
  .az-badge.az-r { background: #2a1717; border-color: #7f1d1d; color: #fca5a5; }
  .az-badge.az-0 { background: rgba(71, 85, 105, 0.35); color: var(--muted); }
  .az-lbl { font-size: 10px; font-weight: 700; opacity: 0.85; }
  .az-sub { font-size: 10.5px; color: var(--muted); }

  /* Progress / Verdichter / Mischer bar */
  .bar-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    margin-bottom: 5px;
    font-size: 11px;
  }
  .meter {
    height: 5px;
    width: 100%;
    border-radius: 999px;
    background: rgba(51, 65, 85, 0.75);
    overflow: hidden;
    margin-bottom: 6px;
  }
  .meter > i {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #38bdf8, #facc15, #f97316);
    transition: width 0.25s;
  }

  /* Balken wie im 2D-Schema (d2_gen.py): Verdichter 0–37 % = 12 %, 37–100 % linear bis 80 %, 3 Heizstab-Felder; Mischer türkis */
  .vd { position: relative; height: 8px; margin: 5px 0 6px; }
  .vd > i { position: absolute; top: 0; height: 8px; display: block; }
  .vd .spur { left: 0; width: 80%; border-radius: 4px; background: #2c3035; }
  .vd .gruen { left: 0; border-radius: 4px; background: #22c55e; }
  .vd .hs { width: 6.15%; border-radius: 1px; overflow: hidden; }
  .vd .hs > b { position: absolute; left: 0; top: 0; bottom: 0; min-width: 2px; background: #f59e0b; }
  .vd .strich { width: 1px; top: -1px; height: 10px; background: #e5e7eb; opacity: .6; }
  .vd .grenze { width: 2px; top: -2px; height: 12px; background: #e5e7eb; opacity: .75; }
  .mix { height: 5px; border-radius: 2.5px; background: #2c3035; margin: 7px 0 3px; overflow: hidden; }
  .mix > i { display: block; height: 100%; border-radius: 2.5px; background: #2dd4bf; }
  /* Gerätenamen im 3D (wie Beschriftung im 2D-Schema) */
  #namen { position: absolute; inset: 0; pointer-events: none; z-index: 4; }
  #namen span { position: absolute; transform: translate(-50%, -100%); font: 600 12px system-ui, -apple-system, sans-serif; color: #e5e7eb;
    background: rgba(24, 26, 30, .82); border: 1px solid #3a3d44; border-radius: 7px; padding: 1px 7px; white-space: nowrap; }
  #namen span.bw { border-color: #a855f7; color: #e9d5ff; }
  #namen span.ww { font-size: 11px; padding: 0 6px; color: #f5d0fe; border-color: #a21caf; }
  #namen span.kw { font-size: 11px; padding: 0 6px; color: #a5f3fc; border-color: #0e7490; }
  #namen span.et { font-weight: 700; color: #e2e8f0; border-color: #64748b; min-width: 46px; text-align: center; box-sizing: border-box; background: rgba(12,17,24,.88); }

  /* Key-Value grids inside cards */
  .kv-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 3px 10px;
    border-top: 1px solid rgba(148, 163, 184, 0.14);
    padding-top: 5px;
  }
  .kv {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px;
    font-size: 11.5px;
  }
  .kv .k { color: #d4d4d8; white-space: nowrap; }
  .kv.klein .k, .kv.klein .v { font-size: 11px; }
  .sep2 { border-top: 1px solid #33373c; margin: 4px 0; }
  .liste { display: flex; flex-direction: column; gap: 2px; }
  .kv .v { font-weight: 600; white-space: nowrap; text-align: right; }
  .c-red { color: var(--red); }
  .c-blue { color: var(--blue); }
  .c-cyan { color: var(--cyan); }
  .c-mag { color: var(--magenta); }
  .c-yel { color: var(--yellow); }
  .c-amb { color: var(--amber); }
  .c-grn { color: var(--green); }
  .c-dim { color: var(--dim); }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 1px 6px;
    border-radius: 5px;
    font-size: 10.5px;
    font-weight: 700;
    white-space: nowrap;
  }
  .chip-amber { background: var(--amber); color: var(--ink-dark); }
  .chip-yellow { background: var(--yellow); color: var(--ink-dark); }
  .chip-red { background: #ef4444; color: #fff; }
  .chip-green { background: rgba(34, 197, 94, 0.2); color: #86efac; border: 1px solid rgba(74, 222, 128, 0.45); }
  .chip-slate { background: rgba(71, 85, 105, 0.45); color: #cbd5e1; }

  /* Puffer mini stratification visual */
  .puf-wrap {
    display: flex;
    align-items: stretch;
    gap: 9px;
  }
  .puf-tank {
    width: 16px;
    border-radius: 8px;
    border: 1px solid rgba(148, 163, 184, 0.45);
    background: linear-gradient(180deg, #ef4444, #3b82f6);
    flex: 0 0 auto;
  }
  .puf-body { flex: 1 1 auto; min-width: 0; }

  /* HKV Floor Cards */
  .hkv-card { padding: 6px 9px; }
  .hkv-card .card-hd { margin-bottom: 4px; }
  .klima-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 3px 6px;
    margin-bottom: 5px;
    border-radius: 6px;
    background: rgba(30, 41, 59, 0.72);
    border: 1px solid rgba(100, 116, 139, 0.26);
    font-size: 11px;
  }
  .klima-bar.kl-heat {
    background: rgba(250, 204, 21, 0.14);
    border-color: rgba(250, 204, 21, 0.48);
  }
  .klima-bar.kl-cool {
    background: rgba(59, 130, 246, 0.18);
    border-color: rgba(96, 165, 250, 0.55);
  }
  .kl-left { display: inline-flex; align-items: center; gap: 5px; }
  .kl-kw {
    padding: 0 5px;
    border-radius: 4px;
    font-weight: 700;
    font-size: 10.5px;
  }
  .kl-heat .kl-kw { background: var(--yellow); color: var(--ink-dark); }
  .kl-cool .kl-kw { background: #3b82f6; color: #fff; }

  .rl-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 2px 10px;
  }
  .rl-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    font-size: 11px;
    padding: 1px 0;
  }
  .rl-name {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: #cbd5e1;
    white-space: nowrap;
  }
  .rl-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex: 0 0 auto;
  }
  .rl-val {
    font-weight: 600;
    white-space: nowrap;
  }

  /* Kompakt mode hides secondary details unless hovered */
  :host(.kompakt) .detail-only { display: none; }
  :host(.kompakt) .card:hover .detail-only,
  :host(.kompakt) .card.focused .detail-only { display: grid; }
  :host(.kompakt) .card:hover .detail-block,
  :host(.kompakt) .card.focused .detail-block { display: flex; }
  :host(.kompakt) .detail-block { display: none; }

  /* ---------- Bottom Center Controls ---------- */
  #bottomBar {
    position: absolute;
    left: 50%;
    bottom: 10px;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 5px 8px;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    backdrop-filter: blur(8px);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
    z-index: 15;
    pointer-events: auto;
  }
  #bottomBar button {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 26px;
    padding: 0 9px;
    border-radius: 6px;
    border: 1px solid rgba(100, 116, 139, 0.35);
    background: rgba(30, 41, 59, 0.85);
    color: var(--fg);
    font: 500 11.5px system-ui, -apple-system, sans-serif;
    cursor: pointer;
    white-space: nowrap;
  }
  #bottomBar button:hover { background: rgba(51, 65, 85, 0.95); }
  #bottomBar button.aktiv {
    background: var(--yellow);
    border-color: var(--yellow);
    color: var(--ink-dark);
    font-weight: 700;
  }
  #bottomBar button.opt-an {
    background: rgba(51, 65, 85, 0.95);
    border-color: #94a3b8;
  }
  .bsep { width: 1px; height: 18px; background: var(--border); margin: 0 1px; }

  /* ---------- Legend Mini Pill (top center) ---------- */
  #legendTop {
    position: absolute;
    left: 50%;
    top: 10px;
    transform: translateX(-50%);
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 4px 11px;
    border-radius: 999px;
    background: rgba(15, 22, 33, 0.78);
    border: 1px solid var(--border);
    font-size: 11px;
    color: var(--muted);
    z-index: 12;
    pointer-events: none;
    backdrop-filter: blur(6px);
  }
  .lg-i { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
  .lg-ln { width: 14px; height: 3px; border-radius: 2px; display: inline-block; }

  /* ---------- Hover Tooltip ---------- */
  #tip {
    position: fixed;
    display: none;
    pointer-events: none;
    z-index: 40;
    max-width: 280px;
    padding: 8px 10px;
    border-radius: 8px;
    background: rgba(12, 18, 28, 0.96);
    border: 1px solid rgba(148, 163, 184, 0.5);
    box-shadow: 0 8px 26px rgba(0, 0, 0, 0.65);
    font-size: 11.5px;
    line-height: 1.45;
  }
  #tip .t-hd { font-weight: 700; font-size: 12.5px; margin-bottom: 3px; color: #f8fafc; }
  #tip .t-sub { color: var(--muted); font-size: 11px; margin-bottom: 4px; }

  /* ---------- 2D View (Placeholder with schema_bg.svg + Live-Werte) ---------- */
  #view2d {
    position: fixed;
    inset: 46px 0 0 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 16px;
    background: #14171c;
    overflow: auto;
  }
  #view2d[hidden] { display: none; }
  .v2d-frame {
    position: relative;
    width: min(1200px, 100%);
    aspect-ratio: 1200 / 658;
    border-radius: 14px;
    overflow: hidden;
    border: 1px solid var(--border);
    box-shadow: 0 12px 36px rgba(0, 0, 0, 0.55);
    background: #1b1d21;
  }
  .v2d-frame img {
    display: block;
    width: 100%;
    height: 100%;
  }
  .v2d-badge {
    position: absolute;
    left: 14px;
    top: 12px;
    padding: 4px 10px;
    border-radius: 8px;
    background: rgba(15, 23, 42, 0.9);
    border: 1px solid var(--border);
    font-size: 11.5px;
    color: var(--muted);
  }
  .v2d-werte {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .v2d-s {
    position: absolute;
    transform: translate(-50%, -50%);
    font-weight: 600;
    white-space: nowrap;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.85);
  }
  .v2d-s.a-start { transform: translate(0, -50%); }
  .v2d-s.a-end { transform: translate(-100%, -50%); }

  svg.ik {
    width: 14px;
    height: 14px;
    flex: 0 0 auto;
    display: inline-block;
    vertical-align: -2px;
  }
  :host { color: var(--fg); font: 12.5px/1.35 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; -webkit-font-smoothing: antialiased; }
  #topbar button.zu { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 28px; border-radius: 7px; border: 1px solid #52525b; background: rgba(39,39,42,.85); color: var(--fg); cursor: pointer; padding: 0; }
  #topbar button.zu svg { width: 16px; height: 16px; }
  #bottomBar { left: 10px; transform: none; }   /* rechts unten liegen die pv3d-Knöpfe (Schichten, Sonne, Zoom) */
  #btn2d { display: none; } :host(.eingebettet) #btn2d { display: inline-flex; }
  :host(.eingebettet) #tkZu { display: none; }   /* in der Schema-Karte: zurück nur über 2D */
  /* schmal (iPhone, kleines pv3d-Fenster): keine Seitenleisten, Antippen zeigt die eine Tafel unten */
  :host(.schmal) #topbar { height: 40px; padding: 0 6px 0 8px; gap: 6px; }
  :host(.schmal) .tb-left { flex: 1 1 auto; overflow: hidden; }
  :host(.schmal) #view3d { inset: 40px 0 0 0; }
  :host(.schmal) .tb-meta, :host(.schmal) #detailSeg, :host(.schmal) .tb-title span.txt { display: none; }
  :host(.schmal) #statusPills { overflow-x: auto; scrollbar-width: none; }
  :host(.schmal) .pill { font-size: 10.5px; padding: 1px 6px; }
  :host(.schmal) .tb-title, :host(.schmal) #btn2d svg { display: none; } :host(.schmal) #btn2d { padding: 0 9px; }   /* Platz für die Plaketten (05.12.) */
  :host(.schmal) .rail { top: auto; bottom: 84px; left: 8px; right: 8px; width: auto; }
  :host(.schmal) .card:not(.focused) { display: none; }
  :host(.schmal) .card .detail-only { display: grid; }
  :host(.schmal) #legendTop { display: none; }
  :host(.schmal) #bottomBar { left: 8px; right: 8px; transform: none; bottom: 42px; overflow-x: auto; justify-content: flex-start; padding: 4px 6px; }
  :host(.schmal) #bottomBar button { padding: 0 7px; font-size: 11px; }
  :host(.schmal) #btnLinien, :host(.schmal) .bsep { display: none; }
</style><header id="topbar">
  <div class="tb-left">
    <span class="tb-title" id="tbTitle"></span>
    <span class="tb-meta" id="tbMeta">Lade Daten</span>
    <div id="statusPills"></div>
  </div>
  <div class="tb-right">
    <div class="seg seg-subtle" id="detailSeg" title="Anzeigedichte der Tafeln">
      <button data-d="alle" class="aktiv">Alle Werte</button>
      <button data-d="kompakt">Kompakt</button>
    </div>
    <div class="seg" id="ansichtSeg"><button data-v="2d" id="btn2d" title="zurück zum 2D-Schema"></button></div>
    <button class="zu" id="tkZu" title="Technik-Schicht beenden"></button>
  </div>
</header>
<main id="view3d">
  <svg id="leaders" xmlns="http://www.w3.org/2000/svg"></svg>
  <div id="namen"></div>
  <div id="legendTop">
    <span class="lg-i"><i class="lg-ln" style="background:#ef4444"></i>Vorlauf</span>
    <span class="lg-i"><i class="lg-ln" style="background:#3b82f6"></i>Rücklauf</span>
    <span class="lg-i"><i class="lg-ln" style="background:#e879f9"></i>WW / Zirk.</span>
    <span class="lg-i"><i class="lg-ln" style="background:#22d3ee"></i>Kaltwasser</span>
  </div>

  <!-- Left Rail: Erzeugung & Keller-Technik -->
  <aside class="rail" id="railLeft">
    <section class="card" id="cardWP" data-focus="wp">
      <div class="card-hd">
        <span class="card-title" id="hdWP"></span>
        <span id="wpModeBadge"></span>
      </div>
      <div class="kpi-row">
        <div class="kpi-main">
          <span class="kpi-val" id="vWpKw">–</span>
          <span class="kpi-unit">kW Wärme</span>
        </div>
        <div class="kpi-az">
          <span class="az-badge az-0" id="vAzBadge"><span class="az-lbl">AZ</span><span id="vAz">–</span></span>
          <span class="az-sub">heute <b id="vAzHeute">–</b></span>
        </div>
      </div>
      <div class="vd" id="vdBar"></div>
      <div class="bar-row" style="margin-bottom:2px">
        <span>Verdichter <b id="vVerdichter">–</b></span>
        <span id="vVollast"></span>
      </div>
      <div class="kv klein"><span class="k">VL Soll</span><span class="v" id="vWpSoll">–</span></div>
      <div class="liste detail-only">
        <div class="sep2"></div>
        <div class="kv"><span class="k">Vorlauf</span><span class="v c-red" id="vWpVl">–</span></div>
        <div class="kv"><span class="k">Rücklauf</span><span class="v c-blue" id="vWpRl">–</span></div>
        <div class="kv"><span class="k">Durchfluss</span><span class="v" id="vWpFlow">–</span></div>
        <div class="sep2"></div>
        <div class="kv"><span class="k">Strom jetzt</span><span class="v" id="vWpEl">–</span></div>
        <div class="kv"><span class="k">Strom heute</span><span class="v" id="vWpHeute">–</span></div>
        <div class="sep2"></div>
        <div class="kv"><span class="k">Außen</span><span class="v" id="vAussen">–</span></div>
        <div class="kv"><span class="k">Innen</span><span class="v" id="vRaum">–</span></div>
        <div class="kv"><span class="k">Schall</span><span class="v" id="vSchall">–</span></div>
      </div>
    </section>

    <section class="card" id="cardPuffer" data-focus="puffer">
      <div class="card-hd">
        <span class="card-title" id="hdPuffer"></span>
        <span id="pufBilanzChip"></span>
      </div>
      <div class="puf-wrap">
        <div class="puf-tank" id="pufGrad"></div>
        <div class="puf-body">
          <div class="kv"><span class="k">Puffer oben</span><span class="v" id="vPufO">–</span></div>
          <div class="kv"><span class="k">Puffer mitte</span><span class="v" id="vPufM">–</span></div>
          <div class="kv"><span class="k">Bilanz 15 min</span><span class="v" id="vPufB">–</span></div>
          <div class="kv" style="margin-top:4px;padding-top:4px;border-top:1px solid rgba(148,163,184,0.14)">
            <span class="k">Inneneinheit</span><span class="v" id="vInnenStatus">–</span>
          </div>
          <div class="kv"><span class="k">MAG Anlagendruck</span><span class="v" id="vDruck">–</span></div>
        </div>
      </div>
    </section>

    <section class="card" id="cardEntf" data-focus="entf">
      <div class="card-hd">
        <span class="card-title" id="hdEntf"></span>
        <span id="entfBadge"></span>
      </div>
      <div class="kv-grid" style="border-top:0;padding-top:0">
        <div class="kv"><span class="k">Feuchte</span><span class="v c-cyan" id="vEntF">–</span></div>
        <div class="kv"><span class="k">Keller</span><span class="v" id="vEntT">–</span></div>
        <div class="kv"><span class="k">Leistung</span><span class="v" id="vEntP">–</span></div>
        <div class="kv"><span class="k">Tank</span><span class="v" id="vEntTank">–</span></div>
      </div>
    </section>
  </aside>

  <!-- Right Rail: Heizkreis, 3 Geschosse (HKV + Klima), BWWP -->
  <aside class="rail" id="railRight">
    <section class="card" id="cardHK" data-focus="pmg">
      <div class="card-hd">
        <span class="card-title" id="hdHK"></span>
        <span id="hkPumpeBadge"></span>
      </div>
      <div class="kpi-row" style="margin-bottom:4px">
        <div class="kpi-main">
          <span class="kpi-val" id="vHkKw">–</span>
          <span class="kpi-unit">kW Wärme</span>
        </div>
      </div>
      <div class="kv klein"><span class="k">VL Soll</span><span class="v" id="vHkSoll">–</span></div>
      <div class="liste">
        <div class="sep2"></div>
        <div class="kv"><span class="k">Vorlauf</span><span class="v c-red" id="vHkVl">–</span></div>
        <div class="kv"><span class="k">Rücklauf</span><span class="v c-blue" id="vHkRl">–</span></div>
        <div class="kv"><span class="k">Durchfluss</span><span class="v" id="vHkFlow">–</span></div>
      </div>
      <div class="mix"><i id="mMischer" style="width:0%"></i></div>
      <div class="kv klein"><span class="k">Mischer PMG</span><span class="v" id="vMischer">–</span></div>
    </section>

    <section class="card hkv-card" id="cardDG" data-focus="hkv_dg">
      <div class="card-hd">
        <span class="card-title" id="hdDG"></span>
        <span class="card-sub" id="subDG">4 Kreise</span>
      </div>
      <div class="klima-bar" id="klDG"></div>
      <div class="rl-grid detail-only" id="rlDG"></div>
    </section>

    <section class="card hkv-card" id="cardOG" data-focus="hkv_og">
      <div class="card-hd">
        <span class="card-title" id="hdOG"></span>
        <span class="card-sub" id="subOG">6 Kreise</span>
      </div>
      <div class="klima-bar" id="klOG"></div>
      <div class="rl-grid detail-only" id="rlOG"></div>
    </section>

    <section class="card hkv-card" id="cardEG" data-focus="hkv_eg">
      <div class="card-hd">
        <span class="card-title" id="hdEG"></span>
        <span class="card-sub" id="subEG">7 Kreise</span>
      </div>
      <div class="klima-bar" id="klEG"></div>
      <div class="rl-grid detail-only" id="rlEG"></div>
    </section>

    <section class="card" id="cardBWWP" data-focus="bwwp">
      <div class="card-hd">
        <span class="card-title" id="hdBWWP"></span>
        <span id="bwwpBadge"></span>
      </div>
      <div class="kv-grid" style="border-top:0;padding-top:0">
        <div class="kv"><span class="k">Speicher</span><span class="v" id="vBwSp">–</span></div>
        <div class="kv"><span class="k">Leistung</span><span class="v" id="vBwP">–</span></div>
        <div class="kv"><span class="k">Warmwasser</span><span class="v c-mag" id="vWw">–</span></div>
        <div class="kv"><span class="k">Zirkulation</span><span class="v c-mag" id="vZirk">–</span></div>
        <div class="kv"><span class="k">Kaltwasser</span><span class="v c-cyan" id="vKwT">–</span></div>
        <div class="kv"><span class="k">Zapfung</span><span class="v c-cyan" id="vWasser">–</span></div>
      </div>
    </section>
  </aside>

  <!-- Bottom Camera Bar -->
  <nav id="bottomBar" aria-label="Kamera-Ansichten">
    <button data-cam="gesamt" class="aktiv" id="camGesamt"></button>
    <button data-cam="keller" id="camKeller"></button>
    <button data-cam="hkv" id="camHkv"></button>
    <button data-cam="top" id="camTop"></button>
    <span class="bsep"></span>
    <button id="btnLinien" class="opt-an" title="Führungslinien ein-/ausblenden"></button>
    <button id="btnFlow" class="opt-an" title="Wasserfluss-Animation starten/pausieren"></button>
    <button id="btnNamen" class="opt-an" title="Gerätenamen ein-/ausblenden"></button>
    <button id="btnHaus" class="opt-an" title="Haus-Hülle ein-/ausblenden (nur Technik)"></button>
  </nav>
</main>`;
const $ = (id) => sr.getElementById(id);
const Q = new URLSearchParams(location.search);
let AN = false;
const ICON = {
  cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
  grid2d: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10"/>',
  wp: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9.5" cy="12" r="3.8"/><path d="M9.5 8.2v7.6M5.7 12h7.6M16.5 9h2M16.5 12h2M16.5 15h2"/>',
  tank: '<rect x="6" y="3" width="12" height="18" rx="5"/><path d="M6 9h12M6 15h12"/>',
  drop: '<path d="M12 3c-4 5.2-6 8.2-6 11a6 6 0 0 0 12 0c0-2.8-2-5.8-6-11z"/>',
  pump: '<circle cx="12" cy="12" r="8"/><path d="M10 8.5l6 3.5-6 3.5z"/>',
  layers: '<path d="M12 3l9 4.5-9 4.5-9-4.5L12 3z"/><path d="M3 12l9 4.5 9-4.5M3 16.5L12 21l9-4.5"/>',
  wind: '<path d="M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3M3 12h8"/>',
  flame: '<path d="M12 3c2.5 3.5 5 6.2 5 9.5a5 5 0 0 1-10 0c0-2 .8-3.8 2-5.5.4 1.5 1.4 2.2 2.4 2.2-.4-2.1.1-4.3.6-6.2z"/>',
  snow: '<path d="M12 2v20M4.9 6l14.2 12M19.1 6L4.9 18M9 4l3 2 3-2M9 20l3-2 3 2"/>',
  eye: '<path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  play: '<path d="M7 4.5l12 7.5-12 7.5z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  link: '<path d="M4 18L10 12h10"/><circle cx="4" cy="18" r="2"/>',
  top: '<rect x="4" y="4" width="16" height="16" rx="2"/><circle cx="12" cy="12" r="3"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
};
const ic = (name, color = 'currentColor', size = 14) =>
  `<svg class="ik" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[name] || ''}</svg>`;

ICON.zu = '<path d="M6 6l12 12M18 6L6 18"/>'; ICON.haus = '<path d="M3 11l9-7 9 7M5 10v10h14V10"/>';
$('tbTitle').innerHTML = ic('cube', '#facc15', 16) + '<span class="txt">Technik</span>';
$('btn2d').innerHTML = ic('grid2d') + '2D';
$('tkZu').innerHTML = ic('zu');

$('hdWP').innerHTML = ic('wp', '#facc15') + 'Wärmepumpe';
$('hdPuffer').innerHTML = ic('tank', '#94a3b8') + 'Puffer · Inneneinheit · MAG';
$('hdEntf').innerHTML = ic('drop', '#22d3ee') + 'Entfeuchter Keller';
$('hdHK').innerHTML = ic('pump', '#f87171') + 'Heizkreis · PMG';
$('hdDG').innerHTML = ic('layers', '#f59e0b') + 'HKV DG';
$('hdOG').innerHTML = ic('layers', '#f59e0b') + 'HKV OG';
$('hdEG').innerHTML = ic('layers', '#f59e0b') + 'HKV EG';
$('hdBWWP').innerHTML = ic('tank', '#e879f9') + 'BWWP · Warmwasser';
$('camGesamt').innerHTML = ic('eye') + 'Gesamt';
$('camKeller').innerHTML = ic('wp') + 'Keller-Technik';
$('camHkv').innerHTML = ic('layers') + 'Steigstrang & HKV';
$('camTop').innerHTML = ic('top') + 'Draufsicht';
$('btnLinien').innerHTML = ic('link') + 'Linien';
$('btnFlow').innerHTML = ic('pause') + 'Fluss';
$('btnNamen').innerHTML = ic('eye') + 'Namen';

const LS_ANSICHT = 'vgs47_schema_ansicht';
const LS_DETAIL = 'vgs47_schema_detail';
const lsGet = (k, fb) => { try { const v = localStorage.getItem(k); return v != null ? v : fb; } catch (e) { return fb; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

const zahl = (v, d = 0) => v == null || !Number.isFinite(v) ? '–' : v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });

const getNum = (st, e) => {
  const v = parseFloat(st?.[e]?.state);
  return Number.isFinite(v) ? v : null;
};
const getStr = (st, e) => st?.[e]?.state ?? null;
const getAttr = (st, e, a) => st?.[e]?.attributes?.[a];

// ---------- 17 Heizkreise (Dashboard-Namen: „Emil 1/2“ erlaubt, keine anderen Personennamen) ----------
const KREISE = [
  // DG (4)
  { e: 'sensor.rl_bad_wand',       n: 'Bad D W', g: 'DG', v: 'binary_sensor.bad_dg_waermeanforderung', q: 0.5 },
  { e: 'sensor.rl_bad_fussboden',  n: 'Bad D',   g: 'DG', v: 'binary_sensor.bad_dg_waermeanforderung', q: 1.0 },
  { e: 'sensor.rl_dg_3',           n: 'GZ',      g: 'DG', v: 'binary_sensor.gz_waermeanforderung',     q: 0.75 },
  { e: 'sensor.rl_dg_4',           n: 'LZ',      g: 'DG', v: 'binary_sensor.lz_waermeanforderung',     q: 0.3 },
  // OG (6)
  { e: 'sensor.rl_yoga',           n: 'Yoga',    g: 'OG', v: 'binary_sensor.yoga_waermeanforderung',   q: 0.4 },
  { e: 'sensor.rl_og_bad',         n: 'Bad O',   g: 'OG', v: 'binary_sensor.bad_og_waermeanforderung', q: 1.6 },
  { e: 'sensor.rl_og_bad_wand',    n: 'Bad O W', g: 'OG', v: 'binary_sensor.bad_og_waermeanforderung', q: 0.75 },
  { e: 'sensor.rl_og_flur',        n: 'Flur O',  g: 'OG', v: 'binary_sensor.yoga_waermeanforderung',   q: 0.2 },
  { e: 'sensor.rl_og_5',           n: 'Emil 1',  g: 'OG', v: 'binary_sensor.emil_waermeanforderung',   q: 1.0, emil: true },
  { e: 'sensor.rl_og_6',           n: 'Emil 2',  g: 'OG', v: 'binary_sensor.emil_waermeanforderung',   q: 1.1, emil: true },
  // EG (7)
  { e: 'sensor.rl_wz_1',           n: 'WZ 1',    g: 'EG', v: 'switch.wz_antriebe',                     q: 1.5 },
  { e: 'sensor.rl_wz_2',           n: 'WZ 2',    g: 'EG', v: 'switch.wz_antriebe',                     q: 1.8 },
  { e: 'sensor.rl_wohnzimmer',     n: 'WG I',    g: 'EG', v: 'switch.wiga_antriebe',                   q: 1.9 },
  { e: 'sensor.rl_wz_aussen',      n: 'WG A',    g: 'EG', v: 'switch.wiga_antriebe',                   q: 1.9 },
  { e: 'sensor.rl_wz_5',           n: 'WG W',    g: 'EG', v: 'switch.wiga_antriebe',                   q: 2.4 },
  { e: 'sensor.rl_wc',             n: 'WC',      g: 'EG', v: null,                                     q: 0.25 },
  { e: 'sensor.rl_flur',           n: 'Flur E',  g: 'EG', v: null,                                     q: 0.6 },
];

// Temperatur → Farbe (22 °C blau → 28 °C orange → 35 °C rot → 50 °C hell-orange)
function tempColorHex(t, minT = 22, maxT = 35) {
  if (t == null) return '#64748b';
  const r = Math.max(0, Math.min(1, (t - minT) / (maxT - minT)));
  const c = new THREE.Color();
  if (r < 0.45) c.set(0x3b82f6).lerp(new THREE.Color(0xf59e0b), r / 0.45);
  else c.set(0xf59e0b).lerp(new THREE.Color(0xef4444), (r - 0.45) / 0.55);
  return '#' + c.getHexString();
}
function tankTempHex(t) {
  if (t == null) return '#334155';
  const r = Math.max(0, Math.min(1, (t - 12) / 42));
  const c = new THREE.Color();
  if (r < 0.30) c.set(0x06b6d4).lerp(new THREE.Color(0x3b82f6), r / 0.30);
  else if (r < 0.52) c.set(0x3b82f6).lerp(new THREE.Color(0xf59e0b), (r - 0.30) / 0.22);
  else c.set(0xf59e0b).lerp(new THREE.Color(0xef4444), (r - 0.52) / 0.48);
  return '#' + c.getHexString();
}

const B = 5.98, T = 9.5;
const KZ = -2.42, KD = -0.22, KR = -0.42, KB = KZ + 0.30;
const WPX = [0.45, 1.74], WPY0 = T + 1.9 + 2.4; // = 13.8
const KAMIN = { x: 3.33, y: 5.08 }, HKV = { x: 3.0, y: 4.9 };
const ETZ = { EG: 0, OG: 2.75, DG: 5.425 };

// Hauskoordinaten wie pv3d (inner-Gruppe): X = x, Y = z, Z = y – die Technik hängt direkt im Haus
const OX = 0, OZ = 0;
const P = (x, y, z) => new THREE.Vector3(x - OX, z, y - OZ);
const root = new THREE.Group(); root.visible = false; inner.add(root);
const SOX = 2.6, SOZ = 7.4;   // Ursprung der alten Schema-Bühne (für Kamera-Ansichten)

// Hilfs-Geometrie
const matStd = (c, opts = {}) => new THREE.MeshStandardMaterial({
  color: c, roughness: opts.r ?? 0.48, metalness: opts.m ?? 0.15,
  emissive: opts.e ?? 0x000000, emissiveIntensity: opts.ei ?? 0,
  transparent: (opts.o ?? 1) < 1, opacity: opts.o ?? 1,
  depthWrite: opts.dw ?? ((opts.o ?? 1) >= 1), side: opts.s ?? THREE.FrontSide
});
function addBox(grp, x0, x1, y0, y1, z0, z1, mat, tag = null) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, z1 - z0, y1 - y0), mat);
  m.position.copy(P((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
  if (tag) m.userData.tag = tag;
  grp.add(m);
  return m;
}
function addCyl(grp, x, y, r, z0, z1, mat, seg = 28, tag = null) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, z1 - z0, seg), mat);
  m.position.copy(P(x, y, (z0 + z1) / 2));
  if (tag) m.userData.tag = tag;
  grp.add(m);
  return m;
}
function addFloorPlate(grp, poly, z, fillHex, fillOp, lineHex, lineOp) {
  const sh = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x - OX, y - OZ)));
  const g = new THREE.ShapeGeometry(sh);
  g.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
    color: fillHex, transparent: true, opacity: fillOp, depthWrite: false, side: THREE.DoubleSide
  }));
  mesh.position.y = z;
  grp.add(mesh);
  const pts = [...poly, poly[0]].map(([x, y]) => P(x, y, z + 0.008));
  grp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({
    color: lineHex, transparent: true, opacity: lineOp
  })));
}
const ETAGEN_NAMEN = [];
function addFloorBadge(grp, txt, pos, farbe = '#64748b') {
  const c = document.createElement('canvas'); c.width = 128; c.height = 44;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(12,17,24,0.88)';
  g.strokeStyle = farbe; g.lineWidth = 2.5;
  g.beginPath(); g.roundRect(3, 3, 122, 38, 10); g.fill(); g.stroke();
  g.fillStyle = '#e2e8f0'; g.font = 'bold 22px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(txt, 64, 23);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false }));
  sp.scale.set(0.95, 0.33, 1);
  sp.position.copy(P(...pos));
  sp.renderOrder = 15;
  grp.add(sp);
  return sp;
}


// ---------- 1) Keller-Bühne & dezente Geschoss-Ebenen ----------
const stageGrp = new THREE.Group();
root.add(stageGrp);

// Subtiles Technik-Bodenraster im Keller
const grid = new THREE.GridHelper(18, 36, 0x1e293b, 0x151e2c);
grid.position.set(2.6, KZ - 0.02, 8.2);
stageGrp.add(grid);

// Kellerräume (Technik/Waschraum hervorgehoben, Flur & Nebenräume dezent)
addFloorPlate(stageGrp, [[3.65, 4.46], [5.98, 4.46], [5.98, 9.5], [0, 9.5], [0, 7.28], [3.65, 7.28]], KZ, 0x1b283b, 0.72, 0x475569, 0.75);
addFloorPlate(stageGrp, [[1.86, 4.46], [3.65, 4.46], [3.65, 7.28], [1.86, 7.28]], KZ, 0x141d2b, 0.55, 0x334155, 0.55);
addFloorPlate(stageGrp, [[0, 0], [5.98, 0], [5.98, 4.45], [0, 4.45]], KZ, 0x0f1724, 0.25, 0x1e293b, 0.35);
// Dezente Keller-Außenwandkante (Trennung Innen / Außen zur WP)
{
  const pts = [P(0, 9.5, KZ), P(5.98, 9.5, KZ), P(5.98, 9.5, KD), P(0, 9.5, KD), P(0, 9.5, KZ)];
  stageGrp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.45 })));
}
ETAGEN_NAMEN.push({ t: 'KG', p: P(6.55, 8.9, KZ + 0.2), k: 'et' });

// Schwebende Glas-Ebenen für EG, OG, DG (nur Umriss, damit Technik im Vordergrund bleibt)
for (const [g, z] of Object.entries(ETZ)) {
  const poly = g === 'EG'
    ? [[0, 1.5], [5.98, 1.5], [5.98, 9.5], [0, 9.5]]
    : g === 'OG'
    ? [[0, 2.2], [5.98, 2.2], [5.98, 9.5], [0, 9.5]]
    : [[0.4, 2.8], [5.58, 2.8], [5.58, 9.0], [0.4, 9.0]];
  addFloorPlate(stageGrp, poly, z, 0x172233, 0.10, 0x475569, 0.30);
  ETAGEN_NAMEN.push({ t: g, p: P(6.55, 5.2, z + 0.25), k: 'et' });
}

// Kamin-Steigschacht (halbtransparente vertikale Führungssäule)
{
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(0.54, 8.8, 0.56),
    new THREE.MeshBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.14, depthWrite: false })
  );
  m.position.copy(P(KAMIN.x + 0.05, KAMIN.y, 1.8));
  stageGrp.add(m);
  const edges = new THREE.EdgesGeometry(m.geometry);
  const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x475569, transparent: true, opacity: 0.42 }));
  line.position.copy(m.position);
  stageGrp.add(line);
}

// ---------- 2) Interaktive 3D-Geräte (feiner ausgearbeitet) ----------
const HIT_MESHES = [];
const DEVICE_GROUPS = {};
const ANCHORS = {}; // 3D-Weltpunkte für Leader-Linien

function regHit(mesh, tag) {
  mesh.userData.tag = tag;
  HIT_MESHES.push(mesh);
}

const NAMEN = [];   // Gerätenamen im 3D (HTML, Claude 03.12.2026: „BWWP müsste rein“ → alle Geräte beschriftet wie im 2D)
// --- WP CHA-07 (außen) ---
const wpGrp = new THREE.Group(); root.add(wpGrp); DEVICE_GROUPS.wp = wpGrp;
const wpX = (WPX[0] + WPX[1]) / 2, wpY = WPY0 + 0.28;
const wpBody = addBox(wpGrp, WPX[0], WPX[1], WPY0, WPY0 + 0.56, 0.05, 1.03, matStd(0xdbe2ea, { r: 0.42, m: 0.2 }), 'wp');
regHit(wpBody, 'wp');
// Sockel
addBox(wpGrp, WPX[0] + 0.08, WPX[1] - 0.08, WPY0 + 0.06, WPY0 + 0.5, 0, 0.05, matStd(0x334155));
// Lüfter-Auslass & rotierende Flügel (beidseitig sichtbar: Ausblasung zum Haus, Ansauggitter zur Straße)
const wpRingMat = new THREE.MeshBasicMaterial({ color: 0x64748b });
for (const wy of [WPY0 - 0.01]) {   // Ausblasung zum Haus/Windfang (pv3d: Ansaugung zur Straße)
  const wpRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.032, 12, 28), wpRingMat);
  wpRing.position.copy(P(wpX - 0.16, wy, 0.55));
  wpGrp.add(wpRing);
}
const wpFan = new THREE.Group();
wpFan.position.copy(P(wpX - 0.16, WPY0 - 0.02, 0.55));
for (let i = 0; i < 3; i++) {
  const bl = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.27, 0.015), matStd(0x334155, { r: 0.35 }));
  bl.position.set(Math.sin(i * 2.094) * 0.13, Math.cos(i * 2.094) * 0.13, 0);
  bl.rotation.z = -i * 2.094 + 0.35;
  wpFan.add(bl);
}
wpGrp.add(wpFan);
// Lamellen auf der rechten Gerätefront (Straßenseite)
for (let i = 0; i < 5; i++) {
  addBox(wpGrp, WPX[1] - 0.42, WPX[1] - 0.08, WPY0 + 0.56, WPY0 + 0.58, 0.28 + i * 0.12, 0.33 + i * 0.12, matStd(0x475569));
}
// Status-Leiste oben auf WP
const wpLedMat = new THREE.MeshBasicMaterial({ color: 0x475569 });
addBox(wpGrp, WPX[0] + 0.06, WPX[1] - 0.06, WPY0 + 0.06, WPY0 + 0.50, 1.03, 1.09, wpLedMat);
ANCHORS.wp = P(wpX, wpY, 0.72);
// Luftstrom: halbdurchsichtiger Pfeil von der WP Richtung Haus (nur bei Lauf, Abtauen orange)
const wpLuftMat = new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.28, depthWrite: false });
const wpLuft = new THREE.Group();
{ const schaft = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.5, 20, 1, true), wpLuftMat); schaft.position.y = 0.75;
  const spitze = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.55, 20), wpLuftMat); spitze.position.y = 1.75; wpLuft.add(schaft, spitze); }
wpLuft.position.copy(P(wpX - 0.16, WPY0 - 0.05, 0.55)); wpLuft.rotation.x = -Math.PI / 2; wpLuft.visible = false; wpGrp.add(wpLuft);

// --- Daikin-Außengerät 3MXM52A (05.12.2026, Nutzer: „gehört die Außeneinheit nicht zur Technik?“) ---
// Lage wie pv3d: Garagenterrasse vor dem SW-Giebel (x B+0,12…+0,53, y 4,26–5,24, Unterkante GH 2,6 + 0,08), bläst vom Haus weg (+x).
// Lauf-Leiste grün = Verdichter läuft, Luftkegel rot = heizt / blau = kühlt, Lüfter dreht. Kältemittel-Leitungen: Weg unbekannt → nicht gezeichnet.
const DKA = { x0: B + 0.12, x1: B + 0.528, y0: 4.263, y1: 5.237, z0: 2.68, z1: 3.414 };
const dkaGrp = new THREE.Group(); root.add(dkaGrp); DEVICE_GROUPS.daikin_aussen = dkaGrp;
const dkaBody = addBox(dkaGrp, DKA.x0, DKA.x1, DKA.y0, DKA.y1, DKA.z0, DKA.z1, matStd(0xe5e7eb, { r: 0.42, m: 0.2 }), 'daikin_aussen');
regHit(dkaBody, 'daikin_aussen');
const dkaRing = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.025, 12, 28), new THREE.MeshBasicMaterial({ color: 0x64748b }));
dkaRing.position.copy(P(DKA.x1 + 0.01, DKA.y0 + 0.36, (DKA.z0 + DKA.z1) / 2)); dkaRing.rotation.y = Math.PI / 2; dkaGrp.add(dkaRing);
const dkaFan = new THREE.Group(); dkaFan.position.copy(P(DKA.x1 + 0.015, DKA.y0 + 0.36, (DKA.z0 + DKA.z1) / 2)); dkaFan.rotation.y = Math.PI / 2;
for (let i = 0; i < 3; i++) { const bl = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.2, 0.012), matStd(0x334155, { r: 0.35 }));
  bl.position.set(Math.sin(i * 2.094) * 0.1, Math.cos(i * 2.094) * 0.1, 0); bl.rotation.z = -i * 2.094 + 0.35; dkaFan.add(bl); }
dkaGrp.add(dkaFan);
const dkaLed = new THREE.MeshBasicMaterial({ color: 0x475569 });
addBox(dkaGrp, DKA.x0 + 0.04, DKA.x1 - 0.04, DKA.y0 + 0.05, DKA.y1 - 0.05, DKA.z1, DKA.z1 + 0.04, dkaLed);
const dkaLuftMat = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.28, depthWrite: false });
const dkaLuft = new THREE.Group();
{ const schaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.1, 20, 1, true), dkaLuftMat); schaft.position.y = 0.55;
  const spitze = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.45, 20), dkaLuftMat); spitze.position.y = 1.32; dkaLuft.add(schaft, spitze); }
dkaLuft.position.copy(P(DKA.x1 + 0.03, DKA.y0 + 0.36, (DKA.z0 + DKA.z1) / 2)); dkaLuft.rotation.z = -Math.PI / 2; dkaLuft.visible = false; dkaGrp.add(dkaLuft);
ANCHORS.daikin_aussen = P((DKA.x0 + DKA.x1) / 2, (DKA.y0 + DKA.y1) / 2, DKA.z1);
NAMEN.push({ t: 'Daikin außen', p: P((DKA.x0 + DKA.x1) / 2, (DKA.y0 + DKA.y1) / 2, DKA.z1 + 0.2) });
const dkaLaeuft = (st) => st && (getStr(st, 'binary_sensor.klima_verdichter_lauft') === 'on' || (getNum(st, 'sensor.klima_leistung_geschatzt') ?? 0) > 50);

// --- Puffer (mit Live-Temperaturschichtung!) ---
const pufGrp = new THREE.Group(); root.add(pufGrp); DEVICE_GROUPS.puffer = pufGrp;
const pufCanvas = document.createElement('canvas'); pufCanvas.width = 16; pufCanvas.height = 128;
const pufTex = new THREE.CanvasTexture(pufCanvas); pufTex.colorSpace = THREE.SRGBColorSpace;
const pufCoreMat = new THREE.MeshStandardMaterial({ map: pufTex, roughness: 0.45, metalness: 0.1, emissive: 0xffffff, emissiveMap: pufTex, emissiveIntensity: 0.75 });
const pufCore = addCyl(pufGrp, 0.47, 7.71, 0.32, KZ + 0.08, KZ + 1.68, pufCoreMat, 28, 'puffer');
regHit(pufCore, 'puffer');
// Äußere halbtransparente Hülle + Deckel/Boden
const pufShell = addCyl(pufGrp, 0.47, 7.71, 0.37, KZ + 0.02, KZ + 1.75, matStd(0x94a3b8, { o: 0.24, r: 0.2, m: 0.3, dw: false }), 28, 'puffer');
regHit(pufShell, 'puffer');
addCyl(pufGrp, 0.47, 7.71, 0.375, KZ, KZ + 0.06, matStd(0x475569));
addCyl(pufGrp, 0.47, 7.71, 0.375, KZ + 1.72, KZ + 1.78, matStd(0x64748b));
ANCHORS.puffer = P(0.47, 7.71, KZ + 1.25);

// --- Inneneinheit + MAG ---
const ieGrp = new THREE.Group(); root.add(ieGrp); DEVICE_GROUPS.innen = ieGrp;
const ieBody = addBox(ieGrp, 1.15, 1.65, 7.26, 7.60, KZ + 1.0, KZ + 1.92, matStd(0xe2e8f0, { r: 0.35 }), 'puffer');
regHit(ieBody, 'puffer');
// Display auf der Front (beidseitig sichtbar)
const ieDispMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
addBox(ieGrp, 1.26, 1.54, 7.24, 7.26, KZ + 1.48, KZ + 1.68, ieDispMat);
addBox(ieGrp, 1.26, 1.54, 7.60, 7.62, KZ + 1.48, KZ + 1.68, ieDispMat);
// 3-Wege-Umschaltventil unter Inneneinheit
const umschaltMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.35, roughness: 0.35 });
const umschalt = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), umschaltMat);
umschalt.position.copy(P(1.5, 7.42, KB + 0.12));
ieGrp.add(umschalt);

// MAG (Nutzer 03.12.2026, Foto IMG_9633): weiß, rund und flach, steht auf dem Boden vor dem Puffer unter der Inneneinheit;
// Anschluss unten heraus in die waagrechte Haupt-RL
const MAGX = 1.02, MAGY = 7.9;
const magMat = matStd(0xf8fafc, { r: 0.4, m: 0.1 });
const mag = new THREE.Mesh(new THREE.SphereGeometry(0.3, 28, 18), magMat);
mag.scale.set(1, 0.62, 1); mag.position.copy(P(MAGX, MAGY, KZ + 0.27)); ieGrp.add(mag);
addCyl(ieGrp, MAGX, MAGY, 0.24, KZ, KZ + 0.1, matStd(0xcbd5e1, { r: 0.5 }));   // Standring
regHit(mag, 'puffer');
{ const m = matStd(0x3b82f6); addCyl(ieGrp, MAGX, MAGY, 0.022, KZ + 0.03, KZ + 0.1, m);
  addBox(ieGrp, MAGX - 0.022, MAGX + 0.022, 7.5, MAGY, KZ + 0.02, KZ + 0.06, m);
  addCyl(ieGrp, MAGX, 7.5, 0.022, KZ + 0.04, KB, m); }

// --- Entfeuchter Keller --- (Nutzer 03.12.2026: in der Ecke, wo die BWWP-Leitungen am Wandpfeiler zur Decke hochgehen, PF 3,55 / y 7,4)
const EX0 = 3.74, EY0 = 7.56;
const entfGrp = new THREE.Group(); root.add(entfGrp); DEVICE_GROUPS.entf = entfGrp;
const entfBody = addBox(entfGrp, EX0, EX0 + 0.47, EY0, EY0 + 0.35, KZ, KZ + 0.68, matStd(0xcbd5e1, { r: 0.45 }), 'entf');
regHit(entfBody, 'entf');
// Sichtbarer Wassertank im Entfeuchter (Füllstand dynamisch, zur Kamera hin sichtbar)
const entfTankMat = matStd(0x06b6d4, { e: 0x0891b2, ei: 0.45, o: 0.92 });
const entfTank = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.10), entfTankMat);
entfTank.position.copy(P(EX0 + 0.235, EY0 + 0.36, KZ + 0.22));
entfGrp.add(entfTank);
const entfLedMat = new THREE.MeshBasicMaterial({ color: 0x64748b });
addBox(entfGrp, EX0 + 0.07, EX0 + 0.40, EY0 + 0.33, EY0 + 0.37, KZ + 0.63, KZ + 0.68, entfLedMat);
ANCHORS.entf = P(EX0 + 0.235, EY0 + 0.17, KZ + 0.45);

// --- PMG (Pumpengruppe + Mischer) ---
const pmgGrp = new THREE.Group(); root.add(pmgGrp); DEVICE_GROUPS.pmg = pmgGrp;
const pmgBody = addBox(pmgGrp, 3.04, 3.48, 7.08, 7.32, KZ + 0.92, KZ + 1.62, matStd(0x1e293b, { r: 0.4, m: 0.3 }), 'pmg');
regHit(pmgBody, 'pmg');
// Pumpen-Rotor an der PMG-Front (zur Kamera hin sichtbar)
const pmgPumpRingMat = new THREE.MeshBasicMaterial({ color: 0x64748b });
const pmgPumpRing = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.024, 10, 20), pmgPumpRingMat);
pmgPumpRing.position.copy(P(3.26, 7.33, KZ + 1.40));
pmgGrp.add(pmgPumpRing);
const pmgRotor = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.032, 0.02), new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
pmgRotor.position.copy(P(3.26, 7.34, KZ + 1.40));
pmgGrp.add(pmgRotor);
// Mischer-Anzeige an der PMG-Front
const pmgMixMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
const pmgMix = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 18), pmgMixMat);
pmgMix.rotation.x = Math.PI / 2;
pmgMix.position.copy(P(3.26, 7.33, KZ + 1.12));
pmgGrp.add(pmgMix);
ANCHORS.pmg = P(3.26, 7.20, KZ + 1.35);

// --- BWWP (geschichteter Speicher + Wendel + Lüfter + WW/Zirk/KW) ---
const bwwpGrp = new THREE.Group(); root.add(bwwpGrp); DEVICE_GROUPS.bwwp = bwwpGrp;
const bwCanvas = document.createElement('canvas'); bwCanvas.width = 16; bwCanvas.height = 128;
const bwTex = new THREE.CanvasTexture(bwCanvas); bwTex.colorSpace = THREE.SRGBColorSpace;
const bwCoreMat = new THREE.MeshStandardMaterial({ map: bwTex, roughness: 0.42, metalness: 0.1, emissive: 0xffffff, emissiveMap: bwTex, emissiveIntensity: 0.75 });
const bwCore = addCyl(bwwpGrp, 4.18, 5.07, 0.30, KZ + 0.06, KZ + 1.50, bwCoreMat, 28, 'bwwp');
regHit(bwCore, 'bwwp');
const bwShell = addCyl(bwwpGrp, 4.18, 5.07, 0.35, KZ + 0.02, KZ + 1.54, matStd(0xe2e8f0, { o: 0.22, r: 0.2, dw: false }), 28, 'bwwp');
regHit(bwShell, 'bwwp');
// Wärmepumpen-Kopf oben auf der BWWP
const bwHead = addCyl(bwwpGrp, 4.18, 5.07, 0.355, KZ + 1.54, KZ + 1.94, matStd(0xf1f5f9, { r: 0.35 }), 28, 'bwwp');
regHit(bwHead, 'bwwp');
// Puffer-Status (03.12.2026, Nutzer „laden/entladen/ruhen nur mit Farben, erster Blick“): Ring oben + unten, grün lädt · amber entlädt · grau ruht (wie die Chips)
const pufRingMat = new THREE.MeshBasicMaterial({ color: 0x475569 });
for (const z of [KZ + 1.78, KZ + 0.05]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.385, 0.032, 10, 32), pufRingMat); r.rotation.x = Math.PI / 2; r.position.copy(P(0.47, 7.71, z)); pufGrp.add(r); }
const bwRingMat = new THREE.MeshBasicMaterial({ color: 0x64748b });
const bwRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.024, 10, 24), bwRingMat);
bwRing.rotation.x = Math.PI / 2;
bwRing.position.copy(P(4.18, 5.07, KZ + 1.95));
bwwpGrp.add(bwRing);
// Wärmetauscher-Wendel sichtbar im Inneren der BWWP
{
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const a = i * 0.65;
    pts.push(P(4.18 + Math.cos(a) * 0.21, 5.07 + Math.sin(a) * 0.21, KZ + 0.35 + (i / 40) * 0.68));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const wendel = new THREE.Mesh(new THREE.TubeGeometry(curve, 60, 0.02, 6, false), matStd(0xf59e0b, { e: 0xd97706, ei: 0.25 }));
  bwwpGrp.add(wendel);
}
ANCHORS.bwwp = P(4.35, 5.07, KZ + 1.35);
// Zirkulationspumpe am Zirk.-Rücklauf (Nutzer 03.12.2026: „die drei Leitungen und die Zirkpumpe andeuten“), grün = läuft wie im 2D
const zirkPumpeMat = new THREE.MeshBasicMaterial({ color: 0x475569 });
{ const g = new THREE.Group(); g.position.copy(P(3.75, 5.3, -1.3));
  const k = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.1, 18), matStd(0x1e293b, { r: 0.4 })); k.rotation.z = Math.PI / 2; g.add(k);
  const r = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.016, 8, 20), zirkPumpeMat); r.rotation.y = Math.PI / 2; r.position.x = 0.055; g.add(r);
  bwwpGrp.add(g); }
NAMEN.push({ t: 'Wärmepumpe', p: P((WPX[0] + WPX[1]) / 2, WPY0 + 0.28, 1.25) }, { t: 'Puffer', p: P(0.47, 7.71, KZ + 1.98) },
  { t: 'Inneneinheit', p: P(1.4, 7.43, KZ + 2.12) }, { t: 'MAG', p: P(MAGX, MAGY, KZ + 0.62) }, { t: 'PMG', p: P(3.26, 7.2, KZ + 1.85) },
  { t: 'Entfeuchter', p: P(EX0 + 0.235, EY0 + 0.17, KZ + 0.9) }, { t: 'BWWP', p: P(4.18, 5.07, KZ + 2.22), k: 'bw' },
  { t: 'WW', p: P(3.2, 6.2, KR + 0.2), k: 'ww' }, { t: 'Zirk.', p: P(3.75, 5.3, -1.1), k: 'ww' }, { t: 'KW', p: P(3.3, 8.2, KR + 0.1), k: 'kw' });

// --- 3 HKV-Verteilerbalken (EG 7, OG 6, DG 4 Kreise) + Daikin-Innengeräte ---
const HKV_CIRCUITS = {}; // entity -> { pipeMat, dotMat }
const DAIKIN_GLOW = {};  // EG/OG/DG -> mat
const DAIKIN_LUFT = {};  // EG/OG/DG -> Luftkegel

for (const g of ['EG', 'OG', 'DG']) {
  const z = ETZ[g];
  const grp = new THREE.Group(); root.add(grp); DEVICE_GROUPS['hkv_' + g.toLowerCase()] = grp;
  const ks = KREISE.filter((k) => k.g === g);
  const w = Math.max(0.85, ks.length * 0.16 + 0.18);
  // Schrank-Rückwand
  const box = addBox(grp, HKV.x - 0.08, HKV.x + 0.08, HKV.y - w / 2, HKV.y + w / 2, z + 0.24, z + 0.96, matStd(0x1e293b, { r: 0.5, o: 0.85 }), 'hkv_' + g.toLowerCase());
  regHit(box, 'hkv_' + g.toLowerCase());
  // Roter VL-Balken & Blauer RL-Balken
  addBox(grp, HKV.x - 0.13, HKV.x - 0.06, HKV.y - w / 2 + 0.06, HKV.y + w / 2 - 0.06, z + 0.72, z + 0.80, matStd(0xef4444, { e: 0x991b1b, ei: 0.35 }));
  addBox(grp, HKV.x - 0.13, HKV.x - 0.06, HKV.y - w / 2 + 0.06, HKV.y + w / 2 - 0.06, z + 0.44, z + 0.52, matStd(0x3b82f6, { e: 0x1d4ed8, ei: 0.35 }));
  // Einzelne Kreis-Abgänge + Temperatur-Schlaufen auf der Bodenplatte
  ks.forEach((k, idx) => {
    const yy = HKV.y - w / 2 + 0.14 + idx * ((w - 0.28) / Math.max(1, ks.length - 1));
    const pMat = matStd(0xf59e0b, { e: 0xf59e0b, ei: 0.25 });
    // Vertikaler Kreis-Stutzen am Verteiler
    addCyl(grp, HKV.x - 0.11, yy, 0.022, z + 0.14, z + 0.72, pMat, 10, 'hkv_' + g.toLowerCase());
    // Kurzer horizontaler Abgang auf die Etagen-Platte (visualisiert offene/geschlossene Kreise)
    const dirX = idx % 2 === 0 ? -1 : 1;
    const len = 0.75 + (idx % 3) * 0.28;
    const stub = new THREE.Mesh(new THREE.BoxGeometry(len, 0.032, 0.05), pMat);
    stub.position.copy(P(HKV.x + dirX * (len / 2 + 0.18), yy, z + 0.06));
    regHit(stub, 'hkv_' + g.toLowerCase());
    grp.add(stub);
    HKV_CIRCUITS[k.e] = { mat: pMat, stub };
  });

  // Daikin-Innengeräte (Claude 03.12.2026): WiGa wie pv3d (Hauswand zum WiGa, über der WZ-Öffnung, x 2,84–3,67);
  // Emil (Nutzer 03.12.): SW-Fassade links neben der Fenstertür (Tür y 3,55 – von innen gesehen links = Richtung Garten, Annahme);
  // DG Dachspitz: unter dem linken Giebelfenster der Gartenseite (Glas-Firstaufbau, Wand y 3,75)
  const DK = { EG: { x0: 2.84, x1: 3.67, y0: -0.25, y1: -0.02, z0: 2.52, z1: 2.92, lang: 'x', vorn: -1 },
               OG: { x0: 5.65, x1: 5.87, y0: 0.97, y1: 1.77, z0: 4.2, z1: 4.49, lang: 'y', vorn: -1 },
               DG: { x0: 1.45, x1: 2.25, y0: 3.76, y1: 3.98, z0: 9.58, z1: 9.87, lang: 'x', vorn: 1 } }[g];   // Nutzer 03.12.: unter dem linken Giebelfenster SO/Garten (Glasaufbau, linke Scheibe x 3,33–4,5, Wand y 3,75); Höhe optisch ins DG gezogen
  const dkMat = matStd(0xf1f5f9, { r: 0.35 });
  const dkLed = new THREE.MeshBasicMaterial({ color: 0x475569 });   // Lauf-Leiste oben wie WP/BWWP: grün = läuft
  addBox(grp, DK.x0 + 0.05, DK.x1 - 0.05, DK.y0 + 0.03, DK.y1 - 0.03, DK.z1, DK.z1 + 0.04, dkLed);
  addBox(grp, DK.x0, DK.x1, DK.y0, DK.y1, DK.z0, DK.z1, dkMat, 'hkv_' + g.toLowerCase());
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x475569, transparent: true, opacity: 0.45 });
  const glow = DK.lang === 'x'
    ? new THREE.Mesh(new THREE.BoxGeometry(DK.x1 - DK.x0 - 0.08, 0.04, 0.05), glowMat)
    : new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, DK.y1 - DK.y0 - 0.08), glowMat);
  glow.position.copy(DK.lang === 'x' ? P((DK.x0 + DK.x1) / 2, DK.y0 - 0.02, DK.z0 + 0.04) : P(DK.x0 - 0.02, (DK.y0 + DK.y1) / 2, DK.z0 + 0.04));
  grp.add(glow);
  DAIKIN_GLOW[g] = glowMat;
  { // Luftstrom aus dem Gerät (nur bei Lauf; rot heizt, blau kühlt) – Nutzer 03.12.: „sieht nicht sofort, dass die WiGa läuft“
    const lm = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.32, depthWrite: false });
    const kegel = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.0, 20, 1, true), lm);   // Spitze (+Y) zeigt ins Gerät, Luft geht nach vorn und leicht nach unten
    const k = Math.PI / 2 - 0.5;
    if (DK.lang === 'x') { const yv = DK.vorn < 0 ? DK.y0 - 0.5 : DK.y1 + 0.5; kegel.position.copy(P((DK.x0 + DK.x1) / 2, yv, DK.z0 - 0.2)); kegel.rotation.x = DK.vorn < 0 ? k : -k; }
    else { kegel.position.copy(P(DK.x0 - 0.5, (DK.y0 + DK.y1) / 2, DK.z0 - 0.2)); kegel.rotation.z = -k; }
    kegel.visible = false; grp.add(kegel); DAIKIN_LUFT[g] = { kegel, lm, dkMat, dkLed }; }
  NAMEN.push({ t: g === 'EG' ? 'Daikin WiGa · EG' : g === 'OG' ? 'Daikin Emil · OG' : 'Daikin · DG', p: P((DK.x0 + DK.x1) / 2, (DK.y0 + DK.y1) / 2, DK.z1 + 0.12) });

  ANCHORS['hkv_' + g.toLowerCase()] = P(HKV.x + 0.15, HKV.y, z + 0.65);
}

// ---------- 3) Rohrführung & animierter Wasserfluss ----------
const FL = { pfade: [], aktiv: true, t0: performance.now(), lastRender: 0 };
const RV = 0xef4444, RR = 0x3b82f6, RWW = 0xe879f9, RKW = 0x22d3ee;

const FLUSS_TEX = (() => {
  const c = document.createElement('canvas'); c.width = 128; c.height = 4;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 128, 0);
  gr.addColorStop(0.0, 'rgba(255,255,255,0.68)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.68)');
  gr.addColorStop(0.68, 'rgba(255,255,255,1.0)');
  gr.addColorStop(0.82, 'rgba(255,255,255,0.68)');
  gr.addColorStop(1.0, 'rgba(255,255,255,0.68)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 4);
  return c;
})();

function rohr(pts, farbe, art, r = 0.042) {
  const v = pts.map((p) => P(...p));
  const cp = new THREE.CurvePath();
  for (let i = 1; i < v.length; i++) cp.add(new THREE.LineCurve3(v[i - 1], v[i]));
  const len = cp.getLength();
  const tex = new THREE.CanvasTexture(FLUSS_TEX);
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(1, len / 0.68), 1);
  const mat = new THREE.MeshBasicMaterial({ color: farbe, map: tex, transparent: true, opacity: 0.94, depthWrite: false });
  const tube = new THREE.Mesh(new THREE.TubeGeometry(cp, Math.max(16, Math.round(len * 20)), r, 8, false), mat);
  tube.renderOrder = 8;
  root.add(tube);
  const p = { tube, tex, mat, art, baseColor: farbe, f: 0 };
  FL.pfade.push(p);
  return p;
}
const V = (pts, dx = 0.13) => pts.map(([x, y, z]) => [x + dx, y, z]);

// 1) WP ↔ Inneneinheit (wie pv3d.html)
{
  const zu = (d) => [
    [WPX[0] + 0.12 + d, WPY0 + 0.28, 0.08],
    [WPX[0] + 0.12 + d, WPY0 + 0.28, -0.48],
    [0.14 + d, WPY0 + 0.28, -0.48],
    [0.14 + d, T, KR + d * 0.5],
    [0.14 + d, 7.42 + d, KR + d * 0.5],
    [1.32 + d, 7.42 + d, KR + d * 0.5],
  ];
  rohr([...zu(0).slice(0, -1), [1.08, 7.42, KR], [1.08, 7.42, KZ + 0.85], [1.32, 7.42, KZ + 0.85], [1.32, 7.42, KZ + 1.0]], RV, 'wp', 0.048);
  rohr([[1.12, 7.52, KB], [1.12, 7.52, KR + 0.06], ...zu(0.14).slice(0, -1).reverse()], RR, 'wp', 0.048);   // Nutzer 03.12.: keine Ecke über der Inneneinheit, RL geht am Steigrohr runter
}
// 2) Inneneinheit → T-Stück → Puffer (parallel) & PMG
rohr([[1.50, 7.42, KZ + 1.0], [1.50, 7.42, KB + 0.12]], RV, 'fbh', 0.048);
rohr([[1.50, 7.42, KB + 0.12], [3.25, 7.42, KB + 0.12], [3.25, 7.20, KB + 0.12], [3.25, 7.20, KZ + 0.92]], RV, 'hk', 0.046);
rohr([[1.50, 7.42, KB + 0.12], [1.00, 7.42, KB + 0.12], [1.00, 7.42, KZ + 1.45], [0.80, 7.55, KZ + 1.45]], RV, 'puffer', 0.044);
// Haupt-RL am Boden (PMG → MAG → T-Stück → Puffer / WP)
rohr([[3.38, 7.20, KZ + 0.92], [3.38, 7.52, KB], [1.12, 7.52, KB]], RR, 'hk', 0.046);
rohr([[0.75, 7.62, KB], [0.75, 7.52, KB], [1.12, 7.52, KB]], RR, 'puffer', 0.044);

// 3) Inneneinheit ↔ BWWP (WW-Ladung)
{
  const PF = 3.55;
  const weg = (d) => [
    [1.58 + d, 7.40 + d, KB + 0.24],
    [PF + d, 7.40 + d, KB + 0.24],
    [PF + d, 7.40 + d, KR + 0.06],
    [3.74 + d, 7.40 + d, KR + 0.06],
    [3.74 + d, 5.07, KR + 0.06],
  ];
  rohr([[1.58, 7.42, KZ + 1.0], ...weg(0), [3.74, 4.95, KZ + 0.95], [3.88, 4.95, KZ + 0.95]], RV, 'ww', 0.036);
  rohr([[3.88, 5.20, KZ + 0.34], [3.86, 5.20, KR + 0.06], ...weg(0.13).slice(1, 4).reverse(), [1.71, 7.53, KB + 0.24], [1.71, 7.53, KB], [1.12, 7.52, KB]], RR, 'ww', 0.036);
}
// 4) BWWP-Anschlüsse rechts: WW (oben), Zirkulation (Mitte), Kaltwasser (unten)
// WW/Zirk/KW: in echt hinten links (Foto IMG_9630), im 3D bewusst rechts an der BWWP angedeutet, damit man sie sieht (Nutzer 03.12.2026); y ≥ 5,15 = am pv3d-Akku vorbei
{ // gleiche Koordinaten wie pv3d Wasser-Schicht (W_BW, W_SYR, W_R Nordecke, KRw/KRz); Steigstrang nur als kurzer Stummel
  const BW = [4.15, 4.98, 0.33, 1.8], SYR = [4.1, 9.18], NO = { ww: [0.48, 9.2], zk: [0.53, 9.2] }, KRw = KR + 0.08, KRz = KR - 0.18;
  rohr([[BW[0], BW[1], KZ + BW[3]], [BW[0], BW[1], KRw], [3.2, BW[1], KRw], [3.2, NO.ww[1] - 0.06, KRw], [NO.ww[0], NO.ww[1] - 0.06, KRw], [NO.ww[0], NO.ww[1], KRw], [NO.ww[0], NO.ww[1], KD + 0.25]], RWW, 'zapf', 0.036);
  rohr([[NO.zk[0], NO.zk[1], KD + 0.25], [NO.zk[0], NO.zk[1], KRz], [NO.zk[0], NO.zk[1] - 0.18, KRz], [3.1, NO.zk[1] - 0.18, KRz], [3.1, 5.3, KRz], [3.75, 5.3, KRz], [3.75, 5.3, -1.5], [3.9, 5.2, -1.5]], RWW, 'zirk', 0.03);
  rohr([[3.3, SYR[1], KR], [3.3, BW[1], KR], [BW[0] - BW[2] - 0.12, BW[1], KR], [BW[0] - BW[2] - 0.12, BW[1], KZ + 0.25], [BW[0] - BW[2], BW[1], KZ + 0.25]], RKW, 'zapf', 0.036);
}

// 5) PMG → Decke → Kamin → Steigleitung EG / OG / DG → HKV
{
  const a = [[3.25, 7.20, KZ + 1.62], [3.25, 7.20, KR], [KAMIN.x, 7.20, KR], [KAMIN.x, KAMIN.y, KR], [KAMIN.x, KAMIN.y, ETZ.DG + 0.72]];
  rohr(a, RV, 'hk', 0.044);
  rohr(V(a, 0.14).reverse(), RR, 'hk', 0.044);
  for (const g of ['EG', 'OG', 'DG']) {
    const z = ETZ[g];
    rohr([[KAMIN.x, KAMIN.y, z + 0.74], [HKV.x + 0.04, HKV.y, z + 0.74]], RV, 'hk', 0.034);
    rohr([[HKV.x + 0.04, HKV.y + 0.08, z + 0.48], [KAMIN.x + 0.14, KAMIN.y + 0.08, z + 0.48]], RR, 'hk', 0.034);
  }
}
// 05.12.2026 (Entwurf Hintergrund): eigene Lichter in einer Gruppe – pv3d schaltet sie aus, wenn es das zentrale Röntgen-Licht hat (ctx.eigenesLicht === false)
const lichtGrp = new THREE.Group(); root.add(lichtGrp);
lichtGrp.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.9));
{ const d1 = new THREE.DirectionalLight(0xffffff, 1.05); d1.position.set(12, 20, 14); lichtGrp.add(d1); lichtGrp.add(d1.target);
  const d2 = new THREE.DirectionalLight(0x93c5fd, 0.45); d2.position.set(-14, 8, -10); lichtGrp.add(d2); lichtGrp.add(d2.target); }
lichtGrp.visible = ctx.eigenesLicht !== false;

// Schema-Bühne → Welt (pv3d-Haus ist verschoben und gedreht)
const welt = (v) => { inner.updateMatrixWorld(); return inner.localToWorld(new THREE.Vector3(v.x + SOX, v.y, v.z + SOZ)); };
const W = (v) => inner.localToWorld(v.clone());
let schmal = false;

// ---------- 4) Kamera-Presets & sanfte Übergänge (Straßenseite +X/+Z → WP/Puffer links, HKV/BWWP rechts = 0 gekreuzte Linien!) ----------
const CAMS = {
  gesamt: { pos: new THREE.Vector3(8.4, 8.6, 21.8),    target: new THREE.Vector3(0.0, 3.5, 0.8) },   // Daikin DG jetzt auf 9,6 m (Zeichnung 04.12.)   // höher/weiter: Daikin DG unter dem Glasaufbau im Bild
  keller: { pos: new THREE.Vector3(5.6, 2.9, 14.8),    target: new THREE.Vector3(-0.35, -0.95, 1.8) },
  hkv:    { pos: new THREE.Vector3(5.6, 4.6, 8.8),     target: new THREE.Vector3(0.4, 2.75, -2.2) },
  top:    { pos: new THREE.Vector3(0.2, 16.5, 4.4),    target: new THREE.Vector3(0.0, -1.0, 1.0) },
  wp:     { pos: new THREE.Vector3(2.8, 2.4, 11.4),    target: new THREE.Vector3(-1.4, 0.45, 6.6) },
  puffer: { pos: new THREE.Vector3(2.4, 0.5, 5.4),     target: new THREE.Vector3(-1.3, -1.25, 0.2) },
  entf:   { pos: new THREE.Vector3(4.0, 0.6, 5.1),     target: new THREE.Vector3(1.37, -1.95, 0.33) },   // Entfeuchter-Ecke (EX0 3,74 / EY0 7,56)
  pmg:    { pos: new THREE.Vector3(3.2, 0.5, 4.4),     target: new THREE.Vector3(0.7, -1.1, -0.2) },
  bwwp:   { pos: new THREE.Vector3(5.6, 0.9, 2.6),     target: new THREE.Vector3(1.6, -1.2, -2.3) },
  hkv_dg: { pos: new THREE.Vector3(4.6, 6.8, 2.4),     target: new THREE.Vector3(0.4, 6.0, -2.4) },
  hkv_og: { pos: new THREE.Vector3(4.6, 4.2, 2.4),     target: new THREE.Vector3(0.4, 3.3, -2.4) },
  hkv_eg: { pos: new THREE.Vector3(4.6, 1.5, 2.4),     target: new THREE.Vector3(0.4, 0.6, -2.4) },
};
let camAnim = null;
let aktiveKamera = 'gesamt';
let fokusTag = null;
let hoverTag = null;
let zeigeLinien = true;
let zeigeNamen = (() => { try { return localStorage.getItem('vgs47_schema_namen') !== '0'; } catch (e) { return true; } })();

function kamSetzen(name, sofort = false) {
  const c = CAMS[name] || CAMS.gesamt;
  aktiveKamera = name;
  sr.querySelectorAll('#bottomBar button[data-cam]').forEach((b) => b.classList.toggle('aktiv', b.dataset.cam === name));
  let w = welt(c.pos), z = welt(c.target);
  if (schmal && name === 'gesamt') { w = welt(new THREE.Vector3(c.pos.x, 6.8, c.pos.z)); z = welt(new THREE.Vector3(c.target.x, 2.6, c.target.z)); w.sub(z).multiplyScalar(0.85).add(z); }   // iPhone hoch: näher, Blick tiefer (fov 50 macht schon weiter)
  else if (schmal) w.sub(z).multiplyScalar(1.1).add(z);
  if (sofort) {
    cam.position.copy(w);
    controls.target.copy(z);
    controls.update();
    camAnim = null;
    anfordern();
    return;
  }
  camAnim = { pos: w, target: z };
  anfordern();
}

// ---------- 5) SVG-Führungslinien (3D-Anker → Kartenkante) ----------
const LEADER_MAP = [
  { card: 'cardWP',     anchor: 'wp',     side: 'left',  color: '#facc15', tag: 'wp' },
  { card: 'cardPuffer', anchor: 'puffer', side: 'left',  color: '#94a3b8', tag: 'puffer' },
  { card: 'cardEntf',   anchor: 'entf',   side: 'left',  color: '#22d3ee', tag: 'entf' },
  { card: 'cardHK',     anchor: 'pmg',    side: 'right', color: '#f87171', tag: 'pmg' },
  { card: 'cardDG',     anchor: 'hkv_dg', side: 'right', color: '#f59e0b', tag: 'hkv_dg' },
  { card: 'cardOG',     anchor: 'hkv_og', side: 'right', color: '#f59e0b', tag: 'hkv_og' },
  { card: 'cardEG',     anchor: 'hkv_eg', side: 'right', color: '#f59e0b', tag: 'hkv_eg' },
  { card: 'cardBWWP',   anchor: 'bwwp',   side: 'right', color: '#e879f9', tag: 'bwwp' },
];
const leadersSvg = $('leaders');
const tmpV = new THREE.Vector3();

function zeichneLinien() {
  if (!AN) { leadersSvg.innerHTML = ''; return; }
  inner.updateMatrixWorld();
  const rect = leadersSvg.getBoundingClientRect();
  const w = rect.width, h = rect.height;
  if (!w || !h) return;
  let out = '';
  for (const item of (zeigeLinien ? LEADER_MAP : [])) {
    if (schmal && item.tag !== fokusTag) continue;
    const el = $(item.card);
    const pt = ANCHORS[item.anchor];
    if (!el || !pt) continue;
    tmpV.copy(W(pt)).project(cam);
    if (tmpV.z > 1) continue; // hinter Kamera
    const sx = (tmpV.x * 0.5 + 0.5) * w;
    const sy = (-tmpV.y * 0.5 + 0.5) * h;
    if (sx < 0 || sx > w || sy < 0 || sy > h) continue;
    const cr = el.getBoundingClientRect();
    const cx = item.side === 'left' ? (cr.right - rect.left) : (cr.left - rect.left);
    const cy = (cr.top + cr.bottom) / 2 - rect.top;
    const hi = hoverTag === item.tag || fokusTag === item.tag;
    const op = hi ? 0.92 : (hoverTag || fokusTag ? 0.14 : 0.34);
    const sw = hi ? 2.0 : 1.15;
    const elbowX = item.side === 'left' ? cx + 18 : cx - 18;
    out += `<polyline points="${cx.toFixed(1)},${cy.toFixed(1)} ${elbowX.toFixed(1)},${cy.toFixed(1)} ${sx.toFixed(1)},${sy.toFixed(1)}" fill="none" stroke="${item.color}" stroke-width="${sw}" stroke-opacity="${op}" stroke-linecap="round" stroke-linejoin="round"/>`;
    out += `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${hi ? 4.5 : 3.2}" fill="${item.color}" fill-opacity="${hi ? 1 : 0.78}" stroke="#0c1118" stroke-width="1.2"/>`;
  }
  leadersSvg.innerHTML = out;
  // Gerätenamen ohne Überdecken (Nutzer 03.12.2026): Kästchen von unten nach oben setzen, bei Überlappung nach oben schieben, dann dünne Linie zum Gerät
  const L = [];
  for (const n of (zeigeNamen ? [...NAMEN, ...ETAGEN_NAMEN] : [])) { tmpV.copy(W(n.p)).project(cam); if (tmpV.z > 1) continue;
    const x = (tmpV.x * 0.5 + 0.5) * w, y = (-tmpV.y * 0.5 + 0.5) * h; if (x < 0 || x > w || y < 0 || y > h) continue;
    const bw = n.k === 'et' ? 46 : (n.k === 'ww' || n.k === 'kw') ? n.t.length * 6.6 + 12 : n.t.length * 7.2 + 16, bh = n.k === 'ww' || n.k === 'kw' ? 17 : 20; L.push({ n, x, y, bw, bh, lx: x - bw / 2, ly: y - bh }); }
  { const r0 = leadersSvg.getBoundingClientRect(), rl = schmal ? null : $('railLeft')?.getBoundingClientRect(), rr = schmal ? null : $('railRight')?.getBoundingClientRect();
    const x0 = rl ? rl.right - r0.left + 6 : 4, x1 = rr ? rr.left - r0.left - 6 : w - 4;   // Namen nie unter den Seitenkarten
    for (const l of L) l.lx = Math.max(x0, Math.min(x1 - l.bw, l.lx)); }
  L.sort((a, b) => b.y - a.y);
  const gesetzt = [], GAP = 3;
  { const lg = schmal ? null : $('legendTop'); if (lg) { const r = lg.getBoundingClientRect(), r0 = leadersSvg.getBoundingClientRect();
    gesetzt.push({ lx: r.left - r0.left, ly: r.top - r0.top, bw: r.width, bh: r.height }); } }
  for (const l of L) {
    for (let k = 0; k < 20; k++) {
      const hit = gesetzt.find((g) => l.lx < g.lx + g.bw + GAP && l.lx + l.bw + GAP > g.lx && l.ly < g.ly + g.bh + GAP && l.ly + l.bh + GAP > g.ly);
      if (!hit) break;
      l.ly = hit.ly - l.bh - GAP;   // über das andere Kästchen
      if (l.ly < 4) l.ly = hit.ly + hit.bh + GAP;   // oben kein Platz → darunter
    }
    gesetzt.push(l);
  }
  L.splice(0, 0);
  let nh = '', nl = '';
  for (const l of L) {
    nh += `<span class="${l.n.k || ''}" style="left:${(l.lx + l.bw / 2).toFixed(1)}px;top:${(l.ly + l.bh).toFixed(1)}px">${l.n.t}</span>`;
    if (l.y - (l.ly + l.bh) > 4 || l.x < l.lx || l.x > l.lx + l.bw) nl += `<line x1="${l.x.toFixed(1)}" y1="${l.y.toFixed(1)}" x2="${Math.max(l.lx + 6, Math.min(l.lx + l.bw - 6, l.x)).toFixed(1)}" y2="${(l.ly + l.bh).toFixed(1)}" stroke="#94a3b8" stroke-width="1" stroke-opacity=".6"/>`;
  }
  leadersSvg.insertAdjacentHTML('afterbegin', nl);
  $('namen').innerHTML = nh;
}

let LETZTER_STAND = null;

// Tankfarben wie im 2D-Schema (overlays.json sp_*): 6 Temperaturstufen < 30 blau · 30–38 indigo · 38–45 violett · 45–50 magenta · 50–55 rosé · ab 55 rot,
// wie im 2D gedämpft über dunklem Grund (Nutzer 03.12.: „blau kalt, rot warm wie RL/VL“; vorher Temperaturverlauf → sah nach Hautfarbe aus)
const TANK_STUFEN = [[30, 0x3b82f6], [38, 0x6366f1], [45, 0x8b5cf6], [50, 0xc026d3], [55, 0xe11d48], [Infinity, 0xdc2626]];
function tankStufeHex(t) {
  if (t == null) return '#3a3d4a';
  const st = TANK_STUFEN.find(([g]) => t < g);
  return '#' + new THREE.Color(0x262833).lerp(new THREE.Color(st[1]), 0.5).getHexString();
}
function maleTankCanvas(canvas, tex, oben, mitte, unten = null) {
  const g = canvas.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, canvas.height);
  gr.addColorStop(0, tankStufeHex(oben)); gr.addColorStop(0.3, tankStufeHex(oben));
  if (unten != null) { gr.addColorStop(0.5, tankStufeHex(mitte)); gr.addColorStop(0.75, tankStufeHex(unten)); gr.addColorStop(1, tankStufeHex(unten)); }
  else { gr.addColorStop(0.65, tankStufeHex(mitte)); gr.addColorStop(1, tankStufeHex(mitte)); }
  g.fillStyle = gr;
  g.fillRect(0, 0, canvas.width, canvas.height);
  tex.needsUpdate = true;
}

function klimaZeileBauen(el, st, entityId, raumLabel) {
  const m = Math.round(getNum(st, entityId) ?? 0);
  const ist = getAttr(st, entityId, 'ist') || '';
  const soll = getAttr(st, entityId, 'soll') || '';
  const kw = getAttr(st, entityId, 'kw') || '';
  const txt = getAttr(st, entityId, 'text') || 'aus';
  el.className = 'klima-bar' + (m === 1 ? ' kl-heat' : m === 2 ? ' kl-cool' : '');
  if (m === 1 || m === 2) {
    const modeIcon = m === 1 ? ic('flame', '#facc15', 13) : ic('snow', '#60a5fa', 13);
    const modeLabel = m === 1 ? 'heizt' : 'kühlt';
    el.innerHTML = `<span class="kl-left">${modeIcon}<span><b>Daikin ${raumLabel}</b> ${ist} · ${soll} (${modeLabel})</span></span>`
      + (kw ? `<span class="kl-kw">${kw}</span>` : '');
  } else {
    el.innerHTML = `<span class="kl-left">${ic('wind', m === 3 ? '#e5e7eb' : '#64748b', 13)}<span style="color:${m === 3 ? '#e5e7eb' : 'var(--muted)'}">Daikin ${raumLabel}: ${txt}</span></span>`;
  }
  return m;
}

function aktualisiereAnzeige(st) {
  if (!st) return;
  LETZTER_STAND = st;

  // Quelle & Zeitstempel
  const zeitTxt = ctx.quelleText ? ctx.quelleText() : 'Live (Home Assistant)';
  $('tbMeta').textContent = zeitTxt;

  // --- WP ---
  const wpKw = getNum(st, 'sensor.schema_wp_waerme') ?? Math.max(0, getNum(st, 'sensor.wp_leistung_thermisch_gesamt') ?? 0);   // wie 2D: nie negativ (Abtauen)
  const wpEl = getNum(st, 'sensor.wp_leistung_elektrisch_gesamt');
  const wpVl = getNum(st, 'sensor.cmi_t_warmepumpe_vl');
  const wpRl = getNum(st, 'sensor.cmi_t_warmepumpe_rl');
  const wpFlow = getNum(st, 'sensor.cmi_durchfluss_ladekreis');
  const wpSoll = getNum(st, 'sensor.cmi_hk_vorlauf_soll');
  const wpHeute = getNum(st, 'sensor.cmi_wp_energie_heute');
  const az = getNum(st, 'sensor.wp_az_jetzt');
  const azH = getNum(st, 'sensor.wp_az_heute');
  const stg = getNum(st, 'sensor.cmi_wp_stellgroesse');
  const vollMin = getNum(st, 'sensor.wp_vollast_minuten');
  const aussen = getNum(st, 'sensor.cmi_t_aussen');
  const raum = getNum(st, 'sensor.cmi_t_raum');
  const schall = getNum(st, 'sensor.wp_schall_gegenueber');

  const wpAn = getStr(st, 'binary_sensor.wp_lauft') === 'on' || (wpEl ?? 0) > 150;
  const wpAbtau = getStr(st, 'binary_sensor.wp_taut_ab') === 'on';   // wie 2D (abtauen.svg); Wolf-Betriebsart hinkt nach (03.12.2026: „Abtauen“ bei laufender WP)
  const wpHsAn = getStr(st, 'binary_sensor.wp_heizstab') === 'on';
  const wpHsFrei = getStr(st, 'binary_sensor.wp_heizstab_freigabe') === 'on';
  const wwLadung = getStr(st, 'binary_sensor.cmi_anforderung_wp_ww_ladung') === 'on';

  $('vWpKw').textContent = zahl(wpKw, 2);
  $('vAz').textContent = (az != null && az > 0.05) ? zahl(az, 2) : '–';
  $('vAzHeute').textContent = zahl(azH, 2);
  const azB = $('vAzBadge');
  azB.className = 'az-badge ' + (az == null || az <= 0.05 ? 'az-0' : az >= 4 ? 'az-g' : az >= 3 ? 'az-y' : 'az-r');

  // 2D-Logik (d2_gen.py vd_svg/vd_x, schema_werte.yaml): % = (Stellgröße − 42) ÷ 28, mind. 37 %; Balken 0–37 % = 12 %, 37–100 % bis 80 %;
  // 08.12.2026 (Nutzer + Gemini): Heizstab-Felder grau = gesperrt, hellrot = von der UVR-Kaskade frei (sensor.cmi_kaskade_max 75/85/95), rot = läuft (Stellgröße > 72 / 81,8 / 94,4);
  // Grenz-Strich am Ende der freien Stufen; gelbe Füllung = UVR-Zähler im Feld der nächsten Stufe (sensor.wp_heizstab_fuell 0–20 min).
  const XM = 0.12 * 80, X100 = 80, HS = [81.03, 87.44, 93.85];
  const vdX = (p) => p <= 37 ? p / 37 * XM : XM + (p - 37) / 63 * (X100 - XM);
  const aus = stg == null || stg < 0.5;
  const pct = aus ? 0 : Math.max(37, Math.min(100, Math.round((stg - 42) / 28 * 100)));
  const stufe = aus || stg <= 72 ? 0 : stg <= 81.8 ? 1 : stg <= 94.4 ? 2 : 3;
  const kMax = getNum(st, 'sensor.cmi_kaskade_max');
  const frei = kMax == null ? 0 : kMax > 90 ? 3 : kMax > 80 ? 2 : kMax > 70.5 ? 1 : 0;
  const fuell = aus ? 0 : Math.max(0, Math.min(20, getNum(st, 'sensor.wp_heizstab_fuell') ?? 0));
  const vdTxt = getAttr(st, 'sensor.wp_verdichter_prozent', 'text');
  $('vVerdichter').textContent = aus ? '' : (vdTxt || (stufe ? `100 % + Heizstab ${stufe}` : `${pct} %`));
  $('vdBar').innerHTML = '<i class="spur"></i>'
    + HS.map((x, i) => `<i class="hs" style="left:${x}%;background:${i < stufe ? '#ef4444' : i < frei ? 'rgba(239,68,68,.35)' : '#3a3f45'}">${i === frei && fuell > 0 ? `<b style="width:${(fuell / 20 * 100).toFixed(0)}%"></b>` : ''}</i>`).join('')
    + (aus ? '' : `<i class="gruen" style="width:${Math.max(vdX(pct), 4).toFixed(1)}%"></i>`)
    + `<i class="strich" style="left:${XM - 0.3}%"></i><i class="grenze" style="left:${(frei ? HS[frei - 1] + 6.15 : X100) - 0.5}%"></i>`;
  const vollEl = $('vVollast');
  const mVoll = Math.floor(vollMin ?? 0);
  const hinweis = getStr(st, 'sensor.wp_heizstab_hinweis');
  const tipp = `UVR-Heizstab-Zähler: nach 20 / 40 / 60 min unter Soll − 1 K gibt die UVR Stufe 1 / 2 / 3 frei (Strich = Grenze, gelb = Zähler bis zur nächsten Stufe). Kaskade-Max ${kMax ?? '–'} · Volllast: ${mVoll >= 1 ? (getAttr(st, 'sensor.wp_vollast_minuten', 'text') || 'seit ' + mVoll + ' min') : 'nicht am Anschlag'}`;
  $('vdBar').title = tipp;
  if (aus) vollEl.innerHTML = '<span style="color:#d4d4d8">WP steht</span>';
  else if (!stufe && hinweis && hinweis !== '–' && hinweis !== 'unavailable' && hinweis !== 'unknown') vollEl.innerHTML = `<span style="color:${fuell > 0 ? '#f59e0b' : '#fca5a5'}" title="${tipp}">${hinweis}</span>`;   // 15.12.2026: bei laufendem Heizstab kein Zähler-Text (überlappte)
  else if (stufe) vollEl.innerHTML = '';
  else vollEl.innerHTML = '<span style="color:#d4d4d8">100 %</span>';
  // 08.12.2026 (Nutzer): „100 %“ mittig unter dem weißen Strich (Grenze), andere Texte bleiben rechtsbündig
  const gx = frei ? HS[frei - 1] + 6.15 : X100, mitte = !aus && !(hinweis && hinweis !== '–' && hinweis !== 'unavailable' && hinweis !== 'unknown') && !stufe;
  vollEl.style.cssText = mitte ? `position:absolute;left:${gx}%;transform:translateX(-50%)` : '';
  if (vollEl.parentElement) vollEl.parentElement.style.position = 'relative';

  const wpMode = $('wpModeBadge');
  if (wpAbtau) wpMode.innerHTML = `<span class="chip chip-amber">Abtauen</span>`;
  else if (wpHsAn) wpMode.innerHTML = `<span class="chip chip-red">Heizstab aktiv</span>`;
  else if (wwLadung && wpAn) wpMode.innerHTML = `<span class="chip" style="background:rgba(232,121,249,0.22);color:#f5d0fe;border:1px solid #e879f9">WW-Ladung</span>`;
  else if (wpAn) wpMode.innerHTML = `<span class="chip chip-green">läuft</span>`;
  else wpMode.innerHTML = `<span class="chip chip-slate">Standby</span>`;

  $('vWpVl').textContent = `${zahl(wpVl, 1)} °C`;
  $('vWpRl').textContent = `${zahl(wpRl, 1)} °C`;
  $('vWpFlow').textContent = `${zahl(wpFlow, 0)} l/h`;
  $('vWpSoll').textContent = `${zahl(wpSoll, 1)} °C`;
  $('vWpEl').textContent = `${zahl(wpEl, 0)} W`;
  $('vWpHeute').textContent = `${zahl(wpHeute, 2)} kWh`;
  $('vAussen').textContent = `${zahl(aussen, 1)} °C`;
  $('vRaum').textContent = `${zahl(raum, 1)} °C`;

  const schallEl = $('vSchall');
  if (schall != null && schall > 0) {
    const h = new Date().getHours(), gw = (h >= 22 || h < 6) ? 35 : 50;
    schallEl.textContent = `${zahl(schall, 0)} dB(A)`;
    schallEl.style.color = schall <= gw - 5 ? '#4ade80' : schall <= gw ? '#f59e0b' : '#ef4444';   // wie sensor.wp_schall_stufe / app.js
  } else {
    schallEl.textContent = 'leise (aus)';
    schallEl.style.color = 'var(--dim)';
  }

  wpLuft.visible = wpAn || wpAbtau; wpLuftMat.color.set(wpAbtau ? 0xf59e0b : 0x60a5fa);

  // --- Puffer, Inneneinheit, MAG ---
  const pufO = getNum(st, 'sensor.cmi_t_puffer_oben');
  const pufM = getNum(st, 'sensor.cmi_t_puffer_mitte');
  const pufB = getNum(st, 'sensor.puffer_bilanz_15_min');
  const druck = getNum(st, 'sensor.cmi_systemdruck');

  $('vPufO').textContent = `${zahl(pufO, 1)} °C`;
  $('vPufM').textContent = `${zahl(pufM, 1)} °C`;
  const pufBEl = $('vPufB');
  const pufChip = $('pufBilanzChip');
  if (pufB != null) {
    pufBEl.textContent = `${pufB >= 0.1 ? '+' : ''}${zahl(pufB, 2)} kW`;
    pufBEl.style.color = pufB >= 0.1 ? '#4ade80' : pufB <= -0.1 ? '#f59e0b' : 'var(--muted)';
    const pL = getStr(st, 'binary_sensor.puffer_wird_geladen') === 'on', pE = getStr(st, 'binary_sensor.puffer_wird_entladen') === 'on';   // gleiche Quelle wie Ring + 2D-Fluss
    pufChip.innerHTML = pL ? '<span class="chip chip-green">lädt</span>' : pE ? '<span class="chip chip-amber">entlädt</span>' : '<span class="chip chip-slate">ruht</span>';
  } else {
    pufBEl.textContent = '–';
    pufChip.innerHTML = '';
  }
  $('pufGrad').style.background = `linear-gradient(180deg, ${tankStufeHex(pufO)}, ${tankStufeHex(pufM)})`;
  $('vInnenStatus').textContent = wpAbtau ? 'Abtaubetrieb' : wwLadung ? 'Ventil auf BWWP' : wpAn ? 'Heizbetrieb FBH' : 'Bereit';
  const druckEl = $('vDruck');
  druckEl.textContent = `${zahl(druck, 2)} bar`;
  druckEl.style.color = druck != null && druck < 1.3 ? '#ef4444' : druck != null && druck < 1.45 ? '#f59e0b' : '#e2e8f0';

  // --- Entfeuchter ---
  const entF = getNum(st, 'sensor.keller_ht_feuchte');
  const entT = getNum(st, 'sensor.keller_ht_temperatur');
  const entP = getNum(st, 'sensor.keller_entfeuchter_power');
  const entTank = getNum(st, 'sensor.entfeuchter_fullstand');
  const entAn = getStr(st, 'binary_sensor.entfeuchter_lauft') === 'on' || (entP ?? 0) > 20;
  const entVoll = getStr(st, 'binary_sensor.entfeuchter_tank_voll') === 'on';
  $('vEntF').textContent = `${zahl(entF, 0)} %`;
  $('vEntT').textContent = `${zahl(entT, 1)} °C`;
  $('vEntP').textContent = `${zahl(entP, 0)} W`;
  $('vEntTank').textContent = entVoll ? 'VOLL' : `${zahl(entTank, 0)} %`;
  $('entfBadge').innerHTML = entVoll ? '<span class="chip chip-red">Tank voll</span>'
    : entAn ? '<span class="chip chip-green">läuft</span>'
    : '<span class="chip chip-slate">aus</span>';

  // --- Heizkreis & PMG ---
  const hkKw = getNum(st, 'sensor.schema_hk_waerme') ?? Math.max(0, getNum(st, 'sensor.hk_leistung') ?? 0);
  const hkVl = getNum(st, 'sensor.cmi_hk_vorlauf');
  const hkRl = getNum(st, 'sensor.hk_ruecklauf');
  const hkFlow = getNum(st, 'sensor.cmi_hk_durchfluss');
  const hkMix = getNum(st, 'sensor.cmi_hk_mischer');
  const hkPumpe = getStr(st, 'binary_sensor.cmi_hk_pumpe') === 'on';
  $('vHkKw').textContent = zahl(hkKw, 2);
  $('vMischer').textContent = `${zahl(hkMix, 1)} %`;
  $('mMischer').style.width = `${Math.max(0, Math.min(100, hkMix ?? 0))}%`;
  $('vHkSoll').textContent = `${zahl(wpSoll, 1)} °C`;
  $('vHkVl').textContent = `${zahl(hkVl, 1)} °C`;
  $('vHkRl').textContent = `${zahl(hkRl, 1)} °C`;
  $('vHkFlow').textContent = `${zahl(hkFlow, 0)} l/h`;
  $('hkPumpeBadge').innerHTML = hkPumpe
    ? '<span class="chip chip-green">Pumpe an</span>'
    : '<span class="chip chip-slate">Pumpe aus</span>';

  // --- 3 Geschosse: Klima + 17 Kreis-RL ---
  const mDG = klimaZeileBauen($('klDG'), st, 'sensor.schema_klima_dg', 'DG');
  const mOG = klimaZeileBauen($('klOG'), st, 'sensor.schema_klima_og', 'Emil');
  const mEG = klimaZeileBauen($('klEG'), st, 'sensor.schema_klima_eg', 'WiGa');

  { const an = dkaLaeuft(st), kuehlt = [mDG, mOG, mEG].includes(2) && ![mDG, mOG, mEG].includes(1);   // Daikin-Außengerät
    dkaLed.color.set(an ? 0x4ade80 : 0x475569); dkaLuft.visible = an; dkaLuftMat.color.set(kuehlt ? 0x3b82f6 : 0xef4444); }
  for (const [g, m] of [['DG', mDG], ['OG', mOG], ['EG', mEG]]) {
    DAIKIN_GLOW[g].color.set(m === 1 ? 0xfacc15 : m === 2 ? 0x3b82f6 : 0x334155);
    DAIKIN_GLOW[g].opacity = m === 1 || m === 2 ? 0.95 : 0.25;
    const lu = DAIKIN_LUFT[g]; if (lu) { const an = m === 1 || m === 2; lu.kegel.visible = an; lu.lm.color.set(m === 2 ? 0x3b82f6 : 0xef4444);
      lu.dkLed.color.set(an ? 0x4ade80 : m === 3 ? 0x94a3b8 : 0x475569); }

    const ks = KREISE.filter((k) => k.g === g);
    let nOffen = 0;
    const html = ks.map((k) => {
      const rl = getNum(st, k.e);
      const zu = (k.v && getStr(st, k.v) === 'off') || (k.emil && rl == null && hkPumpe);
      const aus = !hkPumpe;
      if (!aus && !zu) nOffen++;
      const col = aus ? '#64748b' : zu ? '#94a3b8' : tempColorHex(rl, 23, 33);
      const valTxt = aus ? '–' : zu ? 'zu' : `${zahl(rl, 1)} °C`;
      // 3D-Kreis färben
      const c3 = HKV_CIRCUITS[k.e];
      if (c3) {
        c3.mat.color.set(aus || zu ? 0x334155 : col);
        c3.mat.emissive.set(aus || zu ? 0x000000 : col);
        c3.mat.emissiveIntensity = aus || zu ? 0 : 0.42;
      }
      return `<div class="rl-row"><span class="rl-name"><i class="rl-dot" style="background:${col}"></i>${k.n}</span><span class="rl-val" style="color:${col}">${valTxt}</span></div>`;
    }).join('');
    $('rl' + g).innerHTML = html;
    $('sub' + g).textContent = hkPumpe ? `${nOffen}/${ks.length} offen` : `0/${ks.length} (Pumpe aus)`;
  }

  // --- BWWP & Warmwasser ---
  const bwP = getNum(st, 'sensor.keller_bwwp_shelly_leistung');
  const bwSp = getNum(st, 'sensor.cmi_bwwp_mitte');
  const wwT = getNum(st, 'sensor.cmi_t_warmwasser');
  const zirkT = getNum(st, 'sensor.cmi_t_zirkulation_rl');
  const kwT = getNum(st, 'sensor.syr_connect_245124253_getcel');
  const wasser = getNum(st, 'sensor.syr_connect_245124253_getflo');
  const bwAn = getStr(st, 'binary_sensor.bwwp_lauft') === 'on' || (bwP ?? 0) > 80;
  const bwHs = getStr(st, 'binary_sensor.bwwp_heizstab') === 'on';
  const zirkAn = getStr(st, 'binary_sensor.cmi_zirkulationspumpe') === 'on';
  const zapfAn = getStr(st, 'binary_sensor.warmwasser_wird_gezapft') === 'on' || (wasser ?? 0) > 10;

  $('vBwSp').textContent = `${zahl(bwSp, 1)} °C`;
  $('vBwP').textContent = `${zahl(bwP, 0)} W`;
  $('vWw').textContent = `${zahl(wwT, 1)} °C`;
  $('vZirk').textContent = `${zahl(zirkT, 1)} °C${zirkAn ? ' · an' : ''}`;
  $('vKwT').textContent = `${zahl(kwT, 1)} °C`;
  $('vWasser').textContent = `${zahl(wasser, 0)} l/h`;
  $('bwwpBadge').innerHTML = bwHs ? '<span class="chip chip-red">Heizstab</span>'
    : wwLadung ? '<span class="chip" style="background:rgba(232,121,249,0.22);color:#f5d0fe;border:1px solid #e879f9">WP lädt</span>'
    : bwAn ? '<span class="chip chip-green">läuft</span>'
    : '<span class="chip chip-slate">aus</span>';

  LINIEN_STAND.neu = true;
  // --- Topbar Status-Pills ---
  const pills = [];
  if (wpAbtau) pills.push(`<span class="pill p-warn">${ic('snow', '#111827', 12)}WP taut ab</span>`);
  else if (wpAn) pills.push(`<span class="pill p-heat" title="Wärme (gemessen)">${ic('flame', '#fecaca', 12)}WP ${zahl(wpKw, 2)} kW</span>`);
  if (wwLadung) pills.push(`<span class="pill p-ww">${ic('tank', '#f5d0fe', 12)}WW-Ladung</span>`);
  if (bwAn) pills.push(`<span class="pill p-ok" title="Strom (Shelly)">${ic('bolt', '#bbf7d0', 12)}BWWP ${zahl(bwP, 0)} W</span>`);
  for (const [m, n, e] of [[mEG, 'WiGa', 'sensor.schema_klima_eg'], [mOG, 'Emil', 'sensor.schema_klima_og'], [mDG, 'DG', 'sensor.schema_klima_dg']]) {
    if (m === 1) pills.push(`<span class="pill p-yellow" title="Wärme geschätzt (Strom × COP-Annahme)">${ic('flame', '#111827', 12)}${schmal ? '' : 'Daikin '}${n} ${getAttr(st, e, 'kw') || 'heizt'}</span>`);   // schmal ohne „Daikin“ (Plakette sonst abgeschnitten, 05.12.)
    else if (m === 2) pills.push(`<span class="pill p-cool">${ic('snow', '#bfdbfe', 12)}${schmal ? '' : 'Daikin '}${n} kühlt</span>`);
  }
  if (druck != null && druck < 1.35) pills.push(`<span class="pill p-warn">Druck ${zahl(druck, 2)} bar</span>`);
  $('statusPills').innerHTML = pills.join('');

  // --- 3D-Geräte live aktualisieren ---
  maleTankCanvas(pufCanvas, pufTex, pufO, pufM);
  maleTankCanvas(bwCanvas, bwTex, wwT, bwSp, kwT);
  wpRingMat.color.set(wpAbtau ? 0xf59e0b : wpAn ? 0xef4444 : 0x475569);
  wpLedMat.color.set(wpAbtau ? 0xf59e0b : wpHsAn ? 0xef4444 : wpAn ? 0x4ade80 : 0x475569);
  ieDispMat.color.set(wwLadung ? 0xe879f9 : wpAn ? 0x38bdf8 : 0x334155);
  umschaltMat.color.set(wwLadung ? 0xe879f9 : wpAn ? 0xef4444 : 0x64748b);
  umschaltMat.emissive.set(wwLadung ? 0xe879f9 : wpAn ? 0xef4444 : 0x000000);
  magMat.color.set(druck != null && druck < 1.3 ? 0xf59e0b : 0xf8fafc);   // weiß wie echt (Nutzer), orange erst unter der Warnschwelle 1,3 bar
  pmgPumpRingMat.color.set(hkPumpe ? 0x4ade80 : 0x475569);
  pmgMixMat.color.set((hkMix ?? 0) > 85 ? 0xef4444 : (hkMix ?? 0) > 40 ? 0xf59e0b : 0x3b82f6);
  bwRingMat.color.set(bwHs ? 0xef4444 : bwAn ? 0x4ade80 : 0x475569);
  zirkPumpeMat.color.set(zirkAn ? 0x4ade80 : 0x475569);
  entfLedMat.color.set(entVoll ? 0xef4444 : entAn ? 0x4ade80 : 0x475569);   // grün = läuft (einheitlich, Nutzer 03.12.)
  const tankFrac = Math.max(0.08, Math.min(1, (entTank ?? 0) / 100));
  entfTank.scale.y = tankFrac;
  entfTank.position.y = P(EX0 + 0.235, EY0 + 0.36, KZ + 0.04 + 0.18 * tankFrac).y;

  // --- Durchflüsse für animierte Rohre setzen ---
  // Tempo wie im 2D-Schema (Nutzer 03.12.2026): 3 Stufen je Größe, Stufe 1/2/3 = 4,0 / 1,8 / 0,7 s je Strich-Abschnitt
  const tStufe = (v, g1, g2) => v == null ? 1 : v < g1 ? 1 : v < g2 ? 2 : 3;
  const TEMPO = { 1: 1 / 4.0, 2: 1 / 1.8, 3: 1 / 0.7 };
  const wpLauf = getStr(st, 'binary_sensor.wp_lauft') === 'on';
  const sWp = TEMPO[tStufe(wpKw, 2.0, 4.0)], sHk = TEMPO[tStufe(hkKw, 1.5, 3.5)];
  const pb = getNum(st, 'sensor.puffer_bilanz'), pLaden = getStr(st, 'binary_sensor.puffer_wird_geladen') === 'on', pEntl = getStr(st, 'binary_sensor.puffer_wird_entladen') === 'on';
  const sPuf = TEMPO[tStufe(Math.abs(pb ?? 0), 1.5, 3.0)];
  pufRingMat.color.set(pLaden ? 0x4ade80 : pEntl ? 0xf59e0b : 0x475569);
  const zapft = getStr(st, 'binary_sensor.warmwasser_wird_gezapft') === 'on';
  for (const p of FL.pfade) {
    let f = 0;   // Strich-Abschnitte je Sekunde, Vorzeichen = Richtung
    if (p.art === 'wp') f = wpLauf ? sWp : 0;
    else if (p.art === 'ww') f = wpLauf && wwLadung ? sWp : 0;
    else if (p.art === 'fbh') f = wpLauf && !wwLadung ? sWp : 0;
    else if (p.art === 'puffer') f = pLaden ? sPuf : pEntl ? -sPuf : 0;
    else if (p.art === 'hk') f = hkPumpe ? sHk : 0;
    else if (p.art === 'zirk') f = zirkAn ? TEMPO[2] : 0;
    else if (p.art === 'zapf') f = zapft ? TEMPO[tStufe(wasser, 300, 600)] : 0;
    p.f = f;
    p.mat.map = f ? p.tex : null;
    p.mat.opacity = f ? 0.94 : 0.30;
    p.mat.needsUpdate = true;
  }

  anfordern();
}

function tooltipHtml(tag) {
  const st = LETZTER_STAND;
  if (!st) return '';
  if (tag === 'wp') {
    const stg = getNum(st, 'sensor.cmi_wp_stellgroesse');
    return `<div class="n">Wärmepumpe Wolf CHA-07</div>`
      + `<div class="g">Außeneinheit Straßenseite · 0–10 V über UVR F10</div>`
      + `Wärme <b>${zahl(getNum(st, 'sensor.wp_leistung_thermisch_gesamt'), 2)} kW</b> · Strom <b>${zahl(getNum(st, 'sensor.wp_leistung_elektrisch_gesamt'), 0)} W</b><br>`
      + `UVR-Stellgröße <b>${zahl(stg, 0)}</b> (70 = Verdichter 100 %)<br>`
      + `AZ jetzt <b>${zahl(getNum(st, 'sensor.wp_az_jetzt'), 2)}</b> · heute ${zahl(getNum(st, 'sensor.wp_az_heute'), 2)}<br>`
      + `Außen ${zahl(getNum(st, 'sensor.cmi_t_aussen'), 1)} °C · Schall ${zahl(getNum(st, 'sensor.wp_schall_gegenueber'), 0)} dB(A)`;
  }
  if (tag === 'daikin_aussen') {
    const w = (e) => { const v = getNum(st, e); return v == null ? '–' : `${zahl(v, 0)} W`; };
    return `<div class="n">Daikin-Außengerät 3MXM52A</div>`
      + `<div class="g">Multisplit für 3 Innengeräte · Garagenterrasse vor dem SW-Giebel · Strom geschätzt</div>`
      + `Verdichter <b>${getStr(st, 'binary_sensor.klima_verdichter_lauft') === 'on' ? 'läuft' : 'aus'}</b> · zusammen <b>${w('sensor.klima_leistung_geschatzt')}</b><br>`
      + `WiGa ${w('sensor.klima_wintergarten_leistung_geschatzt')} · Emil ${w('sensor.klima_emil_leistung_geschatzt')} · DG ${w('sensor.klima_dachspitz_leistung_geschatzt')}`;
  }
  if (tag === 'puffer') {
    return `<div class="n">Puffer, Inneneinheit & MAG</div>`
      + `<div class="g">Hydraulik: Puffer parallel am T-Stück (WP und HK nicht getrennt)</div>`
      + `Puffer oben <b>${zahl(getNum(st, 'sensor.cmi_t_puffer_oben'), 1)} °C</b> · mitte <b>${zahl(getNum(st, 'sensor.cmi_t_puffer_mitte'), 1)} °C</b><br>`
      + `15-min-Bilanz (WP − HK): <b>${zahl(getNum(st, 'sensor.puffer_bilanz_15_min'), 2)} kW</b><br>`
      + `MAG Systemdruck: <b>${zahl(getNum(st, 'sensor.cmi_systemdruck'), 2)} bar</b> (Warnung unter 1,30 bar)`;
  }
  if (tag === 'pmg') {
    return `<div class="n">Heizkreis · Pumpengruppe PMG</div>`
      + `<div class="g">Grundfos UPM3 (Kennlinie II, PWM 50 %) + Mischer</div>`
      + `Heizleistung <b>${zahl(getNum(st, 'sensor.hk_leistung'), 2)} kW</b> · Durchfluss <b>${zahl(getNum(st, 'sensor.cmi_hk_durchfluss'), 0)} l/h</b><br>`
      + `Vorlauf <b>${zahl(getNum(st, 'sensor.cmi_hk_vorlauf'), 1)} °C</b> (Soll ${zahl(getNum(st, 'sensor.cmi_hk_vorlauf_soll'), 1)} °C) · Rücklauf <b>${zahl(getNum(st, 'sensor.hk_ruecklauf'), 1)} °C</b><br>`
      + `Mischerstellung <b>${zahl(getNum(st, 'sensor.cmi_hk_mischer'), 1)} %</b>`;
  }
  if (tag === 'bwwp') {
    return `<div class="n">Brauchwasser-Wärmepumpe & Wasser</div>`
      + `<div class="g">WW-Ladung über WP-Wendel bei Bedarf (HK dabei gesperrt)</div>`
      + `Speicher Mitte <b>${zahl(getNum(st, 'sensor.cmi_bwwp_mitte'), 1)} °C</b> · Leistung <b>${zahl(getNum(st, 'sensor.keller_bwwp_shelly_leistung'), 0)} W</b><br>`
      + `WW <b>${zahl(getNum(st, 'sensor.cmi_t_warmwasser'), 1)} °C</b> · Zirk. <b>${zahl(getNum(st, 'sensor.cmi_t_zirkulation_rl'), 1)} °C</b><br>`
      + `Kaltwasser <b>${zahl(getNum(st, 'sensor.syr_connect_245124253_getcel'), 1)} °C</b> · Zapfung <b>${zahl(getNum(st, 'sensor.syr_connect_245124253_getflo'), 0)} l/h</b>`;
  }
  if (tag === 'entf') {
    return `<div class="n">Entfeuchter Keller</div>`
      + `<div class="g">Schwellen: an über 58 %, aus unter 53 % (PV ab 56 %)</div>`
      + `Keller <b>${zahl(getNum(st, 'sensor.keller_ht_feuchte'), 0)} %</b> · <b>${zahl(getNum(st, 'sensor.keller_ht_temperatur'), 1)} °C</b><br>`
      + `Leistung <b>${zahl(getNum(st, 'sensor.keller_entfeuchter_power'), 0)} W</b> · Tank <b>${zahl(getNum(st, 'sensor.entfeuchter_fullstand'), 0)} %</b>`;
  }
  if (tag.startsWith('hkv_')) {
    const g = tag.slice(4).toUpperCase();
    const fuehler = g === 'EG'
      ? `WZ ${zahl(getNum(st, 'sensor.ht_wohnzimmer_temperatur'), 1)} °C · WiGa Mitte ${zahl(getNum(st, 'sensor.ht_wiga_mitte_temperatur'), 1)} °C · WiGa Ecke ${zahl(getNum(st, 'sensor.ht_a_temperatur'), 1)} °C · Flur EG ${zahl(getNum(st, 'sensor.ht_flur_eg_temperatur'), 1)} °C`
      : g === 'OG'
      ? `Bad OG ${zahl(getNum(st, 'sensor.ht_b_temperatur'), 1)} °C · Emil ${zahl(getNum(st, 'sensor.ht_c_temperatur'), 1)} °C`
      : `Bad DG ${zahl(getNum(st, 'sensor.ht_bad_dg_temperatur'), 1)} °C`;
    return `<div class="n">Heizkreisverteiler ${g} & Daikin</div>`
      + `<div class="g">Raumfühler im Geschoss</div>`
      + `${fuehler}`;
  }
  return '';
}

function setHighlight(tag) {
  hoverTag = tag;
  sr.querySelectorAll('.card').forEach((c) => {
    const t = c.dataset.focus;
    c.classList.toggle('hi', t === hoverTag);
    c.classList.toggle('focused', t === fokusTag);
  });
  zeichneLinien();
}

// HUD-Karten: Hover hebt 3D + Linie hervor, Klick fokussiert Gerät
sr.querySelectorAll('.card[data-focus]').forEach((card) => {
  const tag = card.dataset.focus;
  card.addEventListener('mouseenter', () => setHighlight(tag));
  card.addEventListener('mouseleave', () => setHighlight(null));
  card.addEventListener('click', () => {
    if (schmal) return;
    if (fokusTag === tag) { fokusTag = null; kamSetzen('gesamt'); }
    else { fokusTag = tag; kamSetzen(tag); }
    setHighlight(tag);
  });
});

// Bottom-Bar Buttons
sr.querySelectorAll('#bottomBar button[data-cam]').forEach((b) => {
  b.addEventListener('click', () => { fokusTag = null; kamSetzen(b.dataset.cam); setHighlight(null); });
});
$('btnLinien').addEventListener('click', (ev) => {
  zeigeLinien = !zeigeLinien;
  ev.currentTarget.classList.toggle('opt-an', zeigeLinien);
  zeichneLinien();
});
$('btnNamen').classList.toggle('opt-an', zeigeNamen);
$('btnNamen').addEventListener('click', (ev) => {
  zeigeNamen = !zeigeNamen; try { localStorage.setItem('vgs47_schema_namen', zeigeNamen ? '1' : '0'); } catch (e) {}
  ev.currentTarget.classList.toggle('opt-an', zeigeNamen);
  zeichneLinien();
});
$('btnFlow').addEventListener('click', (ev) => {
  FL.aktiv = !FL.aktiv;
  ev.currentTarget.classList.toggle('opt-an', FL.aktiv);
  ev.currentTarget.innerHTML = ic(FL.aktiv ? 'pause' : 'play') + 'Fluss';
  anfordern();
});

let aktuellesDetail = Q.get('detail') || lsGet(LS_DETAIL, 'alle');
function setDetail(d, merken = true) {
  aktuellesDetail = d;
  if (merken) lsSet(LS_DETAIL, d);
  host.classList.toggle('kompakt', d === 'kompakt');
  sr.querySelectorAll('#detailSeg button').forEach((b) => b.classList.toggle('aktiv', b.dataset.d === d));
  requestAnimationFrame(zeichneLinien);
}
sr.querySelectorAll('#detailSeg button').forEach((b) => {
  b.addEventListener('click', () => setDetail(b.dataset.d, true));
});
// ---------- Steuerung durch pv3d ----------
let LINIEN_K = '';
function schritt(jetzt) {
  let anim = false;
  if (camAnim) {
    cam.position.lerp(camAnim.pos, 0.14); controls.target.lerp(camAnim.target, 0.14);
    if (cam.position.distanceTo(camAnim.pos) < 0.03 && controls.target.distanceTo(camAnim.target) < 0.03) { cam.position.copy(camAnim.pos); controls.target.copy(camAnim.target); camAnim = null; }
    else anim = true;
    controls.update();
  }
  const dt = Math.min(0.1, (jetzt - FL.t0) / 1000); FL.t0 = jetzt;
  let fluss = false;
  if (FL.aktiv) {
    for (const p of FL.pfade) { if (!p.f) continue; p.tex.offset.x -= p.f * dt; fluss = true; }
    const st = LETZTER_STAND;
    if (st && (getStr(st, 'binary_sensor.wp_lauft') === 'on' || (getNum(st, 'sensor.wp_leistung_elektrisch_gesamt') ?? 0) > 150)) { wpFan.rotation.z -= dt * 5.2; fluss = true; }
    if (dkaLaeuft(st)) { dkaFan.rotation.z -= dt * 4.4; fluss = true; }
    if (st && getStr(st, 'binary_sensor.cmi_hk_pumpe') === 'on') { pmgRotor.rotation.z -= dt * 4.5; fluss = true; }
  }
  return { anim, fluss };
}
function nachRender() {
  const km = cam.matrixWorld.elements.join(',') + cam.projectionMatrix.elements[0];
  if (km !== LINIEN_K || LINIEN_STAND.neu) { zeichneLinien(); LINIEN_K = km; LINIEN_STAND.neu = false; }
}
function treffer(ray) { const h = ray.intersectObjects(HIT_MESHES, false)[0]; return h ? h.object.userData.tag : null; }
function hover(tag, ev) {
  if (tag !== hoverTag) setHighlight(tag);
  if (!tag || schmal) { tip.style.display = 'none'; return; }
  tip.innerHTML = tooltipHtml(tag); tip.style.display = 'block';
  let x = ev.clientX + 14, y = ev.clientY + 14;
  if (x + tip.offsetWidth > innerWidth - 10) x = ev.clientX - tip.offsetWidth - 14;
  if (y + tip.offsetHeight > innerHeight - 10) y = innerHeight - tip.offsetHeight - 10;
  tip.style.left = Math.max(8, x) + 'px'; tip.style.top = Math.max(54, y) + 'px';
}
function klick(tag) {
  tip.style.display = 'none';
  if (tag && tag !== fokusTag) { fokusTag = tag; kamSetzen(tag); setHighlight(tag); }
  else { fokusTag = null; kamSetzen('gesamt'); setHighlight(null); }
}
function groesse(w) {
  const s = w < 900;
  if (s !== schmal) { schmal = s; host.classList.toggle('schmal', s); }
  LINIEN_STAND.neu = true;
}
const LINIEN_STAND = { neu: true };
let MIN_ALT = null, ZOOM_ALT = null;
function start(opts = {}) {
  AN = true; root.visible = true; host.style.display = '';
  zeigeHaus = true; $('btnHaus').classList.add('opt-an');
  if (ctx.istWeb && ctx.istWeb()) namenWeb();
  host.classList.toggle('eingebettet', !!opts.eingebettet);
  MIN_ALT = controls.minDistance; ZOOM_ALT = controls.enableZoom;
  controls.minDistance = 3;   // eingebettet kein Mausrad-Zoom (Seite soll scrollen, Gemini 05.12.), Zoom über + / −
  setDetail(Q.get('detail') || lsGet(LS_DETAIL, 'alle'), false);
  fokusTag = opts.kam && CAMS[opts.kam] && opts.kam !== 'gesamt' ? opts.kam : null;
  kamSetzen(opts.kam && CAMS[opts.kam] ? opts.kam : 'gesamt', true);
  setHighlight(fokusTag);
}
// 05.12.2026 (Entwurf Schicht-Paare): Technik als Zusatzschicht = nur 3D (keine Tafeln, keine Kamera, keine Klicks)
let ZUSATZ = false;
function zusatz(an) { ZUSATZ = !!an; root.visible = AN || ZUSATZ; if (ZUSATZ) { LINIEN_STAND.neu = true; } }
// Doppelte Rohre ausblenden: mit Wasser-Schicht zeigt Wasser die echten Trinkwasser-Leitungen (Technik nur Stummel)
function paar(partner) { for (const p of FL.pfade) if (p.art === 'zapf' || p.art === 'zirk') p.tube.visible = partner !== 'wasser'; }
function ende() {
  AN = false; root.visible = ZUSATZ; host.style.display = 'none'; camAnim = null; fokusTag = null; hoverTag = null; tip.style.display = 'none';
  if (MIN_ALT != null) { controls.minDistance = MIN_ALT; controls.enableZoom = ZOOM_ALT; }
}
let zeigeHaus = true;
$('btnHaus').innerHTML = ic('haus') + 'Haus';
$('btnHaus').onclick = (ev) => { zeigeHaus = !zeigeHaus; ev.currentTarget.classList.toggle('opt-an', zeigeHaus); ctx.hausZeigen?.(zeigeHaus); LINIEN_STAND.neu = true; anfordern(); };
// Website: keine Personennamen (Regel 22.10.2026) – Emil 1/2 → KiZi 1/2, sonst Emil → Kinderzimmer (wie schema3d.html namenWeb)
let WEB_OBS = null;
function namenWeb() {
  if (WEB_OBS) return;
  const tausch = (t) => t.replace(/Emil (\d)/g, 'KiZi $1').replace(/Emil/g, 'Kinderzimmer');
  const lauf = (n) => { const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); let x; while ((x = w.nextNode())) if (x.nodeValue.includes('Emil')) x.nodeValue = tausch(x.nodeValue); };
  for (const r of [sr, tip]) lauf(r);
  WEB_OBS = new MutationObserver((ms) => { for (const m of ms) { if (m.type === 'characterData') { if (m.target.nodeValue.includes('Emil')) m.target.nodeValue = tausch(m.target.nodeValue); } else m.addedNodes.forEach((n) => n.nodeType === 3 ? (n.nodeValue.includes('Emil') && (n.nodeValue = tausch(n.nodeValue))) : n.nodeType === 1 && lauf(n)); } });
  for (const r of [sr, tip]) WEB_OBS.observe(r, { subtree: true, childList: true, characterData: true });
}
$('tkZu').onclick = () => ctx.beenden();
$('btn2d').onclick = () => { try { window.frameElement?.dispatchEvent(new CustomEvent('vgs-ansicht', { detail: '2d', bubbles: true })); } catch (e) {} };
return { start, ende, zusatz, paar, daten: aktualisiereAnzeige, schritt, nachRender, treffer, hover, klick, groesse, stopAnim: () => { camAnim = null; }, root, host, get an() { return AN; }, kamSetzen, CAMS };
}
