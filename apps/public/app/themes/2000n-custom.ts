/**
 * 2000n(이천시동행누리센터) 완전 기관 테마(③, KRDS 미준수) 설정 — decisions.md 2026-10-06 · 사이트 테마
 * 레이아웃(layouts/theme-2000n-custom.vue)이 쓰는 기관 고유 문구·링크. 기관명·주소·연락처·메뉴는 CMS(사이트 설정·메뉴설정)에서 온다.
 * 정적 자원(원본 CSS 사본·디자인 이미지·폰트)은 public/themes/2000n/.
 * 관련사이트 배너·첫 화면 내용은 다음 단계(첫 화면 관리)에서 CMS로 옮긴다.
 */
export const THEME_2000N = {
  base: '/themes/2000n',
  /** 원본 순서대로 불러오는 CSS (reset → main → contents → comm) + 테마 보정 */
  styles: ['dist/css/reset.css', 'dist/css/main.css', 'dist/css/contents.css', 'dist/css/comm.css', 'theme.css'],
  slogan: { title: '함께하는 우리 하나되는 세상', text: ['항상 사랑과 행복을 싣고', '언제나 여러분의 날개가 되어드리겠습니다!'] },
  /** 왼쪽 고객센터 상자의 운영 안내 (대표전화·팩스는 사이트 설정에서) */
  customer: [
    { title: '운영시간', items: ['차량운행시간 : 07:00 ~ 22:00', '상담시간 : 09:00 ~ 18:00'] },
    {
      title: '이용요금',
      items: ['기본요금 : 1,200원/10km', '추가요금 : 100원/5km', '* 왕복운행 대기요금 1,000원/1시간 (최대 2시간 대기가능)', '* 고속도로 및 유료주차장 이용료 별도'],
    },
  ],
  footerLinks: [
    { label: '이용약관', href: '/policy/terms' },
    { label: '개인정보처리방침', href: '/policy/privacy', point: true },
    { label: '저작권보호 및 정책', href: '/policy/copyright' },
    { label: '이메일무단수집거부', href: '/policy/no-email' },
    { label: '찾아오시는길', href: '/center/location' },
  ],
  footerNotice: '본 사이트에서 이메일 주소의 무단수집을 거부하며, 이를 위반시 정보통신망 법에 의해 형사처벌 될 수 있습니다.',
  /** 관련사이트 (다음 단계에서 CMS 배너 관리로). 원본은 주소가 비어(#) 있었다 — 확인된 주소만 넣고 나머지는 링크 없이 */
  banners: [
    { label: '행복도시 이천', src: 'images/comm/img-site1.gif', href: 'https://www.icheon.go.kr' },
    { label: '이천시 시설관리공단', src: 'images/comm/img-site2.gif', href: '' },
    { label: '이천농업테마공원', src: 'images/comm/img-site3.gif', href: '' },
    { label: '클린아이', src: 'images/comm/img-site4.gif', href: 'https://www.cleaneye.go.kr' },
    { label: '국민권익위원회', src: 'images/comm/img-site5.gif', href: 'https://www.acrc.go.kr' },
    { label: '행정안전부', src: 'images/comm/img-site6.gif', href: 'https://www.mois.go.kr' },
  ],
} as const;
