package io.hanui.cms.file.service;

import java.io.IOException;
import java.nio.file.Path;
import java.util.Enumeration;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * ZIP 계열 문서(HWPX·DOCX·XLSX)가 정말 그 문서인지 안의 구성으로 확인한다 — 머리 바이트만으로는 아무 ZIP이나 통과하므로.
 * 압축 폭탄을 막기 위해 항목 수만 세고 내용은 풀지 않는다.
 */
public final class DocumentCheck {

    private static final int MAX_ENTRIES = 10_000;

    private DocumentCheck() {}

    /** 맞으면 null, 아니면 안내 문구 */
    public static String check(String ext, Path file) {
        String required = switch (ext) {
            case "docx" -> "word/document.xml";
            case "xlsx" -> "xl/workbook.xml";
            case "hwpx" -> "Contents/content.hpf";
            default -> null;
        };
        if (required == null) return null;
        String label = switch (ext) {
            case "docx" -> "DOCX";
            case "xlsx" -> "XLSX";
            default -> "HWPX";
        };
        String notDocument = "파일 내용이 " + label + " 문서가 아닙니다. 확장자만 바꾼 파일은 올릴 수 없습니다.";
        try (ZipFile zip = new ZipFile(file.toFile())) {
            if (zip.size() > MAX_ENTRIES) return "문서 안의 항목이 너무 많습니다.";
            boolean found = false;
            for (Enumeration<? extends ZipEntry> e = zip.entries(); e.hasMoreElements(); ) {
                String name = e.nextElement().getName();
                if (name.contains("..") || name.startsWith("/")) return "문서 구성이 올바르지 않습니다.";
                if (name.equals(required)) found = true;
            }
            return found ? null : notDocument;
        } catch (IOException e) {
            return notDocument;
        }
    }
}
