import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api';
import { useAuth } from '../context';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 6;

const CAROUSEL_SLIDES = [
  {
    image: '/illus_members.png',
    title: 'Member & Employer Management',
    desc: 'Enrol members, manage employers and track full service history with automatic status updates.',
  },
  {
    image: '/illus_corpus.png',
    title: 'Fund Corpus & Investments',
    desc: 'Real-time corpus tracking, smart portfolio allocation and double-entry ledger records.',
  },
  {
    image: '/illus_claims.png',
    title: 'Claims & Pension Settlements',
    desc: 'Submit, review, approve and disburse PF withdrawals, gratuity and pension claims with a full audit trail.',
  },
  {
    image: '/illus_compliance.png',
    title: 'Compliance & Audit Trail',
    desc: 'Enterprise-grade audit logs and real-time statutory reporting for regulatory compliance.',
  },
];

function LandingCarousel(): JSX.Element {
  const [current, setCurrent] = useState<number>(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrent(c => (c + 1) % CAROUSEL_SLIDES.length);
    }, 4000);
    return () => clearInterval(timer);
  }, []);

  const slide = CAROUSEL_SLIDES[current];

  return (
    <div className="lp-carousel-card">
      <div className="lp-carousel-img-container">
        <img key={current} src={slide.image} alt={slide.title} className="lp-carousel-img" />
      </div>
      <div className="lp-carousel-content">
        <h3 className="lp-carousel-title">{slide.title}</h3>
        <p className="lp-carousel-desc">{slide.desc}</p>
        
        {/* Progress indicator segment dashes */}
        <div className="lp-carousel-indicators">
          {CAROUSEL_SLIDES.map((_, idx) => (
            <div 
              key={idx} 
              className={`lp-carousel-dot-wrapper ${idx === current ? 'active' : ''}`}
              onClick={() => setCurrent(idx)}
              title={`Go to slide ${idx + 1}`}
            >
              {idx === current && <div className="lp-carousel-dot-progress" />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Login(): JSX.Element {
  const [isSignUp, setIsSignUp] = useState<boolean>(false);
  const [name, setName]         = useState<string>('');
  const [phone, setPhone]       = useState<string>('');
  const [email, setEmail]       = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [role, setRole]         = useState<string>('Member');
  const [loginRole, setLoginRole] = useState<string>('Member');
  const [employeeId, setEmployeeId] = useState<string>('');
  const [companyName, setCompanyName] = useState<string>('');
  const [showPwd, setShowPwd]   = useState<boolean>(false);
  const [loading, setLoading]   = useState<boolean>(false);
  const [error, setError]       = useState<string>('');
  const { login }  = useAuth();
  const navigate   = useNavigate();

  // Employer signup lookup states
  const [organisationId, setOrganisationId] = useState<string>('');
  const [employerCode, setEmployerCode]     = useState<string>('');
  const [employerInfo, setEmployerInfo]     = useState<any>(null);
  const [lookupErr, setLookupErr]           = useState<string>('');
  const [lookupLoading, setLookupLoading]   = useState<boolean>(false);

  const loginRoleLabels: Record<string, string> = {
    Member: 'Member (Employee)',
    Employer: 'Employer (Company)',
    FundAdmin: 'Fund Administrator',
    InvestmentOfficer: 'Investment Officer',
    Compliance: 'Compliance Auditor',
    Admin: 'System Admin',
  };

  const handleLookup = async (code: string) => {
    if (!code || code.trim().length < 4) {
      setLookupErr('Lookup code must be at least 4 characters.');
      setEmployerInfo(null);
      setOrganisationId('');
      return;
    }
    setLookupLoading(true);
    setLookupErr('');
    try {
      const res = await api.get(`/api/auth/employer-lookup/${code.trim()}`);
      setEmployerInfo(res.data);
      setOrganisationId(res.data.employerId);
    } catch (err: any) {
      setEmployerInfo(null);
      setOrganisationId('');
      setLookupErr(err.response?.data?.message || 'Employer organization not found.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('Enter a valid email address (e.g. name@company.com).');
      return;
    }
    if (isSignUp && password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    setLoading(true);
    try {
      if (isSignUp) {
        const registerPayload = {
          name,
          email,
          password,
          role: 'Member'
        };
        await api.post('/api/auth/register', registerPayload);
      }
      const res = await api.post('/api/auth/login', { email, password, role: isSignUp ? undefined : loginRole });
      login(res.data);
      navigate('/dashboard');
    } catch (err: any) {
      setError(err.friendlyMessage || err.response?.data?.error || err.response?.data?.message || (isSignUp ? 'Registration failed.' : 'Invalid email or password.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="lp-root">

      {/* ── LEFT: Branding panel ── */}
      <div className="lp-left">
        <div className="lp-left-inner">

          {/* Logo */}
          <div className="lp-logo">
            <div className="lp-logo-icon">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
              </svg>
            </div>
            <span className="lp-logo-text">PensionVault</span>
          </div>

          {/* Headline */}
          <div className="lp-headline">
            <h1 className="lp-headline-h">Pension &amp; Provident Fund Administration</h1>
            <p className="lp-headline-p">A unified platform to manage member enrolment, employer contributions, benefit claims, investments and statutory compliance.</p>
          </div>

          {/* Features Cartoon Carousel */}
          <LandingCarousel />

          {/* Security note */}
          <div className="lp-security">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
            </svg>
            Enterprise-grade security &amp; data encryption
          </div>

        </div>
      </div>

      {/* ── RIGHT: Login form panel ── */}
      <div className="lp-right">
        <div className="lp-form-box">

          {/* Mobile logo — only visible on small screens */}
          <div className="lp-mobile-logo">
            <div className="lp-logo-icon">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
              </svg>
            </div>
            <span className="lp-logo-text">PensionVault</span>
          </div>

          <div className="lp-form-head">
            <h2 className="lp-form-title">{isSignUp ? 'Create an account' : `Sign in as ${loginRoleLabels[loginRole] || loginRole}`}</h2>
            <p className="lp-form-sub">{isSignUp ? 'Register as a new member' : 'Access your PensionVault account'}</p>
          </div>

          {error && (
            <div className="lp-error">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            {!isSignUp && (
               <div className="form-group">
                 <label className="form-label">Login As</label>
                 <select className="form-input" value={loginRole} onChange={e => setLoginRole(e.target.value)}>
                   <option value="Member">Member (Employee)</option>
                   <option value="Employer">Employer (Company)</option>
                   <option value="FundAdmin">Fund Administrator</option>
                   <option value="InvestmentOfficer">Investment Officer</option>
                   <option value="Compliance">Compliance Auditor</option>
                   <option value="Admin">System Admin</option>
                 </select>
                 <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Must match the role your account was registered with.</div>
               </div>
            )}
            {isSignUp && (
              <>
                <div className="form-group">
                  <label className="form-label">Full Name *</label>
                  <input
                    className="form-input"
                    type="text"
                    placeholder="John Doe"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    required autoFocus={isSignUp}
                  />
                </div>
              </>
            )}
            <div className="form-group">
              <label className="form-label">Email address *</label>
              <input
                className="form-input"
                type="email"
                placeholder="name@organisation.com"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required autoFocus autoComplete="email"
              />
              {email.length > 0 && !EMAIL_PATTERN.test(email.trim()) && (
                <div style={{ fontSize: 11, color: 'var(--danger)', marginTop: 4 }}>Enter a valid email address (e.g. name@company.com).</div>
              )}
            </div>

            <div className="form-group">
              <label className="form-label">Password *</label>
              <div style={{ position: 'relative' }}>
                <input
                  className="form-input"
                  type={showPwd ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required autoComplete="current-password"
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
              {isSignUp && (
                <div style={{ fontSize: 11, color: password.length > 0 && password.length < MIN_PASSWORD_LENGTH ? 'var(--danger)' : 'var(--text-muted)', marginTop: 4 }}>
                  At least {MIN_PASSWORD_LENGTH} characters.
                </div>
              )}
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', height: 42, justifyContent: 'center', fontSize: 14, fontWeight: 600, marginTop: 4, gap: 8 }}
              disabled={loading}
            >
              {loading
                ? <><span className="spinner" style={{ width: 15, height: 15, margin: 0 }}/> {isSignUp ? 'Creating...' : 'Signing in...'}</>
                : (isSignUp ? 'Create Account' : 'Sign in to PensionVault')}
            </button>
          </form>

          <div className="lp-form-footer" style={{ marginTop: 24, textAlign: 'center' }}>
            {isSignUp ? (
              <>Already have an account? <span style={{ color: 'var(--primary)', cursor: 'pointer', fontWeight: 500 }} onClick={() => setIsSignUp(false)}>Sign in</span></>
            ) : (
              <>New employee? <span style={{ color: 'var(--primary)', cursor: 'pointer', fontWeight: 500 }} onClick={() => setIsSignUp(true)}>Register here</span></>
            )}
          </div>

        </div>
      </div>

    </div>
  );
}