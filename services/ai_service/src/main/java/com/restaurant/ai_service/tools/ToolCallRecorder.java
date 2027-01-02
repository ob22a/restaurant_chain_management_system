package com.restaurant.ai_service.tools;

import com.restaurant.ai_service.dto.ToolCallRecord;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

@Component
public class ToolCallRecorder {

    private static final ThreadLocal<List<ToolCallRecord>> RECORDS = ThreadLocal.withInitial(ArrayList::new);

    public void start() {
        RECORDS.set(new ArrayList<>());
    }

    public void stop() {
        RECORDS.remove();
    }

    public void record(ToolCallRecord record) {
        AiRequestContext reactiveContext = AiRequestContext.current().orElse(null);
        if (reactiveContext != null) {
            reactiveContext.addRecord(record);
            return;
        }
        RECORDS.get().add(record);
    }

    public List<ToolCallRecord> records() {
        AiRequestContext reactiveContext = AiRequestContext.current().orElse(null);
        if (reactiveContext != null) {
            return reactiveContext.records();
        }
        return List.copyOf(RECORDS.get());
    }
}
