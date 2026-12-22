/**
 * Consolidated hub apps (2026-12-16 catalogue slimming): the small
 * single-purpose apps that used to be separate catalogue entries
 * live here as sections of a hub app. The member components are
 * imported unchanged from their original packs, so every feature
 * and every saved-data key behaves exactly as before.
 */
import { HangmanApp, HanoiApp, LightsOutApp, MastermindApp, NonogramApp, SimonApp, WordleApp } from "./games1";
import { Connect4App, FlappyApp, HighLowApp, MoleApp, PongApp, SlotsApp } from "./games2";
import { AimApp, ColorMatchApp, FloodApp, NumberMemoryApp, OddOneApp, PegSolitaireApp, ReactionApp, SlidePuzzleApp, StackerApp } from "./games3";
import { BaccaratApp, DotsBoxesApp, GridMemoryApp, RouletteApp, ShooterApp, StroopApp, TicTacToeApp, WarApp, YachtApp } from "./games4";
import { BallbounceApp, CheckersApp, ColorcatchApp, DominosimApp, KaleidoscopeApp, KanjisearchApp, MancalaApp, MathdashApp, MazeApp, QuizbattleApp, RoomdecoApp, RunnerApp, SugorokuApp, TapnumberApp, WordchainApp } from "./newgame1";
import { AnagramApp, ArcheryApp, BalloonpopApp, BowlingApp, BugtapApp, CrosswordminiApp, DefenseApp, FruitcatchApp, GolfputtApp, IdleclickApp, NumberguessApp, NumcodeApp, PetgameApp, PianotilesApp, RacingApp, RhythmgameApp, TycoonminiApp, WordsearchApp } from "./newgame2";
import { DartboardApp, NummemoryApp, SamegridApp, SensewatchApp, SonarplayApp, ZonereadApp } from "./wave10g";
import { HubShell, PairTabs } from "./hubShell";

export function GameboxApp() {
  return (
    <HubShell storageKey="webos.hub.gamebox.v1" title="ミニゲームボックス" sub="小さなゲーム70本をまとめたゲーム集。選んでそのまま遊べます" icon="gamepad-2"
      sections={[
      { id: "sensewatch", title: "かんかくストップウォッチ", icon: "timer", body: <SensewatchApp /> },
      { id: "samegrid", title: "そっくりグリッド", icon: "search", body: <SamegridApp /> },
      { id: "sonarplay", title: "探知機ごっこ", icon: "radio", body: <SonarplayApp /> },
      { id: "zoneread", title: "シュート読み合い", icon: "target", body: <ZonereadApp /> },
      { id: "dartboard", title: "ダーツ得点板", icon: "target", body: <DartboardApp /> },
      { id: "numrecall", title: "数字おぼえ", icon: "hash", body: <NummemoryApp /> },
      { id: "simon", title: "サイモン", icon: "circle-dot", body: <SimonApp /> },
      { id: "lightsout", title: "ライツアウト", icon: "lightbulb", body: <LightsOutApp /> },
      { id: "mastermind", title: "マスターマインド", icon: "puzzle", body: <MastermindApp /> },
      { id: "hangman", title: "ハングマン", icon: "letter-text", body: <HangmanApp /> },
      { id: "wordle", title: "ワードル風", icon: "grid-3x3", body: <WordleApp /> },
      { id: "nonogram", title: "ノノグラム", icon: "square-dashed", body: <NonogramApp /> },
      { id: "hanoi", title: "ハノイの塔", icon: "triangle", body: <HanoiApp /> },
      { id: "connect4", title: "四目並べ", icon: "circle-arrow-down", body: <Connect4App /> },
      { id: "flappy", title: "フラッピー風", icon: "bird", body: <FlappyApp /> },
      { id: "pong", title: "ポン", icon: "gamepad-2", body: <PongApp /> },
      { id: "mole", title: "もぐらたたき", icon: "hammer", body: <MoleApp /> },
      { id: "slots", title: "スロット", icon: "cherry", body: <SlotsApp /> },
      { id: "highlow", title: "ハイ＆ロー", icon: "arrow-up-down", body: <HighLowApp /> },
      { id: "slidepuzzle", title: "15パズル", icon: "blocks", body: <SlidePuzzleApp /> },
      { id: "flood", title: "フラッドフィル", icon: "paint-bucket", body: <FloodApp /> },
      { id: "pegsolitaire", title: "ペグソリティア", icon: "circle", body: <PegSolitaireApp /> },
      { id: "colormatch", title: "色合わせ", icon: "paintbrush", body: <ColorMatchApp /> },
      { id: "reaction", title: "反射神経テスト", icon: "zap", body: <ReactionApp /> },
      { id: "aim", title: "的当て", icon: "target", body: <AimApp /> },
      { id: "stacker", title: "タワースタック", icon: "layers", body: <StackerApp /> },
      { id: "oddone", title: "まちがい探し", icon: "search", body: <OddOneApp /> },
      { id: "nummemory", title: "数字記憶", icon: "list-ordered", body: <NumberMemoryApp /> },
      { id: "gridmemory", title: "グリッド記憶", icon: "boxes", body: <GridMemoryApp /> },
      { id: "tictactoe", title: "三目並べ", icon: "square-x", body: <TicTacToeApp /> },
      { id: "dotsboxes", title: "ドット＆ボックス", icon: "spline", body: <DotsBoxesApp /> },
      { id: "war", title: "ウォー", icon: "swords", body: <WarApp /> },
      { id: "baccarat", title: "バカラ", icon: "club", body: <BaccaratApp /> },
      { id: "roulette", title: "ルーレット", icon: "donut", body: <RouletteApp /> },
      { id: "yacht", title: "ヨットダイス", icon: "dice-5", body: <YachtApp /> },
      { id: "shooter", title: "シューティング", icon: "rocket", body: <ShooterApp /> },
      { id: "stroop", title: "ストループテスト", icon: "eye", body: <StroopApp /> },
      { id: "runner", title: "ランナー", icon: "footprints", body: <RunnerApp /> },
      { id: "maze", title: "迷路", icon: "grid-3x3", body: <MazeApp /> },
      { id: "sugoroku", title: "すごろく", icon: "dices", body: <SugorokuApp /> },
      { id: "checkers", title: "チェッカー", icon: "circle", body: <CheckersApp /> },
      { id: "mancala", title: "マンカラ", icon: "circle-dot", body: <MancalaApp /> },
      { id: "dominosim", title: "ドミノシミュレータ", icon: "grid-2x2", body: <DominosimApp /> },
      { id: "roomdeco", title: "部屋レイアウト", icon: "armchair", body: <RoomdecoApp /> },
      { id: "kaleidoscope", title: "万華鏡", icon: "sparkles", body: <KaleidoscopeApp /> },
      { id: "tapnumber", title: "数字タップ", icon: "hash", body: <TapnumberApp /> },
      { id: "mathdash", title: "計算ダッシュ", icon: "sigma", body: <MathdashApp /> },
      { id: "wordchain", title: "しりとり", icon: "letter-text", body: <WordchainApp /> },
      { id: "quizbattle", title: "クイズバトル", icon: "swords", body: <QuizbattleApp /> },
      { id: "ballbounce", title: "ボール反射パズル", icon: "target", body: <BallbounceApp /> },
      { id: "kanjisearch", title: "漢字探し", icon: "languages", body: <KanjisearchApp /> },
      { id: "colorcatch", title: "カラーキャッチ", icon: "palette", body: <ColorcatchApp /> },
      { id: "wordsearch", title: "ワードサーチ", icon: "search", body: <WordsearchApp /> },
      { id: "crosswordmini", title: "ミニクロスワード", icon: "pencil", body: <CrosswordminiApp /> },
      { id: "anagram", title: "アナグラム", icon: "letter-text", body: <AnagramApp /> },
      { id: "numberguess", title: "数当て", icon: "hash", body: <NumberguessApp /> },
      { id: "numcode", title: "コードブレイカー", icon: "lock-keyhole", body: <NumcodeApp /> },
      { id: "rhythmgame", title: "リズムゲーム", icon: "music", body: <RhythmgameApp /> },
      { id: "pianotiles", title: "ピアノタイル", icon: "piano", body: <PianotilesApp /> },
      { id: "fruitcatch", title: "フルーツキャッチ", icon: "apple", body: <FruitcatchApp /> },
      { id: "balloonpop", title: "風船割り", icon: "circle-dot", body: <BalloonpopApp /> },
      { id: "bugtap", title: "虫タップ", icon: "target", body: <BugtapApp /> },
      { id: "archery", title: "アーチェリー", icon: "target", body: <ArcheryApp /> },
      { id: "bowling", title: "ボウリング", icon: "circle-dot", body: <BowlingApp /> },
      { id: "golfputt", title: "パットゴルフ", icon: "flag", body: <GolfputtApp /> },
      { id: "racing", title: "レーシング", icon: "flag", body: <RacingApp /> },
      { id: "defense", title: "ディフェンス", icon: "shield", body: <DefenseApp /> },
      { id: "tycoonmini", title: "お店タイクーン", icon: "shopping-bag", body: <TycoonminiApp /> },
      { id: "idleclick", title: "クリッカー", icon: "zap", body: <IdleclickApp /> },
      { id: "petgame", title: "ペット育成", icon: "paw-print", body: <PetgameApp /> },
      ]} />
  );
}
