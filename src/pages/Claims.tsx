import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import api, { formatINR, formatDate, formatDateTime } from '../api';
import { useAuth } from '../context';
import { Claim, Member } from '../types';

const CloseIcon = (): JSX.Element => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
  </svg>
);

/** Inline copy-to-clipboard icon button. Shows a green check + "Copied!" tooltip for 2s. */
const CopyButton = ({ value, color = 'var(--accent)' }: { value: string; color?: string }): JSX.Element => {
  const [copied, setCopied] = React.useState(false);
  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? 'Copied!' : 'Copy Claim ID'}
      aria-label={copied ? 'Copied' : 'Copy Claim ID'}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        background: 'transparent', border: 'none', padding: 0, cursor: 'pointer',
        color: copied ? 'var(--success)' : color, flexShrink: 0, lineHeight: 0,
      }}
    >
      {copied ? (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      ) : (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      )}
    </button>
  );
};

interface StatusBadgeProps { s: string; }
function StatusBadge({ s }: StatusBadgeProps): JSX.Element {
  const map: Record<string, string> = {
    Submitted: 'badge-blue', UnderReview: 'badge-amber',
    Approved: 'badge-green', Rejected: 'badge-red', Disbursed: 'badge-purple',
  };
  return <span className={`badge ${map[s] || 'badge-gray'}`}>{s}</span>;
}

/** One label/value line inside the manage modal. */
const DetailRow = ({ label, children }: { label: string; children: React.ReactNode }): JSX.Element => (
  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '9px 0', borderBottom: '1px solid var(--card-border)' }}>
    <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>{label}</span>
    <span style={{ color: 'var(--text-primary)', fontSize: 13, fontWeight: 600, textAlign: 'right', wordBreak: 'break-word', maxWidth: '62%' }}>{children}</span>
  </div>
);

interface ClaimForm {
  memberId: string;
  claimType: string;
  remarks: string;
  eligibleAmount: string;
  description: string;
}

type ManageMode = 'review' | 'disburse' | 'report';

const errMsg = (err: any): string =>
  err?.response?.data?.error || err?.response?.data?.message || 'Something went wrong. Please try again.';

const SUPERANNUATION_AGE = 58;

// Mirrors the backend rule: a member may file a Retirement claim only once they are
// already Retired, have reached superannuation age, or their retirement date has passed.
// Returns true when member data is missing so the backend remains the final authority.
const isRetirementEligible = (m?: Member): boolean => {
  if (!m) return true;
  if (String(m.status ?? '').toLowerCase() === 'retired') return true;

  if (m.dateOfBirth) {
    const dob = new Date(m.dateOfBirth);
    const now = new Date();
    let age = now.getFullYear() - dob.getFullYear();
    const monthDiff = now.getMonth() - dob.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < dob.getDate())) age--;
    if (age >= SUPERANNUATION_AGE) return true;
  }

  if (m.dateOfRetirement && new Date(m.dateOfRetirement) <= new Date()) return true;

  return false;
};

export default function Claims(): JSX.Element {
  const { user }             = useAuth();
  const isAdminOrFundAdmin   = user?.role === 'Admin' || user?.role === 'FundAdmin';
  const [claims, setClaims]  = useState<Claim[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]  = useState('');
  const [filter, setFilter]  = useState('All');
  const [members, setMembers] = useState<Member[]>([]);

  // Submit-new-claim modal
  const [showModal, setModal] = useState(false);
  const [form, setForm]       = useState<ClaimForm>({ memberId: '', claimType: 'PartialWithdrawal', remarks: '', eligibleAmount: '', description: '' });
  const [formErr, setFormErr] = useState('');
  const [submitting, setSubmitting] = useState(false); // guards against duplicate (double-click) submissions
  const [epfBalance, setEpfBalance] = useState<number | null>(null); // EPF (TotalBalance) of selected member; null = unknown
  const [balanceLoading, setBalanceLoading] = useState(false);

  // Manage (review / disburse / report) modal
  const [manageClaim, setManageClaim] = useState<Claim | null>(null);
  const [manageMode, setManageMode]   = useState<ManageMode>('review');
  const [rejecting, setRejecting]     = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [actionSaving, setActionSaving] = useState(false);
  const [actionErr, setActionErr]     = useState('');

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

  // Fetch the selected member's EPF (TotalBalance) whenever the claim modal is open and the
  // member changes, so we can validate the requested amount before hitting the backend.
  useEffect(() => {
    if (!showModal || !form.memberId) { setEpfBalance(null); return; }
    let cancelled = false;
    setBalanceLoading(true);
    api.get(`/api/fundaccounts/active/member/${form.memberId}`)
      .then(res => { if (!cancelled) setEpfBalance(res.data?.totalBalance ?? 0); })
      .catch(() => { if (!cancelled) setEpfBalance(null); }) // unknown (e.g. no account yet) -> let backend decide
      .finally(() => { if (!cancelled) setBalanceLoading(false); });
    return () => { cancelled = true; };
  }, [showModal, form.memberId]);

  // Amounts already reserved by this member's in-flight claims (mirror of the backend rule).
  const RESERVING_STATUSES = ['Submitted', 'UnderReview', 'Approved'];
  const reservedForMember = (memberId: string): number =>
    claims.filter(c => c.memberId === memberId && RESERVING_STATUSES.includes(c.status))
          .reduce((sum, c) => sum + (c.eligibleAmount || 0), 0);

  const availableEpf = epfBalance == null ? null : Math.max(0, epfBalance - reservedForMember(form.memberId));
  const requestedAmount = parseFloat(form.eligibleAmount) || 0;
  const exceedsBalance = availableEpf != null && requestedAmount > availableEpf;

  const openSubmit = () => {
    setForm(prev => ({
      memberId: (members.length === 1 && !isAdminOrFundAdmin) ? members[0].memberId : prev.memberId,
      claimType: 'PartialWithdrawal', remarks: '', eligibleAmount: '', description: '',
    }));
    setFormErr('');
    setModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return; // ignore rapid repeat submits before the first request resolves
    setFormErr('');

    const amount = parseFloat(form.eligibleAmount) || 0;
    if (amount <= 0) {
      setFormErr('The requested withdrawal amount must be strictly greater than zero.');
      return;
    }
    if (form.claimType === 'Retirement' && !isRetirementEligible(members.find(m => m.memberId === form.memberId))) {
      setFormErr(`This member is not yet eligible for a Retirement claim — superannuation age (${SUPERANNUATION_AGE}) or the retirement date has not been reached.`);
      return;
    }
    if (availableEpf != null && amount > availableEpf) {
      setFormErr(`Insufficient EPF balance. Available: ${formatINR(availableEpf, 2)}. Please enter an amount within your available balance.`);
      return;
    }
    if (!form.remarks) {
      setFormErr('Please select a reason for withdrawal.');
      return;
    }
    const description = form.description.trim();
    if (!description) {
      setFormErr('Description is required.');
      return;
    }
    if (description.length < 15) {
      setFormErr('Description must be at least 15 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      if (form.claimType === 'PartialWithdrawal') {
        await api.post('/api/claims/partial-withdrawal', {
          memberId: form.memberId,
          requestedAmount: amount,
          reason: form.remarks,
          description,
        });
      } else {
        await api.post('/api/claims', {
          memberId: form.memberId,
          claimType: form.claimType,
          eligibleAmount: amount,
          reason: form.remarks,
          description,
        });
      }
      setModal(false); load();
    } catch (err: any) { setFormErr(errMsg(err)); }
    finally { setSubmitting(false); }
  };

  // ---- Manage modal lifecycle ----
  const closeManage = () => {
    setManageClaim(null);
    setRejecting(false);
    setRejectReason('');
    setActionErr('');
    setActionSaving(false);
  };

  // Read-only report view (used by members — never triggers a status change).
  const openReport = (c: Claim) => {
    setRejecting(false);
    setRejectReason('');
    setActionErr('');
    setActionSaving(false);
    setManageMode('report');
    setManageClaim(c);
  };

  const openManage = async (c: Claim) => {
    setRejecting(false); setRejectReason(''); setActionErr('');
    if (c.status === 'Approved') {
      setManageMode('disburse'); setManageClaim(c); return;
    }
    if (c.status === 'Disbursed' || c.status === 'Rejected') {
      setManageMode('report'); setManageClaim(c); return;
    }
    // Submitted or UnderReview -> review step
    setManageMode('review'); setManageClaim(c);
    // Review-then-approve: mark a freshly submitted claim as UnderReview on open.
    if (c.status === 'Submitted') {
      setActionSaving(true);
      try {
        await api.put(`/api/claims/${c.claimId}/review`);
        setManageClaim({ ...c, status: 'UnderReview' });
        await load();
      } catch (err: any) {
        setActionErr(errMsg(err));
      } finally { setActionSaving(false); }
    }
  };

  const doApprove = async () => {
    if (!manageClaim) return;
    setActionSaving(true); setActionErr('');
    try {
      await api.put(`/api/claims/${manageClaim.claimId}/approve`);
      setManageClaim({ ...manageClaim, status: 'Approved' });
      setManageMode('disburse');   // transform in place, keep modal open
      await load();
    } catch (err: any) { setActionErr(errMsg(err)); } finally { setActionSaving(false); }
  };

  const doReject = async () => {
    if (!manageClaim) return;
    setActionSaving(true); setActionErr('');
    try {
      await api.put(`/api/claims/${manageClaim.claimId}/reject`, { remarks: rejectReason.trim() || null });
      await load();
      closeManage();
    } catch (err: any) { setActionErr(errMsg(err)); setActionSaving(false); }
  };

  const doDisburse = async () => {
    if (!manageClaim) return;
    setActionSaving(true); setActionErr('');
    try {
      const c = manageClaim;
      if (c.claimType === 'PartialWithdrawal') {
        await api.post(`/api/claims/${c.claimId}/disburse-partial-withdrawal`, {
          disbursedAmount: c.eligibleAmount,
          bankAccountRef: 'Auto-Disbursed via UI',
        });
      } else {
        await api.post(`/api/claims/${c.claimId}/disburse`, {
          disbursedAmount: c.eligibleAmount,
          taxDeducted: c.eligibleAmount * 0.1,
          bankAccountRef: 'Auto-Disbursed via UI',
        });
      }
      await load();
      closeManage();
    } catch (err: any) { setActionErr(errMsg(err)); setActionSaving(false); }
  };

  const actionColSpan = 7; // Claim ID, Member, Type, Amount, Date, Status, Actions

  return (
    <div className="page-body">
      <div className="page-header">
        <div className="page-header-left">
          <div className="page-title">Claims</div>
          <div className="page-desc">Manage benefit claims and disbursements</div>
        </div>
        {!isAdminOrFundAdmin && (
          <button className="btn btn-primary" onClick={openSubmit}>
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
              <thead><tr><th>Claim ID</th><th>Member</th><th>Type</th><th>Eligible Amount</th><th>Claim Date</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr><td colSpan={actionColSpan} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>No claims found</td></tr>
                ) : filtered.map(c => (
                  <tr key={c.claimId}>
                    <td className="mono">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {c.claimId?.slice(0, 8)}…
                        <CopyButton value={c.claimId} />
                      </span>
                    </td>
                    <td className="bold">{c.memberName}</td>
                    <td>{c.claimType}</td>
                    <td className="amount">{formatINR(c.eligibleAmount)}</td>
                    <td>{formatDate(c.claimDate)}</td>
                    <td><StatusBadge s={c.status} /></td>
                    <td>
                      {isAdminOrFundAdmin ? (
                        <>
                          {(c.status === 'Submitted' || c.status === 'UnderReview') &&
                            <button className="btn btn-sm btn-outline" onClick={() => openManage(c)}>Review</button>}
                          {c.status === 'Approved' &&
                            <button className="btn btn-sm btn-primary" onClick={() => openManage(c)}>Disburse</button>}
                          {(c.status === 'Disbursed' || c.status === 'Rejected') &&
                            <button className="btn btn-sm btn-outline" onClick={() => openManage(c)}>Report</button>}
                        </>
                      ) : (
                        <button className="btn btn-sm btn-outline" onClick={() => openReport(c)}>Report</button>
                      )}
                    </td>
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
          style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', backgroundColor: 'rgba(0, 0, 0, 0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 999999, padding: '20px', boxSizing: 'border-box' }}
          onClick={e => e.target === e.currentTarget && setModal(false)}
        >
          <div className="modal" style={{ width: '100%', maxWidth: '560px', maxHeight: '90vh', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '16px', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)', overflow: 'hidden', position: 'relative' }}>
            <div className="modal-head" style={{ padding: '24px 28px 16px 28px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="modal-title" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)' }}>Submit New Claim</span>
              <button className="icon-btn" onClick={() => setModal(false)} style={{ border: '1px solid var(--card-border)', background: 'var(--card-bg)', borderRadius: '8px', padding: '6px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
                <CloseIcon />
              </button>
            </div>
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
              <div className="modal-body" style={{ padding: '0 28px 20px 28px', overflowY: 'auto', flex: 1 }}>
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
                  <input type="number" min="0" step="0.01" className="form-input" required placeholder="Amount to claim" value={form.eligibleAmount} onChange={e => setForm({ ...form, eligibleAmount: e.target.value })} />
                  <div style={{ fontSize: 11, marginTop: 6, color: exceedsBalance ? 'var(--danger)' : 'var(--text-muted)' }}>
                    {balanceLoading
                      ? 'Checking available EPF balance…'
                      : availableEpf != null
                        ? (exceedsBalance
                            ? `Insufficient EPF balance. Available: ${formatINR(availableEpf, 2)}`
                            : `Available EPF balance: ${formatINR(availableEpf, 2)} (EPS pension balance is not withdrawable)`)
                        : 'Available EPF balance will be validated on submission.'}
                  </div>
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

                <div className="form-group" style={{ marginBottom: 4 }}>
                  <label className="form-label">Description *</label>
                  <textarea
                    className="form-input"
                    required
                    rows={4}
                    placeholder="Provide a detailed explanation for your claim request..."
                    value={form.description}
                    onChange={e => setForm({ ...form, description: e.target.value })}
                    style={{ resize: 'vertical', minHeight: 90, fontFamily: 'inherit' }}
                  />
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
                    Minimum 15 characters. Required for all claim reasons.
                  </div>
                </div>
              </div>

              <div className="modal-foot" style={{ padding: '16px 28px 24px 28px', display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={submitting || exceedsBalance}>
                  {submitting ? 'Submitting…' : 'Submit Claim'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Manage Modal — review / disburse / report */}
      {manageClaim && createPortal(
        <div
          className="modal-overlay"
          style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', backgroundColor: 'rgba(0, 0, 0, 0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 999999, padding: '20px', boxSizing: 'border-box' }}
          onClick={e => e.target === e.currentTarget && closeManage()}
        >
          <div className="modal" style={{ width: '100%', maxWidth: '560px', maxHeight: '90vh', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '16px', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)', overflow: 'hidden', position: 'relative' }}>
            <div className="modal-head" style={{ padding: '24px 28px 16px 28px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span className="modal-title" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  {manageMode === 'review' ? 'Review Claim' : manageMode === 'disburse' ? 'Disburse Claim' : 'Claim Report'}
                </span>
                <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-muted)' }}>
                  {manageClaim.claimId}
                  <CopyButton value={manageClaim.claimId} />
                </span>
              </div>
              <button className="icon-btn" onClick={closeManage} style={{ border: '1px solid var(--card-border)', background: 'var(--card-bg)', borderRadius: '8px', padding: '6px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
                <CloseIcon />
              </button>
            </div>

            <div className="modal-body" style={{ padding: '0 28px 20px 28px', overflowY: 'auto', flex: 1 }}>
              {actionErr && <div className="login-error" style={{ marginBottom: 16 }}>{actionErr}</div>}

              <DetailRow label="Member">{manageClaim.memberName}</DetailRow>
              <DetailRow label="Claim Type">{manageClaim.claimType}</DetailRow>
              <DetailRow label="Eligible Amount">{formatINR(manageClaim.eligibleAmount)}</DetailRow>
              <DetailRow label="Claim Date">{formatDate(manageClaim.claimDate)}</DetailRow>
              <DetailRow label="Status"><StatusBadge s={manageClaim.status} /></DetailRow>
              <DetailRow label="Reason for Withdrawal">{manageClaim.reason || '—'}</DetailRow>
              <DetailRow label="Description">{manageClaim.description || '—'}</DetailRow>

              {manageMode === 'report' && manageClaim.status === 'Disbursed' && (
                <>
                  <DetailRow label="Disbursement Date">{manageClaim.disbursedDate ? formatDateTime(manageClaim.disbursedDate) : '—'}</DetailRow>
                  <DetailRow label="Transaction Reference ID">
                    <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      {manageClaim.transactionReference || '—'}
                      {manageClaim.transactionReference && <CopyButton value={manageClaim.transactionReference} />}
                    </span>
                  </DetailRow>
                </>
              )}

              {manageMode === 'report' && manageClaim.status === 'Rejected' && (
                <>
                  <DetailRow label="Rejection Timestamp">{manageClaim.processedDate ? formatDateTime(manageClaim.processedDate) : '—'}</DetailRow>
                  <DetailRow label="Reason for Rejection">{manageClaim.rejectionReason || '—'}</DetailRow>
                </>
              )}

              {manageMode === 'disburse' && (
                <div style={{ marginTop: 16, padding: '12px 14px', borderRadius: 10, background: 'var(--success-subtle, rgba(34,197,94,0.12))', color: 'var(--success)', fontSize: 13, fontWeight: 600 }}>
                  This claim has been approved and is ready for disbursement.
                </div>
              )}

              {manageMode === 'review' && rejecting && (
                <div className="form-group" style={{ marginTop: 16 }}>
                  <label className="form-label">Reason for Rejection (optional)</label>
                  <textarea
                    className="form-input"
                    rows={3}
                    placeholder="Add an optional note explaining why this claim is being rejected..."
                    value={rejectReason}
                    onChange={e => setRejectReason(e.target.value)}
                    style={{ resize: 'vertical', minHeight: 70, fontFamily: 'inherit' }}
                  />
                </div>
              )}
            </div>

            <div className="modal-foot" style={{ padding: '16px 28px 24px 28px', display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
              {manageMode === 'review' && !rejecting && (
                <>
                  <button type="button" className="btn btn-danger" disabled={actionSaving} onClick={() => setRejecting(true)}>Reject</button>
                  <button type="button" className="btn btn-success" disabled={actionSaving} onClick={doApprove}>{actionSaving ? 'Working…' : 'Approve'}</button>
                </>
              )}
              {manageMode === 'review' && rejecting && (
                <>
                  <button type="button" className="btn btn-outline" disabled={actionSaving} onClick={() => setRejecting(false)}>Back</button>
                  <button type="button" className="btn btn-danger" disabled={actionSaving} onClick={doReject}>{actionSaving ? 'Rejecting…' : 'Confirm Rejection'}</button>
                </>
              )}
              {manageMode === 'disburse' && (
                <>
                  <button type="button" className="btn btn-outline" disabled={actionSaving} onClick={closeManage}>Cancel</button>
                  <button type="button" className="btn btn-primary" disabled={actionSaving} onClick={doDisburse}>{actionSaving ? 'Disbursing…' : 'Disburse Payment'}</button>
                </>
              )}
              {manageMode === 'report' && (
                <button type="button" className="btn btn-outline" onClick={closeManage}>Close</button>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
