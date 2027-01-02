package com.restaurant.ai_service.tools;

import com.restaurant.ai_service.security.CookieOrHeaderBearerTokenResolver;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

@Component
public class AccessTokenHolder {

    private static final ThreadLocal<String> OVERRIDE = new ThreadLocal<>();

    private final HttpServletRequest request;
    private final CookieOrHeaderBearerTokenResolver bearerTokenResolver;

    public AccessTokenHolder(
            HttpServletRequest request,
            CookieOrHeaderBearerTokenResolver bearerTokenResolver
    ) {
        this.request = request;
        this.bearerTokenResolver = bearerTokenResolver;
    }

    public void useBearer(String bearerHeader) {
        OVERRIDE.set(bearerHeader);
    }

    public void clearOverride() {
        OVERRIDE.remove();
    }

    public String bearerHeader() {
        String reactiveBearer = AiRequestContext.current()
                .map(AiRequestContext::bearerHeader)
                .orElse(null);
        if (reactiveBearer != null && !reactiveBearer.isBlank()) {
            return reactiveBearer;
        }
        String override = OVERRIDE.get();
        if (override != null && !override.isBlank()) {
            return override;
        }
        if (!(RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes)) {
            return null;
        }
        String token = bearerTokenResolver.resolve(request);
        if (token == null || token.isBlank()) {
            return null;
        }
        return "Bearer " + token;
    }
}
