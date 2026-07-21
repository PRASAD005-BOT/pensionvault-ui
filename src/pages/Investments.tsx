import React, { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts';
import api, { formatINR, formatDate } from '../api';
import { useAuth } from '../context';
import { FundScheme } from '../types';

const COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#a855f7', '#06b6d4'];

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

interface CorpusForm {
  schemeId: string;
  totalContributions: string | number;
  totalWithdrawals: string | number;
  investmentIncome: string | number;
  managementExpenses: string | number;
}

// FORCEFULLY DROPPED THE RENDERING MATRIX DOWN BY CHANGING THE Y TRANSLATION
const CustomXAxisTick = (props: any) => {
  const { x, y, payload } = props;
  const words = payload.value.split(' ');
  
  return (
    // y + 15 forcefully drops the starting anchor point of the entire word block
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
  const [portfolios, setPortfolios] = useState<any[]>([]);
  const [corpus, setCorpus] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [showModal, setModal] = useState<boolean>(false);
  const [showCorpusModal, setCorpusModal] = useState<boolean>(false);
  const [editPortfolio, setEditPortfolio] = useState<any | null>(null);
  const [showFinaliseModal, setFinaliseModal] = useState<any | null>(null);
  const [form, setForm] = useState<InvestmentForm>({ schemeId: '', assetClass: 'GovernmentSecurities', investmentAmount: '', allocationPercent: '', currentValue: '', yieldEarned: '' });
  const [corpusForm, setCorpusForm] = useState<CorpusForm>({ schemeId: '', totalContributions: '', totalWithdrawals: '', investmentIncome: '', managementExpenses: '' });
  const [schemes, setSchemes] = useState<FundScheme[]>([]);
  const [saving, setSaving] = useState<boolean>(false);
  const [err, setErr] = useState<string>('');

  const isInvestmentOfficer = user?.role === 'InvestmentOfficer' || user?.role === 'Admin' || user?.role === 'FundAdmin';

  const load = async () => {
    setLoading(true);
    try {
      const [p, c, s] = await Promise.all([
        api.get('/api/portfolios'),
        api.get('/api/corpus'),
        api.get('/api/schemes').catch(() => ({ data: [] }))
      ]);
      setPortfolios(p.data); setCorpus(c.data); setSchemes(s.data);
    } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); 
    
    const currentAllocation = parseFloat(String(form.allocationPercent)) || 0;
    const others = portfolios.filter(p => !editPortfolio || p.portfolioId !== editPortfolio.portfolioId);
    const othersSum = others.reduce((sum, p) => sum + (parseFloat(p.allocationPercent) || 0), 0);
    const totalAlloc = othersSum + currentAllocation;
    
    if (Math.abs(totalAlloc - 100) > 0.01) {
      setErr(`Total allocation percentage must equal 100%. Currently it is ${totalAlloc}%. Please adjust the values to make it exactly 100%.`);
      return;
    }

    setSaving(true);
    try {
      const schemeId = form.schemeId || schemes[0]?.schemeId || '00000000-0000-0000-0000-000000000000';
      const payload = {
        schemeId,
        assetClass: form.assetClass,
        investedValue: parseFloat(String(form.investmentAmount)) || 0,
        currentValue: parseFloat(String(form.currentValue)) || parseFloat(String(form.investmentAmount)) || 0,
        yieldEarned: parseFloat(String(form.yieldEarned)) || 0,
        allocationPercent: parseFloat(String(form.allocationPercent)) || 0
      };
      if (editPortfolio) {
        await api.put(`/api/portfolios/${editPortfolio.portfolioId}`, payload);
      } else {
        await api.post('/api/portfolios', payload);
      }
      setModal(false); setEditPortfolio(null);
      setForm({ schemeId: '', assetClass: 'GovernmentSecurities', investmentAmount: '', allocationPercent: '', currentValue: '', yieldEarned: '' });
      load();
    } catch (er: any) { setErr(er.response?.data?.message || 'Failed to save investment.'); }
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
      setFinaliseModal(null);
      load();
    } catch (er: any) { setErr(er.response?.data?.message || 'Failed to finalise.'); }
    finally { setSaving(false); }
  };

  const openEditPortfolio = (p: any) => {
    setEditPortfolio(p);
    setForm({
      schemeId: p.schemeId || '',
      assetClass: p.assetClass || 'GovernmentSecurities',
      investmentAmount: p.investedValue || '',
      currentValue: p.currentValue || '',
      yieldEarned: p.yieldEarned || '',
      allocationPercent: p.allocationPercent || ''
    });
    setModal(true);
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
            <button className="btn btn-primary" onClick={() => { setEditPortfolio(null); setForm({ schemeId: '', assetClass: 'GovernmentSecurities', investmentAmount: '', allocationPercent: '', currentValue: '', yieldEarned: '' }); setModal(true); }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              Add Investment
            </button>
          </div>
        )}
      </div>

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

      <div className="charts-grid" style={{ marginBottom: 24, display: 'grid', gridTemplateColumns: '1.1fr 1.3fr', gap: 24 }}>
        <div className="chart-card" style={{ margin: 0 }}>
          <div className="chart-title">Portfolio Allocation by Asset Class</div>
          <div className="chart-sub">Current market value (₹)</div>
          <ResponsiveContainer width="100%" height={220}>
            {/* INVERTED BOTTOM CHART MARGIN FROM 10 TO 20 TO GAIN LOWER CONTAINER SPACE FOR TEXT WRAP */}
            <BarChart data={chartData} margin={{ top: 4, right: 4, bottom: 20, left: 10 }}>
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
              <Tooltip formatter={(v: number) => formatINR(v)} contentStyle={{ background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: 6, fontSize: 12 }} />
              <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                {chartData.map((d, i) => <Cell key={i} fill={d.color} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Optimized Fund Corpus Card View */}
        <div className="table-card" style={{ margin: 0, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <span className="table-title" style={{ fontSize: 16, fontWeight: 600, display: 'block' }}>Fund Corpus Records</span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Overall system value balances timeline</span>
          </div>
          
          {/* Quick Metrics KPI Layout Context */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div style={{ padding: 12, borderRadius: 8, background: 'rgba(0,0,0,0.02)', borderLeft: '3px solid var(--text-muted)' }}>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Latest Opening</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', marginTop: 4, fontFamily: 'monospace' }}>
                {latestCorpus ? formatINR(latestCorpus.openingCorpus) : '₹0'}
              </div>
            </div>
            <div style={{ padding: 12, borderRadius: 8, background: 'rgba(34,197,94,0.05)', borderLeft: '3px solid var(--success)' }}>
              <div style={{ fontSize: 10, color: 'var(--success)', textTransform: 'uppercase', fontWeight: 600 }}>Latest Closing</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--success)', marginTop: 4, fontFamily: 'monospace' }}>
                {latestCorpus ? formatINR(latestCorpus.closingCorpus) : '₹0'}
              </div>
            </div>
          </div>

          <div className="table-wrap" style={{ overflowX: 'auto', width: '100%' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--card-border)' }}>
                  <th style={{ textAlign: 'left', padding: '8px 4px', fontSize: 11, color: 'var(--text-muted)' }}>Date</th>
                  <th style={{ textAlign: 'right', padding: '8px 4px', fontSize: 11, color: 'var(--text-muted)' }}>Opening</th>
                  <th style={{ textAlign: 'right', padding: '8px 4px', fontSize: 11, color: 'var(--text-muted)' }}>Closing</th>
                  <th style={{ textAlign: 'center', padding: '8px 4px', fontSize: 11, color: 'var(--text-muted)' }}>Status</th>
                  {isInvestmentOfficer && <th style={{ textAlign: 'center', padding: '8px 4px', fontSize: 11, color: 'var(--text-muted)' }}>Action</th>}
                </tr>
              </thead>
              <tbody>
                {corpus.slice(0, 8).map(c => (
                  <tr key={c.corpusId} style={{ borderBottom: '1px solid var(--card-border)' }}>
                    <td style={{ padding: '12px 4px', fontSize: 13, whiteSpace: 'nowrap', fontWeight: 500 }}>{formatDate(c.recordDate)}</td>
                    <td style={{ textAlign: 'right', padding: '12px 4px', fontSize: 13, fontFamily: 'monospace', color: 'var(--text-secondary)' }}>{formatINR(c.openingCorpus)}</td>
                    <td style={{ textAlign: 'right', padding: '12px 4px', fontSize: 13, fontFamily: 'monospace', fontWeight: 600, color: 'var(--success)' }}>{formatINR(c.closingCorpus)}</td>
                    <td style={{ textAlign: 'center', padding: '12px 4px' }}><span className={`badge ${c.isFinalised ? 'badge-green' : 'badge-amber'}`}>{c.isFinalised ? 'Finalised' : 'Draft'}</span></td>
                    {isInvestmentOfficer && (
                      <td style={{ textAlign: 'center', padding: '12px 4px' }}>
                        {!c.isFinalised && (
                          <button className="btn btn-sm btn-success" onClick={() => setFinaliseModal(c)}>Finalise</button>
                        )}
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
        <div className="table-header"><span className="table-title">Individual Investments</span></div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Asset Class</th><th>Scheme</th>
                <th style={{ textAlign: 'right' }}>Invested (₹)</th>
                <th style={{ textAlign: 'right' }}>Current (₹)</th>
                <th style={{ textAlign: 'right' }}>Yield (₹)</th>
                <th>Allocation %</th>
                {isInvestmentOfficer && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {portfolios.length === 0
                ? <tr><td colSpan={7} style={{ textAlign: 'center', padding: 30, color: 'var(--text-muted)' }}>No investments recorded</td></tr>
                : portfolios.map(p => (
                  <tr key={p.portfolioId}>
                    <td><span className="badge badge-blue">{toLabel(p.assetClass)}</span></td>
                    <td>{p.schemeName || '—'}</td>
                    <td style={{ textAlign: 'right' }} className="amount">{formatINR(p.investedValue)}</td>
                    <td style={{ textAlign: 'right' }} className="amount amount-positive">{formatINR(p.currentValue)}</td>
                    <td className="amount" style={{ textAlign: 'right', color: (p.yieldEarned || 0) >= 0 ? 'var(--success)' : 'var(--danger)' } as React.CSSProperties}>{formatINR(p.yieldEarned || 0)}</td>
                    <td>{p.allocationPercent?.toFixed(1) || 0}%</td>
                    {isInvestmentOfficer && (
                      <td><button className="btn btn-sm btn-outline" onClick={() => openEditPortfolio(p)}>Edit</button></td>
                    )}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Portfolio Modal */}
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
      )}

      {/* Add Corpus Modal */}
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
      )}

      {/* Finalise Corpus Modal */}
      {showFinaliseModal && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setFinaliseModal(null)}>
          <div className="modal" style={{ maxWidth: 420 }}>
            <div className="modal-head">
              <span className="modal-title">Finalise Corpus Record</span>
              <button className="icon-btn" onClick={() => setFinaliseModal(null)}><CloseIcon /></button>
            </div>
            <div className="modal-body">
              <p style={{ margin: '10px 0', fontSize: 15, color: 'var(--text-secondary)' }}>
                Finalise corpus record dated <strong>{formatDate(showFinaliseModal.recordDate)}</strong>?
                This will lock the record and cannot be undone.
              </p>
            </div>
            <div className="modal-foot">
              <button className="btn btn-outline" onClick={() => setFinaliseModal(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={saving} onClick={() => handleFinalise(showFinaliseModal.corpusId)}>
                {saving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : 'Yes, Finalise'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}