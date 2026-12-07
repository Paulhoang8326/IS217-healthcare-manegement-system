package authcontract;

import java.nio.file.Files;
import java.nio.file.Path;
import java.lang.reflect.Field;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.springframework.boot.SpringApplication;
import org.springframework.aop.framework.Advised;
import com.healthcare.backend.HealthcareBackendApplication;
import com.healthcare.backend.service.AuthService;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdTokenVerifier;
import com.google.api.client.http.*;
import com.google.api.client.json.gson.GsonFactory;

/** External test bootstrap. Original Java sources and production beans are unchanged. */
public class JavaContract {
    public static void main(String[] args) throws Exception {
        var context = SpringApplication.run(HealthcareBackendApplication.class, args);
        Object service = context.getBean(AuthService.class);
        while (service instanceof Advised proxy) service = proxy.getTargetSource().getTarget();
        String certificate = Files.readString(Path.of(System.getenv("AUTH_CONTRACT_CERT")));
        String certificates = GsonFactory.getDefaultInstance().toString(Map.of("auth-contract-key", certificate));
        HttpTransport transport = new HttpTransport() {
            @Override protected LowLevelHttpRequest buildRequest(String method, String url) {
                return new LowLevelHttpRequest() {
                    @Override public void addHeader(String name, String value) {}
                    @Override public LowLevelHttpResponse execute() {
                        return new LowLevelHttpResponse() {
                            @Override public java.io.InputStream getContent() { return new ByteArrayInputStream(certificates.getBytes(StandardCharsets.UTF_8)); }
                            @Override public String getContentEncoding() { return null; }
                            @Override public long getContentLength() { return certificates.getBytes(StandardCharsets.UTF_8).length; }
                            @Override public String getContentType() { return "application/json"; }
                            @Override public String getStatusLine() { return "HTTP/1.1 200 OK"; }
                            @Override public int getStatusCode() { return 200; }
                            @Override public String getReasonPhrase() { return "OK"; }
                            @Override public int getHeaderCount() { return 1; }
                            @Override public String getHeaderName(int index) { return "Cache-Control"; }
                            @Override public String getHeaderValue(int index) { return "public, max-age=3600"; }
                        };
                    }
                };
            }
        };
        var verifier = new GoogleIdTokenVerifier.Builder(transport, GsonFactory.getDefaultInstance())
            .setAudience(List.of("auth-contract-client")).build();
        Field field = service.getClass().getDeclaredField("googleIdTokenVerifier");
        field.setAccessible(true);
        field.set(service, verifier);
        System.out.println("AUTH_CONTRACT_READY baseline=b5c002bb6bea2e2af8ceb3c7823bb2d1eabee3c8; Google certificates fixture, real verifier");
    }
}
