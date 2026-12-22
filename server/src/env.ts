// 다른 모듈이 process.env를 읽기 전에 .env를 불러와야 하므로 index.ts에서 가장 먼저 import한다
try {
  process.loadEnvFile();
} catch {
  /* .env 없으면 무시 */
}
