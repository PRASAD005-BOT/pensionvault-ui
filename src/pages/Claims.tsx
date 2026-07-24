import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import api, { formatINR, formatDate } from '../api';
import { useAuth } from '../context';
import { Claim, Member } from '../types';

const CloseIcon = (): JSX.Element => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
  </svg>
);

interface StatusBadgeProps { s: string; }
function StatusBadge({ s }: StatusBadgeProps): JSX.Element {
  const map: Record<string, string> = {
    Submitted: 'badge-blue', UnderReview: 'badge-amber',
    Approved: 'badge-green', Rejected: 'badge-red', Disbursed: 'badge-purple',
  };
  return <span className={`badge ${map[s] || 'badge-gray'}`}>{s}</span>;
}

interface ClaimForm {
  memberId: string;
  claimType: string;
  remarks: string;
  eligibleAmount: string;
}

export default function Claims(): JSX.Element {
  const { user }             = useAuth();
  const isAdminOrFundAdmin   = user?.role === 'Admin' || user?.role === 'FundAdmin';
  const [claims, setClaims]  = useState<Claim[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]  = useState('');
  const [filter, setFilter]  = useState('All');
  const [saving, setSaving]  = useState<Record<string, boolean>>({});
  const [showModal, setModal] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [form, setForm]       = useState<ClaimForm>({ memberId: '', claimType: 'PartialWithdrawal', remarks: '', eligibleAmount: '' });
  const [formErr, setFormErr] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [c, m] = await Promise.all([api.get('/api/claims'), api.get('/api/members')]);
      setClaims(c.data);
      setMembers(m.data);
      if (m.data.length === 1 && !isAdminOrFundAdmin) {
        setForm(prev => ({ ...prev, memberId: m.data[0].memberId }));
      }
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const statuses = ['All', 'Submitted', 'UnderReview', 'Approved', 'Rejected', 'Disbursed'];
  const filtered = claims.filter(c =>
    (filter === 'All' || c.status === filter) &&
    (c.memberName?.toLowerCase().includes(search.toLowerCase()) ||
     c.claimType?.toLowerCase().includes(search.toLowerCase()))
  );

  const action = async (claimId: string, endpoint: string) => {
    setSaving(s => ({ ...s, [claimId]: true }));
    try { await api.put(endpoint); await load(); } finally { setSaving(s => ({ ...s, [claimId]: false })); }
  };

  const handleDisburse = async (c: Claim) => {
    setSaving(s => ({ ...s, [c.claimId]: true }));
    try {
      const tax = c.eligibleAmount * 0.1;
      if (c.claimType === 'PartialWithdrawal') {
        await api.post(`/api/claims/${c.claimId}/disburse-partial-withdrawal`, {
          disbursedAmount: c.eligibleAmount,
          bankAccountRef: 'Auto-Disbursed via UI',
        });
      } else {
        await api.post(`/api/claims/${c.claimId}/disburse`, {
          disbursedAmount: c.eligibleAmount,
          taxDeducted: tax,
          bankAccountRef: 'Auto-Disbursed via UI',
        });
      }
      await load();
    } finally { setSaving(s => ({ ...s, [c.claimId]: false })); }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault(); setFormErr('');

    const amount = parseFloat(form.eligibleAmount) || 0;
    if (amount <= 0) {
      setFormErr('The requested withdrawal amount must be strictly greater than zero.');
      return;
    }

    if (!form.remarks) {
      setFormErr('Please select a reason for withdrawal.');
      return;
    }

    try {
      if (form.claimType === 'PartialWithdrawal') {
        await api.post('/api/claims/partial-withdrawal', {
          memberId: form.memberId,
          requestedAmount: amount,
          reason: form.remarks || 'Standard partial withdrawal',
        });
      } else {
        await api.post('/api/claims', { ...form, eligibleAmount: amount, claimDate: new Date().toISOString() });
      }
      setModal(false); load();
    } catch (err: any) { setFormErr(err.response?.data?.message || 'Failed to submit claim.'); }
  };

  return (
    <div className="page-body">
      <div className="page-header">
        <div className="page-header-left">
          <div className="page-title">Claims</div>
          <div className="page-desc">Manage benefit claims and disbursements</div>
        </div>
        {!isAdminOrFundAdmin && (
          <button className="btn btn-primary" onClick={() => setModal(true)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            New Claim
          </button>
        )}
      </div>

      {/* Filter Tabs */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 16, flexWrap: 'wrap' }}>
        {statuses.map(s => (
          <button key={s} onClick={() => setFilter(s)} className="btn btn-sm"
            style={{ background: filter === s ? 'var(--accent)' : 'var(--card-bg)', color: filter === s ? '#fff' : 'var(--text-secondary)', border: '1px solid', borderColor: filter === s ? 'var(--accent)' : 'var(--card-border)' }}>
            {s}
          </button>
        ))}
        <div className="topbar-search" style={{ height: 26, marginLeft: 'auto' }}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-muted)' }}><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} style={{ width: 140 }} />
        </div>
      </div>

      <div className="table-card">
        <div className="table-header">
          <span className="table-title">{filter} Claims ({filtered.length})</span>
        </div>
        {loading ? <div style={{ padding: 40 }}><div className="spinner"/></div> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Claim ID</th><th>Member</th><th>Type</th><th>Eligible Amount</th><th>Claim Date</th><th>Status</th>{isAdminOrFundAdmin && <th>Actions</th>}</tr></thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr><td colSpan={isAdminOrFundAdmin ? 7 : 6} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>No claims found</td></tr>
                ) : filtered.map(c => (
                  <tr key={c.claimId}>
                    <td className="mono">{c.claimId?.slice(0, 8)}…</td>
                    <td className="bold">{c.memberName}</td>
                    <td>{c.claimType}</td>
                    <td className="amount">{formatINR(c.eligibleAmount)}</td>
                    <td>{formatDate(c.claimDate)}</td>
                    <td><StatusBadge s={c.status} /></td>
                    {isAdminOrFundAdmin && (
                      <td>
                        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                          {c.status === 'Submitted' && <button className="btn btn-sm btn-outline" disabled={saving[c.claimId]} onClick={() => action(c.claimId, `/api/claims/${c.claimId}/review`)}>Review</button>}
                          {c.status === 'UnderReview' && <>
                            <button className="btn btn-sm btn-success" disabled={saving[c.claimId]} onClick={() => action(c.claimId, `/api/claims/${c.claimId}/approve`)}>Approve</button>
                            <button className="btn btn-sm btn-danger"  disabled={saving[c.claimId]} onClick={() => action(c.claimId, `/api/claims/${c.claimId}/reject`)}>Reject</button>
                          </>}
                          {c.status === 'Approved' && <button className="btn btn-sm btn-primary" disabled={saving[c.claimId]} onClick={() => handleDisburse(c)}>Disburse</button>}
                          {c.status === 'Disbursed' && <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Completed</span>}
                          {c.status === 'Rejected' && <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Rejected</span>}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* New Claim Modal */}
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
              <span className="modal-title" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)' }}>Submit New Claim</span>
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
                {formErr && <div className="login-error" style={{ marginBottom: 16 }}>{formErr}</div>}
                
                <div className="form-group" style={{ marginBottom: 16 }}>
                  <label className="form-label">Member *</label>
                  <select className="form-input" value={form.memberId} onChange={e => setForm({ ...form, memberId: e.target.value })} required>
                    <option value="">Select member</option>
                    {members.map(m => <option key={m.memberId} value={m.memberId}>{m.name} — {m.membershipNumber}</option>)}
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 16 }}>
                  <label className="form-label">Claim Type *</label>
                  <select className="form-input" value={form.claimType} onChange={e => setForm({ ...form, claimType: e.target.value })}>
                    <option value="PartialWithdrawal">Partial Withdrawal</option>
                    <option value="Retirement">Retirement</option>
                    <option value="Resignation">Resignation</option>
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: 16 }}>
                  <label className="form-label">Amount (₹) *</label>
                  <input type="number" className="form-input" required placeholder="Amount to claim" value={form.eligibleAmount} onChange={e => setForm({ ...form, eligibleAmount: e.target.value })} />
                </div>

                <div className="form-group" style={{ marginBottom: 16 }}>
                  <label className="form-label">Reason for Withdrawal *</label>
                  <select className="form-input" required value={form.remarks} onChange={e => setForm({ ...form, remarks: e.target.value })}>
                    <option value="">Select reason</option>
                    <option value="Medical">Medical</option>
                    <option value="Housing">Housing</option>
                    <option value="Education">Education</option>
                    <option value="Marriage">Marriage</option>
                    <option value="Others">Others</option>
                  </select>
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
                <button type="submit" className="btn btn-primary">Submit Claim</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}