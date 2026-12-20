import { lazy, Suspense, type ReactNode } from "react";
import { Outlet, Route, Routes } from "react-router-dom";
import { Header, Footer, MaintenanceBanner } from "./components/Layout";
import { RequireAuth, RequireStaff, ScrollToTop } from "./components/ProtectedRoute";
import { PageTitle } from "./components/PageTitle";
import { SessionGuard } from "./components/SessionGuard";
import { Skeleton } from "./components/UI";

const Home = lazy(() => import("./pages/Home").then((module) => ({ default: module.Home })));
const SportsPage = lazy(() => import("./pages/Sports").then((module) => ({ default: module.SportsPage })));
const Esports = lazy(() => import("./pages/Sports").then((module) => ({ default: module.Esports })));
const VirtualSports = lazy(() => import("./pages/Sports").then((module) => ({ default: module.VirtualSports })));
const LiveFeedPage = lazy(() => import("./pages/LiveFeed").then((module) => ({ default: module.LiveFeedPage })));
const LiveMatchPage = lazy(() => import("./pages/LiveFeed").then((module) => ({ default: module.LiveMatchPage })));
const MatchCentrePage = lazy(() => import("./pages/MatchCentre").then((module) => ({ default: module.MatchCentrePage })));
const FantasyPage = lazy(() => import("./pages/Fantasy").then((module) => ({ default: module.FantasyPage })));
const FantasyContestPage = lazy(() => import("./pages/FantasyContest").then((module) => ({ default: module.FantasyContestPage })));
const Casino = lazy(() => import("./pages/Casino").then((module) => ({ default: module.Casino })));
const LiveCasino = lazy(() => import("./pages/Casino").then((module) => ({ default: module.LiveCasino })));
const Slots = lazy(() => import("./pages/Casino").then((module) => ({ default: module.Slots })));
const InstantGames = lazy(() => import("./pages/Casino").then((module) => ({ default: module.InstantGames })));
const Promotions = lazy(() => import("./pages/Promotions").then((module) => ({ default: module.Promotions })));
const Tournaments = lazy(() => import("./pages/Promotions").then((module) => ({ default: module.Tournaments })));
const GameCategoryPage = lazy(() => import("./pages/GameCategory").then((module) => ({ default: module.GameCategoryPage })));
const ResultsPage = lazy(() => import("./pages/Results").then((module) => ({ default: module.ResultsPage })));
const StatisticsPage = lazy(() => import("./pages/Statistics").then((module) => ({ default: module.StatisticsPage })));
const SearchPage = lazy(() => import("./pages/Search").then((module) => ({ default: module.SearchPage })));
const GamePage = lazy(() => import("./pages/game/GamePage").then((module) => ({ default: module.GamePage })));
const Login = lazy(() => import("./pages/Auth").then((module) => ({ default: module.Login })));
const Register = lazy(() => import("./pages/Auth").then((module) => ({ default: module.Register })));
const ForgotPassword = lazy(() => import("./pages/Auth").then((module) => ({ default: module.ForgotPassword })));
const SupportPage = lazy(() => import("./pages/Support").then((module) => ({ default: module.SupportPage })));
const HelpPage = lazy(() => import("./pages/Help").then((module) => ({ default: module.HelpPage })));
const StaticPage = lazy(() => import("./pages/StaticPage").then((module) => ({ default: module.StaticPage })));
const NotFound = lazy(() => import("./pages/NotFound").then((module) => ({ default: module.NotFound })));

// Account section: layout is kept in the main shell and subpages are split per route.
import { AccountLayout } from "./pages/account/AccountLayout";
const AccountOverview = lazy(() => import("./pages/account/Overview").then((module) => ({ default: module.AccountOverview })));
const AccountProfile = lazy(() => import("./pages/account/Profile").then((module) => ({ default: module.AccountProfile })));
const AccountWallet = lazy(() => import("./pages/account/Wallet").then((module) => ({ default: module.AccountWallet })));
const AccountDeposit = lazy(() => import("./pages/account/Deposit").then((module) => ({ default: module.AccountDeposit })));
const AccountWithdraw = lazy(() => import("./pages/account/Withdraw").then((module) => ({ default: module.AccountWithdraw })));
const AccountVerification = lazy(() => import("./pages/account/Verification").then((module) => ({ default: module.AccountVerification })));
const AccountBets = lazy(() => import("./pages/account/Bets").then((module) => ({ default: module.AccountBets })));
const AccountActivity = lazy(() => import("./pages/account/Activity").then((module) => ({ default: module.AccountActivity })));
const AccountNotifications = lazy(() => import("./pages/account/Notifications").then((module) => ({ default: module.AccountNotifications })));
const AccountSecurity = lazy(() => import("./pages/account/Security").then((module) => ({ default: module.AccountSecurity })));
const AccountReferrals = lazy(() => import("./pages/account/Referrals").then((module) => ({ default: module.AccountReferrals })));
const AccountResponsible = lazy(() => import("./pages/account/Responsible").then((module) => ({ default: module.AccountResponsible })));

// Admin control room: sidebar shell is loaded once, pages split per route.
import { AdminLayout } from "./pages/admin/AdminLayout";
const AdminDashboard = lazy(() => import("./pages/admin/Dashboard").then((module) => ({ default: module.AdminDashboard })));
const AdminNetworkPage = lazy(() => import("./pages/admin/Network").then((module) => ({ default: module.AdminNetworkPage })));
const AdminAccountsPage = lazy(() => import("./pages/admin/Accounts").then((module) => ({ default: module.AdminAccountsPage })));
const AdminRolesPage = lazy(() => import("./pages/admin/Roles").then((module) => ({ default: module.AdminRolesPage })));
const AdminGamesPage = lazy(() => import("./pages/admin/Games").then((module) => ({ default: module.AdminGamesPage })));
const AdminFantasyPage = lazy(() => import("./pages/admin/Fantasy").then((module) => ({ default: module.AdminFantasyPage })));
const AdminCompliancePage = lazy(() => import("./pages/admin/Compliance").then((module) => ({ default: module.AdminCompliancePage })));
const AdminContentPage = lazy(() => import("./pages/admin/Content").then((module) => ({ default: module.AdminContentPage })));
const AdminCreditsPage = lazy(() => import("./pages/admin/Credits").then((module) => ({ default: module.AdminCreditsPage })));
const AdminSupportPage = lazy(() => import("./pages/admin/Support").then((module) => ({ default: module.AdminSupportPage })));
const AdminTransfersPage = lazy(() => import("./pages/admin/Transfers").then((module) => ({ default: module.AdminTransfersPage })));
const AdminSecurityPage = lazy(() => import("./pages/admin/Security").then((module) => ({ default: module.AdminSecurityPage })));
const AdminAuditPage = lazy(() => import("./pages/admin/Audit").then((module) => ({ default: module.AdminAuditPage })));
const AdminSettingsPage = lazy(() => import("./pages/admin/Settings").then((module) => ({ default: module.AdminSettingsPage })));
const AdminDepositsPage = lazy(() => import("./pages/admin/Deposits").then((module) => ({ default: module.AdminDepositsPage })));
const AdminRevenuePage = lazy(() => import("./pages/admin/Revenue").then((module) => ({ default: module.AdminRevenuePage })));
const AdminSystemPage = lazy(() => import("./pages/admin/System").then((module) => ({ default: module.AdminSystemPage })));

function RouteFallback() {
  return (
    <div className="page-shell route-loading" aria-busy="true" aria-label="Loading page">
      <Skeleton className="sk-title" />
      <Skeleton className="sk-line w70" />
      <Skeleton className="sk-line w50" />
    </div>
  );
}

function Suspended({ children }: { children: ReactNode }) {
  return <Suspense fallback={<RouteFallback />}>{children}</Suspense>;
}

function PublicLayout() {
  return (
    <div className="bookmaker">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <MaintenanceBanner />
      <Header />
      <main className="site-main" id="main-content" tabIndex={-1}>
        <Suspended><Outlet /></Suspended>
      </main>
      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <>
      <PageTitle />
      <ScrollToTop />
      <SessionGuard />
      <Suspended>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />

          <Route element={<PublicLayout />}>
            <Route index element={<Home />} />
            <Route path="/sports" element={<SportsPage mode="all" />} />
            <Route path="/event/:id" element={<MatchCentrePage />} />
            <Route path="/fantasy" element={<FantasyPage />} />
            <Route path="/fantasy/:id" element={<FantasyContestPage />} />
            <Route path="/live" element={<LiveFeedPage />} />
            <Route path="/live/:id" element={<LiveMatchPage />} />
            <Route path="/esports" element={<Esports />} />
            <Route path="/virtuals" element={<VirtualSports />} />
            <Route path="/casino" element={<Casino />} />
            <Route path="/live-casino" element={<LiveCasino />} />
            <Route path="/slots" element={<Slots />} />
            <Route path="/instant" element={<InstantGames />} />
            <Route path="/bingo" element={<GameCategoryPage kind="bingo" />} />
            <Route path="/poker" element={<GameCategoryPage kind="poker" />} />
            <Route path="/tv-games" element={<GameCategoryPage kind="tv" />} />
            <Route path="/lotto" element={<GameCategoryPage kind="lotto" />} />
            <Route path="/toto" element={<GameCategoryPage kind="toto" />} />
            <Route path="/scratch-cards" element={<GameCategoryPage kind="scratch" />} />
            <Route path="/hunting-fishing" element={<GameCategoryPage kind="fishing" />} />
            <Route path="/other-games" element={<GameCategoryPage kind="other" />} />
            <Route path="/quick-play" element={<GameCategoryPage kind="quick" />} />
            <Route path="/results" element={<ResultsPage />} />
            <Route path="/statistics" element={<StatisticsPage />} />
            <Route path="/promotions" element={<Promotions />} />
            <Route path="/tournaments" element={<Tournaments />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/game/:id" element={<GamePage />} />
            <Route path="/help" element={<HelpPage />} />
            <Route path="/help/:slug" element={<HelpPage />} />
            <Route path="/support" element={<RequireAuth><SupportPage /></RequireAuth>} />
            <Route path="/about" element={<StaticPage slug="about" />} />
            <Route path="/terms" element={<StaticPage slug="terms" />} />
            <Route path="/privacy" element={<StaticPage slug="privacy" />} />
            <Route path="/responsible-gaming" element={<StaticPage slug="responsible-gaming" />} />
            <Route path="/bonus-terms" element={<StaticPage slug="bonus-terms" />} />
            <Route path="/cookies" element={<StaticPage slug="cookies" />} />
            <Route path="/aml" element={<StaticPage slug="aml" />} />
            <Route path="/affiliates" element={<StaticPage slug="affiliates" />} />
            <Route path="/account" element={<RequireAuth><AccountLayout /></RequireAuth>}>
              <Route index element={<AccountOverview />} />
              <Route path="profile" element={<AccountProfile />} />
              <Route path="wallet" element={<AccountWallet />} />
              <Route path="deposit" element={<AccountDeposit />} />
              <Route path="withdraw" element={<AccountWithdraw />} />
              <Route path="verification" element={<AccountVerification />} />
              <Route path="bets" element={<AccountBets />} />
              <Route path="activity" element={<AccountActivity />} />
              <Route path="notifications" element={<AccountNotifications />} />
              <Route path="security" element={<AccountSecurity />} />
              <Route path="referrals" element={<AccountReferrals />} />
              <Route path="responsible" element={<AccountResponsible />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Route>

          <Route path="/admin" element={<RequireStaff><AdminLayout /></RequireStaff>}>
            <Route index element={<AdminDashboard />} />
            <Route path="revenue" element={<AdminRevenuePage />} />
            <Route path="network" element={<AdminNetworkPage />} />
            <Route path="accounts" element={<AdminAccountsPage />} />
            <Route path="roles" element={<RequireStaff master><AdminRolesPage /></RequireStaff>} />
            <Route path="games" element={<AdminGamesPage />} />
            <Route path="fantasy" element={<AdminFantasyPage />} />
            <Route path="compliance" element={<RequireStaff master><AdminCompliancePage /></RequireStaff>} />
            <Route path="content" element={<AdminContentPage />} />
            <Route path="credits" element={<AdminCreditsPage />} />
            <Route path="deposits" element={<RequireStaff master><AdminDepositsPage /></RequireStaff>} />
            <Route path="support" element={<AdminSupportPage />} />
            <Route path="transfers" element={<AdminTransfersPage />} />
            <Route path="security" element={<AdminSecurityPage />} />
            <Route path="audit" element={<AdminAuditPage />} />
            <Route path="settings" element={<RequireStaff master><AdminSettingsPage /></RequireStaff>} />
            <Route path="system" element={<AdminSystemPage />} />
          </Route>
        </Routes>
      </Suspended>
    </>
  );
}
