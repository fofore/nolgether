import { defineConfig, loadEnv } from 'vite';

// 동물 퍼즐 깨기. 다른 게임 폴더와 겹치지 않는 번호를 쓴다: http://localhost:5220/puzzle/
// 다 만든 것(build)은 놀게더 서버가 바로 내보내는 ../public/puzzle 에 들어간다.
export default defineConfig(({ mode }) => ({
  base: '/puzzle/',
  // ../shared(세 놀이가 함께 쓰는 판 잡기)는 이 폴더 밖이라 스스로는 three를 못 찾는다: 이 놀이의 것을 쓰게 한다
  resolve: { dedupe: ['three'] },
  server: {
    port: 5220,
    strictPort: true,
    fs: { allow: ['.', '../shared'] },
    // 동물 퍼즐 깨기 말고는 모두 놀게더 서버로: 친구와 대결은 그쪽도 함께 켜 둔다 (알까기와 같다). 다른 번호로 켰으면 SITE로 알려 준다
    proxy: { '^/(?!puzzle/)': { target: loadEnv(mode, '.', 'SITE').SITE ?? 'http://localhost:3000', ws: true } },
  },
  build: {
    outDir: '../public/puzzle',
    emptyOutDir: true,
    // dragon.html = 입체 용 견본 (게임과 따로)
    rollupOptions: { input: ['index.html', 'dragon.html'] },
  },
}));
