import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, ArrowDownRight, ArrowUpRight, BarChart3, CircleHelp, Clock3, Database, ExternalLink, Layers3, Radio, RefreshCw, Search, ShieldCheck, Wifi, WifiOff } from 'lucide-react';
import { CandleChart, EquityChart } from './Charts.jsx';
import { age, dateTime, getJson, money, percent, signedMoney } from './api.js';

const symbols = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'AAVEUSDT', 'DOGEUSDT'];
const intervals = ['1m', '5m', '15m', '30m', '1h', '4h', '1d'];
const endpoints = [
  ['epoch', '/api/epoch'], ['health', '/api/health'], ['botStatus', '/api/bot-status'],
  ['leaderboard', '/api/leaderboard'], ['liveAccount', '/api/live-account'], ['positions', '/api/shadow-positions'],
];

function useDashboard(scope) {
  const [data, setData] = useState({});
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async (signal) => {
    const results = await Promise.allSettled(endpoints.map(([key, path]) => getJson(path + (['health', 'botStatus', 'leaderboard'].includes(key) ? `?scope=${scope}` : ''), signal)));
    if (signal?.aborted) return;
    const next = {};
    results.forEach((result, index) => { if (result.status === 'fulfilled') next[endpoints[index][0]] = result.value; });
    setData(previous => ({ ...previous, ...next }));
    setError(results.every(result => result.status === 'rejected') ? 'ไม่สามารถเชื่อมต่อข้อมูลแดชบอร์ดเดิมได้' : '');
    setUpdatedAt(new Date());
    setLoading(false);
  }, [scope]);
  useEffect(() => {
    const controller = new AbortController();
    reload(controller.signal);
    const timer = setInterval(() => reload(controller.signal), 5000);
    return () => { controller.abort(); clearInterval(timer); };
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
          const result = await getJson('/mt5-bars?interval='+interval, controller.signal)
          if (!active) return
          setCandles(result.candles)
          setStatus(result.latest && Math.abs(Date.now()-result.latest)<30000 ? 'live':'stale')
          setError(result.candles.length ? '' : 'รอข้อมูลแท่งเทียน')
        } catch {
          if(active){ setStatus('offline'); setError('อ่านข้อมูล MT5 ไม่สำเร็จ') }
        }
        if(active) retry=setTimeout(poll,2000)
      }
      poll()
      return ()=>{active=false;controller.abort();clearTimeout(retry)}
    }
    const connect = () => {
      if (!active) return;
      setStatus('connecting');
      socket = new WebSocket(`wss://stream.binance.com:9443/ws/${symbol.toLowerCase()}@kline_${interval}`);
      socket.onopen = () => { attempt = 0; setStatus('live'); setError(''); };
      socket.onmessage = event => {
        try {
          const k = JSON.parse(event.data).k;
          if (!k || !active) return;
          const candle = { time: Math.floor(k.t / 1000), open: +k.o, high: +k.h, low: +k.l, close: +k.c };
          setCandles(previous => {
            const last = previous.at(-1);
            if (!last) return [candle];
            if (last.time === candle.time) return [...previous.slice(0, -1), candle];
            if (last.time < candle.time) return [...previous.slice(-499), candle];
            return previous;
          });
        } catch { /* Ignore unexpected stream events. */ }
      };
      socket.onerror = () => setError('WebSocket เชื่อมต่อไม่ได้');
      socket.onclose = () => {
        if (!active) return;
        setStatus('reconnecting');
        retry = setTimeout(connect, Math.min(1000 * 2 ** attempt++, 30000));
      };
    };
    getJson(`/binance-api/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=240`, controller.signal)
      .then(rows => {
        if (!active) return;
        setCandles(rows.map(k => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4] })));
      })
      .catch(err => { if (active && err.name !== 'AbortError') setError('โหลดประวัติกราฟ Binance ไม่สำเร็จ'); });
    connect();
    return () => { active = false; controller.abort(); clearTimeout(retry); socket?.close(); };
  }, [symbol, interval, mt]);
  return { candles, status, error };
}

function Metric({ label, value, detail, icon: Icon, tone = '' }) {
  return <div className="metric"><div className="metric-top"><span>{label}</span><Icon size={17}/></div><strong className={tone}>{value}</strong><small>{detail}</small></div>;
}

function Badge({ children, tone = 'neutral' }) { return <span className={`badge ${tone}`}>{children}</span>; }

function Status({ value }) {
  const running = ['RUNNING', 'ACTIVE', 'collecting'].includes(value);
  return <span className={`status ${running ? 'good' : 'dim'}`}><i />{value || '—'}</span>;
}

export default function App() {
  const [scope, setScope] = useState('epoch');
  const [symbol, setSymbol] = useState('BTCUSDT');
  const [interval, setIntervalValue] = useState('15m');
  const [selectedId, setSelectedId] = useState('');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('leaderboard');
  const [details, setDetails] = useState({ equity: [], trades: [] });
  const { data, error, updatedAt, loading, reload } = useDashboard(scope);
  const [source,setSource]=useState('Binance');
  const strategies = data.leaderboard?.strategies || [];
  const bots = data.botStatus?.bots || [];
  const positions = data.positions?.positions || [];
  const selected = strategies.find(s => s.strategy_id === selectedId) || strategies[0];
  const activeId = selected?.strategy_id;
  const filtered = useMemo(() => strategies.filter(s => `${s.name} ${s.symbol}`.toLowerCase().includes(query.toLowerCase())), [strategies, query]);
  const filteredBots = useMemo(() => bots.filter(b => `${b.ea_name} ${b.symbol}`.toLowerCase().includes(query.toLowerCase())), [bots, query]);
  const filteredPositions = useMemo(() => positions.filter(p => `${p.strategy_name} ${p.symbol}`.toLowerCase().includes(query.toLowerCase())), [positions, query]);
  useEffect(() => {
    if (!activeId) return;
    let active = true;
    const sid = encodeURIComponent(activeId);
    const load = () => Promise.allSettled([
      getJson(`/api/equity?strategy_id=${sid}&scope=${scope}`),
      getJson(`/api/trades?strategy_id=${sid}&limit=20&scope=${scope}`),
    ]).then(([equity, trades]) => {
      if (active) setDetails({ equity: equity.status === 'fulfilled' ? equity.value.points || [] : [], trades: trades.status === 'fulfilled' ? trades.value.trades || [] : [] });
    });
    load();
    const timer = setInterval(load, 10000);
    return () => { active = false; clearInterval(timer); };
  }, [activeId, scope]);

  const health = data.health || {};
  const pipeline = data.botStatus?.pipeline || {};
  const live = data.liveAccount?.live_account || {};
  const account = live.account || {};
  const positive = strategies.filter(s => Number(s.net_pnl_usd) > 0).length;
  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Activity size={24}/></div><div><strong>FUSION<span>DESK</span></strong><small>SHADOW TRADE CONSOLE</small></div></div>
      <div className="nav-label">WORKSPACE</div>
      <nav aria-label="ส่วนหลัก"><a className="nav-item active" href="#overview"><BarChart3 size={18}/> ภาพรวม</a><a className="nav-item" href="#market"><Activity size={18}/> กราฟตลาด</a><a className="nav-item" href="#strategies"><Layers3 size={18}/> กลยุทธ์ <span>{strategies.length}</span></a><a className="nav-item" href="#positions"><Radio size={18}/> Open positions <span>{positions.length}</span></a></nav>
      <div className="sidebar-bottom"><div className="source-card"><span className="source-title"><ShieldCheck size={16}/> DATA SOURCES</span><div><i className="dot green"/> MT5 Shadow API</div><small>แสดงข้อมูลเท่านั้น · ไม่มีคำสั่งซื้อขาย</small></div><p>FUSIONDESK <span>v1.0</span></p></div>
    </aside>

    <div className="main-column"><header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <b>ภาพรวม</b></div><div className="top-actions"><span className="clock"><Clock3 size={15}/> {updatedAt ? `อัปเดต ${updatedAt.toLocaleTimeString('th-TH')}` : 'กำลังโหลด'}</span><button className="icon-button" onClick={() => reload()} aria-label="รีเฟรชข้อมูล"><RefreshCw size={17}/></button><Badge tone={health.collector?.state === 'collecting' ? 'green' : 'amber'}>{health.collector?.state === 'collecting' ? 'COLLECTOR LIVE' : 'COLLECTOR OFFLINE'}</Badge></div></header>
      <main id="overview"><div className="page-heading"><div><div className="eyebrow">LIVE MONITORING <span>•</span> MT5 SHADOW V2</div><h1>Shadow Trade</h1><p>ติดตามผล Shadow Trade และสถานะบอตจากแดชบอร์ดเดิม</p></div><div className="heading-controls"><div className="segmented" aria-label="ช่วงข้อมูล"><button className={scope === 'epoch' ? 'selected' : ''} onClick={() => setScope('epoch')}>Fresh Round</button><button className={scope === 'all' ? 'selected' : ''} onClick={() => setScope('all')}>All Time</button></div><button className="refresh-button" onClick={() => reload()}><RefreshCw size={16}/> รีเฟรช</button></div></div>
      {error && <div className="notice error">{error} — ตรวจว่าเซิร์ฟเวอร์ที่พอร์ต 8787 ยังทำงานอยู่</div>}
      <section className="metrics" aria-label="ตัวเลขสรุป"><Metric label="กลยุทธ์ทั้งหมด" value={strategies.length || '—'} detail={`${positive} กลยุทธ์มี Net PnL บวก`} icon={Layers3}/><Metric label="Closed trades" value={health.total_trades?.toLocaleString('en-US') ?? '—'} detail={scope === 'epoch' ? 'ตั้งแต่ Fresh Round' : 'ข้อมูลทั้งหมด'} icon={BarChart3}/><Metric label="Open shadow" value={positions.length} detail="สถานะ Paper Forward Test" icon={Radio}/><Metric label="Market data" value={health.collector?.quote_age_seconds == null ? '—' : `${money(health.collector.quote_age_seconds, 0)}s`} detail={health.collector?.symbol || 'รอข้อมูลราคา'} icon={Activity} tone={health.collector?.state === 'collecting' ? 'mint' : ''}/></section>

      <div className="content-grid"><MarketPanel key={source+symbol+interval} {...{source,setSource,symbol,setSymbol,interval,setIntervalValue}}/>
      <section className="panel system-panel"><div className="panel-heading"><div><div className="panel-kicker">SYSTEM HEALTH</div><h2>สถานะระบบ</h2></div><Badge tone="green">READ ONLY</Badge></div><div className="system-list"><div><span>MT5 Terminal</span><Status value={pipeline.mt5_running ? 'RUNNING' : 'OFFLINE'}/></div><div><span>Tick Collector</span><Status value={health.collector?.state}/></div><div><span>Shadow Session</span><Status value={pipeline.session_status}/></div><div><span>บัญชี MT5</span><Badge tone={account.trade_mode === 'DEMO' ? 'blue' : 'neutral'}>{account.trade_mode || '—'}</Badge></div><div><span>Attached Charts</span><b>{pipeline.attached_charts ?? '—'}</b></div></div><div className="system-foot"><Database size={17}/><div><strong>{health.collector?.tick_count?.toLocaleString('en-US') || '—'}</strong><span>ticks ที่ collector บันทึก</span></div></div></section></div>

      <div className="lower-grid"><section id="strategies" className="panel strategy-panel"><div className="panel-heading"><div><div className="panel-kicker">PERFORMANCE</div><h2>กลยุทธ์และบอต</h2></div><div className="strategy-tools"><div className="search"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="ค้นหากลยุทธ์..." aria-label="ค้นหากลยุทธ์"/></div></div></div><div className="tabs"><button className={tab === 'leaderboard' ? 'active' : ''} onClick={() => setTab('leaderboard')}>Leaderboard <span>{strategies.length}</span></button><button className={tab === 'bots' ? 'active' : ''} onClick={() => setTab('bots')}>Bot status <span>{bots.length}</span></button></div><div className="table-scroll">{tab === 'leaderboard' ? <table><thead><tr><th>กลยุทธ์</th><th>Trades</th><th>Win rate</th><th>PF</th><th>Max DD</th><th className="right">Net PnL</th></tr></thead><tbody>{filtered.map(s => <tr key={s.strategy_id} className={activeId === s.strategy_id ? 'selected-row' : ''} onClick={() => setSelectedId(s.strategy_id)}><td><strong>{s.name}</strong><small>{s.symbol} · {s.source_type}</small></td><td>{s.trades}</td><td>{percent(s.win_rate_pct)}</td><td>{money(s.profit_factor)}</td><td>{percent(s.max_drawdown_pct)}</td><td className={`right amount ${s.net_pnl_usd >= 0 ? 'positive' : 'negative'}`}>{signedMoney(s.net_pnl_usd)}</td></tr>)}{!filtered.length && <tr><td colSpan="6" className="empty">{loading ? 'กำลังโหลด...' : 'ไม่พบกลยุทธ์'}</td></tr>}</tbody></table> : <table><thead><tr><th>บอต / EA</th><th>สถานะ</th><th>Chart</th><th>กิจกรรมล่าสุด</th><th className="right">Trades</th></tr></thead><tbody>{filteredBots.map(b => <tr key={b.strategy_id || b.ea_name}><td><strong>{b.ea_name}</strong><small>{b.last_comment || '—'}</small></td><td><Status value={b.status}/></td><td>{b.symbol} / {b.timeframe}</td><td>{age(b.last_activity_age_sec)}</td><td className="right">{b.trades}</td></tr>)}{!filteredBots.length && <tr><td colSpan="5" className="empty">ไม่พบบอต</td></tr>}</tbody></table>}</div></section>
      <section className="panel equity-panel"><div className="panel-heading"><div><div className="panel-kicker">SELECTED STRATEGY</div><h2>Equity Curve</h2></div><CircleHelp size={17} className="muted-icon"/></div><div className="selected-name">{selected?.name || 'เลือกกลยุทธ์จากตาราง'}</div><div className="equity-values"><div><small>Equity</small><strong>{selected ? `$${money(selected.equity)}` : '—'}</strong></div><div><small>Return</small><strong className={Number(selected?.return_pct) >= 0 ? 'positive' : 'negative'}>{selected ? percent(selected.return_pct) : '—'}</strong></div></div>{details.equity.length ? <EquityChart key={activeId+scope} points={details.equity}/> : <div className="equity-empty">ยังไม่มีข้อมูล Equity ในช่วงที่เลือก</div>}<div className="equity-footer"><span>ข้อมูลจาก MT5 Shadow API</span><span>{details.equity.length} จุดข้อมูล</span></div></section></div>

      <section id="positions" className="panel positions-panel"><div className="panel-heading"><div><div className="panel-kicker">PAPER FORWARD TEST</div><h2>Shadow Open Positions <span className="count-pill">{positions.length}</span></h2></div><span className="muted-label">ข้อมูลจากระบบเดิม</span></div><div className="table-scroll"><table><thead><tr><th>กลยุทธ์</th><th>Symbol</th><th>Side</th><th>Volume</th><th>Entry</th><th>SL / TP</th><th>เปิดเมื่อ</th><th className="right">Floating PnL</th></tr></thead><tbody>{filteredPositions.map(p => <tr key={p.position_id}><td><strong>{p.strategy_name}</strong></td><td>{p.symbol}</td><td><Badge tone={p.side === 'BUY' ? 'green' : 'red'}>{p.side}</Badge></td><td>{p.volume}</td><td>{money(p.entry_price, 3)}</td><td>{money(p.sl, 2)} / {money(p.tp, 2)}</td><td>{dateTime(p.entry_msc)}</td><td className={`right amount ${p.floating_pnl >= 0 ? 'positive' : 'negative'}`}>{signedMoney(p.floating_pnl)}</td></tr>)}{!filteredPositions.length && <tr><td colSpan="8" className="empty">ไม่มี Shadow position ที่เปิดอยู่</td></tr>}</tbody></table></div></section>
      <section className="panel trades-panel"><div className="panel-heading"><div><div className="panel-kicker">TRADE HISTORY</div><h2>Closed Trades ล่าสุด</h2></div><span className="muted-label">{selected?.name || '—'}</span></div><div className="table-scroll"><table><thead><tr><th>Exit time</th><th>Symbol</th><th>Side</th><th>Entry</th><th>Exit</th><th>Exit reason</th><th className="right">Net PnL</th></tr></thead><tbody>{details.trades.slice(0, 10).map(t => <tr key={t.trade_id}><td>{dateTime(t.exit_msc)}</td><td>{t.symbol}</td><td><Badge tone={t.side === 'BUY' ? 'green' : 'red'}>{t.side}</Badge></td><td>{money(t.entry_price, 2)}</td><td>{money(t.exit_price, 2)}</td><td>{t.exit_reason || '—'}</td><td className={`right amount ${t.net_pnl_usd >= 0 ? 'positive' : 'negative'}`}>{signedMoney(t.net_pnl_usd)}</td></tr>)}{!details.trades.length && <tr><td colSpan="7" className="empty">ยังไม่มีรายการเทรดในช่วงที่เลือก</td></tr>}</tbody></table></div></section>
      <footer>Shadow Trade Console · ข้อมูล MT5 จาก <a href="http://127.0.0.1:8787/" target="_blank" rel="noreferrer">แดชบอร์ดเดิม <ExternalLink size={12}/></a> · กราฟจาก {source} · <a href="https://www.tradingview.com/">TradingView Lightweight Charts™ © TradingView, Inc.</a></footer>
      </main></div>
  </div>;
}

const frames=["1m","5m","15m","30m"]
function MarketPanel({source,setSource,symbol,setSymbol,interval,setIntervalValue}){
 const mt=source==="MT5", precision=mt?3:symbol==="DOGEUSDT"?5:2
 const market=useMarket(symbol,interval,mt)
  const last = market.candles.at(-1);
  const first = market.candles[0];
  const marketMove = last && first ? (last.close - first.open) / first.open * 100 : null;
  const up = marketMove != null && marketMove >= 0;

 return <section id="market" className="panel market-panel"><div className="feedbar"><div className="feeds">{['Binance','MT5'].map(name=><button key={name} aria-pressed={source===name} onClick={()=>{if(name==='MT5'&&!frames.includes(interval))setIntervalValue('15m');setSource(name)}}><Activity size={16}/>{name}</button>)}</div><div className="frames">{(mt?frames:intervals).map(t=><button key={t} aria-pressed={interval===t} onClick={()=>setIntervalValue(t)}>{t}</button>)}</div></div><div className="panel-heading"><div><div className="panel-kicker">{mt?'MT5 · BID':'BINANCE SPOT'} <span className="separator">/</span> UTC</div><h2>{mt?'XAUUSDm':symbol.replace('USDT', ' / USDT')} <span className="market-price">{last ? money(last.close, precision) : '—'}</span>{marketMove != null && <span title="เปลี่ยนแปลงจากราคาเปิดแท่งแรกในชุดข้อมูล" className={`market-change ${up ? 'positive' : 'negative'}`}>{up ? <ArrowUpRight size={15}/> : <ArrowDownRight size={15}/>} {percent(marketMove)}</span>}</h2></div>{!mt && <div className="chart-controls"><select value={symbol} onChange={e => setSymbol(e.target.value)} aria-label="คู่เหรียญ Binance">{symbols.map(s => <option key={s}>{s}</option>)}</select></div>}</div>{last && <div className="ohlc">{[["Open",last.open],["High",last.high],["Low",last.low],["Close",last.close]].map(([key,v])=><span key={key}>{key} <b className={last.close>=last.open?"positive":"negative"}>{money(v,precision)}</b></span>)}</div>}<div className="chart-wrap">{market.candles.length ? <CandleChart precision={precision} key={symbol+interval} data={market.candles}/> : <div className="chart-placeholder">{market.error || 'กำลังโหลดกราฟ '+source+'…'}</div>}</div><div className="chart-footer"><span className={`connection ${market.status === 'live' ? 'live' : ''}`}>{market.status === 'live' ? <Wifi size={15}/> : <WifiOff size={15}/>} {mt ? ({live:'MT5 · Bid',stale:'ข้อมูลล่าสุดเกิน 30 วินาที',offline:'MT5 offline',connecting:'กำลังเชื่อมต่อ'})[market.status] : market.status === 'live' ? 'WebSocket connected' : market.status === 'reconnecting' ? 'กำลังเชื่อมต่อใหม่' : 'กำลังเชื่อมต่อ'}</span><span>{market.error || `${market.candles.length} แท่ง · ${mt?"MT5":"Binance Spot"}`}</span></div></section>
}
