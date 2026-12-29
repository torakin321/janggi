import type { Lang } from "./config";
import type { SetupId } from "./fen";

export interface Copy {
  title: string;
  subtitle: string;
  langKo: string;
  langJa: string;
  playAs: string;
  cho: string;
  han: string;
  choHint: string;
  hanHint: string;
  choSetup: string;
  hanSetup: string;
  setups: Record<SetupId, string>;
  level: string;
  levels: string[];
  blurbs: string[];
  think: string;
  start: string;
  preparing: string;
  newGame: string;
  undo: string;
  flip: string;
  pass: string;
  history: string;
  historyEmpty: string;
  thinking: string;
  yourTurn: string;
  aiTurn: string;
  preview: string;
  check: string;
  bikjang: string;
  chaseForbidden: string;
  rules: string;
  rulesNextGame: string;
  ruleBikjang: string;
  rulePerpetual: string;
  ruleRepetition: string;
  ruleChase: string;
  ruleOn: string;
  ruleOff: string;
  mate: string;
  youWin: string;
  youLose: string;
  drawTitle: string;
  reasons: Record<"checkmate" | "stalemate" | "bikjang" | "pass" | "material" | "adjudication" | "chase", string>;
  again: string;
  changeSetup: string;
  soundOn: string;
  soundOff: string;
  passWord: string;
  depth: string;
  loading: string;
  engineError: string;
  isolation: string;
  nnue: string;
  classical: string;
  gameOver: string;
}

export const copy: Record<Lang, Copy> = {
  ko: {
    title: "장기",
    subtitle: "브라우저에서 바로 두는 장기",
    langKo: "한국어",
    langJa: "日本語",
    playAs: "기물",
    cho: "초",
    han: "한",
    choHint: "청 · 선수",
    hanHint: "홍 · 후수",
    choSetup: "초 상차림",
    hanSetup: "한 상차림",
    setups: { mssm: "마상상마", smms: "상마마상", msms: "마상마상", smsm: "상마상마" },
    level: "기력",
    levels: ["입문", "초심", "초급", "중급", "중상", "고급", "고수", "최강"],
    blurbs: [
      "규칙에 익숙해지는 짧은 수읽기",
      "느긋하게 두는 초심",
      "가벼운 대국",
      "평범한 상대",
      "만만치 않은 수읽기",
      "강한 수읽기",
      "깊고 정확한 수",
      "시간 안의 최강",
    ],
    think: "생각 시간",
    start: "대국 시작",
    preparing: "엔진 준비 중",
    newGame: "새 대국",
    undo: "무르기",
    flip: "판 뒤집기",
    pass: "한수 쉼",
    history: "기보",
    historyEmpty: "아직 둔 수가 없습니다",
    thinking: "생각 중",
    yourTurn: "둘 차례입니다",
    aiTurn: "컴퓨터 차례",
    preview: "상차림 미리보기",
    check: "장군",
    bikjang: "빅장",
    chaseForbidden: "장군이 아닌 일방적인 쫓기는 세 번까지입니다. 네 번째 쫓기는 둘 수 없으니 다른 수를 두세요.",
    rules: "규칙",
    rulesNextGame: "바꾼 규칙은 다음 대국부터 적용됩니다.",
    ruleBikjang: "빅장",
    rulePerpetual: "장군 반복 금지",
    ruleRepetition: "동일 국면 3회 반복",
    ruleChase: "일방적인 쫓기 금지",
    ruleOn: "켜짐",
    ruleOff: "꺼짐",
    mate: "외통수",
    youWin: "이겼습니다",
    youLose: "졌습니다",
    drawTitle: "비겼습니다",
    reasons: {
      checkmate: "외통으로 대국이 끝났습니다",
      stalemate: "둘 수 있는 수가 없습니다",
      bikjang: "빅장이 이어져 점수로 가렸습니다",
      pass: "양쪽이 쉬어 점수로 가렸습니다",
      material: "기물이 부족해 비겼습니다",
      adjudication: "점수와 반복 규칙으로 가렸습니다",
      chase: "쫓기를 계속할 수 없어 반칙으로 끝났습니다",
    },
    again: "같은 상차림으로 다시",
    changeSetup: "상차림 바꾸기",
    soundOn: "소리 켜짐",
    soundOff: "소리 꺼짐",
    passWord: "쉼",
    depth: "깊이",
    loading: "장기판을 펼치는 중",
    engineError: "엔진을 시작하지 못했습니다",
    isolation: "엔진에 필요한 격리를 열지 못했습니다. 한 번 새로고침해 주세요. 파일을 직접 열면 둘 수 없습니다.",
    nnue: "NNUE",
    classical: "고전 평가",
    gameOver: "대국 종료",
  },
  ja: {
    title: "チャンギ",
    subtitle: "ブラウザですぐ指せるチャンギ",
    langKo: "한국어",
    langJa: "日本語",
    playAs: "駒",
    cho: "楚",
    han: "漢",
    choHint: "青 · 先手",
    hanHint: "赤 · 後手",
    choSetup: "楚の配置",
    hanSetup: "漢の配置",
    setups: { mssm: "馬象象馬", smms: "象馬馬象", msms: "馬象馬象", smsm: "象馬象馬" },
    level: "強さ",
    levels: ["入門", "初心", "初級", "中級", "中上級", "上級", "高段", "最強"],
    blurbs: [
      "ルールに慣れる短い読み",
      "ゆるやかな初心",
      "軽い対局",
      "一局の相手",
      "手強い読み",
      "強い読み",
      "深く正確な手",
      "時間内の最強",
    ],
    think: "考慮時間",
    start: "対局開始",
    preparing: "エンジン準備中",
    newGame: "新しい対局",
    undo: "待った",
    flip: "盤面を反転",
    pass: "パス",
    history: "棋譜",
    historyEmpty: "まだ手がありません",
    thinking: "思考中",
    yourTurn: "あなたの手番",
    aiTurn: "コンピューターの手番",
    preview: "配置のプレビュー",
    check: "王手",
    bikjang: "飛将",
    chaseForbidden: "王手ではない一方的な駒の追い回しは3回までです。4回目は指せないので、別の手を選んでください。",
    rules: "規則",
    rulesNextGame: "変更した規則は次の対局から適用されます。",
    ruleBikjang: "飛将",
    rulePerpetual: "王手の繰り返し禁止",
    ruleRepetition: "同一局面3回",
    ruleChase: "一方的な追い回し禁止",
    ruleOn: "オン",
    ruleOff: "オフ",
    mate: "詰み",
    youWin: "あなたの勝ちです",
    youLose: "コンピューターの勝ちです",
    drawTitle: "引き分けです",
    reasons: {
      checkmate: "詰みで対局が終わりました",
      stalemate: "指せる手がありません",
      bikjang: "飛将が続き、点数で決着しました",
      pass: "双方のパスで点数決着になりました",
      material: "駒が足りず引き分けです",
      adjudication: "点数と千日手の規則で決着しました",
      chase: "追い回しを続けられず、反則で終わりました",
    },
    again: "同じ配置でもう一局",
    changeSetup: "配置を変える",
    soundOn: "音オン",
    soundOff: "音オフ",
    passWord: "パス",
    depth: "深さ",
    loading: "盤を広げています",
    engineError: "エンジンを開始できませんでした",
    isolation: "エンジンに必要な分離を開始できませんでした。再読み込みしてください。ファイルを直接開くと指せません。",
    nnue: "NNUE",
    classical: "古典評価",
    gameOver: "対局終了",
  },
};

export function secondsLabel(lang: Lang, ms: number): string {
  const seconds = Math.round(ms / 1000);
  return lang === "ko" ? `${seconds}초` : `${seconds}秒`;
}
