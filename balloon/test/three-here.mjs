// ../shared의 코드가 부르는 three를 이 놀이의 것으로. shared에는 node_modules가 없어서 node는 스스로 못 찾는다.
import { registerHooks } from 'node:module';

registerHooks({
  resolve: (name, context, next) => next(name, name === 'three' ? { ...context, parentURL: import.meta.url } : context),
});
