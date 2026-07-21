import React, { useEffect, useState } from 'react';
import api from '../api';
import { useAuth } from '../context';

const CloseIcon = (): JSX.Element => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
  </svg>
);

interface UserItem {
  userId: string;
  name: string;
  email: string;
  role: string;
  status: string;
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
  const [saving, setSaving] = useState<boolean>(false);
  const [err, setErr] = useState<string>('');
  const [success, setSuccess] = useState<string>('');

  const isAdmin = user?.role === 'Admin' || user?.role === 'FundAdmin';

  const loadUsers = async () => {
    setLoading(true);
    try {
      const response = await api.get('/api/users');
      setUsers(response.data);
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
      setModal(false);
      loadUsers();
    } catch (error: any) {
      setErr(error.response?.data?.message || 'Failed to register new user.');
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
              {users.map(u => (
                <tr key={u.userId}>
                  <td style={{ fontWeight: 600 }}>{u.name}</td>
                  <td>{u.email}</td>
                  <td>
                    <span className={`badge ${getRoleBadgeClass(u.role)}`}>
                      {u.role}
                    </span>
                  </td>
                  <td>
                    <span className={`badge ${u.status === 'Active' ? 'badge-green' : 'badge-gray'}`}>
                      {u.status}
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
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showModal && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setModal(false)}>
          <div className="modal">
            <div className="modal-head">
              <span className="modal-title">Create User</span>
              <button className="icon-btn" onClick={() => setModal(false)}><CloseIcon /></button>
            </div>
            <form onSubmit={handleRegister}>
              <div className="modal-body">
                {err && <div className="login-error" style={{ marginBottom: 16 }}>{err}</div>}
                <div className="form-grid">
                  <div className="form-group">
                    <label className="form-label">Full Name *</label>
                    <input className="form-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Enter full name" required />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Email Address *</label>
                    <input className="form-input" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="email@example.com" required />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Password *</label>
                    <input className="form-input" type="password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} placeholder="Min 6 characters" required />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Role *</label>
                    <select className="form-input" value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}>
                      <option value="Admin">Admin</option>
                      <option value="FundAdmin">FundAdmin</option>
                      <option value="Compliance">Compliance</option>
                      <option value="InvestmentOfficer">Investment Officer</option>
                      <option value="Employer">Employer Representative</option>
                      <option value="Member">Member</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Phone Number</label>
                    <input className="form-input" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="e.g. +91 99999 99999" />
                  </div>
                  {(form.role === 'Employer' || form.role === 'Member') && (
                    <div className="form-group">
                      <label className="form-label">Organisation ID (GUID)</label>
                      <input className="form-input" value={form.organisationId} onChange={e => setForm({ ...form, organisationId: e.target.value })} placeholder="e.g. 5F6E1289-..." />
                    </div>
                  )}
                  {form.role === 'Member' && (
                    <div className="form-group">
                      <label className="form-label">Employee ID</label>
                      <input className="form-input" value={form.employeeId} onChange={e => setForm({ ...form, employeeId: e.target.value })} placeholder="e.g. EMP10203" />
                    </div>
                  )}
                </div>
              </div>
              <div className="modal-foot">
                <button type="button" className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Creating...' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
