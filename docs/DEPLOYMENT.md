# Mochi Drift — วิธีนำขึ้น Staging และย้อนเวอร์ชัน

อัปเดตล่าสุด: 22 กันยายน 2026

## รูปแบบที่เตรียมไว้

Production ใช้ container เดียว: Node.js เสิร์ฟหน้าเกม ไฟล์ static, `/api`, `/health` และ Socket.IO จาก origin เดียวกัน จึงไม่ต้องแยก client/server หรือกำหนด `VITE_SERVER_URL` สำหรับรูปแบบนี้

ไฟล์สำคัญ:

- `Dockerfile` สร้าง shared/client/server และใช้ runtime image ที่ไม่มี dev dependencies
- `compose.yaml` สำหรับทดสอบ container หรือใช้เป็นตัวอย่างค่าบริการ
- `deploy.env.example` แสดงตัวแปรที่ต้องตั้งโดยไม่เก็บรหัสจริง
- `.dockerignore` ตัด node_modules, build ชั่วคราว, log และไฟล์ secret ออกจาก build context
- `render.yaml` สร้าง Render Web Service แบบ Docker พร้อม `/health` และช่วง graceful shutdown

## Staging ที่เลือก: Render

เลือก Render Web Service สำหรับ staging รุ่นแรก เพราะรับ WebSocket จากอินเทอร์เน็ต มี managed TLS, Docker runtime, HTTP health check และ rollback โดยใช้ `render.yaml` ใน repository ได้ รุ่น staging ตั้ง `plan: free` เพื่อยังไม่ผูกค่าใช้จ่าย แต่บริการจะพักเมื่อไม่มี HTTP request หรือ WebSocket message 15 นาทีและใช้เวลาประมาณหนึ่งนาทีในการตื่น จึงไม่เหมาะกับงาน production ที่ต้องเข้าได้ทันที

Render ใส่ `RENDER_EXTERNAL_URL` ให้อัตโนมัติ เซิร์ฟเวอร์ใช้ค่านี้เป็น origin ที่อนุญาตหากไม่ได้ตั้ง `CLIENT_ORIGIN` เมื่อเพิ่ม custom domain ให้กำหนด `CLIENT_ORIGIN` เป็น HTTPS origin ใหม่ใน Dashboard

### ตัวเลือกฟรีที่พิจารณา

| ผู้ให้บริการ | เหมาะกับโปรเจกต์นี้ | ข้อจำกัดฟรีที่ต้องรู้ |
| --- | --- | --- |
| **Render Free — แนะนำ** | Blueprint, Docker, WebSocket, managed TLS, health check และ rollback ตรงกับไฟล์ที่เตรียมไว้ | พักหลังไม่มี HTTP/WebSocket traffic 15 นาที ตื่นประมาณหนึ่งนาที และบริการฟรีไม่ควรใช้เป็น production |
| **Koyeb Free — ตัวสำรอง** | Docker/Web Service, 512 MB RAM, 0.1 vCPU และพื้นที่ 2 GB | หนึ่ง free instance ต่อองค์กร, พักหลังไม่มี traffic 1 ชั่วโมง และ free region อยู่ Frankfurt/Washington D.C. |
| **Fly.io — ไม่เลือกสำหรับฟรี** | รองรับ container และ WebSocket ได้ | ไม่มี free tier ระยะยาว มีเพียง free trial จำกัด จึงไม่ตรงเงื่อนไขโฮสต์ฟรี |

ข้อมูลอ้างอิง: [Render Free](https://render.com/docs/free), [Render WebSocket](https://render.com/docs/websocket), [Koyeb Instances](https://www.koyeb.com/docs/reference/instances), [Koyeb Scale-to-Zero](https://www.koyeb.com/docs/run-and-scale/scale-to-zero), [Fly.io Free Trial](https://fly.io/docs/about/free-trial/)

## ตัวแปรที่ต้องตั้ง

| ตัวแปร | ตัวอย่าง | ความหมาย |
| --- | --- | --- |
| `PORT` | `3001` | พอร์ตภายใน container |
| `CLIENT_ORIGIN` | `https://game.example.com` | origin สาธารณะที่อนุญาตให้เรียก API/WebSocket |
| `ADMIN_USER` | `adminx` | ชื่อผู้ดูแล เปลี่ยนได้ |
| `ADMIN_PASSWORD` | รหัสสุ่มยาว | ต้องตั้งใน production และห้าม commit |
| `STUN_URLS` | `stun:stun.l.google.com:19302` | ไม่บังคับ ใช้หาเส้นทางเสียงตรงระหว่างผู้เล่น |
| `TURN_URLS`, `TURN_USERNAME`, `TURN_PASSWORD` | `turn:host:3478` | ไม่บังคับ ตัวส่งต่อเสียงสำหรับเครือข่ายที่ต่อตรงไม่ได้ ผู้เล่นในห้องจะเห็นค่านี้ จึงใช้รหัสเฉพาะงานนี้ |

บริการ hosting ต้องรองรับ WebSocket และส่ง `SIGTERM` ตอน deploy/scale เพื่อให้ server ปิด connection อย่างเป็นระเบียบ ห้องอยู่ใน memory จึงไม่ควรเปิดหลาย instance จนกว่าจะเพิ่ม shared room store

## ทดสอบ image ในเครื่อง

1. คัดลอก `deploy.env.example` เป็นไฟล์ `.env` และเปลี่ยนรหัสผ่าน
2. สำหรับการเปิดผ่าน HTTP ในเครื่อง ตั้ง `CLIENT_ORIGIN=http://localhost:3001`
3. รัน `docker compose up --build`
4. เปิด `http://localhost:3001/` และตรวจ `http://localhost:3001/health`

คุกกี้ผู้ดูแลใน production มีสถานะ Secure จึงต้องทดสอบหน้า Admin ผ่าน HTTPS บน staging ไม่ควรลดความปลอดภัยของคุกกี้เพื่อให้ทำงานบน HTTP

## ตรวจรับ Staging

1. `/health` ตอบ `ok: true` และเวอร์ชันตรง release
2. หน้าแรก ภาพ concept หน้า Privacy และ Credits โหลดครบ
3. เปิด DevTools แล้วไม่พบ asset 404 หรือ mixed content
4. สร้างห้องจากอุปกรณ์ A และกรอกรหัสจากอุปกรณ์ B
5. แข่งครบ 3 รอบ ดูผล รีแมตช์ เก็บ/ปาก้อนหิน และ reconnect ภายใน 20 วินาที
6. เปิดไมค์คุยกันจากสองเครื่องที่อยู่คนละเครือข่าย ทั้งใน Lobby และระหว่างแข่ง
7. ล็อกอิน/ออกจากรายงานผู้ดูแลผ่าน HTTPS
8. ทดสอบคีย์บอร์ด ลดการเคลื่อนไหว และ screen reader
9. ตรวจ FPS/หน่วยความจำบนอุปกรณ์เป้าหมาย

## สร้าง Render Staging

1. นำโฟลเดอร์นี้ขึ้น Git repository โดยไม่รวม `.env` หรือรหัสผ่าน
2. ใน Render เลือก **New → Blueprint** แล้วเชื่อม repository
3. Render อ่าน `render.yaml`; ตอนสร้างครั้งแรกให้กรอก `ADMIN_PASSWORD` ที่ระบบถาม
4. รอ `/health` ผ่าน แล้วเปิด URL `https://...onrender.com`
5. ตรวจรายการ Staging ด้านบน โดยคงจำนวน instance ไว้หนึ่งตัว เพราะห้องอยู่ใน memory

หากใช้ Free plan ให้เปิดหน้าเกมรอระบบตื่นก่อนส่งรหัสห้องให้เพื่อน การขยับรถและข้อความ WebSocket ระหว่างแข่งช่วยให้บริการยัง active แต่ platform อาจ restart ได้ จึงยังต้องรองรับการยกเลิกห้องอย่างชัดเจนตาม known issue

## Release และ rollback

1. ตั้ง tag image แบบเปลี่ยนไม่ได้ เช่น `mochi-drift:0.1.0`
2. เก็บ image รุ่นก่อนหน้าไว้อย่างน้อยหนึ่งรุ่น
3. deploy tag ใหม่แล้วตรวจ `/health` ก่อนเปิด traffic
4. หาก health, หน้าเกม หรือ WebSocket ไม่ผ่าน ให้ชี้บริการกลับ tag ก่อนหน้า
5. เนื่องจากห้องไม่ persist การ restart/rollback จะยกเลิกห้องที่กำลังเล่น ต้องแจ้งช่วงปรับปรุงก่อน deploy

ยังไม่ได้เลือกผู้ให้บริการหรือสร้าง URL สาธารณะ เอกสารนี้จึงเป็นขั้นตอนที่พร้อมนำไปใช้กับ platform ที่รองรับ container และ WebSocket

## Netlify (หน้าเกมอย่างเดียว)

`npm run build:netlify` สร้าง `apps/client/dist-netlify` แล้วลากโฟลเดอร์นี้ไปวางที่ https://app.netlify.com/drop ชุดนี้ซ่อนปุ่มห้องออนไลน์และสถิติผู้ดูแล เพราะ Netlify ไม่มีเซิร์ฟเวอร์เกมให้เชื่อมต่อ โหมดฝึก แข่ง NPC และทัวร์นาเมนต์ใช้ได้ครบ
