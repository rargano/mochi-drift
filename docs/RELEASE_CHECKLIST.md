# Mochi Drift — ขั้น 8.2 Accessibility และ Release Checklist

อัปเดตล่าสุด: 22 กันยายน 2026

## ผ่านแล้วบนเครื่องพัฒนา

- [x] Production build ของ shared, client และ server ผ่าน
- [x] แยก bundle เกม, network และ Three.js โดยทุก chunk ต่ำกว่า 500 kB
- [x] หน้าเว็บระบุภาษาไทยและมี title/description
- [x] ทุก input หลักมี label และปุ่มระบุ `type` ชัดเจน
- [x] ใช้คีย์บอร์ดเลือกโหมด ตัวละคร สนาม ห้องออนไลน์ และเมนูผลแข่งได้
- [x] มีลิงก์ข้ามไปเมนูเริ่มเกม และ focus indicator สำหรับปุ่ม ลิงก์ input และ select
- [x] ฉากเปิดรองรับ `prefers-reduced-motion` และมีปุ่มข้าม
- [x] สถานะรอบ ก้อนหิน ข้อความแจ้งเตือน และ countdown ใช้ live region ตามความเหมาะสม
- [x] พลังบูสต์เปิดเผยค่า 0–100 ผ่าน `role="progressbar"`
- [x] Canvas สนามและมินิแมปมีชื่อและ fallback text
- [x] ปุ่มเสียงใช้ `aria-pressed` และแผงควบคุมใช้ `aria-expanded`
- [x] Server มี `/health` และตอบชื่อเกม/เวอร์ชัน
- [x] มี production Docker image แบบ origin เดียวและ graceful shutdown
- [x] มีหน้า Privacy/Credits และลิงก์จากหน้าแรก
- [x] มีขั้นตอน staging, health verification และ rollback
- [x] Typecheck, build และ tests 56 ข้อผ่าน

## ก่อนขึ้นระบบทดสอบจริง

- [x] เลือก Render Web Service + Docker สำหรับ staging และเพิ่ม Blueprint
- [ ] ตั้ง `NODE_ENV=production`
- [ ] ตั้ง `ADMIN_PASSWORD` ใหม่ และตั้ง `ADMIN_USER` หากไม่ใช้ชื่อเริ่มต้น
- [ ] ตั้ง `CLIENT_ORIGIN` เป็น HTTPS origin ที่อนุญาต คั่นหลายค่าได้ด้วย comma
- [ ] เลือกอย่างใดอย่างหนึ่ง: proxy `/api` และ `/socket.io` ไป server หรือกำหนด `VITE_SERVER_URL` เป็น WSS/HTTPS server
- [ ] เปิด HTTPS/WSS และตรวจ secure admin cookie
- [ ] ตรวจ `/health` จากภายนอกและตั้ง health monitor
- [ ] ทดลองห้องออนไลน์จากสองอุปกรณ์และอย่างน้อยสองเครือข่าย
- [ ] ตรวจ reconnect, rematch, ก้อนหิน, timeout และ server restart บนระบบทดสอบ
- [ ] ทดสอบ keyboard-only และ screen reader จริงอย่างน้อยหนึ่งชุด
- [ ] วัด FPS/หน่วยความจำบนอุปกรณ์เป้าหมายจริง
- [x] เพิ่ม privacy/credits สำหรับข้อมูลและ asset ของรุ่นต้นแบบ
- [ ] บันทึก URL, version, วันที่ปล่อย และวิธีย้อนเวอร์ชัน

## Known issues ก่อน release

- ห้องและแมตช์อยู่ในหน่วยความจำ จึงหายเมื่อ server restart
- server ตรวจความสมเหตุสมผลของตำแหน่ง แต่ยังไม่ได้จำลองฟิสิกส์แบบ authoritative
- คะแนนและรายงานผู้ดูแลเก็บในเบราว์เซอร์ของแต่ละเครื่อง ไม่ใช่ฐานข้อมูลส่วนกลาง
- ยังไม่ได้ยืนยันการใช้งานด้วย screen reader และอุปกรณ์จริงสองเครื่อง
- การควบคุมการแข่งขันออกแบบสำหรับคีย์บอร์ด ยังไม่มีปุ่มขับแบบสัมผัสสำหรับมือถือ

ขั้น 8.4A ผ่านระดับโค้ดและ Blueprint แล้ว การเผยแพร่จริงยังรอเชื่อม Git repository กับ Render เพื่อรับ URL และตรวจอุปกรณ์จริง
