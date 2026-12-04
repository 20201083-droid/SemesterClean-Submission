import { initialState } from "../../src/data.js";
export const collections = [
  {
    id: "school",
    name: "학교",
    subtitle: "배움이 쌓이는 곳",
    color: "#b9a3fb",
    symbol: "▱",
    topics: ["강의 · 리서치", "과제 · 발표", "참고 자료"],
  },
  {
    id: "projects",
    name: "프로젝트",
    subtitle: "가능성을 현실로",
    color: "#88c8d0",
    symbol: "⌘",
    topics: ["기획", "제작 · 개발", "발표 · 회고"],
  },
  {
    id: "startup",
    name: "창업",
    subtitle: "아직 발견하지 못한 기회",
    color: "#edc48b",
    symbol: "◈",
    topics: ["아이디어", "시장 · 브랜드", "비즈니스"],
  },
  {
    id: "work",
    name: "업무",
    subtitle: "일의 맥락을 연결하다",
    color: "#9bb9e1",
    symbol: "▥",
    topics: ["회의 · 기획", "실무 자료", "레퍼런스"],
  },
  {
    id: "life",
    name: "일상",
    subtitle: "작고 소중한 발견",
    color: "#b5d4b3",
    symbol: "◒",
    topics: ["생각 · 메모", "일상 기록", "창작"],
  },
  {
    id: "inbox",
    name: "미분류",
    subtitle: "다음 연결을 기다리며",
    color: "#cfb8cc",
    symbol: "◇",
    topics: ["수집함", "아직 읽지 않은 자료", "다음에 분류"],
  },
];
const map = {
  학교: "school",
  해커톤: "projects",
  창업: "startup",
  업무: "work",
  일상: "life",
  미분류: "inbox",
};
export function buildDataset(size = 10) {
  const base = initialState().docs.map((d, i) => ({
    ...d,
    collection: map[d.cat],
    topic: collections.find((c) => c.id === map[d.cat]).topics[i % 3],
    synthetic: false,
  }));
  const output = [...base];
  for (let i = base.length; i < size; i++) {
    const c = collections[i % 6],
      seed = base[i % base.length],
      topic = c.topics[Math.floor(i / 6) % 3];
    output.push({
      ...seed,
      id: `demo-${i}`,
      title: `${topic} 기록 ${String(i + 1).padStart(4, "0")}.${seed.type.toLowerCase()}`,
      cat: c.name,
      collection: c.id,
      topic,
      tags: [topic, "모의 자료"],
      text: [
        `${c.name}의 ${topic}에 관한 ${i + 1}번째 모의 기록입니다.`,
        `이 자료는 대량 탐색 검증을 위한 생성 데이터입니다.`,
      ],
      synthetic: true,
    });
  }
  return output.slice(0, size);
}
export const PAGE_SIZE = 6;
export function relatedDocuments(doc, all) {
  return all
    .filter((d) => d.id !== doc.id)
    .map((d) => ({
      d,
      score:
        (d.collection === doc.collection ? 2 : 0) +
        d.tags.filter((t) => doc.tags.includes(t)).length,
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.d);
}
