import type { Backend } from "./store/persist";
import { localStorageBackend } from "./store/persist";

/** 실행 환경 추상화: Tauri 데스크톱 / 브라우저 미리보기 */
export const isDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

let dataDir = "";
export async function getBackend(): Promise<Backend> {
  if (!isDesktop) return localStorageBackend();
  dataDir = await invoke<string>("data_dir");
  return {
    read: (name) => invoke<string | null>("db_read", { name }),
    write: (name, text) => invoke<void>("db_write", { name, text }),
    quarantine: (name, mode) => invoke<string>("db_quarantine", { name, mode }),
    location: () => dataDir,
  };
}

/** 텍스트 파일 내보내기. 데스크톱: 문서\BIDORA 내보내기 폴더에 저장 후 경로 반환. 브라우저: 다운로드. */
export async function exportText(fileName: string, text: string, mime = "text/csv;charset=utf-8"): Promise<string> {
  if (isDesktop) return invoke<string>("save_export", { name: fileName, text });
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement("a");
  a.href = url; a.download = fileName; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return `다운로드: ${fileName}`;
}

export async function openPath(path: string) {
  if (isDesktop) await invoke("open_path", { path });
}

/** 공식 API 호출용 fetch. 데스크톱은 Rust HTTP(허용 도메인 apis.data.go.kr), 브라우저는 기본 fetch(CORS로 막힐 수 있음). */
export async function httpFetch(url: string) {
  if (isDesktop) {
    const { fetch } = await import("@tauri-apps/plugin-http");
    const r = await fetch(url, { method: "GET" });
    return { ok: r.ok, status: r.status, text: () => r.text() };
  }
  const r = await fetch(url);
  return { ok: r.ok, status: r.status, text: () => r.text() };
}

/** 인쇄: 숨은 iframe 에 문서를 올려 인쇄 대화상자를 연다(PDF 저장 가능). */
export function printHtml(html: string) {
  const f = document.createElement("iframe");
  f.style.position = "fixed"; f.style.right = "0"; f.style.bottom = "0"; f.style.width = "0"; f.style.height = "0"; f.style.border = "0";
  document.body.appendChild(f);
  f.srcdoc = html;
  f.onload = () => { f.contentWindow?.focus(); f.contentWindow?.print(); setTimeout(() => f.remove(), 60000); };
}

/** CSV 파일 읽기: UTF-8 실패(대체문자) 시 EUC-KR(나라장터 내려받기 기본)로 재해석 */
export async function readTextFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const utf8 = new TextDecoder("utf-8").decode(buf);
  if (!utf8.includes("�")) return utf8;
  try { return new TextDecoder("euc-kr").decode(buf); } catch { return utf8; }
}
