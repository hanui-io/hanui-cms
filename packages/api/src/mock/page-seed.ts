/**
 * 개발·시연용 시작 페이지 — mock 서버와 실제 백엔드(개발 설정 hanui.dev-accounts=true)가 같은 내용으로 시작한다.
 * 실제 백엔드는 fixtures/dev-pages.json(fixtures.test.ts가 이 파일로 만든다)을 읽는다. 운영 설치는 기관별 구성으로 따로 넣는다.
 */
import type { PageTemplate } from '../page-templates.ts';

export const pageSeed: { path: string; template: PageTemplate; protected: boolean; title: string; html: string; fields?: Record<string, string>; draftOnly?: boolean }[] = [
  {
    path: 'about/overview',
    template: 'basic',
    protected: true,
    title: '기관 소개',
    html:
      '<h3>설립 목적</h3><p>HANUI(샘플 기관)는 지역 산업과 주민 생활의 질을 높이기 위해 설립된 가상의 공공기관입니다.</p>' +
      '<h3>주요 기능</h3><ul><li><p>지역 산업 육성 사업 운영</p></li><li><p>주민 교육·참여 프로그램 운영</p></li><li><p>정책 연구와 정보 제공</p></li></ul>',
  },
  {
    path: 'about/location',
    template: 'location',
    protected: true,
    title: '오시는 길',
    fields: { address: '(00000) 가상시 예시로 123 HANUI', phone: '000-0000-0000', mapUrl: 'https://map.example.com/place/hanui' },
    html:
      '<h3>대중교통</h3><ul><li><p>버스: 가상시청 정류장 하차 후 도보 5분</p></li><li><p>지하철: 예시역 2번 출구에서 도보 10분</p></li></ul>' +
      '<h3>주차</h3><p>방문객 주차장은 본관 뒤편에 있습니다. 공간이 좁으니 대중교통 이용을 권장합니다.</p>',
  },
  {
    path: 'business',
    template: 'business-index',
    protected: true,
    title: '사업 목록',
    html: '<p>HANUI(샘플 기관)가 운영하는 사업입니다. 사업명을 누르면 자세한 안내를 볼 수 있습니다.</p>',
  },
  {
    path: 'business/startup',
    template: 'basic',
    protected: false,
    title: '창업 지원 사업',
    html: '<h3>사업 개요</h3><p>지역 예비 창업자에게 공간과 교육을 지원합니다.</p><h3>지원 대상</h3><p>가상시에 거주하는 예비 창업자</p>',
  },
  {
    path: 'business/education',
    template: 'basic',
    protected: false,
    title: '주민 교육 프로그램',
    html: '<h3>사업 개요</h3><p>주민을 위한 디지털 활용 교육을 운영합니다.</p>',
  },
  {
    path: 'business/archive',
    template: 'basic',
    protected: false,
    title: '지난 사업 안내',
    html: '<p>종료된 사업을 정리하는 중입니다.</p>',
    draftOnly: true,
  },
  {
    path: 'policy/privacy',
    template: 'basic',
    protected: true,
    title: '개인정보처리방침',
    html:
      '<p>이 내용은 시연용 예시입니다. 실제 납품 때는 기관이 제공하고 확인한 처리방침으로 바꿉니다.</p>' +
      '<h3>개인정보의 처리 목적</h3><p>HANUI(샘플 기관)는 민원 처리를 위해 필요한 최소한의 개인정보를 처리합니다.</p>',
  },
  {
    path: 'policy/copyright',
    template: 'basic',
    protected: true,
    title: '저작권 정책',
    html: '<p>이 내용은 시연용 예시입니다.</p><h3>저작물 이용 안내</h3><p>누리집의 저작물은 출처를 밝히고 비영리 목적으로 이용할 수 있습니다.</p>',
  },
];
