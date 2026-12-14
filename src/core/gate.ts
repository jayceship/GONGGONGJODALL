/**
 * 테스터 배포용 입장 비밀번호.
 * 주의: 앱 안에 들어 있는 고정값이라 실행 파일을 분석하면 알아낼 수 있다. 보안 장치가 아니라
 * "아무나 바로 열지 못하게" 하는 테스트 단계용 잠금이다. 상용 배포 전에는 라이선스/계정 방식으로 바꾼다.
 */
export const TESTER_PIN = "1004";
export const GATE_KEY = "bidora-gate-ok";

/** 앞뒤 공백만 허용하고 나머지는 정확히 일치해야 통과. */
export function checkPin(input: string): boolean {
  return input.trim() === TESTER_PIN;
}
