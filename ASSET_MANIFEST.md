# Mochi Drift — Asset Manifest

| Asset | ที่มา | วิธีใช้ | สิทธิ์/หมายเหตุ |
| --- | --- | --- | --- |
| `apps/client/public/mochi-drift-concept.png` | สร้างสำหรับโครงการ Mochi Drift ในขั้น kickoff | ภาพหน้าแรกและฉากเปิด | ใช้ภายในโครงการนี้ |
| โมเดลรถ ตัวละคร และฉาก | สร้างด้วย Three.js geometry ใน source ของโครงการ | เกม 3D และภาพเลือกตัวละคร | source ของโครงการ ไม่มี asset ภายนอก |
| เอฟเฟกต์เสียงและดนตรี | สังเคราะห์ด้วย Web Audio API ใน `game-audio.ts` | เครื่องยนต์ ชน บูสต์ เริ่มและจบ | ไม่มีไฟล์เสียงภายนอก |
| Itim / Noto Sans Thai | Google Fonts ผ่าน CSS import | ตัวอักษร UI | ฟอนต์โอเพนซอร์สจาก Google Fonts; ก่อน deploy จริงควร self-host และแนบไฟล์ license |

ยังไม่มีไฟล์ GLB หรือ texture จากบุคคลภายนอก รุ่นนี้ใช้ procedural geometry เป็นหลัก หากเพิ่ม asset ภายนอก ต้องเพิ่มชื่อผู้สร้าง URL ใบอนุญาต และหลักฐานการดาวน์โหลดในตารางนี้ก่อนเผยแพร่
