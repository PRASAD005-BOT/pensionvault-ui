import React, { useState, useEffect } from 'react';
import api from '../api';
import { useAuth } from '../context';

interface ProfileForm {
  name: string;
  gender: string;
  nationalIdRef: string;
  dateOfBirth: string;
  nomineeDetails: string;
  nomineeName: string;
  nomineeRelation: string;
  nomineeBankAccount: string;
  dateOfRetirement: string;
  companyName: string;
  registrationNumber: string;
  industry: string;
  remittanceFrequency: string | number;
  contactDetails: string;
  contactPhone: string;
}

export default function Profile(): JSX.Element {
  const { user, login } = useAuth();
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [success, setSuccess] = useState<string>('');

  const [pwdVerificationCode, setPwdVerificationCode] = useState<string>('');
  const [pwdNewPassword, setPwdNewPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [pwdSaving, setPwdSaving] = useState<boolean>(false);
  const [pwdError, setPwdError] = useState<string>('');
  const [pwdSuccess, setPwdSuccess] = useState<string>('');

  const [form, setForm] = useState<ProfileForm>({
    name: '',
    gender: 'Male',
    nationalIdRef: '',
    dateOfBirth: '',
    nomineeDetails: '',
    nomineeName: '',
    nomineeRelation: '',
    nomineeBankAccount: '',
    dateOfRetirement: '',
    companyName: '',
    registrationNumber: '',
    industry: '',
    remittanceFrequency: 0,
    contactDetails: '',
    contactPhone: ''
  });

  // Calculate minimum retirement date (DOB + 18 Years)
  const minRetirementDate = form.dateOfBirth
    ? (() => {
        const dob = new Date(form.dateOfBirth);
        dob.setFullYear(dob.getFullYear() + 18);
        return dob.toISOString().split('T')[0];
      })()
    : '';

  const loadProfile = async () => {
    try {
      setLoading(true);
      setError('');
      if (user?.role === 'Member') {
        const me = await api.get('/api/members/me');
        setProfile(me.data);
        
        setForm(f => ({
          ...f,
          name: me.data.name || user?.name || '',
          gender: me.data.gender || 'Male',
          nationalIdRef: me.data.nationalIdRef || '',
          dateOfBirth: me.data.dateOfBirth ? new Date(me.data.dateOfBirth).toISOString().split('T')[0] : '',
          nomineeName: me.data.nomineeName || '',
          nomineeRelation: me.data.nomineeRelation || '',
          nomineeBankAccount: me.data.nomineeBankAccount || '',
          dateOfRetirement: me.data.dateOfRetirement ? new Date(me.data.dateOfRetirement).toISOString().split('T')[0] : ''
        }));
      } else if (user?.role === 'Employer') {
        const emp = await api.get('/api/employers/me');
        setProfile(emp.data);
        
        setForm(f => ({
          ...f,
          name: user?.name || '',
          companyName: emp.data.companyName || '',
          registrationNumber: emp.data.registrationNumber || '',
          industry: emp.data.industry || '',
          remittanceFrequency: emp.data.remittanceFrequency ?? 0,
          contactDetails: emp.data.contactEmail || '',
          contactPhone: emp.data.contactPhone || ''
        }));
      } else {
        try {
          const me = await api.get('/api/users/me');
          setProfile(me.data);
          setForm(f => ({ ...f, name: me.data?.name || user?.name || '' }));
        } catch {
          setForm(f => ({ ...f, name: user?.name || '' }));
        }
      }
    } catch (err) {
      console.error(err);
      setError('Could not load profile details. You may need to complete enrollment first.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      if (user?.role === 'Member') {
        if (!profile) return;

        // Validation for Date of Retirement (Must be DOB + 18 Years)
        if (form.dateOfBirth && form.dateOfRetirement) {
          const dob = new Date(form.dateOfBirth);
          const retirement = new Date(form.dateOfRetirement);
          const minRetirement = new Date(dob);
          minRetirement.setFullYear(minRetirement.getFullYear() + 18);

          if (retirement < minRetirement) {
            setError('Date of Retirement must be at least 18 years after Date of Birth.');
            setSaving(false);
            return;
          }
        }

        // Validation for Nominee Bank Account (Must be 9 to 13 numeric digits)
        if (form.nomineeBankAccount.length < 9 || form.nomineeBankAccount.length > 13) {
          setError('Nominee Bank Account must be a 9 to 13 digit number.');
          setSaving(false);
          return;
        }

        const updateData = {
          name: form.name,
          gender: form.gender,
          nationalIdRef: form.nationalIdRef,
          dateOfBirth: form.dateOfBirth ? new Date(form.dateOfBirth).toISOString() : null,
          nomineeName: form.nomineeName,
          nomineeRelation: form.nomineeRelation,
          nomineeBankAccount: form.nomineeBankAccount,
          nomineePercent: 100,
          dateOfRetirement: form.dateOfRetirement ? new Date(form.dateOfRetirement).toISOString() : null,
          status: profile.status,
          employerId: profile.employerId,
          joiningDate: profile.joiningDate,
          email: profile.email || user?.email || ''
        };
        await api.put(`/api/members/${profile.memberId}`, updateData);
        setSuccess('Profile updated successfully!');
        setTimeout(() => setSuccess(''), 3000);
        if (user) {
          login({ ...user, name: form.name });
        }
        await loadProfile();
      } else if (user?.role === 'Employer') {
        const userUpdateData = { name: form.name };
        const response = await api.put('/api/users/me', userUpdateData);
        if (profile) {
          const empUpdateData = {
            companyName: form.companyName,
            industry: form.industry,
            remittanceFrequency: form.remittanceFrequency,
            contactEmail: form.contactDetails.trim(),
            contactPhone: form.contactPhone.trim(),
            portalJoinCode: profile.portalJoinCode,
            status: profile.status
          };
          await api.put(`/api/employers/${profile.employerId}`, empUpdateData);
        }
        setSuccess('Profile updated successfully!');
        setTimeout(() => setSuccess(''), 3000);
        if (user) {
          login({ ...user, name: response.data.name });
        }
        await loadProfile();
      } else {
        const updateData: any = { name: form.name };
        if (form.contactPhone) updateData.phone = form.contactPhone;
        const response = await api.put('/api/users/me', updateData);
        setSuccess('Profile updated successfully!');
        setTimeout(() => setSuccess(''), 3000);
        if (user) {
          login({ ...user, name: response.data.name });
        }
        await loadProfile();
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdSaving(true);
    setPwdError('');
    setPwdSuccess('');
    try {
      await api.post('/api/users/change-password', {
        verificationCode: pwdVerificationCode,
        newPassword: pwdNewPassword
      });
      setPwdSuccess('Password updated successfully!');
      setPwdVerificationCode('');
      setPwdNewPassword('');
    } catch (err: any) {
      setPwdError(err.response?.data?.message || err.response?.data || err.message || 'Failed to update password. Please check your verification code.');
    } finally {
      setPwdSaving(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    const formData = new FormData();
    formData.append('file', file);
    
    try {
      setSaving(true);
      setError('');
      setSuccess('');
      
      const response = await api.post('/api/users/me/image', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      const cleanUrl = response.data.profileImageUrl;
      const cacheBustedUrl = `${cleanUrl}?t=${new Date().getTime()}`;
      
      setSuccess('Profile picture updated successfully!');
      setTimeout(() => setSuccess(''), 3000);
      
      if (user) {
        const updatedUser = { ...user, profileImageUrl: cacheBustedUrl };
        login(updatedUser);
      }

      await loadProfile();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to upload image.');
    } finally {
      setSaving(false);
    }
  };

  const rawRole = String(user?.role || '');
  const roleLabel = (rawRole === 'InvestmentOfficer' || rawRole === 'IO')
    ? 'Investment Officer'
    : rawRole.replace(/([A-Z])/g, ' $1').trim();

  const isStaffRole = ['Admin', 'FundAdmin', 'Compliance', 'InvestmentOfficer', 'IO'].includes(rawRole);

  if (loading) return <div className="page-body"><div className="spinner" style={{ marginTop: 40 }} /></div>;

  return (
    <div className="page-body">
      <div className="page-header">
        <div className="page-header-left">
          <div className="page-title">My Profile</div>
          <div className="page-desc">Manage your personal details and account settings</div>
        </div>
      </div>

      <div className="profile-layout" style={{ display: 'flex', gap: 24, alignItems: 'flex-start' }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div className="table-card profile-main-card" style={{ padding: 32 }}>
            <div className="profile-section-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
              <h3 style={{ fontSize: 18, fontWeight: 600, color: 'var(--text-primary)' }}>Personal Details</h3>
              
              <div className="profile-avatar-wrapper" style={{ position: 'relative', cursor: 'pointer' }} onClick={() => document.getElementById('avatar-upload')?.click()}>
                <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 20, fontWeight: 700, overflow: 'hidden', border: '2px solid var(--card-border)' }}>
                  {user?.profileImageUrl || profile?.profileImageUrl ? (
                    <img 
                      src={
                        (user?.profileImageUrl || profile?.profileImageUrl).startsWith('http')
                          ? (user?.profileImageUrl || profile?.profileImageUrl)
                          : (user?.profileImageUrl || profile?.profileImageUrl).startsWith('/uploads')
                            ? `http://localhost:7000${user?.profileImageUrl || profile?.profileImageUrl}`
                            : `http://localhost:7000/uploads/profiles/${user?.profileImageUrl || profile?.profileImageUrl}`
                      } 
                      alt="Avatar" 
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }} 
                      onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} 
                    />
                  ) : null}
                  <span style={{ display: (user?.profileImageUrl || profile?.profileImageUrl) ? 'none' : 'block' }}>
                    {user?.name?.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'PV'}
                  </span>
                </div>
                <div style={{ position: 'absolute', bottom: -4, right: -4, background: 'var(--card-bg)', border: '1px solid var(--card-border)', borderRadius: '50%', width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
                </div>
                <input type="file" id="avatar-upload" style={{ display: 'none' }} accept="image/*" onChange={handleImageUpload} />
              </div>
            </div>
            
            {isStaffRole ? (
              <form onSubmit={handleSave}>
                {error && <div className="lp-error" style={{ marginBottom: 24, padding: 12, background: 'var(--danger-subtle)', color: 'var(--danger)', borderRadius: 'var(--radius-md)', fontSize: 13, fontWeight: 500 }}>{error}</div>}
                {success && <div style={{ marginBottom: 24, padding: 12, background: 'var(--success-subtle)', color: 'var(--success)', borderRadius: 'var(--radius-md)', fontSize: 13, fontWeight: 500 }}>{success}</div>}

                <div className="form-group" style={{ marginBottom: 20 }}>
                  <label className="form-label">Full Name *</label>
                  <input className="form-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
                </div>

                <div className="form-group" style={{ marginBottom: 32 }}>
                  <label className="form-label">Role</label>
                  <input className="form-input" value={roleLabel} disabled />
                </div>

                <div className="profile-save-wrapper" style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-primary" style={{ height: 40, padding: '0 24px' }} disabled={saving}>
                    {saving ? <span className="spinner" style={{ width: 16, height: 16, margin: 0, borderTopColor: '#fff' }} /> : 'Save Changes'}
                  </button>
                </div>
              </form>
            ) : user?.role === 'Employer' ? (
              <form onSubmit={handleSave}>
                {error && <div className="lp-error" style={{ marginBottom: 24, padding: 12, background: 'var(--danger-subtle)', color: 'var(--danger)', borderRadius: 'var(--radius-md)', fontSize: 13, fontWeight: 500 }}>{error}</div>}
                {success && <div style={{ marginBottom: 24, padding: 12, background: 'var(--success-subtle)', color: 'var(--success)', borderRadius: 'var(--radius-md)', fontSize: 13, fontWeight: 500 }}>{success}</div>}
                
                <div className="form-group" style={{ marginBottom: 20 }}>
                  <label className="form-label">Contact Person Name *</label>
                  <input className="form-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
                </div>

                <div className="profile-form-row" style={{ display: 'flex', gap: 20, marginBottom: 20 }}>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">Company Name *</label>
                    <input className="form-input" value={form.companyName} onChange={e => setForm({ ...form, companyName: e.target.value })} required />
                  </div>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">Registration Number</label>
                    <input className="form-input" value={form.registrationNumber} disabled />
                  </div>
                </div>

                <div className="profile-form-row" style={{ display: 'flex', gap: 20, marginBottom: 20 }}>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">Industry</label>
                    <input className="form-input" value={form.industry} onChange={e => setForm({ ...form, industry: e.target.value })} />
                  </div>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">Remittance Frequency</label>
                    <select className="form-input" value={form.remittanceFrequency} onChange={e => setForm({ ...form, remittanceFrequency: parseInt(e.target.value, 10) })}>
                      <option value={0}>Monthly</option>
                      <option value={1}>Quarterly</option>
                    </select>
                  </div>
                </div>

                <div className="profile-form-row" style={{ display: 'flex', gap: 20, marginBottom: 32 }}>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">Contact Email</label>
                    <input className="form-input" type="email" placeholder="e.g. hr@company.com" value={form.contactDetails} onChange={e => setForm({ ...form, contactDetails: e.target.value })} />
                  </div>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">Contact Phone</label>
                    <input className="form-input" inputMode="numeric" maxLength={10} placeholder="10-digit mobile number" value={form.contactPhone} onChange={e => setForm({ ...form, contactPhone: e.target.value.replace(/\D/g, '').slice(0, 10) })} />
                  </div>
                </div>

                <div className="profile-save-wrapper" style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-primary" style={{ height: 40, padding: '0 24px' }} disabled={saving}>
                    {saving ? <span className="spinner" style={{ width: 16, height: 16, margin: 0, borderTopColor: '#fff' }} /> : 'Save Changes'}
                  </button>
                </div>
              </form>
            ) : !profile ? (
              <div className="empty-state">
                <p>{error || 'No member profile found.'}</p>
              </div>
            ) : (
              <form onSubmit={handleSave}>
                {error && <div className="lp-error" style={{ marginBottom: 24, padding: 12, background: 'var(--danger-subtle)', color: 'var(--danger)', borderRadius: 'var(--radius-md)', fontSize: 13, fontWeight: 500 }}>{error}</div>}
                {success && <div style={{ marginBottom: 24, padding: 12, background: 'var(--success-subtle)', color: 'var(--success)', borderRadius: 'var(--radius-md)', fontSize: 13, fontWeight: 500 }}>{success}</div>}
                
                <div className="form-group" style={{ marginBottom: 20 }}>
                  <label className="form-label">Full Name *</label>
                  <input className="form-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
                </div>

                <div className="profile-form-row" style={{ display: 'flex', gap: 20, marginBottom: 20 }}>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">National ID *</label>
                    <input className="form-input" maxLength={12} value={form.nationalIdRef} onChange={e => setForm({ ...form, nationalIdRef: e.target.value.slice(0, 12) })} required />
                  </div>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">Gender</label>
                    <select className="form-input" value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })}>
                      <option>Male</option><option>Female</option><option>Other</option>
                    </select>
                  </div>
                </div>

                <div className="profile-form-row" style={{ display: 'flex', gap: 20, marginBottom: 20 }}>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">Date of Birth *</label>
                    <input className="form-input" type="date" value={form.dateOfBirth} onChange={e => setForm({ ...form, dateOfBirth: e.target.value })} required />
                  </div>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">Date of Retirement</label>
                    {/* Minimum date set dynamically to DOB + 18 Years */}
                    <input className="form-input" type="date" min={minRetirementDate} value={form.dateOfRetirement} onChange={e => setForm({ ...form, dateOfRetirement: e.target.value })} />
                  </div>
                </div>

                <div style={{ padding: 20, border: '1px solid var(--card-border)', borderRadius: 10, background: 'var(--bg-card-subtle, rgba(0,0,0,0.01))', marginBottom: 32 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 16 }}>Nominee Details</div>
                  <div className="form-group" style={{ marginBottom: 16 }}>
                    <label className="form-label">Nominee Name *</label>
                    <input className="form-input" placeholder="e.g. Jane Doe" value={form.nomineeName} onChange={e => setForm({ ...form, nomineeName: e.target.value })} required />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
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
                    </div>
                    <div className="form-group">
                      <label className="form-label">Nominee Bank Account *</label>
                      {/* Enforces 13-digit numeric restriction only */}
                      <input 
                        className="form-input" 
                        inputMode="numeric" 
                        maxLength={13} 
                        placeholder="13-digit account number" 
                        value={form.nomineeBankAccount} 
                        onChange={e => setForm({ ...form, nomineeBankAccount: e.target.value.replace(/\D/g, '').slice(0, 13) })} 
                        required 
                      />
                    </div>
                  </div>
                </div>

                <div className="profile-save-wrapper" style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-primary" style={{ height: 40, padding: '0 24px' }} disabled={saving}>
                    {saving ? <span className="spinner" style={{ width: 16, height: 16, margin: 0, borderTopColor: '#fff' }} /> : 'Save Changes'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {(user?.role === 'Member' || user?.role === 'Employer') && (
            <div className="table-card" style={{ padding: 32 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
                <span style={{ fontSize: 20 }}>🔒</span>
                <div>
                  <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>Security Settings</h3>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '4px 0 0' }}>Update your account password by verifying your identity</p>
                </div>
              </div>
              
              <form onSubmit={handleResetPassword}>
                {pwdError && <div style={{ marginBottom: 16, padding: 12, background: 'var(--danger-subtle)', color: 'var(--danger)', borderRadius: 8, fontSize: 13, fontWeight: 500 }}>{pwdError}</div>}
                {pwdSuccess && <div style={{ marginBottom: 16, padding: 12, background: 'var(--success-subtle)', color: 'var(--success)', borderRadius: 8, fontSize: 13, fontWeight: 500 }}>{pwdSuccess}</div>}
                
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 20 }}>
                  <div className="form-group">
                    <label className="form-label">
                      {user?.role === 'Member' ? 'Verification Code (Membership Number) *' : 'Verification Code (Employer ID) *'}
                    </label>
                    <input
                      className="form-input"
                      placeholder={user?.role === 'Member' ? 'e.g. PV-2026-00003' : 'e.g. EMP-AB12CD'}
                      value={pwdVerificationCode} 
                      onChange={e => setPwdVerificationCode(e.target.value)} 
                      required 
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">New Password *</label>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <input 
                        className="form-input" 
                        type={showPassword ? 'text' : 'password'} 
                        placeholder="Minimum 6 characters" 
                        value={pwdNewPassword} 
                        onChange={e => setPwdNewPassword(e.target.value)} 
                        required 
                        style={{ paddingRight: 40 }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        style={{
                          position: 'absolute',
                          right: 10,
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          color: 'var(--text-muted)',
                          display: 'flex',
                          alignItems: 'center',
                          padding: 4
                        }}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                            <line x1="1" y1="1" x2="23" y2="23"></line>
                          </svg>
                        ) : (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                            <circle cx="12" cy="12" r="3"></circle>
                          </svg>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
                
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-primary" style={{ height: 40, padding: '0 24px' }} disabled={pwdSaving}>
                    {pwdSaving ? <span className="spinner" style={{ width: 16, height: 16, margin: 0, borderTopColor: '#fff' }} /> : 'Update Password'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        {profile && user?.role === 'Member' && (
            <div className="table-card profile-sidebar" style={{ width: 320, padding: 24 }}>
              <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 20 }}>Account Summary</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>Membership Number</div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', fontFamily: 'monospace' }}>{profile.membershipNumber}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>Employer</div>
                  <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-primary)' }}>{profile.employerName || '—'}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>Status</div>
                  <div style={{ marginTop: 4 }}>
                    <span className={`badge ${profile.status === 'Active' ? 'badge-green' : profile.status === 'Pending' ? 'badge-amber' : 'badge-gray'}`}>
                      {profile.status}
                    </span>
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>Joining Date</div>
                  <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-primary)' }}>{profile.joiningDate ? new Date(profile.joiningDate).toLocaleDateString() : '—'}</div>
                </div>
              </div>
            </div>
        )}
        {profile && user?.role === 'Employer' && (
            <div className="table-card profile-sidebar" style={{ width: 320, padding: 24 }}>
              <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 20 }}>Employer Summary</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>Employer ID</div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--accent)', fontFamily: 'monospace' }}>{profile.employerCode || '—'}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>Registration Number</div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', fontFamily: 'monospace' }}>{profile.registrationNumber}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>Members Enrolled</div>
                  <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-primary)' }}>{profile.enrolledMemberCount}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>Status</div>
                  <div style={{ marginTop: 4 }}>
                    <span className={`badge ${profile.status === 'Active' ? 'badge-green' : profile.status === 'Pending' ? 'badge-amber' : 'badge-gray'}`}>
                      {profile.status}
                    </span>
                  </div>
                </div>
              </div>
            </div>
        )}
      </div>
    </div>
  );
}