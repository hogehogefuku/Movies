package com.example.backend.config;

import jakarta.annotation.PostConstruct;
import java.time.Clock;
import java.time.ZoneId;
import java.util.TimeZone;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class TimeConfig {

    public static final ZoneId TOKYO_ZONE = ZoneId.of("Asia/Tokyo");

    @PostConstruct
    public void initTimeZone() {
        TimeZone.setDefault(TimeZone.getTimeZone(TOKYO_ZONE));
    }

    @Bean
    public Clock clock() {
        return Clock.system(TOKYO_ZONE);
    }
}
