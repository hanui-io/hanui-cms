/**
 * 공개 사이트 화면을 찍어 hanui 문서 사이트의 쇼케이스 갤러리로 보낸다.
 *
 *   pnpm mock & pnpm dev:public          # 4010 + 3300을 먼저 띄운다
 *   node scripts/showcase-shots.mjs      # 기본 출력: ../hanui/apps/docs/public/showcase-screens
 *   SHOTS_OUT=/어디/든 node scripts/showcase-shots.mjs
 *   SHOTS_BASE=http://localhost:8080 ...  # 운영 배치를 찍을 때
 *
 * **왜 모의 화면을 다시 만들지 않고 찍나** — 2026-12-02에 문서 사이트의
 * `/showcase` 13개를 내렸다. React로 만든 모의 화면이었고, 그것이 흉내 내던
 * 것(기관 홈·공지 목록·공지 상세·기관 소개·사이트맵)은 **이 저장소에 Vue로
 * 실재한다.** 모의 화면을 Vue로 다시 만들면 실제 제품과 두 벌이 되어 곧
 * 어긋난다. 그래서 실제 화면을 찍는다 — 제품이 바뀌면 다시 찍으면 된다.
 *
 * 찍은 그림은 hanui 저장소에 커밋된다(문서 사이트가 정적으로 싣는다).
 * 폴더 이름이 `showcase`가 아니라 **`showcase-screens`**인 것은 그쪽의
 * `/showcase/:rest+` 리다이렉트가 정적 파일보다 먼저 걸려 그림까지 가로채기
 * 때문이다 — 2026-12-03에 실제로 그렇게 깨뜨렸다.
 * 화면을 고친 뒤 이 스크립트를 다시 돌리고 그쪽에 커밋한다.
 */
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.SHOTS_BASE ?? 'http://localhost:3300';
const OUT =
  process.env.SHOTS_OUT ??
  resolve(HERE, '../../hanui/apps/docs/public/showcase-screens');

/**
 * 찍을 화면. `slug`가 파일 이름이 되고, 문서 쪽 갤러리가 같은 이름으로 찾는다.
 * 여기를 고치면 `apps/docs/src/app/showcase/page.tsx`의 목록도 같이 고쳐야 한다 —
 * 그쪽 검사가 파일 존재를 확인하므로 빠뜨리면 CI에서 걸린다.
 */
const SHOTS = [
  { slug: 'home', path: '/', title: '기관 홈' },
  { slug: 'board-list', path: '/board/notices', title: '공지사항 목록' },
  { slug: 'board-post', path: '/board/notices/1', title: '공지사항 상세' },
  { slug: 'board-gallery', path: '/board/photos', title: '갤러리형 게시판' },
  { slug: 'page', path: '/about/overview', title: '기관 소개 (CMS 페이지)' },
  { slug: 'sitemap', path: '/sitemap', title: '사이트맵' },
];

/** 1280px — KRDS 분기 중 데스크톱. 1440 이상은 `.inner`(max 1248px) 안이 같다. */
const VIEWPORT = { width: 1280, height: 900 };

/** PNG 헤더(IHDR)에서 실제 픽셀 크기를 읽는다. 추가 의존성을 들이지 않으려고. */
const pngSize = (buf) => ({
  width: buf.readUInt32BE(16),
  height: buf.readUInt32BE(20),
});

const main = async () => {
  const probe = await fetch(BASE).catch(() => null);
  if (!probe?.ok) {
    console.error(`${BASE}가 응답하지 않는다. 먼저 띄운다:`);
    console.error('  pnpm mock & pnpm dev:public');
    process.exit(1);
  }

  if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: VIEWPORT,
    deviceScaleFactor: 2, // 레티나에서 글자가 뭉개지지 않게
  });

  const report = [];
  for (const shot of SHOTS) {
    const url = `${BASE}${shot.path}`;
    const res = await page.goto(url, { waitUntil: 'networkidle' });
    if (!res || res.status() !== 200) {
      console.error(`✗ ${shot.path} → ${res?.status() ?? '응답 없음'}`);
      await browser.close();
      process.exit(1);
    }
    // 폰트가 바뀌는 중에 찍으면 글자 폭이 흔들린다
    await page.evaluate(() => document.fonts.ready);

    const file = resolve(OUT, `${shot.slug}.png`);
    // animations: 'disabled' — 없으면 '이 페이지의 구성'이 왼쪽 메뉴를 덮은 채 찍힌다
    // (공지 상세·CMS 페이지). fullPage 캡처가 찍는 동안 화면 크기를 잠깐 바꾸는데,
    // KRDS가 그 영역(position:fixed)에 transition을 걸어 두어 움직이는 도중의
    // 프레임이 담긴다. 실제 방문 화면의 결함이 아니라 캡처 방식의 문제다 — 보통
    // 창 크기 조절로는 재현되지 않았다(2026-12-11 확인).
    const buf = await page.screenshot({
      fullPage: true,
      animations: 'disabled',
    });
    writeFileSync(file, buf);
    // body는 높이가 묶여 있어 뷰포트 값(900)을 돌려준다 — 문서 전체 높이를 봐야
    // fullPage로 무엇이 담겼는지 알 수 있다.
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    // 2배 해상도로 찍으므로 CSS 픽셀은 절반이다.
    const { width: pxW, height: pxH } = pngSize(buf);
    report.push({
      ...shot,
      bytes: buf.length,
      height: h,
      width: Math.round(pxW / 2),
      heightCss: Math.round(pxH / 2),
    });
    console.log(
      `✓ ${shot.slug.padEnd(14)} ${shot.path.padEnd(22)} ${String(
        Math.round(buf.length / 1024)
      ).padStart(5)} kB  높이 ${h}px`
    );
  }

  // 그림의 실제 크기를 함께 내보낸다. 문서 쪽 `<Image>`가 이 값으로 자리를 미리
  // 잡아야 그림이 뜰 때 글이 밀리지 않는다(CLS). 손으로 적으면 다시 찍을 때마다
  // 어긋나므로 **여기서 한 번만** 적는다.
  const meta = report.map(({ slug, title, path: p, width, heightCss }) => ({
    slug,
    title,
    path: p,
    width,
    height: heightCss,
  }));
  writeFileSync(
    resolve(OUT, 'shots.json'),
    JSON.stringify(meta, null, 2) + '\n'
  );

  await browser.close();
  console.log(
    `\n${report.length}장, 합계 ${Math.round(
      report.reduce((s, r) => s + r.bytes, 0) / 1024
    )} kB → ${OUT}`
  );
};

await main();
