import React, { useEffect, useState, useCallback } from 'react';
import api, { formatINR, formatDate } from '../api';
import { useAuth } from '../context';
import { FundAccount, AnnuityPlan, AnnuityRequest, AnnuityEligibility, PensionDisbursement } from '../types';

interface PlanTypeConfig {
  value: number;
  key: string;
  label: string;
  payoutYears: number;
  desc: string;
}

const PLAN_TYPES: PlanTypeConfig[] = [
  { value: 0, key: 'LifeAnnuity',       label: 'Life Annuity',       payoutYears: 20, desc: 'Monthly pension for lifetime (~20yr avg)' },
  { value: 1, key: 'JointAnnuity',      label: 'Joint Annuity',      payoutYears: 30, desc: 'Monthly pension covering spouse (~30yr)' },
  { value: 2, key: 'TemporaryAnnuity',  label: 'Temporary Annuity',  payoutYears: 10, desc: 'Fixed 10-year monthly pension' },
  { value: 3, key: 'GuaranteedAnnuity', label: 'Guaranteed Annuity', payoutYears: 15, desc: 'Guaranteed 15-year monthly pension' },
];

const getPlanLabel = (pt: number | string): string => {
  const p = PLAN_TYPES.find(t => t.value === pt || t.key === pt || t.value === parseInt(String(pt)));
  return p ? p.label : String(pt).replace(/([A-Z])/g, ' $1').trim();
};

const STATUS_MAP: Record<string | number, string> = {
  0: 'Active', 1: 'Suspended', 2: 'Lapsed', 3: 'Settled', 4: 'Terminated',
  'Active': 'Active', 'Suspended': 'Suspended', 'Lapsed': 'Lapsed',
  'Settled': 'Settled', 'Terminated': 'Terminated'
};

const NOMINEE_RELATIONS = ['Spouse', 'Child', 'Parent', 'Sibling', 'Other'];

const REQ_STATUS_MAP: Record<string | number, { label: string; cls: string }> = {
  'Pending': { label: 'Pending', cls: 'badge-amber' },
  'Approved': { label: 'Approved', cls: 'badge-green' },
  'Rejected': { label: 'Rejected', cls: 'badge-red' },
  'Cancelled': { label: 'Cancelled', cls: 'badge-gray' },
  0: { label: 'Pending', cls: 'badge-amber' },
  1: { label: 'Approved', cls: 'badge-green' },
  2: { label: 'Rejected', cls: 'badge-red' },
  3: { label: 'Cancelled', cls: 'badge-gray' },
};

// Standard annuity formula: PMT = PV × r / (1 − (1+r)^−n) at 8% p.a.
const DEFAULT_ANNUAL_RATE = 8;
function calcMonthlyPension(balance: number, planType: number, annualRate: number = DEFAULT_ANNUAL_RATE): number {
  const plan = PLAN_TYPES.find(p => p.value === planType) || PLAN_TYPES[0];
  const n = plan.payoutYears * 12;
  const r = annualRate / 100 / 12;
  if (r === 0) return balance / n;
  return (balance * r) / (1 - Math.pow(1 + r, -n));
}

const CloseIcon = (): JSX.Element => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
  </svg>
);

interface EligibilityBannerProps {
  elig: AnnuityEligibility | null;
  loading: boolean;
}

const EligibilityBanner = ({ elig, loading }: EligibilityBannerProps): JSX.Element | null => {
  if (loading) return <div style={{ padding: 24, textAlign: 'center' }}><div className="spinner" /></div>;
  if (!elig) return null;

  const { isEligible, ageYears, serviceYears, contributionMonths, pensionBalance, failureReasons } = elig;

  return (
    <div style={{
      borderRadius: 12, padding: 20, marginBottom: 20,
      background: isEligible
        ? 'linear-gradient(135deg, rgba(34,197,94,0.1), rgba(34,197,94,0.04))'
        : 'linear-gradient(135deg, rgba(239,68,68,0.1), rgba(239,68,68,0.04))',
      border: `1.5px solid ${isEligible ? 'rgba(34,197,94,0.4)' : 'rgba(239,68,68,0.4)'}`,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <span style={{ fontSize: 20 }}>{isEligible ? '✅' : '❌'}</span>
        <div style={{ fontWeight: 700, fontSize: 15, color: isEligible ? 'var(--success)' : 'var(--danger)' }}>
          {isEligible ? 'You are eligible to apply for an annuity' : 'You are not yet eligible for annuity'}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10, marginBottom: 14 }}>
        {[
          { label: 'Age', value: `${ageYears} yrs`, ok: ageYears >= 50 },
          { label: 'Service', value: `${serviceYears} yrs`, ok: serviceYears >= 10 },
          { label: 'Contributions', value: `${contributionMonths} months`, ok: contributionMonths > 0 },
          { label: 'Pension Balance', value: formatINR(pensionBalance), ok: pensionBalance > 0 },
        ].map(item => (
          <div key={item.label} style={{
            padding: 10, borderRadius: 8,
            background: item.ok ? 'rgba(34,197,94,0.08)' : 'rgba(239,68,68,0.08)',
            border: `1px solid ${item.ok ? 'rgba(34,197,94,0.25)' : 'rgba(239,68,68,0.25)'}`,
          }}>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 2 }}>{item.label}</div>
            <div style={{ fontWeight: 700, fontSize: 13, color: item.ok ? 'var(--success)' : 'var(--danger)' }}>
              {item.ok ? '✓ ' : '✗ '}{item.value}
            </div>
          </div>
        ))}
      </div>

      {!isEligible && failureReasons?.length > 0 && (
        <div style={{ borderTop: '1px solid rgba(239,68,68,0.2)', paddingTop: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--danger)', marginBottom: 6 }}>Eligibility Issues:</div>
          {failureReasons.map((r, i) => (
            <div key={i} style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 4 }}>• {r}</div>
          ))}
        </div>
      )}
    </div>
  );
};

// ── Main Component ─────────────────────────────────────────────────────────────
export default function Annuity(): JSX.Element {
  const { user } = useAuth();
  const isAdminOrFundAdmin = user?.role === 'Admin' || user?.role === 'FundAdmin';
  const isMember = user?.role === 'Member';

  // Approved annuity plans (admin)
  const [plans, setPlans]     = useState<AnnuityPlan[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // DB-backed pending requests
  const [requests, setRequests]         = useState<AnnuityRequest[]>([]);
  const [requestsLoading, setReqLoading] = useState<boolean>(false);
  const [showRequestModal, setShowReq]  = useState<boolean>(false);

  // Member's own data
  const [myMember,   setMyMember]   = useState<any>(null);
  const [myAccounts, setMyAccounts] = useState<FundAccount[]>([]);
  const [myBalance,  setMyBalance]  = useState<number>(0);
  const [myPensionBalance, setMyPensionBalance] = useState<number>(0);
  const [balanceLoading, setBalanceLoading] = useState<boolean>(false);

  // Eligibility
  const [eligibility, setEligibility] = useState<AnnuityEligibility | null>(null);
  const [eligLoading, setEligLoading] = useState<boolean>(false);

  // Member request form
  const [reqForm, setReqForm] = useState<{ planType: number; note: string }>({ planType: 0, note: '' });
  const [reqSaving, setReqSaving] = useState<boolean>(false);
  const [reqErr, setReqErr] = useState<string>('');

  // Admin approve state
  const [approveTarget, setApproveTarget] = useState<AnnuityRequest | null>(null);
  const [approveAccounts, setApproveAccounts] = useState<FundAccount[]>([]);
  const [approvePensionBalance, setApprovePensionBalance] = useState<number>(0);
  const [approveLoading, setApproveLoading] = useState<boolean>(false);
  const [approveRate, setApproveRate] = useState<number>(DEFAULT_ANNUAL_RATE);
  const [approveSaving, setApproveSaving] = useState<boolean>(false);
  const [approveErr, setApproveErr] = useState<string>('');

  // Reject modal
  const [rejectTarget, setRejectTarget] = useState<AnnuityRequest | null>(null);
  const [rejectNote, setRejectNote] = useState<string>('');
  const [rejectSaving, setRejectSaving] = useState<boolean>(false);

  // Other modals
  const [showDisburse, setShowDisburse] = useState<boolean>(false);
  const [showHistory, setShowHistory]   = useState<boolean>(false);
  const [showSettle, setShowSettle]     = useState<boolean>(false);
  const [terminateId, setTerminateId]   = useState<string | null>(null);
  const [selectedAnnuity, setSelectedAnnuity] = useState<AnnuityPlan | null>(null);
  const [historyData, setHistoryData]   = useState<PensionDisbursement[]>([]);
  const [settleForm, setSettleForm]     = useState<{ nomineeName: string; bankAccountRef: string; settlementAmount: string }>({ nomineeName: '', bankAccountRef: '', settlementAmount: '' });
  const [disburseForm, setDisburseForm] = useState<{ month: number; year: number; taxDeducted: string | number }>({ month: new Date().getMonth() + 1, year: new Date().getFullYear(), taxDeducted: '' });
  const [saving, setSaving] = useState<boolean>(false);
  const [err, setErr]       = useState<string>('');
  const [disburseHistory, setDisburseHistory] = useState<PensionDisbursement[]>([]);

  // Edit annuity
  const [editTarget, setEditTarget]   = useState<AnnuityPlan | null>(null);
  const [editForm, setEditForm]       = useState<{
    planType: number | string;
    purchaseValue: string | number;
    monthlyPension: string | number;
    nomineeName: string;
    nomineeRelation: string;
    nomineeRelationOther: string;
    nomineeBankAccount: string;
    nomineePercent: number | string;
    status: number | string;
  }>({
    planType: 0,
    purchaseValue: '',
    monthlyPension: '',
    nomineeName: '',
    nomineeRelation: '',
    nomineeRelationOther: '',
    nomineeBankAccount: '',
    nomineePercent: 100,
    status: 0,
  });
  const [editSaving, setEditSaving]   = useState<boolean>(false);
  const [editErr, setEditErr]         = useState<string>('');

  // ── Data loading ──
  const loadPlans = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/annuity');
      setPlans(res.data);
    } catch {}
    setLoading(false);
  }, []);

  const loadRequests = useCallback(async () => {
    setReqLoading(true);
    try {
      const res = isAdminOrFundAdmin
        ? await api.get('/api/annuity/requests')
        : await api.get('/api/annuity/requests/my');
      setRequests(Array.isArray(res.data) ? res.data : []);
    } catch { setRequests([]); }
    setReqLoading(false);
  }, [isAdminOrFundAdmin]);

  const loadMemberBalance = useCallback(async () => {
    if (!isMember) return;
    setBalanceLoading(true);
    try {
      const me = await api.get('/api/members/me');
      setMyMember(me.data);
      const accs = await api.get(`/api/members/${me.data.memberId}/fund-accounts`);
      setMyAccounts(accs.data);
      const total   = (accs.data as FundAccount[]).reduce((s, a) => s + (a.totalBalance ?? 0), 0);
      const pension = (accs.data as FundAccount[]).reduce((s, a) => s + (a.pensionBalance ?? 0), 0);
      setMyBalance(total);
      setMyPensionBalance(pension);
    } catch {}
    setBalanceLoading(false);
  }, [isMember]);

  const loadEligibility = useCallback(async () => {
    if (!isMember || !myMember) return;
    setEligLoading(true);
    try {
      const res = await api.get(`/api/annuity/eligibility/${myMember.memberId}`);
      setEligibility(res.data);
    } catch { setEligibility(null); }
    setEligLoading(false);
  }, [isMember, myMember]);

  useEffect(() => {
    if (isAdminOrFundAdmin) { loadPlans(); loadRequests(); }
    if (isMember) loadMemberBalance();
  }, [isAdminOrFundAdmin, isMember, loadPlans, loadRequests, loadMemberBalance]);

  useEffect(() => {
    if (isMember && myMember) {
      loadRequests();
      loadEligibility();
    }
  }, [myMember, isMember, loadRequests, loadEligibility]);

  const myPendingRequest = isMember
    ? requests.find(r => r.status === 'Pending' || r.status === 0)
    : null;
  const pendingRequests = isAdminOrFundAdmin
    ? requests.filter(r => r.status === 'Pending' || r.status === 0)
    : [];

  // ── Member: submit annuity request (via API) ──
  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault(); setReqErr(''); setReqSaving(true);
    try {
      await api.post('/api/annuity/requests', {
        memberId: myMember.memberId,
        planType: PLAN_TYPES.find(p => p.value === parseInt(String(reqForm.planType)))?.key || 'LifeAnnuity',
        note: reqForm.note,
      });
      setShowReq(false);
      setReqForm({ planType: 0, note: '' });
      await loadRequests();
    } catch (er: any) {
      setReqErr(er.response?.data?.message || 'Failed to submit request.');
    }
    setReqSaving(false);
  };

  const cancelMyRequest = async (requestId: string) => {
    try {
      await api.put(`/api/annuity/requests/${requestId}/cancel`);
      await loadRequests();
    } catch (er: any) { alert(er.response?.data?.message || 'Failed to cancel request.'); }
  };

  // ── Admin: open approve dialog ──
  const openApprove = async (req: AnnuityRequest) => {
    setApproveTarget(req);
    setApproveErr('');
    setApprovePensionBalance(req.pensionBalanceAtRequest ?? 0);
    setApproveAccounts([]);
    setApproveLoading(true);
    setApproveRate(DEFAULT_ANNUAL_RATE);
    try {
      const accs = await api.get(`/api/members/${req.memberId}/fund-accounts`);
      setApproveAccounts(accs.data);
      const livePension = (accs.data as FundAccount[]).reduce((s, a) => s + (a.pensionBalance ?? 0), 0);
      setApprovePensionBalance(livePension);
    } catch {}
    setApproveLoading(false);
  };

  // ── Admin: confirm approve ──
  const handleApprove = async () => {
    if (!approveTarget) return;
    setApproveSaving(true); setApproveErr('');
    try {
      await api.put(`/api/annuity/requests/${approveTarget.requestId}/approve`);
      setApproveTarget(null);
      await loadRequests();
      await loadPlans();
    } catch (er: any) {
      setApproveErr(er.response?.data?.message || 'Failed to approve request.');
    }
    setApproveSaving(false);
  };

  // ── Admin: reject request ──
  const handleReject = async () => {
    if (!rejectTarget) return;
    setRejectSaving(true);
    try {
      await api.put(`/api/annuity/requests/${rejectTarget.requestId}/reject`, { reviewNote: rejectNote });
      setRejectTarget(null); setRejectNote('');
      await loadRequests();
    } catch (er: any) { alert(er.response?.data?.message || 'Failed to reject request.'); }
    setRejectSaving(false);
  };

  // ── Disburse / History / Settle / Terminate ──
  const handleDisburse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return; // prevent double-submit
    setErr(''); setSaving(true);
    if (!selectedAnnuity) return;

    const taxVal = parseFloat(String(disburseForm.taxDeducted)) || 0;

    try {
      await api.post(`/api/annuity/${selectedAnnuity.annuityId}/disburse`, {
        month: parseInt(String(disburseForm.month)),
        year: parseInt(String(disburseForm.year)),
        taxDeducted: taxVal
      });
      setShowDisburse(false);
      await loadPlans();
      viewHistory(selectedAnnuity);
    } catch (er: any) { setErr(er.response?.data?.error || er.response?.data?.message || 'Failed to process disbursement.'); }
    finally { setSaving(false); }
  };

  const viewHistory = async (plan: AnnuityPlan) => {
    setSelectedAnnuity(plan); setShowHistory(true);
    try {
      const res = await api.get(`/api/annuity/${plan.annuityId}/disbursements`);
      setHistoryData(res.data);
    } catch { setHistoryData([]); }
  };

  const openDisburse = async (plan: AnnuityPlan) => {
    setSelectedAnnuity(plan);
    setErr('');
    setDisburseForm({ month: new Date().getMonth() + 1, year: new Date().getFullYear(), taxDeducted: '' });
    try {
      const res = await api.get(`/api/annuity/${plan.annuityId}/disbursements`);
      setDisburseHistory(res.data);
    } catch { setDisburseHistory([]); }
    setShowDisburse(true);
  };

  const confirmTerminate = async () => {
    if (!terminateId) return;
    setSaving(true); setErr('');
    try {
      await api.put(`/api/annuity/${terminateId}/terminate`);
      setTerminateId(null); await loadPlans();
    } catch (er: any) { setErr(er.response?.data?.message || 'Failed to terminate.'); setTerminateId(null); }
    finally { setSaving(false); }
  };

  const openEdit = (plan: AnnuityPlan) => {
    setEditTarget(plan); setEditErr('');
    const rawRelation = plan.nomineeRelation || '';
    const hasRawRelation = rawRelation !== '';
    const isOtherRelation = hasRawRelation && !NOMINEE_RELATIONS.includes(rawRelation);

    setEditForm({
      planType:        plan.planType ?? 0,
      purchaseValue:  plan.purchaseValue ?? '',
      monthlyPension: plan.monthlyPension ?? '',
      nomineeName:    plan.nomineeName || '',
      nomineeRelation: isOtherRelation ? 'Other' : rawRelation,
      nomineeRelationOther: isOtherRelation ? rawRelation : '',
      nomineeBankAccount: plan.nomineeBankAccount || '',
      nomineePercent: plan.nomineePercent ?? 100,
      status:         plan.status ?? 0,
    });
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault(); setEditErr(''); setEditSaving(true);
    if (!editTarget) return;
    try {
      const selectedPlan = PLAN_TYPES.find(p => p.value === parseInt(String(editForm.planType)));
      const planTypeKey  = selectedPlan ? selectedPlan.key : 'LifeAnnuity';
      const statusNames: Record<number, string> = { 0: 'Active', 1: 'Suspended', 2: 'Lapsed', 3: 'Settled', 4: 'Terminated' };
      const statusName   = statusNames[parseInt(String(editForm.status))] || 'Active';

      await api.put(`/api/annuity/${editTarget.annuityId}`, {
        planType: planTypeKey,
        purchaseValue: parseFloat(String(editForm.purchaseValue)) || 0,
        monthlyPension: parseFloat(String(editForm.monthlyPension)) || 0,
        nomineeName: editForm.nomineeName,
        nomineeRelation: editForm.nomineeRelation === 'Other' ? (editForm.nomineeRelationOther.trim() || 'Other') : editForm.nomineeRelation,
        nomineeBankAccount: editForm.nomineeBankAccount,
        nomineePercent: parseInt(String(editForm.nomineePercent)) || 100,
        status: statusName,
      });
      setEditTarget(null);
      await loadPlans();
    } catch (er: any) { setEditErr(er.response?.data?.message || 'Failed to update annuity.'); }
    finally { setEditSaving(false); }
  };

  const handleSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return; // prevent double-submit
    setErr('');

    if (!selectedAnnuity) return;

    // Settlement ALWAYS pays out the exact remaining balance of the annuity purchase value
    const exactAmount = selectedAnnuity.purchaseValue;

    if (exactAmount <= 0) {
      setErr('Annuity purchase balance is zero.');
      return;
    }

    setSaving(true);
    try {
      await api.post(`/api/annuity/${selectedAnnuity.annuityId}/nominee-settlement`, {
        nomineeName: settleForm.nomineeName,
        bankAccountRef: settleForm.bankAccountRef,
        settlementAmount: exactAmount
      });
      setShowSettle(false);
      setSelectedAnnuity(null);
      await loadPlans();
    } catch (er: any) { 
      setErr(er.response?.data?.error || er.response?.data?.message || 'Failed to settle annuity.'); 
    } finally { 
      setSaving(false); 
    }
  };

  const getStatusName = (s: string | number) => STATUS_MAP[s] || String(s);
  const totalMonthly  = plans.filter(p => getStatusName(p.status) === 'Active').reduce((s, p) => s + (p.monthlyPension || 0), 0);

  // Approve dialog computed
  const approveMonthly = approveTarget
    ? calcMonthlyPension(approvePensionBalance, typeof approveTarget.planType === 'number' ? approveTarget.planType : PLAN_TYPES.find(p => p.key === approveTarget.planType)?.value || 0, approveRate)
    : 0;
  const approvePlan = approveTarget
    ? PLAN_TYPES.find(p => p.value === (typeof approveTarget.planType === 'number' ? approveTarget.planType : PLAN_TYPES.find(pl => pl.key === approveTarget.planType)?.value || 0))
    : null;

  // ══════════════════════════════════════════════════════════════════════════
  // MEMBER VIEW
  // ══════════════════════════════════════════════════════════════════════════
  if (isMember) {
    const isEligible = eligibility?.isEligible === true;

    return (
      <div className="page-body">
        <div className="page-header">
          <div className="page-header-left">
            <div className="page-title">Annuity</div>
            <div className="page-desc">Request and track your retirement pension plan</div>
          </div>
        </div>

        {/* Balance cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 16, marginBottom: 24 }}>
          <div className="stat-card">
            <div className="stat-label">Total EPF Balance</div>
            {balanceLoading
              ? <div className="spinner" style={{ margin: '12px 0' }} />
              : <div className="stat-value" style={{ fontSize: 22, marginTop: 8 }}>{formatINR(myBalance)}</div>}
          </div>
          <div className="stat-card">
            <div className="stat-label">Pension (EPS) Balance</div>
            {balanceLoading
              ? <div className="spinner" style={{ margin: '12px 0' }} />
              : <div className="stat-value" style={{ fontSize: 22, marginTop: 8, color: 'var(--primary)' }}>{formatINR(myPensionBalance)}</div>}
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Used for annuity purchase</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Request Status</div>
            <div style={{ marginTop: 8 }}>
              {myPendingRequest
                ? <span className="badge badge-amber" style={{ fontSize: 13, padding: '5px 12px' }}>⏳ Pending Approval</span>
                : requests.find(r => r.status === 'Approved' || r.status === 1)
                  ? <span className="badge badge-green" style={{ fontSize: 13, padding: '5px 12px' }}>✅ Approved</span>
                  : <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>No active request</span>}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Eligibility</div>
            <div style={{ marginTop: 8 }}>
              {eligLoading
                ? <div className="spinner" style={{ width: 18, height: 18 }} />
                : eligibility
                  ? <span className={`badge ${eligibility.isEligible ? 'badge-green' : 'badge-red'}`} style={{ fontSize: 13, padding: '5px 12px' }}>
                      {eligibility.isEligible ? '✓ Eligible' : '✗ Not Eligible'}
                    </span>
                  : <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Checking…</span>}
            </div>
          </div>
        </div>

        {/* Eligibility banner */}
        <EligibilityBanner elig={eligibility} loading={eligLoading} />

        {/* Available plan cards */}
        <div className="table-card" style={{ marginBottom: 24 }}>
          <div className="table-header">
            <span className="table-title">Available Annuity Plans</span>
            {!myPendingRequest && isEligible && myPensionBalance > 0 && (
              <button className="btn btn-primary" onClick={() => setShowReq(true)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                Request Annuity
              </button>
            )}
            {myPendingRequest && (
              <button className="btn btn-outline" style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}
                onClick={() => cancelMyRequest(myPendingRequest.requestId)}>
                Cancel Request
              </button>
            )}
          </div>
          <div style={{ padding: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
            {PLAN_TYPES.map(p => {
              const estimated  = myPensionBalance > 0 ? calcMonthlyPension(myPensionBalance, p.value) : 0;
              const isSelected = myPendingRequest?.planType === p.value || myPendingRequest?.planType === p.key;
              return (
                <div key={p.value} style={{
                  border: `2px solid ${isSelected ? 'var(--primary)' : 'var(--card-border)'}`,
                  borderRadius: 12, padding: 16,
                  background: isSelected ? 'rgba(99,102,241,0.08)' : 'var(--bg)',
                  transition: 'all 0.2s',
                }}>
                  {isSelected && (
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--primary)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 1 }}>
                      ✓ Your Request
                    </div>
                  )}
                  <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>{p.label}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12, lineHeight: 1.5 }}>{p.desc}</div>
                  <div style={{ borderTop: '1px solid var(--card-border)', paddingTop: 10 }}>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Est. Monthly Pension</div>
                    <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--primary)', marginTop: 2 }}>
                      {myPensionBalance > 0 ? formatINR(estimated) : '—'}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                      from {formatINR(myPensionBalance)} pension balance · 8% p.a.
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {!isEligible && eligibility && (
            <div style={{ padding: '0 16px 16px', fontSize: 13, color: 'var(--text-muted)' }}>
              ℹ️ You must meet all eligibility criteria before requesting an annuity. See the eligibility panel above.
            </div>
          )}
        </div>

        {/* Request history */}
        {requests.length > 0 && (
          <div className="table-card">
            <div className="table-header"><span className="table-title">My Annuity Request History</span></div>
            <div className="table-wrap">
              <table>
                <thead><tr>
                  <th>Plan</th>
                  <th style={{ textAlign: 'right' }}>Pension Balance at Request (₹)</th>
                  <th style={{ textAlign: 'right' }}>Est. Monthly (₹)</th>
                  <th>Requested</th>
                  <th>Status</th>
                  <th>Note</th>
                </tr></thead>
                <tbody>
                  {requests.map(r => {
                    const rs = REQ_STATUS_MAP[r.status] || { label: String(r.status), cls: 'badge-gray' };
                    return (
                      <tr key={r.requestId}>
                        <td className="bold">{getPlanLabel(r.planType)}</td>
                        <td style={{ textAlign: 'right' }} className="amount">{formatINR(r.pensionBalanceAtRequest)}</td>
                        <td style={{ textAlign: 'right' }} className="amount amount-positive">{formatINR(r.estimatedMonthly)}</td>
                        <td>{formatDate(r.requestedAt)}</td>
                        <td><span className={`badge ${rs.cls}`}>{rs.label}</span></td>
                        <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{r.reviewNote || r.note || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Member Request Modal */}
        {showRequestModal && (
          <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowReq(false)}>
            <div className="modal" style={{ maxWidth: 540 }}>
              <div className="modal-head">
                <span className="modal-title">Request Annuity Plan</span>
                <button className="icon-btn" onClick={() => setShowReq(false)}><CloseIcon /></button>
              </div>
              <form onSubmit={handleSubmitRequest}>
                <div className="modal-body">
                  {reqErr && <div className="login-error" style={{ marginBottom: 16 }}>{reqErr}</div>}

                  {/* Pension balance highlight */}
                  <div style={{ background: 'linear-gradient(135deg, rgba(99,102,241,0.15), rgba(99,102,241,0.05))', border: '1px solid rgba(99,102,241,0.3)', borderRadius: 12, padding: 16, marginBottom: 20 }}>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>Your Pension (EPS) Balance</div>
                    <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--primary)' }}>{formatINR(myPensionBalance)}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                      This amount will be used as purchase value · Annuity deducts from pension fund only
                    </div>
                  </div>

                  {/* Plan selection */}
                  <div className="form-group" style={{ marginBottom: 20 }}>
                    <label className="form-label">Select Annuity Plan *</label>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 8 }}>
                      {PLAN_TYPES.map(p => {
                        const est = calcMonthlyPension(myPensionBalance, p.value);
                        const sel = parseInt(String(reqForm.planType)) === p.value;
                        return (
                          <div key={p.value} onClick={() => setReqForm({ ...reqForm, planType: p.value })} style={{
                            border: `2px solid ${sel ? 'var(--primary)' : 'var(--card-border)'}`,
                            borderRadius: 10, padding: 12, cursor: 'pointer',
                            background: sel ? 'rgba(99,102,241,0.1)' : 'var(--bg)',
                            transition: 'all 0.15s',
                          }}>
                            <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 2 }}>{p.label}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8 }}>{p.payoutYears} years</div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Monthly pension</div>
                            <div style={{ fontSize: 16, fontWeight: 800, color: sel ? 'var(--primary)' : 'var(--text-primary)' }}>{formatINR(est)}</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Note to Admin (optional)</label>
                    <input className="form-input" placeholder="Any additional information…" value={reqForm.note} onChange={e => setReqForm({ ...reqForm, note: e.target.value })} />
                  </div>

                  {/* Summary */}
                  <div style={{ background: 'var(--bg)', border: '1px solid var(--card-border)', borderRadius: 10, padding: 14, marginTop: 16 }}>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8, fontWeight: 600 }}>REQUEST SUMMARY</div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 13 }}>
                      <div><span style={{ color: 'var(--text-muted)' }}>Plan:</span> <strong>{PLAN_TYPES.find(p => p.value === parseInt(String(reqForm.planType)))?.label}</strong></div>
                      <div><span style={{ color: 'var(--text-muted)' }}>Purchase Value:</span> <strong>{formatINR(myPensionBalance)}</strong></div>
                      <div><span style={{ color: 'var(--text-muted)' }}>Interest Rate:</span> <strong>8% p.a.</strong></div>
                      <div><span style={{ color: 'var(--text-muted)' }}>Est. Monthly:</span> <strong style={{ color: 'var(--primary)' }}>{formatINR(calcMonthlyPension(myPensionBalance, parseInt(String(reqForm.planType))))}</strong></div>
                    </div>
                    <div style={{ marginTop: 10, padding: '8px 10px', background: 'rgba(99,102,241,0.06)', borderRadius: 6, fontSize: 11, color: 'var(--text-muted)' }}>
                      🔒 Amount deducted from <strong>Pension (EPS) fund only</strong> — your EPF balance is not affected
                    </div>
                  </div>
                </div>
                <div className="modal-foot">
                  <button type="button" className="btn btn-outline" onClick={() => setShowReq(false)}>Cancel</button>
                  <button type="submit" className="btn btn-primary" disabled={reqSaving || myPensionBalance === 0}>
                    {reqSaving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : 'Submit Request'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN / FUND ADMIN VIEW
  // ══════════════════════════════════════════════════════════════════════════
  return (
    <div className="page-body">
      <div className="page-header">
        <div className="page-header-left">
          <div className="page-title">Annuity Management</div>
          <div className="page-desc">
            Review member requests and manage active pension plans
            {pendingRequests.length > 0 && (
              <span style={{ marginLeft: 10, background: 'var(--danger)', color: '#fff', borderRadius: 20, padding: '2px 10px', fontSize: 12, fontWeight: 700 }}>
                {pendingRequests.length} pending
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 16, marginBottom: 24 }}>
        {[
          { label: 'Pending Requests',         value: pendingRequests.length,                                          color: pendingRequests.length > 0 ? 'var(--alert)' : 'var(--text-primary)' },
          { label: 'Active Plans',               value: plans.filter(p => getStatusName(p.status) === 'Active').length,  color: 'var(--primary)' },
          { label: 'Total Plans',                value: plans.length,                                                     color: 'var(--text-primary)' },
          { label: 'Monthly Disbursement Total', value: formatINR(totalMonthly),                                          color: 'var(--success)' },
        ].map(c => (
          <div key={c.label} className="stat-card">
            <div className="stat-label">{c.label}</div>
            <div className="stat-value" style={{ fontSize: 20, marginTop: 8, color: c.color }}>{c.value}</div>
          </div>
        ))}
      </div>

      {/* ── Pending Requests ──────────────────────────────────────────────────── */}
      {pendingRequests.length > 0 && (
        <div className="table-card" style={{ marginBottom: 24, border: '2px solid rgba(245,158,11,0.4)' }}>
          <div className="table-header" style={{ background: 'rgba(245,158,11,0.08)' }}>
            <span className="table-title" style={{ color: 'var(--alert)' }}>⏳ Pending Annuity Requests ({pendingRequests.length})</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Member</th><th>Membership No</th><th>Plan Requested</th>
                  <th style={{ textAlign: 'right' }}>Pension Balance (₹)</th>
                  <th style={{ textAlign: 'right' }}>Est. Monthly Pension (₹)</th>
                  <th>Requested On</th><th>Note</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pendingRequests.map(req => (
                  <tr key={req.requestId} style={{ background: 'rgba(245,158,11,0.04)' }}>
                    <td className="bold">{req.memberName}</td>
                    <td className="mono">{req.membershipNumber}</td>
                    <td><span className="badge badge-blue">{getPlanLabel(req.planType)}</span></td>
                    <td style={{ textAlign: 'right' }} className="amount">{formatINR(req.pensionBalanceAtRequest)}</td>
                    <td style={{ textAlign: 'right' }} className="amount amount-positive bold">{formatINR(req.estimatedMonthly)}</td>
                    <td>{formatDate(req.requestedAt)}</td>
                    <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{req.note || '—'}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button className="btn btn-sm btn-success" onClick={() => openApprove(req)}>
                          ✓ Review & Approve
                        </button>
                        <button className="btn btn-sm btn-danger" onClick={() => { setRejectTarget(req); setRejectNote(''); }}>
                          ✕ Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── All Annuity Plans ──────────────────────────────────────────────────── */}
      <div className="table-card">
        <div className="table-header"><span className="table-title">All Annuity Plans</span></div>
        {loading ? <div style={{ padding: 40 }}><div className="spinner" /></div> : (
          <div className="table-wrap">
            <table className="table-centered">
              <thead>
                <tr>
                  <th>Member</th><th>Plan Type</th>
                  <th>Pension Amount (₹)</th>
                  <th>Monthly Pension (₹)</th>
                  <th>Start Date</th><th>Status</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {plans.length === 0
                  ? <tr><td colSpan={7} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>No annuity plans yet. Approve a member request to create one.</td></tr>
                  : plans.map(p => {
                    const statusName = getStatusName(p.status);
                    const planLabel  = PLAN_TYPES.find(t => t.value === p.planType || t.key === p.planType)?.label || String(p.planType);
                    return (
                      <tr key={p.annuityId}>
                        <td className="bold">{p.memberName}</td>
                        <td><span className="badge badge-blue">{planLabel}</span></td>
                        <td className="amount">{formatINR(p.purchaseValue)}</td>
                        <td className="amount amount-positive bold">{formatINR(p.monthlyPension)}</td>
                        <td>{formatDate(p.annuityStartDate)}</td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                            <span className={`badge ${statusName === 'Active' ? 'badge-green' : statusName === 'Terminated' ? 'badge-red' : statusName === 'Settled' ? 'badge-purple' : 'badge-gray'}`}>
                              {statusName}
                            </span>
                            {statusName === 'Active' && p.isDisbursedThisMonth && (
                              <span className="badge badge-purple" style={{ background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.3)', color: 'var(--primary)', fontSize: 10 }}>
                                ✓ Disbursed
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                            {statusName === 'Active' && (
                              p.isDisbursedThisMonth ? (
                                <button className="btn btn-sm" disabled style={{ background: 'var(--bg-hover)', color: 'var(--text-muted)', border: '1px solid var(--card-border)', cursor: 'not-allowed', opacity: 0.7 }}>Disbursed</button>
                              ) : (
                                <button className="btn btn-sm btn-success" onClick={() => openDisburse(p)}>Disburse</button>
                              )
                            )}
                            <button className="btn btn-sm btn-outline" onClick={() => viewHistory(p)}>History</button>
                            <button className="btn btn-sm" style={{ background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.4)', color: 'var(--primary)', fontWeight: 600 } as React.CSSProperties} onClick={() => openEdit(p)}>✎ Edit</button>
                            {statusName !== 'Settled' && statusName !== 'Terminated' && (
                              <button className="btn btn-sm btn-danger" onClick={() => setTerminateId(p.annuityId)}>Terminate</button>
                            )}
                            {statusName !== 'Settled' && statusName !== 'Terminated' && (
                              <button className="btn btn-sm btn-primary" onClick={() => {
                                setSelectedAnnuity(p);
                                setErr('');
                                setSettleForm({
                                  nomineeName: p.nomineeName || '',
                                  bankAccountRef: p.nomineeBankAccount || '',
                                  settlementAmount: String(p.purchaseValue || '')
                                });
                                setShowSettle(true);
                              }}>Settle</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Edit Annuity Modal ──────────────────────────────────────────────── */}
      {editTarget && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setEditTarget(null)}>
          <div className="modal" style={{ maxWidth: 520 }}>
            <div className="modal-head">
              <span className="modal-title">Edit Annuity Plan — {editTarget.memberName}</span>
              <button className="icon-btn" onClick={() => setEditTarget(null)}><CloseIcon /></button>
            </div>
            <form onSubmit={handleUpdate}>
              <div className="modal-body">
                {editErr && <div className="login-error" style={{ marginBottom: 16 }}>{editErr}</div>}
                <div className="form-grid">
                  <div className="form-group">
                    <label className="form-label">Plan Type *</label>
                    <select className="form-input" value={editForm.planType} onChange={e => setEditForm({ ...editForm, planType: e.target.value })} required>
                      {PLAN_TYPES.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Status *</label>
                    <select className="form-input" value={editForm.status} onChange={e => setEditForm({ ...editForm, status: e.target.value })} required>
                      <option value={0}>Active</option>
                      <option value={1}>Suspended</option>
                      <option value={2}>Lapsed</option>
                      <option value={3}>Settled</option>
                      <option value={4}>Terminated</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Purchase Value (₹) *</label>
                    <input className="form-input" type="number" min="0" step="0.01" required value={editForm.purchaseValue} onChange={e => setEditForm({ ...editForm, purchaseValue: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Monthly Pension (₹) *</label>
                    <input className="form-input" type="number" min="0" step="0.01" required value={editForm.monthlyPension} onChange={e => setEditForm({ ...editForm, monthlyPension: e.target.value })} />
                  </div>
                </div>
                <div style={{ padding: 16, background: 'var(--bg)', border: '1px solid var(--card-border)', borderRadius: 10, marginTop: 12 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 12 }}>Nominee Details</div>
                  <div className="form-group" style={{ marginBottom: 12 }}>
                    <label className="form-label">Nominee Name *</label>
                    <input className="form-input" placeholder="e.g. Jane Doe" value={editForm.nomineeName} onChange={e => setEditForm({ ...editForm, nomineeName: e.target.value })} required />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div className="form-group">
                      <label className="form-label">Relationship *</label>
                      <select className="form-input" value={editForm.nomineeRelation} onChange={e => setEditForm({ ...editForm, nomineeRelation: e.target.value })} required>
                        <option value="">Select relation...</option>
                        {NOMINEE_RELATIONS.map(r => <option key={r}>{r}</option>)}
                      </select>
                      {editForm.nomineeRelation === 'Other' && (
                        <input
                          className="form-input"
                          style={{ marginTop: 8 }}
                          placeholder="Specify relationship"
                          value={editForm.nomineeRelationOther}
                          onChange={e => setEditForm({ ...editForm, nomineeRelationOther: e.target.value })}
                          required
                        />
                      )}
                    </div>
                    <div className="form-group">
                      <label className="form-label">Nominee Bank Account *</label>
                      <input className="form-input" placeholder="e.g. HDFC000123" value={editForm.nomineeBankAccount} onChange={e => setEditForm({ ...editForm, nomineeBankAccount: e.target.value })} required />
                    </div>
                  </div>
                  <div className="form-group" style={{ marginTop: 12 }}>
                    <label className="form-label">Nominee Share (%) *</label>
                    <input className="form-input" type="number" min="0" max="100" value={editForm.nomineePercent} onChange={e => setEditForm({ ...editForm, nomineePercent: e.target.value })} required />
                  </div>
                </div>
              </div>
              <div className="modal-foot">
                <button type="button" className="btn btn-outline" onClick={() => setEditTarget(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={editSaving}>
                  {editSaving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Approve Modal ────────────────────────────────────────────────────── */}
      {approveTarget && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setApproveTarget(null)}>
          <div className="modal" style={{ maxWidth: 580 }}>
            <div className="modal-head">
              <span className="modal-title">Review & Approve Annuity Request</span>
              <button className="icon-btn" onClick={() => setApproveTarget(null)}><CloseIcon /></button>
            </div>
            <div className="modal-body">
              {approveErr && <div className="login-error" style={{ marginBottom: 16 }}>{approveErr}</div>}

              {/* Member info */}
              <div style={{ background: 'var(--bg)', border: '1px solid var(--card-border)', borderRadius: 10, padding: 14, marginBottom: 20 }}>
                <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 8 }}>{approveTarget.memberName}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, fontSize: 13 }}>
                  <div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Membership No</div><div className="mono">{approveTarget.membershipNumber}</div></div>
                  <div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Plan Requested</div><div><span className="badge badge-blue">{getPlanLabel(approveTarget.planType)}</span></div></div>
                  <div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Note</div><div>{approveTarget.note || '—'}</div></div>
                </div>
              </div>

              {approveLoading ? (
                <div style={{ textAlign: 'center', padding: 24 }}><div className="spinner" /></div>
              ) : (
                <>
                  {/* Fund accounts — showing pension balance */}
                  {approveAccounts.length > 0 && (
                    <div style={{ marginBottom: 20 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5 }}>Fund Accounts (Live)</div>
                      {approveAccounts.map(acc => (
                        <div key={acc.accountId} style={{ display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: 8, padding: 12, background: 'var(--bg)', border: '1px solid var(--card-border)', borderRadius: 8, marginBottom: 8, fontSize: 12 }}>
                          <div><div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Scheme</div><div style={{ fontWeight: 600 }}>{acc.schemeName || '—'}</div></div>
                          <div><div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Employee EPF</div><div>{formatINR(acc.employeeContributionBalance ?? 0)}</div></div>
                          <div><div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Employer EPF</div><div>{formatINR(acc.employerContributionBalance ?? 0)}</div></div>
                          <div style={{ background: 'rgba(99,102,241,0.06)', borderRadius: 6, padding: 4 }}>
                            <div style={{ fontSize: 10, color: 'var(--primary)', fontWeight: 600 }}>Pension (EPS)</div>
                            <div style={{ fontWeight: 800, color: 'var(--primary)' }}>{formatINR(acc.pensionBalance ?? 0)}</div>
                          </div>
                          <div><div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Total EPF</div><div style={{ fontWeight: 600 }}>{formatINR(acc.totalBalance ?? 0)}</div></div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Pension-only calculation */}
                  <div style={{ background: 'linear-gradient(135deg, rgba(99,102,241,0.12), rgba(99,102,241,0.04))', border: '1px solid rgba(99,102,241,0.3)', borderRadius: 12, padding: 18, marginBottom: 16 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--primary)', marginBottom: 14, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                      Pension Calculation (EPS Corpus Only)
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                      <div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Purchase Value (Pension Balance)</div>
                        <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--primary)' }}>{formatINR(approvePensionBalance)}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>⚠️ EPF balance not affected</div>
                      </div>
                      <div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Interest Rate p.a. (%)</div>
                        <input
                          type="number" min="1" max="20" step="0.1"
                          value={approveRate}
                          onChange={e => setApproveRate(parseFloat(e.target.value) || DEFAULT_ANNUAL_RATE)}
                          style={{ fontSize: 18, fontWeight: 700, width: '100%', background: 'var(--bg)', border: '1px solid var(--card-border)', borderRadius: 6, padding: '6px 10px', color: 'var(--text-primary)' }}
                        />
                      </div>
                      <div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Plan</div>
                        <div style={{ fontWeight: 600 }}>{approvePlan?.label} ({approvePlan?.payoutYears} years)</div>
                      </div>
                      <div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>Formula</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>PMT = PV × r / (1 − (1+r)^−n)</div>
                      </div>
                    </div>

                    <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid rgba(99,102,241,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Calculated Monthly Pension</div>
                        <div style={{ fontSize: 32, fontWeight: 900, color: 'var(--primary)', letterSpacing: -1 }}>{formatINR(approveMonthly)}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>per month · deducted from pension fund only</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Annual Total</div>
                        <div style={{ fontSize: 20, fontWeight: 700 }}>{formatINR(approveMonthly * 12)}</div>
                      </div>
                    </div>
                  </div>

                  <div style={{ fontSize: 13, color: 'var(--text-muted)', background: 'rgba(34,197,94,0.06)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 8, padding: 12 }}>
                    ✅ On approval, the annuity plan will be created immediately. Monthly pension of <strong>{formatINR(approveMonthly)}</strong> will be disbursable from the <strong>pension fund only</strong>.
                  </div>
                </>
              )}
            </div>
            <div className="modal-foot">
              <button className="btn btn-outline" onClick={() => setApproveTarget(null)}>Cancel</button>
              <button className="btn btn-danger" onClick={() => { setRejectTarget(approveTarget); setApproveTarget(null); setRejectNote(''); }}>Reject Request</button>
              <button className="btn btn-success" disabled={approveSaving || approveLoading || approvePensionBalance === 0} onClick={handleApprove}>
                {approveSaving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : `✓ Approve & Create Plan (${formatINR(approveMonthly)}/mo)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Reject Modal ──────────────────────────────────────────────────────── */}
      {rejectTarget && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setRejectTarget(null)}>
          <div className="modal" style={{ maxWidth: 440 }}>
            <div className="modal-head">
              <span className="modal-title" style={{ color: 'var(--danger)' }}>Reject Annuity Request</span>
              <button className="icon-btn" onClick={() => setRejectTarget(null)}><CloseIcon /></button>
            </div>
            <div className="modal-body">
              <div style={{ marginBottom: 16, fontSize: 14, color: 'var(--text-secondary)' }}>
                You are rejecting the annuity request from <strong>{rejectTarget.memberName}</strong> for plan <strong>{getPlanLabel(rejectTarget.planType)}</strong>.
              </div>
              <div className="form-group">
                <label className="form-label">Reason for Rejection (optional)</label>
                <input className="form-input" placeholder="e.g. Insufficient service period" value={rejectNote} onChange={e => setRejectNote(e.target.value)} />
              </div>
            </div>
            <div className="modal-foot">
              <button className="btn btn-outline" onClick={() => setRejectTarget(null)}>Cancel</button>
              <button className="btn btn-danger" disabled={rejectSaving} onClick={handleReject}>
                {rejectSaving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : '✕ Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Disburse Modal ────────────────────────────────────────────────────── */}
      {showDisburse && selectedAnnuity && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowDisburse(false)}>
          <div className="modal">
            <div className="modal-head">
              <span className="modal-title">Process Monthly Disbursement</span>
              <button className="icon-btn" onClick={() => setShowDisburse(false)}><CloseIcon /></button>
            </div>
            <form onSubmit={handleDisburse}>
              <div className="modal-body">
                {err && <div className="login-error" style={{ marginBottom: 16 }}>{err}</div>}
                <div style={{ background: 'var(--card-border)', padding: 16, borderRadius: 'var(--radius-md)', marginBottom: 20 }}>
                  <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Plan Details</div>
                  <div style={{ fontSize: 16, fontWeight: 600 }}>{selectedAnnuity.memberName}</div>
                  <div style={{ fontSize: 14, marginTop: 4 }}>Gross Monthly: <span className="bold amount-positive">{formatINR(selectedAnnuity.monthlyPension)}</span></div>
                  <div style={{ fontSize: 12, marginTop: 4, color: 'var(--primary)' }}>⚠️ Deducted from Pension (EPS) fund only</div>
                </div>

                {/* Already disbursed months indicator */}
                {disburseHistory.length > 0 && (
                  <div style={{ marginBottom: 16 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 }}>Already Disbursed Months</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {disburseHistory.map(h => (
                        <span key={h.disbursementId} style={{
                          background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)',
                          borderRadius: 6, padding: '3px 10px', fontSize: 12, fontWeight: 600, color: 'var(--success)'
                        }}>✓ {h.month}/{h.year}</span>
                      ))}
                    </div>
                    {disburseHistory.some(h => h.month === disburseForm.month && h.year === disburseForm.year) && (
                      <div style={{ marginTop: 8, padding: '8px 12px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, fontSize: 13, color: 'var(--danger)', fontWeight: 600 }}>
                        ⛔ {disburseForm.month}/{disburseForm.year} has already been disbursed. Choose a different month.
                      </div>
                    )}
                  </div>
                )}

                <div className="form-grid">
                  <div className="form-group">
                    <label className="form-label">Month (1-12) *</label>
                    <input className="form-input" type="number" min="1" max="12" value={disburseForm.month} onChange={e => setDisburseForm({ ...disburseForm, month: parseInt(e.target.value) || 0 })} required />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Year *</label>
                    <input className="form-input" type="number" min="2020" value={disburseForm.year} onChange={e => setDisburseForm({ ...disburseForm, year: parseInt(e.target.value) || 0 })} required />
                  </div>
                </div>
                <div className="form-group" style={{ marginTop: 16 }}>
                  <label className="form-label">Tax Deducted (TDS ₹)</label>
                  <input 
                    className="form-input" 
                    type="number" 
                    min="0" 
                    step="0.01" 
                    placeholder={
                      selectedAnnuity.monthlyPension * 12 > 250000 
                        ? "e.g. 500 (Enter TDS as applicable)" 
                        : "e.g. 10 (Optional / As per tax slab)"
                    } 
                    value={String(disburseForm.taxDeducted)} 
                    onChange={e => setDisburseForm({ ...disburseForm, taxDeducted: e.target.value })} 
                  />
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                    Leave blank or enter 0 if no TDS is applicable for this payout
                  </div>
                </div>
                <div style={{ marginTop: 12, padding: 12, background: 'rgba(34,197,94,0.06)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 8, fontSize: 13 }}>
                  Net Payment: <strong style={{ color: 'var(--success)' }}>
                    {formatINR((selectedAnnuity.monthlyPension || 0) - (parseFloat(String(disburseForm.taxDeducted)) || 0))}
                  </strong>
                </div>
              </div>
              <div className="modal-foot">
                <button type="button" className="btn btn-outline" onClick={() => setShowDisburse(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary"
                  disabled={saving || disburseHistory.some(h => h.month === disburseForm.month && h.year === disburseForm.year)}>
                  {saving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : 'Process Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── History Modal ─────────────────────────────────────────────────────── */}
      {showHistory && selectedAnnuity && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowHistory(false)}>
          <div className="modal" style={{ maxWidth: 700 }}>
            <div className="modal-head">
              <span className="modal-title">Disbursement History — {selectedAnnuity.memberName}</span>
              <button className="icon-btn" onClick={() => setShowHistory(false)}><CloseIcon /></button>
            </div>
            <div className="modal-body">
              {historyData.length === 0
                ? <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>No disbursements recorded yet.</div>
                : (
                  <div className="table-wrap">
                    <table>
                      <thead><tr>
                        <th>Period</th>
                        <th style={{ textAlign: 'right' }}>Gross (₹)</th>
                        <th style={{ textAlign: 'right' }}>Tax (₹)</th>
                        <th style={{ textAlign: 'right' }}>Net Paid (₹)</th>
                        <th>Date</th>
                      </tr></thead>
                      <tbody>
                        {historyData.map(h => (
                          <tr key={h.disbursementId}>
                            <td className="bold">{h.month}/{h.year}</td>
                            <td style={{ textAlign: 'right' }} className="amount">{formatINR(h.grossAmount)}</td>
                            <td style={{ textAlign: 'right' }} className="amount amount-negative">{formatINR(h.taxDeducted)}</td>
                            <td style={{ textAlign: 'right' }} className="amount amount-positive bold">{formatINR(h.netAmount)}</td>
                            <td>{formatDate(h.disbursedDate)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
            </div>
          </div>
        </div>
      )}

      {/* ── Settle Modal ──────────────────────────────────────────────────────── */}
      {showSettle && selectedAnnuity && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowSettle(false)}>
          <div className="modal">
            <div className="modal-head">
              <span className="modal-title">Nominee Settlement</span>
              <button className="icon-btn" onClick={() => setShowSettle(false)}><CloseIcon /></button>
            </div>
            <form onSubmit={handleSettle}>
              <div className="modal-body">
                {err && <div className="login-error" style={{ marginBottom: 16 }}>{err}</div>}

                {/* Nominee info pre-filled from plan */}
                <div style={{ background: 'linear-gradient(135deg,rgba(99,102,241,0.1),rgba(99,102,241,0.03))', border: '1px solid rgba(99,102,241,0.25)', borderRadius: 10, padding: 14, marginBottom: 18 }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 }}>Member / Plan</div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{selectedAnnuity?.memberName}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    {getPlanLabel(selectedAnnuity?.planType ?? 0)} · Monthly pension: <strong>{formatINR(selectedAnnuity?.monthlyPension ?? 0)}</strong>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Nominee Name *</label>
                  <input className="form-input" required placeholder="Nominee name" value={settleForm.nomineeName} onChange={e => setSettleForm({ ...settleForm, nomineeName: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Bank Account Ref *</label>
                  <input className="form-input" required placeholder="e.g. SBI12345678" value={settleForm.bankAccountRef} onChange={e => setSettleForm({ ...settleForm, bankAccountRef: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Exact Settlement Amount (₹) *</label>
                  <input 
                    className="form-input" 
                    type="text" 
                    disabled 
                    readOnly 
                    value={formatINR(selectedAnnuity.purchaseValue)} 
                    style={{ background: 'var(--card-border)', opacity: 0.8, cursor: 'not-allowed', fontWeight: 700 }}
                  />
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                    🔒 Locked to exact remaining balance ({formatINR(selectedAnnuity.purchaseValue)})
                  </div>
                </div>
                <div style={{ marginTop: 8, padding: 10, background: 'rgba(99,102,241,0.06)', borderRadius: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                  ⚠️ After settlement, plan status will be marked as <strong>Settled</strong> and no further disbursements will be processed.
                </div>
              </div>
              <div className="modal-foot">
                <button type="button" className="btn btn-outline" onClick={() => setShowSettle(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : '✓ Confirm Settlement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Terminate Confirm ──────────────────────────────────────────────────── */}
      {terminateId && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setTerminateId(null)}>
          <div className="modal" style={{ maxWidth: 400 }}>
            <div className="modal-head">
              <span className="modal-title" style={{ color: 'var(--danger)' }}>Terminate Annuity Plan</span>
              <button className="icon-btn" onClick={() => setTerminateId(null)}><CloseIcon /></button>
            </div>
            <div className="modal-body">
              <p style={{ margin: '10px 0', fontSize: 15, color: 'var(--text-secondary)' }}>
                Are you sure you want to terminate this annuity plan? This will stop all future disbursements and cannot be undone.
              </p>
            </div>
            <div className="modal-foot">
              <button className="btn btn-outline" onClick={() => setTerminateId(null)}>Cancel</button>
              <button className="btn btn-danger" disabled={saving} onClick={confirmTerminate}>
                {saving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : 'Yes, Terminate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}