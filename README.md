# Mochi Drift

โครงการออกแบบเกมแข่งรถ 3D บนเว็บ ภาพน่ารัก ตัวละคร chibi มีฉากเดินมาเจอกัน หมั่นไส้ แล้วท้าแข่ง

**สถานะ:** เกมต้นแบบ 9 สนาม เลือกตัวละคร 5 ตัว ฝึกคนเดียว แข่ง NPC แข่งทัวร์นาเมนต์ 1/3/5 สนาม หรือแข่งออนไลน์สองคนด้วยรหัสห้องพร้อมคุยด้วยเสียง มีฉากท้าแข่ง/รับถ้วย ไอเทมก้อนหิน รายงานสถิติผู้ดูแล และแพ็กเกจ Docker สำหรับ staging ผ่าน tests 136 ข้อ

- [บันทึกการทำงาน](WORKLOG.md): งานล่าสุด วิธีเปิดเกม และขั้นต่อไป
- [Project Bible](PROJECT_BIBLE.md): รายละเอียดหลักและคำสั่งงานสำหรับทำต่อ
- [Implementation Plan](IMPLEMENTATION_PLAN.md): งานแบ่งเป็น 9 ขั้นพร้อมเกณฑ์ผ่าน
- [Project Status](PROJECT_STATUS.md): checklist และสรุปสถานะสำหรับตรวจงาน
- [Project Kickoff](output/mochi-drift-kickoff.pptx): พรีเซนเทชัน
- [Concept art](output/mochi-drift-concept.png): ภาพแนวทางตัวละครและโลก
- [Deployment](docs/DEPLOYMENT.md): ตัวแปร ขั้นตอนตรวจ staging และ rollback
- [Release Checklist](docs/RELEASE_CHECKLIST.md): accessibility, security และ known issues
- [Render Blueprint](render.yaml): ค่า Staging แบบ Docker/WebSocket หนึ่งบริการ

## วิธีเปิดในเครื่อง

แนะนำ Node.js 24 (ใช้ตรวจโครงการนี้) คำสั่ง dev สร้าง shared package ให้ก่อนเปิดเกมโดยอัตโนมัติ

```bash
npm install
npm run dev
```

จากนั้นเปิด `http://localhost:5173` สำหรับเกม และตรวจ server ที่ `http://localhost:3001/health`

คำสั่งตรวจ production build:

```bash
npm run build
```

พิมพ์ชื่อ แล้วเลือกเล่นคนเดียว/NPC/ทัวร์นาเมนต์ หรือกดห้องออนไลน์ สร้างห้องและส่งรหัส 4 ตัวให้เพื่อน เจ้าของห้องเลือกสนาม จากนั้นกดพร้อมทั้งสองคน แข่ง 3 รอบด้วย WASD/ลูกศร, Space ดริฟต์และปล่อยเพื่อบูสต์, R คืนรถ คะแนนออนไลน์แยกจาก Ranking ในเครื่อง บนมือถือเลือกโหมด Mobile เพื่อใช้จอยสติ้กหรือเอียงเครื่อง พร้อมปุ่มสัมผัส

**เลือกอุปกรณ์ก่อนเล่น:** ที่หน้าแรกเลือก **PC** (คีย์บอร์ด) หรือ **Mobile** (เล่นแนวนอน เลี้ยวด้วย **จอยสติ้ก** บนจอหรือ **เอียงเครื่อง** มีคันเร่ง เบรก ดริฟต์ และปุ่มปาหินบนจอ) เกมเลือกให้ตามอุปกรณ์ในครั้งแรก และจำค่าที่เลือกไว้

กด **สถิติ** จากหน้าแรกเพื่อเข้าสู่ระบบผู้ดูแล รายงานแสดงผลในเบราว์เซอร์นี้ครบ 9 สนาม ดู [ขอบเขตข้อมูลและการตั้งค่า](docs/ADMIN_STATS.md) เมื่อใช้งาน production ต้องกำหนด `ADMIN_PASSWORD` ฝั่งเซิร์ฟเวอร์

## ตรวจคุณภาพ

`npm run build` แล้ว `npm test` ตรวจ shared/client/server รวม 136 ข้อ

## Production container

Production image เสิร์ฟหน้าเกม API และ WebSocket จาก Node.js ตัวเดียว ดูค่าที่ต้องตั้งใน `deploy.env.example` และขั้นตอนเต็มใน [Deployment](docs/DEPLOYMENT.md)

```bash
docker compose up --build
```

เปิด `http://localhost:5173/?qa=1` ในโหมด dev แล้วกด **Run 18 races** เพื่อให้ตัวขับทดสอบส่งคำสั่งเร่ง/เลี้ยวผ่านฟิสิกส์จริง 9 สนาม × 2 โหมด ที่ 12 simulation steps ต่อเฟรม โดยไม่ข้าม checkpoint หรือสั่ง finish คะแนนแยกอยู่ใน `mochi-ranking-dev-qa` ไม่ปนสถิติผู้เล่น โหมดนี้ไม่ถูกรวมใน production build และไม่ใช้วัด FPS หรือคุณภาพเสียงแบบ real-time

ชื่อและค่าการออกแบบเป็นข้อเสนอเริ่มต้น ส่วนเป้าหมายประสิทธิภาพต้องทดสอบจริง โฟลเดอร์ `.build` เก็บไฟล์ทำสไลด์และตรวจงาน ไม่ใช่ตัวเกม
