import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const files = [
  ...fs.readdirSync(path.join(__dirname, "..", "src")).map(f => path.join(__dirname, "..", "src", f)),
  ...fs.readdirSync(path.join(__dirname, "..", "tests")).map(f => path.join(__dirname, "..", "tests", f))
];

let exitCode = 0;
for (const file of files) {
  if (path.extname(file) !== ".js") continue;
  try {
    fs.accessSync(file);
    console.log(`Checking ${file}...`);
  } catch (e) {
    console.error(`Error accessing ${file}: ${e.message}`);
    exitCode = 1;
  }
}

process.exit(exitCode);
