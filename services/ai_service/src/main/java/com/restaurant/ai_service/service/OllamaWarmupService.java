package com.restaurant.ai_service.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.Executor;

@Component
@ConditionalOnProperty(name = "ai.ollama.warmup.enabled", havingValue = "true", matchIfMissing = true)
public class OllamaWarmupService {

    private static final Logger log = LoggerFactory.getLogger(OllamaWarmupService.class);

    private final RestClient ollamaClient;
    private final Executor aiStreamExecutor;
    private final String model;
    private final String keepAlive;

    public OllamaWarmupService(
            RestClient.Builder restClientBuilder,
            @Qualifier("aiStreamExecutor") Executor aiStreamExecutor,
            @Value("${spring.ai.ollama.base-url:http://localhost:11434}") String baseUrl,
            @Value("${spring.ai.ollama.chat.model:llama3.2:3b}") String model,
            @Value("${spring.ai.ollama.chat.keep-alive:-1m}") String keepAlive
    ) {
        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build();
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(Duration.ofMinutes(3));
        this.ollamaClient = restClientBuilder.clone()
                .baseUrl(baseUrl)
                .requestFactory(requestFactory)
                .build();
        this.aiStreamExecutor = aiStreamExecutor;
        this.model = model;
        this.keepAlive = keepAlive;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void warmUpOnStartup() {
        aiStreamExecutor.execute(this::warmUpWithRetry);
    }

    private void warmUpWithRetry() {
        for (int attempt = 1; attempt <= 5; attempt++) {
            try {
                long startNs = System.nanoTime();
                ollamaClient.post()
                        .uri("/api/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(Map.of("model", model, "keep_alive", keepAlive))
                        .retrieve()
                        .toBodilessEntity();
                long elapsedMs = (System.nanoTime() - startNs) / 1_000_000;
                log.info("Ollama model {} warmed up in {} ms (keepAlive={})", model, elapsedMs, keepAlive);
                return;
            } catch (Exception exception) {
                log.warn("Ollama warmup attempt {}/5 for model {} failed: {}", attempt, model, exception.getMessage());
                if (attempt < 5) {
                    try {
                        Thread.sleep(attempt * 5_000L);
                    } catch (InterruptedException interrupted) {
                        Thread.currentThread().interrupt();
                        return;
                    }
                }
            }
        }
    }
}

