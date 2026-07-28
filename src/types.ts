// ─── Shared Domain Types ──────────────────────────────────────────────────────

export interface User {
  userId: string;
  memberId?: string;
  name: string;
  email: string;
  role: 'Member' | 'Employer' | 'FundAdmin' | 'InvestmentOfficer' | 'Compliance' | 'Admin';
  token: string;
  profileImageUrl?: string;
  employeeId?: string;
  organisationId?: string;
}

export interface Member {
  memberId: string;
  membershipNumber: string;
  name: string;
  email: string;
  phone?: string;
  dateOfBirth: string;
  joiningDate: string;
  dateOfRetirement?: string;
  status: string;
  employerId?: string;
  userId?: string;
  profileImageUrl?: string;
  nomineeName?: string;
  nomineeRelation?: string;
  nomineeBankAccount?: string;
  nomineePercent?: number;
}

export interface Employer {
  employerId: string;
  employerCode: string;
  companyName: string;
  registrationNumber: string;
  address?: string;
  contactPerson?: string;
  contactEmail?: string;
  contactPhone?: string;
  portalJoinCode?: string;
  status: string;
}

export interface FundAccount {
  accountId: string;
  memberId: string;
  schemeId: string;
  schemeName?: string;
  accountOpenDate: string;
  employeeContributionBalance: number;
  employerContributionBalance: number;
  pensionBalance: number;
  interestAccrued: number;
  totalBalance: number;
  vestingPercent: number;
  status: string;
}

export interface Claim {
  claimId: string;
  memberId: string;
  memberName: string;
  claimType: string;
  eligibleAmount: number;
  vestedAmount?: number;
  taxDeductible?: number;
  claimDate: string;
  status: string;
  remarks?: string;
  reason?: string;
  description?: string;
  processedByName?: string;
  processedDate?: string;
  rejectionReason?: string;
  disbursedDate?: string;
  transactionReference?: string;
}

export interface ContributionRemittance {
  remittanceId: string;
  employerId: string;
  employerName: string;
  remittancePeriod: string;
  totalEmployeeShare: number;
  totalEmployerShare: number;
  totalPensionAmount: number;
  totalAmount: number;
  remittanceDate: string;
  coverageCount: number;
  status: string | number;
}

export interface MemberContribution {
  contributionId: string;
  memberId: string;
  memberName: string;
  remittanceId?: string;
  period: string;
  employeeAmount: number;
  employerAmount: number;
  pensionAmount: number;
  totalAmount: number;
  postedDate: string;
  status: string;
}

export interface ShortfallRequest {
  shortfallRequestId: string;
  contributionId: string;
  memberId: string;
  memberName: string;
  period: string;
  employeeAmount: number;
  employerAmount: number;
  pensionAmount: number;
  totalAmount: number;
  employerId: string;
  employerName: string;
  reason: string;
  status: 'Raised' | 'Resolved' | 'Rejected' | string;
  raisedDate: string;
  resolutionNote?: string;
  resolvedDate?: string;
}

export interface LedgerEntry {
  entryId: string;
  accountId: string;
  entryType: string;
  amount: number;
  balanceAfter: number;
  referenceId?: string;
  entryDate: string;
  status: string;
  memberId?: string;
  memberName?: string;
}

export interface FundScheme {
  schemeId: string;
  schemeName: string;
  schemeCode: string;
  schemeType: number | string;
  employeeContributionRate: number;
  employerContributionRate: number;
  interestRatePA: number;
  vestingYears: number;
  vestingPercent: number;
  description?: string;
  status: string | number;
}

export interface Investment {
  portfolioId: string;
  schemeId: string;
  schemeName?: string;
  allocationPercent?: number;
  investedValue?: number;
  yieldEarned?: number;
  assetClass: string;
  assetName: string;
  quantity: number;
  purchasePrice: number;
  currentValue: number;
  purchaseDate: string;
  maturityDate?: string;
}

export interface AnnuityPlan {
  annuityId: string;
  memberId: string;
  memberName: string;
  planType: number | string;
  purchaseValue: number;
  monthlyPension: number;
  annuityStartDate: string;
  nomineeName?: string;
  nomineeRelation?: string;
  nomineeBankAccount?: string;
  nomineePercent?: number;
  status: number | string;
  isDisbursedThisMonth?: boolean;
}

export interface AnnuityRequest {
  requestId: string;
  memberId: string;
  memberName: string;
  membershipNumber: string;
  planType: number | string;
  pensionBalanceAtRequest: number;
  estimatedMonthly: number;
  note?: string;
  status: string | number;
  requestedAt: string;
  reviewedAt?: string;
  reviewNote?: string;
}

export interface AnnuityEligibility {
  memberId: string;
  isEligible: boolean;
  ageYears: number;
  serviceYears: number;
  contributionMonths: number;
  pensionBalance: number;
  failureReasons: string[];
}

export interface PensionDisbursement {
  disbursementId: string;
  annuityId: string;
  memberId: string;
  memberName: string;
  month: number;
  year: number;
  grossAmount: number;
  taxDeducted: number;
  netAmount: number;
  disbursedDate?: string;
  status: string;
}

export interface Notification {
  notificationId: string;
  userId: string;
  message: string;
  category: string;
  status: string | number;
  createdDate: string;
}

export interface AuditLog {
  auditId?: string;
  timestamp: string;
  action: string;
  entityType: string;
  recordId?: string;
  userName?: string;
}
