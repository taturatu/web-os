/**
 * Consolidated hub apps (2026-12-16 catalogue slimming): the small
 * single-purpose apps that used to be separate catalogue entries
 * live here as sections of a hub app. The member components are
 * imported unchanged from their original packs, so every feature
 * and every saved-data key behaves exactly as before.
 */
import { RehearsalApp } from "./daily12";
import { SpeedreadApp } from "./daily9";
import { CapitalQuizApp, EnglishQuizApp, KanjiQuizApp, MathDrillApp, PrefQuizApp } from "./learn";
import { ArtquizApp, ChemquizApp, ClockreadApp, FlagquizApp, HistoryquizApp, ItquizApp, KokugoApp, KotowazaApp, MathwordApp, MoneyquizApp, MusictheoryApp, PhrasalApp, SafetyquizApp, SciencequizApp, SorobanApp, SpacequizApp, SportsquizApp, TrafficquizApp, VocablogApp, YojijukugoApp } from "./newlearn";
import { TypingtestApp } from "./daily21";
import { HubShell, PairTabs } from "./hubShell";

export function LearnboxApp() {
  return (
    <HubShell storageKey="webos.hub.learnbox.v1" title="まなびボックス" sub="教科別のクイズと学習小物をまとめた学習ボックス" icon="book-open"
      sections={[
      { id: "mathdrill", title: "計算ドリル", icon: "pencil", body: <MathDrillApp /> },
      { id: "kanjiquiz", title: "漢字読みクイズ", icon: "book", body: <KanjiQuizApp /> },
      { id: "englishquiz", title: "英単語クイズ", icon: "spell-check", body: <EnglishQuizApp /> },
      { id: "prefquiz", title: "都道府県クイズ", icon: "map", body: <PrefQuizApp /> },
      { id: "capitalquiz", title: "世界の首都クイズ", icon: "flag", body: <CapitalQuizApp /> },
      { id: "yojijukugo", title: "四字熟語クイズ", icon: "languages", body: <YojijukugoApp /> },
      { id: "kokugo", title: "慣用句クイズ", icon: "book-open", body: <KokugoApp /> },
      { id: "kotowaza", title: "ことわざクイズ", icon: "scroll", body: <KotowazaApp /> },
      { id: "historyquiz", title: "歴史クイズ", icon: "landmark", body: <HistoryquizApp /> },
      { id: "flagquiz", title: "国旗クイズ", icon: "flag", body: <FlagquizApp /> },
      { id: "sciencequiz", title: "理科クイズ", icon: "atom", body: <SciencequizApp /> },
      { id: "mathword", title: "文章題クイズ", icon: "pencil", body: <MathwordApp /> },
      { id: "phrasal", title: "英熟語クイズ", icon: "languages", body: <PhrasalApp /> },
      { id: "vocablog", title: "単語帳", icon: "notebook-pen", body: <VocablogApp /> },
      { id: "soroban", title: "そろばん練習", icon: "calculator", body: <SorobanApp /> },
      { id: "clockread", title: "時計の読み方", icon: "clock", body: <ClockreadApp /> },
      { id: "moneyquiz", title: "お金の数え方", icon: "coins", body: <MoneyquizApp /> },
      { id: "trafficquiz", title: "交通標識クイズ", icon: "shield", body: <TrafficquizApp /> },
      { id: "musictheory", title: "音楽理論クイズ", icon: "music", body: <MusictheoryApp /> },
      { id: "chemquiz", title: "化学式クイズ", icon: "atom", body: <ChemquizApp /> },
      { id: "spacequiz", title: "宇宙クイズ", icon: "rocket", body: <SpacequizApp /> },
      { id: "artquiz", title: "美術クイズ", icon: "palette", body: <ArtquizApp /> },
      { id: "sportsquiz", title: "スポーツクイズ", icon: "trophy", body: <SportsquizApp /> },
      { id: "itquiz", title: "IT用語クイズ", icon: "braces", body: <ItquizApp /> },
      { id: "safetyquiz", title: "防災クイズ", icon: "shield-check", body: <SafetyquizApp /> },
      { id: "speedread", title: "速読トレーナー", icon: "eye", body: <SpeedreadApp /> },
      { id: "typingtest", title: "タイピングテスト", icon: "keyboard", body: <TypingtestApp /> },
      { id: "rehearsal", title: "プレゼン練習タイマー", icon: "presentation", body: <RehearsalApp /> },
      ]} />
  );
}
