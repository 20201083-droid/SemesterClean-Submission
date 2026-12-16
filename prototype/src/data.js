export const categories = [
  {
    id: "학교",
    icon: "graduation-cap",
    color: "#6975df",
    desc: "배움의 기록을 한곳에",
  },
  {
    id: "해커톤",
    icon: "code-xml",
    color: "#b481d9",
    desc: "아이디어에서 결과물까지",
  },
  {
    id: "창업",
    icon: "lightbulb",
    color: "#dba356",
    desc: "다음 가능성을 위한 자료",
  },
  {
    id: "일상",
    icon: "coffee",
    color: "#4eac99",
    desc: "잊고 싶지 않은 작은 기록",
  },
  {
    id: "업무",
    icon: "briefcase-business",
    color: "#6e9dcd",
    desc: "일의 맥락을 이어주는 문서",
  },
  {
    id: "미분류",
    icon: "inbox",
    color: "#969baa",
    desc: "분류를 기다리는 자료",
  },
];
const make = (
  id,
  title,
  type,
  cat,
  tags,
  text,
  date,
  source = "copy",
  extra = {},
) => ({
  id,
  title,
  type,
  cat,
  tags,
  text,
  date,
  source,
  status: "완료",
  note: "",
  path:
    source === "linked"
      ? `C:\\Demo\\학교 자료\\${title}`
      : `앱 보관소 / 업로드 / ${title}`,
  ...extra,
});
export function initialState() {
  return {
    version: 1,
    docs: [
      make(
        "hack",
        "2025 해커톤 최종 발표자료.pptx",
        "PPTX",
        "해커톤",
        ["최종발표", "팀 프로젝트", "2025"],
        [
          "2025년 해커톤 최종 발표는 지역 문제 해결을 위한 캠퍼스 공유 플랫폼을 제안한다.",
          "사용자 인터뷰 12건을 바탕으로 교내 물품 대여 기능을 설계했다.",
          "최종 시연에서는 대여 신청부터 반납까지의 흐름을 보여준다.",
        ],
        "2025-11-15",
        "copy",
        { locator: "슬라이드 3", pages: 18 },
      ),
      make(
        "db",
        "데이터베이스 보안과 접근 제어.pdf",
        "PDF",
        "학교",
        ["데이터베이스", "보안", "접근제어"],
        [
          "데이터베이스 보안은 최소 권한 원칙과 역할 기반 접근 제어에서 시작한다.",
          "SQL 삽입 공격은 매개변수화된 쿼리와 입력 검증으로 예방한다.",
          "개인정보는 암호화하고 접근 기록은 별도로 관리한다.",
        ],
        "2026-11-27",
        "linked",
        { folderId: "school", locator: "2쪽", pages: 24 },
      ),
      make(
        "ai",
        "AI 기반 창업 아이디어 정리.docx",
        "DOCX",
        "창업",
        ["AI", "창업 아이디어", "생산성"],
        [
          "AI를 활용한 창업 아이디어는 개인이 저장한 자료를 다시 찾는 문제에서 출발한다.",
          "초기 고객은 과제와 업무 문서가 흩어진 학생과 개인 창작자다.",
          "핵심 가설은 자동 분류보다 정확한 재발견이 재사용 가치를 높인다는 것이다.",
        ],
        "2026-11-26",
        "copy",
        { locator: "문단 2" },
      ),
      make(
        "lecture",
        "서비스 디자인 강의자료.pdf",
        "PDF",
        "학교",
        ["디자인", "UX", "강의"],
        [
          "서비스 디자인은 사용자 여정과 접점의 문제를 관찰하는 과정이다.",
          "프로토타입으로 가설을 검증하고 관찰한 문제를 요구사항에 반영한다.",
          "사용자 인터뷰는 실제 행동의 맥락을 중심으로 진행한다.",
        ],
        "2026-11-25",
        "linked",
        { folderId: "school", locator: "8쪽", pages: 32 },
      ),
      make(
        "budget",
        "졸업 전시 예산.xlsx",
        "XLSX",
        "학교",
        ["예산", "졸업전시", "팀 프로젝트"],
        [
          "인쇄물 예산은 150,000원이며 배송비를 포함한다.",
          "전시 공간 대여료는 300,000원이다.",
          "기획팀과 디자인팀이 예산 집행 내역을 공유한다.",
        ],
        "2026-11-24",
        "linked",
        { folderId: "school", locator: "예산!B2:D4" },
      ),
      make(
        "daily",
        "주말에 떠오른 작은 생각.md",
        "MD",
        "일상",
        ["일상 메모", "아이디어"],
        [
          "책을 읽다가 떠오른 문장을 기록해 두자.",
          "주말에는 동네 산책길에서 발견한 가게를 정리하고 싶다.",
          "좋은 아이디어는 다시 찾아볼 수 있을 때 비로소 내 것이 된다.",
        ],
        "2026-11-23",
        "copy",
        { locator: "문단 1" },
      ),
      make(
        "brand",
        "브랜드 리서치 스크린샷.png",
        "PNG",
        "창업",
        ["브랜드", "리서치", "디자인"],
        [
          "고객이 직접 라벨을 만드는 참여형 브랜드 사례를 수집했다.",
          "작은 경험을 개인화하면 제품에 대한 애착이 커진다.",
        ],
        "2026-11-22",
        "copy",
        { locator: "이미지 영역 1", status: "일부 확보" },
      ),
      make(
        "meeting",
        "서비스 기획 회의록.docx",
        "DOCX",
        "업무",
        ["기획", "회의록", "UX"],
        [
          "검색 결과에는 원문 출처와 저장 경로를 함께 표시한다.",
          "폴더 연결 해제는 원본 삭제와 구분해 안내한다.",
          "다음 회의에서는 3D 지도와 목록 탐색의 전환을 검토한다.",
        ],
        "2026-11-21",
        "copy",
        { locator: "문단 3" },
      ),
      make(
        "video",
        "사용자 리서치 영상 링크",
        "URL",
        "학교",
        ["리서치", "영상"],
        [],
        "2026-11-20",
        "copy",
        {
          url: "https://example.com/research-video",
          status: "링크만 저장",
          locator: "본문 미확보",
        },
      ),
      make(
        "song",
        "새벽 산책 가사.txt",
        "TXT",
        "일상",
        ["가사", "창작"],
        [
          "새벽의 바람이 어제의 마음을 넘긴다.",
          "느린 발걸음 위로 작은 빛이 머문다.",
        ],
        "2026-11-19",
        "copy",
        { locator: "1~2줄" },
      ),
    ],
    folders: [
      {
        id: "school",
        name: "학교 자료",
        path: "C:\\Demo\\학교 자료",
        status: "감시 중",
        recursive: true,
        last: "방금 전",
      },
    ],
    jobs: [],
    drafts: { title: "", body: "", url: "", search: "" },
    filters: { cat: "전체", type: "전체", sort: "new", view: "grid" },
    settings: { mode: "hybrid", reduced: false },
    mapCat: "전체",
    mapQuery: "",
  };
}
export function searchDocs(docs, query) {
  const q = query.toLowerCase().trim();
  if (!q) return docs;
  const terms = q
    .split(/[\s,?]+/)
    .filter(
      (t) =>
        t.length > 1 &&
        ![
          "찾아줘",
          "관련",
          "문서",
          "자료",
          "만든",
          "활용한",
          "저장한",
          "예전에",
        ].includes(t),
    );
  const concepts = [
    [/해커톤|최종.*발표/, ["해커톤", "최종발표"]],
    [/데이터베이스|db|보안/, ["데이터베이스", "보안"]],
    [/창업|스타트업/, ["창업", "아이디어"]],
    [/인공지능|ai/i, ["ai"]],
    [/브랜드|라벨/, ["브랜드"]],
    [/작년/, ["2025"]],
  ];
  const hints = concepts.filter(([r]) => r.test(q)).flatMap(([, v]) => v);
  return docs
    .map((d) => {
      const text = [d.title, d.cat, ...d.tags, ...d.text, d.note]
        .join(" ")
        .toLowerCase();
      let score =
        terms.reduce((s, t) => s + (text.includes(t) ? 2 : 0), 0) +
        hints.reduce((s, t) => s + (text.includes(t) ? 3 : 0), 0);
      if (q.includes("작년") && !d.date.startsWith("2025")) score = 0;
      return { d, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.d);
}
