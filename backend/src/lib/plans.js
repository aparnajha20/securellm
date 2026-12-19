// Plan definitions. Limits are enforced server-side; the UI only displays them.
export const PLANS = {
  FREE: {
    id: 'FREE', name: 'Free', priceInr: 0,
    maxProjects: 1, scansPerMonth: 5, maxTestsPerScan: 12, maxMembers: 1,
    freeTierTestsOnly: true, ciIntegration: false, pdfReports: false, customTests: false,
    features: ['1 project', '5 scans / month', 'Core attack set (free-tier tests)', 'On-screen report & JSON export'],
  },
  PRO: {
    id: 'PRO', name: 'Pro', priceInr: 2499,
    maxProjects: 10, scansPerMonth: 200, maxTestsPerScan: 100, maxMembers: 3,
    freeTierTestsOnly: false, ciIntegration: true, pdfReports: true, customTests: true,
    features: ['10 projects', '200 scans / month', 'Full test library + custom policy tests', 'CI/CD re-testing on every prompt/model change', 'PDF compliance-style reports', 'Up to 3 members'],
  },
  TEAM: {
    id: 'TEAM', name: 'Team', priceInr: 7999,
    maxProjects: 50, scansPerMonth: 1000, maxTestsPerScan: 200, maxMembers: 25,
    freeTierTestsOnly: false, ciIntegration: true, pdfReports: true, customTests: true,
    features: ['50 projects', '1,000 scans / month', 'Everything in Pro', 'Up to 25 members with roles', 'Vulnerability assignment & audit log'],
  },
};
export const planOf = (org) => PLANS[org.plan] || PLANS.FREE;

export function monthStart(d = new Date()) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}
