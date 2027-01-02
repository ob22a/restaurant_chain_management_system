package com.restaurant.ai_service.tools;

import com.restaurant.ai_service.dto.ToolCallRecord;
import org.springframework.ai.model.tool.internal.ToolCallReactiveContextHolder;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.function.Consumer;

public final class AiRequestContext {

    public static final String CONTEXT_KEY = AiRequestContext.class.getName();

    private final String bearerHeader;
    private final List<ToolCallRecord> records = Collections.synchronizedList(new ArrayList<>());
    private final Consumer<String> statusListener;

    public AiRequestContext(String bearerHeader, Consumer<String> statusListener) {
        this.bearerHeader = bearerHeader;
        this.statusListener = statusListener;
    }

    public static Optional<AiRequestContext> current() {
        return ToolCallReactiveContextHolder.getContext().getOrEmpty(CONTEXT_KEY);
    }

    public String bearerHeader() {
        return bearerHeader;
    }

    public void addRecord(ToolCallRecord record) {
        records.add(record);
    }

    public List<ToolCallRecord> records() {
        synchronized (records) {
            return List.copyOf(records);
        }
    }

    public void notifyStatus(String status) {
        if (statusListener != null && status != null && !status.isBlank()) {
            statusListener.accept(status);
        }
    }
}
