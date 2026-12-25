# Shadow Trade Console

UI ใหม่ที่แยกจากแดชบอร์ดเดิม `http://127.0.0.1:8787/` อ่านข้อมูล MT5 Shadow Trade ผ่าน API เดิมแบบ read-only และแสดงกราฟแท่งเทียน Binance Spot ด้วย `lightweight-charts` ตามแนวทางของโปรเจกต์ตัวอย่าง `E:\D\re-learn\bot_trade`.

## เริ่มใช้งาน

```powershell
cd O:\fusion_dashboard\shadow_ui
npm install
npm run dev
```

เปิด `http://127.0.0.1:8790/` โดยให้แดชบอร์ดเดิมที่พอร์ต `8787` ทำงานอยู่ Vite proxy ส่งเฉพาะคำขอ `/api` ไปยังแดชบอร์ดเดิม และส่ง `/binance-api` ไปยัง Binance public market data API. กราฟ realtime ต่อ WebSocket ไป Binance Spot จากเบราว์เซอร์โดยตรง ไม่มี API key และไม่มีฟังก์ชันส่งคำสั่งซื้อขาย

ถ้า Binance ถูกจำกัดจากเครือข่าย กราฟจะแสดงสถานะการเชื่อมต่อและลองต่อ WebSocket ใหม่อัตโนมัติ ส่วนข้อมูล MT5 ยังทำงานแยกกันได้
