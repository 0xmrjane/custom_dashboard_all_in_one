# FusionDesk — Unified MT5 Shadow Trade V2 Dashboard

รวมแดชบอร์ด **MT5 Shadow Trade V2** (เดิม `http://127.0.0.1:8787/`) และ **FusionDesk Console** (เดิม `http://127.0.0.1:8790/`) เข้าเป็นโปรเจกต์เดียวกันภายใต้ UI แบบ Exchange Dark Mode และเสิร์ฟตรงจากพอร์ต `8787` ได้ทันที

## ฟีเจอร์ที่รวมไว้ครบ 100%
- **Market Chart**: Binance Spot (WebSocket + `/binance-api` proxy) และ MT5 `XAUUSDm` (`/mt5-bars`) ด้วย `lightweight-charts`
- **System Health**: MT5 Terminal, Tick Collector, Shadow Session, Server Time, Attached Charts, Data Footprint
- **Leaderboard & Bot Status**: ค้นหา/กรองกลยุทธ์, Open positions, PF, Max DD, Net PnL, Return %, MFE/MAE, Costs, Latency, Session Guard, Intents/Trades
- **Equity Curve**: กราฟ Equity Curve ด้วย `lightweight-charts` พร้อม High/Low และ Max DD
- **MT5 Live Account Monitor (Read-Only)**: Balance, Equity, Floating PnL, Margin, Snapshots, `Sync Now`, `Auto-Sync ON/OFF`, Virtual SL
- **Shadow Open Positions & Recent Closed Trades**: แสดงเวลาถือไม้ (Hold time), MFE/MAE, Exit Reason, Latency
- **Backtest vs Live Shadow Parity**: เทียบผล Backtest กับ Shadow จริง
- **Signal Intelligence & Granular Ranking**: จัดอันดับ Tier S/A/B/C/D, Tick OFI/Vel, Meta-Exec `READY (S)`, `Recompute Score`
- **Fresh Round / All-Time & Reset Round**: ใช้ `<dialog>` ยืนยันก่อนเริ่มรอบใหม่ โดยไม่ลบประวัติในฐานข้อมูล

## การใช้งาน

### Production Build (เสิร์ฟผ่านพอร์ต `8787`)
```powershell
cd E:\Projects\fusion_dashboard\shadow_ui
npm install
npm run build
```
เมื่อ build เสร็จแล้ว ไฟล์ใน `dist/` จะถูกเสิร์ฟโดยตรงจาก `shadow_trade.cli dashboard` ที่ `http://127.0.0.1:8787/`

### Development Mode (พอร์ต `8790` proxy ไป `8787`)
```powershell
npm run dev
```
เปิด `http://127.0.0.1:8790/` โดยต้องมีเซิร์ฟเวอร์พอร์ต `8787` ทำงานอยู่
