import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Tests run against a real PostgreSQL database (TEST_DATABASE_URL).
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});