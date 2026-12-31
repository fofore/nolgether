import { defineConfig, loadEnv } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// 풍선 배구. 다른 게임 폴더와 겹치지 않는 번호를 쓴다.
// - PC 확인용: http://localhost:5250/balloon/ (vite)
// - 퀘스트용: https://<이 컴퓨터 주소>:5293/balloon/ (vite --mode quest). 혼합현실은 https 주소에서만 켜지므로 임시 인증서를 쓴다.
// 다 만든 것(build)은 놀게더 서버가 바로 내보내는 ../public/balloon 에 들어간다.
export default defineConfig(({ mode }) => {
  const quest = mode === 'quest';
  // 화면의 말(/lang.js)과 홈은 놀게더 서버가 맡는다 (놀게더 폴더에서 npm start). 안 켜 두어도 한국어로 된다. 다른 번호로 켰으면 SITE로 알려 준다
  const site = loadEnv(mode, '.', 'SITE').SITE ?? 'http://localhost:3000';
  return {
    base: '/balloon/',
    plugins: quest ? [basicSsl()] : [],
    // ../shared는 이 폴더 밖이라 스스로는 three를 못 찾는다: 이 놀이의 것을 쓰게 한다
    resolve: { dedupe: ['three'] },
    server: {
      port: quest ? 5293 : 5250,
      strictPort: true,
      host: quest,
      // 퀘스트에서는 코드가 바뀌어도 저절로 새로 열리지 않는다 (놀다가 끊기지 않게)
      hmr: quest ? false : undefined,
      fs: { allow: ['.', '../shared'] },
      // 풍선 배구 말고는 모두 놀게더 서버로
      proxy: { '^/(?!balloon/)': { target: site, ws: true } },
    },
    build: { outDir: '../public/balloon', emptyOutDir: true, chunkSizeWarningLimit: 900 },
  };
});
