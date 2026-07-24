import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import api from '../api';
import { useAuth } from '../context';
import { Employer } from '../types';

const CloseIcon = (): JSX.Element => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
  </svg>
);

/** Inline copy-to-clipboard icon button. Shows a green check for 2s after copying. */
const CopyButton = ({ value, color = 'var(--accent)' }: { value: string; color?: string }): JSX.Element => {
  const [copied, setCopied] = React.useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? 'Copied!' : 'Copy'}
      aria-label={copied ? 'Copied' : 'Copy'}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'transparent',
        border: 'none',
        padding: 0,
        cursor: 'pointer',
        color: copied ? 'var(--success)' : color,
        flexShrink: 0,
        lineHeight: 0,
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

interface EmployerForm {
  employerCode: string;
  companyName: string;
  registrationNumber: string;
  industry: string;
  remittanceFrequency: string | number;
  contactEmail: string;
  contactPhone: string;
  portalJoinCode: string;
  status: 'Active' | 'Deactive';
}

const emptyForm: EmployerForm = {
  employerCode: '', 
  companyName: '', 
  registrationNumber: '', 
  industry: '',
  remittanceFrequency: 0, 
  contactEmail: '', 
  contactPhone: '', 
  portalJoinCode: '', 
  status: 'Active',
};

export default function Employers(): JSX.Element {
  const { user } = useAuth();
  const [employers, setEmployers] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [showModal, setModal] = useState<boolean>(false);
  const [editTarget, setEditTarget] = useState<Employer | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');
  const [showRemittances, setShowRemittances] = useState<Employer | null>(null);
  const [empRemittances, setEmpRemittances] = useState<any[]>([]);
  const [remitLoading, setRemitLoading] = useState<boolean>(false);

  const [form, setForm] = useState<EmployerForm>(emptyForm);

  const isAdmin = user?.role === 'Admin' || user?.role === 'FundAdmin';

  const load = () => {
    setLoading(true);
    const endpoint = user?.role === 'Employer' ? '/api/employers/me' : '/api/employers?activeOnly=false';
    api.get(endpoint)
      .then(r => {
        const rawData = user?.role === 'Employer' ? [r.data] : r.data;
        setEmployers(Array.isArray(rawData) ? rawData : []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const openAddEmployer = () => {
    setError('');
    setEditTarget(null);
    setForm(emptyForm);
    setModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault(); 
    setSaving(true); 
    setError('');
    try {
      // Validate email format — TLD must be at least 3 chars (rejects incomplete ones like .co / .in)
      const emailPattern = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{3,}$/;
      if (form.contactEmail && !emailPattern.test(form.contactEmail.trim())) {
        setError('Please enter a valid email address with a complete domain (e.g., hr@company.com).');
        setSaving(false);
        return;
      }

      // Validate phone length (if provided)
      if (form.contactPhone && String(form.contactPhone).replace(/\D/g, '').length !== 10) {
        setError('Please enter a valid 10-digit contact phone number.');
        setSaving(false);
        return;
      }

      const code = form.portalJoinCode || Math.floor(100000 + Math.random() * 900000).toString();
      const contactDetails = JSON.stringify({
        email: form.contactEmail,
        phone: form.contactPhone,
        portalJoinCode: code
      });

      const backendStatus = form.status === 'Active' ? 'Active' : 'Deregistered';
      const freqString = Number(form.remittanceFrequency) === 1 ? 'Quarterly' : 'Monthly';

      if (editTarget) {
        await api.put(`/api/employers/${editTarget.employerId}`, {
          companyName: form.companyName.trim(),
          registrationNumber: form.registrationNumber.trim(),
          industry: form.industry.trim(),
          remittanceFrequency: freqString,
          contactDetails,
          status: backendStatus
        });
      } else {
        const res = await api.post('/api/employers', {
          employerCode: form.employerCode.trim(),
          companyName: form.companyName.trim(),
          registrationNumber: form.registrationNumber.trim(),
          industry: form.industry.trim(),
          remittanceFrequency: freqString,
          contactDetails
        });
        setSuccessMsg(`Employer registered successfully with Employer ID: ${res.data.employerCode || res.data.employerId}`);
        setTimeout(() => setSuccessMsg(''), 8000);
      }
      setModal(false);
      setEditTarget(null);
      setForm(emptyForm);
      load();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to save employer.');
    } finally { 
      setSaving(false); 
    }
  };

  const openEdit = (emp: Employer) => {
    setError('');
    setEditTarget(emp);
    let email = '';
    let phone = '';
    let code = '';
    try {
      const parsed = JSON.parse((emp as any).contactDetails);
      email = parsed.email || '';
      phone = parsed.phone || '';
      code = parsed.portalJoinCode || '';
    } catch {
      const parts = ((emp as any).contactDetails || '').split(',').map((s: string) => s.trim());
      email = parts[0] || '';
      phone = parts[1] || '';
    }

    const rawStatus = String((emp as any).status);
    const isDeactive = rawStatus === 'Deregistered' || rawStatus === 'Deactive' || rawStatus === '2' || rawStatus === 'Defaulter' || rawStatus === 'Disabled';

    const rawFreq = (emp as any).remittanceFrequency;
    const freqNum = typeof rawFreq === 'string' ? (rawFreq === 'Quarterly' ? 1 : 0) : Number(rawFreq ?? 0);

    // sanitize phone from parsed contact details: keep only digits and last 10 if longer
    try {
      const onlyDigits = phone ? String(phone).replace(/\D/g, '') : '';
      if (onlyDigits) phone = onlyDigits.length > 10 ? onlyDigits.slice(-10) : onlyDigits;
    } catch { phone = phone; }

    setForm({
      employerCode: (emp as any).employerCode || '',
      companyName: emp.companyName || '',
      registrationNumber: emp.registrationNumber || '',
      industry: (emp as any).industry || '',
      remittanceFrequency: freqNum,
      contactEmail: email,
      contactPhone: phone,
      portalJoinCode: code,
      status: isDeactive ? 'Deactive' : 'Active'
    });
    setModal(true);
  };

  const openRemittances = async (emp: Employer) => {
    setShowRemittances(emp);
    setEmpRemittances([]);
    setRemitLoading(true);
    try {
      const res = await api.get(`/api/employers/${emp.employerId}/remittances`);
      setEmpRemittances(Array.isArray(res.data) ? res.data : []);
    } catch { 
      setEmpRemittances([]); 
    }
    setRemitLoading(false);
  };

  const isEmployerActive = (s: string | number) => {
    if (s === null || s === undefined) return false;
    const str = String(s).trim().toLowerCase();
    return str === 'active' || str === '0';
  };

  const getFreqName = (f: string | number) => typeof f === 'number' ? { 0: 'Monthly', 1: 'Quarterly' }[f] || f : f;
  
  const formatContact = (str: string) => {
    if (!str) return '—';
    try {
      const obj = JSON.parse(str);
      const filtered = { email: obj.email, phone: obj.phone };
      return Object.values(filtered).filter(Boolean).join(' • ');
    } catch { 
      return str; 
    }
  };

  const getFallbackCode = (guid: string) => {
    if (!guid) return '123456';
    let sum = 0;
    for (let i = 0; i < guid.length; i++) sum += guid.charCodeAt(i);
    return String(100000 + (sum % 900000));
  };

  const getPortalCode = (emp: any) => {
    if (!emp.contactDetails) return getFallbackCode(emp.employerId);
    try {
      const obj = JSON.parse(emp.contactDetails);
      return obj.portalJoinCode || getFallbackCode(emp.employerId);
    } catch {
      return getFallbackCode(emp.employerId);
    }
  };

  return (
    <div className="page-body">
      <div className="page-header">
        <div className="page-header-left">
          <div className="page-title">Employers</div>
          <div className="page-desc">Manage registered companies and entities</div>
        </div>
        {isAdmin && (
          <button className="btn btn-primary" onClick={openAddEmployer}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Add Employer
          </button>
        )}
      </div>

      {successMsg && (
        <div style={{ padding: '12px 16px', background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: 8, color: 'var(--success)', fontWeight: 600, marginBottom: 16 }}>
          ✓ {successMsg}
        </div>
      )}

      {loading ? (
        <div style={{ padding: 80 }}><div className="spinner" /></div>
      ) : employers.length === 0 ? (
        <div className="empty-state">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>
          <p>No employers registered.</p>
        </div>
      ) : (
        <div className="table-card">
          <div className="table-header"><span className="table-title">Registered Employers ({employers.length})</span></div>
          <div className="table-wrap">
            <table className="table-centered">
              <thead>
                <tr>
                  <th>Company Name</th><th>Reg No</th><th>Industry</th>
                  <th>Contact</th><th>Remittance Freq</th><th>Members</th>
                  <th>Status</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {employers.map(emp => {
                  const active = isEmployerActive(emp.status);
                  return (
                    <tr key={emp.employerId}>
                      <td className="bold">
                        <div>{emp.companyName}</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                          <div style={{
                            display: 'flex',
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 6,
                            whiteSpace: 'nowrap',
                            background: 'var(--card-border)',
                            borderRadius: 4,
                            padding: '3px 8px',
                            fontSize: 10,
                            color: 'var(--text-secondary)',
                            border: '1px solid var(--card-border)'
                          }}>
                            <span className="mono" style={{ userSelect: 'all', whiteSpace: 'nowrap' }}>ID: {emp.employerCode || emp.employerId}</span>
                            <CopyButton value={emp.employerCode || emp.employerId} color="var(--accent)" />
                          </div>
                          {(isAdmin || user?.role === 'Employer') && (
                            <div style={{
                              display: 'flex',
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 6,
                              whiteSpace: 'nowrap',
                              background: 'rgba(245,158,11,0.1)',
                              borderRadius: 4,
                              padding: '3px 8px',
                              fontSize: 10,
                              color: 'var(--warning)',
                              border: '1px solid rgba(245,158,11,0.2)'
                            }}>
                              <span className="mono" style={{ whiteSpace: 'nowrap' }}>Portal Code: <strong>{getPortalCode(emp)}</strong></span>
                              <CopyButton value={getPortalCode(emp)} color="var(--warning)" />
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="mono">{emp.registrationNumber}</td>
                      <td>{emp.industry || '—'}</td>
                      <td>
                        {(() => {
                          try {
                            const obj = JSON.parse(emp.contactDetails || '{}');
                            return (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                {obj.email && <div>{obj.email}</div>}
                                {obj.phone && <div>{obj.phone}</div>}
                              </div>
                            );
                          } catch {
                            return emp.contactDetails || '—';
                          }
                        })()}
                      </td>
                      <td>{getFreqName(emp.remittanceFrequency)}</td>
                      <td>{emp.enrolledMemberCount ?? '—'}</td>
                      <td>
                        <span className={`badge ${active ? 'badge-green' : 'badge-red'}`}>
                          {active ? 'Active' : 'Deactive'}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          <button className="btn btn-sm btn-outline" onClick={() => openRemittances(emp)}>Remittances</button>
                          {isAdmin && <button className="btn btn-sm btn-outline" onClick={() => openEdit(emp)}>Edit</button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Employer Modal */}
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
                {editTarget ? 'Edit Employer' : 'Register Employer'}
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
                {error && <div className="login-error" style={{ marginBottom: 16 }}>{error}</div>}
                
                <div className="form-group" style={{ marginBottom: 16 }}>
                  <label className="form-label">Employer ID *</label>
                  <input
                    className="form-input mono"
                    required
                    disabled={!!editTarget}
                    value={editTarget ? ((editTarget as any).employerCode || '—') : form.employerCode}
                    onChange={e => setForm({ ...form, employerCode: e.target.value })}
                    placeholder="e.g. EMP-1001"
                    style={editTarget ? { opacity: 0.7 } : undefined}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 16 }}>
                  <label className="form-label">Company Name *</label>
                  <input 
                    className="form-input" 
                    required 
                    value={form.companyName} 
                    onChange={e => setForm({ ...form, companyName: e.target.value })} 
                    placeholder="e.g. Acme Ltd" 
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
                  <div className="form-group">
                    <label className="form-label">Registration No (CIN) *</label>
                    <input className="form-input" required value={form.registrationNumber} onChange={e => setForm({ ...form, registrationNumber: e.target.value })} placeholder="U74999MH..." />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Industry</label>
                    <input className="form-input" value={form.industry} onChange={e => setForm({ ...form, industry: e.target.value })} placeholder="Technology" />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
                  <div className="form-group">
                    <label className="form-label">Contact Email</label>
                    <input className="form-input" type="email" value={form.contactEmail} onChange={e => setForm({ ...form, contactEmail: e.target.value })} placeholder="hr@company.com" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Contact Phone</label>
                    <input
                      id="contact-phone"
                      className="form-input"
                      inputMode="tel"
                      maxLength={10}
                      value={form.contactPhone}
                      onChange={e => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                        setForm({ ...form, contactPhone: digits });
                      }}
                      placeholder="e.g. 9876543210"
                      title="Enter 10-digit phone number"
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
                  <div className="form-group">
                    <label className="form-label">Remittance Frequency</label>
                      <select className="form-input" value={form.remittanceFrequency} onChange={e => setForm({ ...form, remittanceFrequency: e.target.value })}>
                      <option value={0}>Monthly</option>
                      <option value={1}>Quarterly</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Portal Join Code (6-digit)</label>
                    <input
                      className="form-input"
                      maxLength={6}
                      placeholder="e.g. 123456"
                      value={form.portalJoinCode}
                      onChange={e => setForm({ ...form, portalJoinCode: e.target.value.replace(/\D/g, '') })}
                    />
                  </div>
                </div>
                
                {editTarget && (
                  <div className="form-group">
                    <label className="form-label">Status *</label>
                    <select 
                      className="form-input" 
                      value={form.status} 
                      onChange={e => setForm({ ...form, status: e.target.value as 'Active' | 'Deactive' })}
                    >
                      <option value="Active">Active</option>
                      <option value="Deactive">Deactive</option>
                    </select>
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
                  {saving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : editTarget ? 'Save Changes' : 'Register Employer'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Remittances Modal */}
      {showRemittances && createPortal(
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
          onClick={e => e.target === e.currentTarget && setShowRemittances(null)}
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
              <span className="modal-title" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)' }}>
                Remittances — {showRemittances.companyName}
              </span>
              <button 
                className="icon-btn" 
                onClick={() => setShowRemittances(null)}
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
              {remitLoading ? <div style={{ padding: 40, textAlign: 'center' }}><div className="spinner" /></div> : (
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Period</th><th style={{ textAlign: 'right' }}>Employee (₹)</th><th style={{ textAlign: 'right' }}>Employer (₹)</th><th style={{ textAlign: 'right' }}>Total (₹)</th><th>Status</th></tr></thead>
                    <tbody>
                      {empRemittances.length === 0
                        ? <tr><td colSpan={5} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>No remittances found for this employer.</td></tr>
                        : empRemittances.map((r, index) => (
                          <tr key={r.remittanceId || index}>
                            <td className="bold">{r.remittancePeriod}</td>
                            <td style={{ textAlign: 'right' }} className="amount">{(r.totalEmployeeShare ?? 0).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })}</td>
                            <td style={{ textAlign: 'right' }} className="amount">{(r.totalEmployerShare ?? 0).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })}</td>
                            <td style={{ textAlign: 'right' }} className="amount amount-positive bold">{(r.totalAmount ?? 0).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })}</td>
                            <td><span className={`badge ${r.status === 'Reconciled' || r.status === 1 ? 'badge-green' : 'badge-amber'}`}>{typeof r.status === 'number' ? ['Received', 'Reconciled', 'Shortfall', 'Default'][r.status] : r.status}</span></td>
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
              <button className="btn btn-outline" onClick={() => setShowRemittances(null)}>Close</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}