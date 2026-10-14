package io.hanui.cms.config;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.deser.std.StringDeserializer;
import com.fasterxml.jackson.databind.module.SimpleModule;
import java.io.IOException;
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * JSON 입력 기본 검사 — 글자 값에 NUL(\u0000)이 있으면 400(요청 형식).
 * PostgreSQL은 NUL을 저장하지 못해 그대로 두면 DB 오류(500)가 난다. 모든 입력 칸에 한 번에 적용.
 */
@Configuration
public class JsonConfig {

    @Bean
    public Jackson2ObjectMapperBuilderCustomizer rejectNulCharacters() {
        SimpleModule module = new SimpleModule("hanui-text");
        module.addDeserializer(String.class, new NoNulString());
        return builder -> builder.modulesToInstall(module);
    }

    static final class NoNulString extends StringDeserializer {
        private static final long serialVersionUID = 1L;

        @Override
        public String deserialize(JsonParser p, DeserializationContext ctxt) throws IOException {
            String value = super.deserialize(p, ctxt);
            if (value != null && value.indexOf('\0') >= 0) {
                return (String) ctxt.handleWeirdStringValue(String.class, value, "NUL 문자는 쓸 수 없습니다");
            }
            return value;
        }
    }
}
