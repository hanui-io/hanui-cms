// css-tree 하위 경로(파서·생성기·도구)만 불러와 관리자 번들에 문법 데이터(lexer)를 넣지 않는다. 타입은 본 패키지 것을 쓴다.
declare module 'css-tree/parser' {
  import type { parse } from 'css-tree';
  const parser: typeof parse;
  export default parser;
}
declare module 'css-tree/generator' {
  import type { generate } from 'css-tree';
  const generator: typeof generate;
  export default generator;
}
declare module 'css-tree/utils' {
  export { ident, List } from 'css-tree';
}
