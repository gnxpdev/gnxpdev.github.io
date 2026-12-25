/* Permanent Study Hub bookmarklet entry point. The bookmarklet pins this loader. */
(() => {
  'use strict';
  if (location.protocol !== 'https:' || location.hostname !== 'i-learning.kku.ac.th') {
    alert('เปิดหน้า i-learning หลังล็อกอิน SSO ก่อน');
    return;
  }
  if (document.getElementById('studyhub-batch-root') || window.__studyHubBatchLoading) return;
  window.__studyHubBatchLoading = true;
  const ORIGIN = 'https://gnxpdev.github.io';
  const fallback = Object.freeze({version:4, integrity:'sha384-Cx7JqEYpw/w1AiPBVlR/yauQJGUXHSBwEgbjYOES/FQ279n0tkn0R2IhCejCpBxe'});
  const valid = value => value && Number.isInteger(value.version) && value.version >= 4 && value.version <= 100000 && /^sha384-[A-Za-z0-9+/]{64}$/.test(value.integrity);
  async function latest(){
    const controller = new AbortController(), timer = setTimeout(()=>controller.abort(),8000);
    try {
      const res = await fetch(`${ORIGIN}/studyhub/batch-manifest.json?t=${Date.now()}`, {mode:'cors',credentials:'omit',cache:'no-store',signal:controller.signal});
      if (!res.ok) throw Error('Manifest unavailable');
      const release = await res.json();
      if (!valid(release)) throw Error('Invalid release manifest');
      return release;
    } finally { clearTimeout(timer); }
  }
  function load(release){
    return new Promise((resolve,reject)=>{
      const script = document.createElement('script');
      const timeout = setTimeout(()=>{script.remove();reject(Error('Timeout'))},20000);
      script.src = `${ORIGIN}/studyhub/moodle-batch-v${release.version}.js`;
      script.integrity = release.integrity;
      script.crossOrigin = 'anonymous';
      script.onload = () => {clearTimeout(timeout);resolve()};
      script.onerror = () => {clearTimeout(timeout);script.remove();reject(Error('Script load failed'))};
      document.head.appendChild(script);
    });
  }
  (async()=>{
    let release = fallback;
    try { release = await latest(); } catch {}
    try { await load(release); }
    catch(error){
      if (release.version !== fallback.version || release.integrity !== fallback.integrity) await load(fallback);
      else throw error;
    }
  })().catch(()=>alert('โหลด Study Hub ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง')).finally(()=>{window.__studyHubBatchLoading=false});
})();
