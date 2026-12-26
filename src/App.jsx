import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Clock3,
  Database,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { CandleChart, EquityChart } from './Charts.jsx';
import {
  age,
  dateTime,
  getJson,
  holdTime,
  money,
  percent,
  postJson,
  shortDateTime,
  signedDollar,
  signedMoney,
} from './api.js';

const symbols = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'AAVEUSDT', 'DOGEUSDT'];
const intervals = ['1m', '5m', '15m', '30m', '1h', '4h', '1d'];
const mtFrames = ['1m', '5m', '15m', '30m'];
const endpoints = [
  ['epoch', '/api/epoch'],
  ['health', '/api/health'],
  ['botStatus', '/api/bot-status'],
  ['leaderboard', '/api/leaderboard'],
  ['parity', '/api/parity'],
  ['liveAccount', '/api/live-account'],
  ['positions', '/api/shadow-positions'],
];

function useDashboard(scope) {
  const [data, setData] = useState({});
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async (signal) => {
    const results = await Promise.allSettled(
      endpoints.map(([key, path]) =>
        getJson(
          path + (['health', 'botStatus', 'leaderboard', 'parity'].includes(key) ? `?scope=${scope}` : ''),
          signal,
        ),
      ),
    );
    if (signal?.aborted) return;
    const next = {};
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') next[endpoints[index][0]] = result.value;
    });
    setData((prev) => ({ ...prev, ...next }));
    setError(results.every((r) => r.status === 'rejected') ? 'ไม่สามารถเชื่อมต่อข้อมูล Shadow Trade API ได้' : '');
    setUpdatedAt(new Date());
    setLoading(false);
  }, [scope]);

  useEffect(() => {
    const controller = new AbortController();
    reload(controller.signal);
    const timer = setInterval(() => reload(controller.signal), 5000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [reload]);

  return { data, error, updatedAt, loading, reload };
}

function useMarket(symbol, interval, mt) {
  const [candles, setCandles] = useState([]);
  const [status, setStatus] = useState('connecting');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let socket;
    let retry;
    let attempt = 0;
    const controller = new AbortController();
    setCandles([]);
    setStatus('connecting');
    setError('');
    if (mt) {
      const poll = async () => {
        try {
          const result = await getJson(`/mt5-bars?interval=${interval}`, controller.signal);
          if (!active) return;
          setCandles(result.candles || []);
          setStatus(result.latest && Math.abs(Date.now() - result.latest) < 30000 ? 'live' : 'stale');
          setError(result.candles?.length ? '' : 'รอข้อมูลแท่งเทียน');
        } catch {
          if (active) {
            setStatus('offline');
            setError('อ่านข้อมูล MT5 ไม่สำเร็จ');
          }
        }
        if (active) retry = setTimeout(poll, 2000);
      };
      poll();
      return () => {
        active = false;
        controller.abort();
        clearTimeout(retry);
      };
    }
    const connect = () => {
      if (!active) return;
      setStatus('connecting');
      socket = new WebSocket(`wss://stream.binance.com:9443/ws/${symbol.toLowerCase()}@kline_${interval}`);
      socket.onopen = () => {
        attempt = 0;
        setStatus('live');
        setError('');
      };
      socket.onmessage = (event) => {
        try {
          const k = JSON.parse(event.data).k;
          if (!k || !active) return;
          const candle = { time: Math.floor(k.t / 1000), open: +k.o, high: +k.h, low: +k.l, close: +k.c };
          setCandles((prev) => {
            const last = prev.at(-1);
            if (!last) return [candle];
            if (last.time === candle.time) return [...prev.slice(0, -1), candle];
            if (last.time < candle.time) return [...prev.slice(-499), candle];
            return prev;
          });
        } catch {
          /* ignore */
        }
      };
      socket.onerror = () => setError('WebSocket เชื่อมต่อไม่ได้');
      socket.onclose = () => {
        if (!active) return;
        setStatus('reconnecting');
        retry = setTimeout(connect, Math.min(1000 * 2 ** attempt++, 30000));
      };
    };
    getJson(`/binance-api/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=240`, controller.signal)
      .then((rows) => {
        if (!active) return;
        setCandles(
          rows.map((k) => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4] })),
        );
      })
      .catch((err) => {
        if (active && err.name !== 'AbortError') setError('โหลดประวัติกราฟ Binance ไม่สำเร็จ');
      });
    connect();
    return () => {
      active = false;
      controller.abort();
      clearTimeout(retry);
      socket?.close();
    };
  }, [symbol, interval, mt]);
  return { candles, status, error };
}

function Badge({ children, tone = 'neutral' }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

function SourceBadge({ source }) {
  if (source === 'real_mirror') return <Badge tone="red">REAL</Badge>;
  if (source === 'demo_mirror') return <Badge tone="blue">DEMO</Badge>;
  if (source === 'mql5_wrapper') return <Badge tone="green">MQL5</Badge>;
  return <Badge tone="neutral">{source || 'python'}</Badge>;
}

function Status({ value }) {
  const up = String(value || '').toUpperCase();
  const tone = ['RUNNING', 'ACTIVE', 'COLLECTING', '24H'].includes(up)
    ? 'good'
    : up === 'DEGRADED'
      ? 'warn'
      : up === 'OFFLINE'
        ? 'bad'
        : 'dim';
  return (
    <span className={`status ${tone}`}>
      <i />
      {value || '—'}
    </span>
  );
}

function MarketPanel({ source, setSource, symbol, setSymbol, interval, setIntervalValue }) {
  const mt = source === 'MT5';
  const precision = mt ? 3 : symbol === 'DOGEUSDT' ? 5 : 2;
  const market = useMarket(symbol, interval, mt);
  const last = market.candles.at(-1);
  const first = market.candles[0];
  const marketMove = last && first ? ((last.close - first.open) / first.open) * 100 : null;
  const up = marketMove != null && marketMove >= 0;

  return (
    <section id="market" className="panel market-panel">
      <div className="feedbar">
        <div className="feeds">
          {['Binance', 'MT5'].map((name) => (
            <button
              key={name}
              aria-pressed={source === name}
              onClick={() => {
                if (name === 'MT5' && !mtFrames.includes(interval)) setIntervalValue('15m');
                setSource(name);
              }}
            >
              <Activity size={15} />
              {name}
            </button>
          ))}
        </div>
        <div className="frames">
          {(mt ? mtFrames : intervals).map((t) => (
            <button key={t} aria-pressed={interval === t} onClick={() => setIntervalValue(t)}>
              {t}
            </button>
          ))}
        </div>
      </div>
      <div className="panel-heading">
        <div>
          <div className="panel-kicker">
            {mt ? 'MT5 · BID' : 'BINANCE SPOT'} <span className="separator">/</span> UTC
          </div>
          <h2>
            {mt ? 'XAUUSDm' : symbol.replace('USDT', ' / USDT')}
            <span className="market-price">{last ? money(last.close, precision) : '—'}</span>
            {marketMove != null && (
              <span
                title="เปลี่ยนแปลงจากราคาเปิดแท่งแรกในชุดข้อมูล"
                className={`market-change ${up ? 'positive' : 'negative'}`}
              >
                {up ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                {percent(marketMove)}
              </span>
            )}
          </h2>
        </div>
        {!mt && (
          <div className="chart-controls">
            <select value={symbol} onChange={(e) => setSymbol(e.target.value)} aria-label="คู่เหรียญ Binance">
              {symbols.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
        )}
      </div>
      {last && (
        <div className="ohlc">
          {[
            ['Open', last.open],
            ['High', last.high],
            ['Low', last.low],
            ['Close', last.close],
          ].map(([key, v]) => (
            <span key={key}>
              {key} <b className={last.close >= last.open ? 'positive' : 'negative'}>{money(v, precision)}</b>
            </span>
          ))}
        </div>
      )}
      <div className="chart-wrap">
        {market.candles.length ? (
          <CandleChart precision={precision} key={symbol + interval} data={market.candles} />
        ) : (
          <div className="chart-placeholder">{market.error || `กำลังโหลดกราฟ ${source}…`}</div>
        )}
      </div>
      <div className="chart-footer">
        <span className={`connection ${market.status === 'live' ? 'live' : ''}`}>
          {market.status === 'live' ? <Wifi size={14} /> : <WifiOff size={14} />}
          {mt
            ? {
                live: 'MT5 · Bid Live',
                stale: 'ข้อมูลล่าสุดเกิน 30 วินาที',
                offline: 'MT5 offline',
                connecting: 'กำลังเชื่อมต่อ',
              }[market.status]
            : market.status === 'live'
              ? 'WebSocket connected'
              : market.status === 'reconnecting'
                ? 'กำลังเชื่อมต่อใหม่'
                : 'กำลังเชื่อมต่อ'}
        </span>
        <span>{market.error || `${market.candles.length} แท่ง · ${mt ? 'MT5' : 'Binance Spot'}`}</span>
      </div>
    </section>
  );
}

function LiveAccountPanel({ liveAccount, onReload }) {
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const live = liveAccount?.live_account || {};
  const auto = liveAccount?.auto_sync || {};
  const snapCount = liveAccount?.account_snapshots_count || 0;
  const account = live.account || null;
  const positions = live.open_positions || [];
  const mode = (account?.trade_mode || 'OFFLINE').toUpperCase();
  const cur = account?.currency || 'USD';

  const handleSyncNow = async () => {
    setSyncing(true);
    setSyncError('');
    try {
      await postJson('/api/sync-now', {});
      await onReload();
    } catch (e) {
      setSyncError(`Sync error: ${e.message}`);
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleAuto = async () => {
    setSyncError('');
    try {
      await postJson('/api/auto-sync', { enabled: !auto.enabled, interval_sec: 10 });
      await onReload();
    } catch (e) {
      setSyncError(`Auto-Sync error: ${e.message}`);
    }
  };

  return (
    <section id="live-account" className="panel section-stack">
      <div className="panel-heading">
        <div>
          <div className="panel-kicker">READ-ONLY ACCOUNT MONITOR</div>
          <h2>
            MT5 Live Account
            <Badge tone={live.connected && account ? (mode === 'REAL' ? 'red' : 'blue') : 'neutral'}>
              {live.connected && account ? mode : 'OFFLINE'}
            </Badge>
            {account && (
              <span className="muted-label">
                Login: {account.login || '—'} · {account.server || '—'}
              </span>
            )}
          </h2>
        </div>
        <div className="chart-controls">
          <span className="muted-label">
            {syncError ||
              `${live.last_sync_utc ? `Sync ${new Date(live.last_sync_utc).toLocaleTimeString('th-TH')}` : 'ยังไม่เคย Sync'} · ${snapCount.toLocaleString('en-US')} snapshots`}
          </span>
          <button className="btn-ghost" onClick={handleSyncNow} disabled={syncing}>
            <RefreshCw size={13} />
            {syncing ? 'Syncing…' : 'Sync Now'}
          </button>
          <button className={auto.enabled ? 'btn-active' : 'btn-ghost'} onClick={handleToggleAuto}>
            Auto-Sync: {auto.enabled ? `ON (${auto.interval_sec || 10}s)` : 'OFF'}
          </button>
        </div>
      </div>

      {live.connected && account && (
        <div className="mini-grid">
          <div className="mini-card">
            <span>Balance</span>
            <strong>{money(account.balance)} {cur}</strong>
            <small>Mode: {mode}</small>
          </div>
          <div className="mini-card">
            <span>Equity</span>
            <strong>{money(account.equity)} {cur}</strong>
            <small>Free margin: {money(account.free_margin)}</small>
          </div>
          <div className="mini-card">
            <span>Floating PnL</span>
            <strong className={Number(account.floating_pnl) >= 0 ? 'positive' : 'negative'}>
              {signedMoney(account.floating_pnl)} {cur}
            </strong>
            <small>Open positions: {account.open_positions_count || 0}</small>
          </div>
          <div className="mini-card">
            <span>Margin Used</span>
            <strong>{money(account.margin)} {cur}</strong>
            <small>Level: {money(account.margin_level_pct, 1)}%</small>
          </div>
          <div className="mini-card">
            <span>DB Snapshots</span>
            <strong>{snapCount.toLocaleString('en-US')}</strong>
            <small>{live.trigger_event ? `Last: ${live.trigger_event}` : 'Idle (0 bloat)'}</small>
          </div>
        </div>
      )}

      <div className="table-scroll compact" tabIndex={0} role="region" aria-label="MT5 Live Positions">
        <table>
          <thead>
            <tr>
              <th>Ticket</th>
              <th>Magic</th>
              <th>Symbol</th>
              <th>Side</th>
              <th>Lot</th>
              <th>Entry</th>
              <th>Current</th>
              <th>SL / TP</th>
              <th className="right">Floating PnL</th>
              <th className="right">Swap</th>
              <th className="right">Live MFE / MAE</th>
            </tr>
          </thead>
          <tbody>
            {positions.map((p) => (
              <tr key={p.ticket}>
                <td>{p.ticket}</td>
                <td>#{p.magic}</td>
                <td><strong>{p.symbol}</strong></td>
                <td><Badge tone={p.side === 'BUY' ? 'green' : 'red'}>{p.side}</Badge></td>
                <td>{money(p.volume, 2)}</td>
                <td>{money(p.price_open, 3)}</td>
                <td>{money(p.price_current, 3)}</td>
                <td>
                  {p.sl ? money(p.sl, 3) : '—'} / {p.tp ? money(p.tp, 3) : '—'}
                  {p.vsl_active && p.virtual_sl ? <span className="vsl-tag">VSL: {money(p.virtual_sl, 3)}</span> : null}
                </td>
                <td className={`right amount ${Number(p.profit) >= 0 ? 'positive' : 'negative'}`}>
                  {signedMoney(p.profit)}
                </td>
                <td className="right">{money(p.swap)}</td>
                <td className="right">+{money(p.mfe_usd)} / {money(p.mae_usd)}</td>
              </tr>
            ))}
            {!positions.length && (
              <tr>
                <td colSpan="11" className="empty">
                  {live.connected && account
                    ? 'ไม่มี position ที่เปิดอยู่ใน MT5 ขณะนี้'
                    : live.last_error
                      ? `MT5 offline (${live.last_error})`
                      : 'ยังไม่มีข้อมูล MT5 Live Account — กด Sync Now หรือเปิด Auto-Sync'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function RankingsPanel() {
  const [gran, setGran] = useState('ea_side');
  const [tier, setTier] = useState('ALL');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);

  const loadRankings = useCallback(
    async (forceRefresh = false) => {
      setLoading(true);
      try {
        const url =
          `/api/rankings?granularity=${encodeURIComponent(gran)}&tier=${encodeURIComponent(tier)}&min_trades=10&limit=40` +
          (forceRefresh ? '&refresh=1' : '');
        const res = await getJson(url);
        setRows(res.rankings || []);
      } catch {
        /* keep previous rows */
      } finally {
        setLoading(false);
      }
    },
    [gran, tier],
  );

  useEffect(() => {
    loadRankings(false);
    const timer = setInterval(() => loadRankings(false), 15000);
    return () => clearInterval(timer);
  }, [loadRankings]);

  return (
    <section id="rankings" className="panel section-stack">
      <div className="panel-heading">
        <div>
          <div className="panel-kicker">PHASE 1 → META-EXEC</div>
          <h2>
            <Sparkles size={16} className="amber-text" />
            Signal Intelligence &amp; Granular Ranking
          </h2>
        </div>
        <div className="chart-controls">
          <select value={gran} onChange={(e) => setGran(e.target.value)} aria-label="Granularity">
            <option value="ea_side_pattern_session">EA × Side × Pattern × Session</option>
            <option value="ea_side">EA × Side (Buy/Sell)</option>
            <option value="strategy">Strategy Overall</option>
          </select>
          <select value={tier} onChange={(e) => setTier(e.target.value)} aria-label="Tier filter">
            <option value="ALL">All Tiers</option>
            <option value="S">Tier S Only</option>
            <option value="A">Tier A Only</option>
            <option value="B">Tier B</option>
            <option value="C">Tier C</option>
            <option value="D">Tier D</option>
          </select>
          <button className="btn-ghost" onClick={() => loadRankings(true)} disabled={loading}>
            <RefreshCw size={13} />
            {loading ? 'Computing…' : 'Recompute Score'}
          </button>
        </div>
      </div>
      <div className="table-scroll compact" tabIndex={0} role="region" aria-label="Signal Intelligence Rankings">
        <table>
          <thead>
            <tr>
              <th>Tier</th>
              <th>Score</th>
              <th>EA Name</th>
              <th>Side</th>
              <th>Session</th>
              <th>Pattern</th>
              <th>Trades</th>
              <th>WR%</th>
              <th>PF</th>
              <th className="right">Net ($)</th>
              <th className="right">MaxDD ($)</th>
              <th>Tick OFI / Vel</th>
              <th>Meta-Exec</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r.ea_name}-${r.side}-${r.session}-${r.pattern_tag}-${i}`}>
                <td>
                  <span className={`tier-badge tier-${r.tier || 'WARMING'}`}>{r.tier || '—'}</span>
                </td>
                <td><strong>{money(r.composite_score, 1)}</strong></td>
                <td>{r.ea_name}</td>
                <td><Badge tone={r.side === 'BUY' ? 'green' : 'red'}>{r.side}</Badge></td>
                <td>{r.session || '—'}</td>
                <td>{r.pattern_tag || '—'}</td>
                <td>{r.trades}</td>
                <td>{percent(r.win_rate_pct, 1)}</td>
                <td>{money(r.profit_factor, 2)}</td>
                <td className={`right amount ${Number(r.net_pnl_usd) >= 0 ? 'positive' : 'negative'}`}>
                  {signedMoney(r.net_pnl_usd)}
                </td>
                <td className="right">${money(r.max_dd_usd, 1)}</td>
                <td>
                  {r.avg_ofi_15s != null ? `${money(r.avg_ofi_15s, 2)} / ${money(r.avg_vel_ratio, 2)}` : '—'}
                </td>
                <td>{r.eligible_for_exec ? <Badge tone="green">READY (S)</Badge> : <span className="muted-label">—</span>}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan="13" className="empty">ยังไม่มีสัญญาณที่เข้าเกณฑ์ (ขั้นต่ำ 10 trades)</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function App() {
  const [scope, setScope] = useState('epoch');
  const [symbol, setSymbol] = useState('BTCUSDT');
  const [interval, setIntervalValue] = useState('15m');
  const [selectedId, setSelectedId] = useState('');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('leaderboard');
  const [source, setSource] = useState('Binance');
  const [details, setDetails] = useState({ equity: [], trades: [] });
  const resetDialogRef = useRef(null);

  const { data, error, updatedAt, loading, reload } = useDashboard(scope);
  const strategies = data.leaderboard?.strategies || [];
  const bots = data.botStatus?.bots || [];
  const positions = data.positions?.positions || [];
  const parityRows = data.parity?.parity || [];
  const selected = strategies.find((s) => s.strategy_id === selectedId) || strategies[0];
  const activeId = selected?.strategy_id;

  const filtered = useMemo(
    () => strategies.filter((s) => `${s.name} ${s.strategy_id} ${s.symbol}`.toLowerCase().includes(query.toLowerCase())),
    [strategies, query],
  );
  const filteredBots = useMemo(
    () => bots.filter((b) => `${b.ea_name} ${b.symbol} ${b.magic || ''}`.toLowerCase().includes(query.toLowerCase())),
    [bots, query],
  );
  const filteredPositions = useMemo(
    () => positions.filter((p) => `${p.strategy_name} ${p.symbol}`.toLowerCase().includes(query.toLowerCase())),
    [positions, query],
  );

  useEffect(() => {
    if (!activeId) return;
    let active = true;
    const sid = encodeURIComponent(activeId);
    const load = () =>
      Promise.allSettled([
        getJson(`/api/equity?strategy_id=${sid}&scope=${scope}`),
        getJson(`/api/trades?strategy_id=${sid}&limit=50&scope=${scope}`),
      ]).then(([equity, trades]) => {
        if (active) {
          setDetails({
            equity: equity.status === 'fulfilled' ? equity.value.points || [] : [],
            trades: trades.status === 'fulfilled' ? trades.value.trades || [] : [],
          });
        }
      });
    load();
    const timer = setInterval(load, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [activeId, scope]);

  const handleResetDialogClose = async () => {
    const dialog = resetDialogRef.current;
    if (!dialog) return;
    const val = dialog.returnValue;
    dialog.returnValue = '';
    if (val === 'confirm') {
      try {
        await postJson('/api/epoch', { action: 'reset_now', label: 'Fresh Round' });
        setScope('epoch');
        await reload();
      } catch (e) {
        alert(`Reset Round error: ${e.message}`);
      }
    }
  };

  const health = data.health || {};
  const runner = health.runner || {};
  const pipeline = data.botStatus?.pipeline || {};
  const live = data.liveAccount?.live_account || {};
  const account = live.account || {};
  const epoch = data.epoch || {};
  const hasEpoch = Number(epoch.since_msc || 0) > 0;
  const positive = strategies.filter((s) => Number(s.net_pnl_usd) > 0).length;
  const eqVals = details.equity.map((p) => Number(p.equity)).filter(Number.isFinite);
  const eqHigh = eqVals.length ? Math.max(...eqVals) : null;
  const eqLow = eqVals.length ? Math.min(...eqVals) : null;
  const eqMaxDd = details.equity.length ? Math.max(...details.equity.map((p) => Number(p.drawdown_pct || 0))) : null;

  return (
    <div className="shell">
      <header className="sidebar">
        <div className="brand-group">
          <div className="brand">
            <div className="brand-mark">
              <Activity size={22} />
            </div>
            <strong>
              FUSION<span>DESK</span>
            </strong>
          </div>
          <nav aria-label="ส่วนหลัก">
            <a className="nav-item active" href="#overview">ภาพรวม</a>
            <a className="nav-item" href="#market">กราฟตลาด</a>
            <a className="nav-item" href="#strategies">
              กลยุทธ์ <span>{strategies.length}</span>
            </a>
            <a className="nav-item" href="#live-account">Live Account</a>
            <a className="nav-item" href="#positions">
              Positions <span>{positions.length}</span>
            </a>
            <a className="nav-item" href="#rankings">Signal Intel</a>
          </nav>
        </div>
        <div className="top-actions">
          <span className="clock">
            <Clock3 size={14} />
            {updatedAt ? updatedAt.toLocaleTimeString('th-TH') : 'กำลังโหลด'}
          </span>
          <Badge tone="green">PAPER ONLY</Badge>
          <Badge tone={health.collector?.state === 'collecting' ? 'green' : 'amber'}>
            {health.collector?.state === 'collecting' ? 'COLLECTOR LIVE' : 'COLLECTOR OFFLINE'}
          </Badge>
        </div>
      </header>

      <main id="overview">
        <div className="page-heading">
          <div className="title-row">
            <h1>Shadow Trade V2</h1>
            <Badge tone={scope === 'epoch' && hasEpoch ? 'blue' : 'neutral'}>
              {scope === 'epoch' && hasEpoch
                ? `Fresh Round since ${shortDateTime(epoch.since_msc)}`
                : hasEpoch
                  ? 'All-Time (History Kept)'
                  : 'All-Time'}
            </Badge>
          </div>
          <div className="heading-controls">
            <div className="segmented" aria-label="ช่วงข้อมูล">
              <button className={scope === 'epoch' ? 'selected' : ''} onClick={() => setScope('epoch')}>
                Fresh Round
              </button>
              <button className={scope === 'all' ? 'selected' : ''} onClick={() => setScope('all')}>
                All-Time
              </button>
            </div>
            <button
              className="btn-danger-ghost"
              onClick={() => resetDialogRef.current?.showModal()}
              title="เริ่มนับ 1 ใหม่พร้อมกันทุก EA (ไม่ลบข้อมูลเก่า)"
            >
              <RotateCcw size={14} />
              Reset Round
            </button>
            <button className="refresh-button" onClick={() => reload()}>
              <RefreshCw size={14} />
              รีเฟรช
            </button>
          </div>
        </div>

        {error && <div className="notice error">{error}</div>}

        <section className="metrics" aria-label="ตัวเลขสรุป">
          <div className="metric">
            <div className="metric-top"><span>กลยุทธ์ทั้งหมด</span></div>
            <strong>{strategies.length || '—'}</strong>
            <small>{positive} กลยุทธ์มี Net PnL บวก</small>
          </div>
          <div className="metric">
            <div className="metric-top"><span>Closed Trades</span></div>
            <strong>{health.total_trades?.toLocaleString('en-US') ?? '—'}</strong>
            <small>
              DB {money(health.db_size_mb, 2)} MB · Live {money(health.live_ticks_mb, 1)} MB
            </small>
          </div>
          <div className="metric">
            <div className="metric-top"><span>Open Shadow</span></div>
            <strong>{positions.length}</strong>
            <small>Processed {(runner.processed_ticks || 0).toLocaleString('en-US')} ticks</small>
          </div>
          <div className="metric">
            <div className="metric-top"><span>Market Data</span></div>
            <strong className={health.collector?.state === 'collecting' ? 'mint' : ''}>
              {health.collector?.quote_age_seconds == null ? '—' : `${money(health.collector.quote_age_seconds, 1)}s`}
            </strong>
            <small>{health.collector?.symbol || 'รอข้อมูลราคา'} · {health.collector?.state || 'unknown'}</small>
          </div>
        </section>

        <div className="content-grid">
          <MarketPanel
            key={source + symbol + interval}
            {...{ source, setSource, symbol, setSymbol, interval, setIntervalValue }}
          />
          <section className="panel">
            <div className="panel-heading">
              <div>
                <div className="panel-kicker">SYSTEM HEALTH</div>
                <h2>สถานะระบบ</h2>
              </div>
              <Badge tone="green">READ ONLY</Badge>
            </div>
            <div className="system-list">
              <div>
                <span>MT5 Terminal</span>
                <Status value={pipeline.mt5_running ? 'RUNNING' : 'OFFLINE'} />
              </div>
              <div>
                <span>Tick Collector</span>
                <Status value={health.collector?.state} />
              </div>
              <div>
                <span>Shadow Session</span>
                <Status value={pipeline.session_status || 'ACTIVE'} />
              </div>
              <div>
                <span>Server Time</span>
                <b>{pipeline.server_time || '—'}</b>
              </div>
              <div>
                <span>บัญชี MT5</span>
                <Badge tone={account.trade_mode === 'DEMO' ? 'blue' : account.trade_mode === 'REAL' ? 'red' : 'neutral'}>
                  {account.trade_mode || '—'}
                </Badge>
              </div>
              <div>
                <span>Attached Charts</span>
                <b>{pipeline.attached_charts ?? '—'}</b>
              </div>
              <div>
                <span>Data Footprint</span>
                <b>{money(health.db_size_mb, 2)} MB</b>
              </div>
            </div>
            <div className="system-foot">
              <Database size={18} />
              <div>
                <strong>{health.collector?.tick_count?.toLocaleString('en-US') || '—'}</strong>
                <span>ticks ที่ collector บันทึก (seq {(runner.last_sequence || 0).toLocaleString('en-US')})</span>
              </div>
            </div>
          </section>
        </div>

        <div className="lower-grid">
          <section id="strategies" className="panel">
            <div className="panel-heading">
              <div>
                <div className="panel-kicker">PERFORMANCE</div>
                <h2>กลยุทธ์และบอต</h2>
              </div>
              <div className="search">
                <Search size={15} />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="ค้นหากลยุทธ์ / บอต..."
                  aria-label="ค้นหากลยุทธ์หรือบอต"
                />
              </div>
            </div>
            <div className="tabs">
              <button className={tab === 'leaderboard' ? 'active' : ''} onClick={() => setTab('leaderboard')}>
                Leaderboard <span>{strategies.length}</span>
              </button>
              <button className={tab === 'bots' ? 'active' : ''} onClick={() => setTab('bots')}>
                Bot Status <span>{bots.length}</span>
              </button>
            </div>
            <div className="table-scroll" tabIndex={0} role="region" aria-label="กลยุทธ์และบอต">
              {tab === 'leaderboard' ? (
                <table>
                  <thead>
                    <tr>
                      <th>Strategy / EA</th>
                      <th>Source</th>
                      <th>Open</th>
                      <th>Trades</th>
                      <th>Win %</th>
                      <th>PF</th>
                      <th>Max DD</th>
                      <th className="right">Net PnL</th>
                      <th className="right">Return %</th>
                      <th className="right">Avg MFE / MAE</th>
                      <th className="right">Costs</th>
                      <th className="right">Latency</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((s) => (
                      <tr
                        key={s.strategy_id}
                        className={`clickable ${activeId === s.strategy_id ? 'selected-row' : ''}`}
                        onClick={() => setSelectedId(s.strategy_id)}
                      >
                        <td>
                          <strong>{s.name}</strong>
                          <small>{s.strategy_id}</small>
                        </td>
                        <td><SourceBadge source={s.source_type} /></td>
                        <td>
                          {s.open_positions > 0 ? (
                            <Badge tone="amber">{s.open_positions} OPEN</Badge>
                          ) : (
                            <span className="muted-label">0</span>
                          )}
                        </td>
                        <td>{s.trades}</td>
                        <td>{percent(s.win_rate_pct, 1)}</td>
                        <td>{money(s.profit_factor)}</td>
                        <td>{percent(s.max_drawdown_pct)}</td>
                        <td className={`right amount ${Number(s.net_pnl_usd) >= 0 ? 'positive' : 'negative'}`}>
                          {signedMoney(s.net_pnl_usd)}
                        </td>
                        <td className={`right ${Number(s.return_pct) >= 0 ? 'positive' : 'negative'}`}>
                          {percent(s.return_pct)}
                        </td>
                        <td className="right">+{money(s.avg_mfe_usd)} / {money(s.avg_mae_usd)}</td>
                        <td className="right">${money(Number(s.commission_usd || 0) + Number(s.slippage_cost_usd || 0))}</td>
                        <td className="right">{money(s.avg_latency_ms, 0)} ms</td>
                      </tr>
                    ))}
                    {!filtered.length && (
                      <tr>
                        <td colSpan="12" className="empty">{loading ? 'กำลังโหลด…' : 'ไม่พบกลยุทธ์'}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Bot / EA</th>
                      <th>Status</th>
                      <th>Chart / TF</th>
                      <th>Session Guard</th>
                      <th>Position</th>
                      <th>Last Activity</th>
                      <th>Last Comment</th>
                      <th className="right">Intents / Trades</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBots.map((b) => (
                      <tr
                        key={b.strategy_id || b.ea_name}
                        className={b.strategy_id ? `clickable ${activeId === b.strategy_id ? 'selected-row' : ''}` : ''}
                        onClick={() => b.strategy_id && setSelectedId(b.strategy_id)}
                      >
                        <td>
                          <strong>{b.ea_name}</strong>
                          <small>{b.magic ? `#${b.magic}` : '—'}</small>
                        </td>
                        <td><Status value={b.status} /></td>
                        <td>
                          <strong>{b.symbol || 'XAUUSDm'} {b.timeframe || '—'}</strong>
                          <small>{b.chart_file || 'not attached'}</small>
                        </td>
                        <td>
                          <Badge tone={b.session_guard === 'ACTIVE' || b.session_guard === '24H' ? 'green' : 'amber'}>
                            {b.session_guard || '—'}
                          </Badge>
                        </td>
                        <td>
                          {b.open_positions > 0 ? (
                            <span>
                              <strong className={b.open_side === 'BUY' ? 'positive' : 'negative'}>
                                {b.open_side || 'OPEN'} ({b.open_positions})
                              </strong>{' '}
                              <span className={Number(b.floating_pnl || 0) >= 0 ? 'positive' : 'negative'}>
                                {signedDollar(b.floating_pnl || 0)}
                              </span>
                            </span>
                          ) : (
                            <span className="muted-label">SCANNING (Flat)</span>
                          )}
                        </td>
                        <td>
                          {b.last_action ? (
                            <span>
                              <strong>{b.last_action}</strong> <span className="muted-label">{age(b.last_activity_age_sec)}</span>
                            </span>
                          ) : (
                            <span className="muted-label">No events yet</span>
                          )}
                        </td>
                        <td><small>{b.last_comment || '—'}</small></td>
                        <td className="right">{b.intent_count || 0} / {b.trades || 0}</td>
                      </tr>
                    ))}
                    {!filteredBots.length && (
                      <tr>
                        <td colSpan="8" className="empty">ไม่พบบอต</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          <section className="panel equity-panel">
            <div className="panel-heading">
              <div>
                <div className="panel-kicker">SELECTED STRATEGY</div>
                <h2>Equity Curve</h2>
              </div>
              {eqMaxDd != null && <Badge tone="neutral">Max DD {percent(eqMaxDd)}</Badge>}
            </div>
            <div className="selected-name">{selected?.name || 'เลือกกลยุทธ์จากตาราง'}</div>
            <div className="equity-values">
              <div>
                <small>Equity</small>
                <strong>{selected ? `$${money(selected.equity)}` : '—'}</strong>
              </div>
              <div>
                <small>Return</small>
                <strong className={Number(selected?.return_pct) >= 0 ? 'positive' : 'negative'}>
                  {selected ? percent(selected.return_pct) : '—'}
                </strong>
              </div>
              {eqHigh != null && (
                <div>
                  <small>High / Low</small>
                  <strong>${money(eqHigh, 0)} / ${money(eqLow, 0)}</strong>
                </div>
              )}
            </div>
            {details.equity.length ? (
              <EquityChart key={activeId + scope} points={details.equity} />
            ) : (
              <div className="equity-empty">ยังไม่มีข้อมูล Equity ในช่วงที่เลือก</div>
            )}
            <div className="equity-footer">
              <span>MT5 Shadow API</span>
              <span>{details.equity.length} จุดข้อมูล</span>
            </div>
          </section>
        </div>

        <LiveAccountPanel liveAccount={data.liveAccount} onReload={() => reload()} />

        <section id="positions" className="panel section-stack">
          <div className="panel-heading">
            <div>
              <div className="panel-kicker">PAPER FORWARD TEST</div>
              <h2>
                Shadow Open Positions <span className="count-pill">{positions.length}</span>
              </h2>
            </div>
            <span className="muted-label">คลิกแถวเพื่อดู Equity &amp; Trades</span>
          </div>
          <div className="table-scroll compact" tabIndex={0} role="region" aria-label="Shadow Open Positions">
            <table>
              <thead>
                <tr>
                  <th>Strategy / EA</th>
                  <th>Symbol</th>
                  <th>Side</th>
                  <th>Lot</th>
                  <th>Entry</th>
                  <th>SL / TP</th>
                  <th className="right">Floating PnL</th>
                  <th className="right">Live MFE / MAE</th>
                  <th>Opened</th>
                  <th className="right">Latency</th>
                </tr>
              </thead>
              <tbody>
                {filteredPositions.map((p) => (
                  <tr
                    key={p.position_id}
                    className="clickable"
                    onClick={() => p.strategy_id && setSelectedId(p.strategy_id)}
                  >
                    <td>
                      <strong>{p.strategy_name}</strong>
                      <small>{p.position_id}</small>
                    </td>
                    <td><strong>{p.symbol}</strong></td>
                    <td><Badge tone={p.side === 'BUY' ? 'green' : 'red'}>{p.side}</Badge></td>
                    <td>{money(p.volume, 2)}</td>
                    <td>{money(p.entry_price, 3)}</td>
                    <td>{p.sl ? money(p.sl, 3) : '—'} / {p.tp ? money(p.tp, 3) : '—'}</td>
                    <td className={`right amount ${Number(p.floating_pnl ?? 0) >= 0 ? 'positive' : 'negative'}`}>
                      {p.floating_pnl == null ? '—' : signedMoney(p.floating_pnl)}
                    </td>
                    <td className="right">+{money(p.mfe_usd)} / {money(p.mae_usd)}</td>
                    <td>{dateTime(p.entry_msc)}</td>
                    <td className="right">{p.latency_ms != null ? `${p.latency_ms} ms` : '—'}</td>
                  </tr>
                ))}
                {!filteredPositions.length && (
                  <tr>
                    <td colSpan="10" className="empty">ไม่มี Shadow position ที่เปิดอยู่</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel section-stack">
          <div className="panel-heading">
            <div>
              <div className="panel-kicker">TRADE HISTORY</div>
              <h2>Recent Closed Trades</h2>
            </div>
            <span className="muted-label">{selected?.name || '—'}</span>
          </div>
          <div className="table-scroll compact" tabIndex={0} role="region" aria-label="Recent Closed Trades">
            <table>
              <thead>
                <tr>
                  <th>Trade ID</th>
                  <th>Side</th>
                  <th>Vol</th>
                  <th>Entry Time</th>
                  <th>Exit Time</th>
                  <th>Hold</th>
                  <th>Entry</th>
                  <th>Exit</th>
                  <th className="right">Net PnL</th>
                  <th className="right">MFE / MAE</th>
                  <th>Exit Reason</th>
                  <th className="right">Latency</th>
                </tr>
              </thead>
              <tbody>
                {details.trades.map((t) => (
                  <tr key={t.trade_id}>
                    <td>{t.trade_id}</td>
                    <td><Badge tone={t.side === 'BUY' ? 'green' : 'red'}>{t.side}</Badge></td>
                    <td>{money(t.volume, 2)}</td>
                    <td>{shortDateTime(t.entry_msc)}</td>
                    <td>{shortDateTime(t.exit_msc)}</td>
                    <td>{holdTime(t.entry_msc, t.exit_msc)}</td>
                    <td>{money(t.entry_price, 3)}</td>
                    <td>{money(t.exit_price, 3)}</td>
                    <td className={`right amount ${Number(t.net_pnl_usd) >= 0 ? 'positive' : 'negative'}`}>
                      {signedMoney(t.net_pnl_usd)}
                    </td>
                    <td className="right">+{money(t.mfe_usd)} / {money(t.mae_usd)}</td>
                    <td>{t.exit_reason || '—'}</td>
                    <td className="right">{t.latency_ms != null ? `${t.latency_ms} ms` : '—'}</td>
                  </tr>
                ))}
                {!details.trades.length && (
                  <tr>
                    <td colSpan="12" className="empty">ยังไม่มีรายการเทรดในช่วงที่เลือก</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel section-stack">
          <div className="panel-heading">
            <div>
              <div className="panel-kicker">VALIDATION</div>
              <h2>Backtest vs Live Shadow Parity</h2>
            </div>
            <span className="muted-label">{parityRows.length} baselines</span>
          </div>
          <div className="table-scroll compact" tabIndex={0} role="region" aria-label="Backtest vs Live Shadow Parity">
            <table>
              <thead>
                <tr>
                  <th>Strategy</th>
                  <th>Label</th>
                  <th>BT Return %</th>
                  <th>Shadow Return %</th>
                  <th>BT PF</th>
                  <th>Shadow PF</th>
                  <th className="right">Delta Return %</th>
                </tr>
              </thead>
              <tbody>
                {parityRows.map((r, i) => (
                  <tr key={`${r.strategy_id}-${r.label}-${i}`}>
                    <td><strong>{r.strategy_id}</strong></td>
                    <td>{r.label}</td>
                    <td>{percent(r.backtest?.return_pct)}</td>
                    <td>{r.shadow ? percent(r.shadow.return_pct) : 'N/A'}</td>
                    <td>{money(r.backtest?.profit_factor)}</td>
                    <td>{r.shadow ? money(r.shadow.profit_factor) : 'N/A'}</td>
                    <td
                      className={`right amount ${
                        r.delta?.return_delta_pct == null
                          ? ''
                          : Number(r.delta.return_delta_pct) >= 0
                            ? 'positive'
                            : 'negative'
                      }`}
                    >
                      {r.delta?.return_delta_pct != null ? percent(r.delta.return_delta_pct) : 'N/A'}
                    </td>
                  </tr>
                ))}
                {!parityRows.length && (
                  <tr>
                    <td colSpan="7" className="empty">No backtest baselines registered yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <RankingsPanel />

        <footer>
          FusionDesk · Unified MT5 Shadow Trade V2 Dashboard · กราฟจาก {source} ·{' '}
          <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">
            TradingView Lightweight Charts™ © TradingView, Inc.
          </a>
        </footer>
      </main>

      <dialog
        ref={resetDialogRef}
        className="confirm-dialog"
        aria-labelledby="reset-dialog-title"
        onClose={handleResetDialogClose}
      >
        <h1 id="reset-dialog-title">เริ่มนับ Fresh Round ใหม่?</h1>
        <p>
          ระบบจะเริ่มนับ 1 ใหม่พร้อมกันทุก EA ตั้งแต่ตอนนี้ โดยข้อมูลเทรดเก่าทั้งหมดยังถูกเก็บไว้ในฐานข้อมูลและดูย้อนหลังได้จากโหมด All-Time
        </p>
        <form method="dialog" className="dialog-actions">
          <button value="cancel" className="btn-ghost" autoFocus>
            ยกเลิก
          </button>
          <button value="confirm" className="refresh-button">
            ยืนยัน Reset Round
          </button>
        </form>
      </dialog>
    </div>
  );
}
