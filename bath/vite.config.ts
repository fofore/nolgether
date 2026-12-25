import { defineConfig } from 'vite';

// 동물 목욕탕. 다른 게임 폴더와 겹치지 않는 번호를 쓴다: http://localhost:5230/bath/
// 다 만든 것(build)은 놀게더 서버가 바로 내보내는 ../public/bath 에 들어간다.
export default defineConfig({
  base: '/bath/',
  server: { port: 5230, strictPort: true },
  build: { outDir: '../public/bath', emptyOutDir: true },
});
