import React, { useState, useEffect, useMemo } from 'react';
import {
  AlertTriangle, TrendingUp, TrendingDown, DollarSign, Package, Megaphone,
  Truck, MessageSquare, Star, Plus, X, Edit3, Check, RefreshCw, ChevronDown,
} from 'lucide-react';

const TODAY = '2026-08-23';

/* ---------------- Alert thresholds (from the spec) ---------------- */
const THRESHOLDS = {
  roasDropPct: 0.20,
  cpaRisePct: 0.25,
  refundRateTarget: 0.05,
  inventoryDaysMin: 7,
  revenueDropPct: 0.15,
};

const URGENCY_OPTIONS = ['Laag', 'Gemiddeld', 'Hoog', 'Kritiek'];
const URGENCY_WEIGHT = { Laag: 1, Gemiddeld: 2, Hoog: 3, Kritiek: 4 };
const CONFIDENCE_OPTIONS = ['Laag', 'Gemiddeld', 'Hoog'];
const CONFIDENCE_WEIGHT = { Laag: 0.5, Gemiddeld: 0.75, Hoog: 1 };

const DEFAULT_STATE = {
  revenue: { today: 4820, yesterday: 5100, avg7d: 5300 },
  profit: { netToday: 1240, marginPct: 25.7, cashOnHand: 38500, burnNote: '' },
  marketing: [
    { platform: 'Meta', spend: 2100, revenue: 6300, roas: 3.0, roasAvg7d: 3.9, cpa: 18.5, cpaAvg7d: 15.2, creativeFatigue: true },
    { platform: 'Pinterest', spend: 420, revenue: 1050, roas: 2.5, roasAvg7d: 2.6, cpa: 22.0, cpaAvg7d: 21.5, creativeFatigue: false },
    { platform: 'Google', spend: 680, revenue: 2040, roas: 3.0, roasAvg7d: 3.1, cpa: 19.8, cpaAvg7d: 19.0, creativeFatigue: false },
  ],
  inventory: [
    { sku: 'Gewrichtssnacks 400g', daysLeft: 5, unitsLeft: 60 },
    { sku: 'Probiotica Support 90ct', daysLeft: 18, unitsLeft: 210 },
    { sku: 'Gewrichtssnacks 800g', daysLeft: 12, unitsLeft: 95 },
  ],
  operations: { shippingDelayFlag: true, avgFulfillmentDays: 2.8, avgFulfillmentDaysAvg7d: 1.6 },
  customer: {
    refundRatePct: 6.8, refundRateAvg7d: 4.9,
    complaintsToday: 9, complaintsAvg7d: 4,
    reviewAvgRating: 4.3, reviewAvgRatingAvg7d: 4.6,
  },
  actions: [
    { id: 1, title: 'Meta creative "Kon Niet Meer Springen" laten uitfaseren — duidelijke fatigue (ROAS -23% vs 7d gem.)', impact: 4, urgency: 'Hoog', confidence: 'Hoog', owner: 'Anouar' },
    { id: 2, title: 'Gewrichtssnacks 400g bijbestellen — 5 dagen voorraad over', impact: 5, urgency: 'Kritiek', confidence: 'Hoog', owner: 'Business Partner' },
    { id: 3, title: 'Refund-reden analyseren — refund rate 6.8% vs target 5%', impact: 3, urgency: 'Gemiddeld', confidence: 'Gemiddeld', owner: 'Klantenservice' },
    { id: 4, title: 'Fulfillment-vertraging navragen bij verzendpartner', impact: 3, urgency: 'Hoog', confidence: 'Gemiddeld', owner: 'Business Partner' },
  ],
};

function pctChange(current, baseline) {
  if (baseline === 0 || baseline == null || current == null) return null;
  return (current - baseline) / baseline;
}
const fmtPct = p => (p == null ? '—' : `${p > 0 ? '+' : ''}${(p * 100).toFixed(1)}%`);
const money = n => (n == null ? '—' : `€${Number(n).toLocaleString('nl-NL', { maximumFractionDigits: 0 })}`);

/* ---------------- Alert engine ---------------- */
function computeAlerts(data) {
  const alerts = [];

  data.marketing.forEach(m => {
    const roasDrop = pctChange(m.roas, m.roasAvg7d);
    if (roasDrop != null && roasDrop <= -THRESHOLDS.roasDropPct) {
      alerts.push({ severity: 'critical', area: 'Marketing', text: `${m.platform}: ROAS gedaald ${fmtPct(roasDrop)} t.o.v. 7d gemiddelde (${m.roas.toFixed(1)}x vs ${m.roasAvg7d.toFixed(1)}x)` });
    }
    const cpaRise = pctChange(m.cpa, m.cpaAvg7d);
    if (cpaRise != null && cpaRise >= THRESHOLDS.cpaRisePct) {
      alerts.push({ severity: 'critical', area: 'Marketing', text: `${m.platform}: CPA gestegen ${fmtPct(cpaRise)} t.o.v. 7d gemiddelde (€${m.cpa.toFixed(2)} vs €${m.cpaAvg7d.toFixed(2)})` });
    }
    if (m.creativeFatigue) {
      alerts.push({ severity: 'warning', area: 'Marketing', text: `${m.platform}: creative fatigue gedetecteerd op winnende ad` });
    }
  });

  data.inventory.forEach(i => {
    if (i.daysLeft < THRESHOLDS.inventoryDaysMin) {
      alerts.push({ severity: 'critical', area: 'Inventory', text: `${i.sku}: nog ${i.daysLeft} dagen voorraad (${i.unitsLeft} stuks)` });
    }
  });

  const revDrop = pctChange(data.revenue.today, data.revenue.avg7d);
  if (revDrop != null && revDrop <= -THRESHOLDS.revenueDropPct) {
    alerts.push({ severity: 'critical', area: 'Revenue', text: `Omzet vandaag ${fmtPct(revDrop)} t.o.v. 7d gemiddelde (${money(data.revenue.today)} vs ${money(data.revenue.avg7d)})` });
  }

  const refundPct = data.customer.refundRatePct / 100;
  if (refundPct > THRESHOLDS.refundRateTarget) {
    alerts.push({ severity: 'warning', area: 'Customer', text: `Refund rate ${data.customer.refundRatePct.toFixed(1)}% boven target van ${(THRESHOLDS.refundRateTarget * 100).toFixed(0)}%` });
  }

  if (data.customer.complaintsToday > data.customer.complaintsAvg7d * 1.5) {
    alerts.push({ severity: 'warning', area: 'Customer', text: `Klachten piek: ${data.customer.complaintsToday} vandaag vs ${data.customer.complaintsAvg7d} gemiddeld` });
  }

  if (data.operations.shippingDelayFlag || data.operations.avgFulfillmentDays > data.operations.avgFulfillmentDaysAvg7d * 1.3) {
    alerts.push({ severity: 'warning', area: 'Operations', text: `Verzendvertraging: gemiddeld ${data.operations.avgFulfillmentDays} dagen vs ${data.operations.avgFulfillmentDaysAvg7d} normaal` });
  }

  return alerts;
}

function actionScore(a) {
  return a.impact * URGENCY_WEIGHT[a.urgency] * CONFIDENCE_WEIGHT[a.confidence];
}

function dataCompleteness(data) {
  let filled = 0, total = 0;
  const walk = obj => {
    Object.values(obj).forEach(v => {
      if (Array.isArray(v)) { v.forEach(walk); }
      else if (typeof v === 'object' && v !== null) { walk(v); }
      else { total += 1; if (v !== null && v !== '' && v !== undefined) filled += 1; }
    });
  };
  walk(data);
  return total ? filled / total : 0;
}

/* ---------------- UI atoms ---------------- */

function SectionCard({ icon: Icon, title, children, right }) {
  return (
    <div className="bg-white rounded-xl border border-stone-200 p-4 mb-3">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-stone-700">
          <Icon size={15} className="text-emerald-800" /> {title}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

function EditableNum({ value, onChange, prefix = '', suffix = '', width = 'w-20' }) {
  return (
    <span className="inline-flex items-center gap-0.5">
      {prefix}
      <input
        type="number"
        value={value ?? ''}
        onChange={e => onChange(e.target.value === '' ? null : Number(e.target.value))}
        className={`${width} bg-stone-50 border border-stone-200 rounded px-1.5 py-0.5 text-[13px] outline-none focus:border-emerald-600`}
      />
      {suffix}
    </span>
  );
}

function Delta({ pct, invert }) {
  if (pct == null) return <span className="text-stone-300 text-[11px]">—</span>;
  const good = invert ? pct < 0 : pct > 0;
  const Icon = pct >= 0 ? TrendingUp : TrendingDown;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-semibold ${good ? 'text-emerald-700' : 'text-red-600'}`}>
      <Icon size={11} /> {fmtPct(pct)}
    </span>
  );
}

function SeverityDot({ severity }) {
  const c = severity === 'critical' ? '#C0392B' : '#D7A83B';
  return <span className="w-2 h-2 rounded-full shrink-0 mt-1.5" style={{ backgroundColor: c }} />;
}

/* ---------------- Root ---------------- */

export default function PetCuraCOODashboard() {
  const [data, setData] = useState(DEFAULT_STATE);
  const [editMode, setEditMode] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saveNote, setSaveNote] = useState('');
  const [newAction, setNewAction] = useState({ title: '', impact: 3, urgency: 'Gemiddeld', confidence: 'Gemiddeld', owner: '' });
  const [showAddAction, setShowAddAction] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!window.storage) { setLoaded(true); return; }
        const r = await window.storage.get('coo-dashboard-data', false);
        if (!cancelled && r?.value) setData(JSON.parse(r.value));
      } catch (e) { /* no saved data yet, keep defaults */ }
      finally { if (!cancelled) setLoaded(true); }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    (async () => {
      try {
        if (!window.storage) return;
        await window.storage.set('coo-dashboard-data', JSON.stringify(data), false);
        setSaveNote('Opgeslagen');
        setTimeout(() => setSaveNote(''), 1500);
      } catch (e) { setSaveNote('Opslaan mislukt'); }
    })();
  }, [data, loaded]);

  const alerts = useMemo(() => computeAlerts(data), [data]);
  const criticalCount = alerts.filter(a => a.severity === 'critical').length;
  const warningCount = alerts.filter(a => a.severity === 'warning').length;

  const rankedActions = useMemo(
    () => [...data.actions].map(a => ({ ...a, score: actionScore(a) })).sort((a, b) => b.score - a.score),
    [data.actions]
  );

  const confidenceScore = useMemo(() => Math.round(dataCompleteness(data) * 100), [data]);

  const revDelta = pctChange(data.revenue.today, data.revenue.avg7d);
  const revDeltaYesterday = pctChange(data.revenue.today, data.revenue.yesterday);

  const updatePath = (updater) => setData(d => updater(structuredClone(d)));

  const addAction = () => {
    if (!newAction.title.trim()) return;
    updatePath(d => { d.actions.push({ ...newAction, id: Date.now() }); return d; });
    setNewAction({ title: '', impact: 3, urgency: 'Gemiddeld', confidence: 'Gemiddeld', owner: '' });
    setShowAddAction(false);
  };
  const removeAction = id => updatePath(d => { d.actions = d.actions.filter(a => a.id !== id); return d; });

  const summaryLines = useMemo(() => {
    const lines = [];
    lines.push(`Omzet vandaag staat op ${money(data.revenue.today)}${revDelta != null ? ` (${fmtPct(revDelta)} t.o.v. 7-daags gemiddelde)` : ''}.`);
    if (criticalCount > 0) lines.push(`${criticalCount} kritiek${criticalCount > 1 ? 'e' : ''} alert${criticalCount > 1 ? 's' : ''} vereis${criticalCount > 1 ? 'en' : 't'} direct actie.`);
    else lines.push('Geen kritieke alerts op dit moment.');
    const top = rankedActions[0];
    if (top) lines.push(`Hoogste-ROI actie: "${top.title}".`);
    const lowStock = data.inventory.filter(i => i.daysLeft < THRESHOLDS.inventoryDaysMin);
    if (lowStock.length > 0) lines.push(`${lowStock.length} product${lowStock.length > 1 ? 'en' : ''} onder de 7-dagen voorraadgrens.`);
    lines.push(`Data-volledigheid van dit rapport: ${confidenceScore}% — vul ontbrekende velden aan voor een betrouwbaardere score.`);
    return lines;
  }, [data, alerts, rankedActions, confidenceScore, revDelta, criticalCount]);

  return (
    <div className="min-h-screen bg-stone-50 font-sans">
      <div className="border-b border-stone-200 bg-white px-6 py-4 sticky top-0 z-10">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-800 flex items-center justify-center text-white font-bold text-sm">P</div>
            <div>
              <div className="text-[15px] font-semibold text-stone-800 leading-tight">PetCura — AI COO Dashboard</div>
              <div className="text-[11px] text-stone-400">Rapport van {TODAY} · data-volledigheid {confidenceScore}%</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {saveNote && <span className="text-[11px] text-stone-400 flex items-center gap-1"><RefreshCw size={11} className="animate-spin" style={{ animationDuration: '1.2s' }} />{saveNote}</span>}
            <button
              onClick={() => setEditMode(e => !e)}
              className={`flex items-center gap-1.5 text-sm font-medium px-3 py-2 rounded-lg border transition-colors ${editMode ? 'bg-emerald-800 text-white border-emerald-800' : 'border-stone-200 text-stone-500 hover:border-stone-300'}`}
            >
              {editMode ? <Check size={14} /> : <Edit3 size={14} />} {editMode ? 'Klaar met bewerken' : 'Cijfers bewerken'}
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-6">

        {/* Executive Summary */}
        <SectionCard icon={ChevronDown} title="Executive Summary">
          <ul className="space-y-1">
            {summaryLines.map((l, i) => (
              <li key={i} className="text-[13px] text-stone-600 flex gap-2"><span className="text-emerald-700 mt-0.5">•</span><span>{l}</span></li>
            ))}
          </ul>
        </SectionCard>

        {/* Critical Alerts */}
        <SectionCard icon={AlertTriangle} title={`Critical Alerts (${criticalCount} kritiek, ${warningCount} waarschuwing)`}>
          {alerts.length === 0 ? (
            <div className="text-[13px] text-stone-400">Geen alerts — alles binnen de gestelde marges.</div>
          ) : (
            <div className="space-y-2">
              {alerts.map((a, i) => (
                <div key={i} className="flex items-start gap-2">
                  <SeverityDot severity={a.severity} />
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wide mr-1.5" style={{ color: a.severity === 'critical' ? '#C0392B' : '#B8860B' }}>{a.area}</span>
                    <span className="text-[13px] text-stone-600">{a.text}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        {/* Revenue */}
        <SectionCard icon={DollarSign} title="Revenue">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <div className="text-[11px] text-stone-400 mb-0.5">Vandaag</div>
              {editMode ? (
                <EditableNum value={data.revenue.today} onChange={v => updatePath(d => { d.revenue.today = v; return d; })} prefix="€" />
              ) : <div className="text-lg font-semibold text-stone-800">{money(data.revenue.today)}</div>}
              <Delta pct={revDeltaYesterday} />
            </div>
            <div>
              <div className="text-[11px] text-stone-400 mb-0.5">Gisteren</div>
              {editMode ? (
                <EditableNum value={data.revenue.yesterday} onChange={v => updatePath(d => { d.revenue.yesterday = v; return d; })} prefix="€" />
              ) : <div className="text-lg font-semibold text-stone-800">{money(data.revenue.yesterday)}</div>}
            </div>
            <div>
              <div className="text-[11px] text-stone-400 mb-0.5">7d gemiddelde</div>
              {editMode ? (
                <EditableNum value={data.revenue.avg7d} onChange={v => updatePath(d => { d.revenue.avg7d = v; return d; })} prefix="€" />
              ) : <div className="text-lg font-semibold text-stone-800">{money(data.revenue.avg7d)}</div>}
              <Delta pct={revDelta} />
            </div>
          </div>
        </SectionCard>

        {/* Profit */}
        <SectionCard icon={DollarSign} title="Profit">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <div className="text-[11px] text-stone-400 mb-0.5">Netto winst vandaag</div>
              {editMode ? (
                <EditableNum value={data.profit.netToday} onChange={v => updatePath(d => { d.profit.netToday = v; return d; })} prefix="€" />
              ) : <div className="text-lg font-semibold text-stone-800">{money(data.profit.netToday)}</div>}
            </div>
            <div>
              <div className="text-[11px] text-stone-400 mb-0.5">Marge</div>
              {editMode ? (
                <EditableNum value={data.profit.marginPct} onChange={v => updatePath(d => { d.profit.marginPct = v; return d; })} suffix="%" />
              ) : <div className="text-lg font-semibold text-stone-800">{data.profit.marginPct}%</div>}
            </div>
            <div>
              <div className="text-[11px] text-stone-400 mb-0.5">Cash on hand</div>
              {editMode ? (
                <EditableNum value={data.profit.cashOnHand} onChange={v => updatePath(d => { d.profit.cashOnHand = v; return d; })} prefix="€" width="w-24" />
              ) : <div className="text-lg font-semibold text-stone-800">{money(data.profit.cashOnHand)}</div>}
            </div>
          </div>
        </SectionCard>

        {/* Marketing */}
        <SectionCard icon={Megaphone} title="Marketing Analysis">
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px] min-w-[560px]">
              <thead>
                <tr className="text-left text-[10.5px] uppercase tracking-wide text-stone-400 border-b border-stone-100">
                  <th className="py-1.5 pr-2">Platform</th>
                  <th className="py-1.5 pr-2 text-right">Spend</th>
                  <th className="py-1.5 pr-2 text-right">Revenue</th>
                  <th className="py-1.5 pr-2 text-right">ROAS</th>
                  <th className="py-1.5 pr-2 text-right">vs 7d</th>
                  <th className="py-1.5 pr-2 text-right">CPA</th>
                  <th className="py-1.5 pr-2 text-right">vs 7d</th>
                  <th className="py-1.5 pr-2 text-center">Fatigue</th>
                </tr>
              </thead>
              <tbody>
                {data.marketing.map((m, i) => {
                  const roasDelta = pctChange(m.roas, m.roasAvg7d);
                  const cpaDelta = pctChange(m.cpa, m.cpaAvg7d);
                  return (
                    <tr key={m.platform} className="border-b border-stone-50 last:border-0">
                      <td className="py-1.5 pr-2 font-medium text-stone-700">{m.platform}</td>
                      <td className="py-1.5 pr-2 text-right text-stone-600">
                        {editMode ? <EditableNum value={m.spend} onChange={v => updatePath(d => { d.marketing[i].spend = v; return d; })} prefix="€" /> : money(m.spend)}
                      </td>
                      <td className="py-1.5 pr-2 text-right text-stone-600">
                        {editMode ? <EditableNum value={m.revenue} onChange={v => updatePath(d => { d.marketing[i].revenue = v; return d; })} prefix="€" /> : money(m.revenue)}
                      </td>
                      <td className="py-1.5 pr-2 text-right text-stone-600">
                        {editMode ? <EditableNum value={m.roas} onChange={v => updatePath(d => { d.marketing[i].roas = v; return d; })} suffix="x" width="w-14" /> : `${m.roas.toFixed(1)}x`}
                      </td>
                      <td className="py-1.5 pr-2 text-right"><Delta pct={roasDelta} /></td>
                      <td className="py-1.5 pr-2 text-right text-stone-600">
                        {editMode ? <EditableNum value={m.cpa} onChange={v => updatePath(d => { d.marketing[i].cpa = v; return d; })} prefix="€" width="w-14" /> : `€${m.cpa.toFixed(2)}`}
                      </td>
                      <td className="py-1.5 pr-2 text-right"><Delta pct={cpaDelta} invert /></td>
                      <td className="py-1.5 pr-2 text-center">
                        {editMode ? (
                          <input type="checkbox" checked={m.creativeFatigue} onChange={e => updatePath(d => { d.marketing[i].creativeFatigue = e.target.checked; return d; })} />
                        ) : (m.creativeFatigue ? <AlertTriangle size={13} className="text-amber-600 inline" /> : <span className="text-stone-300">—</span>)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>

        {/* Operations */}
        <SectionCard icon={Truck} title="Operations">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-[11px] text-stone-400 mb-0.5">Gem. fulfillment tijd</div>
              {editMode ? (
                <EditableNum value={data.operations.avgFulfillmentDays} onChange={v => updatePath(d => { d.operations.avgFulfillmentDays = v; return d; })} suffix=" dagen" />
              ) : <div className="text-[13.5px] text-stone-700">{data.operations.avgFulfillmentDays} dagen <span className="text-stone-400">(normaal {data.operations.avgFulfillmentDaysAvg7d})</span></div>}
            </div>
            <div className="flex items-center gap-2">
              <div className="text-[11px] text-stone-400">Verzendvertraging</div>
              {editMode ? (
                <input type="checkbox" checked={data.operations.shippingDelayFlag} onChange={e => updatePath(d => { d.operations.shippingDelayFlag = e.target.checked; return d; })} />
              ) : (
                data.operations.shippingDelayFlag
                  ? <span className="text-[12px] font-medium text-amber-700">Ja</span>
                  : <span className="text-[12px] font-medium text-emerald-700">Nee</span>
              )}
            </div>
          </div>
        </SectionCard>

        {/* Inventory */}
        <SectionCard icon={Package} title="Inventory Risks">
          <div className="space-y-1.5">
            {data.inventory.map((i, idx) => (
              <div key={i.sku} className="flex items-center justify-between text-[12.5px]">
                <span className="text-stone-600">{i.sku}</span>
                <div className="flex items-center gap-3">
                  <span className="text-stone-400">
                    {editMode ? <EditableNum value={i.unitsLeft} onChange={v => updatePath(d => { d.inventory[idx].unitsLeft = v; return d; })} suffix=" stuks" width="w-16" /> : `${i.unitsLeft} stuks`}
                  </span>
                  <span className={`font-semibold ${i.daysLeft < THRESHOLDS.inventoryDaysMin ? 'text-red-600' : 'text-stone-700'}`}>
                    {editMode ? <EditableNum value={i.daysLeft} onChange={v => updatePath(d => { d.inventory[idx].daysLeft = v; return d; })} suffix=" dgn" width="w-14" /> : `${i.daysLeft} dagen`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>

        {/* Customer Experience */}
        <SectionCard icon={MessageSquare} title="Customer Insights">
          <div className="grid grid-cols-3 gap-3 mb-2">
            <div>
              <div className="text-[11px] text-stone-400 mb-0.5">Refund rate</div>
              {editMode ? (
                <EditableNum value={data.customer.refundRatePct} onChange={v => updatePath(d => { d.customer.refundRatePct = v; return d; })} suffix="%" />
              ) : <div className="text-[13.5px] font-semibold text-stone-700">{data.customer.refundRatePct}%</div>}
              <span className="text-[10.5px] text-stone-400">target {(THRESHOLDS.refundRateTarget * 100).toFixed(0)}%</span>
            </div>
            <div>
              <div className="text-[11px] text-stone-400 mb-0.5">Klachten vandaag</div>
              {editMode ? (
                <EditableNum value={data.customer.complaintsToday} onChange={v => updatePath(d => { d.customer.complaintsToday = v; return d; })} />
              ) : <div className="text-[13.5px] font-semibold text-stone-700">{data.customer.complaintsToday}</div>}
              <span className="text-[10.5px] text-stone-400">gem. {data.customer.complaintsAvg7d}</span>
            </div>
            <div>
              <div className="text-[11px] text-stone-400 mb-0.5 flex items-center gap-1"><Star size={11} /> Review score</div>
              {editMode ? (
                <EditableNum value={data.customer.reviewAvgRating} onChange={v => updatePath(d => { d.customer.reviewAvgRating = v; return d; })} width="w-14" />
              ) : <div className="text-[13.5px] font-semibold text-stone-700">{data.customer.reviewAvgRating}</div>}
              <span className="text-[10.5px] text-stone-400">gem. {data.customer.reviewAvgRatingAvg7d}</span>
            </div>
          </div>
        </SectionCard>

        {/* Recommended Actions */}
        <SectionCard
          icon={TrendingUp}
          title="Top Recommended Actions (hoogste ROI eerst)"
          right={
            <button onClick={() => setShowAddAction(s => !s)} className="text-[12px] text-emerald-800 font-medium flex items-center gap-1 hover:text-emerald-900">
              <Plus size={13} /> Actie toevoegen
            </button>
          }
        >
          {showAddAction && (
            <div className="border border-stone-200 rounded-lg p-3 mb-3 space-y-2 bg-stone-50">
              <input
                value={newAction.title}
                onChange={e => setNewAction(a => ({ ...a, title: e.target.value }))}
                placeholder="Omschrijving van de actie"
                className="w-full border border-stone-200 rounded-md px-2.5 py-1.5 text-[12.5px] outline-none focus:border-emerald-600"
              />
              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="text-[10.5px] text-stone-400 block mb-0.5">Impact (1-5)</label>
                  <input type="number" min="1" max="5" value={newAction.impact} onChange={e => setNewAction(a => ({ ...a, impact: Number(e.target.value) }))} className="w-full border border-stone-200 rounded-md px-2 py-1 text-[12.5px]" />
                </div>
                <div>
                  <label className="text-[10.5px] text-stone-400 block mb-0.5">Urgentie</label>
                  <select value={newAction.urgency} onChange={e => setNewAction(a => ({ ...a, urgency: e.target.value }))} className="w-full border border-stone-200 rounded-md px-1 py-1 text-[12.5px]">
                    {URGENCY_OPTIONS.map(o => <option key={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-[10.5px] text-stone-400 block mb-0.5">Confidence</label>
                  <select value={newAction.confidence} onChange={e => setNewAction(a => ({ ...a, confidence: e.target.value }))} className="w-full border border-stone-200 rounded-md px-1 py-1 text-[12.5px]">
                    {CONFIDENCE_OPTIONS.map(o => <option key={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-[10.5px] text-stone-400 block mb-0.5">Wie</label>
                  <input value={newAction.owner} onChange={e => setNewAction(a => ({ ...a, owner: e.target.value }))} className="w-full border border-stone-200 rounded-md px-2 py-1 text-[12.5px]" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button onClick={() => setShowAddAction(false)} className="text-[12px] text-stone-400 px-2 py-1">Annuleren</button>
                <button onClick={addAction} className="text-[12px] bg-emerald-800 text-white px-3 py-1.5 rounded-md">Toevoegen</button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            {rankedActions.map((a, i) => (
              <div key={a.id} className="flex items-start gap-3 border border-stone-100 rounded-lg p-2.5">
                <div className="w-6 h-6 rounded-full bg-emerald-800 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">{i + 1}</div>
                <div className="flex-1 min-w-0">
                  <div className="text-[13px] text-stone-700">{a.title}</div>
                  <div className="flex items-center gap-3 mt-1 text-[10.5px] text-stone-400">
                    <span>Impact {a.impact}/5</span>
                    <span>Urgentie: {a.urgency}</span>
                    <span>Confidence: {a.confidence}</span>
                    {a.owner && <span>Wie: {a.owner}</span>}
                    <span className="font-semibold text-emerald-700">Score {a.score.toFixed(1)}</span>
                  </div>
                </div>
                {editMode && (
                  <button onClick={() => removeAction(a.id)} className="text-stone-300 hover:text-red-500 shrink-0">
                    <X size={14} />
                  </button>
                )}
              </div>
            ))}
            {rankedActions.length === 0 && <div className="text-[13px] text-stone-400">Geen acties toegevoegd.</div>}
          </div>
        </SectionCard>

        {/* Confidence Score */}
        <SectionCard icon={Check} title="Confidence Score">
          <div className="flex items-center gap-3">
            <div className="text-2xl font-bold text-stone-800">{confidenceScore}%</div>
            <div className="text-[12.5px] text-stone-400">
              Gebaseerd op hoeveel velden in dit rapport zijn ingevuld. Koppel de echte API's (Shopify, Meta, Pinterest, Google, Klaviyo) om dit naar 100% te brengen met live data i.p.v. handmatige invoer.
            </div>
          </div>
        </SectionCard>

      </div>
    </div>
  );
}
