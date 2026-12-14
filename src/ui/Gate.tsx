import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { checkPin, GATE_KEY } from "../core/gate";
import { isDesktop } from "../platform";

/** 데스크톱에서 앱이 직접 연 보조 창(라벨 "w-…")은 이미 메인 창에서 통과한 뒤에만 열리므로 다시 묻지 않는다. */
function isChildWindow(): boolean {
  if (!isDesktop) return false;
  const label = (window as unknown as { __TAURI_INTERNALS__?: { metadata?: { currentWindow?: { label?: string } } } })
    .__TAURI_INTERNALS__?.metadata?.currentWindow?.label;
  return typeof label === "string" && label.startsWith("w-");
}

function unlocked(): boolean {
  if (isChildWindow()) return true;
  try { return sessionStorage.getItem(GATE_KEY) === "1"; } catch { return false; }
}

/** 실행할 때마다 테스터 비밀번호를 받는다. 같은 창 새로고침에서는 다시 묻지 않는다(sessionStorage). */
export function Gate({ children }: { children: ReactNode }) {
  const [ok, setOk] = useState(unlocked);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [warn, setWarn] = useState(false);
  const okBtn = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (warn) okBtn.current?.focus(); }, [warn]);

  if (ok) return <>{children}</>;

  const closeWarn = () => { setWarn(false); setTimeout(() => input.current?.focus(), 0); };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (checkPin(pin)) {
      try { sessionStorage.setItem(GATE_KEY, "1"); } catch { /* 저장 실패해도 이번 실행은 통과 */ }
      setOk(true);
    } else {
      setErr("비밀번호가 맞지 않습니다.");
      setPin("");
      setWarn(true);
    }
  };

  return (
    <div className="gate">
      <form className="gate-box" onSubmit={submit} aria-labelledby="gate-title">
        <div className="gate-brand">BIDORA<span>테스터 버전</span></div>
        <h1 id="gate-title">비번주세용</h1>
        <input
          ref={input}
          className="gate-input"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          aria-label="비밀번호"
          aria-invalid={err ? true : undefined}
          aria-describedby={err ? "gate-err" : undefined}
          placeholder="비밀번호"
          value={pin}
          onChange={(e) => { setPin(e.target.value); if (err) setErr(""); }}
        />
        <p id="gate-err" className="gate-err" role="alert">{err}</p>
        <button type="submit" className="btn primary gate-btn" disabled={!pin}>들어가기</button>
      </form>
      {warn && (
        <div className="gate-dim" onKeyDown={(e) => { if (e.key === "Escape") closeWarn(); }}>
          <div className="gate-alert" role="alertdialog" aria-modal="true" aria-labelledby="gate-alert-title" aria-describedby="gate-alert-msg">
            <h2 id="gate-alert-title">경고</h2>
            <p id="gate-alert-msg">틀리셨네연 아령히가세영</p>
            <button ref={okBtn} type="button" className="btn primary" onClick={closeWarn}>확인</button>
          </div>
        </div>
      )}
    </div>
  );
}
