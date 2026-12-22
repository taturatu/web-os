/**
 * Consolidated hub apps (2026-12-16 catalogue slimming): the small
 * single-purpose apps that used to be separate catalogue entries
 * live here as sections of a hub app. The member components are
 * imported unchanged from their original packs, so every feature
 * and every saved-data key behaves exactly as before.
 */
import { CipherApp } from "./daily1";
import { TimeblockApp } from "./daily11";
import { RenameFilesApp } from "./daily13";
import { WorkLogApp } from "./daily2";
import { DeparturesApp } from "./daily4";
import { SubnetcalcApp } from "./daily5";
import { AsciiArtApp, BarcodeApp, GradientApp, HtmlPreviewApp, PwCheckApp, UuidApp } from "./dev";
import { ImgColorPickApp } from "./image";
import { PitchTrainingApp } from "./music";
import { AspectApp, BitrateApp, DownloadTimeApp, PixelsApp, SubnetApp } from "./newcalc";
import { ChordplayApp, ImagestampApp, KalimbaApp, LyricsnoteApp, PixelcamApp, SoundboardApp, SynthpadApp, UkuleleApp, VoicefxApp } from "./newmedia";
import { Base64App, BpmcounterApp, ColormixApp, CronparseApp, CssunitApp, CsvviewApp, JwtdecodeApp, LaptimerApp, LinetoolsApp, PaletteApp, PassphraseApp, UnixtimeApp } from "./newtool";
import { CsvJsonApp, DummyTextApp, HtmlEntityApp, KanaApp, MorseApp, UrlCodecApp, WordFreqApp, ZenkakuApp } from "./text";
import { AgeCalcApp, ChessClockApp, CountdownApp, DateCalcApp, MultiTimerApp } from "./time";
import { HubShell, PairTabs } from "./hubShell";

function DevboxPairSubnetApp() {
  return <PairTabs tabs={[{ label: "計算機", body: <SubnetcalcApp /> }, { label: "応用", body: <SubnetApp /> }]} />;
}

export function DevboxApp() {
  return (
    <HubShell storageKey="webos.hub.devbox.v1" title="開発ツールボックス" sub="UUID・Base64・サブネット計算など、開発の小物ツールをまとめたボックス" icon="hammer"
      sections={[
      { id: "uuid", title: "UUID生成", icon: "shuffle", body: <UuidApp /> },
      { id: "pwcheck", title: "パスワード強度", icon: "shield-check", body: <PwCheckApp /> },
      { id: "htmlpreview", title: "HTMLプレビュー", icon: "monitor", body: <HtmlPreviewApp /> },
      { id: "gradient", title: "グラデーション", icon: "blend", body: <GradientApp /> },
      { id: "asciiart", title: "アスキーアート", icon: "baseline", body: <AsciiArtApp /> },
      { id: "barcode", title: "バーコード生成", icon: "barcode", body: <BarcodeApp /> },
      { id: "cipher", title: "暗号ツール", icon: "lock-keyhole", body: <CipherApp /> },
      { id: "base64", title: "Base64変換", icon: "binary", body: <Base64App /> },
      { id: "jwtdecode", title: "JWTデコーダ", icon: "ticket", body: <JwtdecodeApp /> },
      { id: "unixtime", title: "Unix時間変換", icon: "clock", body: <UnixtimeApp /> },
      { id: "cronparse", title: "Cronチェッカー", icon: "alarm-clock", body: <CronparseApp /> },
      { id: "palette", title: "パレット生成", icon: "palette", body: <PaletteApp /> },
      { id: "cssunit", title: "CSS単位変換", icon: "ruler", body: <CssunitApp /> },
      { id: "passphrase", title: "パスフレーズ生成", icon: "key-round", body: <PassphraseApp /> },
      { id: "aspect", title: "アスペクト比計算", icon: "monitor", body: <AspectApp /> },
      { id: "pixels", title: "PPI・解像度計算", icon: "grid-2x2", body: <PixelsApp /> },
      { id: "bitrate", title: "ビットレート計算", icon: "clapperboard", body: <BitrateApp /> },
      { id: "downloadtime", title: "ダウンロード時間計算", icon: "download", body: <DownloadTimeApp /> },
      { id: "subnet", title: "サブネット計算", icon: "wifi", body: <DevboxPairSubnetApp /> },
      ]} />
  );
}

export function TextboxApp() {
  return (
    <HubShell storageKey="webos.hub.textbox.v1" title="テキスト小物ボックス" sub="単語頻度・かな変換・モールス信号など、テキスト変換の小物集" icon="notebook-pen"
      sections={[
      { id: "wordfreq", title: "単語頻度", icon: "chart-bar", body: <WordFreqApp /> },
      { id: "urlcodec", title: "URLエンコード", icon: "link", body: <UrlCodecApp /> },
      { id: "htmlentity", title: "HTMLエンティティ", icon: "ampersand", body: <HtmlEntityApp /> },
      { id: "csvjson", title: "CSV⇔JSON変換", icon: "arrow-right-left", body: <CsvJsonApp /> },
      { id: "zenkaku", title: "全角・半角変換", icon: "a-large-small", body: <ZenkakuApp /> },
      { id: "kana", title: "かな変換", icon: "case-sensitive", body: <KanaApp /> },
      { id: "morse", title: "モールス信号", icon: "radio", body: <MorseApp /> },
      { id: "dummytext", title: "ダミーテキスト", icon: "align-left", body: <DummyTextApp /> },
      { id: "renamefiles", title: "ファイル名リネーマー", icon: "square-pen", body: <RenameFilesApp /> },
      { id: "linetools", title: "行ツール", icon: "align-left", body: <LinetoolsApp /> },
      { id: "csvview", title: "CSVビューア", icon: "sheet", body: <CsvviewApp /> },
      ]} />
  );
}

export function TimeboxApp() {
  return (
    <HubShell storageKey="webos.hub.timebox.v1" title="時計小物ボックス" sub="カウントダウン・年齢計算・マルチタイマーなど、時間まわりの小物集" icon="alarm-clock"
      sections={[
      { id: "countdown", title: "カウントダウン", icon: "hourglass", body: <CountdownApp /> },
      { id: "agecalc", title: "年齢計算", icon: "cake", body: <AgeCalcApp /> },
      { id: "datecalc", title: "日数計算", icon: "calendar-days", body: <DateCalcApp /> },
      { id: "multitimer", title: "マルチタイマー", icon: "watch", body: <MultiTimerApp /> },
      { id: "chessclock", title: "対戦タイマー", icon: "crown", body: <ChessClockApp /> },
      { id: "worklog", title: "作業ログ", icon: "timer", body: <WorkLogApp /> },
      { id: "departures", title: "発車ボード", icon: "ticket", body: <DeparturesApp /> },
      { id: "timeblock", title: "タイムブロッキング", icon: "calendar-clock", body: <TimeblockApp /> },
      { id: "laptimer", title: "ラップタイマー", icon: "timer", body: <LaptimerApp /> },
      ]} />
  );
}

export function MusicboxApp() {
  return (
    <HubShell storageKey="webos.hub.musicbox.v1" title="音楽小物ボックス" sub="カリンバ・ウクレレ・シンセパッドなど、音楽の小物楽器と道具集" icon="music"
      sections={[
      { id: "pitchtraining", title: "音感トレーニング", icon: "ear", body: <PitchTrainingApp /> },
      { id: "chordplay", title: "コード演奏", icon: "piano", body: <ChordplayApp /> },
      { id: "soundboard", title: "サウンドボード", icon: "layout-grid", body: <SoundboardApp /> },
      { id: "voicefx", title: "ボイスチェンジャー", icon: "mic", body: <VoicefxApp /> },
      { id: "lyricsnote", title: "歌詞メモ", icon: "music", body: <LyricsnoteApp /> },
      { id: "kalimba", title: "カリンバ", icon: "music", body: <KalimbaApp /> },
      { id: "ukulele", title: "ウクレレコード", icon: "music", body: <UkuleleApp /> },
      { id: "synthpad", title: "シンセパッド", icon: "piano", body: <SynthpadApp /> },
      { id: "bpmcounter", title: "BPMカウンター", icon: "drum", body: <BpmcounterApp /> },
      ]} />
  );
}

export function ImageboxApp() {
  return (
    <HubShell storageKey="webos.hub.imagebox.v1" title="画像小物ボックス" sub="ドット絵カメラ・画像スタンプ・色混合など、画像の小物集" icon="image"
      sections={[
      { id: "imgcolorpick", title: "画像カラーピッカー", icon: "crosshair", body: <ImgColorPickApp /> },
      { id: "pixelcam", title: "ドット絵カメラ", icon: "camera", body: <PixelcamApp /> },
      { id: "imagestamp", title: "画像スタンプ", icon: "ticket", body: <ImagestampApp /> },
      { id: "colormix", title: "色混合", icon: "blend", body: <ColormixApp /> },
      ]} />
  );
}
