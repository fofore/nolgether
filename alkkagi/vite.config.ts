import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// 알까기. 다른 게임 폴더와 겹치지 않는 번호를 쓴다.
// - PC 확인용: http://localhost:5210/alkkagi/ (vite)
// - 퀘스트용: https://<이 컴퓨터 주소>:5253/alkkagi/ (vite --mode quest)
//   혼합현실은 https 주소에서만 켜지므로 퀘스트용만 임시 인증서를 쓴다.
// 다 만든 것(build)은 놀게더 서버가 바로 내보내는 ../public/alkkagi 에 들어간다.
export default defineConfig(({ mode }) => {
  const quest = mode === 'quest';
  return {
    base: '/alkkagi/',
    plugins: quest ? [basicSsl()] : [],
    // 퀘스트에서는 코드가 바뀌어도 저절로 새로 열리지 않는다 (놀다가 끊기지 않게)
    server: { port: quest ? 5253 : 5210, strictPort: true, host: quest, hmr: quest ? false : undefined },
    build: { outDir: '../public/alkkagi', emptyOutDir: true, chunkSizeWarningLimit: 900 },
  };
});
