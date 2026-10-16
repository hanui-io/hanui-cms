import { computed, ref } from 'vue';
import { createAdminApi } from '@hanui-cms/api';
import type { AdminRole, AdminUser, LoginResponse } from '@hanui-cms/api';
import { API_BASE } from '../config';
import { useSessionTimer } from './useSessionTimer';

/**
 * 관리자 로그인 상태.
 * mock 단계에서는 토큰을 sessionStorage에 둔다(브라우저를 닫으면 로그아웃).
 * 실제 백엔드는 HttpOnly 세션 쿠키로 대체해 스크립트가 인증값을 읽지 못하게 한다(→ first-delivery G04).
 */
const STORAGE_KEY = 'hanui-cms-admin-session';

interface Session {
  /** mock 전용 (실제 백엔드는 HttpOnly 쿠키라 없음) */
  token?: string;
  user: AdminUser;
}

const readSession = (): Session | null => {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
};

const session = ref<Session | null>(readSession());
/** 세션 만료 등으로 로그아웃된 이유 — 로그인 화면에 안내한다 */
const logoutReason = ref<string | null>(null);

const timer = useSessionTimer();

const persist = (value: Session | null) => {
  session.value = value;
  // 로그인 만료 시계 — 로그인하면 처음부터, 로그아웃하면 멈춤
  if (value) timer.touch(value.user.sessionTimeoutSeconds);
  else timer.stop();
  try {
    if (value) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* 저장소를 쓸 수 없는 환경 — 메모리 상태만 유지 */
  }
};

export const adminApi = createAdminApi(API_BASE, {
  getToken: () => session.value?.token ?? null,
  // 서버가 응답할 때마다 세션 유지 시간이 다시 시작된다 — 만료 안내 시계도 맞춘다
  onActivity: () => {
    if (session.value) timer.touch(session.value.user.sessionTimeoutSeconds);
  },
  // 세션 만료·계정 사용 중지·비밀번호 변경 등 — 서버가 알려 준 이유를 로그인 화면에 보인다
  onUnauthorized: (message) => {
    if (session.value) {
      logoutReason.value = message || '로그인 시간이 만료되었습니다. 다시 로그인해 주세요.';
      persist(null);
    }
  },
  // 403: 역할이 바뀌었거나(강등) 임시 비밀번호 상태일 수 있다 — 현재 사용자를 서버에서 다시 받아 메뉴·화면 권한을 맞춘다
  onForbidden: () => {
    void refreshUser();
  },
});

/** 서버의 현재 사용자 정보로 세션을 맞춘다 (역할 변경·임시 비밀번호 상태 반영). 실패하면 그대로 둔다 */
let refreshing: Promise<void> | null = null;
export const refreshUser = () => {
  if (!session.value) return Promise.resolve();
  refreshing ??= adminApi
    .me()
    .then((user) => {
      if (session.value) persist({ ...session.value, user });
    })
    .catch(() => undefined)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
};

export const ROLE_LABEL: Record<AdminRole, string> = {
  admin: '기관 관리자',
  editor: '콘텐츠 담당자',
};

export const useAuth = () => ({
  user: computed(() => session.value?.user ?? null),
  isLoggedIn: computed(() => !!session.value),
  logoutReason,
  async login(username: string, password: string) {
    const result = await adminApi.login({ username, password });
    logoutReason.value = null;
    persist(result);
    return result.user;
  },
  /** 비밀번호 변경 등으로 서버가 새 토큰을 주면 세션을 바꾼다 */
  replaceSession(result: LoginResponse) {
    persist(result);
  },
  refreshUser,
  /** 임시 비밀번호를 바꿔야 하는지 */
  mustChangePassword: computed(() => !!session.value?.user.mustChangePassword),
  logout() {
    // 파일 열람용 mock 쿠키도 지운다. 실패해도 화면 로그아웃은 진행한다
    adminApi.logout().catch(() => undefined);
    persist(null);
  },
  hasRole(roles?: AdminRole[]) {
    return !roles || (!!session.value && roles.includes(session.value.user.role));
  },
});

/** 테스트용 */
export const __resetAuth = () => {
  persist(null);
  logoutReason.value = null;
};
