/**
 * Consolidated hub apps (2026-12-16 catalogue slimming): the small
 * single-purpose apps that used to be separate catalogue entries
 * live here as sections of a hub app. The member components are
 * imported unchanged from their original packs, so every feature
 * and every saved-data key behaves exactly as before.
 */
import { SeatingApp } from "./daily3";
import { ScorekeeperApp } from "./daily8";
import { BingoApp, TeamSplitApp } from "./fun";
import { AmidaApp, AnimalfortuneApp, BloodtypeApp, CoinflipApp, CompatApp, DreamfortuneApp, ExcuseApp, KujiApp, LuckycolorApp, Magic8App, NicknameApp, PersonalityApp, QuestionApp, RandomnumApp, TarotApp, TriviaApp, WouldyouratherApp, ZodiacApp } from "./newfun";
import { SignalflashApp } from "./newmedia";
import { HubShell, PairTabs } from "./hubShell";

export function FortuneboxApp() {
  return (
    <HubShell storageKey="webos.hub.fortunebox.v1" title="占いボックス" sub="タロット・星座・血液型・夢占いなど、占いと診断をまとめたボックス" icon="sparkles"
      sections={[
      { id: "tarot", title: "タロット", icon: "moon", body: <TarotApp /> },
      { id: "personality", title: "性格診断", icon: "sparkles", body: <PersonalityApp /> },
      { id: "compat", title: "相性診断", icon: "heart", body: <CompatApp /> },
      { id: "luckycolor", title: "ラッキーカラー", icon: "palette", body: <LuckycolorApp /> },
      { id: "animalfortune", title: "動物占い風", icon: "paw-print", body: <AnimalfortuneApp /> },
      { id: "dreamfortune", title: "夢占い辞典", icon: "moon", body: <DreamfortuneApp /> },
      { id: "bloodtype", title: "血液型占い", icon: "droplets", body: <BloodtypeApp /> },
      { id: "zodiac", title: "星座占い", icon: "star", body: <ZodiacApp /> },
      { id: "magic8", title: "マジック8ボール", icon: "circle-dot", body: <Magic8App /> },
      ]} />
  );
}

export function FunboxApp() {
  return (
    <HubShell storageKey="webos.hub.funbox.v1" title="お楽しみボックス" sub="くじ引き・あみだくじ・ビンゴ・チーム分けなど、遊びと抽選の小物集" icon="party-popper"
      sections={[
      { id: "bingo", title: "ビンゴ", icon: "ticket", body: <BingoApp /> },
      { id: "teamsplit", title: "チーム分け", icon: "split", body: <TeamSplitApp /> },
      { id: "kuji", title: "くじ引き", icon: "ticket", body: <KujiApp /> },
      { id: "amida", title: "あみだくじ", icon: "list-ordered", body: <AmidaApp /> },
      { id: "coinflip", title: "コイントス", icon: "coins", body: <CoinflipApp /> },
      { id: "randomnum", title: "乱数生成", icon: "dices", body: <RandomnumApp /> },
      { id: "nickname", title: "ニックネーム生成", icon: "id-card", body: <NicknameApp /> },
      { id: "excuse", title: "言い訳ジェネレータ", icon: "messages-square", body: <ExcuseApp /> },
      { id: "question", title: "今日の質問", icon: "help-circle", body: <QuestionApp /> },
      { id: "wouldyourather", title: "究極の選択", icon: "split", body: <WouldyouratherApp /> },
      { id: "trivia", title: "トリビアクイズ", icon: "brain", body: <TriviaApp /> },
      { id: "seating", title: "席替えメーカー", icon: "armchair", body: <SeatingApp /> },
      { id: "scorekeeper", title: "スコアキーパー", icon: "trophy", body: <ScorekeeperApp /> },
      { id: "signalflash", title: "信号フラッシュ", icon: "zap", body: <SignalflashApp /> },
      ]} />
  );
}
