package authcontract;

import java.sql.*;
import java.util.*;
import java.nio.file.*;
import com.google.gson.Gson;
import com.google.gson.GsonBuilder;

/** Allowlisted fixture operations against a dedicated local Oracle test schema only. */
public class OracleFixture {
    private static final Gson JSON = new GsonBuilder().serializeNulls().create();
    public static void main(String[] args) throws Exception {
        // Windows console encoding must not corrupt Vietnamese values in JSON snapshots.
        System.setOut(new java.io.PrintStream(System.out, true, java.nio.charset.StandardCharsets.UTF_8));
        String url = System.getenv("AUTH_CONTRACT_ORACLE_URL");
        String user = System.getenv("AUTH_CONTRACT_ORACLE_USER");
        if (!"jdbc:oracle:thin:@//127.0.0.1:15219/XEPDB1".equals(url) || !"auth_contract".equals(user))
            throw new IllegalStateException("Dedicated Auth contract Oracle schema required");
        try (Connection db = DriverManager.getConnection(url, user, System.getenv("AUTH_CONTRACT_ORACLE_PASSWORD"))) {
            if (args[0].equals("serve")) {
                var input = new java.io.BufferedReader(new java.io.InputStreamReader(System.in, java.nio.charset.StandardCharsets.UTF_8));
                for (String action; (action = input.readLine()) != null;) {
                    System.out.println(JSON.toJson(execute(db, action, args[1])));
                    System.out.flush();
                }
            } else System.out.println(JSON.toJson(execute(db, args[0], args.length > 1 ? args[1] : null)));
        }
    }

    private static List<Map<String,Object>> execute(Connection db, String action, String fixturePath) throws Exception {
            if (action.equals("seed")) {
                try (Statement clean = db.createStatement()) {
                    clean.executeUpdate("DELETE FROM patient WHERE account_id IN (SELECT account_id FROM account WHERE email LIKE '%@auth29.test' OR email LIKE '%.auth29.test')");
                    clean.executeUpdate("DELETE FROM account WHERE email LIKE '%@auth29.test' OR email LIKE '%.auth29.test'");
                    clean.executeUpdate("UPDATE role SET role_name='PATIENT' WHERE role_name='AUTH29_PATIENT'");
                }
                var fixture = JSON.fromJson(Files.readString(Path.of(fixturePath)), Map.class);
                for (Object entry : (List<?>)fixture.get("accounts")) {
                    Map<?,?> row = (Map<?,?>)entry;
                    try (PreparedStatement sql = db.prepareStatement("INSERT INTO account(email,password_hash,google_id,role_id,is_active) VALUES(?,?,?,(SELECT role_id FROM role WHERE role_name=?),?)")) {
                        sql.setString(1,(String)row.get("email")); sql.setString(2,(String)row.get("passwordHash"));
                        sql.setString(3,(String)row.get("googleId")); sql.setString(4,(String)row.get("role"));
                        sql.setInt(5,((Number)row.get("active")).intValue()); sql.executeUpdate();
                    }
                }
            } else if (action.equals("bcrypt-import")) {
                Map<?,?> transfer = JSON.fromJson(Files.readString(Path.of(fixturePath).resolveSibling("bcrypt-transfer.json")), Map.class);
                String email = (String)transfer.get("email");
                String hash = (String)transfer.get("passwordHash");
                if (!"active@auth29.test".equals(email) || hash == null || !hash.matches("\\$2a\\$10\\$[./0-9A-Za-z]{53}"))
                    throw new IllegalArgumentException("Only the active BCrypt test fixture may be updated");
                try (PreparedStatement sql = db.prepareStatement("UPDATE account SET password_hash=? WHERE email=? AND is_active=1")) {
                    sql.setString(1, hash); sql.setString(2, email);
                    if (sql.executeUpdate() != 1) throw new IllegalStateException("BCrypt fixture account not found");
                }
            } else if (action.equals("role-off") || action.equals("role-on")) {
                try (PreparedStatement sql = db.prepareStatement("UPDATE role SET role_name=? WHERE role_name=?")) {
                    sql.setString(1, action.equals("role-off") ? "AUTH29_PATIENT" : "PATIENT");
                    sql.setString(2, action.equals("role-off") ? "PATIENT" : "AUTH29_PATIENT"); sql.executeUpdate();
                }
            } else if (!action.equals("snapshot")) throw new IllegalArgumentException("Unsupported fixture action");
            List<Map<String,Object>> rows = new ArrayList<>();
            try (Statement sql = db.createStatement(); ResultSet result = sql.executeQuery("SELECT a.account_id,a.email,a.password_hash,a.google_id,a.is_active,r.role_name,p.full_name,p.is_active AS patient_active FROM account a JOIN role r ON r.role_id=a.role_id LEFT JOIN patient p ON p.account_id=a.account_id WHERE a.email LIKE '%@auth29.test' OR a.email LIKE '%.auth29.test' ORDER BY a.email")) {
                while(result.next()) {
                    Map<String,Object> row = new LinkedHashMap<>();
                    row.put("id", result.getLong("account_id")); row.put("email",result.getString("email"));
                    row.put("passwordHash",result.getString("password_hash")); row.put("googleId",result.getString("google_id"));
                    row.put("active",result.getInt("is_active")); row.put("role",result.getString("role_name"));
                    row.put("patientName",result.getString("full_name")); row.put("patientActive",result.getObject("patient_active")); rows.add(row);
                }
            }
            return rows;
    }
}
