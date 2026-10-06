import { describe, expect, it } from 'vitest';
import { listBodyImages, matchFiles, replaceSources, setImageAlt, type PickedFile } from './bodyImages';

const pick = (path: string): PickedFile => ({ file: new File(['x'], path.split('/').pop()!), path });

describe('본문 이미지 — 목록·교체·대체텍스트', () => {
  const html = '<p><img src="images/a.png" alt="가"><img src="http://localhost:4010/files/up-1" alt="나"><img src="images/a.png" alt=""></p>';

  it('순서·주소·대체텍스트·업로드 파일 id를 읽는다', () => {
    expect(listBodyImages(html)).toEqual([
      { index: 0, src: 'images/a.png', alt: '가', fileId: null },
      { index: 1, src: 'http://localhost:4010/files/up-1', alt: '나', fileId: 'up-1' },
      { index: 2, src: 'images/a.png', alt: '', fileId: null },
    ]);
  });

  it('같은 주소는 모두 바꾸고, 대체텍스트는 그 자리만 바꾼다', () => {
    const replaced = replaceSources(html, new Map([['images/a.png', '/files/up-9']]));
    expect(replaced.match(/\/files\/up-9/g)).toHaveLength(2);
    const alt = setImageAlt(html, 2, '조직도');
    expect(listBodyImages(alt).map((i) => i.alt)).toEqual(['가', '나', '조직도']);
  });
});

describe('폴더째 올리기 — 파일 이름으로 짝 맞추기', () => {
  it('상대·루트·전체 주소 모두 파일 이름으로 맞추고, 짝 없는 파일은 따로 알린다', () => {
    const images = listBodyImages(
      '<img src="images/intro01.png" alt=""><img src="/resources/img/sub/intro02.PNG" alt=""><img src="https://www.seoul.go.kr/res/%EB%A1%9C%EA%B3%A0.png?v=2" alt=""><img src="images/intro01.png" alt="">'
    );
    const plan = matchFiles(images, [pick('intro01.png'), pick('intro02.png'), pick('로고.png'), pick('extra.png')], new Map());
    expect(plan.matches.map((m) => [m.picked.path, m.places, m.kind])).toEqual([
      ['intro01.png', 2, 'link'],
      ['intro02.png', 1, 'link'],
      ['로고.png', 1, 'link'],
    ]);
    expect(plan.unmatched.map((p) => p.path)).toEqual(['extra.png']);
  });

  it('폴더만 다르고 이름이 같으면 폴더 이름으로 가리고, 그래도 겹치면 모호하다고 알린다', () => {
    const images = listBodyImages('<img src="images/sub1/img01.png" alt=""><img src="images/sub2/img01.png" alt="">');
    const byFolder = matchFiles(images, [pick('images/sub1/img01.png'), pick('images/sub2/img01.png')], new Map());
    expect(byFolder.matches.map((m) => [m.picked.path, m.srcs])).toEqual([
      ['images/sub1/img01.png', ['images/sub1/img01.png']],
      ['images/sub2/img01.png', ['images/sub2/img01.png']],
    ]);
    const nameOnly = matchFiles(images, [pick('img01.png')], new Map());
    // 파일 하나가 두 주소에 모두 맞는 것은 같은 그림으로 본다
    expect(nameOnly.matches[0]!.places).toBe(2);
    const twoSameName = matchFiles(listBodyImages('<img src="img01.png" alt="">'), [pick('a/img01.png'), pick('b/img01.png')], new Map());
    expect(twoSameName.ambiguous).toEqual([{ src: 'img01.png', files: ['a/img01.png', 'b/img01.png'] }]);
  });

  it('이름이 같은 파일이 없으면 확장자만 다른 파일과 맞추고 표시한다 (본문 .jpg ↔ 파일 .gif)', () => {
    const images = listBodyImages('<img src="https://www.seoul.go.kr/res/img-year26Color-01.jpg" alt=""><img src="img-year26Color-02.jpg" alt="">');
    const plan = matchFiles(images, [pick('img-year26Color-01.gif'), pick('img-year26Color-02.jpg'), pick('img-year26Color-02.gif')], new Map());
    expect(plan.matches.map((m) => [m.picked.path, m.extDiff])).toEqual([
      ['img-year26Color-01.gif', true],
      ['img-year26Color-02.jpg', false],
    ]);
    expect(plan.unmatched.map((p) => p.path)).toEqual(['img-year26Color-02.gif']);
  });

  it('이미 올린 이미지와 이름이 같으면 교체로 표시한다', () => {
    const images = listBodyImages('<img src="http://localhost:4010/files/up-1" alt="">');
    const plan = matchFiles(images, [pick('intro01.png')], new Map([['up-1', 'intro01.png']]));
    expect(plan.matches[0]).toMatchObject({ kind: 'replace', places: 1 });
  });
});
