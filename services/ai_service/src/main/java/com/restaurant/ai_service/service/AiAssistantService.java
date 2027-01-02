package com.restaurant.ai_service.service;

import com.restaurant.ai_service.dto.AiChatMessage;
import com.restaurant.ai_service.dto.AiChatRequest;
import com.restaurant.ai_service.dto.AiQueryRequest;
import com.restaurant.ai_service.dto.AiQueryResponse;
import com.restaurant.ai_service.dto.ToolCallRecord;
import com.restaurant.ai_service.exception.ServiceUnavailableException;
import com.restaurant.ai_service.security.JwtUsers;
import com.restaurant.ai_service.tools.AccessTokenHolder;
import com.restaurant.ai_service.tools.AiRequestContext;
import com.restaurant.ai_service.tools.CustomerOrderTools;
import com.restaurant.ai_service.tools.RestaurantTools;
import com.restaurant.ai_service.tools.StaffOrderTools;
import com.restaurant.ai_service.tools.ToolCallRecorder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import reactor.core.Disposable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class AiAssistantService {

    private static final Logger log = LoggerFactory.getLogger(AiAssistantService.class);

    private static final List<String> DISH_KEYWORDS = List.of(
            "kitfo", "chechebsa", "shiro", "doro", "tibs", "firfir", "beyaynetu",
            "fetira", "ful", "dulet", "ayib", "gomen", "misir", "injera", "fasolia",
            "alicha", "fitfit", "tegamino", "timatim", "salad", "pizza", "burger",
            "pasta", "fish", "coffee", "tea", "juice", "omelet", "pancake", "spicy"
    );

    private static final List<String> ORDER_STATUSES = List.of(
            "PENDING", "CONFIRMED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "DELIVERED", "COMPLETED", "CANCELLED"
    );

    private static final Pattern ORDER_ID_PATTERN = Pattern.compile("\\border\\s*#?(\\d+)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern BRANCH_MENTION_PATTERN = Pattern.compile(
            "\\b(branch|branches|location|locations|where|hours|open|close|occupancy|busy|active|paused|near|addis|ababa|weyra|bole|kazanchis|piassa|cmc|sarbet|bethel|gerji)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private final ChatClient chatClient;
    private final RestaurantTools restaurantTools;
    private final CustomerOrderTools customerOrderTools;
    private final StaffOrderTools staffOrderTools;
    private final ToolCallRecorder toolCallRecorder;
    private final AccessTokenHolder accessTokenHolder;
    private final ObjectMapper objectMapper;
    private final Executor aiStreamExecutor;
    private final String model;

    public AiAssistantService(
            ChatClient chatClient,
            RestaurantTools restaurantTools,
            CustomerOrderTools customerOrderTools,
            StaffOrderTools staffOrderTools,
            ToolCallRecorder toolCallRecorder,
            AccessTokenHolder accessTokenHolder,
            ObjectMapper objectMapper,
            Executor aiStreamExecutor,
            @Value("${spring.ai.ollama.chat.model:qwen2.5:1.5b}") String model
    ) {
        this.chatClient = chatClient;
        this.restaurantTools = restaurantTools;
        this.customerOrderTools = customerOrderTools;
        this.staffOrderTools = staffOrderTools;
        this.toolCallRecorder = toolCallRecorder;
        this.accessTokenHolder = accessTokenHolder;
        this.objectMapper = objectMapper;
        this.aiStreamExecutor = aiStreamExecutor;
        this.model = model;
    }

    public AiQueryResponse answer(Jwt jwt, AiQueryRequest request) {
        String role = JwtUsers.role(jwt);
        toolCallRecorder.start();
        long startNs = System.nanoTime();
        try {
            String answer = respond(role, request.question(), List.of());
            List<ToolCallRecord> records = toolCallRecorder.records();
            long durationMs = (System.nanoTime() - startNs) / 1_000_000;
            logConversation(role, request.question(), answer, records, durationMs, MDC.get("traceId"));
            return new AiQueryResponse(
                    request.question(),
                    answer,
                    model,
                    records,
                    durationMs
            );
        } catch (Exception exception) {
            log.warn("AI query failed role={} error={}", role, exception.getMessage(), exception);
            throw new ServiceUnavailableException("The assistant could not reach the language model");
        } finally {
            toolCallRecorder.stop();
        }
    }

    public SseEmitter stream(Jwt jwt, AiChatRequest request) {
        SseEmitter emitter = createEmitter();
        String role = JwtUsers.role(jwt);
        String bearer = accessTokenHolder.bearerHeader();
        String traceId = MDC.get("traceId");
        String spanId = MDC.get("spanId");

        if (RestaurantTopicGuard.isGreetingOrHelp(request.question())) {
            aiStreamExecutor.execute(() -> streamStaticReply(
                    role, request.question(), RestaurantTopicGuard.GREETING_REPLY, emitter, traceId, spanId
            ));
            return emitter;
        }

        if (RestaurantTopicGuard.shouldRefuse(request.question())) {
            aiStreamExecutor.execute(() -> streamStaticReply(
                    role, request.question(), RestaurantTopicGuard.REFUSAL, emitter, traceId, spanId
            ));
            return emitter;
        }

        AiRequestContext requestContext = new AiRequestContext(
                bearer,
                statusText -> sendSafe(emitter, "status", Map.of("text", statusText))
        );

        long startNs = System.nanoTime();
        StringBuilder fullAnswer = new StringBuilder();
        AtomicBoolean finished = new AtomicBoolean(false);
        AtomicReference<Disposable> subscriptionRef = new AtomicReference<>();

        emitter.onTimeout(() -> {
            if (finished.compareAndSet(false, true)) {
                dispose(subscriptionRef.get());
                emitter.complete();
            }
        });
        emitter.onCompletion(() -> {
            finished.set(true);
            dispose(subscriptionRef.get());
        });
        emitter.onError(ignored -> {
            finished.set(true);
            dispose(subscriptionRef.get());
        });

        aiStreamExecutor.execute(() -> {
            if (!sendSafe(emitter, "status", Map.of("text", "Looking up live restaurant data..."))) {
                finished.set(true);
                return;
            }
            try {
                String liveContext = gatherLiveContextInContext(role, request.question(), requestContext);
                ChatClient.ChatClientRequestSpec promptSpec = buildPromptSpec(
                        role,
                        request.question(),
                        request.history(),
                        liveContext
                );

                Disposable subscription = promptSpec
                        .stream()
                        .content()
                        .contextWrite(ctx -> ctx.put(AiRequestContext.CONTEXT_KEY, requestContext))
                        .subscribe(
                                token -> {
                                    if (finished.get() || token == null || token.isEmpty()) {
                                        return;
                                    }
                                    fullAnswer.append(token);
                                    if (!sendSafe(emitter, "token", Map.of("text", token))) {
                                        finished.set(true);
                                        dispose(subscriptionRef.get());
                                    }
                                },
                                error -> {
                                    if (finished.compareAndSet(false, true)) {
                                        withMdc(traceId, spanId, () -> log.warn(
                                                "AI stream failed role={} traceId={} error={}",
                                                role,
                                                traceId,
                                                error.getMessage(),
                                                error
                                        ));
                                        sendSafe(emitter, "error", Map.of("text", "The assistant could not reach the language model"));
                                        emitter.complete();
                                    }
                                },
                                () -> {
                                    if (finished.compareAndSet(false, true)) {
                                        long durationMs = (System.nanoTime() - startNs) / 1_000_000;
                                        String answer = fullAnswer.toString();
                                        List<ToolCallRecord> records = requestContext.records();
                                        withMdc(traceId, spanId, () -> logConversation(
                                                role,
                                                request.question(),
                                                answer,
                                                records,
                                                durationMs,
                                                traceId
                                        ));
                                        sendDone(emitter, request.question(), answer, records, durationMs);
                                        emitter.complete();
                                    }
                                }
                        );
                subscriptionRef.set(subscription);
                if (finished.get()) {
                    subscription.dispose();
                }
            } catch (Exception exception) {
                if (finished.compareAndSet(false, true)) {
                    withMdc(traceId, spanId, () -> log.warn(
                            "AI stream setup failed role={} traceId={} error={}",
                            role,
                            traceId,
                            exception.getMessage(),
                            exception
                    ));
                    sendSafe(emitter, "error", Map.of("text", "The assistant could not reach the language model"));
                    emitter.complete();
                }
            }
        });
        return emitter;
    }

    protected SseEmitter createEmitter() {
        return new SseEmitter(Duration.ofMinutes(5).toMillis());
    }

    private String respond(String role, String question, List<AiChatMessage> history) {
        if (RestaurantTopicGuard.isGreetingOrHelp(question)) {
            return RestaurantTopicGuard.GREETING_REPLY;
        }
        if (RestaurantTopicGuard.shouldRefuse(question)) {
            return RestaurantTopicGuard.REFUSAL;
        }
        String liveContext = gatherLiveContext(role, question);
        String answer = buildPromptSpec(role, question, history, liveContext)
                .call()
                .content();
        return answer == null ? "" : answer;
    }

    private ChatClient.ChatClientRequestSpec buildPromptSpec(
            String role,
            String question,
            List<AiChatMessage> history,
            String liveContext
    ) {
        boolean grounded = liveContext != null && !liveContext.isBlank();
        String userContent = grounded
                ? "LIVE RESTAURANT DATA (fetched now from Ferfer Tera APIs):\n" + liveContext
                + "\n\nUser question: " + question
                : question;
        ChatClient.ChatClientRequestSpec spec = chatClient.prompt()
                .system(systemPrompt(role, grounded))
                .messages(historyMessages(history))
                .user(userContent);
        if (!grounded) {
            spec = spec.tools(toolsFor(role));
        }
        return spec;
    }

    private String gatherLiveContextInContext(String role, String question, AiRequestContext context) {
        AiRequestContext.bind(context);
        try {
            return gatherLiveContext(role, question);
        } finally {
            AiRequestContext.clear();
        }
    }

    private String gatherLiveContext(String role, String question) {
        if (question == null || question.isBlank()) {
            return "";
        }
        String normalized = question.toLowerCase(Locale.ROOT);
        StringBuilder context = new StringBuilder();

        boolean mentionsBranch = BRANCH_MENTION_PATTERN.matcher(normalized).find();
        boolean mentionsOrder = normalized.contains("order");
        boolean mentionsStatusWord = normalized.contains("pending")
                || normalized.contains("preparing")
                || normalized.contains("ready")
                || normalized.contains("delivered")
                || normalized.contains("cancelled")
                || normalized.contains("kitchen")
                || normalized.contains("summar");
        boolean mentionsVegetarian = normalized.contains("vegetarian")
                || normalized.contains("vegan")
                || normalized.contains("fasting")
                || normalized.contains("tsom");
        boolean mentionsMenu = normalized.contains("menu")
                || normalized.contains("dish")
                || normalized.contains("food")
                || normalized.contains("meal")
                || normalized.contains("eat")
                || normalized.contains("unavailable")
                || normalized.contains("available")
                || normalized.contains("price");
        String dishKeyword = extractDishKeyword(normalized);

        String branchesJson = null;
        Long explicitBranchId = null;
        if (mentionsBranch || mentionsVegetarian || mentionsMenu || dishKeyword != null) {
            branchesJson = restaurantTools.listBranches();
            explicitBranchId = matchBranchId(branchesJson, normalized);
            if (mentionsBranch && isNonEmpty(branchesJson)) {
                context.append("Branches (listBranches):\n").append(branchesJson).append('\n');
            }
        }
        long targetBranchId = explicitBranchId != null ? explicitBranchId : 1L;

        if (mentionsOrder || (!"CUSTOMER".equals(role) && mentionsStatusWord)) {
            appendOrderContext(role, normalized, explicitBranchId, context);
        }

        if (mentionsVegetarian) {
            String vegMenu = restaurantTools.listVegetarianMenuItems(targetBranchId);
            if (isNonEmpty(vegMenu)) {
                context.append("Vegetarian menu for branch ").append(targetBranchId)
                        .append(" (listVegetarianMenuItems):\n").append(vegMenu).append('\n');
            }
        } else if (dishKeyword != null) {
            String matches = restaurantTools.findMenuItems(targetBranchId, dishKeyword);
            if (isNonEmpty(matches)) {
                context.append("Matching dishes for '").append(dishKeyword).append("' at branch ")
                        .append(targetBranchId).append(" (findMenuItems):\n").append(matches).append('\n');
            }
        } else if (mentionsMenu) {
            String menu = restaurantTools.getBranchMenu(targetBranchId);
            if (isNonEmpty(menu)) {
                context.append("Menu for branch ").append(targetBranchId)
                        .append(" (getBranchMenu):\n").append(menu).append('\n');
            }
        }

        return context.toString().trim();
    }

    private void appendOrderContext(
            String role,
            String normalized,
            Long branchId,
            StringBuilder context
    ) {
        if ("CUSTOMER".equals(role)) {
            Matcher idMatcher = ORDER_ID_PATTERN.matcher(normalized);
            if (idMatcher.find()) {
                long orderId = Long.parseLong(idMatcher.group(1));
                String order = customerOrderTools.getMyOrder(orderId);
                if (isNonEmpty(order)) {
                    context.append("Customer order ").append(orderId).append(" (getMyOrder):\n")
                            .append(order).append('\n');
                }
                return;
            }
            String orders = customerOrderTools.listMyOrders();
            if (isNonEmpty(orders)) {
                if ("[]".equals(orders.trim())) {
                    context.append("Customer orders (listMyOrders): [] (this customer currently has 0 orders).\n");
                } else {
                    context.append("Customer orders (listMyOrders):\n").append(orders).append('\n');
                }
            }
            return;
        }

        if ("STAFF".equals(role) || "ADMIN".equals(role)) {
            if (normalized.contains("summar")) {
                String summary = staffOrderTools.summarizeStaffOrders(branchId);
                if (isNonEmpty(summary)) {
                    context.append("Order summary (summarizeStaffOrders):\n").append(summary).append('\n');
                }
                return;
            }
            String status = extractOrderStatus(normalized);
            String orders = staffOrderTools.listStaffOrders(branchId, status);
            if (isNonEmpty(orders)) {
                if ("[]".equals(orders.trim())) {
                    context.append("Staff orders (listStaffOrders): [] (0 matching orders).\n");
                } else {
                    context.append("Staff orders (listStaffOrders):\n").append(orders).append('\n');
                }
            }
        }
    }

    private String extractDishKeyword(String normalized) {
        String withoutBrand = normalized
                .replace("firfir tera", " ")
                .replace("ferfer tera", " ");
        for (String keyword : DISH_KEYWORDS) {
            if (withoutBrand.contains(keyword)) {
                return keyword;
            }
        }
        return null;
    }

    private String extractOrderStatus(String normalized) {
        for (String status : ORDER_STATUSES) {
            if (normalized.contains(status.toLowerCase(Locale.ROOT).replace('_', ' '))
                    || normalized.contains(status.toLowerCase(Locale.ROOT))) {
                return status;
            }
        }
        return null;
    }

    private Long matchBranchId(String branchesJson, String normalizedQuestion) {
        if (!isNonEmpty(branchesJson)) {
            return null;
        }
        try {
            JsonNode array = objectMapper.readTree(branchesJson);
            if (!array.isArray()) {
                return null;
            }
            for (JsonNode branch : array) {
                String name = branch.path("branchName").asText("").toLowerCase(Locale.ROOT);
                for (String part : name.split("[^a-z0-9]+")) {
                    if (part.length() < 3 || "ferfer".equals(part) || "tera".equals(part)) {
                        continue;
                    }
                    if (normalizedQuestion.contains(part)) {
                        return branch.path("branchId").asLong();
                    }
                }
            }
        } catch (Exception ignored) {
            return null;
        }
        return null;
    }

    private static boolean isNonEmpty(String value) {
        return value != null && !value.isBlank();
    }

    private void streamStaticReply(
            String role,
            String question,
            String reply,
            SseEmitter emitter,
            String traceId,
            String spanId
    ) {
        withMdc(traceId, spanId, () -> logConversation(role, question, reply, List.of(), 0L, traceId));
        if (sendSafe(emitter, "token", Map.of("text", reply))) {
            sendDone(emitter, question, reply, List.of(), 0L);
        }
        emitter.complete();
    }

    private void sendDone(
            SseEmitter emitter,
            String question,
            String answer,
            List<ToolCallRecord> records,
            long durationMs
    ) {
        Map<String, Object> done = new LinkedHashMap<>();
        done.put("question", question);
        done.put("answer", answer);
        done.put("model", model);
        done.put("toolCalls", records);
        done.put("durationMs", durationMs);
        sendSafe(emitter, "done", done);
    }

    private void dispose(Disposable subscription) {
        if (subscription != null && !subscription.isDisposed()) {
            subscription.dispose();
        }
    }

    private void withMdc(String traceId, String spanId, Runnable action) {
        if (traceId != null) {
            MDC.put("traceId", traceId);
        }
        if (spanId != null) {
            MDC.put("spanId", spanId);
        }
        try {
            action.run();
        } finally {
            MDC.remove("traceId");
            MDC.remove("spanId");
        }
    }

    private void logConversation(
            String role,
            String question,
            String answer,
            List<ToolCallRecord> records,
            long durationMs,
            String traceId
    ) {
        String resolvedTraceId = traceId;
        if (resolvedTraceId == null || resolvedTraceId.isBlank()) {
            resolvedTraceId = MDC.get("traceId") == null ? "" : MDC.get("traceId");
        }
        log.info("AI role={} durationMs={} traceId={} question={} answer={} tools={}",
                role,
                durationMs,
                resolvedTraceId,
                question,
                answer,
                records);
    }

    private List<Message> historyMessages(List<AiChatMessage> history) {
        if (history == null || history.isEmpty()) {
            return List.of();
        }
        List<Message> messages = new ArrayList<>();
        int start = Math.max(0, history.size() - 6);
        for (AiChatMessage item : history.subList(start, history.size())) {
            if ("assistant".equals(item.role())) {
                if (isPoisonedAssistantMessage(item.content())) {
                    continue;
                }
                messages.add(new AssistantMessage(item.content()));
            } else {
                messages.add(new UserMessage(item.content()));
            }
        }
        return messages;
    }

    private boolean isPoisonedAssistantMessage(String content) {
        if (content == null || content.isBlank()) {
            return true;
        }
        String lower = content.toLowerCase(Locale.ROOT);
        return lower.contains("don't have live data")
                || lower.contains("don't have specific information")
                || lower.contains("check the ferfer tera website")
                || content.equals(RestaurantTopicGuard.REFUSAL);
    }

    private Object[] toolsFor(String role) {
        List<Object> tools = new ArrayList<>();
        tools.add(restaurantTools);
        if ("CUSTOMER".equals(role)) {
            tools.add(customerOrderTools);
        }
        if ("STAFF".equals(role) || "ADMIN".equals(role)) {
            tools.add(staffOrderTools);
        }
        return tools.toArray();
    }

    private String systemPrompt(String role, boolean grounded) {
        String shared = grounded
                ? """
                You are the Ferfer Tera Restaurant assistant. Answer briefly in plain language using ONLY the LIVE RESTAURANT DATA provided in the user message. Prices are in ETB.
                Never invent prices, hours, occupancy, or order statuses. Never tell the user to check the website when live data is provided.
                If live data shows [] for orders, say the user has no orders yet. If a dish search returns [], say no matching dish was found.
                User role: %s.
                """.formatted(role)
                : """
                You are the Ferfer Tera Restaurant assistant. Answer briefly in plain language and ALWAYS call a tool before answering any question about branches, menus, dishes, or orders. Prices are in ETB.
                Never invent prices, hours, occupancy, or order statuses, and never say you lack live data without calling a tool first.
                Default branch is 1 (Bole) unless another branch is asked.
                User role: %s.
                """.formatted(role);
        if ("CUSTOMER".equals(role)) {
            return shared + "Help only with dishes, menus, branch hours, and this customer's own orders. Refuse requests for other customers' or kitchen/admin orders.";
        }
        if ("ADMIN".equals(role)) {
            return shared + "Help administrators with branches, hours, occupancy, active status, menus, and order summaries without inventing customer details.";
        }
        return shared + "Help kitchen staff with branches, menus, and staff-visible order lists or summaries without inventing customer details.";
    }

    private boolean sendSafe(SseEmitter emitter, String event, Object payload) {
        synchronized (emitter) {
            try {
                emitter.send(SseEmitter.event().name(event).data(objectMapper.writeValueAsString(payload)));
                return true;
            } catch (IOException | IllegalStateException exception) {
                return false;
            }
        }
    }
}
