package com.restaurant.ai_service.tools;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

final class CompactJson {

    private static final Set<String> STOP_WORDS = Set.of(
            "the", "and", "for", "with", "from", "that", "this", "dish", "dishes",
            "food", "menu", "item", "items", "bole", "branch", "please", "about"
    );

    private CompactJson() {
    }

    static String branches(ObjectMapper mapper, String body) {
        try {
            JsonNode content = mapper.readTree(body).path("content");
            ArrayNode compact = mapper.createArrayNode();
            if (content.isArray()) {
                for (JsonNode branch : content) {
                    ObjectNode item = mapper.createObjectNode();
                    copy(item, branch, "branchId", "branchName", "city", "openTime", "closeTime", "active", "occupancyLevel");
                    compact.add(item);
                }
            }
            return mapper.writeValueAsString(compact);
        } catch (Exception exception) {
            return body;
        }
    }

    static String branch(ObjectMapper mapper, String body) {
        try {
            JsonNode branch = mapper.readTree(body);
            ObjectNode item = mapper.createObjectNode();
            copy(item, branch, "branchId", "branchName", "city", "address", "openTime", "closeTime", "active", "occupancyLevel", "deliveryEnabled");
            return mapper.writeValueAsString(item);
        } catch (Exception exception) {
            return body;
        }
    }

    static String menu(ObjectMapper mapper, String body) {
        return filterMenu(mapper, body, false);
    }

    static String vegetarianMenu(ObjectMapper mapper, String body) {
        return filterMenu(mapper, body, true);
    }

    static String searchMenu(ObjectMapper mapper, String body, String query) {
        try {
            JsonNode menu = mapper.readTree(body);
            List<String> terms = searchTerms(query);
            ArrayNode exact = mapper.createArrayNode();
            ArrayNode partial = mapper.createArrayNode();
            if (menu.isArray()) {
                for (JsonNode itemNode : menu) {
                    String haystack = menuHaystack(itemNode);
                    ObjectNode item = mapper.createObjectNode();
                    copy(item, itemNode, "name", "description", "categoryName", "price", "vegetarian", "spicy", "available");
                    if (terms.isEmpty() || terms.stream().allMatch(haystack::contains)) {
                        exact.add(item);
                    } else if (terms.stream().anyMatch(haystack::contains)) {
                        partial.add(item);
                    }
                }
            }
            ArrayNode selected = exact.isEmpty() ? partial : exact;
            if (selected.size() > 10) {
                ArrayNode capped = mapper.createArrayNode();
                for (int i = 0; i < 10; i++) {
                    ObjectNode node = (ObjectNode) selected.get(i);
                    node.remove("description");
                    capped.add(node);
                }
                return mapper.writeValueAsString(capped);
            }
            return mapper.writeValueAsString(selected);
        } catch (Exception exception) {
            return body;
        }
    }

    private static List<String> searchTerms(String query) {
        if (query == null || query.isBlank()) {
            return List.of();
        }
        List<String> terms = new ArrayList<>();
        for (String token : query.toLowerCase().split("[^a-z0-9]+")) {
            if (token.length() < 3 || STOP_WORDS.contains(token)) {
                continue;
            }
            terms.add(token);
        }
        return terms;
    }

    private static String menuHaystack(JsonNode itemNode) {
        StringBuilder haystack = new StringBuilder();
        haystack.append(itemNode.path("name").asText("")).append(' ')
                .append(itemNode.path("description").asText("")).append(' ')
                .append(itemNode.path("categoryName").asText(""));
        if (itemNode.path("spicy").asBoolean(false)) {
            haystack.append(" spicy");
        }
        if (itemNode.path("vegetarian").asBoolean(false)) {
            haystack.append(" vegetarian fasting");
        }
        return haystack.toString().toLowerCase();
    }

    private static String filterMenu(ObjectMapper mapper, String body, boolean vegetarianOnly) {
        try {
            JsonNode menu = mapper.readTree(body);
            if (!menu.isArray()) {
                return body;
            }
            java.util.Map<String, List<String>> byCategory = new java.util.LinkedHashMap<>();
            for (JsonNode itemNode : menu) {
                if (vegetarianOnly && !itemNode.path("vegetarian").asBoolean(false)) {
                    continue;
                }
                String category = itemNode.path("categoryName").asText("Menu");
                StringBuilder entry = new StringBuilder(itemNode.path("name").asText(""));
                if (itemNode.has("price")) {
                    entry.append(" (").append(itemNode.path("price").asText()).append(" ETB");
                    if (!vegetarianOnly && itemNode.path("vegetarian").asBoolean(false)) {
                        entry.append(", veg");
                    }
                    if (itemNode.path("spicy").asBoolean(false)) {
                        entry.append(", spicy");
                    }
                    if (!itemNode.path("available").asBoolean(true)) {
                        entry.append(", UNAVAILABLE");
                    }
                    entry.append(')');
                }
                byCategory.computeIfAbsent(category, ignored -> new ArrayList<>()).add(entry.toString());
            }
            if (byCategory.isEmpty()) {
                return "[]";
            }
            StringBuilder out = new StringBuilder();
            for (var categoryEntry : byCategory.entrySet()) {
                if (out.length() > 0) {
                    out.append('\n');
                }
                out.append(categoryEntry.getKey()).append(": ")
                        .append(String.join("; ", categoryEntry.getValue()));
            }
            return out.toString();
        } catch (Exception exception) {
            return body;
        }
    }

    static String orders(ObjectMapper mapper, String body) {
        try {
            JsonNode root = mapper.readTree(body);
            JsonNode content = root.has("content") ? root.path("content") : root;
            ArrayNode compact = mapper.createArrayNode();
            if (content.isArray()) {
                for (JsonNode order : content) {
                    compact.add(orderSummary(mapper, order));
                }
                return mapper.writeValueAsString(compact);
            }
            if (root.has("id")) {
                return mapper.writeValueAsString(orderSummary(mapper, root));
            }
            return body;
        } catch (Exception exception) {
            return body;
        }
    }

    private static ObjectNode orderSummary(ObjectMapper mapper, JsonNode order) {
        ObjectNode item = mapper.createObjectNode();
        copy(item, order, "id", "branchId", "fulfillmentType", "status", "paymentStatus", "total", "createdAt");
        return item;
    }

    private static void copy(ObjectNode target, JsonNode source, String... fields) {
        for (String field : fields) {
            if (source.has(field)) {
                target.set(field, source.get(field));
            }
        }
    }
}
