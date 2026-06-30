import { mkdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

await mkdir("proof", { recursive: true });

const server = spawn(process.execPath, ["scripts/serve.mjs", "dist"], {
  stdio: ["ignore", "pipe", "pipe"],
});

const url = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("Timed out waiting for server")), 8000);
  server.stdout.on("data", (chunk) => {
    const text = chunk.toString();
    const match = text.match(/http:\/\/127\.0\.0\.1:\d+/);
    if (match) {
      clearTimeout(timer);
      resolve(match[0]);
    }
  });
  server.stderr.on("data", (chunk) => process.stderr.write(chunk));
  server.on("exit", (code) => reject(new Error(`Server exited with ${code}`)));
});

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errors = [];
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
page.on("pageerror", (error) => errors.push(error.message));

try {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.screenshot({ path: "proof/title.png" });

  await page.evaluate(() => window.caromDebug.gameplay());
  await page.waitForTimeout(300);
  await page.screenshot({ path: "proof/gameplay.png" });

  const clip = await page.evaluate(async () => {
    window.caromDebug.start("solo");
    const canvas = document.getElementById("game");
    const stream = canvas.captureStream(60);
    const supported = [
      "video/mp4;codecs=avc1.42E01E",
      "video/mp4",
      "video/webm;codecs=vp9",
      "video/webm",
    ].find((type) => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, supported ? { mimeType: supported } : undefined);
    const chunks = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    recorder.start();
    await new Promise((resolve) => setTimeout(resolve, 4600));
    await new Promise((resolve) => {
      recorder.onstop = resolve;
      recorder.stop();
    });
    stream.getTracks().forEach((track) => track.stop());
    const blob = new Blob(chunks, { type: recorder.mimeType || supported || "video/mp4" });
    const buffer = await blob.arrayBuffer();
    let binary = "";
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return { base64: btoa(binary), type: blob.type };
  });
  await writeFile("proof/rally.mp4", Buffer.from(clip.base64, "base64"));
  console.log(`Recorded proof/rally.mp4 as ${clip.type || "browser default video"}`);

  await page.evaluate(() => window.caromDebug.over());
  await page.waitForTimeout(200);
  await page.screenshot({ path: "proof/game-over.png" });

  if (errors.length) throw new Error(`Browser errors:\n${errors.join("\n")}`);
} finally {
  await browser.close();
  server.kill();
}
