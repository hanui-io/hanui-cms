package io.hanui.cms.account.service.impl;

import io.hanui.cms.account.service.AccountDtos.AccountCreateInput;
import io.hanui.cms.account.service.AccountDtos.AccountIssueResult;
import io.hanui.cms.account.service.AccountDtos.AccountUpdateInput;
import io.hanui.cms.account.service.AccountDtos.AdminAccount;
import io.hanui.cms.account.service.AccountPolicy;
import io.hanui.cms.account.service.AccountService;
import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.account.service.LoginAttemptVO;
import io.hanui.cms.audit.service.AuditAction;
import io.hanui.cms.audit.service.AuditDtos.Actor;
import io.hanui.cms.audit.service.AuditDtos.Target;
import io.hanui.cms.audit.service.AuditService;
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
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.scheduling.annotation.Scheduled;
import io.hanui.cms.account.service.AccountDtos;
import io.hanui.cms.site.service.SiteService;
import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 로그인·계정 — 규칙은 mock(packages/api/src/mock/server.ts)·계약과 같다.
 * - 있는 아이디·없는 아이디의 응답(시간·문구·잠금)을 같게 한다(없는 아이디도 같은 해시 계산).
 * - 아이디 기준 5번 실패 → 10분 잠금(429 login-locked + Retry-After). IP 기준 제한(429 rate-limited)도 함께.
 * - 비밀번호 초기화·변경·사용 중지 때 session_version을 올려 기존 세션을 끊는다.
 * - 변경 기록: 로그인 성공·실패·잠김·사용 중지, 계정 발급·변경·초기화, 내 비밀번호 변경 (쓰기는 같은 트랜잭션 안에서).
 */
@Service("accountService")
public class AccountServiceImpl extends EgovAbstractServiceImpl implements AccountService {

    static final int LOGIN_MAX_FAILURES = 5;
    static final int LOCK_MINUTES = 10;
    /** IP 하나에서 10분 동안 허용하는 로그인 시도 수 (성공·실패 모두, 진행 중 포함) — hanui.login.ip-max-attempts(기본 60) */
    private final int ipMaxAttempts;
    /** 로그인 입력 최대 길이 — 넘으면 DB를 건드리지 않고 실패 (보안 검토 L5) */
    static final int USERNAME_INPUT_MAX = 20;
    static final int PASSWORD_INPUT_MAX = 128;
    /** 임시 비밀번호(발급·초기화) 사용 기한 */
    static final int TEMP_PASSWORD_HOURS = 72;
    private static final String LOGIN_FAILED = "아이디 또는 비밀번호가 올바르지 않습니다.";
    private static final String NOT_FOUND = "계정을 찾을 수 없습니다.";
    /** 없는 아이디로 로그인 실패 — 입력값은 남기지 않는다(비밀번호를 아이디 칸에 잘못 넣은 경우 등, mock과 같음) */
    static final String UNKNOWN_USERNAME = "(등록되지 않은 아이디)";
    private static final Map<String, String> ROLE_NAME = Map.of("admin", "기관 관리자", "editor", "콘텐츠 담당자");

    private final AccountDAO accountDAO;
    private final PasswordEncoder passwordEncoder;
    private final String dummyHash;
    private final String initialAdminPassword;
    private final Path dataDir;
    private final boolean cookieSecure;
    private final int dormantDays;
    private final SiteService siteService;
    private final AuditService auditService;
    private final TransactionTemplate tx;
    /** IP별 최근 시도 시각 — 크기·시간 제한(보안 검토 M3) */
    private final Cache<String, Deque<Instant>> ipAttempts = Caffeine.newBuilder()
        .maximumSize(100_000).expireAfterAccess(Duration.ofMinutes(LOCK_MINUTES)).build();
    /** 아무 요청이 없을 때 로그인이 유지되는 시간(초) — 화면이 만료 전에 알리고 연장하게 한다(KWCAG 2.2.1 응답시간 조절) */
    private final long sessionTimeoutSeconds;

    /** 인증 전 BCrypt 동시 계산 상한 — CPU 고갈 방지 (보안 검토 H1) */
    private final Semaphore hashing = new Semaphore(Math.max(2, Runtime.getRuntime().availableProcessors() * 2));

    public AccountServiceImpl(AccountDAO accountDAO, PasswordEncoder passwordEncoder,
                              @Value("${hanui.initial-admin-password:}") String initialAdminPassword,
                              @Value("${hanui.data-dir:./data}") String dataDir,
                              @Value("${server.servlet.session.cookie.secure:true}") boolean cookieSecure,
                              @Value("${hanui.dormant-days:90}") int dormantDays,
                              SiteService siteService, AuditService auditService, PlatformTransactionManager transactionManager,
                              @Value("${hanui.login.ip-max-attempts:60}") int ipMaxAttempts,
                              @Value("${server.servlet.session.timeout:30m}") java.time.Duration sessionTimeout) {
        this.ipMaxAttempts = ipMaxAttempts;
        this.sessionTimeoutSeconds = sessionTimeout.toSeconds();
        this.accountDAO = accountDAO;
        this.passwordEncoder = passwordEncoder;
        this.dummyHash = passwordEncoder.encode(UUID.randomUUID().toString());
        this.initialAdminPassword = initialAdminPassword;
        this.dataDir = Path.of(dataDir);
        this.cookieSecure = cookieSecure;
        this.dormantDays = dormantDays;
        this.siteService = siteService;
        this.auditService = auditService;
        this.tx = new TransactionTemplate(transactionManager);
    }

    // ---------------------------------------------------------------- 로그인

    @Override
    public AdminUserVO login(String rawUsername, String password, String clientIp) {
        String username = rawUsername == null ? "" : rawUsername;
        try {
            return authenticate(username, password, clientIp);
        } catch (ApiException e) {
            auditLoginRejected(username, e);
            throw e;
        }
    }

    /**
     * 로그인 거부 기록 — 짧은 시간 폭주(rate-limited)는 남기지 않는다(IP 제한이 이미 막음, 기록이 끝없이 늘지 않게).
     * 기록이 실패해도 원래 응답(401·403·429 + Retry-After)은 그대로 — 오류는 서버 로그로.
     */
    private void auditLoginRejected(String username, ApiException e) {
        if ("rate-limited".equals(e.getCode())) return;
        try {
            recordLoginRejected(username, e);
        } catch (RuntimeException failure) {
            egovLogger.error("로그인 거부를 변경 기록에 남기지 못했습니다", failure);
        }
    }

    private void recordLoginRejected(String username, ApiException e) {
        AdminUserVO known = username.isEmpty() || username.length() > USERNAME_INPUT_MAX ? null : accountDAO.selectByUsername(username);
        Actor actor = known != null ? actorOf(known) : new Actor(null, UNKNOWN_USERNAME, null);
        int status = e.getStatus().value();
        if (status == 429) {
            auditService.record(actor, AuditAction.LOGIN_LOCKED, AuditService.DENIED, null, null);
        } else if (status == 403) {
            // 계정 상태로 거부 (mock과 같이 login.inactive·denied) — 이유는 detail로
            String detail = switch (String.valueOf(e.getCode())) {
                case "account-dormant" -> dormantDays + "일 넘게 사용하지 않아 사용 중지";
                case "temp-password-expired" -> "임시 비밀번호 사용 기간(" + TEMP_PASSWORD_HOURS + "시간) 지남";
                default -> null;
            };
            auditService.record(actor, AuditAction.LOGIN_INACTIVE, AuditService.DENIED, null, detail);
        } else {
            auditService.record(actor, AuditAction.LOGIN_FAILED, AuditService.FAILURE, null, null);
        }
    }

    private static Actor actorOf(AdminUserVO u) {
        return new Actor(u.getId(), u.getUsername(), u.getName());
    }

    private static Target accountTarget(AdminUserVO u) {
        return new Target("account", String.valueOf(u.getId()), u.getName() + " (" + u.getUsername() + ")");
    }

    private AdminUserVO authenticate(String username, String password, String clientIp) {
        String pw = password == null ? "" : password;
        ipCheckAndRecord(clientIp);
        // 아이디 없음은 있을 수 없는 계정 — 잠금 횟수에 세지 않고 바로 실패 (빈 아이디가 "잠겼습니다"로 답하지 않게, mock과 같음)
        if (username.isEmpty()) throw new ApiException(HttpStatus.UNAUTHORIZED, LOGIN_FAILED);
        // 너무 긴 입력은 DB에 닿지 않게 — 같은 해시 계산 후 같은 실패(계정 존재를 흘리지 않음)
        if (username.length() > USERNAME_INPUT_MAX || pw.length() > PASSWORD_INPUT_MAX
            || pw.getBytes(StandardCharsets.UTF_8).length > AccountPolicy.BCRYPT_MAX_BYTES) {
            hashed(() -> passwordEncoder.matches("x", dummyHash));
            throw new ApiException(HttpStatus.UNAUTHORIZED, LOGIN_FAILED);
        }
        // 시도를 먼저 센다(원자적) — 동시 요청으로 5번 제한을 넘지 못하게
        LoginAttemptVO attempt = accountDAO.reserveAttempt(username, LOGIN_MAX_FAILURES, LOCK_MINUTES);
        OffsetDateTime now = OffsetDateTime.now();
        if (attempt.getLockedUntil() != null && attempt.getLockedUntil().isAfter(now)) {
            long seconds = Math.max(1, Duration.between(now, attempt.getLockedUntil()).toSeconds());
            long minutes = (seconds + 59) / 60;
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS,
                "로그인을 " + LOGIN_MAX_FAILURES + "번 잘못해 잠시 잠겼습니다. " + minutes + "분 뒤 다시 시도하거나 기관 관리자에게 비밀번호 초기화를 요청하세요.",
                "login-locked", null).retryAfter(seconds);
        }
        AdminUserVO user = accountDAO.selectByUsername(username);
        boolean ok = hashed(() -> user != null ? passwordEncoder.matches(pw, user.getPasswordHash()) : dummyCheck(pw));
        if (!ok) throw new ApiException(HttpStatus.UNAUTHORIZED, LOGIN_FAILED);
        accountDAO.deleteAttempt(username);
        // 비밀번호가 맞을 때만 계정 상태를 알린다 (계정 존재를 흘리지 않도록)
        if (!user.isActive()) {
            if ("dormant".equals(user.getSessionEndReason())) throw dormant();
            throw new ApiException(HttpStatus.FORBIDDEN, "사용이 중지된 계정입니다. 기관 관리자에게 문의하세요.");
        }
        // 오래 접속하지 않은 계정은 사용 중지 (기관 관리자가 다시 켤 수 있음)
        if (dormantDays > 0 && user.getActivityAt() != null && user.getActivityAt().isBefore(now.minusDays(dormantDays))) {
            accountDAO.markDormant(user.getId());
            throw dormant();
        }
        // 임시 비밀번호는 정해진 시간 안에만
        if (user.isMustChangePassword() && user.getTempPasswordExpiresAt() != null && user.getTempPasswordExpiresAt().isBefore(now)) {
            throw new ApiException(HttpStatus.FORBIDDEN,
                "임시 비밀번호 사용 기간(" + TEMP_PASSWORD_HOURS + "시간)이 지났습니다. 기관 관리자에게 비밀번호 초기화를 요청하세요.", "temp-password-expired", null);
        }
        // 직전 접속 기록 + 세션 버전 올림(다른 곳에서 열려 있던 세션은 끊긴다, 동시 로그인 끊기) + 변경 기록 — 한 트랜잭션
        return tx.execute(status -> {
            accountDAO.recordLogin(user.getId(), clientIp);
            auditService.record(actorOf(user), AuditAction.LOGIN, AuditService.SUCCESS, null, null);
            return accountDAO.selectById(user.getId());
        });
    }

    private ApiException dormant() {
        return new ApiException(HttpStatus.FORBIDDEN,
            dormantDays + "일 넘게 사용하지 않아 사용이 중지됐습니다. 기관 관리자에게 문의하세요.", "account-dormant", null);
    }

    @Override
    public AccountDtos.AdminUser view(AdminUserVO u) {
        boolean expired = passwordExpired(u);
        boolean force = expired && siteService.getPasswordPolicy().force();
        boolean mustChange = u.isMustChangePassword() || force;
        return new AccountDtos.AdminUser(u.getId(), u.getUsername(), u.getName(), u.getRole(),
            mustChange ? Boolean.TRUE : null,
            expired && !mustChange ? Boolean.TRUE : null,
            u.getPrevLoginAt() == null ? null : new AccountDtos.PreviousLogin(u.getPrevLoginAt(), blank(u.getPrevLoginIp()) ? null : u.getPrevLoginIp()),
            sessionTimeoutSeconds);
    }

    @Override
    public boolean requiresPasswordChange(AdminUserVO u) {
        return u.isMustChangePassword() || (passwordExpired(u) && siteService.getPasswordPolicy().force());
    }

    /** 비밀번호 변경 주기가 지났는지 (사이트 설정, 0이면 주기 없음) */
    private boolean passwordExpired(AdminUserVO u) {
        int days = siteService.getPasswordPolicy().getMaxAgeDays();
        return days > 0 && u.getPasswordChangedAt() != null && u.getPasswordChangedAt().isBefore(OffsetDateTime.now().minusDays(days));
    }

    private static boolean blank(String v) {
        return v == null || v.isBlank();
    }

    /** 없는 아이디도 같은 해시 계산을 한다 — 결과는 늘 실패 */
    private boolean dummyCheck(String password) {
        passwordEncoder.matches(password, dummyHash);
        return false;
    }

    /** BCrypt 계산은 동시 상한 안에서 — 넘치면 잠시 뒤 다시 (429) */
    private boolean hashed(java.util.function.BooleanSupplier work) {
        boolean acquired = false;
        try {
            acquired = hashing.tryAcquire(2, TimeUnit.SECONDS);
            if (!acquired) {
                throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "로그인 요청이 많습니다. 잠시 뒤 다시 시도하세요.", "rate-limited", null).retryAfter(5);
            }
            return work.getAsBoolean();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "로그인 요청이 많습니다. 잠시 뒤 다시 시도하세요.", "rate-limited", null).retryAfter(5);
        } finally {
            if (acquired) hashing.release();
        }
    }

    /** IP 단위 제한 — 시도를 시작할 때 센다(진행 중 포함). 리버스 프록시 뒤면 HANUI_FORWARD_HEADERS·신뢰 프록시 설정 필요 */
    private void ipCheckAndRecord(String ip) {
        Deque<Instant> list = ipAttempts.get(ip == null ? "" : ip, k -> new ArrayDeque<>());
        long wait = 0;
        synchronized (list) {
            Instant cutoff = Instant.now().minus(Duration.ofMinutes(LOCK_MINUTES));
            while (!list.isEmpty() && list.peekFirst().isBefore(cutoff)) list.pollFirst();
            if (list.size() >= ipMaxAttempts) wait = Math.max(1, Duration.between(cutoff, list.peekFirst()).toSeconds());
            else list.addLast(Instant.now());
        }
        if (wait > 0) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "로그인 시도가 너무 많습니다. 잠시 뒤 다시 시도하세요.", "rate-limited", null).retryAfter(wait);
        }
    }

    /** 오래된 로그인 실패 기록 정리 — 인증 전 요청마다 지우지 않고 주기적으로 (보안 검토 L5) */
    @Scheduled(fixedDelay = 5, timeUnit = TimeUnit.MINUTES)
    public void cleanupAttempts() {
        accountDAO.deleteStaleAttempts(LOCK_MINUTES);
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
        auditService.record(actorOf(me), AuditAction.PASSWORD_CHANGE, AuditService.SUCCESS, null, null);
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
        user.setTempHours(TEMP_PASSWORD_HOURS);
        try {
            accountDAO.insertUser(user);
        } catch (DuplicateKeyException e) { // 같은 아이디를 동시에 발급
            throw ApiException.invalid(Map.of("username", "이미 사용 중인 아이디입니다."));
        }
        AdminUserVO created = accountDAO.selectById(user.getId());
        auditService.success(AuditAction.ACCOUNT_CREATE, accountTarget(created), "역할: " + ROLE_NAME.getOrDefault(created.getRole(), created.getRole()));
        return new AccountIssueResult(AdminAccount.of(created), temp);
    }

    @Override
    @Transactional
    public AdminAccount updateAccount(long actorId, long id, AccountUpdateInput input) {
        AdminUserVO target = load(id);
        // 계약: active·version 필수 (빠지면 사용 중지 계정이 의도치 않게 살아나지 않게 — 보안 검토 L7)
        if (input.version() == null || input.active() == null) {
            Map<String, String> missing = new HashMap<>();
            if (input.version() == null) missing.put("version", "버전이 없습니다. 새로고침한 뒤 다시 하세요.");
            if (input.active() == null) missing.put("active", "사용 여부를 선택하세요.");
            throw ApiException.invalid(missing);
        }
        if (!Objects.equals(input.version(), target.getVersion())) throw versionConflict();
        String name = input.name() == null ? "" : input.name().trim();
        boolean active = input.active();
        Map<String, String> errors = AccountPolicy.validateAccount(null, name, input.role(), false);
        if (!errors.isEmpty()) throw ApiException.invalid(errors);
        accountDAO.lockActiveAdmins(); // 마지막 관리자 확인 전에 관리자 행을 잠근다 (동시 강등 방지)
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
        AdminUserVO updated = accountDAO.selectById(id);
        auditService.success(AuditAction.ACCOUNT_UPDATE, accountTarget(updated), changes(target, name, input.role(), active));
        return AdminAccount.of(updated);
    }

    /** 계정 변경 내용 (변경 기록 detail, mock과 같은 문구) */
    private static String changes(AdminUserVO before, String name, String role, boolean active) {
        List<String> list = new java.util.ArrayList<>();
        if (!before.getName().equals(name)) list.add("이름: " + before.getName() + " → " + name);
        if (!before.getRole().equals(role)) list.add("역할: " + ROLE_NAME.get(before.getRole()) + " → " + ROLE_NAME.get(role));
        if (before.isActive() != active) list.add("사용: " + (before.isActive() ? "사용 중" : "사용 중지") + " → " + (active ? "사용 중" : "사용 중지"));
        return list.isEmpty() ? "바뀐 내용 없음" : String.join(", ", list);
    }

    @Override
    @Transactional
    public AccountIssueResult resetPassword(long actorId, long id, Integer version) {
        AdminUserVO target = load(id);
        if (version == null) throw ApiException.invalid(Map.of("version", "버전이 없습니다. 새로고침한 뒤 다시 하세요."));
        if (!Objects.equals(version, target.getVersion())) throw versionConflict();
        if (target.getId() == actorId) throw ApiException.conflict("self-action", "본인 비밀번호는 내 계정에서 바꾸세요.");
        String temp = AccountPolicy.temporaryPassword();
        if (accountDAO.updatePassword(passwordParams(target, temp, true)) == 0) throw versionConflict();
        accountDAO.deleteAttempt(target.getUsername());
        auditService.success(AuditAction.ACCOUNT_RESET_PASSWORD, accountTarget(target), null);
        return new AccountIssueResult(AdminAccount.of(accountDAO.selectById(id)), temp);
    }

    // ---------------------------------------------------------------- 설치

    @Override
    @Transactional
    public void bootstrapIfEmpty(boolean devAccounts) {
        // 운영(Secure 쿠키)에서 개발 계정을 켜면 기동하지 않는다 (보안 검토 L3)
        if (devAccounts && cookieSecure) {
            throw new IllegalStateException("hanui.dev-accounts=true는 개발(local·test)에서만 씁니다. 운영 설정에서 끄세요.");
        }
        if (accountDAO.countAll() > 0) return;
        if (devAccounts) {
            // 개발·시험용 계정 (mock과 같음 — 실제 계정이 아니다)
            insert("admin", "김관리", "admin", "admin1234!", false, 0);
            insert("editor", "이담당", "editor", "editor1234!", false, 0);
            egovLogger.warn("개발용 계정 admin / editor를 만들었습니다 (hanui.dev-accounts=true). 운영에서는 켜지 마세요.");
            return;
        }
        boolean given = initialAdminPassword != null && !initialAdminPassword.isBlank();
        if (given) {
            String error = AccountPolicy.checkPassword(initialAdminPassword, "admin", null);
            if (error != null) throw new IllegalStateException("HANUI_INITIAL_ADMIN_PASSWORD가 비밀번호 규칙에 맞지 않습니다: " + error);
        }
        String password = given ? initialAdminPassword : AccountPolicy.temporaryPassword();
        // 첫 관리자는 변경은 강제하되 사용 기한(72시간)은 두지 않는다 — 설치 뒤 늦게 로그인해도 잠기지 않게(초기화해 줄 다른 관리자가 없다)
        insert("admin", "기관 관리자", "admin", password, true, 0);
        if (given) {
            egovLogger.warn("첫 관리자 계정 admin을 만들었습니다(HANUI_INITIAL_ADMIN_PASSWORD). 첫 로그인 때 비밀번호를 바꿔야 합니다.");
            return;
        }
        // 임시 비밀번호는 로그에 남기지 않고 본인만 읽는 파일로 (보안 검토 L1)
        Path file = dataDir.resolve("initial-admin-password.txt");
        try {
            Files.createDirectories(dataDir);
            Files.writeString(file, "admin " + password + System.lineSeparator(), StandardCharsets.UTF_8);
            try {
                Files.setPosixFilePermissions(file, PosixFilePermissions.fromString("rw-------"));
            } catch (UnsupportedOperationException ignored) {
                // POSIX 권한이 없는 파일 시스템
            }
        } catch (IOException e) {
            throw new IllegalStateException("첫 관리자 임시 비밀번호 파일을 쓰지 못했습니다: " + file, e);
        }
        egovLogger.warn("첫 관리자 계정 admin을 만들었습니다. 임시 비밀번호는 {} 에 있습니다 — 첫 로그인 뒤 이 파일을 지우세요.", file.toAbsolutePath());
    }

    /** tempHours 0이면 임시 비밀번호 사용 기한 없음 */
    private void insert(String username, String name, String role, String password, boolean mustChange, int tempHours) {
        AdminUserVO user = new AdminUserVO();
        user.setUsername(username);
        user.setName(name);
        user.setRole(role);
        user.setActive(true);
        user.setMustChangePassword(mustChange);
        user.setPasswordHash(passwordEncoder.encode(password));
        user.setTempHours(tempHours);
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
        params.put("tempHours", TEMP_PASSWORD_HOURS);
        return params;
    }

    private static ApiException versionConflict() {
        return ApiException.conflict("version-conflict", "다른 관리자가 먼저 이 계정을 바꿨습니다. 최신 정보를 불러온 뒤 다시 하세요.");
    }
}
