package io.hanui.cms.account.service.impl;

import io.hanui.cms.account.service.AccountDtos.AccountCreateInput;
import io.hanui.cms.account.service.AccountDtos.AccountIssueResult;
import io.hanui.cms.account.service.AccountDtos.AccountUpdateInput;
import io.hanui.cms.account.service.AccountDtos.AdminAccount;
import io.hanui.cms.account.service.AccountPolicy;
import io.hanui.cms.account.service.AccountService;
import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.account.service.LoginAttemptVO;
import io.hanui.cms.common.ApiException;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 로그인·계정 — 규칙은 mock(packages/api/src/mock/server.ts)·계약과 같다.
 * - 있는 아이디·없는 아이디의 응답(시간·문구·잠금)을 같게 한다(없는 아이디도 같은 해시 계산).
 * - 아이디 기준 5번 실패 → 10분 잠금(429 login-locked + Retry-After). IP 기준 제한(429 rate-limited)도 함께.
 * - 비밀번호 초기화·변경·사용 중지 때 session_version을 올려 기존 세션을 끊는다.
 */
@Service("accountService")
public class AccountServiceImpl extends EgovAbstractServiceImpl implements AccountService {

    static final int LOGIN_MAX_FAILURES = 5;
    static final int LOCK_MINUTES = 10;
    /** IP 하나에서 10분 동안 허용하는 로그인 실패 수 */
    static final int IP_MAX_FAILURES = 30;
    private static final String LOGIN_FAILED = "아이디 또는 비밀번호가 올바르지 않습니다.";
    private static final String NOT_FOUND = "계정을 찾을 수 없습니다.";

    private final AccountDAO accountDAO;
    private final PasswordEncoder passwordEncoder;
    private final String dummyHash;
    private final String initialAdminPassword;
    private final Map<String, Deque<Instant>> ipFailures = new ConcurrentHashMap<>();

    public AccountServiceImpl(AccountDAO accountDAO, PasswordEncoder passwordEncoder,
                              @Value("${hanui.initial-admin-password:}") String initialAdminPassword) {
        this.accountDAO = accountDAO;
        this.passwordEncoder = passwordEncoder;
        this.dummyHash = passwordEncoder.encode(UUID.randomUUID().toString());
        this.initialAdminPassword = initialAdminPassword;
    }

    // ---------------------------------------------------------------- 로그인

    @Override
    public AdminUserVO login(String rawUsername, String password, String clientIp) {
        String username = rawUsername == null ? "" : rawUsername;
        String pw = password == null ? "" : password;
        accountDAO.deleteStaleAttempts(LOCK_MINUTES);
        long ipWait = ipRetryAfter(clientIp);
        if (ipWait > 0) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "로그인 시도가 너무 많습니다. 잠시 뒤 다시 시도하세요.", "rate-limited", null).retryAfter(ipWait);
        }
        LoginAttemptVO attempt = accountDAO.selectAttempt(username);
        OffsetDateTime now = OffsetDateTime.now();
        if (attempt != null && attempt.getLockedUntil() != null && attempt.getLockedUntil().isAfter(now)) {
            long seconds = Math.max(1, Duration.between(now, attempt.getLockedUntil()).toSeconds());
            long minutes = (seconds + 59) / 60;
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS,
                "로그인을 " + LOGIN_MAX_FAILURES + "번 잘못해 잠시 잠겼습니다. " + minutes + "분 뒤 다시 시도하거나 기관 관리자에게 비밀번호 초기화를 요청하세요.",
                "login-locked", null).retryAfter(seconds);
        }
        AdminUserVO user = accountDAO.selectByUsername(username);
        boolean ok = user != null ? passwordEncoder.matches(pw, user.getPasswordHash()) : dummyCheck(pw);
        if (!ok) {
            int count = (attempt == null ? 0 : attempt.getFailCount()) + 1;
            OffsetDateTime lockedUntil = null;
            if (count >= LOGIN_MAX_FAILURES) {
                lockedUntil = now.plusMinutes(LOCK_MINUTES);
                count = 0;
            }
            accountDAO.upsertAttempt(new LoginAttemptVO(username, count, lockedUntil));
            recordIpFailure(clientIp);
            throw new ApiException(HttpStatus.UNAUTHORIZED, LOGIN_FAILED);
        }
        accountDAO.deleteAttempt(username);
        // 비밀번호가 맞을 때만 사용 중지 여부를 알린다 (계정 존재를 흘리지 않도록)
        if (!user.isActive()) throw new ApiException(HttpStatus.FORBIDDEN, "사용이 중지된 계정입니다. 기관 관리자에게 문의하세요.");
        accountDAO.updateLastLogin(user.getId());
        return accountDAO.selectById(user.getId());
    }

    /** 없는 아이디도 같은 해시 계산을 한다 — 결과는 늘 실패 */
    private boolean dummyCheck(String password) {
        passwordEncoder.matches(password, dummyHash);
        return false;
    }

    private long ipRetryAfter(String ip) {
        Deque<Instant> list = ipFailures.get(ip == null ? "" : ip);
        if (list == null) return 0;
        synchronized (list) {
            Instant cutoff = Instant.now().minus(Duration.ofMinutes(LOCK_MINUTES));
            while (!list.isEmpty() && list.peekFirst().isBefore(cutoff)) list.pollFirst();
            if (list.size() < IP_MAX_FAILURES) return 0;
            return Math.max(1, Duration.between(cutoff, list.peekFirst()).toSeconds());
        }
    }

    private void recordIpFailure(String ip) {
        Deque<Instant> list = ipFailures.computeIfAbsent(ip == null ? "" : ip, k -> new ArrayDeque<>());
        synchronized (list) {
            list.addLast(Instant.now());
        }
    }

    @Override
    public AdminUserVO findById(long id) {
        return accountDAO.selectById(id);
    }

    // ---------------------------------------------------------------- 내 비밀번호

    @Override
    @Transactional
    public AdminUserVO changePassword(long userId, String currentPassword, String newPassword) {
        AdminUserVO me = accountDAO.selectById(userId);
        if (me == null) throw ApiException.notFound(NOT_FOUND);
        String current = currentPassword == null ? "" : currentPassword;
        if (!passwordEncoder.matches(current, me.getPasswordHash())) {
            throw ApiException.invalid(Map.of("currentPassword", "현재 비밀번호가 맞지 않습니다."));
        }
        String error = AccountPolicy.checkPassword(newPassword, me.getUsername(), current);
        if (error != null) throw ApiException.invalid(Map.of("newPassword", error));
        int rows = accountDAO.updatePassword(passwordParams(me, newPassword, false));
        if (rows == 0) throw versionConflict();
        return accountDAO.selectById(userId);
    }

    // ---------------------------------------------------------------- 계정 관리

    @Override
    public List<AdminAccount> listAccounts() {
        return accountDAO.selectAll().stream().map(AdminAccount::of).toList();
    }

    @Override
    public AdminAccount getAccount(long id) {
        return AdminAccount.of(load(id));
    }

    @Override
    @Transactional
    public AccountIssueResult createAccount(AccountCreateInput input) {
        String username = input.username() == null ? "" : input.username().trim();
        String name = input.name() == null ? "" : input.name().trim();
        Map<String, String> errors = AccountPolicy.validateAccount(username, name, input.role(), true);
        if (!errors.containsKey("username") && accountDAO.selectByUsername(username) != null) {
            errors.put("username", "이미 사용 중인 아이디입니다.");
        }
        if (!errors.isEmpty()) throw ApiException.invalid(errors);
        String temp = AccountPolicy.temporaryPassword();
        AdminUserVO user = new AdminUserVO();
        user.setUsername(username);
        user.setName(name);
        user.setRole(input.role());
        user.setActive(true);
        user.setMustChangePassword(true);
        user.setPasswordHash(passwordEncoder.encode(temp));
        accountDAO.insertUser(user);
        return new AccountIssueResult(AdminAccount.of(accountDAO.selectById(user.getId())), temp);
    }

    @Override
    @Transactional
    public AdminAccount updateAccount(long actorId, long id, AccountUpdateInput input) {
        AdminUserVO target = load(id);
        if (!Objects.equals(input.version(), target.getVersion())) throw versionConflict();
        String name = input.name() == null ? "" : input.name().trim();
        boolean active = !Boolean.FALSE.equals(input.active());
        Map<String, String> errors = AccountPolicy.validateAccount(null, name, input.role(), false);
        if (!errors.isEmpty()) throw ApiException.invalid(errors);
        if (target.getId() == actorId && !active) throw ApiException.conflict("self-action", "본인 계정은 비활성화할 수 없습니다.");
        boolean losesAdmin = "admin".equals(target.getRole()) && target.isActive() && (!"admin".equals(input.role()) || !active);
        if (losesAdmin && accountDAO.countActiveAdminsExcept(target.getId()) == 0) {
            throw ApiException.conflict("last-admin", "마지막 기관 관리자는 강등하거나 비활성화할 수 없습니다. 다른 계정을 먼저 기관 관리자로 지정하세요.");
        }
        Map<String, Object> params = new HashMap<>();
        params.put("id", target.getId());
        params.put("version", target.getVersion());
        params.put("name", name);
        params.put("role", input.role());
        params.put("active", active);
        params.put("deactivate", target.isActive() && !active); // 사용 중지면 기존 세션 즉시 차단
        if (accountDAO.updateProfile(params) == 0) throw versionConflict();
        return AdminAccount.of(accountDAO.selectById(id));
    }

    @Override
    @Transactional
    public AccountIssueResult resetPassword(long actorId, long id, Integer version) {
        AdminUserVO target = load(id);
        if (!Objects.equals(version, target.getVersion())) throw versionConflict();
        if (target.getId() == actorId) throw ApiException.conflict("self-action", "본인 비밀번호는 내 계정에서 바꾸세요.");
        String temp = AccountPolicy.temporaryPassword();
        if (accountDAO.updatePassword(passwordParams(target, temp, true)) == 0) throw versionConflict();
        accountDAO.deleteAttempt(target.getUsername());
        return new AccountIssueResult(AdminAccount.of(accountDAO.selectById(id)), temp);
    }

    // ---------------------------------------------------------------- 설치

    @Override
    @Transactional
    public void bootstrapIfEmpty(boolean devAccounts) {
        if (accountDAO.countAll() > 0) return;
        if (devAccounts) {
            // 개발·시험용 계정 (mock과 같음 — 실제 계정이 아니다). local·test 설정에서만 켠다
            insert("admin", "김관리", "admin", "admin1234!", false);
            insert("editor", "이담당", "editor", "editor1234!", false);
            egovLogger.warn("개발용 계정 admin / editor를 만들었습니다 (hanui.dev-accounts=true). 운영에서는 켜지 마세요.");
            return;
        }
        boolean given = initialAdminPassword != null && !initialAdminPassword.isBlank();
        String password = given ? initialAdminPassword : AccountPolicy.temporaryPassword();
        insert("admin", "기관 관리자", "admin", password, true);
        if (given) egovLogger.warn("첫 관리자 계정 admin을 만들었습니다(HANUI_INITIAL_ADMIN_PASSWORD). 첫 로그인 때 비밀번호를 바꿔야 합니다.");
        else egovLogger.warn("첫 관리자 계정 admin을 만들었습니다. 임시 비밀번호: {} — 첫 로그인 때 바꿔야 하며 이 기록은 다시 나오지 않습니다.", password);
    }

    private void insert(String username, String name, String role, String password, boolean mustChange) {
        AdminUserVO user = new AdminUserVO();
        user.setUsername(username);
        user.setName(name);
        user.setRole(role);
        user.setActive(true);
        user.setMustChangePassword(mustChange);
        user.setPasswordHash(passwordEncoder.encode(password));
        accountDAO.insertUser(user);
    }

    // ----------------------------------------------------------------

    private AdminUserVO load(long id) {
        AdminUserVO user = accountDAO.selectById(id);
        if (user == null) throw ApiException.notFound(NOT_FOUND);
        return user;
    }

    private Map<String, Object> passwordParams(AdminUserVO user, String newPassword, boolean mustChange) {
        Map<String, Object> params = new HashMap<>();
        params.put("id", user.getId());
        params.put("version", user.getVersion());
        params.put("passwordHash", passwordEncoder.encode(newPassword));
        params.put("mustChangePassword", mustChange);
        return params;
    }

    private static ApiException versionConflict() {
        return ApiException.conflict("version-conflict", "다른 관리자가 먼저 이 계정을 바꿨습니다. 최신 정보를 불러온 뒤 다시 하세요.");
    }
}
