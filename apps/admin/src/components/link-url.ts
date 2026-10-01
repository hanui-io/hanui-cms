/** 편집기 링크 주소 검증 — http(s)·mailto·tel·사이트 내부 경로(/…)만 허용 (javascript: 등 차단) */
export const isAllowedLink = (url: string) => {
  const value = url.trim();
  if (!value) return false;
  if (value.startsWith('/') && !value.startsWith('//')) return true;
  return /^(https?:\/\/[^\s]+|mailto:[^\s]+|tel:[\d+\-\s()]+)$/i.test(value);
};
