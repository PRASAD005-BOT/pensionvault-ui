import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import api from '../api';
import { useAuth } from '../context';

const CloseIcon = (): JSX.Element => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
  </svg>
);

interface UserItem {
  userId: string;
  name: string;
  email: string;
  role: string;
  status?: string;
  isActive?: boolean;
  organisationId?: string;
  employeeId?: string;
}

interface RegisterUserForm {
  name: string;
  email: string;
  password: string;
  role: string;
  phone: string;
  employeeId: string;
  organisationId: string;
}

const emptyForm: RegisterUserForm = {
  name: '',
  email: '',
  password: '',
  role: 'Admin',
  phone: '',
  employeeId: '',
  organisationId: '',
};

export default function Users(): JSX.Element {
  const { user } = useAuth();
  const [users, setUsers] = useState<UserItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [showModal, setModal] = useState<boolean>(false);
  const [form, setForm] = useState<RegisterUserForm>(emptyForm);
  const [showPwd, setShowPwd] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [err, setErr] = useState<string>('');
  const [success, setSuccess] = useState<string>('');
  const [employers, setEmployers] = useState<any[]>([]);

  const isAdmin = user?.role === 'Admin' || user?.role === 'FundAdmin';

  const loadUsers = async () => {
    setLoading(true);
    try {
      // FETCH USERS AND EMPLOYERS SIMULTANEOUSLY TO CROSS-REFERENCE COMPANY STATUS
      const [uRes, eRes] = await Promise.all([
        api.get('/api/users'),
        api.get('/api/employers?activeOnly=false').catch(() => ({ data: [] }))
      ]);

      const empList = Array.isArray(eRes.data) ? eRes.data : [];
      
      // Build a set of inactive/deactivated organization GUIDs
      const inactiveOrgIds = new Set(
        empList
          .filter(emp => {
            const s = String(emp.status).trim().toLowerCase();
            return s === 'deregistered' || s === 'deactive' || s === 'defaulter' || s === '1' || s === '2' || s === 'disabled';
          })
          .map(emp => String(emp.employerId).toLowerCase())
      );

      // Map users and automatically override status if their linked company is deactivated
      const mappedUsers = uRes.data.map((u: UserItem) => {
        const isOrgInactive = u.organisationId && inactiveOrgIds.has(String(u.organisationId).toLowerCase());
        if (isOrgInactive) {
          return { ...u, status: 'Deactive', isActive: false };
        }
        return u;
      });

      setUsers(mappedUsers);
      setEmployers(empList);
    } catch (error) {
      console.error('Failed to load users', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      loadUsers();
    }
  }, [isAdmin]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setSuccess('');
    const MEMBERSHIP_PATTERN = /^[A-Z]{3}[0-9]{4}$/;
    if (form.employeeId.trim() && !MEMBERSHIP_PATTERN.test(form.employeeId.trim())) {
      setErr('Employee ID / Employer Code must be exactly 3 letters followed by 4 digits (e.g. EMP1234).');
      return;
    }

    if (form.organisationId.trim()) {
      const GUID_PATTERN = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
      if (!GUID_PATTERN.test(form.organisationId.trim())) {
        setErr('Organisation ID must be a valid GUID (e.g. 12345678-abcd-1234-abcd-1234567890ab).');
        return;
      }
    }

    setSaving(true);

    try {
      const payload = {
        name: form.name,
        email: form.email,
        password: form.password,
        role: form.role,
        phone: form.phone || null,
        organisationId: form.organisationId ? form.organisationId : null,
        employeeId: form.employeeId || null,
      };

      await api.post('/api/auth/register', payload);
      setSuccess(`User "${form.name}" registered successfully as ${form.role}!`);
      setForm(emptyForm);
      setShowPwd(false);
      setModal(false);
      loadUsers();
    } catch (error: any) {
      let friendly = 'Failed to register new user.';
      if (error.response?.data?.errors) {
        const firstKey = Object.keys(error.response.data.errors)[0];
        const firstErr = error.response.data.errors[firstKey];
        friendly = Array.isArray(firstErr) ? firstErr[0] : String(firstErr);
      } else if (error.response?.data?.message) {
        friendly = error.response.data.message;
      } else if (error.response?.data?.error) {
        friendly = error.response.data.error;
      }
      setErr(friendly);
    } finally {
      setSaving(false);
    }
  };

  const getRoleBadgeClass = (role: string): string => {
    switch (role) {
      case 'Admin': return 'badge-red';
      case 'FundAdmin': return 'badge-purple';
      case 'Compliance': return 'badge-amber';
      case 'InvestmentOfficer': return 'badge-blue';
      case 'Employer': return 'badge-green';
      default: return 'badge-gray';
    }
  };

  const isUserActive = (u: UserItem): boolean => {
    if (typeof u.isActive === 'boolean') return u.isActive;
    if (u.status !== undefined && u.status !== null) {
      const s = String(u.status).trim().toLowerCase();
      return s === 'active' || s === '0' || s === 'true';
    }
    return true;
  };

  if (!isAdmin) {
    return (
      <div className="page-body" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <div style={{ textAlign: 'center' }}>
          <h2>Access Denied</h2>
          <p style={{ color: 'var(--text-muted)' }}>You do not have permission to view this page.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page-body">
      <div className="page-header">
        <div className="page-header-left">
          <div className="page-title">User Management</div>
          <div className="page-desc">Create and view system administrators, investment/compliance officers, and members.</div>
        </div>
        <button className="btn btn-primary" onClick={() => setModal(true)}>
          + Create User
        </button>
      </div>

      {success && (
        <div style={{ background: 'rgba(34, 197, 94, 0.1)', border: '1px solid var(--success)', color: 'var(--success)', padding: '12px 16px', borderRadius: 'var(--radius-md)', marginBottom: 20, fontSize: 13, fontWeight: 500 }}>
          {success}
        </div>
      )}

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0' }}>
          <div className="spinner"></div>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <table className="table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Linked Org ID / Employee ID</th>
              </tr>
            </thead>
            <tbody>
              {users.map(u => {
                const active = isUserActive(u);
                return (
                  <tr key={u.userId}>
                    <td style={{ fontWeight: 600 }}>{u.name}</td>
                    <td>{u.email}</td>
                    <td>
                      <span className={`badge ${getRoleBadgeClass(u.role)}`}>
                        {u.role}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${active ? 'badge-green' : 'badge-red'}`}>
                        {active ? 'Active' : 'Deactive'}
                      </span>
                    </td>
                    <td style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                      {u.organisationId || u.employeeId ? (
                        <>
                          {u.organisationId && <div>Org: {u.organisationId}</div>}
                          {u.employeeId && <div>Emp: {u.employeeId}</div>}
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Create User Modal */}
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
                Create User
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

            <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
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
                    <label className="form-label">Full Name *</label>
                    <input className="form-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Enter full name" required />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Email Address *</label>
                    <input className="form-input" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="email@example.com" required />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
                  <div className="form-group">
                    <label className="form-label">Password *</label>
                    <div style={{ position: 'relative' }}>
                      <input 
                        className="form-input" 
                        type={showPwd ? 'text' : 'password'} 
                        value={form.password} 
                        onChange={e => setForm({ ...form, password: e.target.value })} 
                        placeholder="Min 6 characters" 
                        required 
                        style={{ paddingRight: 42 }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPwd(s => !s)}
                        style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 0, display: 'flex', alignItems: 'center', lineHeight: 1 }}
                        tabIndex={-1}
                      >
                        {showPwd
                          ? <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                          : <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                        }
                      </button>
                    </div>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Role *</label>
                    <select className="form-input" value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}>
                      <option value="Admin">Admin</option>
                      <option value="FundAdmin">FundAdmin</option>
                      <option value="Compliance">Compliance</option>
                      <option value="InvestmentOfficer">Investment Officer</option>
                    </select>
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: 16 }}>
                  <label className="form-label">Phone Number *</label>
                  <input 
                    className="form-input" 
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={form.phone} 
                    onChange={e => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} 
                    placeholder="10-digit mobile number" 
                    required
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 16 }}>
                  <label className="form-label">Organisation ID (Optional)</label>
                  <input
                    className="form-input"
                    value={form.organisationId}
                    onChange={e => setForm({ ...form, organisationId: e.target.value })}
                    placeholder="e.g. 5F6E1289-..."
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 16 }}>
                  <label className="form-label">Employee ID / Employer Code (Optional)</label>
                  <input
                    className="form-input"
                    maxLength={7}
                    placeholder="e.g. EMP1234"
                    value={form.employeeId}
                    onChange={e => {
                      const raw = e.target.value.toUpperCase();
                      let formatted = '';
                      for (let i = 0; i < raw.length; i++) {
                        const char = raw[i];
                        if (i < 3) {
                          if (/[A-Z]/.test(char)) formatted += char;
                        } else {
                          if (/[0-9]/.test(char)) formatted += char;
                        }
                      }
                      setForm({ ...form, employeeId: formatted });
                    }}
                  />
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Must be 3 letters followed by 4 numbers.</div>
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
                  {saving ? 'Creating...' : 'Create User'}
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