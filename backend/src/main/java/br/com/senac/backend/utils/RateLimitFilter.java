package br.com.senac.backend.utils;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

// Limita, por IP e numa janela de 5 minutos, as rotas mais abusáveis:
//   - POST /auth/login: freia ataque de força bruta na senha
//   - /public/**: freia spam de agendamento e de e-mail de confirmação
// É em memória (um processo só na VM) e "fail-open": qualquer erro aqui deixa o pedido passar,
// para o limitador nunca derrubar o sistema. Roda antes de tudo (HIGHEST_PRECEDENCE).
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RateLimitFilter extends OncePerRequestFilter {

    private static final long WINDOW_MS = 5 * 60 * 1000L;
    private static final int LOGIN_MAX = 10;    // tentativas de login por IP na janela
    private static final int PUBLIC_MAX = 120;  // chamadas às rotas públicas por IP na janela
    private static final int MAX_KEYS = 10_000; // teto de memória: acima disso, faz uma limpeza

    private final ConcurrentHashMap<String, Counter> counters = new ConcurrentHashMap<>();

    private static final class Counter {
        final long windowStart;
        final AtomicInteger count = new AtomicInteger(0);
        Counter(long now) { this.windowStart = now; }
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        try {
            int limit = limitFor(request);
            if (limit > 0 && isOverLimit(bucket(request) + "|" + clientIp(request), limit)) {
                response.setStatus(429);
                response.setHeader("Retry-After", "300");
                response.setContentType("application/json;charset=UTF-8");
                response.getWriter().write(
                        "{\"status\":429,\"error\":\"Too Many Requests\"," +
                        "\"message\":\"Muitas requisições. Tente novamente em alguns minutos.\"}");
                return;
            }
        } catch (Exception ignored) {
            // fail-open: nunca bloquear por falha do próprio limitador
        }
        chain.doFilter(request, response);
    }

    private int limitFor(HttpServletRequest req) {
        if ("OPTIONS".equalsIgnoreCase(req.getMethod())) return 0;
        String p = path(req);
        if (p == null) return 0;
        if ("POST".equalsIgnoreCase(req.getMethod()) && p.startsWith("/auth/login")) return LOGIN_MAX;
        if (p.startsWith("/public/")) return PUBLIC_MAX;
        return 0;
    }

    private String bucket(HttpServletRequest req) {
        String p = path(req);
        return (p != null && p.startsWith("/auth/login")) ? "login" : "public";
    }

    // O backend atrás do nginx recebe o caminho sem /api; cobre também o acesso direto com /api
    private String path(HttpServletRequest req) {
        String uri = req.getRequestURI();
        if (uri == null) return null;
        return uri.startsWith("/api/") ? uri.substring(4) : uri;
    }

    private boolean isOverLimit(String key, int limit) {
        long now = System.currentTimeMillis();
        if (counters.size() > MAX_KEYS) {
            counters.entrySet().removeIf(e -> now - e.getValue().windowStart >= WINDOW_MS);
        }
        Counter c = counters.compute(key, (k, existing) ->
                (existing == null || now - existing.windowStart >= WINDOW_MS) ? new Counter(now) : existing);
        return c.count.incrementAndGet() > limit;
    }

    private String clientIp(HttpServletRequest req) {
        String xff = req.getHeader("X-Forwarded-For");
        if (xff != null && !xff.isBlank()) {
            int comma = xff.indexOf(',');
            return (comma > 0 ? xff.substring(0, comma) : xff).trim();
        }
        String xr = req.getHeader("X-Real-IP");
        if (xr != null && !xr.isBlank()) return xr.trim();
        return req.getRemoteAddr();
    }
}
