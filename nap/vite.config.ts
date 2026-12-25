import { defineConfig } from 'vite';

// 동물 낮잠. 다른 게임 폴더와 겹치지 않는 번호를 쓴다: http://localhost:5230/nap/
// 다 만든 것(build)은 놀게더 서버가 바로 내보내는 ../public/nap 에 들어간다.
export default defineConfig({
  base: '/nap/',
  server: { port: 5230, strictPort: true },
  worker: { format: 'es' },
  build: { outDir: '../public/nap', emptyOutDir: true, chunkSizeWarningLimit: 900 },
});
