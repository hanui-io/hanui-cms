package io.hanui.cms.common;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.http.MediaType;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * 요청 기본 검사 — 주소 값의 NUL(%00)은 400.
 * 파일 올리기(multipart)가 아닌 요청 본문은 6MB까지(본문 1M자 한글 + JSON 여유) — 큰 JSON으로 메모리를 채우는 요청을 413으로 끊는다.
 * 길이를 밝히지 않은 요청(chunked)도 읽으면서 센다. 파일 올리기 한도는 spring.servlet.multipart(20MB).
 */
@Configuration
public class RequestSizeFilter {

    static final long MAX_BODY_BYTES = 6L * 1024 * 1024;
    static final String TOO_LARGE = "요청 내용이 너무 큽니다.";

    @Bean
    public FilterRegistrationBean<SizeLimit> requestSizeLimit(ObjectMapper json) {
        FilterRegistrationBean<SizeLimit> bean = new FilterRegistrationBean<>(new SizeLimit(json));
        bean.setOrder(Ordered.HIGHEST_PRECEDENCE + 10);
        return bean;
    }

    static final class SizeLimit extends OncePerRequestFilter {
        private final ObjectMapper json;

        SizeLimit(ObjectMapper json) {
            this.json = json;
        }

        @Override
        protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
            String type = request.getContentType();
            if (type != null && type.regionMatches(true, 0, "multipart/", 0, "multipart/".length())) {
                chain.doFilter(request, response);
                return;
            }
            // 주소의 검색값 등에 NUL(%00)이 있으면 400 — DB가 저장·비교하지 못해 500이 나지 않게
            for (String[] values : request.getParameterMap().values()) {
                for (String v : values) {
                    if (v != null && v.indexOf('\0') >= 0) {
                        writeError(response, HttpServletResponse.SC_BAD_REQUEST, "요청 형식이 올바르지 않습니다.");
                        return;
                    }
                }
            }
            if (request.getContentLengthLong() > MAX_BODY_BYTES) {
                writeError(response, HttpServletResponse.SC_REQUEST_ENTITY_TOO_LARGE, TOO_LARGE);
                return;
            }
            chain.doFilter(new Limited(request), response);
        }

        private void writeError(HttpServletResponse response, int status, String message) throws IOException {
            response.setStatus(status);
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setCharacterEncoding("UTF-8");
            json.writeValue(response.getOutputStream(), ErrorBody.of(message));
        }
    }

    /** 본문을 읽으면서 한도를 넘으면 오류 — 컨트롤러에서는 400(요청 형식)으로 끝난다 */
    private static final class Limited extends HttpServletRequestWrapper {
        Limited(HttpServletRequest request) {
            super(request);
        }

        @Override
        public ServletInputStream getInputStream() throws IOException {
            return new CountingStream(super.getInputStream());
        }
    }

    private static final class CountingStream extends ServletInputStream {
        private final ServletInputStream in;
        private long count;

        CountingStream(ServletInputStream in) {
            this.in = in;
        }


        private void add(long n) throws IOException {
            count += n;
            if (count > MAX_BODY_BYTES) throw new IOException(TOO_LARGE);
        }

        @Override
        public int read() throws IOException {
            int b = in.read();
            if (b >= 0) add(1);
            return b;
        }

        @Override
        public int read(byte[] buf, int off, int len) throws IOException {
            int n = in.read(buf, off, len);
            if (n > 0) add(n);
            return n;
        }

        @Override
        public boolean isFinished() { return in.isFinished(); }
        @Override
        public boolean isReady() { return in.isReady(); }
        @Override
        public void setReadListener(ReadListener listener) { in.setReadListener(listener); }
    }
}
