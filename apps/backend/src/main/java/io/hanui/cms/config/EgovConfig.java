package io.hanui.cms.config;

import org.egovframe.rte.fdl.cmmn.trace.LeaveaTrace;
import org.egovframe.rte.fdl.cmmn.trace.manager.TraceHandlerService;
import org.springframework.beans.factory.config.BeanFactoryPostProcessor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * 전자정부 실행환경 기본 클래스가 이름으로 찾는 빈.
 * - EgovAbstractMapper: "sqlSession"(SqlSessionFactory) — MyBatis 자동 구성 빈(sqlSessionFactory)에 별칭을 붙인다.
 * - EgovAbstractServiceImpl: "leaveaTrace", "messageSource"(스프링 부트 기본 제공).
 */
@Configuration
public class EgovConfig {

    @Bean
    public static BeanFactoryPostProcessor sqlSessionAlias() {
        return beanFactory -> beanFactory.registerAlias("sqlSessionFactory", "sqlSession");
    }

    @Bean
    public LeaveaTrace leaveaTrace() {
        LeaveaTrace trace = new LeaveaTrace();
        trace.setTraceHandlerServices(new TraceHandlerService[0]);
        return trace;
    }
}
