import * as THREE from 'three';

/** The game cannot run without 3D, so a browser that refuses it gets an explanation instead of dead buttons. */
export function createRenderer(options: THREE.WebGLRendererParameters): THREE.WebGLRenderer {
  try {
    return new THREE.WebGLRenderer(options);
  } catch (error) {
    showWebglNotice();
    throw error;
  }
}

/** Where the 3D setting lives differs by browser. Edge and Opera also call themselves Chrome, so they come first. */
export function graphicsHelp(userAgent: string): string {
  if (/iPhone|iPad|Android/i.test(userAgent)) return 'อัปเดตเบราว์เซอร์และระบบของเครื่องเป็นรุ่นล่าสุด';
  if (/Edg\//.test(userAgent)) return 'เปิด edge://settings/system แล้วเปิด “Use graphics acceleration when available”';
  if (/Firefox\//.test(userAgent)) return 'เปิด about:preferences ที่หัวข้อ Performance แล้วเปิด “Use hardware acceleration when available”';
  if (/OPR\//.test(userAgent)) return 'เปิดการตั้งค่าของเบราว์เซอร์ แล้วเปิด hardware acceleration';
  if (/Chrome\//.test(userAgent)) return 'เปิด chrome://settings/system แล้วเปิด “Use graphics acceleration when available”';
  return 'อัปเดตเบราว์เซอร์เป็นรุ่นล่าสุด';
}

function showWebglNotice() {
  if (document.getElementById('webgl-notice')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'webgl-notice';
  dialog.setAttribute('aria-labelledby', 'webgl-notice-title');
  dialog.innerHTML = `
    <h2 id="webgl-notice-title">เปิดภาพ 3D ไม่ได้</h2>
    <p>เบราว์เซอร์นี้ปิดหรือไม่รองรับกราฟิก 3D (WebGL) เกมจึงเริ่มไม่ได้ ลองทำตามนี้</p>
    <ol>
      <li>ปิดเบราว์เซอร์ให้สนิททุกหน้าต่าง แล้วเปิดเกมใหม่</li>
      <li class="webgl-help"></li>
      <li>ถ้ายังไม่ได้ ลองเบราว์เซอร์อื่น หรือปิดแล้วเปิดเครื่องใหม่</li>
    </ol>
    <button type="button">ลองใหม่</button>`;
  dialog.querySelector('.webgl-help')!.textContent = graphicsHelp(navigator.userAgent);
  dialog.querySelector('button')!.addEventListener('click', () => location.reload());
  // Nothing behind the notice works, so Escape should not uncover it.
  dialog.addEventListener('cancel', event => event.preventDefault());
  document.body.append(dialog);
  dialog.showModal();
}
