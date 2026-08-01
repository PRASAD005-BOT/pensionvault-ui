import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom';
import api, { formatINR, formatDate } from '../api';
import { useAuth } from '../context';
import { Member, FundAccount, LedgerEntry, MemberContribution, ShortfallRequest } from '../types';

interface InterestForm {
    accountId: string;
    financialYear: string;
    interestRate: string | number;
}

export default function Ledger(): JSX.Element {
    const { user } = useAuth();
    const [tab, setTab] = useState<string>('general');
    const [entries, setEntries] = useState<LedgerEntry[]>([]);
    const [loading, setLoading] = useState<boolean>(true);
    const [search, setSearch] = useState<string>('');

    // Interest Credit
    const [showInterest, setShowInterest] = useState<boolean>(false);
    const [interestForm, setInterestForm] = useState<InterestForm>({ accountId: '', financialYear: '2025-26', interestRate: 8.15 });
    const [interestSaving, setInterestSaving] = useState<boolean>(false);
    const [interestErr, setInterestErr] = useState<string>('');

    // Per-account lookup
    const [accountId, setAccountId] = useState<string>('');
    const [accountEntries, setAccountEntries] = useState<LedgerEntry[]>([]);
    const [accountLoading, setAccountLoading] = useState<boolean>(false);
    const [interestRecords, setInterestRecords] = useState<any[]>([]);
    const [interestRecLoading, setInterestRecLoading] = useState<boolean>(false);

    // Dropdown selectors
    const [membersList, setMembersList] = useState<Member[]>([]);
    const [selectedMemberId, setSelectedMemberId] = useState<string>('');
    const [memberAccounts, setMemberAccounts] = useState<FundAccount[]>([]);

    // My Contributions / Shortfall (Member role)
    const [myMemberId, setMyMemberId] = useState<string>('');
    const [myContributions, setMyContributions] = useState<MemberContribution[]>([]);
    const [myContribsLoading, setMyContribsLoading] = useState<boolean>(false);
    const [myShortfalls, setMyShortfalls] = useState<ShortfallRequest[]>([]);
    const [raiseTarget, setRaiseTarget] = useState<MemberContribution | null>(null);
    const [raiseReason, setRaiseReason] = useState<string>('');
    const [raiseSaving, setRaiseSaving] = useState<boolean>(false);
    const [raiseErr, setRaiseErr] = useState<string>('');

    useEffect(() => { fetchGeneral(); }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (user?.role === 'FundAdmin' || user?.role === 'Admin') {
            api.get('/api/members')
                .then(res => setMembersList(res.data))
                .catch(() => setMembersList([]));
        }
    }, [user]);

    const handleMemberChange = async (memberId: string) => {
        setSelectedMemberId(memberId);
        setAccountId('');
        setAccountEntries([]);
        setInterestRecords([]);
        if (!memberId) {
            setMemberAccounts([]);
            return;
        }
        try {
            const res = await api.get(`/api/members/${memberId}/fund-accounts`);
            setMemberAccounts(res.data);
            if (res.data.length > 0) {
                const firstAccId = res.data[0].accountId;
                setAccountId(firstAccId);
                triggerFetchForAccount(firstAccId);
            }
        } catch {
            setMemberAccounts([]);
        }
    };

    const triggerFetchForAccount = (accId: string) => {
        if (!accId.trim()) return;
        setAccountId(accId);

        setAccountLoading(true);
        api.get(`/api/ledger/account/${accId.trim()}`)
            .then(res => setAccountEntries(Array.isArray(res.data) ? res.data : [res.data]))
            .catch(() => setAccountEntries([]))
            .finally(() => setAccountLoading(false));

        setInterestRecLoading(true);
        api.get(`/api/ledger/interest-records/${accId.trim()}`)
            .then(res => setInterestRecords(Array.isArray(res.data) ? res.data : [res.data]))
            .catch(() => setInterestRecords([]))
            .finally(() => setInterestRecLoading(false));
    };

    useEffect(() => {
        if (accountId.trim()) {
            if (tab === 'account') fetchAccount();
            if (tab === 'interest') fetchInterestRecords();
        }
        if (tab === 'contributions' && myMemberId) fetchMyContributions();
    }, [tab, myMemberId]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchMyContributions = async () => {
        if (!myMemberId) return;
        setMyContribsLoading(true);
        try {
            const [contribsRes, shortfallsRes] = await Promise.all([
                api.get(`/api/remittances/member/${myMemberId}`),
                api.get('/api/shortfall-requests/my')
            ]);
            setMyContributions(Array.isArray(contribsRes.data) ? contribsRes.data : []);
            setMyShortfalls(Array.isArray(shortfallsRes.data) ? shortfallsRes.data : []);
        } catch {
            setMyContributions([]);
            setMyShortfalls([]);
        }
        setMyContribsLoading(false);
    };

    const openRaiseShortfall = (c: MemberContribution) => {
        setRaiseTarget(c);
        setRaiseReason('');
        setRaiseErr('');
    };

    const handleRaiseShortfall = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!raiseTarget) return;
        setRaiseSaving(true);
        setRaiseErr('');
        try {
            await api.post('/api/shortfall-requests', {
                contributionId: raiseTarget.contributionId,
                reason: raiseReason.trim()
            });
            setRaiseTarget(null);
            setRaiseReason('');
            fetchMyContributions();
        } catch (err: any) {
            setRaiseErr(err.response?.data?.error || err.response?.data?.message || 'Failed to raise shortfall.');
        } finally {
            setRaiseSaving(false);
        }
    };

    // Helper: Evaluates shortfall eligibility based on active or terminal state
    const shortfallForContribution = (contributionId: string) => {
        const requests = myShortfalls.filter(s => s.contributionId === contributionId);
        if (requests.length === 0) return null;

        const pending = requests.find(s => s.status === 'Raised');
        if (pending) return pending;

        const rejected = requests.find(s => s.status === 'Rejected');
        if (rejected) return rejected;

        return null;
    };

    const fetchGeneral = async () => {
        setLoading(true);
        try {
            if (user?.role === 'Member') {
                const me = await api.get('/api/members/me');
                if (me.data?.memberId) {
                    setMyMemberId(me.data.memberId);
                    const res = await api.get(`/api/members/${me.data.memberId}/ledger`);
                    setEntries(res.data);
                }
            } else {
                const res = await api.get('/api/ledger');
                setEntries(res.data);
            }
        } catch { }
        setLoading(false);
    };

    const fetchAccount = async () => {
        if (!accountId.trim()) return;
        setAccountLoading(true);
        try {
            const res = await api.get(`/api/ledger/account/${accountId.trim()}`);
            setAccountEntries(Array.isArray(res.data) ? res.data : [res.data]);
        } catch { setAccountEntries([]); }
        setAccountLoading(false);
    };

    const fetchInterestRecords = async () => {
        if (!accountId.trim()) return;
        setInterestRecLoading(true);
        try {
            const res = await api.get(`/api/ledger/interest-records/${accountId.trim()}`);
            setInterestRecords(Array.isArray(res.data) ? res.data : [res.data]);
        } catch { setInterestRecords([]); }
        setInterestRecLoading(false);
    };

    const handleInterestCredit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInterestErr('');

    const targetAccId = interestForm.accountId.trim();
    const targetFy = interestForm.financialYear.trim();

    // 1. Validate GUID format
    const guidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
    if (!guidRegex.test(targetAccId)) {
        setInterestErr("Please enter a valid Account ID (GUID format).");
        return;
    }

    // 2. Validate Financial Year format
    const fyRegex = /^\d{4}-\d{2}$/;
    if (!fyRegex.test(targetFy)) {
        setInterestErr("Invalid Financial Year format. Please use YYYY-YY (Example: 2025-26).");
        return;
    }

    setInterestSaving(true);
    try {
        await api.post('/api/ledger/interest-credit', {
            accountId: targetAccId,
            financialYear: targetFy,
            interestRate: parseFloat(String(interestForm.interestRate))
        });
        fetchGeneral();
        if (targetAccId) {
            setAccountId(targetAccId);

            setAccountLoading(true);
            api.get(`/api/ledger/account/${targetAccId}`)
                .then(res => setAccountEntries(Array.isArray(res.data) ? res.data : [res.data]))
                .catch(() => setAccountEntries([]))
                .finally(() => setAccountLoading(false));

            setInterestRecLoading(true);
            api.get(`/api/ledger/interest-records/${targetAccId}`)
                .then(res => setInterestRecords(Array.isArray(res.data) ? res.data : [res.data]))
                .catch(() => setInterestRecords([]))
                .finally(() => setInterestRecLoading(false));
        }
        setShowInterest(false);
        setInterestForm({ accountId: '', financialYear: '2025-26', interestRate: 8.15 });
    } catch (er: any) {
        const serverMsg = er.response?.data?.error || er.response?.data?.message || er.message || '';
        const status = er.response?.status;

        if (status === 404 || serverMsg.toLowerCase().includes('not found') || serverMsg.toLowerCase().includes('does not exist')) {
            setInterestErr("Account ID does not exist. Please enter an existing Account ID.");
        } else if (status === 409 || serverMsg.toLowerCase().includes('already credited')) {
            setInterestErr(`Interest for Financial Year ${targetFy} has already been credited to this account.`);
        } else {
            setInterestErr(serverMsg || 'Failed to credit interest.');
        }
    } finally {
        setInterestSaving(false);
    }
};

    const mapEntry = (e: LedgerEntry) => {
        const isCredit = String(e.entryType).includes('Credit');
        return {
            entryId: e.entryId,
            transactionDate: e.entryDate,
            entryType: isCredit ? 'Credit' : 'Debit',
            memberName: e.memberName || '—',
            description: String(e.entryType).replace(/([A-Z])/g, ' $1').trim() + ' (Ref: ' + (e.referenceId || 'N/A') + ')',
            amount: e.amount,
            balance: e.balanceAfter
        };
    };

    const filtered = entries.map(mapEntry).filter(e =>
        e.description?.toLowerCase().includes(search.toLowerCase()) ||
        e.entryType?.toLowerCase().includes(search.toLowerCase()) ||
        e.memberName?.toLowerCase().includes(search.toLowerCase())
    );

    const isFundAdmin = user?.role === 'FundAdmin' || user?.role === 'Admin';
    const isMember = user?.role === 'Member';

    const tabs = [
        { id: 'general', label: 'General Ledger' },
        ...(!isMember ? [{ id: 'account', label: 'Account Lookup' }, { id: 'interest', label: 'Interest Records' }] : []),
        ...(isMember ? [{ id: 'contributions', label: 'My Contributions' }] : []),
    ];

    const CloseIcon = (): JSX.Element => (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
        </svg>
    );

    return (
        <div className="page-body">
            <div className="page-header">
                <div className="page-header-left">
                    <div className="page-title">General Ledger</div>
                    <div className="page-desc">Fund transactions, account ledger and interest records</div>
                </div>
                {isFundAdmin && (
                    <button className="btn btn-primary" onClick={() => { setInterestErr(''); setShowInterest(true); }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
                        Credit Interest
                    </button>
                )}
            </div>

            {/* Tab Bar */}
            <div style={{ display: 'flex', gap: 4, marginBottom: 24, borderBottom: '2px solid var(--card-border)' }}>
                {tabs.map(t => (
                    <button key={t.id} onClick={() => setTab(t.id)} style={{
                        padding: '10px 20px', background: 'none', border: 'none',
                        borderBottom: tab === t.id ? '2px solid var(--primary)' : '2px solid transparent',
                        color: tab === t.id ? 'var(--primary)' : 'var(--text-muted)',
                        fontWeight: tab === t.id ? 600 : 400, cursor: 'pointer', fontSize: 14, marginBottom: -2, transition: 'all 0.2s',
                    }}>{t.label}</button>
                ))}
            </div>

            {/* GENERAL LEDGER */}
            {tab === 'general' && (
                <div className="table-card">
                    <div className="table-header">
                        <span className="table-title">Ledger Entries ({filtered.length})</span>
                        <div className="topbar-search" style={{ height: 30 }}>
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-muted)' }}><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
                            <input placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} style={{ width: 180 }} />
                        </div>
                    </div>
                    {loading ? <div style={{ padding: 40 }}><div className="spinner" /></div> : (
                        <div className="table-wrap">
                            <table>
                                <thead>
                                    <tr>
                                        <th>Date</th>
                                        {!isMember && <th>Member</th>}
                                        <th>Type</th>
                                        <th>Description</th>
                                        <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                                        <th style={{ textAlign: 'right' }}>Credit (₹)</th>
                                        <th style={{ textAlign: 'right' }}>Balance (₹)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filtered.length === 0
                                        ? <tr><td colSpan={isMember ? 6 : 7} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>No entries found</td></tr>
                                        : filtered.map((e, i) => (
                                            <tr key={e.entryId || i}>
                                                <td>{formatDate(e.transactionDate)}</td>
                                                {!isMember && <td className="bold">{e.memberName}</td>}
                                                <td><span className={`badge ${e.entryType === 'Credit' ? 'badge-green' : 'badge-red'}`}>{e.entryType}</span></td>
                                                <td>{e.description}</td>
                                                <td style={{ textAlign: 'right' }} className="amount amount-negative">{e.entryType === 'Debit' ? formatINR(e.amount) : '—'}</td>
                                                <td style={{ textAlign: 'right' }} className="amount amount-positive">{e.entryType === 'Credit' ? formatINR(e.amount) : '—'}</td>
                                                <td style={{ textAlign: 'right' }} className="amount bold">{formatINR(e.balance || 0)}</td>
                                            </tr>
                                        ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {/* ACCOUNT LOOKUP */}
            {tab === 'account' && (
                <div>
                    <div className="table-card" style={{ marginBottom: 16 }}>
                        <div className="table-header" style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 16, padding: '16px 20px' }}>
                            <span className="table-title" style={{ padding: 0 }}>Account Ledger Lookup</span>

                            <div style={{ display: 'flex', gap: 16, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                    <label className="form-label" style={{ margin: 0, fontSize: 11, fontWeight: 600 }}>Select Member</label>
                                    <select
                                        className="form-input"
                                        value={selectedMemberId}
                                        onChange={e => handleMemberChange(e.target.value)}
                                        style={{ width: 220, height: 36, padding: '0 8px' }}
                                    >
                                        <option value="">Choose a member...</option>
                                        {membersList.map(m => (
                                            <option key={m.memberId} value={m.memberId}>{m.name} ({m.membershipNumber})</option>
                                        ))}
                                    </select>
                                </div>

                                {memberAccounts.length > 0 && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                        <label className="form-label" style={{ margin: 0, fontSize: 11, fontWeight: 600 }}>Select Account</label>
                                        <select
                                            className="form-input"
                                            value={accountId}
                                            onChange={e => triggerFetchForAccount(e.target.value)}
                                            style={{ width: 260, height: 36, padding: '0 8px' }}
                                        >
                                            {memberAccounts.map(acc => (
                                                <option key={acc.accountId} value={acc.accountId}>{acc.schemeName} ({acc.accountId.slice(0, 8)}...)</option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                    <label className="form-label" style={{ margin: 0, fontSize: 11, fontWeight: 600 }}>Paste Account ID (Alternative)</label>
                                    <div style={{ display: 'flex', gap: 8 }}>
                                        <input
                                            className="form-input"
                                            placeholder="Paste Account ID (GUID)…"
                                            value={accountId}
                                            onChange={e => setAccountId(e.target.value)}
                                            style={{ width: 240, height: 36 }}
                                        />
                                        <button className="btn btn-primary" style={{ height: 36 }} onClick={() => triggerFetchForAccount(accountId)}>Fetch</button>
                                    </div>
                                </div>
                            </div>
                        </div>
                        {accountLoading ? <div style={{ padding: 40 }}><div className="spinner" /></div> : (
                            <div className="table-wrap">
                                <table>
                                    <thead><tr><th>Date</th><th>Type</th><th>Description</th><th style={{ textAlign: 'right' }}>Amount (₹)</th><th style={{ textAlign: 'right' }}>Balance (₹)</th></tr></thead>
                                    <tbody>
                                        {accountEntries.length === 0
                                            ? <tr><td colSpan={5} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>Enter an Account ID above and click Fetch Ledger</td></tr>
                                            : accountEntries.map((e, i) => {
                                                const mapped = mapEntry(e);
                                                return (
                                                    <tr key={mapped.entryId || i}>
                                                        <td>{formatDate(mapped.transactionDate)}</td>
                                                        <td><span className={`badge ${mapped.entryType === 'Credit' ? 'badge-green' : 'badge-red'}`}>{mapped.entryType}</span></td>
                                                        <td>{mapped.description}</td>
                                                        <td style={{ textAlign: 'right' }} className="amount">{formatINR(mapped.amount)}</td>
                                                        <td style={{ textAlign: 'right' }} className="amount bold">{formatINR(mapped.balance || 0)}</td>
                                                    </tr>
                                                );
                                            })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* INTEREST RECORDS */}
            {tab === 'interest' && (
                <div className="table-card">
                    <div className="table-header" style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 16, padding: '16px 20px' }}>
                        <span className="table-title" style={{ padding: 0 }}>Interest Credit Records</span>

                        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                <label className="form-label" style={{ margin: 0, fontSize: 11, fontWeight: 600 }}>Select Member</label>
                                <select
                                    className="form-input"
                                    value={selectedMemberId}
                                    onChange={e => handleMemberChange(e.target.value)}
                                    style={{ width: 220, height: 36, padding: '0 8px' }}
                                >
                                    <option value="">Choose a member...</option>
                                    {membersList.map(m => (
                                        <option key={m.memberId} value={m.memberId}>{m.name} ({m.membershipNumber})</option>
                                    ))}
                                </select>
                            </div>

                            {memberAccounts.length > 0 && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                    <label className="form-label" style={{ margin: 0, fontSize: 11, fontWeight: 600 }}>Select Account</label>
                                    <select
                                        className="form-input"
                                        value={accountId}
                                        onChange={e => triggerFetchForAccount(e.target.value)}
                                        style={{ width: 260, height: 36, padding: '0 8px' }}
                                    >
                                        {memberAccounts.map(acc => (
                                            <option key={acc.accountId} value={acc.accountId}>{acc.schemeName} ({acc.accountId.slice(0, 8)}...)</option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                <label className="form-label" style={{ margin: 0, fontSize: 11, fontWeight: 600 }}>Paste Account ID (Alternative)</label>
                                <div style={{ display: 'flex', gap: 8 }}>
                                    <input
                                        className="form-input"
                                        placeholder="Paste Account ID (GUID)…"
                                        value={accountId}
                                        onChange={e => setAccountId(e.target.value)}
                                        style={{ width: 240, height: 36 }}
                                    />
                                    <button className="btn btn-primary" style={{ height: 36 }} onClick={() => triggerFetchForAccount(accountId)}>Fetch</button>
                                </div>
                            </div>
                        </div>
                    </div>
                    {interestRecLoading ? <div style={{ padding: 40 }}><div className="spinner" /></div> : (
                        <div className="table-wrap">
                            <table>
                                <thead><tr><th>Financial Year</th><th>Interest Rate (%)</th><th style={{ textAlign: 'right' }}>Amount Credited (₹)</th><th>Date</th></tr></thead>
                                <tbody>
                                    {interestRecords.length === 0
                                        ? <tr><td colSpan={4} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>Enter an Account ID above and click Fetch Records</td></tr>
                                        : interestRecords.map((r, i) => (
                                            <tr key={r.interestId || i}>
                                                <td className="bold">{r.financialYear}</td>
                                                <td>{r.interestRateApplied || r.interestRate}%</td>
                                                <td style={{ textAlign: 'right' }} className="amount amount-positive">{formatINR(r.interestAmount || r.amount || 0)}</td>
                                                <td>{formatDate(r.creditedDate || r.creditDate || r.createdDate)}</td>
                                            </tr>
                                        ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {/* MY CONTRIBUTIONS (Member) */}
            {tab === 'contributions' && (
                <div className="table-card">
                    <div className="table-header"><span className="table-title">My Contribution Transactions ({myContributions.length})</span></div>
                    {myContribsLoading ? <div style={{ padding: 40 }}><div className="spinner" /></div> : (
                        <div className="table-wrap">
                            <table>
                                <thead>
                                    <tr>
                                        <th>Period</th><th style={{ textAlign: 'right' }}>Employee (₹)</th>
                                        <th style={{ textAlign: 'right' }}>Employer (₹)</th><th style={{ textAlign: 'right' }}>Pension (₹)</th>
                                        <th style={{ textAlign: 'right' }}>Total (₹)</th><th>Posted</th><th>Status</th><th>Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {myContributions.length === 0
                                        ? <tr><td colSpan={8} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>No contribution transactions found</td></tr>
                                        : myContributions.map(c => {
                                            const existing = shortfallForContribution(c.contributionId);
                                            return (
                                                <tr key={c.contributionId}>
                                                    <td className="bold">{c.period}</td>
                                                    <td style={{ textAlign: 'right' }} className="amount">{formatINR(c.employeeAmount)}</td>
                                                    <td style={{ textAlign: 'right' }} className="amount">{formatINR(c.employerAmount)}</td>
                                                    <td style={{ textAlign: 'right' }} className="amount">{formatINR(c.pensionAmount)}</td>
                                                    <td style={{ textAlign: 'right' }} className="amount bold">{formatINR(c.totalAmount)}</td>
                                                    <td>{formatDate(c.postedDate)}</td>
                                                    <td><span className="badge badge-green">{c.status}</span></td>
                                                    <td>
                                                        {(() => {
                                                            if (!existing) {
                                                                return (
                                                                    <button
                                                                        className="btn btn-sm btn-outline"
                                                                        style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}
                                                                        onClick={() => openRaiseShortfall(c)}
                                                                    >
                                                                        Raise Shortfall
                                                                    </button>
                                                                );
                                                            }
                                                            switch (existing.status) {
                                                                case 'Raised':
                                                                    return <span className="badge badge-amber">Pending</span>;
                                                                case 'Rejected':
                                                                    return <span className="badge badge-red">Declined</span>;
                                                                default:
                                                                    return (
                                                                        <button
                                                                            className="btn btn-sm btn-outline"
                                                                            style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}
                                                                            onClick={() => openRaiseShortfall(c)}
                                                                        >
                                                                            Raise Shortfall
                                                                        </button>
                                                                    );
                                                            }
                                                        })()}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {/* MY SHORTFALL REQUEST HISTORY (Member) */}
            {tab === 'contributions' && myShortfalls.length > 0 && (
                <div className="table-card" style={{ marginTop: 16 }}>
                    <div className="table-header"><span className="table-title">My Shortfall Request History ({myShortfalls.length})</span></div>
                    <div className="table-wrap">
                        <table>
                            <thead>
                                <tr>
                                    <th>Period</th><th>My Reason</th><th>Status</th><th>Admin/Employer Note</th><th>Raised</th><th>Resolved/Rejected</th>
                                </tr>
                            </thead>
                            <tbody>
                                {myShortfalls.map(s => (
                                    <tr key={s.shortfallRequestId}>
                                        <td className="bold">{s.period}</td>
                                        <td style={{ maxWidth: 220 }}>{s.reason}</td>
                                        <td>
                                            <span className={`badge ${s.status === 'Resolved' ? 'badge-green' : s.status === 'Rejected' ? 'badge-red' : 'badge-amber'}`}>
                                                {s.status === 'Resolved' ? 'Fixed' : s.status}
                                            </span>
                                        </td>
                                        <td style={{ maxWidth: 220, color: 'var(--text-muted)' }}>{s.resolutionNote || '—'}</td>
                                        <td>{formatDate(s.raisedDate)}</td>
                                        <td>{s.resolvedDate ? formatDate(s.resolvedDate) : '—'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Raise Shortfall Modal — Portal Centered */}
            {raiseTarget && ReactDOM.createPortal(
                <div className="modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={e => e.target === e.currentTarget && setRaiseTarget(null)}>
                    <div className="modal" style={{ maxWidth: 580, width: '100%', margin: 'auto' }}>
                        <div className="modal-head">
                            <span className="modal-title">Raise Shortfall — {raiseTarget.period}</span>
                            <button className="icon-btn" onClick={() => setRaiseTarget(null)}><CloseIcon /></button>
                        </div>
                        <form onSubmit={handleRaiseShortfall}>
                            <div className="modal-body">
                                {raiseErr && <div className="login-error" style={{ marginBottom: 16 }}>{raiseErr}</div>}
                                <div style={{ padding: '12px 16px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 8, marginBottom: 16, fontSize: 13 }}>
                                    Employee: {formatINR(raiseTarget.employeeAmount)} · Employer: {formatINR(raiseTarget.employerAmount)} · Total: {formatINR(raiseTarget.totalAmount)}
                                </div>
                                <div className="form-group">
                                    <label className="form-label">Why are you raising this shortfall? *</label>
                                    <textarea
                                        className="form-input"
                                        rows={5}
                                        required
                                        style={{ minHeight: '130px', resize: 'vertical', lineHeight: '1.5', padding: '12px 14px' }}
                                        placeholder="e.g. My employer amount looks lower than what was deducted from my salary this month..."
                                        value={raiseReason}
                                        onChange={e => setRaiseReason(e.target.value)}
                                    />
                                </div>
                            </div>
                            <div className="modal-foot">
                                <button type="button" className="btn btn-outline" onClick={() => setRaiseTarget(null)}>Cancel</button>
                                <button type="submit" className="btn btn-primary" disabled={raiseSaving || !raiseReason.trim()}>
                                    {raiseSaving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : 'Submit'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>,
                document.body
            )}

            {/* Interest Credit Modal — Portal Centered */}
            {showInterest && ReactDOM.createPortal(
                <div className="modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={e => e.target === e.currentTarget && setShowInterest(false)}>
                    <div className="modal" style={{ maxWidth: 500, width: '100%', margin: 'auto' }}>
                        <div className="modal-head">
                            <span className="modal-title">Credit Annual Interest</span>
                            <button className="icon-btn" onClick={() => setShowInterest(false)}><CloseIcon /></button>
                        </div>
                        <form onSubmit={handleInterestCredit}>
                            <div className="modal-body">
                                {interestErr && <div className="login-error" style={{ marginBottom: 16 }}>{interestErr}</div>}
                                <div className="form-group">
                                    <label className="form-label">Account ID (GUID) *</label>
                                    <input className="form-input" required placeholder="e.g. 6d496f0a-c9e0-44c3-8248-b92567bb79b2"
                                        value={interestForm.accountId} onChange={e => setInterestForm({ ...interestForm, accountId: e.target.value })} />
                                </div>
                                <div className="form-grid">
                                    <div className="form-group">
                                        <label className="form-label">Financial Year *</label>
                                        <input className="form-input" placeholder="e.g. 2025-26" required
                                            value={interestForm.financialYear} onChange={e => setInterestForm({ ...interestForm, financialYear: e.target.value })} />
                                    </div>
                                    <div className="form-group">
                                        <label className="form-label">Interest Rate (% p.a.) *</label>
                                        <input className="form-input" type="number" step="0.01" min="0" max="100" required
                                            value={String(interestForm.interestRate)} onChange={e => setInterestForm({ ...interestForm, interestRate: e.target.value })} />
                                    </div>
                                </div>
                            </div>
                            <div className="modal-foot">
                                <button type="button" className="btn btn-outline" onClick={() => setShowInterest(false)}>Cancel</button>
                                <button type="submit" className="btn btn-primary" disabled={interestSaving}>
                                    {interestSaving ? <span className="spinner" style={{ width: 14, height: 14, margin: 0 }} /> : 'Credit Interest'}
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