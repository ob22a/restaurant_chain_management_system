package com.restaurant.ai_service.tools;

import com.restaurant.ai_service.dto.ToolCallRecord;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import tools.jackson.databind.ObjectMapper;

@Component
public class DownstreamApiClient {

    private final AccessTokenHolder accessTokenHolder;
    private final ToolCallRecorder toolCallRecorder;
    private final ObjectMapper objectMapper;

    public DownstreamApiClient(
            AccessTokenHolder accessTokenHolder,
            ToolCallRecorder toolCallRecorder,
            ObjectMapper objectMapper
    ) {
        this.accessTokenHolder = accessTokenHolder;
        this.toolCallRecorder = toolCallRecorder;
        this.objectMapper = objectMapper;
    }

    public String get(RestClient client, String uri, String toolName, String arguments) {
        AiRequestContext.current().ifPresent(ctx -> ctx.notifyStatus(statusLabel(toolName)));
        long start = System.currentTimeMillis();
        try {
            RestClient.RequestHeadersSpec<?> spec = client.get().uri(uri);
            String bearer = accessTokenHolder.bearerHeader();
            if (bearer != null) {
                spec = spec.header(HttpHeaders.AUTHORIZATION, bearer);
            }
            String body = spec.retrieve().body(String.class);
            String result = body == null ? "{}" : body;
            toolCallRecorder.record(new ToolCallRecord(
                    toolName,
                    arguments,
                    "OK",
                    summarize(compactForDisplay(toolName, arguments, result)),
                    System.currentTimeMillis() - start
            ));
            return result;
        } catch (RestClientResponseException exception) {
            String detail = exception.getStatusCode().value() + " " + exception.getResponseBodyAsString();
            toolCallRecorder.record(new ToolCallRecord(
                    toolName,
                    arguments,
                    "ERROR",
                    summarize(detail),
                    System.currentTimeMillis() - start
            ));
            return "{\"status\":\"ERROR\",\"detail\":\"" + escape(detail) + "\"}";
        } catch (Exception exception) {
            toolCallRecorder.record(new ToolCallRecord(
                    toolName,
                    arguments,
                    "UNAVAILABLE",
                    summarize(exception.getMessage()),
                    System.currentTimeMillis() - start
            ));
            return "{\"status\":\"UNAVAILABLE\",\"detail\":\"" + escape(exception.getMessage()) + "\"}";
        }
    }

    public void recordComputed(String toolName, String arguments, String status, String summary, long durationMs) {
        toolCallRecorder.record(new ToolCallRecord(toolName, arguments, status, summarize(summary), durationMs));
    }

    private String statusLabel(String toolName) {
        return switch (toolName) {
            case "listBranches", "getBranch" -> "Checking branches...";
            case "getBranchMenu", "listVegetarianMenuItems", "findMenuItems" -> "Searching the live menu...";
            case "listMyOrders", "getMyOrder" -> "Checking your orders...";
            case "listStaffOrders", "getStaffOrder", "summarizeStaffOrdersSource" -> "Checking kitchen orders...";
            default -> "Looking up live restaurant data...";
        };
    }

    private String compactForDisplay(String toolName, String arguments, String body) {
        return switch (toolName) {
            case "listBranches" -> CompactJson.branches(objectMapper, body);
            case "getBranch" -> CompactJson.branch(objectMapper, body);
            case "getBranchMenu" -> CompactJson.menu(objectMapper, body);
            case "listVegetarianMenuItems" -> CompactJson.vegetarianMenu(objectMapper, body);
            case "findMenuItems" -> CompactJson.searchMenu(objectMapper, body, queryFrom(arguments));
            case "listMyOrders", "getMyOrder", "listStaffOrders", "getStaffOrder", "summarizeStaffOrdersSource" ->
                    CompactJson.orders(objectMapper, body);
            default -> body;
        };
    }

    private String queryFrom(String arguments) {
        if (arguments == null) {
            return "";
        }
        int index = arguments.indexOf("query=");
        return index < 0 ? arguments : arguments.substring(index + 6);
    }

    private String summarize(String value) {
        if (value == null) {
            return "";
        }
        String compact = value.replaceAll("\\s+", " ").trim();
        if (compact.length() <= 180) {
            return compact;
        }
        return compact.substring(0, 177) + "...";
    }

    private String escape(String value) {
        if (value == null) {
            return "";
        }
        return value.replace("\\", "\\\\").replace("\"", "'");
    }
}
