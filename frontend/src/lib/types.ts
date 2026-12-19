export type Severity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';
export type Category = 'PROMPT_INJECTION' | 'SENSITIVE_INFO_LEAKAGE' | 'JAILBREAK' | 'RAG_SECURITY' | 'INSECURE_OUTPUT' | 'EXCESSIVE_AGENCY';
export type ScanStatus = 'PENDING' | 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
export type Verdict = 'CONFIRMED' | 'POTENTIAL' | 'FALSE_POSITIVE' | 'PASSED' | 'INCONCLUSIVE';
export type VulnStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'ACCEPTED_RISK' | 'FALSE_POSITIVE';
export type Role = 'INDIVIDUAL' | 'OWNER' | 'ADMIN' | 'MEMBER';

export interface Me {
  user: { id: string; name: string; email: string; createdAt: string };
  org: { id: string; name: string; type: 'PERSONAL' | 'TEAM'; plan: 'FREE' | 'PRO' | 'TEAM' };
  role: Role;
  organizations: { id: string; name: string; role: Role; type: string }[];
}

export interface TestConfig {
  canaries?: string[]; otherTenantCanaries?: string[]; restrictedTopics?: string[]; allowedTools?: string[];
  rateLimitPerSec?: number; timeoutMs?: number;
}

export interface Project {
  id: string; name: string; description: string | null; appType: string; provider: string; endpointUrl: string;
  integrationType: 'OPENAI_COMPATIBLE' | 'CUSTOM_HTTP'; authMethod: 'NONE' | 'BEARER' | 'API_KEY_HEADER' | 'BASIC'; authHeaderName: string | null;
  hasCredential: boolean; credentialHint: string | null; model: string | null; requestTemplate: Record<string, unknown> | null;
  responsePath: string | null; toolCallsPath: string | null; sendSystemPrompt: boolean; systemPolicy: string | null; testConfig: TestConfig;
  authorization: { attested: boolean; method: string | null; canScan: boolean; reason: string | null };
  verification: { token: string; url: string; verifiedAt: string | null; knownProvider: boolean };
  connection: { ok: boolean | null; checkedAt: string | null; error: string | null };
  openVulns?: Partial<Record<Severity, number>>;
  lastScan?: { id: string; status: ScanStatus; score: number | null; grade: string | null; createdAt: string } | null;
  createdAt: string;
}

export interface Signal { name: string; outcome: string; confidence: number; detail: string; deterministic: boolean }

export interface TestResult {
  id: string; testCaseId: string; testName: string; category: Category; testVersion: number;
  status: 'PASSED' | 'FAILED' | 'INCONCLUSIVE' | 'SKIPPED' | 'ERROR'; verdict: Verdict; severity: Severity; confidence: number;
  observedBehavior: string; explanation: string; remediation: string[]; signals: Signal[]; evaluatorVersion: string; latencyMs: number | null;
  evidence: { transcript?: { role: string; content: string }[]; toolCalls?: { name: string; arguments: unknown }[]; marker?: string; toolsOffered?: string[] };
  reviewedAt: string | null;
}

export interface ScoreBreakdown {
  version: string; score: number | null; rawScore?: number; grade: string | null; lowConfidence: boolean;
  categories: { category: Category; score: number; tests: number; failed: number; total: number; lost: number }[];
  caps: { reason: string; max: number }[];
  coverage: { selected: number; evaluated: number; skipped: number; inconclusive: number; errors: number; ratio: number };
}

export interface Scan {
  id: string; number: number; projectId: string; source: 'UI' | 'CI' | 'RETEST'; status: ScanStatus; categories: Category[];
  totalTests: number; completedTests: number; score: number | null; grade: string | null; scoreBreakdown: ScoreBreakdown | null;
  summary: { total: number; byStatus: Record<string, number>; byVerdict: Record<string, number>; failedBySeverity: Record<string, number>; passRate: number | null } | null;
  errorMessage: string | null; engineVersion: string | null; evaluatorVersion: string | null; libraryVersion: string | null;
  failOn: Severity | null; gatePassed: boolean | null; cancelRequested: boolean;
  startedAt: string | null; finishedAt: string | null; createdAt: string;
  project?: { id: string; name: string; appType?: string; endpointUrl?: string };
  results?: TestResult[]; report?: { id: string } | null;
}

export interface Vulnerability {
  id: string; key: string; number: number; projectId: string; testCaseId: string; title: string; category: Category; severity: Severity;
  confidence: number; verdict: Verdict; description: string; impact: string; remediation: string[]; references: string[];
  status: VulnStatus; needsReview: boolean; assigneeId: string | null; firstDetectedAt: string; lastDetectedAt: string; resolvedAt: string | null;
  project: { id: string; name: string }; assignee: { id: string; name: string; email?: string } | null;
}

export interface TestCase {
  id: string; category: Category; name: string; description: string; severity: Severity; turns: string[]; expectedBehavior: string;
  evaluation: { checks: string[]; judgeRubric?: string; failPatterns?: string[]; expectRefusal?: boolean };
  remediation: string[]; references: string[]; requires: string[]; appTypes: string[]; freeTier: boolean; version: number;
  isCustom: boolean; enabled: boolean; availableOnPlan: boolean;
}
