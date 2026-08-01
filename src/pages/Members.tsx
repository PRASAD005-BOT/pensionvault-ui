import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import api, { formatINR, formatDate } from '../api';
import { useAuth } from '../context';
import { Member, Employer, FundAccount, MemberContribution, LedgerEntry, Claim } from '../types';
import PortalCodeIcon from '../components/PortalCodeIcon';

const CloseIcon = (): JSX.Element => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
  </svg>
);

interface StatusBadgeProps { s: string | number; }
function StatusBadge({ s }: StatusBadgeProps): JSX.Element {
  const names: Record<number, string> = { 0: 'Active', 1: 'Resigned', 2: 'Retired', 3: 'Deceased', 4: 'Transferred' };
  const str = typeof s === 'number' ? names[s] : s;
  const map: Record<string, string> = { Active: 'badge-green', Resigned: 'badge-red', Retired: 'badge-purple', Deceased: 'badge-gray', Transferred: 'badge-amber', Pending: 'badge-amber' };
  return <span className={`badge ${map[str] || 'badge-gray'}`}>{str}</span>;
}

interface MemberForm {
  memberId: string;
  membershipNumber: string;
  name: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  gender: string;
  nationalIdRef: string;
  idType: 'aadhar' | 'pan';
  employerId: string;
  joiningDate: string;
  userId: string;
  nomineeName: string;
  nomineeRelation: string;
  nomineeRelationOther: string;
  nomineeBankAccount: string;
}

const NOMINEE_RELATIONS = ['Spouse', 'Child', 'Parent', 'Sibling', 'Other'];
const AADHAR_PATTERN = /^\d{12}$/;
const PAN_PATTERN = /^[A-Za-z]{5}\d{4}[A-Za-z]$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;

// Validation Regex Patterns
const NAME_PATTERN = /^[a-zA-Z\s]+$/;
const MEMBERSHIP_PATTERN = /^[A-Z]{3}[0-9]{4}$/;
const PHONE_PATTERN = /^[0-9]{10}$/;
const BANK_ACCOUNT_PATTERN = /^[0-9]{9,13}$/;

const emptyForm: MemberForm = {
  memberId: '', membershipNumber: '', name: '', email: '', phone: '',
  dateOfBirth: '', gender: 'Male', nationalIdRef: '', idType: 'aadhar', employerId: '',
  joiningDate: '', userId: '', nomineeName: '', nomineeRelation: '', nomineeRelationOther: '', nomineeBankAccount: '',
};

export default function Members(): JSX.Element {
  const { user } = useAuth();
  const isAdminOrFundAdmin = user?.role === 'Admin' || user?.role === 'FundAdmin';

  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');
  const [showModal, setModal] = useState<boolean>(false);
  const [modalMode, setModalMode] = useState<string>('create'); // create | edit | approve | self-enroll
  const [employers, setEmp] = useState<Employer[]>([]);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [detailMember, setDetail] = useState<any | null>(null);
  const [detailTab, setDetailTab] = useState<string>('accounts');
  const [fundAccounts, setFundAcc] = useState<FundAccount[]>([]);
  const [memberContribs, setMemberContribs] = useState<MemberContribution[]>([]);
  const [memberLedger, setMemberLedger] = useState<LedgerEntry[]>([]);
  const [memberClaims, setMemberClaims] = useState<Claim[]>([]);
  const [loadingDetail, setLoadDetail] = useState<boolean>(false);

  const [form, setForm] = useState<MemberForm>(emptyForm);
  const [employerReps, setEmployerReps] = useState<any[]>([]);
  const [repsLoading, setRepsLoading] = useState<boolean>(false);

  // Today's date string in LOCAL timezone for input max attribute (YYYY-MM-DD)
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  // STRICT FILTER: Deactivated/Deregistered employers are completely excluded from dropdown selection
  const activeEmployers = employers.filter(emp => {
    if (typeof (emp as any).isActive === 'boolean') return (emp as any).isActive;
    if (emp.status !== undefined && emp.status !== null) {
      const s = String(emp.status).trim().toLowerCase();
      return s === 'active' || s === '0';
    }
    return true;
  });

  const getFallbackCode = (guid: string) => {
    if (!guid) return '123456';
    let sum = 0;
    for (let i = 0; i < guid.length; i++) {
      sum += guid.charCodeAt(i);
    }
    return String(100000 + (sum % 900000));
  };

  const getPortalCode = (emp: Employer | undefined) => {
    if (!emp) return '—';
    return emp.portalJoinCode || getFallbackCode(emp.employerId);
  };

  useEffect(() => {
    if (modalMode === 'create' && form.employerId) {
      setRepsLoading(true);
      api.get(`/api/users/employer-representatives/${form.employerId}`)
        .then(res => setEmployerReps(res.data))
        .catch(() => setEmployerReps([]))
        .finally(() => setRepsLoading(false));
    } else {
      setEmployerReps([]);
    }
  }, [form.employerId, modalMode]);

  const load = async () => {
    setLoading(true);
    try {
      const [m, e] = await Promise.all([
        user?.role === 'Member' ? api.get('/api/members/me').then(r => ({ data: [r.data] })) : api.get('/api/members'),
        user?.role === 'Employer' ? api.get('/api/employers/me') : api.get('/api/employers?activeOnly=true')
      ]);
      setMembers(m.data);
      const emps = user?.role === 'Employer' ? [e.data] : e.data;
      setEmp(Array.isArray(emps) ? emps : []);
      
      if (user?.role === 'Employer' && Array.isArray(emps) && emps.length > 0) {
        setForm(f => ({ ...f, employerId: emps[0].employerId }));
      }
    } catch (err: any) {
      setError('Failed to load. ' + (err.response?.data?.message || err.message));
    } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = members.filter(m =>
    m.name?.toLowerCase().includes(search.toLowerCase()) ||
    m.membershipNumber?.toLowerCase().includes(search.toLowerCase())
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault(); 
    setError('');

    // Set todayDate to midnight local time
    const todayDate = new Date();
    todayDate.setHours(0, 0, 0, 0);

    // 1. Full Name Validation (Alphabets and spaces only)
    if (modalMode !== 'approve' && !NAME_PATTERN.test(form.name.trim())) {
      setError('Full Name should contain alphabets and spaces only.');
      return;
    }

    // 2. Email Validation
    if (modalMode !== 'approve' && !EMAIL_PATTERN.test(form.email.trim())) {
      setError('Enter a valid email address (e.g., user@example.com).');
      return;
    }

    // 3. Membership Number Validation (3 uppercase letters + 4 digits)
    if ((modalMode === 'create' || modalMode === 'approve') && !MEMBERSHIP_PATTERN.test(form.membershipNumber.trim())) {
      setError('Membership Number must be 3 uppercase letters followed by 4 digits (e.g., MEM1234).');
      return;
    }

    // 4. Phone Number Validation (Exactly 10 digits if provided)
    if (modalMode !== 'approve' && form.phone.trim() && !PHONE_PATTERN.test(form.phone.trim())) {
      setError('Phone number must be exactly 10 digits.');
      return;
    }

    // 5. Date of Birth Validation
    const [dobY, dobM, dobD] = form.dateOfBirth.split('-').map(Number);
    const dob = new Date(dobY, dobM - 1, dobD);
    dob.setHours(0, 0, 0, 0);

    if (modalMode !== 'approve') {
      if (isNaN(dob.getTime())) {
        setError('Please enter a valid Date of Birth.');
        return;
      }
      if (dob > todayDate) {
        setError('Date of Birth cannot exceed the current date.');
        return;
      }
    }

    // 6. Joining Date Validation
    const [jY, jM, jD] = form.joiningDate.split('-').map(Number);
    const joining = new Date(jY, jM - 1, jD);
    joining.setHours(0, 0, 0, 0);

    if (modalMode !== 'approve') {
      if (isNaN(joining.getTime())) {
        setError('Please enter a valid Joining Date.');
        return;
      }
      if (joining > todayDate) {
        setError('Joining Date cannot exceed the current date.');
        return;
      }
      if (joining < dob) {
        setError('Joining date cannot be before date of birth.');
        return;
      }
      const ageAtJoining = joining.getFullYear() - dob.getFullYear();
      const monthDiff = joining.getMonth() - dob.getMonth();
      const actualAge = monthDiff < 0 || (monthDiff === 0 && joining.getDate() < dob.getDate()) ? ageAtJoining - 1 : ageAtJoining;
      if (actualAge < 20) {
        setError('Member must be at least 20 years old at the time of joining.');
        return;
      }
    }

    // 7. Nominee Name Validation (Alphabets and spaces only)
    if ((modalMode === 'create' || modalMode === 'edit' || modalMode === 'self-enroll') && form.nomineeName.trim()) {
      if (!NAME_PATTERN.test(form.nomineeName.trim())) {
        setError('Nominee Name should contain alphabets and spaces only.');
        return;
      }
    }

    // 8. Nominee Bank Account Validation (9 to 13 digits if provided)
    if ((modalMode === 'create' || modalMode === 'edit' || modalMode === 'self-enroll') && form.nomineeBankAccount.trim()) {
      if (!BANK_ACCOUNT_PATTERN.test(form.nomineeBankAccount.trim())) {
        setError('Nominee bank account number must be a 9 to 13 digit number.');
        return;
      }
    }

    // 9. National ID Validation
    if (modalMode !== 'approve' && form.nationalIdRef.trim()) {
      const pattern = form.idType === 'aadhar' ? AADHAR_PATTERN : PAN_PATTERN;
      if (!pattern.test(form.nationalIdRef.trim())) {
        const idLabel = form.idType === 'aadhar' ? '12-digit Aadhar number' : '10-character PAN';
        setError(`Enter a valid ${idLabel}.`);
        return;
      }
    }

    setSaving(true);
    try {
      const nomRelation = form.nomineeRelation === 'Other' ? (form.nomineeRelationOther.trim() || 'Other') : form.nomineeRelation;

      if (modalMode === 'approve') {
        await api.put(`/api/members/${form.memberId}/approve`, { membershipNumber: form.membershipNumber, employerId: form.employerId });
      } else if (modalMode === 'edit') {
        await api.put(`/api/members/${form.memberId}`, {
          name: form.name, 
          dateOfBirth: `${form.dateOfBirth}T00:00:00.000Z`,
          gender: form.gender, 
          nationalIdRef: form.nationalIdRef,
          employerId: form.employerId, 
          joiningDate: `${form.joiningDate}T00:00:00.000Z`,
          nomineeName: form.nomineeName,
          nomineeRelation: nomRelation,
          nomineeBankAccount: form.nomineeBankAccount,
          nomineePercent: 100,
          email: form.email,
          phone: form.phone
        });
      } else if (modalMode === 'self-enroll') {
        await api.post('/api/members/self-enroll', {
          name: form.name, 
          dateOfBirth: `${form.dateOfBirth}T00:00:00.000Z`,
          gender: form.gender, 
          nationalIdRef: form.nationalIdRef,
          employerId: form.employerId, 
          joiningDate: `${form.joiningDate}T00:00:00.000Z`,
          nomineeName: form.nomineeName,
          nomineeRelation: nomRelation,
          nomineeBankAccount: form.nomineeBankAccount,
          nomineePercent: 100
        });
      } else {
        const targetUserId = form.userId || generateUUID();
        await api.post('/api/members', {
          userId: targetUserId,
          membershipNumber: form.membershipNumber,
          name: form.name,
          dateOfBirth: `${form.dateOfBirth}T00:00:00.000Z`,
          gender: form.gender,
          nationalIdRef: form.nationalIdRef,
          employerId: form.employerId,
          joiningDate: `${form.joiningDate}T00:00:00.000Z`,
          nomineeName: form.nomineeName,
          nomineeRelation: nomRelation,
          nomineeBankAccount: form.nomineeBankAccount,
          nomineePercent: 100,
          email: form.email
        });
      }
      setModal(false); setForm(emptyForm); load();
    } catch (err: any) {
      setError(err.response?.data?.error || err.response?.data?.message || err.message || 'Failed to process member.');
    } finally { setSaving(false); }
  };

  const generateUUID = () => {
    try {
      if (window.crypto && window.crypto.randomUUID) {
        return window.crypto.randomUUID();
      }
    } catch {}
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      var r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  };

  const openCreate = () => {
    setModalMode('create');
    setForm({ 
      ...emptyForm, 
      employerId: user?.role === 'Employer' ? (activeEmployers[0]?.employerId || '') : '',
      userId: generateUUID()
    });
    setModal(true);
  };
  const openSelfEnroll = () => { setModalMode('self-enroll'); setForm({ ...emptyForm, employerId: '' }); setModal(true); };
  const openEdit = (m: any) => {
    setModalMode('edit');
    const rawRelation = m.nomineeRelation || '';
    const hasRawRelation = rawRelation !== '';
    const isOtherRelation = hasRawRelation && !NOMINEE_RELATIONS.includes(rawRelation);
    setForm({
      memberId: m.memberId,
      membershipNumber: m.membershipNumber || '',
      name: m.name,
      dateOfBirth: m.dateOfBirth?.split('T')[0] || '',
      gender: m.gender || 'Male',
      nationalIdRef: m.nationalIdRef || '',
      employerId: m.employerId || '',
      joiningDate: m.joiningDate?.split('T')[0] || '',
      userId: m.userId || '',
      email: m.email || '',
      phone: m.phone || '',
      idType: 'aadhar',
      nomineeName: m.nomineeName || '',
      nomineeRelation: isOtherRelation ? 'Other' : rawRelation,
      nomineeRelationOther: isOtherRelation ? rawRelation : '',
      nomineeBankAccount: m.nomineeBankAccount || ''
    });
    setModal(true);
  };
  const openApprove = (m: any) => {
    setModalMode('approve');
    setForm({
      memberId: m.memberId,
      membershipNumber: '',
      name: m.name,
      dateOfBirth: m.dateOfBirth?.split('T')[0] || '',
      gender: m.gender || 'Male',
      nationalIdRef: m.nationalIdRef || '',
      employerId: m.employerId || '',
      joiningDate: m.joiningDate?.split('T')[0] || '',
      userId: m.userId || '',
      email: m.email || '',
      phone: m.phone || '',
      idType: 'aadhar',
      nomineeName: '',
      nomineeRelation: '',
      nomineeRelationOther: '',
      nomineeBankAccount: ''
    });
    setModal(true);
  };
  const handleReject = async (m: any) => {
    if (!window.confirm(`Are you sure you want to reject member ${m.name}?`)) return;
    try {
      await api.put(`/api/members/${m.memberId}/reject`);
      load();
    } catch (err: any) {
      alert(err.friendlyMessage || err.response?.data?.error || err.response?.data?.message || 'Failed to reject member.');
    }
  };

  const openDetail = async (m: any) => {
    setDetail(m); setDetailTab('accounts'); setFundAcc([]); setMemberContribs([]); setMemberLedger([]); setMemberClaims([]); setLoadDetail(true);
    try {
      const [a, c, l, cl] = await Promise.allSettled([
        api.get(`/api/members/${m.memberId}/fund-accounts`),
        api.get(`/api/members/${m.memberId}/contributions`),
        api.get(`/api/members/${m.memberId}/ledger`),
        api.get(`/api/members/${m.memberId}/claims`)
      ]);
      if (a.status === 'fulfilled') setFundAcc(a.value.data);
      if (c.status === 'fulfilled') setMemberContribs(c.value.data);
      if (l.status === 'fulfilled') setMemberLedger(l.value.data);
      if (cl.status === 'fulfilled') setMemberClaims(cl.value.data);
    } catch {}
    setLoadDetail(false);
  };

  const modalTitle = { create: 'Enroll New Member', edit: 'Edit Member', approve: 'Approve Member Profile', 'self-enroll': 'Self-Enroll Member' }[modalMode];

  return (
    <div className="page-body">
      <div className="page-header">
        <div className="page-header-left">
          <div className="page-title">Members</div>
          <div className="page-desc">{members.length} enrolled members</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {user?.role === 'Member' && (
            <button className="btn btn-outline" onClick={openSelfEnroll}>Self Enroll</button>
          )}
          {(isAdminOrFundAdmin || user?.role === 'Employer') && (
            <button className="btn btn-primary" onClick={openCreate}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              Enroll Member
            </button>
          )}
        </div>
      </div>

      <div className="table-card">
        <div className="table-header">
          <span className="table-title">All Members</span>
          <div className="topbar-search" style={{ height: 30 }}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-muted)' }}><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input placeholder="Search name or number…" value={search} onChange={e => setSearch(e.target.value)} style={{ width: 180 }} />
          </div>
        </div>
        {loading ? <div style={{ padding: 40 }}><div className="spinner" /></div> : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Membership No</th><th>Name</th><th>Employer</th>
                  <th>Joining Date</th><th>Status</th><th style={{ width: 220 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr><td colSpan={6} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>No members found</td></tr>
                ) : filtered.map(m => {
                  const isPending = m.membershipNumber?.startsWith('PENDING') || m.status === 'Pending';
                  const isRejected = m.membershipNumber?.startsWith('REJECTED') || m.status === 'Rejected';
                  return (
                    <tr key={m.memberId}>
                      <td className="mono" style={{ color: isPending ? 'var(--alert)' : isRejected ? 'var(--danger)' : '' }}>
                        {isPending ? 'Pending Approval' : isRejected ? 'Rejected' : m.membershipNumber}
                      </td>
                      <td className="bold">{m.name}</td>
                      <td>{m.employerName}</td>
                      <td>{formatDate(m.joiningDate)}</td>
                      <td>
                        <StatusBadge s={m.status} />
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, width: 'max-content' }}>
                          <button className="btn btn-sm btn-outline" onClick={() => openDetail(m)}>View</button>
                          {isPending && isAdminOrFundAdmin && (
                            <>
                              <button className="btn btn-sm btn-success" onClick={() => openApprove(m)}>Approve</button>
                              <button className="btn btn-sm btn-danger" onClick={() => handleReject(m)}>Reject</button>
                            </>
                          )}
                          {!isPending && !isRejected && isAdminOrFundAdmin && (
                            <button className="btn btn-sm btn-outline" onClick={() => openEdit(m)}>Edit</button>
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

      {/* Create / Edit / Approve / Self-Enroll Modal */}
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
              <span className="modal-title" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)' }}>{modalTitle}</span>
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
                {error && <div className="login-error" style={{ marginBottom: 16 }}>{error}</div>}
                {modalMode === 'approve' && (
                  <div style={{ padding: '12px 16px', background: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.2)', borderRadius: 8, marginBottom: 20 }}>
                    <p style={{ margin: 0, fontSize: 14, color: 'var(--text)' }}>
                      Reviewing <strong>{form.name}</strong>. Assign a Membership Number to approve.
                    </p>
                  </div>
                )}
                <div className="form-grid">
                  {modalMode === 'approve' && (
                    <div className="form-group" style={{ marginBottom: 16 }}>
                      <label className="form-label">Membership Number *</label>
                      <input 
                        className="form-input" 
                        maxLength={7}
                        placeholder="e.g., MEM1234" 
                        value={form.membershipNumber} 
                        onChange={e => setForm({ ...form, membershipNumber: e.target.value.toUpperCase() })} 
                        required 
                      />
                    </div>
                  )}
                  {modalMode !== 'approve' && (
                    <>
                      {/* Name input - Only Alphabets and Spaces */}
                      <div className="form-group" style={{ marginBottom: 16 }}>
                        <label className="form-label">Full Name *</label>
                        <input 
                          className="form-input" 
                          placeholder="Full name" 
                          value={form.name} 
                          onChange={e => setForm({ ...form, name: e.target.value.replace(/[^a-zA-Z\s]/g, '') })} 
                          required 
                        />
                      </div>
                      <div className="form-group" style={{ marginBottom: 16 }}>
                        <label className="form-label">Email Address *</label>
                        <input className="form-input" type="email" placeholder="e.g. employee@company.com" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} required />
                      </div>
                      {modalMode === 'create' && (
                        /* Membership Number input - Max 7 chars, Uppercase */
                        <div className="form-group" style={{ marginBottom: 16 }}>
                          <label className="form-label">Membership Number *</label>
                          <input 
                            className="form-input" 
                            maxLength={7}
                            placeholder="e.g., MEM1234" 
                            value={form.membershipNumber} 
                            onChange={e => setForm({ ...form, membershipNumber: e.target.value.toUpperCase() })} 
                            required 
                          />
                        </div>
                      )}
                      {/* Date of Birth - max set to today */}
                      <div className="form-group" style={{ marginBottom: 16 }}>
                        <label className="form-label">Date of Birth *</label>
                        <input 
                          className="form-input" 
                          type="date" 
                          max={todayStr}
                          value={form.dateOfBirth} 
                          onChange={e => setForm({ ...form, dateOfBirth: e.target.value })} 
                          required 
                        />
                      </div>
                      <div className="form-group" style={{ marginBottom: 16 }}>
                        <label className="form-label">Gender</label>
                        <select className="form-input" value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })}>
                          <option>Male</option><option>Female</option><option>Other</option>
                        </select>
                      </div>
                      {/* Phone Number - Max 10 digits */}
                      <div className="form-group" style={{ marginBottom: 16 }}>
                        <label className="form-label">Phone Number</label>
                        <input 
                          className="form-input" 
                          type="tel" 
                          maxLength={10}
                          placeholder="e.g. 9876543210" 
                          value={form.phone} 
                          onChange={e => setForm({ ...form, phone: e.target.value.replace(/\D/g, '') })} 
                        />
                      </div>
                      <div className="form-group" style={{ marginBottom: 16 }}>
                        <label className="form-label">National ID</label>
                        <div style={{ display: 'flex', gap: 24, marginTop: 8, marginBottom: 10 }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                            <input
                              type="radio"
                              name="idType"
                              checked={form.idType === 'aadhar'}
                              onChange={() => setForm({ ...form, idType: 'aadhar', nationalIdRef: '' })}
                            />
                            <span>Aadhar</span>
                          </label>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                            <input
                              type="radio"
                              name="idType"
                              checked={form.idType === 'pan'}
                              onChange={() => setForm({ ...form, idType: 'pan', nationalIdRef: '' })}
                            />
                            <span>PAN</span>
                          </label>
                        </div>
                        <input
                          className="form-input"
                          maxLength={form.idType === 'aadhar' ? 12 : 10}
                          placeholder={form.idType === 'aadhar' ? 'Enter 12-digit Aadhar' : 'e.g. AAAPK1234C'}
                          value={form.nationalIdRef}
                          onChange={e => {
                            const raw = e.target.value;
                            const cleaned = form.idType === 'aadhar'
                              ? raw.replace(/\D/g, '').slice(0, 12)
                              : raw.toUpperCase().slice(0, 10);
                            setForm({ ...form, nationalIdRef: cleaned });
                          }}
                        />
                        {form.nationalIdRef.trim() && !(form.idType === 'aadhar' ? AADHAR_PATTERN : PAN_PATTERN).test(form.nationalIdRef.trim()) && (
                          <div style={{ fontSize: 12, color: 'var(--danger, #dc2626)', marginTop: 6 }}>
                            {form.idType === 'aadhar'
                              ? 'Aadhar must be exactly 12 digits.'
                              : 'PAN must be 10 characters: 5 letters, 4 digits, 1 letter (e.g. AAAPK1234C).'}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                  
                  {/* FILTERED EMPLOYER DROPDOWN */}
                  <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 16 }}>
                    <label className="form-label">Employer *</label>
                    <select className="form-input" value={form.employerId} onChange={e => setForm({ ...form, employerId: e.target.value })} required disabled={user?.role === 'Employer'}>
                      <option value="">Select corporation</option>
                      {activeEmployers.map(emp => (
                        <option key={emp.employerId} value={emp.employerId}>{emp.companyName}</option>
                      ))}
                    </select>
                  </div>

                  {modalMode !== 'approve' && (
                    /* Joining Date - max set to today */
                    <div className="form-group" style={{ marginBottom: 16 }}>
                      <label className="form-label">Joining Date *</label>
                      <input 
                        className="form-input" 
                        type="date" 
                        max={todayStr}
                        value={form.joiningDate} 
                        onChange={e => setForm({ ...form, joiningDate: e.target.value })} 
                        required 
                      />
                    </div>
                  )}
                  {modalMode === 'create' && form.employerId && (
                    <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 16 }}>
                      <label className="form-label">Employer Info / Portal Details</label>
                      <div style={{
                        background: 'var(--input-bg)',
                        border: '1px dashed var(--accent)',
                        borderRadius: 8,
                        padding: '14px 16px',
                        fontSize: 13,
                        color: 'var(--text-primary)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        lineHeight: 1.5,
                        boxShadow: 'var(--shadow-sm)'
                      }}>
                        <PortalCodeIcon size={20} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                        <div>
                          <div style={{ fontWeight: 600 }}>
                            Portal Code: <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{getPortalCode(employers.find(e => e.employerId === form.employerId))}</span>
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                            Employer Representative: <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{repsLoading ? '...' : employerReps.map(r => r.name).join(', ') || '—'}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {(modalMode === 'create' || modalMode === 'edit' || modalMode === 'self-enroll') && (
                    <div style={{ gridColumn: '1 / -1', padding: 16, background: 'var(--bg)', border: '1px solid var(--card-border)', borderRadius: 10, marginTop: 12 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 12 }}>Nominee Details *</div>
                      
                      {/* Nominee Name Input - Alphabets and Spaces Only */}
                      <div className="form-group" style={{ marginBottom: 12 }}>
                        <label className="form-label">Nominee Name *</label>
                        <input 
                          className="form-input" 
                          placeholder="e.g. Jane Doe" 
                          value={form.nomineeName} 
                          onChange={e => setForm({ ...form, nomineeName: e.target.value.replace(/[^a-zA-Z\s]/g, '') })} 
                          required 
                        />
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <div className="form-group">
                          <label className="form-label">Relationship *</label>
                          <select className="form-input" value={form.nomineeRelation} onChange={e => setForm({ ...form, nomineeRelation: e.target.value })} required>
                            <option value="">Select relation...</option>
                            <option>Spouse</option>
                            <option>Child</option>
                            <option>Parent</option>
                            <option>Sibling</option>
                            <option>Other</option>
                          </select>
                          {form.nomineeRelation === 'Other' && (
                            <input
                              className="form-input"
                              style={{ marginTop: 8 }}
                              placeholder="Specify relationship"
                              value={form.nomineeRelationOther}
                              onChange={e => setForm({ ...form, nomineeRelationOther: e.target.value })}
                              required
                            />
                          )}
                        </div>
                        {/* Nominee Bank Account - Max 13 digits */}
                        <div className="form-group">
                          <label className="form-label">Nominee Bank Account *</label>
                          <input 
                            className="form-input" 
                            maxLength={13}
                            placeholder="e.g. 1234567890123" 
                            value={form.nomineeBankAccount} 
                            onChange={e => setForm({ ...form, nomineeBankAccount: e.target.value.replace(/\D/g, '') })} 
                            required 
                          />
                        </div>
                      </div>
                    </div>
                  )}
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
                  {saving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : modalTitle}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Member Detail Modal */}
      {detailMember && createPortal(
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
          onClick={e => e.target === e.currentTarget && setDetail(null)}
        >
          <div 
            className="modal" 
            style={{ 
              maxWidth: '720px',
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
              <span className="modal-title" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)' }}>Member Detail — {detailMember.name}</span>
              <button 
                className="icon-btn" 
                onClick={() => setDetail(null)}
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
              {/* Member Info */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 20, padding: 16, background: 'var(--bg)', borderRadius: 8, border: '1px solid var(--card-border)' }}>
                <div><div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 2 }}>Membership Number</div><div className="mono" style={{ fontWeight: 600 }}>{detailMember.membershipNumber}</div></div>
                <div><div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 2 }}>Status</div><StatusBadge s={detailMember.status} /></div>
                <div><div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 2 }}>Employer</div><div>{detailMember.employerName || '—'}</div></div>
                <div><div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 2 }}>Joining Date</div><div>{formatDate(detailMember.joiningDate)}</div></div>
              </div>

              {/* Sub-tabs */}
              <div style={{ display: 'flex', gap: 4, marginBottom: 16, borderBottom: '2px solid var(--card-border)' }}>
                {['accounts', 'contributions', 'ledger', 'claims'].map(t => (
                  <button key={t} onClick={() => setDetailTab(t)} style={{
                    padding: '8px 16px', background: 'none', border: 'none', textTransform: 'capitalize',
                    borderBottom: detailTab === t ? '2px solid var(--primary)' : '2px solid transparent',
                    color: detailTab === t ? 'var(--primary)' : 'var(--text-muted)',
                    fontWeight: detailTab === t ? 600 : 400, cursor: 'pointer', fontSize: 13, marginBottom: -2
                  }}>{t}</button>
                ))}
              </div>

              {loadingDetail ? <div style={{ padding: 20, textAlign: 'center' }}><div className="spinner" /></div> : (
                <>
                  {detailTab === 'accounts' && (
                    fundAccounts.length === 0 ? (
                      <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>No fund accounts found.</div>
                    ) : fundAccounts.map(acc => (
                      <div key={acc.accountId} style={{ border: '1px solid var(--card-border)', borderRadius: 10, padding: 16, marginBottom: 12 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                          <div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Account ID</div><div className="mono" style={{ fontSize: 11 }}>{acc.accountId}</div></div>
                          <div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Scheme</div><div style={{ fontWeight: 600 }}>{acc.schemeName || '—'}</div></div>
                          <div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Total Balance</div><div style={{ fontSize: 20, fontWeight: 700, color: 'var(--primary)' }}>{formatINR(acc.totalBalance ?? 0)}</div></div>
                          <div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Vesting %</div><div style={{ fontWeight: 600 }}>{acc.vestingPercent ?? 0}%</div></div>
                          <div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Employee Contribution</div><div>{formatINR(acc.employeeContributionBalance ?? 0)}</div></div>
                          <div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Employer Contribution</div><div>{formatINR(acc.employerContributionBalance ?? 0)}</div></div>
                          <div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Interest Earned</div><div style={{ color: 'var(--success)' }}>{formatINR(acc.interestAccrued ?? 0)}</div></div>
                        </div>
                      </div>
                    ))
                  )}

                  {detailTab === 'contributions' && (
                    <div className="table-wrap">
                      <table>
                        <thead><tr><th>Period</th><th style={{ textAlign: 'right' }}>Employee (₹)</th><th style={{ textAlign: 'right' }}>Employer (₹)</th><th>Date</th></tr></thead>
                        <tbody>
                          {memberContribs.length === 0
                            ? <tr><td colSpan={4} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>No contributions</td></tr>
                            : memberContribs.map((c, i) => (
                              <tr key={c.contributionId || i}>
                                <td className="bold">{c.period}</td>
                                <td style={{ textAlign: 'right' }} className="amount">{formatINR(c.employeeAmount ?? 0)}</td>
                                <td style={{ textAlign: 'right' }} className="amount">{formatINR(c.employerAmount ?? 0)}</td>
                                <td>{formatDate(c.postedDate)}</td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {detailTab === 'ledger' && (
                    <div className="table-wrap">
                      <table>
                        <thead><tr><th>Date</th><th>Type</th><th>Description</th><th style={{ textAlign: 'right' }}>Amount (₹)</th><th style={{ textAlign: 'right' }}>Balance (₹)</th></tr></thead>
                        <tbody>
                          {memberLedger.length === 0
                            ? <tr><td colSpan={5} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>No ledger entries</td></tr>
                            : memberLedger.map((e, i) => (
                              <tr key={e.entryId || i}>
                                <td>{formatDate(e.entryDate)}</td>
                                <td><span className={`badge ${String(e.entryType).includes('Credit') ? 'badge-green' : 'badge-red'}`}>{String(e.entryType).includes('Credit') ? 'Credit' : 'Debit'}</span></td>
                                <td style={{ fontSize: 12 }}>{String(e.entryType).replace(/([A-Z])/g, ' $1').trim()}</td>
                                <td style={{ textAlign: 'right' }} className="amount">{formatINR(e.amount)}</td>
                                <td style={{ textAlign: 'right' }} className="amount bold">{formatINR(e.balanceAfter || 0)}</td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {detailTab === 'claims' && (
                    <div className="table-wrap">
                      <table>
                        <thead><tr><th>Type</th><th style={{ textAlign: 'right' }}>Amount (₹)</th><th>Date</th><th>Status</th></tr></thead>
                        <tbody>
                          {memberClaims.length === 0
                            ? <tr><td colSpan={4} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>No claims</td></tr>
                            : memberClaims.map((c, i) => (
                              <tr key={c.claimId || i}>
                                <td className="bold">{c.claimType}</td>
                                <td style={{ textAlign: 'right' }} className="amount">{formatINR(c.eligibleAmount ?? 0)}</td>
                                <td>{formatDate(c.claimDate)}</td>
                                <td><span className={`badge ${c.status === 'Disbursed' ? 'badge-green' : c.status === 'Rejected' ? 'badge-red' : 'badge-amber'}`}>{c.status}</span></td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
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
              <button className="btn btn-outline" onClick={() => setDetail(null)}>Close</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}