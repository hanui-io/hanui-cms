import { describe, expect, it } from 'vitest';
import type { SiteImage } from '@hanui-cms/api';
import { indexSiteImages, linkSiteImages, planImageReplace, readPicked } from './siteUpload';

const file = (path: string, text = '') => ({ path, file: new File([text], path.split('/').pop()!) });
const image = (id: string, name: string, label: string): SiteImage => ({ id, name, size: 1, mimeType: 'image/png', url: `/files/${id}`, usedBy: [{ kind: 'page', id: 1, label }] });

describe('파일 올리기 — 이미지', () => {
  it('사이트에 같은 이름이 있는 이미지는 바꾸기, 없는 이미지는 새로(HTML·CSS가 쓰면 올라감)', () => {
    const site = indexSiteImages([image('a1', 'intro01.png', '센터소개'), image('a2', 'site/images/intro01.png', '연혁'), image('b', 'logo.png', '로고')]);
    const plan = planImageReplace([file('site/images/s1/intro01.png'), file('site/images/new.png'), file('site/other/intro01.png')], site);
    expect(plan.replace).toHaveLength(1);
    expect(plan.replace[0]!.targets.map((t) => t.id)).toEqual(['a1', 'a2']);
    expect(plan.fresh.map((f) => f.file.name)).toEqual(['new.png']);
  });
});

describe('파일 올리기 — 고르기', () => {
  it('HTML 없이 이미지·CSS만 골라도 읽는다', async () => {
    const set = await readPicked([file('site/css/contents.css', '.a{}'), file('site/images/a.png')]);
    expect(set.rows).toEqual([]);
    expect(set.css.map((c) => c.path)).toEqual(['site/css/contents.css']);
    expect(set.images.map((i) => i.path)).toEqual(['site/images/a.png']);
  });
});

describe('파일 올리기 — HTML만 다시 올릴 때 이미지', () => {
  it('올리지 않은 이미지 주소는 사이트에 있는 같은 이름 이미지 주소로 바꾼다 (업로드 주소·외부 주소·없는 이름은 그대로)', () => {
    const site = indexSiteImages([image('s1', 'img-sample.gif', '고객앱이용안내')]);
    const html =
      '<img src="./images/s2/img-sample.gif" alt="a"><img src="images/s2/IMG-SAMPLE.gif" alt="b"><img src="/files/up-1" alt="c"><img src="https://x.kr/img-sample.gif" alt="d"><img src="./images/none.gif" alt="e">';
    const { html: out, places } = linkSiteImages(html, site);
    const srcs = [...new DOMParser().parseFromString(out, 'text/html').querySelectorAll('img')].map((i) => i.getAttribute('src'));
    expect(srcs).toEqual(['/files/s1', '/files/s1', '/files/up-1', 'https://x.kr/img-sample.gif', './images/none.gif']);
    expect(places).toBe(2);
  });
});
