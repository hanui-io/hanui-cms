import { describe, expect, it } from 'vitest';
import { ApiError } from '@hanui-cms/api';
import { externalImageSources, importExternalImages } from './imageImport';

const html =
  '<p>소개</p><img src="https://www.seoul.go.kr/a.png" alt="가"><img src="/files/up-1" alt="나"><img src="https://www.seoul.go.kr/a.png" alt="다"><img src="https://other.example/b.jpg" alt="라">';

describe('외부 이미지 가져오기', () => {
  it('업로드 파일이 아닌 외부 주소만 중복 없이 모은다', () => {
    expect(externalImageSources(html)).toEqual(['https://www.seoul.go.kr/a.png', 'https://other.example/b.jpg']);
  });

  it('가져온 주소로 바꾸고(같은 주소는 모두), 실패는 이유와 함께 남기며 대체텍스트는 그대로 둔다', async () => {
    const progress: string[] = [];
    const result = await importExternalImages(
      html,
      (done, total) => progress.push(`${done}/${total}`),
      async (url) => {
        if (url.includes('other.example')) throw new ApiError(400, '허용하지 않은 도메인(other.example)입니다.');
        return { url: '/files/im-1' };
      }
    );
    expect(progress).toEqual(['0/2', '1/2', '2/2']);
    expect(result.imported).toBe(1);
    expect(result.failed).toEqual([{ src: 'https://other.example/b.jpg', message: '허용하지 않은 도메인(other.example)입니다.' }]);
    expect(result.html.match(/\/files\/im-1/g)).toHaveLength(2);
    expect(result.html).toContain('alt="다"');
    expect(result.html).toContain('https://other.example/b.jpg');
  });

  it('하나도 못 가져오면 본문을 바꾸지 않는다', async () => {
    const result = await importExternalImages(html, () => {}, async () => {
      throw new Error('network');
    });
    expect(result.html).toBe(html);
    expect(result.failed.map((f) => f.message)).toEqual(['가져오지 못했습니다.', '가져오지 못했습니다.']);
  });
});
