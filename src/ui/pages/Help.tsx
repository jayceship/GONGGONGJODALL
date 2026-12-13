import { Fragment } from "react";
import { GLOSSARY } from "../glossary";
import { useApp } from "../state";

export const SHORTCUTS: [string, string][] = [
  ["Alt+1 ~ Alt+8", "메뉴 이동(공고·원가 검토·진행·소싱·개찰 분석·연동·설정·도움말)"],
  ["/", "상단 자유검색으로 이동"],
  ["↑ / ↓", "표에서 행 이동"],
  ["Enter", "선택한 행 열기"],
  ["Space", "비교 체크(비교 가능한 표)"],
  ["Ctrl+Z / Ctrl+Y", "변경 되돌리기 / 다시 적용(입력칸 밖에서)"],
  ["Esc", "대화상자 닫기"],
];

export function HelpPage() {
  const { nav } = useApp();
  return (
    <div className="page">
      <div className="page-head"><div><h1>도움말</h1><p className="sub">처음 쓰는 분을 위한 순서와 용어.</p></div></div>
      <div className="grid2" style={{ alignItems: "start" }}>
        <div className="section">
          <h2>처음 쓰는 순서</h2>
          <ol style={{ margin: 0, paddingLeft: 18, lineHeight: 1.9 }}>
            <li><button className="btn ghost sm" onClick={() => nav({ page: "settings" })}>설정</button>에서 회사 소재지·면허·실적을 공고 표기와 같게 입력합니다.</li>
            <li><button className="btn ghost sm" onClick={() => nav({ page: "notices" })}>공고</button>에서 자격이 충족·확인필요인 공고를 열어 원문 근거를 확인합니다.</li>
            <li>원가 검토를 시작해 물량·인력·품목과 단가를 입력합니다. 모르는 단가는 비워 두면 미확인으로 표시됩니다.</li>
            <li>투찰액을 넣으면 예상 이익과 손익분기가 바로 계산됩니다. 점검 목록의 오류·경고를 정리합니다.</li>
            <li>검토 완료를 표시하고 보고서를 인쇄·PDF로 저장합니다. 투찰은 나라장터에서 직접 합니다.</li>
            <li>낙찰 후 <button className="btn ghost sm" onClick={() => nav({ page: "pipeline" })}>진행 관리</button>에 계약·납품·검수·청구·정산을 기록합니다.</li>
          </ol>
          <h2 style={{ marginTop: 10 }}>단축키</h2>
          <table className="sumtable"><tbody>{SHORTCUTS.map(([k, v]) => <tr key={k}><th style={{ width: 150 }}><kbd>{k}</kbd></th><td>{v}</td></tr>)}</tbody></table>
          <h2 style={{ marginTop: 10 }}>이 프로그램이 하지 않는 일</h2>
          <p>실제 투찰, 전자서명, 견적 메일 발송, 유료 API 호출, 낙찰 가능성 예측. 견적 요청은 승인 후 본문을 복사해 직접 전달합니다.</p>
        </div>
        <div className="section">
          <h2>용어</h2>
          <dl className="kv" style={{ gridTemplateColumns: "140px 1fr" }}>
            {Object.entries(GLOSSARY).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}
          </dl>
        </div>
      </div>
    </div>
  );
}
