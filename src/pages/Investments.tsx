import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell, Rectangle } from 'recharts';
import api, { formatINR, formatDate } from '../api';
import { useAuth, useTheme } from '../context';
import { FundScheme } from '../types';

const COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#a855f7', '#06b6d4'];

// Custom active-bar shape: on hover the bar grows slightly outward from its baseline
// (a smooth "pop-out" magnify) and brightens with a matching-color outline. Theme-agnostic
// because it derives its colour from the bar/cell itself.
const ActiveBar = (props: any): JSX.Element => {
  const { x, y, width, height, radius, fill, payload } = props;
  const barColor = fill || payload?.color || 'var(--accent)';
  const grow = 3; // px of magnification on each exposed edge
  return (
    <Rectangle
      x={x - grow}
      y={y - grow}
      width={width + grow * 2}
      height={height + grow} // bottom stays pinned to the axis baseline
      radius={radius}
      fill={barColor}
      fillOpacity={0.95}
      stroke={barColor}
      strokeOpacity={0.9}
      strokeWidth={1}
    />
  );
};

const CloseIcon = (): JSX.Element => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
  </svg>
);

interface InvestmentForm {
  schemeId: string;
  assetClass: string;
  investmentAmount: string | number;
  allocationPercent: string | number;
  currentValue: string | number;
  yieldEarned: string | number;
}

const EMPTY_FORM: InvestmentForm = { schemeId: '', assetClass: 'GovernmentSecurities', investmentAmount: '', allocationPercent: '', currentValue: '', yieldEarned: '' };

interface CorpusForm {
  schemeId: string;
  totalContributions: string | number;
  totalWithdrawals: string | number;
  investmentIncome: string | number;
  managementExpenses: string | number;
}

const CustomXAxisTick = (props: any) => {
  const { x, y, payload } = props;
  const words = payload.value.split(' ');
  
  return (
    <g transform={`translate(${x},${y + 15})`}>
      <text x={0} y={0} textAnchor="middle" fill="var(--text-muted)" fontSize={10}>
        {words.map((word: string, index: number) => (
          <tspan x={0} dy={index === 0 ? 0 : 12} key={index}>
            {word}
          </tspan>
        ))}
      </text>
    </g>
  );
};

export default function Investments(): JSX.Element {
  const { user } = useAuth();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [portfolios, setPortfolios] = useState<any[]>([]);
  const [corpus, setCorpus] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [showModal, setModal] = useState<boolean>(false);
  const [showCorpusModal, setCorpusModal] = useState<boolean>(false);
  const [editPortfolio, setEditPortfolio] = useState<any | null>(null);
  const [showFinaliseModal, setFinaliseModal] = useState<any | null>(null);
  const [form, setForm] = useState<InvestmentForm>(EMPTY_FORM);
  const [corpusForm, setCorpusForm] = useState<CorpusForm>({ schemeId: '', totalContributions: '', totalWithdrawals: '', investmentIncome: '', managementExpenses: '' });
  const [schemes, setSchemes] = useState<FundScheme[]>([]);
  const [saving, setSaving] = useState<boolean>(false);
  const [err, setErr] = useState<string>('');
  const [allocFieldErr, setAllocFieldErr] = useState<string>('');
  const [pageErr, setPageErr] = useState<string>('');
  const [allocEditMode, setAllocEditMode] = useState<boolean>(false);
  const [allocDraft, setAllocDraft] = useState<Record<string, string>>({});

  const isInvestmentOfficer = user?.role === 'InvestmentOfficer' || user?.role === 'Admin' || user?.role === 'FundAdmin';

  const load = async () => {
    setLoading(true);
    try {
      const [p, c, s] = await Promise.all([
        api.get('/api/portfolios'),
        api.get('/api/corpus'),
        api.get('/api/schemes').catch(() => ({ data: [] }))
      ]);
      setPortfolios(p.data); 
      
      const mappedCorpus = (c.data || []).map((item: any) => ({
        ...item,
        isFinalised: String(item.status).toLowerCase() === 'finalised' || Number(item.status) === 1 || Boolean(item.isFinalised)
      }));
      setCorpus(mappedCorpus);
      
      setSchemes(s.data);
    } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setAllocFieldErr('');

    // Allocation % is mandatory on the Add Investment form.
    if (String(form.allocationPercent).trim() === '') {
      setAllocFieldErr('Allocation percentage is required.');
      return;
    }
    // Allocation % must be a positive value — block zero and negatives.
    if ((parseFloat(String(form.allocationPercent)) || 0) <= 0) {
      setAllocFieldErr('Allocation percentage must be greater than 0.');
      return;
    }

    const invested = parseFloat(String(form.investmentAmount)) || 0;
    const current = parseFloat(String(form.currentValue)) || invested;
    // Yield Earned is always derived: Current Value - Invested Value.
    const yieldEarned = current - invested;

    // Existing allocations + this new item must be <= 100%. Error only if it strictly exceeds 100%.
    const newAlloc = parseFloat(String(form.allocationPercent)) || 0;
    const existingAlloc = portfolios.reduce((sum, p) => sum + (parseFloat(p.allocationPercent) || 0), 0);
    const projectedTotal = existingAlloc + newAlloc;
    if (!editPortfolio && projectedTotal > 100.005) {
      setErr(`Total allocation cannot exceed 100%. Current total with this item is ${projectedTotal.toFixed(2)}%.`);
      return;
    }

    setSaving(true);
    try {
      const schemeId = form.schemeId || schemes[0]?.schemeId || '00000000-0000-0000-0000-000000000000';
      const payload = {
        schemeId,
        assetClass: form.assetClass,
        investedValue: invested,
        currentValue: current,
        yieldEarned,
        allocationPercent: parseFloat(String(form.allocationPercent)) || 0
      };
      if (editPortfolio) {
        await api.put(`/api/portfolios/${editPortfolio.portfolioId}`, payload);
      } else {
        await api.post('/api/portfolios', payload);
      }
      setModal(false); setEditPortfolio(null);
      setForm(EMPTY_FORM);
      setPageErr('');
      load();
    } catch (er: any) { setErr(er.response?.data?.error || er.response?.data?.message || 'Failed to save investment.'); }
    finally { setSaving(false); }
  };

  // ---- Bulk allocation editing ----
  const openAddInvestment = () => {
    setPageErr('');
    setEditPortfolio(null);
    setForm(EMPTY_FORM);
    setErr('');
    setAllocFieldErr('');
    setModal(true);
  };

  const enterAllocEdit = () => {
    const draft: Record<string, string> = {};
    portfolios.forEach(p => { draft[p.portfolioId] = String(p.allocationPercent ?? 0); });
    setAllocDraft(draft);
    setAllocEditMode(true);
    setPageErr('');
  };

  const cancelAllocEdit = () => { setAllocEditMode(false); setAllocDraft({}); };

  const allocDraftTotal = Object.values(allocDraft).reduce((s, v) => s + (parseFloat(v) || 0), 0);
  // Every edited allocation must be greater than 0 (no empty, zero or negative values allowed).
  const allocAllPositive = Object.keys(allocDraft).length > 0 &&
    Object.values(allocDraft).every(v => (parseFloat(v) || 0) > 0);
  // Bulk allocation may total anything up to 100% — it does NOT have to equal 100% exactly.
  const allocValid = allocDraftTotal <= 100.005 && allocAllPositive;

  const saveAllocations = async () => {
    if (!allocAllPositive) { setPageErr('Allocation percentage must be greater than 0.'); return; }
    if (!allocValid) return;
    setSaving(true); setPageErr('');
    try {
      await Promise.all(portfolios.map(p => api.put(`/api/portfolios/${p.portfolioId}`, {
        allocationPercent: parseFloat(allocDraft[p.portfolioId]) || 0,
        investedValue: p.investedValue || 0,
        currentValue: p.currentValue || 0,
        yieldEarned: (p.currentValue || 0) - (p.investedValue || 0)
      })));
      setAllocEditMode(false); setAllocDraft({});
      await load();
    } catch (er: any) { setPageErr(er.response?.data?.error || er.response?.data?.message || 'Failed to save allocation changes.'); }
    finally { setSaving(false); }
  };

  const handleCorpusSave = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setSaving(true);
    try {
      const schemeId = corpusForm.schemeId || schemes[0]?.schemeId || '00000000-0000-0000-0000-000000000000';
      await api.post('/api/corpus', {
        schemeId,
        recordDate: new Date().toISOString(),
        totalContributions: parseFloat(String(corpusForm.totalContributions)) || 0,
        totalWithdrawals: parseFloat(String(corpusForm.totalWithdrawals)) || 0,
        investmentIncome: parseFloat(String(corpusForm.investmentIncome)) || 0,
        managementExpenses: parseFloat(String(corpusForm.managementExpenses)) || 0
      });
      setCorpusModal(false);
      setCorpusForm({ schemeId: '', totalContributions: '', totalWithdrawals: '', investmentIncome: '', managementExpenses: '' });
      load();
    } catch (er: any) { setErr(er.response?.data?.message || 'Failed to add corpus record.'); }
    finally { setSaving(false); }
  };

  const handleFinalise = async (corpusId: string) => {
    setSaving(true);
    try {
      await api.post(`/api/corpus/${corpusId}/finalise`);
      setErr('');
      setFinaliseModal(null);
      
      setCorpus(prevCorpus =>
        prevCorpus.map(item =>
          item.corpusId === corpusId
            ? { ...item, status: 'Finalised', isFinalised: true }
            : item
        )
      );

      await load();
    } catch (er: any) { setErr(er.response?.data?.message || 'Failed to finalise.'); }
    finally { setSaving(false); }
  };

  const toLabel = (s: string) => s ? String(s).replace(/([A-Z])/g, ' $1').trim() : 'Unknown';

  const aggregatedPortfolios = Object.values(portfolios.reduce((acc: any, p: any) => {
    if (!acc[p.assetClass]) acc[p.assetClass] = { assetClass: p.assetClass, currentValue: 0 };
    acc[p.assetClass].currentValue += (p.currentValue || 0);
    return acc;
  }, {}));

  const chartData = aggregatedPortfolios.map((p: any, i: number) => ({
    name: toLabel(p.assetClass), value: p.currentValue || 0, color: COLORS[i % COLORS.length],
  }));

  const totalValue = (aggregatedPortfolios as any[]).reduce((s, p) => s + (p.currentValue || 0), 0);

  const latestCorpus = corpus.length > 0 ? corpus[0] : null;

  return (
    <div className="page-body">
      <div className="page-header">
        <div className="page-header-left">
          <div className="page-title">Investments</div>
          <div className="page-desc">Fund portfolio allocation and corpus records</div>
        </div>
        {isInvestmentOfficer && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-outline" onClick={() => setCorpusModal(true)}>Add Corpus Record</button>
            <button className="btn btn-primary" onClick={openAddInvestment}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              Add Investment
            </button>
          </div>
        )}
      </div>

      {pageErr && <div className="login-error" style={{ marginBottom: 16 }}>{pageErr}</div>}

      {/* Stats */}
      <div style={{ display: 'flex', gap: 16, marginBottom: 24, flexWrap: 'wrap' }}>
        <div className="stat-card" style={{ flex: '1 1 200px' }}>
          <div className="stat-label">Total Portfolio Value</div>
          <div className="stat-value" style={{ fontSize: 22, marginTop: 8 }}>{formatINR(totalValue)}</div>
        </div>
        {(aggregatedPortfolios as any[]).map((p, i) => (
          <div key={p.assetClass} className="stat-card" style={{ flex: '1 1 160px' }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: COLORS[i % COLORS.length], marginBottom: 6 }} />
            <div className="stat-label">{toLabel(p.assetClass)}</div>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', marginTop: 6 }}>{formatINR(p.currentValue)}</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{totalValue ? ((p.currentValue / totalValue) * 100).toFixed(1) : 0}%</div>
          </div>
        ))}
      </div>

      {/* Grid aligned stretch so both cards stay equal size */}
      <div className="charts-grid" style={{ marginBottom: 24, display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 24, alignItems: 'stretch' }}>
        <div className="chart-card" style={{ margin: 0, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div className="chart-title">Portfolio Allocation by Asset Class</div>
            <div className="chart-sub">Current market value (₹)</div>
          </div>
          <div style={{ flex: 1, minHeight: 280, marginTop: 12 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 4, bottom: 20, left: 10 }}>
                <CartesianGrid stroke="var(--card-border)" strokeDasharray="3 3" vertical={false} />
                <XAxis 
                  dataKey="name" 
                  axisLine={false} 
                  tickLine={false} 
                  interval={0}
                  tick={<CustomXAxisTick />}
                  height={55}
                />
                <YAxis tick={{ fontSize: 10, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} tickFormatter={v => `₹${(v / 100000).toFixed(0)}L`} width={48} />
                <Tooltip
                  formatter={(v: number) => formatINR(v)}
                  contentStyle={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 6, fontSize: 12 }}
                  cursor={{ fill: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)' }}
                />
                <Bar dataKey="value" radius={[4, 4, 0, 0]} activeBar={<ActiveBar />}>
                  {chartData.map((d, i) => <Cell key={i} fill={d.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* WIDER FUND CORPUS CARD VIEW WITH SCROLLABLE TABLE BODY */}
        <div className="table-card" style={{ margin: 0, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <span className="table-title" style={{ fontSize: 16, fontWeight: 600, display: 'block' }}>Fund Corpus Records</span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Overall system value balances timeline</span>
          </div>
          
          {/* KPI Display */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div style={{ padding: 12, borderRadius: 8, background: 'rgba(0,0,0,0.02)', borderLeft: '3px solid var(--text-muted)' }}>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Latest Opening</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', marginTop: 4, fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                {latestCorpus ? formatINR(latestCorpus.openingCorpus) : '₹0'}
              </div>
            </div>
            <div style={{ padding: 12, borderRadius: 8, background: 'rgba(34,197,94,0.05)', borderLeft: '3px solid var(--success)' }}>
              <div style={{ fontSize: 10, color: 'var(--success)', textTransform: 'uppercase', fontWeight: 600 }}>Latest Closing</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--success)', marginTop: 4, fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                {latestCorpus ? formatINR(latestCorpus.closingCorpus) : '₹0'}
              </div>
            </div>
          </div>

          {/* SCROLLABLE TABLE CONTAINER FOR CORPUS RECORDS BLOCK */}
          <div className="table-wrap" style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: '250px', width: '100%' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'auto' }}>
              <thead style={{ position: 'sticky', top: 0, background: 'var(--card-bg)', zIndex: 1 }}>
                <tr style={{ borderBottom: '2px solid var(--card-border)' }}>
                  <th style={{ textAlign: 'left', padding: '8px 6px', fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>Date</th>
                  <th style={{ textAlign: 'right', padding: '8px 8px', fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>Opening</th>
                  <th style={{ textAlign: 'right', padding: '8px 8px', fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>Closing</th>
                  <th style={{ textAlign: 'center', padding: '8px 6px', fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>Status</th>
                  {isInvestmentOfficer && <th style={{ textAlign: 'center', padding: '8px 6px', fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>Action</th>}
                </tr>
              </thead>
              <tbody>
                {corpus.map(c => (
                  <tr key={c.corpusId} style={{ borderBottom: '1px solid var(--card-border)' }}>
                    <td style={{ padding: '12px 6px', fontSize: 13, whiteSpace: 'nowrap', fontWeight: 500 }}>{formatDate(c.recordDate)}</td>
                    <td style={{ textAlign: 'right', padding: '12px 8px', fontSize: 13, fontFamily: 'monospace', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{formatINR(c.openingCorpus)}</td>
                    <td style={{ textAlign: 'right', padding: '12px 8px', fontSize: 13, fontFamily: 'monospace', fontWeight: 600, color: 'var(--success)', whiteSpace: 'nowrap' }}>{formatINR(c.closingCorpus)}</td>
                    <td style={{ textAlign: 'center', padding: '12px 6px', whiteSpace: 'nowrap' }}><span className={`badge ${c.isFinalised ? 'badge-green' : 'badge-amber'}`}>{c.isFinalised ? 'Finalised' : 'Draft'}</span></td>
                    {isInvestmentOfficer && (
                      <td style={{ textAlign: 'center', padding: '12px 6px', whiteSpace: 'nowrap' }}>
                        <button
                          className="btn btn-sm"
                          onClick={() => {
                            setErr('');
                            if (c.isFinalised) {
                              setFinaliseModal(c);
                              setErr('The corpus record is already finalised');
                            } else {
                              setFinaliseModal(c);
                            }
                          }}
                          style={{
                            backgroundColor: c.isFinalised ? 'var(--card-border, #374151)' : 'rgba(34, 197, 94, 0.1)',
                            color: c.isFinalised ? 'var(--text-muted, #9ca3af)' : '#16a34a',
                            border: 'none',
                            fontWeight: 500,
                            padding: '4px 12px',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            transition: 'all 0.2s ease'
                          }}
                        >
                          Finalise
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
                {corpus.length === 0 && <tr><td colSpan={5} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)', fontSize: 13 }}>No records</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Portfolio Detail Table */}
      <div className="table-card">
        <div className="table-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="table-title">Individual Investments</span>
          {isInvestmentOfficer && portfolios.length > 0 && (
            allocEditMode ? (
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-sm btn-outline" onClick={cancelAllocEdit} disabled={saving}>Cancel</button>
                <button
                  className="btn btn-sm btn-primary"
                  onClick={saveAllocations}
                  disabled={!allocValid || saving}
                  title={allocValid ? 'Save allocation changes' : (!allocAllPositive ? 'Allocation percentage must be greater than 0' : 'Total allocation cannot exceed 100%')}
                >
                  {saving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : 'Save Changes'}
                </button>
              </div>
            ) : (
              <button className="btn btn-sm btn-outline" onClick={enterAllocEdit}>
                Edit
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginLeft: 6 }}><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>
              </button>
            )
          )}
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Category / Asset Type</th>
                <th>Scheme</th>
                <th style={{ textAlign: 'right' }}>Invested (₹)</th>
                <th style={{ textAlign: 'right' }}>Current (₹)</th>
                <th style={{ textAlign: 'right' }}>Yield (₹)</th>
                <th style={{ textAlign: 'right' }}>Allocation %</th>
              </tr>
            </thead>
            <tbody>
              {portfolios.length === 0
                ? <tr><td colSpan={6} style={{ textAlign: 'center', padding: 30, color: 'var(--text-muted)' }}>No investments recorded</td></tr>
                : portfolios.map(p => (
                  <tr key={p.portfolioId}>
                    <td><span className="badge badge-blue">{toLabel(p.assetClass)}</span></td>
                    <td>{p.schemeName || '—'}</td>
                    <td style={{ textAlign: 'right' }} className="amount">{formatINR(p.investedValue)}</td>
                    <td style={{ textAlign: 'right' }} className="amount amount-positive">{formatINR(p.currentValue)}</td>
                    <td className="amount" style={{ textAlign: 'right', color: (p.yieldEarned || 0) >= 0 ? 'var(--success)' : 'var(--danger)' } as React.CSSProperties}>{formatINR(p.yieldEarned || 0)}</td>
                    <td style={{ textAlign: 'right' }}>
                      {allocEditMode ? (
                        <input
                          className="form-input no-spinner"
                          type="number"
                          min="0.01"
                          max="100"
                          step="0.01"
                          value={allocDraft[p.portfolioId] ?? ''}
                          onChange={e => setAllocDraft(d => ({ ...d, [p.portfolioId]: e.target.value }))}
                          style={{ width: 90, padding: '4px 8px', textAlign: 'right', display: 'inline-block' }}
                        />
                      ) : (
                        `${p.allocationPercent?.toFixed(1) || 0}%`
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
            {allocEditMode && portfolios.length > 0 && (
              <tfoot>
                <tr style={{ borderTop: '2px solid var(--card-border)' }}>
                  <td colSpan={5} style={{ textAlign: 'right', padding: '12px 8px', fontWeight: 600 }}>
                    Total Allocation:
                  </td>
                  <td style={{ textAlign: 'right', padding: '12px 8px', fontWeight: 700, color: allocValid ? 'var(--success)' : 'var(--danger)' }}>
                    {allocDraftTotal.toFixed(2)}% / 100%
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
{/* 
      { Add/Edit Portfolio Modal }
      {showModal && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(false)}>
          <div className="modal">
            <div className="modal-head">
              <span className="modal-title">{editPortfolio ? 'Edit Investment' : 'Add Investment'}</span>
              <button className="icon-btn" onClick={() => setModal(false)}><CloseIcon /></button>
            </div>
            <form onSubmit={handleSave}>
              <div className="modal-body">
                {err && <div className="login-error" style={{ marginBottom: 16 }}>{err}</div>}
                <div className="form-group">
                  <label className="form-label">Scheme *</label>
                  <select className="form-input" value={form.schemeId} onChange={e => setForm({ ...form, schemeId: e.target.value })}>
                    <option value="">Auto-select first scheme</option>
                    {schemes.map(s => <option key={s.schemeId} value={s.schemeId}>{s.schemeName}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Asset Class *</label>
                  <select className="form-input" value={form.assetClass} onChange={e => setForm({ ...form, assetClass: e.target.value })}>
                    <option value="GovernmentSecurities">Government Securities</option>
                    <option value="CorporateBonds">Corporate Bonds</option>
                    <option value="Equity">Equity</option>
                    <option value="FixedDeposit">Fixed Deposit</option>
                    <option value="MoneyMarket">Money Market</option>
                    <option value="MutualFunds">Mutual Funds</option>
                  </select>
                </div>
                <div className="form-grid">
                  <div className="form-group">
                    <label className="form-label">Invested Value (₹) *</label>
                    <input className="form-input" type="number" min="0" step="0.01" value={String(form.investmentAmount)} onChange={e => setForm({ ...form, investmentAmount: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Current Value (₹)</label>
                    <input className="form-input" type="number" min="0" step="0.01" value={String(form.currentValue)} onChange={e => setForm({ ...form, currentValue: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Yield Earned (₹)</label>
                    <input className="form-input" type="number" step="0.01" value={String(form.yieldEarned)} onChange={e => setForm({ ...form, yieldEarned: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Allocation % </label>
                    <input className="form-input" type="number" min="0" max="100" step="0.01" value={String(form.allocationPercent)} onChange={e => setForm({ ...form, allocationPercent: e.target.value })} />
                  </div>
                </div>
              </div>
              <div className="modal-foot">
                <button type="button" className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : editPortfolio ? 'Save Changes' : 'Add Investment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )} */}


      {/* Add/Edit Portfolio Modal */}
{showModal && createPortal(
  <div 
    className="modal-overlay" 
    style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      width: '100vw',
      height: '100vh',
      backgroundColor: 'rgba(0, 0, 0, 0.5)',
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: 999999,
      padding: '20px',
      boxSizing: 'border-box'
    }}
    onClick={e => e.target === e.currentTarget && setModal(false)}
  >
    <div 
      className="modal"
      style={{
        width: '100%',
        maxWidth: '520px',
        maxHeight: '90vh',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: 'var(--card-bg)',
        border: '1px solid var(--card-border)',
        borderRadius: '12px',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
        overflow: 'hidden',
        position: 'relative'
      }}
    >
      <div 
        className="modal-head" 
        style={{ 
          padding: '20px 24px', 
          borderBottom: '1px solid var(--card-border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}
      >
        <span className="modal-title" style={{ fontSize: '18px', fontWeight: 600 }}>
          {editPortfolio ? 'Edit Investment' : 'Add Investment'}
        </span>
        <button className="icon-btn" onClick={() => setModal(false)}><CloseIcon /></button>
      </div>

      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
        <div 
          className="modal-body"
          style={{
            padding: '20px 24px',
            overflowY: 'auto',
            flex: 1
          }}
        >
          {err && <div className="login-error" style={{ marginBottom: 16 }}>{err}</div>}

          <div className="form-group" style={{ marginBottom: 16 }}>
            <label className="form-label">Scheme *</label>
            <select className="form-input" value={form.schemeId} onChange={e => setForm({ ...form, schemeId: e.target.value })}>
              <option value="">Auto-select first scheme</option>
              {schemes.map(s => <option key={s.schemeId} value={s.schemeId}>{s.schemeName}</option>)}
            </select>
          </div>

          <div className="form-group" style={{ marginBottom: 16 }}>
            <label className="form-label">Category / Asset Type *</label>
            <select className="form-input" value={form.assetClass} onChange={e => setForm({ ...form, assetClass: e.target.value })}>
              <option value="GovernmentSecurities">Government Securities</option>
              <option value="CorporateBonds">Corporate Bonds</option>
              <option value="Equity">Equity</option>
              <option value="FixedDeposit">Fixed Deposit</option>
              <option value="MoneyMarket">Money Market</option>
              <option value="MutualFunds">Mutual Funds</option>
            </select>
          </div>

          <div className="form-grid">
            <div className="form-group" style={{ marginBottom: 16 }}>
              <label className="form-label">Invested Value (₹) *</label>
              <input className="form-input" type="number" min="0" step="0.01" value={String(form.investmentAmount)} onChange={e => setForm({ ...form, investmentAmount: e.target.value })} required />
            </div>

            <div className="form-group" style={{ marginBottom: 16 }}>
              <label className="form-label">Current Value (₹)</label>
              <input className="form-input" type="number" min="0" step="0.01" value={String(form.currentValue)} onChange={e => setForm({ ...form, currentValue: e.target.value })} />
            </div>

            <div className="form-group" style={{ marginBottom: 16 }}>
              <label className="form-label">Yield Earned (₹)</label>
              {(() => {
                const invested = parseFloat(String(form.investmentAmount)) || 0;
                const current = parseFloat(String(form.currentValue)) || 0;
                const y = current - invested;
                return (
                  <input
                    className="form-input"
                    type="text"
                    readOnly
                    tabIndex={-1}
                    value={y.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    title="Auto-calculated: Current Value − Invested Value"
                    style={{ cursor: 'not-allowed', background: 'rgba(0,0,0,0.03)', color: y >= 0 ? 'var(--success)' : 'var(--danger)', fontWeight: 600 }}
                  />
                );
              })()}
            </div>

            <div className="form-group" style={{ marginBottom: 16 }}>
              <label className="form-label">Allocation % *</label>
              <input
                className="form-input no-spinner"
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={String(form.allocationPercent)}
                onChange={e => { setForm({ ...form, allocationPercent: e.target.value }); if (allocFieldErr) setAllocFieldErr(''); }}
                required
              />
              {allocFieldErr && <div style={{ color: 'var(--danger)', fontSize: 12, marginTop: 4 }}>{allocFieldErr}</div>}
            </div>
          </div>
        </div>

        <div 
          className="modal-foot" 
          style={{ 
            padding: '16px 24px', 
            borderTop: '1px solid var(--card-border)',
            display: 'flex', 
            justifyContent: 'flex-end', 
            gap: '12px' 
          }}
        >
          <button type="button" className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : editPortfolio ? 'Save Changes' : 'Add Investment'}
          </button>
        </div>
      </form>
    </div>
  </div>,
  document.body
)}

      {/* Add Corpus Modal
      {showCorpusModal && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setCorpusModal(false)}>
          <div className="modal">
            <div className="modal-head">
              <span className="modal-title">Add Corpus Record</span>
              <button className="icon-btn" onClick={() => setCorpusModal(false)}><CloseIcon /></button>
            </div>
            <form onSubmit={handleCorpusSave}>
              <div className="modal-body">
                {err && <div className="login-error" style={{ marginBottom: 16 }}>{err}</div>}
                <div className="form-group">
                  <label className="form-label">Scheme</label>
                  <select className="form-input" value={corpusForm.schemeId} onChange={e => setCorpusForm({ ...corpusForm, schemeId: e.target.value })}>
                    <option value="">Auto-select first scheme</option>
                    {schemes.map(s => <option key={s.schemeId} value={s.schemeId}>{s.schemeName}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Total Contributions (₹) *</label>
                  <input className="form-input" type="number" min="0" step="0.01" value={String(corpusForm.totalContributions)} onChange={e => setCorpusForm({ ...corpusForm, totalContributions: e.target.value })} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Total Withdrawals (₹)</label>
                  <input className="form-input" type="number" min="0" step="0.01" value={String(corpusForm.totalWithdrawals)} onChange={e => setCorpusForm({ ...corpusForm, totalWithdrawals: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Investment Income (₹)</label>
                  <input className="form-input" type="number" min="0" step="0.01" value={String(corpusForm.investmentIncome)} onChange={e => setCorpusForm({ ...corpusForm, investmentIncome: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Management Expenses (₹)</label>
                  <input className="form-input" type="number" min="0" step="0.01" value={String(corpusForm.managementExpenses)} onChange={e => setCorpusForm({ ...corpusForm, managementExpenses: e.target.value })} />
                </div>
              </div>
              <div className="modal-foot">
                <button type="button" className="btn btn-outline" onClick={() => setCorpusModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : 'Save Corpus'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )} */}


      {/* Add Corpus Modal */}
{/* Add Corpus Modal */}
{showCorpusModal && createPortal(
  <div 
    className="modal-overlay" 
    style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      width: '100vw',
      height: '100vh',
      backgroundColor: 'rgba(0, 0, 0, 0.5)',
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: 999999,
      padding: '20px',
      boxSizing: 'border-box'
    }}
    onClick={e => e.target === e.currentTarget && setCorpusModal(false)}
  >
    <div 
      className="modal"
      style={{
        width: '100%',
        maxWidth: '520px',
        maxHeight: '90vh',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: 'var(--card-bg)',
        border: '1px solid var(--card-border)',
        borderRadius: '12px',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
        overflow: 'hidden',
        position: 'relative'
      }}
    >
      <div 
        className="modal-head" 
        style={{ 
          padding: '20px 24px', 
          borderBottom: '1px solid var(--card-border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}
      >
        <span className="modal-title" style={{ fontSize: '18px', fontWeight: 600 }}>Add Corpus Record</span>
        <button className="icon-btn" onClick={() => setCorpusModal(false)}><CloseIcon /></button>
      </div>

      <form onSubmit={handleCorpusSave} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
        <div 
          className="modal-body"
          style={{
            padding: '20px 24px',
            overflowY: 'auto',
            flex: 1
          }}
        >
          {err && <div className="login-error" style={{ marginBottom: 16 }}>{err}</div>}
          
          <div className="form-group" style={{ marginBottom: 16 }}>
            <label className="form-label">Scheme</label>
            <select className="form-input" value={corpusForm.schemeId} onChange={e => setCorpusForm({ ...corpusForm, schemeId: e.target.value })}>
              <option value="">Auto-select first scheme</option>
              {schemes.map(s => <option key={s.schemeId} value={s.schemeId}>{s.schemeName}</option>)}
            </select>
          </div>

          <div className="form-group" style={{ marginBottom: 16 }}>
            <label className="form-label">Total Contributions (₹) *</label>
            <input className="form-input" type="number" min="0" step="0.01" value={String(corpusForm.totalContributions)} onChange={e => setCorpusForm({ ...corpusForm, totalContributions: e.target.value })} required />
          </div>

          <div className="form-group" style={{ marginBottom: 16 }}>
            <label className="form-label">Total Withdrawals (₹)</label>
            <input className="form-input" type="number" min="0" step="0.01" value={String(corpusForm.totalWithdrawals)} onChange={e => setCorpusForm({ ...corpusForm, totalWithdrawals: e.target.value })} />
          </div>

          <div className="form-group" style={{ marginBottom: 16 }}>
            <label className="form-label">Investment Income (₹)</label>
            <input className="form-input" type="number" min="0" step="0.01" value={String(corpusForm.investmentIncome)} onChange={e => setCorpusForm({ ...corpusForm, investmentIncome: e.target.value })} />
          </div>

          <div className="form-group" style={{ marginBottom: 16 }}>
            <label className="form-label">Management Expenses (₹)</label>
            <input className="form-input" type="number" min="0" step="0.01" value={String(corpusForm.managementExpenses)} onChange={e => setCorpusForm({ ...corpusForm, managementExpenses: e.target.value })} />
          </div>
        </div>

        <div 
          className="modal-foot" 
          style={{ 
            padding: '16px 24px', 
            borderTop: '1px solid var(--card-border)',
            display: 'flex', 
            justifyContent: 'flex-end', 
            gap: '12px' 
          }}
        >
          <button type="button" className="btn btn-outline" onClick={() => setCorpusModal(false)}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : 'Save Corpus'}
          </button>
        </div>
      </form>
    </div>
  </div>,
  document.body
)}

      {/* Finalise Corpus Modal */}
      {showFinaliseModal && createPortal(
        <div
          className="modal-overlay"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            width: '100vw',
            height: '100vh',
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 999999,
            padding: '20px',
            boxSizing: 'border-box'
          }}
          onClick={e => { if (e.target === e.currentTarget) { setFinaliseModal(null); setErr(''); } }}
        >
          <div
            className="modal"
            style={{
              width: '100%',
              maxWidth: showFinaliseModal.isFinalised ? 380 : 420,
              backgroundColor: 'var(--card-bg)',
              border: '1px solid var(--card-border)',
              borderRadius: '12px',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
              overflow: 'hidden',
              position: 'relative'
            }}
          >
            <div
              className="modal-head"
              style={{
                padding: '20px 24px',
                borderBottom: '1px solid var(--card-border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}
            >
              <span className="modal-title" style={{ fontSize: '18px', fontWeight: 600 }}>Finalise Corpus Record</span>
              <button className="icon-btn" onClick={() => { setFinaliseModal(null); setErr(''); }}><CloseIcon /></button>
            </div>
            {showFinaliseModal.isFinalised ? (
              <div className="modal-body" style={{ padding: '20px 24px' }}>
                <div style={{
                  backgroundColor: 'rgba(225, 29, 72, 0.15)',
                  border: '1px solid rgba(225, 29, 72, 0.3)',
                  color: '#f43f5e',
                  padding: '14px 16px',
                  borderRadius: '10px',
                  fontSize: '14px',
                  fontWeight: '400'
                }}>
                  The corpus record is already finalised
                </div>
              </div>
            ) : (
              <>
                <div className="modal-body" style={{ padding: '20px 24px' }}>
                  {err && <div className="login-error" style={{ marginBottom: 12 }}>{err}</div>}
                  <p style={{ margin: '10px 0', fontSize: 15, color: 'var(--text-secondary)' }}>
                    Finalise corpus record dated <strong>{formatDate(showFinaliseModal.recordDate)}</strong>?
                    This will lock the record and cannot be undone.
                  </p>
                </div>
                <div
                  className="modal-foot"
                  style={{
                    padding: '16px 24px',
                    borderTop: '1px solid var(--card-border)',
                    display: 'flex',
                    justifyContent: 'flex-end',
                    gap: '12px'
                  }}
                >
                  <button className="btn btn-outline" onClick={() => { setFinaliseModal(null); setErr(''); }}>Cancel</button>
                  <button className="btn btn-primary" disabled={saving || showFinaliseModal.isFinalised} onClick={() => handleFinalise(showFinaliseModal.corpusId)}>
                    {saving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : 'Yes, Finalise'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}