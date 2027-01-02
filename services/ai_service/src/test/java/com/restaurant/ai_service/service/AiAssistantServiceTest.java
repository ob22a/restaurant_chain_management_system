package com.restaurant.ai_service.service;

import com.restaurant.ai_service.dto.AiChatRequest;
import com.restaurant.ai_service.dto.ToolCallRecord;
import com.restaurant.ai_service.security.CookieOrHeaderBearerTokenResolver;
import com.restaurant.ai_service.tools.AccessTokenHolder;
import com.restaurant.ai_service.tools.CustomerOrderTools;
import com.restaurant.ai_service.tools.RestaurantTools;
import com.restaurant.ai_service.tools.StaffOrderTools;
import com.restaurant.ai_service.tools.ToolCallRecorder;
import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.model.tool.internal.ToolCallReactiveContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyEmitter;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;
import tools.jackson.databind.ObjectMapper;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class AiAssistantServiceTest {

    @Test
    void streamEmitsTokensIncrementallyAndPropagatesToolContextAcrossThreads() throws Exception {
        ChatClient chatClient = mock(ChatClient.class);
        ChatClient.ChatClientRequestSpec requestSpec = mock(
                ChatClient.ChatClientRequestSpec.class,
                Mockito.withSettings().defaultAnswer(invocation ->
                        invocation.getMethod().getReturnType().isAssignableFrom(ChatClient.ChatClientRequestSpec.class)
                                ? invocation.getMock()
                                : Mockito.RETURNS_DEFAULTS.answer(invocation))
        );
        ChatClient.StreamResponseSpec streamSpec = mock(ChatClient.StreamResponseSpec.class);

        when(chatClient.prompt()).thenReturn(requestSpec);
        when(requestSpec.stream()).thenReturn(streamSpec);

        AccessTokenHolder tokenHolder = new AccessTokenHolder(
                mock(HttpServletRequest.class),
                mock(CookieOrHeaderBearerTokenResolver.class)
        );
        ToolCallRecorder recorder = new ToolCallRecorder();
        ObjectMapper objectMapper = new ObjectMapper();
        Executor directExecutor = Runnable::run;

        List<String> events = new CopyOnWriteArrayList<>();
        List<Long> eventTimesNs = new CopyOnWriteArrayList<>();
        CountDownLatch doneLatch = new CountDownLatch(1);
        CapturingSseEmitter capturingEmitter = new CapturingSseEmitter(events, eventTimesNs, doneLatch);

        AiAssistantService service = new AiAssistantService(
                chatClient,
                mock(RestaurantTools.class),
                mock(CustomerOrderTools.class),
                mock(StaffOrderTools.class),
                recorder,
                tokenHolder,
                objectMapper,
                directExecutor,
                "llama3.2:3b"
        ) {
            @Override
            protected SseEmitter createEmitter() {
                return capturingEmitter;
            }
        };

        AtomicReference<String> observedBearerOnToolThread = new AtomicReference<>();
        Flux<String> tokenFlux = Flux.deferContextual(ctx ->
                Mono.fromCallable(() -> {
                            ToolCallReactiveContextHolder.setContext(ctx);
                            try {
                                observedBearerOnToolThread.set(tokenHolder.bearerHeader());
                                recorder.record(new ToolCallRecord(
                                        "findMenuItems",
                                        "branchId=1, query=kitfo",
                                        "OK",
                                        "[{\"name\":\"Kitfo\"}]",
                                        12L
                                ));
                            } finally {
                                ToolCallReactiveContextHolder.clearContext();
                            }
                            return "Kitfo ";
                        })
                        .subscribeOn(Schedulers.boundedElastic())
                        .flux()
                        .concatWith(Flux.just("is ", "450 ETB.").delayElements(Duration.ofMillis(50)))
        );
        when(streamSpec.content()).thenReturn(tokenFlux);

        Jwt jwt = Jwt.withTokenValue("test-jwt-123")
                .header("alg", "HS256")
                .claim("sub", "user-1")
                .claim("role", "CUSTOMER")
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(300))
                .build();

        tokenHolder.useBearer("Bearer test-jwt-123");
        try {
            service.stream(jwt, new AiChatRequest("Is kitfo available?", List.of()));
            assertTrue(doneLatch.await(5, TimeUnit.SECONDS));
        } finally {
            tokenHolder.clearOverride();
        }

        assertEquals("Bearer test-jwt-123", observedBearerOnToolThread.get());
        String joined = String.join("\n", events);
        assertTrue(joined.contains("event:status"), joined);
        assertTrue(joined.contains("event:token"), joined);
        assertTrue(joined.contains("\"text\":\"Kitfo \""), joined);
        assertTrue(joined.contains("\"text\":\"is \""), joined);
        assertTrue(joined.contains("\"text\":\"450 ETB.\""), joined);
        assertTrue(joined.contains("event:done"), joined);
        assertTrue(joined.contains("\"answer\":\"Kitfo is 450 ETB.\""), joined);
        assertTrue(joined.contains("\"toolName\":\"findMenuItems\""), joined);

        int firstTokenIdx = indexOfContaining(events, "\"text\":\"Kitfo \"");
        int lastTokenIdx = indexOfContaining(events, "\"text\":\"450 ETB.\"");
        assertTrue(firstTokenIdx >= 0 && lastTokenIdx > firstTokenIdx);
        assertTrue(eventTimesNs.get(lastTokenIdx) - eventTimesNs.get(firstTokenIdx) >= Duration.ofMillis(60).toNanos());
    }

    @Test
    void streamRefusesOffTopicQuestionsWithoutCallingChatClient() throws Exception {
        ChatClient chatClient = mock(ChatClient.class);
        List<String> events = new CopyOnWriteArrayList<>();
        List<Long> eventTimesNs = new CopyOnWriteArrayList<>();
        CountDownLatch doneLatch = new CountDownLatch(1);
        CapturingSseEmitter capturingEmitter = new CapturingSseEmitter(events, eventTimesNs, doneLatch);

        AiAssistantService service = new AiAssistantService(
                chatClient,
                mock(RestaurantTools.class),
                mock(CustomerOrderTools.class),
                mock(StaffOrderTools.class),
                new ToolCallRecorder(),
                new AccessTokenHolder(mock(HttpServletRequest.class), mock(CookieOrHeaderBearerTokenResolver.class)),
                new ObjectMapper(),
                Runnable::run,
                "llama3.2:3b"
        ) {
            @Override
            protected SseEmitter createEmitter() {
                return capturingEmitter;
            }
        };

        Jwt jwt = Jwt.withTokenValue("token")
                .header("alg", "HS256")
                .claim("sub", "user-1")
                .claim("role", "CUSTOMER")
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(300))
                .build();

        service.stream(jwt, new AiChatRequest("What is the capital of France?", List.of()));
        assertTrue(doneLatch.await(2, TimeUnit.SECONDS));
        verifyNoInteractions(chatClient);
        String joined = String.join("\n", events);
        assertTrue(joined.contains(RestaurantTopicGuard.REFUSAL), joined);
        assertTrue(joined.contains("event:done"), joined);
    }

    private static int indexOfContaining(List<String> items, String needle) {
        for (int i = 0; i < items.size(); i++) {
            if (items.get(i).contains(needle)) {
                return i;
            }
        }
        return -1;
    }

    private static class CapturingSseEmitter extends SseEmitter {
        private final List<String> events;
        private final List<Long> times;
        private final CountDownLatch doneLatch;

        CapturingSseEmitter(List<String> events, List<Long> times, CountDownLatch doneLatch) {
            this.events = events;
            this.times = times;
            this.doneLatch = doneLatch;
        }

        @Override
        public void send(SseEventBuilder builder) {
            StringBuilder raw = new StringBuilder();
            for (ResponseBodyEmitter.DataWithMediaType item : builder.build()) {
                raw.append(item.getData());
            }
            events.add(raw.toString());
            times.add(System.nanoTime());
        }

        @Override
        public void complete() {
            doneLatch.countDown();
        }
    }
}
