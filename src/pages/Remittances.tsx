import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import api, { formatINR, formatDate } from '../api';
import { useAuth } from '../context';
import { ContributionRemittance, Member, MemberContribution, ShortfallRequest } from '../types';

const CloseIcon = (): JSX.Element => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
  </svg>
);

interface RemittanceForm {
  memberId: string;
  payrollPeriod: string;
  employeeContribution: string;
  employerContribution: string;
  pensionAmount: string;
}

interface ReconciliationReport {
  remittancePeriod: string;
  status: string;
  reconciledCount: number;
  expectedCount: number;
  totalReconciledAmount: number;
  totalExpectedAmount: number;
}

interface DefaulterSummary {
  missingPeriods?: number;
  estimatedShortfall?: number;
  lastRemittancePeriod?: string;
  [key: string]: any;
}

// DYNAMIC PERIOD FORMATTER HELPER
const formatPeriod = (periodStr: string): string => {
  if (!periodStr) return '—';

  const cleanStr = periodStr.trim();
  const quarterMatch = cleanStr.match(/^(\d{4})[- ]?[qQ]([1-4])$/);
  
  if (quarterMatch) {
    const year = parseInt(quarterMatch[1]);
    const quarter = parseInt(quarterMatch[2]);
    const options: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short', year: 'numeric' };
    if (quarter === 1) {
      return `${new Date(year, 0, 1).toLocaleDateString('en-IN', options)} - ${new Date(year, 2, 31).toLocaleDateString('en-IN', options)}`;
    } else if (quarter === 2) {
      return `${new Date(year, 3, 1).toLocaleDateString('en-IN', options)} - ${new Date(year, 5, 30).toLocaleDateString('en-IN', options)}`;
    } else if (quarter === 3) {
      return `${new Date(year, 6, 1).toLocaleDateString('en-IN', options)} - ${new Date(year, 8, 30).toLocaleDateString('en-IN', options)}`;
    } else {
      return `${new Date(year, 9, 1).toLocaleDateString('en-IN', options)} - ${new Date(year, 11, 31).toLocaleDateString('en-IN', options)}`;
    }
  }

  // Range format produced by the quarterly picker: "YYYY-MM~YYYY-MM"
  const rangeMatch = cleanStr.match(/^(\d{4})-(\d{2})~(\d{4})-(\d{2})$/);
  if (rangeMatch) {
    const opt: Intl.DateTimeFormatOptions = { month: 'short', year: 'numeric' };
    const start = new Date(parseInt(rangeMatch[1]), parseInt(rangeMatch[2]) - 1, 1);
    const end = new Date(parseInt(rangeMatch[3]), parseInt(rangeMatch[4]) - 1, 1);
    return `${start.toLocaleDateString('en-IN', opt)} - ${end.toLocaleDateString('en-IN', opt)}`;
  }

  const monthMatch = cleanStr.match(/^(\d{4})-(\d{2})/);
  if (monthMatch) {
    return `${monthMatch[1]}-${monthMatch[2]}`;
  }

  return cleanStr;
};

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

// Expand a stored period string into the individual YYYY-MM months it covers.
// Handles monthly ("YYYY-MM"), the quarterly range from the picker ("YYYY-MM~YYYY-MM"),
// and the legacy quarter marker ("YYYY-Qn"). Returns [] for an unrecognised value.
const expandPeriodToMonths = (period: string): string[] => {
  if (!period) return [];
  const p = period.trim();

  const range = p.match(/^(\d{4})-(\d{2})~(\d{4})-(\d{2})$/);
  if (range) {
    const out: string[] = [];
    let y = parseInt(range[1], 10), m = parseInt(range[2], 10);
    const ey = parseInt(range[3], 10), em = parseInt(range[4], 10);
    while (y < ey || (y === ey && m <= em)) {
      out.push(`${y}-${String(m).padStart(2, '0')}`);
      m++; if (m > 12) { m = 1; y++; }
    }
    return out;
  }

  const quarter = p.match(/^(\d{4})[- ]?[qQ]([1-4])$/);
  if (quarter) {
    const y = parseInt(quarter[1], 10);
    const start = (parseInt(quarter[2], 10) - 1) * 3 + 1;
    const out: string[] = [];
    for (let i = 0; i < 3; i++) {
      let mm = start + i, yy = y;
      if (mm > 12) { mm -= 12; yy++; }
      out.push(`${yy}-${String(mm).padStart(2, '0')}`);
    }
    return out;
  }

  const month = p.match(/^(\d{4})-(\d{2})/);
  if (month) return [`${month[1]}-${month[2]}`];

  return [];
};

// Given a year and 0-indexed start month, build the quarter (start + next 2 months).
const buildQuarter = (year: number, startMonth: number): { value: string; label: string } => {
  const start = new Date(year, startMonth, 1);
  const end = new Date(year, startMonth + 2, 1); // rolls into next year automatically
  const fmt = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const label = `${MONTH_NAMES[start.getMonth()]} ${start.getFullYear()} – ${MONTH_NAMES[end.getMonth()]} ${end.getFullYear()}`;
  return { value: `${fmt(start)}~${fmt(end)}`, label };
};

export default function Remittances(): JSX.Element {
  const { user } = useAuth();
  const [remits, setRemits] = useState<ContributionRemittance[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [err, setErr] = useState<string>('');
  const [showModal, setModal] = useState<boolean>(false);
  const [members, setMembers] = useState<Member[]>([]);
  
  const [isQuarterlyMode, setIsQuarterlyMode] = useState<boolean>(false);
  const [quarterYear, setQuarterYear] = useState<number>(2026);
  const [quarterStartMonth, setQuarterStartMonth] = useState<number>(0); // 0 = January

  const [form, setForm] = useState<RemittanceForm>({
    memberId: '',
    payrollPeriod: '2026-07',
    employeeContribution: '',
    employerContribution: '',
    pensionAmount: '',
  });
  
  const [saving, setSaving] = useState<boolean>(false);
  // Months already covered by an existing remittance for the selected member —
  // used to block overlapping period submissions before the request is sent.
  const [coveredMonths, setCoveredMonths] = useState<string[]>([]);
  const [view, setView] = useState<string>('All');
  const [showReport, setShowReport] = useState<ReconciliationReport | null>(null);
  const [showDefaulterSummary, setShowDefaulterSummary] = useState<ContributionRemittance | null>(null);
  const [defaulterSummaryData, setDefaulterSummaryData] = useState<DefaulterSummary | null>(null);
  const [defaulterSummaryLoading, setDefaulterSummaryLoading] = useState<boolean>(false);

  // Member filter
  const [memberFilter, setMemberFilter] = useState<string>('');
  const [memberRemittances, setMemberRemittances] = useState<any[]>([]);
  const [memberRemitLoading, setMemberRemitLoading] = useState<boolean>(false);
  const [showMemberRemit, setShowMemberRemit] = useState<boolean>(false);

  // Shortfall requests
  const [showShortfalls, setShowShortfalls] = useState<boolean>(false);
  const [shortfallRequests, setShortfallRequests] = useState<ShortfallRequest[]>([]);
  const [shortfallLoading, setShortfallLoading] = useState<boolean>(false);
  const [resolveTarget, setResolveTarget] = useState<ShortfallRequest | null>(null);
  const [resolveForm, setResolveForm] = useState({ newEmployeeAmount: '', newEmployerAmount: '', newPensionAmount: '', resolutionNote: '' });
  const [resolveSaving, setResolveSaving] = useState<boolean>(false);
  const [resolveErr, setResolveErr] = useState<string>('');
  const [rejectTarget, setRejectTarget] = useState<ShortfallRequest | null>(null);
  const [rejectNote, setRejectNote] = useState<string>('');
  const [rejectSaving, setRejectSaving] = useState<boolean>(false);
  const [rejectErr, setRejectErr] = useState<string>('');

  const isAdmin = user?.role === 'Admin' || user?.role === 'FundAdmin';
  const canManageShortfalls = isAdmin || user?.role === 'Employer';

  const load = async (v = view) => {
    setLoading(true);
    try {
      let ep = '/api/remittances';
      if (v === 'Defaulters') ep = '/api/remittances/defaulters';
      if (v === 'Overdue') ep = '/api/remittances/overdue';
      
      const calls: Promise<any>[] = [api.get(ep)];
      const hasMemberAccess = user?.role === 'Admin' || user?.role === 'FundAdmin' || user?.role === 'Employer';
      if (hasMemberAccess) {
        calls.push(api.get('/api/members'));
      }
      
      const results = await Promise.all(calls);
      setRemits(results[0].data);
      if (hasMemberAccess && results[1]) {
        setMembers(results[1].data);
      }
    } finally { setLoading(false); }
  };
  useEffect(() => { load(view); }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  // Selected member + their joining month (YYYY-MM) drive the pre-joining guard.
  const selectedMember = members.find(m => m.memberId === form.memberId);
  const joiningMonth = selectedMember?.joiningDate ? String(selectedMember.joiningDate).slice(0, 7) : undefined;

  // Fetch the months already covered for the chosen member whenever it changes.
  useEffect(() => {
    if (!form.memberId) { setCoveredMonths([]); return; }
    let active = true;
    api.get(`/api/remittances/member/${form.memberId}/covered-periods`)
      .then(res => { if (active) setCoveredMonths(Array.isArray(res.data) ? res.data : []); })
      .catch(() => { if (active) setCoveredMonths([]); });
    return () => { active = false; };
  }, [form.memberId]);

  const reconcile = async (id: string) => {
    try { await api.post(`/api/remittances/${id}/reconcile`); load(); } catch {}
  };

  const viewReport = async (id: string) => {
    try {
      const res = await api.get(`/api/remittances/${id}/reconciliation-report`);
      setShowReport(res.data);
    } catch {}
  };

  const fetchMemberRemittances = async () => {
    if (!memberFilter.trim()) return;
    setMemberRemitLoading(true);
    setShowMemberRemit(true);
    try {
      const res = await api.get(`/api/remittances/member/${memberFilter.trim()}`);
      setMemberRemittances(Array.isArray(res.data) ? res.data : []);
    } catch { setMemberRemittances([]); }
    setMemberRemitLoading(false);
  };

  const loadShortfallRequests = async () => {
    setShowShortfalls(true);
    setShortfallLoading(true);
    try {
      const res = await api.get('/api/shortfall-requests');
      setShortfallRequests(Array.isArray(res.data) ? res.data : []);
    } catch { setShortfallRequests([]); }
    setShortfallLoading(false);
  };

  const openResolve = (s: ShortfallRequest) => {
    setResolveTarget(s);
    setResolveForm({
      newEmployeeAmount: String(s.employeeAmount),
      newEmployerAmount: String(s.employerAmount),
      newPensionAmount: String(s.pensionAmount),
      resolutionNote: ''
    });
    setResolveErr('');
  };

  const handleResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolveTarget) return;
    setResolveSaving(true);
    setResolveErr('');
    try {
      await api.put(`/api/shortfall-requests/${resolveTarget.shortfallRequestId}/resolve`, {
        newEmployeeAmount: parseFloat(resolveForm.newEmployeeAmount) || 0,
        newEmployerAmount: parseFloat(resolveForm.newEmployerAmount) || 0,
        newPensionAmount: parseFloat(resolveForm.newPensionAmount) || 0,
        resolutionNote: resolveForm.resolutionNote.trim()
      });
      setResolveTarget(null);
      loadShortfallRequests();
    } catch (err: any) {
      setResolveErr(err.response?.data?.error || err.response?.data?.message || 'Failed to resolve shortfall.');
    } finally {
      setResolveSaving(false);
    }
  };

  const openReject = (s: ShortfallRequest) => {
    setRejectTarget(s);
    setRejectNote('');
    setRejectErr('');
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setRejectSaving(true);
    setRejectErr('');
    try {
      await api.put(`/api/shortfall-requests/${rejectTarget.shortfallRequestId}/reject`, {
        rejectionNote: rejectNote.trim()
      });
      setRejectTarget(null);
      loadShortfallRequests();
    } catch (err: any) {
      setRejectErr(err.response?.data?.error || err.response?.data?.message || 'Failed to reject shortfall.');
    } finally {
      setRejectSaving(false);
    }
  };

  const viewDefaulterSummary = async (emp: ContributionRemittance) => {
    setShowDefaulterSummary(emp);
    setDefaulterSummaryLoading(true);
    setDefaulterSummaryData(null);
    try {
      const res = await api.get(`/api/remittances/employer/${emp.employerId}/defaulter-summary`);
      setDefaulterSummaryData(res.data);
    } catch { setDefaulterSummaryData(null); }
    setDefaulterSummaryLoading(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return; // guard against duplicate (double-click) submissions
    setErr('');

    // ---- Period validation (runs before the request is sent) ----
    const requestedMonths = expandPeriodToMonths(form.payrollPeriod);
    if (requestedMonths.length === 0) {
      setErr('Please select a valid payroll period.');
      return;
    }
    // 1. Pre-joining: no requested month may precede the member's joining month.
    if (joiningMonth) {
      const beforeJoining = requestedMonths.filter(m => m < joiningMonth);
      if (beforeJoining.length > 0) {
        setErr(`Cannot submit a remittance before the member's joining month (${joiningMonth}). Conflicting month(s): ${beforeJoining.join(', ')}.`);
        return;
      }
    }
    // 2. Overlap: no requested month may already be covered for this member.
    const overlap = requestedMonths.filter(m => coveredMonths.includes(m));
    if (overlap.length > 0) {
      setErr(`A remittance already exists for this member covering: ${overlap.join(', ')}. Overlapping periods are not allowed.`);
      return;
    }

    const employeeAmt = parseFloat(form.employeeContribution) || 0;
    const employerAmt = parseFloat(form.employerContribution) || 0;
    const pensionAmt  = parseFloat(form.pensionAmount) || 0;

    if (employeeAmt < 1000) {
      setErr('Employee Contribution must be greater than or equal to ₹1,000.');
      return;
    }
    if (employerAmt < 1000) {
      setErr('Employer Contribution must be greater than or equal to ₹1,000.');
      return;
    }

    setSaving(true);
    try {
      const employerId = selectedMember?.employerId || user?.organisationId || '00000000-0000-0000-0000-000000000000';

      await api.post('/api/remittances', {
        employerId,
        remittancePeriod: form.payrollPeriod,
        totalEmployeeShare: employeeAmt,
        totalEmployerShare: employerAmt,
        totalPensionAmount: pensionAmt,
        coverageCount: 1,
        memberContributions: [{
          memberId: form.memberId,
          employeeAmount: employeeAmt,
          employerAmount: employerAmt,
          pensionAmount:  pensionAmt,
        }]
      });
      setModal(false);
      setForm({ memberId: '', payrollPeriod: '2026-07', employeeContribution: '', employerContribution: '', pensionAmount: '' });
      setIsQuarterlyMode(false);
      load();
    } catch (er: any) { setErr(er.response?.data?.message || 'Failed to submit remittance.'); }
    finally { setSaving(false); }
  };

  const totals = remits.reduce((acc, r) => ({
    emp: acc.emp + (r.totalEmployeeShare || 0),
    emr: acc.emr + (r.totalEmployerShare || 0),
    pen: acc.pen + (r.totalPensionAmount || 0),
    ttl: acc.ttl + (r.totalAmount || 0),
  }), { emp: 0, emr: 0, pen: 0, ttl: 0 });

  const StatusBadge = ({ s }: { s: string | number }): JSX.Element => {
    const str = typeof s === 'number' ? ['Received', 'Reconciled', 'Shortfall', 'Default'][s] : s;
    const map: Record<string, string> = { Received: 'badge-amber', Reconciled: 'badge-green', Shortfall: 'badge-red', Default: 'badge-red' };
    return <span className={`badge ${map[str] || 'badge-gray'}`}>{str}</span>;
  };

  return (
    <div className="page-body">
      <div className="page-header">
        <div className="page-header-left">
          <div className="page-title">Remittances</div>
          <div className="page-desc">Payroll contributions and reconciliation</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {canManageShortfalls && (
            <button
              onClick={loadShortfallRequests}
              style={{
                backgroundColor: '#dc2626',
                color: '#ffffff',
                padding: '10px 16px',
                borderRadius: 10,
                border: 'none',
                boxShadow: '0 8px 20px rgba(220,38,38,0.12)',
                fontWeight: 600,
                cursor: 'pointer'
              }}
              title="View shortfall requests"
            >
              Shortfall Requests
            </button>
          )}
          <button className="btn btn-outline" onClick={() => setShowMemberRemit(true)}>
            Member Lookup
          </button>
          <button className="btn btn-primary" onClick={() => setModal(true)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Submit Remittance
          </button>
        </div>
      </div>

      {/* Summary cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 16, marginBottom: 24 }}>
        {[
          { label: 'Total Employee Contribution (EPF)', value: formatINR(totals.emp) },
          { label: 'Total Employer Contribution (EPF)', value: formatINR(totals.emr) },
          { label: 'Total Pension (EPS)', value: formatINR(totals.pen), accent: true },
          { label: 'Total Corpus', value: formatINR(totals.ttl) },
        ].map(c => (
          <div key={c.label} className="stat-card">
            <div className="stat-label">{c.label}</div>
            <div className="stat-value" style={{ fontSize: 20, marginTop: 8, color: c.accent ? 'var(--primary)' : undefined }}>{c.value}</div>
          </div>
        ))}
      </div>

      {/* Filter Tabs */}
      {user?.role !== 'Employer' && (
        <div style={{ display: 'flex', gap: 4, marginBottom: 16 }}>
          {['All', 'Overdue', 'Defaulters'].map(s => (
            <button key={s} onClick={() => setView(s)} className="btn btn-sm"
              style={{ background: view === s ? 'var(--accent)' : 'var(--card-bg)', color: view === s ? '#fff' : 'var(--text-secondary)', border: '1px solid', borderColor: view === s ? 'var(--accent)' : 'var(--card-border)' }}>
              {s}
            </button>
          ))}
        </div>
      )}

      <div className="table-card">
        <div className="table-header"><span className="table-title">{view} Remittances</span></div>
        {loading ? <div style={{ padding: 40 }}><div className="spinner" /></div> : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Employer</th><th>Period</th>
                  <th style={{ textAlign: 'right' }}>Employee EPF (₹)</th>
                  <th style={{ textAlign: 'right' }}>Employer EPF (₹)</th>
                  <th style={{ textAlign: 'right' }}>Pension EPS (₹)</th>
                  <th style={{ textAlign: 'right' }}>Total (₹)</th>
                  <th>Date</th><th>Status</th><th>Action</th>
                </tr>
              </thead>
              <tbody>
                {remits.length === 0
                  ? <tr><td colSpan={9} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>No remittances found</td></tr>
                  : remits.map(r => (
                    <tr key={r.remittanceId}>
                      <td className="bold">{r.employerName}</td>
                      <td>{formatPeriod(r.remittancePeriod)}</td>
                      <td style={{ textAlign: 'right' }} className="amount">{formatINR(r.totalEmployeeShare)}</td>
                      <td style={{ textAlign: 'right' }} className="amount">{formatINR(r.totalEmployerShare)}</td>
                      <td className="amount" style={{ textAlign: 'right', color: 'var(--primary)', fontWeight: 600 } as React.CSSProperties}>{formatINR(r.totalPensionAmount || 0)}</td>
                      <td style={{ textAlign: 'right' }} className="amount amount-positive">{formatINR(r.totalAmount)}</td>
                      <td>{formatDate(r.remittanceDate)}</td>
                      <td><StatusBadge s={r.status} /></td>
                      <td>
                        <div style={{ display: 'flex', gap: 4 }}>
                          {(r.status === 'Received' || r.status === 0 || r.status === 'Pending') &&
                            isAdmin && <button className="btn btn-sm btn-success" onClick={() => reconcile(r.remittanceId)}>Reconcile</button>}
                          {(r.status === 'Reconciled' || r.status === 1) &&
                            <button className="btn btn-sm btn-outline" onClick={() => viewReport(r.remittanceId)}>Report</button>}
                          {view === 'Defaulters' && r.employerId &&
                            <button className="btn btn-sm btn-outline" style={{ fontSize: 11 }} onClick={() => viewDefaulterSummary(r)}>Summary</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Submit Remittance Modal ─────────────────────────────────────────────── */}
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
              <span className="modal-title" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)' }}>Submit Remittance</span>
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
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
              <div 
                className="modal-body"
                style={{
                  padding: '0 28px 20px 28px',
                  overflowY: 'auto',
                  flex: 1
                }}
              >
                {err && <div className="login-error" style={{ marginBottom: 16 }}>{err}</div>}

                <div className="form-group" style={{ marginBottom: 16 }}>
                  <label className="form-label">Member *</label>
                  <select className="form-input" value={form.memberId} onChange={e => setForm({ ...form, memberId: e.target.value })} required>
                    <option value="">Select member</option>
                    {/* Only Active members may receive remittances — retired/resigned/other statuses are excluded. */}
                    {members
                      .filter(m => String(m.status ?? '').toLowerCase() === 'active')
                      .map(m => <option key={m.memberId} value={m.memberId}>{m.name}</option>)}
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 16 }}>
                  <label className="form-label">Period Type *</label>
                  <div style={{ display: 'flex', gap: 12, marginTop: 4 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 13 }}>
                      <input type="radio" name="periodType" checked={!isQuarterlyMode} onChange={() => { setIsQuarterlyMode(false); setForm({ ...form, payrollPeriod: '2026-07' }); }} />
                      Monthly
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 13 }}>
                      <input type="radio" name="periodType" checked={isQuarterlyMode} onChange={() => { setIsQuarterlyMode(true); setForm({ ...form, payrollPeriod: buildQuarter(quarterYear, quarterStartMonth).value }); }} />
                      Quarterly
                    </label>
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: 16 }}>
                  <label className="form-label">Payroll Period *</label>
                  {!isQuarterlyMode ? (
                    <input
                      type="month"
                      className="form-input"
                      value={form.payrollPeriod}
                      onChange={e => setForm({ ...form, payrollPeriod: e.target.value })}
                      required
                      min={joiningMonth}
                      style={{ cursor: 'pointer' }}
                    />
                  ) : (
                    <>
                      <input
                        type="month"
                        className="form-input"
                        value={`${quarterYear}-${String(quarterStartMonth + 1).padStart(2, '0')}`}
                        onChange={e => {
                          if (!e.target.value) return;
                          const [y, m] = e.target.value.split('-').map(Number);
                          setQuarterYear(y);
                          setQuarterStartMonth(m - 1);
                          setForm({ ...form, payrollPeriod: buildQuarter(y, m - 1).value });
                        }}
                        required
                        min={joiningMonth}
                        style={{ cursor: 'pointer' }}
                      />
                      <div style={{ marginTop: 8, fontSize: 13, color: 'var(--text-secondary)' }}>
                        Quarter:&nbsp;
                        <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                          {buildQuarter(quarterYear, quarterStartMonth).label}
                        </span>
                      </div>
                    </>
                  )}
                </div>

                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.8, margin: '16px 0 8px' }}>
                  EPF Contributions
                </div>
                <div className="form-grid">
                  <div className="form-group" style={{ marginBottom: 16 }}>
                    <label className="form-label">Employee Contribution (₹) *</label>
                    <input
                      className="form-input"
                      type="text"
                      inputMode="decimal"
                      placeholder="1000.00"
                      value={form.employeeContribution}
                      onChange={e => setForm({ ...form, employeeContribution: e.target.value.replace(/[^0-9.]/g, '') })}
                      required
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 16 }}>
                    <label className="form-label">Employer Contribution (₹) *</label>
                    <input
                      className="form-input"
                      type="text"
                      inputMode="decimal"
                      placeholder="1000.00"
                      value={form.employerContribution}
                      onChange={e => setForm({ ...form, employerContribution: e.target.value.replace(/[^0-9.]/g, '') })}
                      required
                    />
                  </div>
                </div>

                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: 0.8, margin: '16px 0 8px' }}>
                  🏦 EPS — Employee Pension Scheme
                </div>
                <div className="form-group" style={{ marginBottom: 16 }}>
                  <label className="form-label">Pension Amount (₹) *
                    <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--text-muted)', fontWeight: 400 }}>
                      (8.33% of basic wage, reference: ₹1,250/month)
                    </span>
                  </label>
                  <input
                    className="form-input"
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={form.pensionAmount}
                    onChange={e => setForm({ ...form, pensionAmount: e.target.value.replace(/[^0-9.]/g, '') })}
                    required
                    style={{ border: '1.5px solid rgba(99,102,241,0.5)' }}
                  />
                </div>

                {(form.employeeContribution || form.employerContribution || form.pensionAmount) && (
                  <div style={{ marginTop: 12, padding: 14, background: 'rgba(99,102,241,0.07)', border: '1px solid rgba(99,102,241,0.2)', borderRadius: 10, fontSize: 13 }}>
                    <div style={{ fontWeight: 700, marginBottom: 10, color: 'var(--primary)', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6 }}>Remittance Preview</div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <div><span style={{ color: 'var(--text-muted)' }}>Employee EPF:</span> <strong>{formatINR(parseFloat(form.employeeContribution) || 0)}</strong></div>
                      <div><span style={{ color: 'var(--text-muted)' }}>Employer EPF:</span> <strong>{formatINR(parseFloat(form.employerContribution) || 0)}</strong></div>
                      <div><span style={{ color: 'var(--primary)' }}>Pension (EPS):</span> <strong style={{ color: 'var(--primary)' }}>{formatINR(parseFloat(form.pensionAmount) || 0)}</strong></div>
                      <div><span style={{ color: 'var(--text-muted)' }}>EPF Total:</span> <strong>{formatINR((parseFloat(form.employeeContribution) || 0) + (parseFloat(form.employerContribution) || 0))}</strong></div>
                    </div>
                  </div>
                )}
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
                  {saving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : 'Submit'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Reconciliation Report Modal */}
      {showReport && createPortal(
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
          onClick={e => e.target === e.currentTarget && setShowReport(null)}
        >
          <div 
            className="modal"
            style={{
              width: '100%',
              maxWidth: '560px',
              backgroundColor: 'var(--card-bg)',
              border: '1px solid var(--card-border)',
              borderRadius: '16px',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
              overflow: 'hidden'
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
              <span className="modal-title" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)' }}>Reconciliation Report</span>
              <button 
                className="icon-btn" 
                onClick={() => setShowReport(null)}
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
            <div className="modal-body" style={{ padding: '0 28px 20px 28px' }}>
              <div style={{ background: 'var(--input-bg)', border: '1px solid var(--card-border)', color: 'var(--text-primary)', padding: 16, borderRadius: 'var(--radius-md)' }}>
                <div style={{ fontSize: 14, marginBottom: 8 }}><span className="bold">Period:</span> {formatPeriod(showReport.remittancePeriod)}</div>
                <div style={{ fontSize: 14, marginBottom: 8 }}><span className="bold">Status:</span> <span className="badge badge-green">{showReport.status}</span></div>
                <div style={{ fontSize: 14, marginBottom: 8 }}><span className="bold">Headcount:</span> {showReport.reconciledCount} / {showReport.expectedCount} Processed</div>
                <div style={{ fontSize: 14 }}><span className="bold">Amount:</span> {formatINR(showReport.totalReconciledAmount)} / {formatINR(showReport.totalExpectedAmount)} Processed</div>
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
              <button className="btn btn-outline" onClick={() => setShowReport(null)}>Close</button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Member Remittances Lookup Modal */}
      {showMemberRemit && createPortal(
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
          onClick={e => e.target === e.currentTarget && setShowMemberRemit(false)}
        >
          <div 
            className="modal" 
            style={{ 
              maxWidth: '760px',
              width: '100%',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              backgroundColor: 'var(--card-bg)',
              border: '1px solid var(--card-border)',
              borderRadius: '16px',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
              overflow: 'hidden'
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
              <span className="modal-title" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)' }}>Member Remittances Lookup</span>
              <button 
                className="icon-btn" 
                onClick={() => setShowMemberRemit(false)}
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
            <div className="modal-body" style={{ padding: '0 28px 20px 28px', overflowY: 'auto', flex: 1 }}>
              <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                <select className="form-input" value={memberFilter} onChange={e => setMemberFilter(e.target.value)} style={{ flex: 1 }}>
                  <option value="">Select member…</option>
                  {members.map(m => <option key={m.memberId} value={m.memberId}>{m.name} — {m.membershipNumber}</option>)}
                </select>
                <button className="btn btn-primary" onClick={fetchMemberRemittances}>Fetch</button>
              </div>
              {memberRemitLoading ? <div style={{ textAlign: 'center', padding: 32 }}><div className="spinner" /></div> : (
                <div className="table-wrap">
                  <table>
                    <thead><tr>
                      <th>Period</th>
                      <th style={{ textAlign: 'right' }}>Employee EPF (₹)</th>
                      <th style={{ textAlign: 'right' }}>Employer EPF (₹)</th>
                      <th style={{ textAlign: 'right' }}>Pension EPS (₹)</th>
                      <th>Status</th>
                    </tr></thead>
                    <tbody>
                      {memberRemittances.length === 0
                        ? <tr><td colSpan={5} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>Select a member and click Fetch</td></tr>
                        : memberRemittances.map((r, index) => (
                          <tr key={r.remittanceId || r.contributionId || index}>
                            <td className="bold">{formatPeriod(r.remittancePeriod || r.period)}</td>
                            <td style={{ textAlign: 'right' }} className="amount">{formatINR(r.employeeAmount || r.totalEmployeeShare || 0)}</td>
                            <td style={{ textAlign: 'right' }} className="amount">{formatINR(r.employerAmount || r.totalEmployerShare || 0)}</td>
                            <td className="amount" style={{ textAlign: 'right', color: 'var(--primary)', fontWeight: 600 } as React.CSSProperties}>{formatINR(r.pensionAmount || r.totalPensionAmount || 0)}</td>
                            <td><span className="badge badge-green">{typeof r.status === 'number' ? ['Received', 'Reconciled', 'Shortfall'][r.status] : r.status || 'Reconciled'}</span></td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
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
              <button className="btn btn-outline" onClick={() => setShowMemberRemit(false)}>Close</button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Employer Defaulter Summary Modal */}
      {showDefaulterSummary && createPortal(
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
          onClick={e => e.target === e.currentTarget && setShowDefaulterSummary(null)}
        >
          <div 
            className="modal"
            style={{
              width: '100%',
              maxWidth: '560px',
              backgroundColor: 'var(--card-bg)',
              border: '1px solid var(--card-border)',
              borderRadius: '16px',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
              overflow: 'hidden'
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
              <span className="modal-title" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)' }}>Defaulter Summary — {showDefaulterSummary.employerName}</span>
              <button 
                className="icon-btn" 
                onClick={() => setShowDefaulterSummary(null)}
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
            <div className="modal-body" style={{ padding: '0 28px 20px 28px' }}>
              {defaulterSummaryLoading ? <div style={{ textAlign: 'center', padding: 32 }}><div className="spinner" /></div> : !defaulterSummaryData ? (
                <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>No summary data available.</div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  {Object.entries(defaulterSummaryData).map(([k, v]) => (
                    <div key={k} style={{ padding: 12, background: 'var(--bg)', borderRadius: 8, border: '1px solid var(--card-border)' }}>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>{k.replace(/([A-Z])/g, ' $1').trim()}</div>
                      <div style={{ fontWeight: 600 }}>
                        {k === 'lastRemittancePeriod' ? formatPeriod(String(v)) : (typeof v === 'number' ? formatINR(v) : String(v))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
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
              <button className="btn btn-outline" onClick={() => setShowDefaulterSummary(null)}>Close</button>
            </div>
          </div>
        </div>,
        document.body
      )}
      
      {/* Shortfall Requests Modal */}
      {showShortfalls && createPortal(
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
          onClick={e => e.target === e.currentTarget && setShowShortfalls(false)}
        >
          <div 
            className="modal" 
            style={{ 
              maxWidth: '900px',
              width: '100%',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              backgroundColor: 'var(--card-bg)',
              border: '1px solid var(--card-border)',
              borderRadius: '16px',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
              overflow: 'hidden'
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
              <span className="modal-title" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)' }}>Shortfall Requests</span>
              <button 
                className="icon-btn" 
                onClick={() => setShowShortfalls(false)}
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
            <div className="modal-body" style={{ padding: '0 28px 20px 28px', overflowY: 'auto', flex: 1 }}>
              {shortfallLoading ? <div style={{ textAlign: 'center', padding: 32 }}><div className="spinner" /></div> : (
                <div className="table-wrap">
                  <table>
                    <thead><tr>
                      <th>Member</th><th>Period</th><th>Employer</th>
                      <th style={{ textAlign: 'right' }}>Total (₹)</th><th>Reason</th><th>Status</th><th>Action</th>
                    </tr></thead>
                    <tbody>
                      {shortfallRequests.length === 0
                        ? <tr><td colSpan={7} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>No shortfall requests raised.</td></tr>
                        : shortfallRequests.map(s => (
                          <tr key={s.shortfallRequestId}>
                            <td className="bold">{s.memberName}</td>
                            <td>{formatPeriod(s.period)}</td>
                            <td>{s.employerName}</td>
                            <td style={{ textAlign: 'right' }} className="amount">{formatINR(s.totalAmount)}</td>
                            <td style={{ maxWidth: 240 }}>{s.reason}</td>
                            <td><span className={`badge ${s.status === 'Resolved' ? 'badge-green' : s.status === 'Rejected' ? 'badge-red' : 'badge-amber'}`}>{s.status}</span></td>
                            <td>
                              {s.status === 'Raised' ? (
                                <div style={{ display: 'flex', gap: 4 }}>
                                  <button className="btn btn-sm btn-primary" onClick={() => openResolve(s)}>Resolve</button>
                                  <button className="btn btn-sm btn-outline" style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }} onClick={() => openReject(s)}>Reject</button>
                                </div>
                              ) : (
                                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{s.resolutionNote}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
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
              <button className="btn btn-outline" onClick={() => setShowShortfalls(false)}>Close</button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Resolve Shortfall Modal */}
      {resolveTarget && createPortal(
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
          onClick={e => e.target === e.currentTarget && setResolveTarget(null)}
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
              overflow: 'hidden'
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
              <span className="modal-title" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)' }}>Resolve Shortfall — {resolveTarget.memberName} ({formatPeriod(resolveTarget.period)})</span>
              <button 
                className="icon-btn" 
                onClick={() => setResolveTarget(null)}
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
            <form onSubmit={handleResolve} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
              <div className="modal-body" style={{ padding: '0 28px 20px 28px', overflowY: 'auto', flex: 1 }}>
                {resolveErr && <div className="login-error" style={{ marginBottom: 16 }}>{resolveErr}</div>}
                <div style={{ padding: '12px 16px', background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.2)', borderRadius: 8, marginBottom: 16, fontSize: 13 }}>
                  Member's reason: "{resolveTarget.reason}"
                </div>
                <div className="form-grid">
                  <div className="form-group" style={{ marginBottom: 16 }}>
                    <label className="form-label">Employee Amount (₹)</label>
                    <input className="form-input" type="number" step="0.01" value={resolveForm.newEmployeeAmount} onChange={e => setResolveForm({ ...resolveForm, newEmployeeAmount: e.target.value })} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 16 }}>
                    <label className="form-label">Employer Amount (₹)</label>
                    <input className="form-input" type="number" step="0.01" value={resolveForm.newEmployerAmount} onChange={e => setResolveForm({ ...resolveForm, newEmployerAmount: e.target.value })} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 16 }}>
                    <label className="form-label">Pension Amount (₹)</label>
                    <input className="form-input" type="number" step="0.01" value={resolveForm.newPensionAmount} onChange={e => setResolveForm({ ...resolveForm, newPensionAmount: e.target.value })} />
                  </div>
                </div>
                <div className="form-group" style={{ marginBottom: 16 }}>
                  <label className="form-label">Resolution Note *</label>
                  <textarea
                    className="form-input"
                    rows={3}
                    required
                    placeholder="e.g. Corrected employer contribution amount to match payroll records."
                    value={resolveForm.resolutionNote}
                    onChange={e => setResolveForm({ ...resolveForm, resolutionNote: e.target.value })}
                  />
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
                <button type="button" className="btn btn-outline" onClick={() => setResolveTarget(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={resolveSaving || !resolveForm.resolutionNote.trim()}>
                  {resolveSaving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : 'Mark as Fixed'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Reject Shortfall Modal */}
      {rejectTarget && createPortal(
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
          onClick={e => e.target === e.currentTarget && setRejectTarget(null)}
        >
          <div 
            className="modal"
            style={{
              width: '100%',
              maxWidth: '560px',
              backgroundColor: 'var(--card-bg)',
              border: '1px solid var(--card-border)',
              borderRadius: '16px',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
              overflow: 'hidden'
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
              <span className="modal-title" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)' }}>Reject Shortfall — {rejectTarget.memberName} ({formatPeriod(rejectTarget.period)})</span>
              <button 
                className="icon-btn" 
                onClick={() => setRejectTarget(null)}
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
            <form onSubmit={handleReject}>
              <div className="modal-body" style={{ padding: '0 28px 20px 28px' }}>
                {rejectErr && <div className="login-error" style={{ marginBottom: 16 }}>{rejectErr}</div>}
                <div style={{ padding: '12px 16px', background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.2)', borderRadius: 8, marginBottom: 16, fontSize: 13 }}>
                  Member's reason: "{rejectTarget.reason}"
                </div>
                <div className="form-group" style={{ marginBottom: 16 }}>
                  <label className="form-label">Rejection Note *</label>
                  <textarea
                    className="form-input"
                    rows={3}
                    required
                    placeholder="e.g. Amount matches payroll records — no shortfall found."
                    value={rejectNote}
                    onChange={e => setRejectNote(e.target.value)}
                  />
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
                <button type="button" className="btn btn-outline" onClick={() => setRejectTarget(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" style={{ background: 'var(--danger)', borderColor: 'var(--danger)' }} disabled={rejectSaving || !rejectNote.trim()}>
                  {rejectSaving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : 'Reject Request'}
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