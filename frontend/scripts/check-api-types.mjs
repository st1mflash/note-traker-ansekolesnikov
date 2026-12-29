import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
const directory = await mkdtemp(join(tmpdir(), "listok-types-"));
try {
  const generated = join(directory, "generated.d.ts");
  execFileSync(
    process.execPath,
    [
      "node_modules/openapi-typescript/bin/cli.js",
      "../docs/openapi.json",
      "-o",
      generated,
    ],
    { stdio: "pipe" },
  );
  const [expected, actual] = await Promise.all([
    readFile(generated, "utf8"),
    readFile(resolve("src/api/generated.d.ts"), "utf8"),
  ]);
  if (expected.replaceAll("\r\n", "\n") !== actual.replaceAll("\r\n", "\n")) {
    console.error("API types are stale. Run npm run gen:api.");
    process.exitCode = 1;
  } else console.log("API types are current");
} finally {
  await rm(directory, { recursive: true, force: true });
}
