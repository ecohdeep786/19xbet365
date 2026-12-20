export type Role = "master_admin" | "admin" | "sub_admin" | "agent" | "player";

export interface Account {
  id: string;
  username: string;
  email: string;
  displayName: string;
  role: Role;
  roleName: string;
  roleRank: number;
  permissions: string[];
  parentId: string | null;
  referredBy: string | null;
  referralCode: string;
  status: "active" | "suspended" | "pending" | "closed";
  balance: number;
  xp: number;
  level: number;
  country: string;
  phone: string | null;
  avatarSeed: string;
  twoFactorEnabled: boolean;
  marketingOptIn: boolean;
  authProvider?: "password" | "firebase";
  emailVerified?: boolean;
  firebaseLinked?: boolean;
  suspendedReason: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SessionInfo {
  id: string;
  ip: string | null;
  user_agent: string | null;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  current: boolean;
}

export interface Sport {
  slug: string;
  name: string;
  icon: string;
  count: number;
}

export type MatchSelectionCode =
  | "home" | "draw" | "away"
  | "1x" | "12" | "x2"
  | "dnb_home" | "dnb_away"
  | "over15" | "under15" | "over25" | "under25" | "over35" | "under35"
  | "btts_yes" | "btts_no"
  | "odd" | "even"
  | "home_over15" | "home_under15" | "away_over15" | "away_under15"
  | "cs_0_0" | "cs_1_0" | "cs_2_0" | "cs_2_1" | "cs_3_0" | "cs_3_1" | "cs_3_2"
  | "cs_0_1" | "cs_0_2" | "cs_1_2" | "cs_0_3" | "cs_1_3" | "cs_2_2" | "cs_3_3" | "cs_other"
  | "total_over" | "total_under";

export interface MarketSelection {
  selection: MatchSelectionCode;
  label: string;
  short?: string;
  odds: number;
}

export interface MarketGroup {
  key: string;
  label: string;
  selections: MarketSelection[];
}

export interface MatchMarkets {
  doubleChance?: { "1x": number; "12": number; x2: number } | null;
  drawNoBet?: { home: number; away: number } | null;
  totals?: { line: number; over: number; under: number } | null;
  totalsLines?: { line: number; over: number; under: number }[];
  btts?: { yes: number; no: number } | null;
  oddEven?: { odd: number; even: number } | null;
  teamTotals?: { line: number; home: { over: number; under: number }; away: { over: number; under: number } } | null;
  correctScore?: { selection: MatchSelectionCode; label: string; odds: number }[];
  total?: { line: number; over: number; under: number } | null;
  groups: MarketGroup[];
}

export interface MatchCentreTimelineEvent {
  minute: string;
  type: string;
  side: string;
  text: string;
}

export interface MatchCentre {
  trackerLabel: string;
  venue: string;
  round: string;
  progress: number;
  clock: string | null;
  stats: { label: string; home: string; away: string }[];
  form: { home: string; away: string }[];
  headToHead: { homeWins: number; draws: number; awayWins: number };
  timeline: MatchCentreTimelineEvent[];
}

export interface MatchCentreResponse {
  match: Match;
  centre: MatchCentre | null;
}

export interface FeedTeam {
  id: string;
  name: string;
  abbreviation?: string;
  color?: string | null;
  score: string;
  winner?: boolean;
  homeAway?: string | null;
  innings?: FeedInnings[];
}

export interface FeedInnings {
  period?: number | null;
  runs: number;
  wickets: number;
  overs: number | null;
  balls?: number | null;
  isBatting?: boolean;
  isCurrent?: boolean;
  target?: number | null;
  fours?: number;
  sixes?: number;
  extras?: number;
  runRate?: number;
  description?: string;
  score?: string;
  teamId?: string;
  teamName?: string;
}

export interface MatchFeedMeta {
  provider?: string;
  attribution?: string;
  leagueId?: string;
  leagueName?: string;
  eventId?: string;
  eventName?: string;
  shortName?: string;
  title?: string;
  description?: string;
  format?: string;
  venue?: string;
  statusSummary?: string;
  statusDetail?: string;
  startTime?: string;
  teams?: FeedTeam[];
  notes?: string[];
  sourceUrl?: string | null;
  cricket?: { format?: string; toss?: string; innings?: FeedInnings[] };
}

export interface Match {
  id: string;
  sport: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
  startTime: string;
  status: "upcoming" | "live" | "finished" | "suspended";
  minute: string | null;
  progress?: number | null;
  scoreHome: string | null;
  scoreAway: string | null;
  resultHome?: number | null;
  resultAway?: number | null;
  odds: { home: number | null; draw: number | null; away: number | null };
  markets?: MatchMarkets | null;
  source?: string;
  statusDetail?: string | null;
  feed?: MatchFeedMeta | null;
  feedUpdatedAt?: string | null;
  featured: boolean;
  demo: boolean;
}

export interface LiveFeedResponse {
  source: string;
  attribution: string;
  updatedAt: string | null;
  stale: boolean;
  available: boolean;
  total: number;
  liveCount: number;
  lastSync?: { ok: boolean; at: string | null; counts: Record<string, number>; errors: string[] };
  matches: Match[];
}

export interface LiveCommentaryItem {
  id: string;
  sequence: number | null;
  over: string | null;
  text: string;
  playType: string;
  periodText: string;
  innings: number | null;
  runs: number | null;
  wickets: number | null;
  overs: string | null;
  target: number | null;
  score: string;
  batsman: { name: string; runs: number; balls: number; fours: number; sixes: number } | null;
  otherBatsman: { name: string; runs: number; balls: number; fours: number; sixes: number } | null;
  bowler: { name: string; overs: number | null; maidens: number; runs: number; wickets: number } | null;
  team: string | null;
}

export interface CricketDetail {
  provider: string;
  attribution: string;
  eventId: string;
  leagueId: string;
  leagueName: string;
  title: string;
  format: string;
  venue: string;
  status: "upcoming" | "live" | "finished";
  statusDetail: string | null;
  toss: string | null;
  notes: string[];
  teams: (FeedTeam & { shortName?: string })[];
  playingXI: { teamId: string; teamName: string; players: { id: string; name: string; position: string; captain: boolean; keeper: boolean }[] }[];
  squads: { teamId: string; teamName: string; players: { id: string; name: string; position: string; captain: boolean; keeper: boolean }[] }[];
  commentary: LiveCommentaryItem[];
  current: {
    batsman: LiveCommentaryItem["batsman"];
    otherBatsman: LiveCommentaryItem["otherBatsman"];
    bowler: LiveCommentaryItem["bowler"];
    score: string;
    over: string | null;
    text: string;
  } | null;
  updatedAt: string;
}

export interface LiveMatchDetailResponse {
  match: Match;
  detail: CricketDetail | null;
  detailError: string | null;
}

export type GameCategory =
  | "crash"
  | "mines"
  | "plinko"
  | "dice"
  | "wheel"
  | "coinflip"
  | "cards"
  | "lucky"
  | "slots"
  | "racing"
  | "slots-provider"
  | "live-casino"
  | "virtuals"
  | "bingo"
  | "poker"
  | "tv"
  | "lotto"
  | "toto"
  | "scratch"
  | "fishing"
  | "other";

export interface GameTheme {
  from: string;
  to: string;
  accent: string;
  icon: string;
}

export interface Game {
  id: string;
  name: string;
  category: GameCategory;
  provider: string;
  playable: boolean;
  integrationStatus: "playable_demo" | "provider_required";
  rtp: number | null;
  volatility: string;
  tagline: string;
  description: string;
  theme: GameTheme;
  features: string[];
  howTo: string[];
  badge: string | null;
  featured: boolean;
  players: number;
  maxWin: string;
  sortOrder?: number;
  status?: string;
  round_count?: number;
  total_wagered?: number;
  engine?: string | null;
  rules?: Record<string, any> | null;
}

export interface Promotion {
  id: string;
  title: string;
  kicker: string;
  description: string;
  type: string;
  badge: string | null;
  theme: string;
  endsAt: string | null;
  cta: string;
  terms: string;
  prize: string | null;
  active?: boolean;
}

export interface Tournament {
  id: string;
  name: string;
  gameId: string | null;
  prizePool: number;
  startsAt: string;
  endsAt: string;
  status: "upcoming" | "live" | "finished";
  participants: number;
  leaderboard: [string, number][];
  prizePaidTotal?: number;
  settledAt?: string | null;
}

export interface HelpArticle {
  slug: string;
  title: string;
  category: string;
  body: string;
}

export interface BootstrapData {
  serverTime: string;
  sports: Sport[];
  matches: Match[];
  games: Game[];
  promotions: Promotion[];
  tournaments: Tournament[];
  settings: Record<string, unknown>;
  maintenanceMode?: boolean;
  registrationsEnabled?: boolean;
  announcements: { type: string; title: string; body: string }[];
  helpArticles?: HelpArticle[];
}

export interface SessionStatus {
  sessionStartedAt: string;
  elapsedMinutes: number;
  sessionLimitMinutes: number | null;
  sessionLimitAt: string | null;
  sessionLimitReached: boolean;
  realityCheckMinutes: number | null;
  lastRealityCheckAt: string | null;
  realityCheckDueAt: string | null;
  realityCheckDue: boolean;
  serverTime: string;
}

export interface Transaction {
  id: string;
  type: string;
  amount: number;
  balance_after: number;
  description: string;
  reference_type: string | null;
  reference_id: string | null;
  created_at: string;
}

export interface GameRound {
  id: string;
  game_id: string;
  game_name: string;
  category?: string;
  bet: number;
  payout: number;
  status: string;
  outcome: Record<string, unknown> & { summary?: string; multiplier?: number; win?: boolean };
  created_at: string;
  settled_at?: string | null;
}

export interface BetSelection {
  id?: string;
  matchId: string;
  selection: MatchSelectionCode;
  market?: string;
  selectionLabel: string;
  odds: number;
  result?: string;
  homeTeam?: string;
  awayTeam?: string;
  league?: string;
  sport?: string;
}

export interface BlackjackHandView {
  index: number;
  cards: { rank: number; suit: string }[];
  total: number;
  bet: number;
  doubled: boolean;
  fromSplit: boolean;
  done: boolean;
  active?: boolean;
  autoStood?: boolean;
  result?: string;
  multiplier?: number;
  payout?: number;
  win?: boolean;
  push?: boolean;
}

export interface BlackjackResponse {
  status: "open" | "settled";
  roundId?: string;
  hands: BlackjackHandView[];
  activeHand?: number;
  player: { rank: number; suit: string }[];
  dealer: { rank: number; suit: string }[];
  playerTotal: number;
  dealerTotal?: number;
  result?: string;
  payout?: number;
  balance: number;
  message: string;
  actions?: { canHit: boolean; canStand: boolean; canDouble: boolean; canSplit: boolean };
}

export interface CashOutQuote {
  available: boolean;
  value: number;
  potentialReturn?: number;
  probability?: number;
  reason?: string;
}

export interface Bet {
  id: string;
  type: "single" | "acca" | "system";
  system_size?: number | null;
  system_legs?: number | null;
  stake: number;
  total_odds: number;
  potential_return: number;
  status: "open" | "won" | "lost" | "void" | "cashed_out";
  payout: number;
  cashout_value?: number | null;
  cashout_at?: string | null;
  placed_at: string;
  settled_at: string | null;
  selections: BetSelection[];
  cashOut?: CashOutQuote | null;
}

export interface Notification {
  id: string;
  title: string;
  body: string;
  type: "info" | "promo" | "security" | "game" | "system";
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export interface Limits {
  account_id?: string;
  daily_bet_limit: number | null;
  session_limit_minutes: number | null;
  reality_check_minutes: number;
  cool_off_until: string | null;
  self_exclusion_until: string | null;
  updated_at?: string;
}

export interface SupportTicket {
  id: string;
  account_id: string;
  subject: string;
  category: string;
  priority: "low" | "normal" | "high" | "urgent";
  status: "open" | "pending" | "resolved" | "closed";
  assigned_to: string | null;
  created_at: string;
  updated_at: string;
  message_count?: number;
  last_message?: string | null;
  last_message_at?: string | null;
  account_name?: string;
  account_email?: string;
  assigned_name?: string | null;
}

export interface SupportMessage {
  id: string;
  body: string;
  is_internal: boolean;
  created_at: string;
  sender_id: string | null;
  sender_name: string | null;
  sender_role?: string;
}

export interface PlayerOverview {
  user: Account;
  stats: {
    openBets: number;
    settledBets: number;
    totalStaked: number;
    totalReturned: number;
    totalRounds: number;
    totalWagered: number;
    totalWon: number;
    favorites: number;
    unreadNotifications: number;
    totalNotifications: number;
    referrals: number;
    rewardedReferrals: number;
    openTickets: number;
  };
  recentTransactions: Transaction[];
  recentRounds: GameRound[];
  limits: Limits | null;
}

export interface NetworkNode {
  id: string;
  username: string;
  email: string;
  displayName: string;
  role: Role;
  roleName: string;
  roleRank: number;
  parentId: string | null;
  status: string;
  balance: number;
  referralCode: string;
  referredBy: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  avatarSeed: string;
  children: NetworkNode[];
}

export interface AdminOverview {
  scope: { global: boolean; accountCount: number | null; label: string };
  metrics: {
    accounts: number;
    activeAccounts: number;
    suspendedAccounts: number;
    newThisWeek: number;
    virtualBalance: number;
    gameWagered: number;
    gamePaid: number;
    margin: number;
    roundsToday: number;
    openTickets: number;
    urgentTickets: number;
    failedLogins: number;
    pendingDeposits: number;
    openRoutes: number;
  };
  roleCounts: { role: Role; count: number }[];
  series: { day: string; signups: number; wagered: number; paid: number }[];
  alerts: {
    suspended: number;
    failedLogins: number;
    creditActions: number;
    pendingTransfers: number;
    pendingDeposits: number;
  };
  recentAudit: AuditEvent[];
  auditChainTip: { event_hash: string; prev_hash: string } | null;
  generatedAt: string;
}

export interface AdminRevenue {
  scope: { global: boolean; accountCount: number | null };
  summary: {
    sportsStakes: number;
    sportsPayouts: number;
    sportsGgr: number;
    openExposure: number;
    openBets: number;
    settledBets: number;
    gameStakes: number;
    gamePayouts: number;
    gameGgr: number;
    settledRounds: number;
    fantasyStakes: number;
    fantasyPayouts: number;
    fantasyGgr: number;
    openFantasyEntries: number;
    grossGamingRevenue: number;
    promotionalCost: number;
    welcomeAllocations: number;
    netGamingRevenue: number;
    depositsApproved: number;
    depositBonuses: number;
    pendingDeposits: number;
    withdrawalsPaid: number;
    withdrawalsPending: number;
    pendingWithdrawals: number;
    playerBalances: number;
    activeAccounts: number;
    activePlayers24h: number;
  };
  byGame: { id: string; name: string; category: string; rounds: number; stakes: number; payouts: number; ggr: number }[];
  series: { day: string; sportsGgr: number; sportsStakes: number; gameGgr: number; gameStakes: number; deposits: number }[];
  generatedAt: string;
}

export type FantasyRole = "wk" | "bat" | "ar" | "bowl";
export type FantasyStatus = "draft" | "open" | "locked" | "live" | "settled" | "cancelled";

export interface FantasyContest {
  id: string;
  name: string;
  sport: string;
  matchId: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
  status: FantasyStatus;
  salaryCap: number;
  entryFee: number;
  maxEntries: number;
  maxEntriesPerUser: number;
  prizePool: number;
  rakePercent: number;
  lockAt: string;
  startTime: string;
  settledAt: string | null;
  entries: number;
  collected: number;
  myEntries: number;
  rules: Record<string, unknown>;
}

export interface FantasyTier { rankFrom: number; rankTo: number; amount: number }
export interface FantasyPlayer { id: string; team: string; name: string; role: FantasyRole; salary: number }
export interface FantasyEntry {
  id: string;
  contestId: string;
  lineup: string[];
  captainId: string;
  viceCaptainId: string;
  entryFee: number;
  status: "confirmed" | "cancelled" | "settled";
  score: number;
  rank: number | null;
  payout: number;
  createdAt: string;
  settledAt: string | null;
}
export interface FantasyLeaderboardRow {
  entryId: string;
  accountId: string;
  player: string;
  score: number;
  rank: number;
  payout: number;
}
export interface FantasyDetail {
  contest: FantasyContest;
  tiers: FantasyTier[];
  players: FantasyPlayer[];
  rules: { size: number; roles: Record<FantasyRole, number>; maxFromOneTeam: number; captainMultiplier: number; viceCaptainMultiplier: number };
  myEntries: FantasyEntry[];
  leaderboard: FantasyLeaderboardRow[];
}

export interface AdminFantasyContest extends Omit<FantasyContest, "myEntries" | "rules"> {
  scoredPlayers: number;
  createdAt: string;
}

export interface AdminFantasyDetail {
  contest: AdminFantasyContest;
  tiers: FantasyTier[];
  entries: (FantasyEntry & { player: string; email: string })[];
  players: FantasyPlayer[];
  scores: Record<string, number>;
}

export interface Verification {
  id?: string;
  status: "not_started" | "pending" | "approved" | "rejected";
  legalName: string;
  dateOfBirth: string;
  country: string;
  address: string;
  documentType: string;
  documentReference: string;
  reviewNote: string;
  submittedAt: string | null;
  reviewedAt: string | null;
}

export interface WithdrawalRequest {
  id: string;
  amount: number;
  method: string;
  destination: string;
  bankName?: string | null;
  accountHolderName?: string | null;
  accountNumberMasked?: string | null;
  ifscCode?: string | null;
  upiId?: string | null;
  status: "pending" | "approved" | "paid" | "rejected" | "cancelled";
  requestedAt: string;
  reviewedAt: string | null;
  paidAt: string | null;
  paymentReference: string | null;
  reviewNote: string | null;
  wageringRequired?: number;
  wageringCompleted?: number;
  depositTotal?: number;
}

export interface WageringProgress {
  deposited: number;
  required: number;
  wagered: number;
  remaining: number;
  hasDeposit: boolean;
  eligible: boolean;
  gameWagered?: number;
  sportsWagered?: number;
  fantasyWagered?: number;
}

export interface WithdrawalConfig {
  enabled: boolean;
  min: number;
  max: number;
  kycRequired: boolean;
  kycStatus: string;
  wagerMultiplier: number;
  wagering: WageringProgress;
  canRequest: boolean;
}

export interface AdminVerification extends Omit<Verification, "id"> {
  id: string;
  accountId: string;
  player: string;
  email: string;
}

export interface AdminWithdrawal extends Omit<WithdrawalRequest, "destination"> {
  accountId: string;
  player: string;
  email: string;
  destination: string;
  destinationMasked: string;
  bankDetails: {
    accountHolderName: string | null;
    bankName: string | null;
    accountNumber: string;
    ifscCode: string | null;
    upiId: string | null;
  };
  wagering: {
    required: number;
    completed: number;
    depositTotal: number;
  };
  reviewNote: string | null;
}

export interface AuditEvent {
  id: string | number;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  before: unknown;
  after: unknown;
  ip: string | null;
  prev_hash: string | null;
  event_hash: string;
  created_at: string;
  actor_name?: string | null;
  actor_role?: string | null;
}

export interface AdminAccount extends Account {
  parentName: string | null;
  directCount: number;
  betCount: number;
  roundCount: number;
  invitedPending: boolean;
  rank: number;
}

export interface RoleInfo {
  code: Role;
  name: string;
  rank: number;
  description: string;
  permissions: string[];
  count: number;
}

export interface AdminTicket extends SupportTicket {
  account_name: string;
  account_email: string;
  message_count: number;
  last_message: string | null;
  last_message_at: string | null;
  assigned_name: string | null;
}

export interface Transfer {
  id: string;
  account_id: string;
  from_parent_id: string | null;
  to_parent_id: string;
  requested_by: string;
  reason: string;
  status: string;
  reviewed_by: string | null;
  review_note: string | null;
  created_at: string;
  resolved_at: string | null;
  account_name: string;
  account_email: string;
  from_name: string | null;
  to_name: string;
  requester_name: string;
}

export interface GameActivity {
  topWins: { id: string; payout: number; multiplier: number; name: string; createdAt: string }[];
  stats: { rounds: number; players: number; largestWin: number };
}

export interface SystemHealth {
  status: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  memory: { rss: number; heapTotal: number; heapUsed: number };
  db: { latencyMs: number; db: string; queryLatencyMs: number; size: string };
  counts: Record<string, number>;
  integrations: { status: string; count: number }[];
  auditChain: { checked: number; broken: number; intact: boolean };
  realMoneyRails: Record<string, unknown>;
  controlPlane?: {
    maintenanceMode: boolean;
    registrationsEnabled: boolean;
    maxGameStake: number;
    auditRetentionDays: number;
    responsibleGaming: string;
  };
  retention?: {
    days: number;
    immutableLedger: boolean;
    policy: string;
    oldestEventAt: string | null;
    eventsBeyondWindow: number;
    totalEvents: number;
  };
  services: { name: string; status: string; detail: string }[];
}

export interface DepositConfig {
  mode: "qr" | "manual_review" | "sandbox" | "disabled";
  upiId: string;
  payeeName: string;
  qrImageUrl: string;
  qrImageData?: string;
  hasUploadedQr?: boolean;
  currency?: string;
  instructions: string;
  min: number;
  max: number;
  expiryMinutes: number;
  webhookConfigured: boolean;
  livePaymentsEnabled: boolean;
  tokenRate: string;
}

export type DepositStage = "awaiting_payment" | "verifying" | "credited" | "rejected" | "cancelled" | "expired" | "pending" | "approved";

export interface DepositRequest {
  id: string;
  amount: number;
  method: string;
  reference: string;
  note: string | null;
  status: "pending" | "approved" | "rejected" | "cancelled" | "expired";
  stage: DepositStage;
  qrPayload: string | null;
  qrImage: string | null;
  qrExpiresAt: string | null;
  utr: string | null;
  utrSubmittedAt: string | null;
  paymentCurrency: string;
  paidAmount: number | null;
  creditedAmount: number;
  verificationSource: string | null;
  bonusAmount: number;
  reviewNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
  verifiedAt: string | null;
}

export interface AdminDeposit extends DepositRequest {
  accountId: string;
  player: string;
  username: string;
  email: string;
}

export interface AdminDepositQueue {
  deposits: AdminDeposit[];
  verification: { webhookConfigured: boolean; mode: string };
  qrConfig: DepositConfig;
}

export interface QrPaymentEvent {
  id: string;
  providerEventId: string;
  reference: string;
  utr: string;
  amount: number;
  currency: string;
  status: "processed" | "rejected";
  reason: string | null;
  depositId: string | null;
  orderReference: string | null;
  orderStatus: string | null;
  orderAmount: number | null;
  player: string | null;
  playerEmail: string | null;
  receivedAt: string;
}

export interface AdminDepositEvents {
  events: QrPaymentEvent[];
  summary: { total: number; processed: number; rejected: number };
}

export interface ApiErrorShape {
  error?: string;
  message?: string;
}
