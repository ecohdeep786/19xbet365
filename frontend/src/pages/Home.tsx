import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight, BadgeCheck, ChevronLeft, ChevronRight, Clock3, Coins, Eye, Gamepad2, Radio,
  ServerCog, ShieldCheck, Sparkles, Trophy, Zap
} from "lucide-react";
import { useData } from "../state/DataContext";
import { GameArt } from "../components/GameArt";
import { GameCard } from "../components/GameCard";
import { MatchRow, SportIcon } from "../components/MatchRow";
import { BetSlipRail } from "./Sports";
import { Badge, Button, CardSkeleton, ErrorState, SectionHeading, Skeleton } from "../components/UI";
import { classNames, dateShort, number, relative, timeOnly, vc } from "../lib/format";
import { api } from "../lib/api";
import type { LiveFeedResponse } from "../types";

export function Home() {
  const { bootstrap, loading, error, refresh, games, matches } = useData();
  const [heroSlide, setHeroSlide] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);

  useEffect(() => {
    if (heroPaused) return;
    const reduceMotion = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reduceMotion) return;
    const timer = window.setInterval(() => setHeroSlide((current) => (current + 1) % 3), 9000);
    return () => window.clearInterval(timer);
  }, [heroPaused]);

  if (loading) return <HomeSkeleton />;
  if (error || !bootstrap) return <div className="page-shell"><ErrorState message={error || "The platform could not be loaded."} onRetry={refresh} /></div>;

  const playable = games.filter((game) => game.playable).slice(0, 8);
  const crash = games.find((game) => game.id === "crash-orbit");
  const mines = games.find((game) => game.id === "mines-vault");
  const liveMatches = matches.filter((match) => match.status === "live").slice(0, 5);
  const showcase = liveMatches.length ? liveMatches : matches.filter((match) => match.featured).slice(0, 5);
  const slots = games.filter((game) => ["slots-provider", "slots"].includes(game.category)).slice(0, 6);
  const liveCasino = games.filter((game) => game.category === "live-casino").slice(0, 4);
  const promo = bootstrap.promotions[0];
  const tournaments = bootstrap.tournaments;
  const liveTournament = tournaments.find((item) => item.status === "live") || tournaments[0];
  const shortcutGames = ["crash-orbit", "mines-vault", "plinko-drop", "dice-roll", "blackjack-azure", "astra-roulette-live", "coin-flip", "tower-climb"]
    .map((id) => games.find((game) => game.id === id))
    .filter(Boolean) as typeof games;
  const quickGames = shortcutGames.length >= 4 ? shortcutGames : playable.slice(0, 8);
  const sportsCount = bootstrap.sports.length;
  // Only surface sports with live or upcoming fixtures so every chip on the
  // strip leads to a populated board instead of a dead "0 events" link.
  const activeSports = bootstrap.sports.filter((sport) => sport.count > 0).slice(0, 8);

  return (
    <div className="home-page">
      <section
        className={classNames("hero", `hero-slide-${heroSlide}`)}
        aria-roledescription="carousel"
        aria-label="19xbet365 highlights"
        onMouseEnter={() => setHeroPaused(true)}
        onMouseLeave={() => setHeroPaused(false)}
        onFocusCapture={() => setHeroPaused(true)}
        onBlurCapture={() => setHeroPaused(false)}
      >
        <div className="hero-bg">
          <span className="hero-star s1" /><span className="hero-star s2" /><span className="hero-star s3" />
          <span className="hero-star s4" /><span className="hero-star s5" /><span className="hero-star s6" />
        </div>
        {heroSlide === 0 && (
          <div className="hero-inner" role="group" aria-roledescription="slide" aria-label="Slide 1 of 3: 19X Originals">
            <div className="hero-copy">
              <div className="hero-kicker">
                <span className="live-pulse" />
                <span>19X Originals · server-recorded rounds</span>
                <span className="hero-kicker-divider" />
                <span>Real money play</span>
              </div>
              <h1>Play beyond<br />the <em>ordinary.</em></h1>
              <p className="hero-lede">
                A sportsbook, casino lobby, and original instant games in one precise arena.
                Every 19X round is generated on our server, recorded, and settled in your wallet balance.
              </p>
              <div className="hero-actions">
                <Link to="/instant" className="btn btn-primary btn-lg">Explore originals <ArrowRight size={18} /></Link>
                <Link to="/live" className="btn btn-ghost btn-lg"><span className="live-pulse" /> Live sport & scores</Link>
              </div>
              <div className="hero-trust">
                <span><ShieldCheck size={15} /> UPI QR deposits</span>
                <span><ServerCog size={15} /> Server-authoritative</span>
                <span><Eye size={15} /> Transparent limits</span>
              </div>
            </div>
            <div className="hero-stage" aria-hidden="true">
              <div className="orbit-halo" />
              <div className="orbit-ring ring-a"><span className="orbit-node" /></div>
              <div className="orbit-ring ring-b"><span className="orbit-node" /></div>
              <div className="orbit-ring ring-c" />
              <div className="orbit-core">
                <span className="core-label">19X</span>
                <strong>ORIGINALS</strong>
                <span className="core-sub">{games.length} playable titles</span>
              </div>
              {crash && (
                <div className="floating-card float-crash">
                  <GameArt game={crash} />
                  <div><span>LIVE GAME</span><strong>{crash.name}</strong><em>Crash · 1,000x max</em></div>
                </div>
              )}
              {mines && (
                <div className="floating-card float-mines">
                  <GameArt game={mines} />
                  <div><span>ORIGINAL</span><strong>{mines.name}</strong><em>5×5 · cash out anytime</em></div>
                </div>
              )}
              <div className="floating-chip float-chip">
                <Trophy size={14} /> 250,000 prize pool
              </div>
              <div className="floating-chip float-chip-two">
                <ServerCog size={14} /> Rounds start on demand
              </div>
              <div className="hero-orbit-label">SERVER<br />AUTHORITATIVE</div>
            </div>
          </div>
        )}
        {heroSlide === 1 && (
          <div className="hero-inner" role="group" aria-roledescription="slide" aria-label="Slide 2 of 3: 19X Sportsbook 2.0">
            <div className="hero-copy">
              <div className="hero-kicker">
                <span className="live-pulse" />
                <span>19X Sportsbook 2.0</span>
                <span className="hero-kicker-divider" />
                <span>Cash out · system bets · live odds</span>
              </div>
              <h1>More markets.<br /><em>More control.</em></h1>
              <p className="hero-lede">
                Football totals, correct score, draw no bet, team totals and odd/even. Combine picks as an accumulator,
                multiple singles or a 2/3, 3/4 system and cash out eligible open tickets early.
              </p>
              <div className="hero-actions">
                <Link to="/sports" className="btn btn-primary btn-lg">Open sportsbook <ArrowRight size={18} /></Link>
                <Link to="/account/bets" className="btn btn-ghost btn-lg"><Zap size={16} /> My bets &amp; cash out</Link>
              </div>
              <div className="hero-trust">
                <span><ShieldCheck size={15} /> Moving live prices</span>
                <span><ServerCog size={15} /> Match centre tracker</span>
                <span><Eye size={15} /> INR wallet settlement</span>
              </div>
            </div>
            <div className="hero-stage hero-sports-stage" aria-hidden="true">
              <div className="hero-slip-art">
                <div className="hero-slip-head"><span>19X SPORTS</span><strong>Bet slip</strong><em>System 2/3</em></div>
                {showcase.slice(0, 3).map((match, index) => (
                  <div className="hero-slip-row" key={match.id}>
                    <span>{match.homeTeam} <small>vs {match.awayTeam}</small></span>
                    <strong>{index === 0 ? "1" : index === 1 ? "O 2.5" : "BTTS"}</strong>
                    <em>{index === 0 ? (match.odds.home ?? 2.1).toFixed(2) : index === 1 ? "1.72" : "1.85"}</em>
                  </div>
                ))}
                <div className="hero-slip-total"><span>3 bets · max return in INR</span><strong><Zap size={13} /> Cash out available</strong></div>
              </div>
              <div className="floating-chip float-chip"><Trophy size={14} /> {sportsCount} sports · 10+ markets</div>
              <div className="floating-chip float-chip-two"><ServerCog size={14} /> Live odds track the score</div>
              <div className="hero-orbit-label">SPORTSBOOK<br />2.0</div>
            </div>
          </div>
        )}
        {heroSlide === 2 && (
          <div className="hero-inner" role="group" aria-roledescription="slide" aria-label="Slide 3 of 3: All in one">
            <div className="hero-copy">
              <div className="hero-kicker">
                <span className="live-pulse" />
                <span>{sportsCount} sports · {games.length} originals · one INR wallet</span>
                <span className="hero-kicker-divider" />
                <span>India favourites</span>
              </div>
              <h1>Cricket, kabaddi,<br /><em>reels &amp; more.</em></h1>
              <p className="hero-lede">
                Follow real ESPN cricket scores, bet 19X Sports across kabaddi, cricket, football and tennis,
                then play {games.length} server-authoritative originals from ₹10 a round.
              </p>
              <div className="hero-actions">
                <Link to="/sports?sport=kabaddi" className="btn btn-primary btn-lg">Bet Kabaddi <ArrowRight size={18} /></Link>
                <Link to="/casino" className="btn btn-ghost btn-lg"><Gamepad2 size={16} /> Open casino lobby</Link>
              </div>
              <div className="hero-trust">
                <span><ShieldCheck size={15} /> 13 sports</span>
                <span><ServerCog size={15} /> {games.length} playable games</span>
                <span><Eye size={15} /> Live table &amp; match centre</span>
              </div>
            </div>
            <div className="hero-stage" aria-hidden="true">
              <div className="orbit-halo" />
              <div className="orbit-ring ring-a"><span className="orbit-node" /></div>
              <div className="orbit-ring ring-c" />
              <div className="orbit-core">
                <span className="core-label">19X</span>
                <strong>ALL IN ONE</strong>
                <span className="core-sub">{sportsCount} sports · {games.length} games</span>
              </div>
              {crash && (
                <div className="floating-card float-crash">
                  <GameArt game={crash} />
                  <div><span>INSTANT</span><strong>{crash.name}</strong><em>Cash out any time</em></div>
                </div>
              )}
              {mines && (
                <div className="floating-card float-mines">
                  <GameArt game={mines} />
                  <div><span>ORIGINAL</span><strong>{mines.name}</strong><em>5×5 · tactical play</em></div>
                </div>
              )}
              <div className="floating-chip float-chip"><Trophy size={14} /> Live sport &amp; match centre</div>
              <div className="floating-chip float-chip-two"><Zap size={14} /> INR wallet · UPI QR</div>
            </div>
          </div>
        )}
        <div className="hero-controls">
          <button type="button" className="hero-arrow" onClick={() => setHeroSlide((current) => (current + 2) % 3)} aria-label="Previous hero slide"><ChevronLeft size={18} /></button>
          <div className="hero-dots" role="tablist" aria-label="Hero slides">
            {["Originals", "Sportsbook 2.0", "All in one"].map((label, index) => (
              <button
                key={label}
                type="button"
                role="tab"
                aria-selected={heroSlide === index}
                aria-label={`Show slide ${index + 1}: ${label}`}
                className={classNames("hero-dot", heroSlide === index && "active")}
                onClick={() => setHeroSlide(index)}
              />
            ))}
          </div>
          <button type="button" className="hero-arrow" onClick={() => setHeroSlide((current) => (current + 1) % 3)} aria-label="Next hero slide"><ChevronRight size={18} /></button>
        </div>
        <div className="hero-metrics">
          <div><strong>{number(games.length)}</strong><span>catalogue titles</span></div>
          <div><strong>{number(games.filter((game) => game.playable).length)}</strong><span>playable originals</span></div>
          <div><strong>{number(matches.length)}</strong><span>sports events</span></div>
          <div><strong>100%</strong><span>server-settled rounds</span></div>
        </div>
      </section>

      <div className="page-shell home-shell">
        {activeSports.length > 0 && (
          <section className="quick-strip" aria-label="Sports with open events">
            {activeSports.map((sport) => (
              <Link to={`/sports?sport=${sport.slug}`} key={sport.slug} className="quick-sport">
                <span className="quick-sport-icon"><SportIcon sport={sport.slug} size={18} /></span>
                <div><strong>{sport.name}</strong><small>{number(sport.count)} {sport.count === 1 ? "event" : "events"}</small></div>
                <ChevronRight size={14} />
              </Link>
            ))}
          </section>
        )}

        <section className="quick-game-strip" aria-label="Popular games">
          <div className="quick-game-head">
            <span className="eyebrow"><Sparkles size={13} /> Quick play</span>
            <Link to="/instant" className="text-btn">All {games.length} games <ArrowRight size={14} /></Link>
          </div>
          <div className="quick-game-grid">
            {quickGames.map((game) => (
              <Link to={`/game/${game.id}`} key={game.id} className="quick-game">
                <span className="quick-game-art"><GameArt game={game} /></span>
                <span className="quick-game-copy">
                  <strong>{game.name}</strong>
                  <small>{game.category.replace("-", " ")} · {game.provider}</small>
                </span>
              </Link>
            ))}
          </div>
        </section>

        <RealLiveStrip />

        <section className="home-section">
          <SectionHeading
            kicker="In the arena"
            title={liveMatches.length ? "In-play sports" : "Tonight's fixtures"}
            body="Server-priced sports markets. Add a selection to your bet slip."
            action={<Link to="/sports" className="section-link">All {liveMatches.length ? "live" : "fixtures"} <ArrowRight size={15} /></Link>}
          />
          <div className="home-sports-grid">
            <aside className="panel home-sports-sidebar">
              <div className="sidebar-head"><span>Sports</span><Link to="/sports" className="text-btn">All</Link></div>
              <Link to="/sports" className="sport-filter active"><span className="sport-filter-icon"><Trophy size={16} /></span><span>All sports</span><em>{matches.length}</em></Link>
              {bootstrap.sports.slice(0, 10).map((sport) => (
                <Link to={`/sports?sport=${sport.slug}`} className="sport-filter" key={sport.slug}>
                  <span className="sport-filter-icon"><SportIcon sport={sport.slug} size={16} /></span>
                  <span>{sport.name}</span>
                  <em>{sport.count}</em>
                </Link>
              ))}
              <div className="sidebar-note"><ShieldCheck size={15} /><div><strong>19X Sports prices</strong><span>Server-priced events. Stakes settle in your INR wallet.</span></div></div>
            </aside>
            <div className="panel match-panel">
              <div className="panel-head">
                <span><Radio size={15} /> {liveMatches.length ? "Live betting board" : "Featured card"}</span>
                <Badge tone="outline">19X Sports</Badge>
              </div>
              {showcase.map((match, index) => (
                <div key={match.id} className="stagger-row" style={{ animationDelay: `${index * 55}ms` }}>
                  <MatchRow match={match} showLeague />
                </div>
              ))}
              <Link to="/sports" className="panel-foot-link">Open the full sportsbook <ArrowRight size={14} /></Link>
            </div>
            <aside className="home-rail-stack">
              <BetSlipRail />
              <div className="panel live-pulse-panel">
                <div className="panel-head"><span><Zap size={15} /> Activity pulse</span><span className="live-tag"><span className="live-pulse" /> live</span></div>
                <div className="pulse-big">
                  <span>Players in originals</span>
                  <strong>{number(games.filter((game) => game.playable).reduce((sum, game) => sum + game.players, 0))}</strong>
                  <div className="pulse-bars">{Array.from({ length: 16 }).map((_, index) => <i key={index} style={{ height: `${18 + ((index * 37) % 62)}%` }} />)}</div>
                </div>
                <div className="pulse-list">
                  {games.filter((game) => game.playable).slice(0, 3).map((game) => (
                    <Link to={`/game/${game.id}`} key={game.id}>
                      <span>{game.name}</span>
                      <strong>{number(game.players)}<small> playing</small></strong>
                    </Link>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        </section>

        <section className="home-section">
          <SectionHeading
            kicker="19X Originals"
            title="Games with a fair edge"
            body="Built in-house. Server-generated outcomes, instant settlement, and full round history."
            action={<Link to="/instant" className="section-link">View all originals <ArrowRight size={15} /></Link>}
          />
          <div className="game-grid featured-grid">
            {playable.map((game) => <GameCard key={game.id} game={game} size="md" />)}
          </div>
        </section>

        <section className="home-section casino-split">
          <div>
            <SectionHeading
              kicker="Casino lobby"
              title="Reels, tables, and after-dark energy"
              body="Eighteen original 19X slots, all playable now."
              action={<Link to="/casino" className="section-link">Enter casino <ArrowRight size={15} /></Link>}
            />
            <div className="game-grid casino-grid">
              {slots.slice(0, 3).map((game) => <GameCard key={game.id} game={game} size="md" />)}
            </div>
          </div>
          <div className="live-casino-promo">
            <div className="live-casino-art">
              <span className="table-arc" />
              <span className="live-chip c1" /><span className="live-chip c2" /><span className="live-chip c3" />
              <div className="live-casino-copy">
                <Badge tone="coral"><span className="live-pulse" /> LIVE LOBBY</Badge>
                <h3>The felt, reimagined.</h3>
                <p>Roulette, blackjack, baccarat, and game-show style tables. Provider sessions are required before real play is enabled.</p>
                <Link to="/live-casino" className="btn btn-secondary btn-sm">Explore live casino <ArrowRight size={15} /></Link>
              </div>
            </div>
            <div className="live-casino-rail">
              {liveCasino.map((game) => <GameCard key={game.id} game={game} size="sm" showFavorite={false} />)}
            </div>
          </div>
        </section>

        <section className="home-section">
          <SectionHeading
            kicker="Rewards & competition"
            title="More ways to make the board"
            body="Tournament pools are paid automatically to the final top five. Referral credits arrive after a friend's first round; bank withdrawals require KYC, 3× wagering of deposits and admin approval."
            action={<Link to="/promotions" className="section-link">All promotions <ArrowRight size={15} /></Link>}
          />
          <div className="promo-grid">
            {promo && (
              <Link to="/promotions" className={`promo-card promo-${promo.theme} promo-large`}>
                <span className="promo-kicker">{promo.kicker}</span>
                <h3>{promo.title}</h3>
                <p>{promo.description}</p>
                <div className="promo-bottom">
                  <span className="promo-prize"><Coins size={16} /> {promo.prize}</span>
                  <span className="promo-cta">{promo.cta} <ArrowRight size={15} /></span>
                </div>
                <span className="promo-orbit" />
              </Link>
            )}
            {bootstrap.promotions.slice(1, 3).map((item) => (
              <Link to="/promotions" key={item.id} className={`promo-card promo-${item.theme}`}>
                <span className="promo-kicker">{item.kicker}</span>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
                <div className="promo-bottom"><span className="promo-cta">{item.cta} <ArrowRight size={15} /></span></div>
              </Link>
            ))}
          </div>
        </section>

        <section className="home-section">
          <div className="tournament-band">
            <div className="tournament-copy">
              <span className="eyebrow"><Trophy size={13} /> Live tournament</span>
              <h2>{liveTournament?.name || "19X tournament series"}</h2>
              <p>Climb the leaderboard with your best completed rounds. When the tournament ends, the prize pool is paid automatically to the top five.</p>
              <div className="tournament-meta">
                <span><Coins size={15} /> {vc(liveTournament?.prizePool || 0)} pool</span>
                <span><Clock3 size={15} /> Ends {dateShort(liveTournament?.endsAt)}</span>
                <span><Gamepad2 size={15} /> {number(liveTournament?.participants || 0)} players</span>
              </div>
              <Link to="/tournaments" className="btn btn-lime btn-sm">See standings <ArrowRight size={15} /></Link>
            </div>
            <div className="leaderboard">
              <div className="leaderboard-head"><span>#</span><span>Player</span><span>Best score</span></div>
              {liveTournament?.leaderboard.length ? liveTournament.leaderboard.slice(0, 5).map(([name, multiplier], index) => (
                <div className="leaderboard-row" key={`${name}-${index}`}>
                  <span className={`rank rank-${index + 1}`}>{index + 1}</span>
                  <span className="player-name"><span className="mini-avatar">{name.slice(0, 2).toUpperCase()}</span>{name}</span>
                  <strong>{Number(multiplier).toFixed(2)}x</strong>
                </div>
              )) : (
                <div className="leaderboard-empty">No qualifying rounds yet — play {liveTournament?.gameId ? liveTournament.gameId.replace(/-/g, " ") : "19X Sports"} to take the first spot.</div>
              )}
            </div>
          </div>
        </section>

        <section className="trust-band">
          <div><span className="trust-icon"><ShieldCheck size={19} /></span><div><strong>UPI QR deposits</strong><p>Scan the payment QR, pay the exact amount with UPI, and your wallet is credited in INR after verification. Bank withdrawals require KYC, 3× wagering and admin approval.</p></div></div>
          <div><span className="trust-icon"><ServerCog size={19} /></span><div><strong>Server-authoritative play</strong><p>Rounds are generated and stored by the 19X game engine — never in the browser.</p></div></div>
          <div><span className="trust-icon"><BadgeCheck size={19} /></span><div><strong>Immutable audit trail</strong><p>Settled rounds and staff actions are hash-chained and append-only.</p></div></div>
          <div><span className="trust-icon"><Eye size={19} /></span><div><strong>Responsible by design</strong><p>Daily limits, reality checks, cool-offs, and self-exclusion are built in.</p></div></div>
        </section>

        <section className="responsible-cta">
          <div>
            <span className="eyebrow">Play with a clear head</span>
            <h2>Entertainment, not income.</h2>
            <p>Set a limit, schedule a reality check, or take a cool-off. Your controls are always one tap away.</p>
          </div>
          <div className="responsible-actions">
            <Link to="/account/responsible" className="btn btn-secondary">Set my limits</Link>
            <Link to="/responsible-gaming" className="btn btn-ghost">Responsible play <ArrowRight size={15} /></Link>
          </div>
        </section>
      </div>
    </div>
  );
}

function RealLiveStrip() {
  const [feed, setFeed] = useState<LiveFeedResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.liveFeed()
      .then((data) => { if (!cancelled) setFeed(data); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, []);

  const live = (feed?.matches || []).filter((match) => match.status === "live").slice(0, 4);
  const cricketLive = (feed?.matches || []).filter((match) => match.status === "live" && match.sport === "cricket").length;

  return (
    <section className="home-live-band" aria-label="Real live sport">
      <div className="home-live-head">
        <div>
          <span className="eyebrow"><Radio size={13} /> Real live sport · ESPN feed</span>
          <h2>Live cricket & real scores</h2>
          <p>Real fixtures, scorecards and ball-by-ball cricket commentary. 19X in-play sports markets stay separate in the sportsbook.</p>
        </div>
        <Link to="/live" className="section-link">Open live sport <ArrowRight size={15} /></Link>
      </div>
      {live.length ? (
        <div className="home-live-grid">
          {live.map((match) => (
            <Link key={match.id} to={`/live/${encodeURIComponent(match.id)}`} className="home-live-card panel">
              <div className="home-live-top">
                <span><SportIcon sport={match.sport} size={13} /> {match.league}</span>
                <span className="live-tag"><span className="live-pulse" /> LIVE</span>
              </div>
              <div className="home-live-team"><span>{match.homeTeam}</span><strong>{match.scoreHome || "—"}</strong></div>
              <div className="home-live-team"><span>{match.awayTeam}</span><strong>{match.scoreAway || "—"}</strong></div>
              {match.statusDetail && <p>{match.statusDetail}</p>}
            </Link>
          ))}
        </div>
      ) : (
        <div className="home-live-placeholder panel">
          <Radio size={18} />
          <div>
            <strong>
              {feed
                ? (cricketLive ? "Live real-feed matches are warming up" : "No real-feed matches are live at this moment")
                : failed ? "Live feed link unavailable" : "Loading real live scores…"}
            </strong>
            <span>
              {feed
                ? "See upcoming cricket, football and basketball fixtures on the live sport page."
                : "Real scores from ESPN will appear here when the feed connects."}
            </span>
          </div>
          <Link to="/live" className="btn btn-secondary btn-sm">Open live sport <ArrowRight size={14} /></Link>
        </div>
      )}
    </section>
  );
}

function HomeSkeleton() {
  return (
    <div className="home-page">
      <section className="hero hero-skeleton">
        <div className="hero-inner">
          <div className="hero-copy">
            <Skeleton className="sk-pill" />
            <Skeleton className="sk-title" />
            <Skeleton className="sk-title short" />
            <Skeleton className="sk-line w70" />
            <Skeleton className="sk-line w50" />
            <div className="hero-actions"><Skeleton className="sk-button" /><Skeleton className="sk-button" /></div>
          </div>
          <div className="hero-stage"><Skeleton className="sk-orbit" /></div>
        </div>
      </section>
      <div className="page-shell home-shell">
        <div className="quick-strip">{Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="sk-quick" />)}</div>
        <div className="game-grid">{Array.from({ length: 4 }).map((_, index) => <CardSkeleton key={index} />)}</div>
      </div>
    </div>
  );
}
