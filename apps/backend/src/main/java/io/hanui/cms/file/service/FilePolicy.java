package io.hanui.cms.file.service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Predicate;

/**
 * 업로드 파일 규칙 — packages/api/src/file-policy.ts와 같은 규칙·문구 (FilePolicyTest가 fixtures/file-policy.json으로 비교).
 * 확장자만 믿지 않는다: 머리 바이트(시그니처)로 다시 확인하고, ZIP 계열 문서는 안의 구성도 본다(DocumentCheck).
 */
public final class FilePolicy {

    public static final long MAX_FILE_SIZE = 20L * 1024 * 1024;
    public static final List<String> IMAGE = List.of("png", "jpg", "jpeg", "webp", "gif");
    public static final List<String> DOCUMENT = List.of("pdf", "hwp", "hwpx", "docx", "xlsx");

    /** 확장자 → MIME (계약 "파일 내려받기", mock MIME 표와 같음) */
    public static final Map<String, String> MIME = Map.of(
        "png", "image/png", "jpg", "image/jpeg", "jpeg", "image/jpeg", "webp", "image/webp", "gif", "image/gif",
        "pdf", "application/pdf", "hwp", "application/x-hwp", "hwpx", "application/haansofthwpx",
        "docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    private static final Map<String, Predicate<byte[]>> SIGNATURES = new LinkedHashMap<>();

    static {
        Predicate<byte[]> jpeg = b -> at(b, 0, 0xff, 0xd8, 0xff);
        Predicate<byte[]> zip = b -> at(b, 0, 0x50, 0x4b, 0x03, 0x04);
        SIGNATURES.put("png", b -> at(b, 0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a));
        SIGNATURES.put("jpg", jpeg);
        SIGNATURES.put("jpeg", jpeg);
        SIGNATURES.put("webp", b -> ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP"));
        SIGNATURES.put("gif", b -> ascii(b, 0, "GIF87a") || ascii(b, 0, "GIF89a"));
        SIGNATURES.put("pdf", b -> ascii(b, 0, "%PDF-"));
        SIGNATURES.put("hwp", b -> at(b, 0, 0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1));
        SIGNATURES.put("hwpx", zip);
        SIGNATURES.put("docx", zip);
        SIGNATURES.put("xlsx", zip);
    }

    private FilePolicy() {}

    public static String extensionOf(String name) {
        int dot = name.lastIndexOf('.');
        return dot > 0 ? name.substring(dot + 1).toLowerCase(Locale.ROOT) : "";
    }

    /** 허용하지 않는 파일이면 안내 문구, 괜찮으면 null. imagesOnly면 이미지만 */
    public static String checkFile(String name, long size, boolean imagesOnly) {
        String ext = extensionOf(name);
        List<String> allowed = imagesOnly ? IMAGE : concat();
        if (!allowed.contains(ext)) return "등록할 수 없는 파일 형식입니다. " + String.join(", ", allowed) + " 형식만 등록할 수 있습니다.";
        if (size <= 0) return "빈 파일은 등록할 수 없습니다.";
        if (size > MAX_FILE_SIZE) return "파일 하나는 20MB 이하만 등록할 수 있습니다.";
        return null;
    }

    /** 내용이 확장자와 맞지 않으면 안내 문구, 맞으면 null (head: 앞 16바이트) */
    public static String checkSignature(String name, byte[] head) {
        String ext = extensionOf(name);
        Predicate<byte[]> matches = SIGNATURES.get(ext);
        if (matches == null) return "등록할 수 없는 파일 형식입니다.";
        return matches.test(head) ? null : "파일 내용이 " + ext.toUpperCase(Locale.ROOT) + " 형식이 아닙니다. 확장자만 바꾼 파일은 올릴 수 없습니다.";
    }

    public static String mimeOf(String name) {
        return MIME.getOrDefault(extensionOf(name), "application/octet-stream");
    }

    /** 파일 이름만 (브라우저 폴더 올리기는 "폴더/하위/파일"로 보낸다) + 제어 문자 제거, 255자까지 */
    public static String baseName(String raw) {
        String name = raw == null ? "" : raw;
        int slash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
        if (slash >= 0 && slash < name.length() - 1) name = name.substring(slash + 1);
        name = name.replaceAll("[\\p{Cntrl}\\u2028\\u2029\\u202a-\\u202e\\u2066-\\u2069]", "_").strip();
        if (name.length() > 255) {
            // 확장자가 짧을 때만 살린다(허용 확장자는 4자 이하 — 긴 확장자는 어차피 형식 검사에서 거부)
            String ext = extensionOf(name);
            String keep = ext.length() <= 10 ? "." + ext : "";
            name = cutCodePoints(name, 255 - keep.length()) + keep;
        }
        return name.isEmpty() ? "file" : name;
    }

    /** 글자(코드 포인트) 경계에서 자른다 — 이모지 등 대리 쌍이 갈라지지 않게 */
    private static String cutCodePoints(String s, int maxChars) {
        if (s.length() <= maxChars) return s;
        int end = s.offsetByCodePoints(0, s.codePointCount(0, maxChars));
        return s.substring(0, end);
    }

    private static List<String> concat() {
        return java.util.stream.Stream.concat(IMAGE.stream(), DOCUMENT.stream()).toList();
    }

    private static boolean at(byte[] b, int offset, int... values) {
        if (b.length < offset + values.length) return false;
        for (int i = 0; i < values.length; i++) if ((b[offset + i] & 0xff) != values[i]) return false;
        return true;
    }

    private static boolean ascii(byte[] b, int offset, String text) {
        if (b.length < offset + text.length()) return false;
        for (int i = 0; i < text.length(); i++) if ((b[offset + i] & 0xff) != text.charAt(i)) return false;
        return true;
    }
}
