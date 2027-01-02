package com.restaurant.ai_service.service;

import com.restaurant.ai_service.dto.AiChatMessage;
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
import org.mockito.ArgumentCaptor;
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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class AiAssistantServiceTest {

    @Test
    void streamEmitsTokensIncrementallyAndPropagatesToolContextAcrossThreads() throws Exception {
        ChatClient chatClient = mock(ChatClient.class);
        ChatClient.ChatClientRequestSpec requestSpec = mockRequestSpec();
        ChatClient.StreamResponseSpec streamSpec = mock(ChatClient.StreamResponseSpec.class);

        when(chatClient.prompt()).thenReturn(requestSpec);
        when(requestSpec.stream()).thenReturn(streamSpec);

        AccessTokenHolder tokenHolder = new AccessTokenHolder(
                mock(HttpServletRequest.class),
                mock(CookieOrHeaderBearerTokenResolver.class)
        );
        ToolCallRecorder recorder = new ToolCallRecorder();
        ObjectMapper objectMapper = new ObjectMapper();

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
                Runnable::run,
                "qwen2.5:1.5b"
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

        Jwt jwt = customerJwt();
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
    void streamResolvesBethelBranchAndPreGroundsMenuWithoutPoisonedHistory() throws Exception {
        ChatClient chatClient = mock(ChatClient.class);
        ChatClient.ChatClientRequestSpec requestSpec = mockRequestSpec();
        ChatClient.StreamResponseSpec streamSpec = mock(ChatClient.StreamResponseSpec.class);

        when(chatClient.prompt()).thenReturn(requestSpec);
        when(requestSpec.stream()).thenReturn(streamSpec);
        when(streamSpec.content()).thenReturn(Flux.just("Bethel menu includes Chechebsa."));

        RestaurantTools restaurantTools = mock(RestaurantTools.class);
        when(restaurantTools.listBranches()).thenReturn(
                "[{\"branchId\":1,\"branchName\":\"Ferfer Tera Bole\"},{\"branchId\":6,\"branchName\":\"Ferfer Tera Bethel\"}]"
        );
        when(restaurantTools.getBranchMenu(6L)).thenReturn("Firfir and Breakfast: Chechebsa (280.00 ETB, spicy)");

        List<String> events = new CopyOnWriteArrayList<>();
        CountDownLatch doneLatch = new CountDownLatch(1);
        CapturingSseEmitter capturingEmitter = new CapturingSseEmitter(events, new CopyOnWriteArrayList<>(), doneLatch);

        AiAssistantService service = new AiAssistantService(
                chatClient,
                restaurantTools,
                mock(CustomerOrderTools.class),
                mock(StaffOrderTools.class),
                new ToolCallRecorder(),
                new AccessTokenHolder(mock(HttpServletRequest.class), mock(CookieOrHeaderBearerTokenResolver.class)),
                new ObjectMapper(),
                Runnable::run,
                "qwen2.5:1.5b"
        ) {
            @Override
            protected SseEmitter createEmitter() {
                return capturingEmitter;
            }
        };

        List<AiChatMessage> poisonedHistory = List.of(
                new AiChatMessage("user", "what branches exist"),
                new AiChatMessage("assistant", "I don't have live data on specific branch locations. You can check the Ferfer Tera website.")
        );

        service.stream(customerJwt(), new AiChatRequest("tell me the menu in bethel branch", poisonedHistory));
        assertTrue(doneLatch.await(3, TimeUnit.SECONDS));

        verify(restaurantTools).listBranches();
        verify(restaurantTools).getBranchMenu(6L);

        ArgumentCaptor<String> userCaptor = ArgumentCaptor.forClass(String.class);
        verify(requestSpec).user(userCaptor.capture());
        assertTrue(userCaptor.getValue().contains("Ferfer Tera Bethel"));
        assertTrue(userCaptor.getValue().contains("Chechebsa (280.00 ETB, spicy)"));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<org.springframework.ai.chat.messages.Message>> historyCaptor =
                ArgumentCaptor.forClass(List.class);
        verify(requestSpec).messages(historyCaptor.capture());
        assertFalse(historyCaptor.getValue().stream()
                .anyMatch(msg -> msg.getText() != null && msg.getText().contains("don't have live data")));
    }

    @Test
    void streamHandlesGreetingsAndOffTopicRefusalsWithoutCallingChatClient() throws Exception {
        ChatClient chatClient = mock(ChatClient.class);
        List<String> greetingEvents = new CopyOnWriteArrayList<>();
        CountDownLatch greetingLatch = new CountDownLatch(1);
        CapturingSseEmitter greetingEmitter = new CapturingSseEmitter(greetingEvents, new CopyOnWriteArrayList<>(), greetingLatch);

        List<String> refusalEvents = new CopyOnWriteArrayList<>();
        CountDownLatch refusalLatch = new CountDownLatch(1);
        CapturingSseEmitter refusalEmitter = new CapturingSseEmitter(refusalEvents, new CopyOnWriteArrayList<>(), refusalLatch);

        Executor direct = Runnable::run;
        AiAssistantService service = new AiAssistantService(
                chatClient,
                mock(RestaurantTools.class),
                mock(CustomerOrderTools.class),
                mock(StaffOrderTools.class),
                new ToolCallRecorder(),
                new AccessTokenHolder(mock(HttpServletRequest.class), mock(CookieOrHeaderBearerTokenResolver.class)),
                new ObjectMapper(),
                direct,
                "qwen2.5:1.5b"
        ) {
            private int count;

            @Override
            protected SseEmitter createEmitter() {
                return count++ == 0 ? greetingEmitter : refusalEmitter;
            }
        };

        service.stream(customerJwt(), new AiChatRequest("what can you help me with", List.of()));
        assertTrue(greetingLatch.await(2, TimeUnit.SECONDS));
        assertTrue(String.join("\n", greetingEvents).contains(RestaurantTopicGuard.GREETING_REPLY));

        service.stream(customerJwt(), new AiChatRequest("What is the capital of France?", List.of()));
        assertTrue(refusalLatch.await(2, TimeUnit.SECONDS));
        assertTrue(String.join("\n", refusalEvents).contains(RestaurantTopicGuard.REFUSAL));

        verifyNoInteractions(chatClient);
    }

    private static ChatClient.ChatClientRequestSpec mockRequestSpec() {
        return mock(
                ChatClient.ChatClientRequestSpec.class,
                Mockito.withSettings().defaultAnswer(invocation ->
                        invocation.getMethod().getReturnType().isAssignableFrom(ChatClient.ChatClientRequestSpec.class)
                                ? invocation.getMock()
                                : Mockito.RETURNS_DEFAULTS.answer(invocation))
        );
    }

    private static Jwt customerJwt() {
        return Jwt.withTokenValue("test-jwt-123")
                .header("alg", "HS256")
                .claim("sub", "user-1")
                .claim("role", "CUSTOMER")
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(300))
                .build();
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
