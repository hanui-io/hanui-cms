import { createPublicApi } from '@hanui-cms/api';

/**
 * 공개 API — 브라우저는 같은 사이트 주소(public.apiBase), 서버 렌더링은 내부 주소(apiBaseServer, 예: http://backend:4020)가 있으면 그쪽으로.
 * 운영(Docker)은 리버스 프록시 뒤라 브라우저 주소를 서버 안에서 부를 수 없다.
 */
export const usePublicApi = () => {
  const config = useRuntimeConfig();
  const server = import.meta.server ? (config.apiBaseServer as string | undefined) : undefined;
  return createPublicApi(server || config.public.apiBase);
};
