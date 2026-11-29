package br.com.senac.backend.utils;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;

@Component
public class JwtUtil {

    private final SecretKey key;
    private static final Integer HOURS_EXPIRATION = 8;
    private static final Integer DAYS_EXPIRATION_REMEMBER = 30;

    public JwtUtil(@Value("${JWT_SECRET}") String secret) {
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
    }


    public String generateToken(Integer accountId, String email, String role) {
        return generateToken(accountId, email, role, false);
    }

    // remember = true ("manter conectado") vale 30 dias; senão, 8 horas
    public String generateToken(Integer accountId, String email, String role, boolean remember) {
        Instant now = Instant.now();
        Instant expiration = remember
                ? now.plus(DAYS_EXPIRATION_REMEMBER, ChronoUnit.DAYS)
                : now.plus(HOURS_EXPIRATION, ChronoUnit.HOURS);
        return Jwts.builder()
                .subject(String.valueOf(accountId))
                .claim("email", email)
                .claim("role", role)
                .issuedAt(Date.from(now))
                .expiration(Date.from(expiration))
                .signWith(key)
                .compact();
    }

    public Claims validateToken(String token) {
        try {
            return Jwts.parser()
                    .verifyWith(key)
                    .build()
                    .parseSignedClaims(token)
                    .getPayload();
        } catch (JwtException | IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid or expired token");
        }
    }
}
