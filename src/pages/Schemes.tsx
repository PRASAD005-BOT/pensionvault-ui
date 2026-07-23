import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import api, { formatINR, formatDate } from '../api';
import { useAuth } from '../context';
import { FundScheme } from '../types';

const CloseIcon = (): JSX.Element => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
  </svg>
);

interface SchemeForm {
  schemeName: string;
  schemeCode: string;
  employeeContributionRate: string | number;
  employerContributionRate: string | number;
  interestRatePA: string | number;
  vestingSchedule: string;
  schemeType: number | string;
  description: string;
}

const emptyForm: SchemeForm = {
  schemeName: '', schemeCode: '', employeeContributionRate: '',
  employerContributionRate: '', interestRatePA: '', vestingSchedule: '',
  schemeType: 0, description: '',
};

export default function Schemes(): JSX.Element {
  const { user }     = useAuth();
  const [schemes, setSchemes]     = useState<FundScheme[]>([]);
  const [loading, setLoading]     = useState(true);
  const [showModal, setModal]     = useState(false);
  const [editTarget, setEditTarget] = useState<FundScheme | null>(null);
  const [form, setForm]           = useState<SchemeForm>(emptyForm);
  const [saving, setSaving]       = useState(false);
  const [err, setErr]             = useState('');

  const isAdmin = user?.role === 'Admin' || user?.role === 'FundAdmin';

  const load = () => {
    setLoading(true);
    api.get('/api/schemes').then(r => setSchemes(r.data)).catch(() => {}).finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setSaving(true);
    try {
      const payload = {
        schemeName: form.schemeName,
        schemeType: parseInt(String(form.schemeType)),
        employeeContributionRate: parseFloat(String(form.employeeContributionRate)) || 0,
        employerContributionRate: parseFloat(String(form.employerContributionRate)) || 0,
        interestRatePA: parseFloat(String(form.interestRatePA)) || 0,
        vestingSchedule: form.vestingSchedule,
        description: form.description,
      };
      if (editTarget) {
        await api.put(`/api/schemes/${editTarget.schemeId}`, payload);
      } else {
        await api.post('/api/schemes', payload);
      }
      setModal(false); setEditTarget(null); setForm(emptyForm); load();
    } catch (er: any) { setErr(er.response?.data?.message || 'Failed to save scheme.'); }
    finally { setSaving(false); }
  };

  const openEdit = (s: FundScheme) => {
    setEditTarget(s);
    setForm({
      schemeName: s.schemeName || '',
      schemeCode: s.schemeCode || '',
      employeeContributionRate: s.employeeContributionRate ?? '',
      employerContributionRate: s.employerContributionRate ?? '',
      interestRatePA: s.interestRatePA ?? '',
      vestingSchedule: formatVestingSchedule(s.vestingSchedule, false) || '',
      schemeType: s.schemeType ?? 0,
      description: s.description || '',
    });
    setModal(true);
  };

  const schemeTypeNames: Record<number | string, string> = { 0: 'EPF', 1: 'Gratuity', 2: 'NPS', 3: 'Pension' };
  const typeColors: Record<string, string>               = { EPF: 'blue', Gratuity: 'green', NPS: 'purple', Pension: 'amber', 0: 'blue', 1: 'green', 2: 'purple', 3: 'amber' };

  const formatVestingSchedule = (schedule: string | null | undefined, fallbackToImmediate = true): string => {
    if (!schedule) return fallbackToImmediate ? 'Immediate' : '';
    try {
      const parsed = JSON.parse(schedule);
      if (parsed && typeof parsed === 'object') {
        const years = parsed.years ?? parsed.Years ?? 0;
        const percent = parsed.percent ?? parsed.Percent ?? 100;
        return `${percent}% after ${years} year${years !== 1 ? 's' : ''}`;
      }
    } catch {}
    return schedule;
  };

  return (
    <div className="page-body">
      <div className="page-header">
        <div className="page-header-left">
          <div className="page-title">Fund Schemes</div>
          <div className="page-desc">Configured pension and provident fund schemes</div>
        </div>
        {isAdmin && (
          <button className="btn btn-primary" onClick={() => { setEditTarget(null); setForm(emptyForm); setModal(true); }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Add Scheme
          </button>
        )}
      </div>

      {loading ? <div style={{ padding: 60 }}><div className="spinner" /></div> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 16 }}>
          {schemes.length === 0 ? (
            <div className="empty-state" style={{ gridColumn: '1/-1' }}>
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>
              <p>No schemes created yet.</p>
            </div>
          ) : schemes.map(s => {
            const typeName = schemeTypeNames[s.schemeType] || String(s.schemeType);
            const color    = typeColors[typeName] || typeColors[String(s.schemeType)] || 'blue';
            return (
              <div key={s.schemeId} className="stat-card" style={{ gap: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <span className={`badge badge-${color}`}>{typeName}</span>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{s.schemeCode}</span>
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>{s.schemeName}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>{s.description || 'No description.'}</div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12, color: 'var(--text-secondary)', paddingTop: 8, borderTop: '1px solid var(--card-border)' }}>
                  <div><span style={{ color: 'var(--text-muted)' }}>Employee Rate:</span> <strong>{s.employeeContributionRate ?? 0}%</strong></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>Employer Rate:</span> <strong>{s.employerContributionRate ?? 0}%</strong></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>Interest PA:</span>    <strong>{s.interestRatePA ?? 0}%</strong></div>
                  <div><span style={{ color: 'var(--text-muted)' }}>Vesting:</span>         <strong>{formatVestingSchedule(s.vestingSchedule)}</strong></div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className={`badge ${s.status === 'Active' || s.status === 0 ? 'badge-green' : 'badge-gray'}`}>
                    {s.status === 'Active' || s.status === 0 ? 'Active' : 'Inactive'}
                  </span>
                  {isAdmin && <button className="btn btn-sm btn-outline" onClick={() => openEdit(s)}>Edit</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Scheme Modal */}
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
              maxWidth: '560px', 
              maxHeight: '90vh',
              display: 'flex', 
              flexDirection: 'column',
              backgroundColor: 'var(--card-bg)',
              border: '1px solid var(--card-border)',
              borderRadius: '16px',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
              overflow: 'hidden',
              position: 'relative'
            }}
          >
            <div 
              className="modal-head"
              style={{
                padding: '24px 28px 16px 28px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}
            >
              <span className="modal-title" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)' }}>
                {editTarget ? 'Edit Fund Scheme' : 'Add Fund Scheme'}
              </span>
              <button 
                className="icon-btn" 
                onClick={() => setModal(false)}
                style={{
                  border: '1px solid var(--card-border)',
                  background: 'var(--card-bg)',
                  borderRadius: '8px',
                  padding: '6px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-muted)'
                }}
              >
                <CloseIcon />
              </button>
            </div>

            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
              <div 
                className="modal-body" 
                style={{ 
                  padding: '0 28px 20px 28px',
                  overflowY: 'auto',
                  flex: 1 
                }}
              >
                {err && <div className="login-error" style={{ marginBottom: 16 }}>{err}</div>}
                
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
                  <div className="form-group">
                    <label className="form-label">Scheme Name *</label>
                    <input className="form-input" value={form.schemeName} onChange={e => setForm({ ...form, schemeName: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Scheme Type *</label>
                    <select className="form-input" value={String(form.schemeType)} onChange={e => setForm({ ...form, schemeType: e.target.value })}>
                      <option value="0">EPF</option>
                      <option value="1">Gratuity</option>
                      <option value="2">NPS</option>
                      <option value="3">Pension</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
                  <div className="form-group">
                    <label className="form-label">Employee Contribution Rate (%) *</label>
                    <input className="form-input" type="number" min="0" max="100" step="0.01" value={String(form.employeeContributionRate)} onChange={e => setForm({ ...form, employeeContributionRate: e.target.value })} required />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Employer Contribution Rate (%) *</label>
                    <input className="form-input" type="number" min="0" max="100" step="0.01" value={String(form.employerContributionRate)} onChange={e => setForm({ ...form, employerContributionRate: e.target.value })} required />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
                  <div className="form-group">
                    <label className="form-label">Interest Rate PA (%)</label>
                    <input className="form-input" type="number" min="0" step="0.01" value={String(form.interestRatePA)} onChange={e => setForm({ ...form, interestRatePA: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Vesting Schedule</label>
                    <input className="form-input" placeholder="e.g. 5 Years" value={form.vestingSchedule} onChange={e => setForm({ ...form, vestingSchedule: e.target.value })} />
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: 16 }}>
                  <label className="form-label">Description</label>
                  <input className="form-input" placeholder="Brief description" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
                </div>
              </div>

              <div 
                className="modal-foot"
                style={{
                  padding: '16px 28px 24px 28px',
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: '12px'
                }}
              >
                <button type="button" className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : editTarget ? 'Save Changes' : 'Create Scheme'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}