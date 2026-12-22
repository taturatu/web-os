/**
 * Consolidated hub apps (2026-12-16 catalogue slimming): the small
 * single-purpose apps that used to be separate catalogue entries
 * live here as sections of a hub app. The member components are
 * imported unchanged from their original packs, so every feature
 * and every saved-data key behaves exactly as before.
 */
import { IntervalTimerApp } from "./daily1";
import { CaffeineApp } from "./daily12";
import { QuitsmokeApp } from "./daily13";
import { AlcohollogApp } from "./daily14";
import { BiorhythmApp } from "./daily5";
import { ScreentimeApp } from "./daily6";
import { BabylogApp } from "./daily7";
import { BodyFatApp, BpLogApp, PaceApp, SleepCalcApp } from "./health";
import { BalanceApp, BodytempApp, CyclelogApp, HearingApp, HeartrateApp, HospitallogApp, MoodlogApp, PlankApp, RunlogApp, SquatApp, StepslogApp, SymptomApp, VisionApp, YogaApp } from "./newhealth";
import { HydrationApp } from "./daily21";
import { HubShell, PairTabs } from "./hubShell";

export function HealthboxApp() {
  return (
    <HubShell storageKey="webos.hub.healthbox.v1" title="健康ノート" sub="血圧・体温・歩数などの記録と、健康の計算・小物をまとめたノート" icon="heart-pulse"
      sections={[
      { id: "bodyfat", title: "体脂肪率計算", icon: "person-standing", body: <BodyFatApp /> },
      { id: "pace", title: "ランペース計算", icon: "footprints", body: <PaceApp /> },
      { id: "bplog", title: "血圧記録", icon: "heart-pulse", body: <BpLogApp /> },
      { id: "sleepcalc", title: "睡眠サイクル計算", icon: "moon", body: <SleepCalcApp /> },
      { id: "intervaltimer", title: "インターバルタイマー", icon: "repeat", body: <IntervalTimerApp /> },
      { id: "biorhythm", title: "バイオリズム", icon: "activity", body: <BiorhythmApp /> },
      { id: "screentime", title: "スクリーンタイム記録", icon: "monitor", body: <ScreentimeApp /> },
      { id: "babylog", title: "育児記録", icon: "baby", body: <BabylogApp /> },
      { id: "caffeinelog", title: "カフェイン記録", icon: "coffee", body: <CaffeineApp /> },
      { id: "hydration", title: "水分補給トラッカー", icon: "glass-water", body: <HydrationApp /> },
      { id: "quitsmoke", title: "禁煙カウンター", icon: "heart-pulse", body: <QuitsmokeApp /> },
      { id: "alcohollog", title: "お酒・飲酒記録", icon: "wine", body: <AlcohollogApp /> },
      { id: "plank", title: "プランクタイマー", icon: "timer", body: <PlankApp /> },
      { id: "runlog", title: "ランニング記録", icon: "footprints", body: <RunlogApp /> },
      { id: "cyclelog", title: "サイクリング記録", icon: "footprints", body: <CyclelogApp /> },
      { id: "moodlog", title: "気分記録", icon: "cloud-sun", body: <MoodlogApp /> },
      { id: "symptom", title: "体調メモ", icon: "stethoscope", body: <SymptomApp /> },
      { id: "hospitallog", title: "通院記録", icon: "stethoscope", body: <HospitallogApp /> },
      { id: "vision", title: "視力チェック", icon: "eye", body: <VisionApp /> },
      { id: "hearing", title: "聴力チェック", icon: "ear", body: <HearingApp /> },
      { id: "bodytemp", title: "体温記録", icon: "thermometer", body: <BodytempApp /> },
      { id: "heartrate", title: "心拍メモ", icon: "heart-pulse", body: <HeartrateApp /> },
      { id: "stepslog", title: "歩数記録", icon: "footprints", body: <StepslogApp /> },
      { id: "yoga", title: "ヨガガイド", icon: "person-standing", body: <YogaApp /> },
      { id: "balance", title: "バランスチェック", icon: "scale", body: <BalanceApp /> },
      { id: "squat", title: "スクワットカウンター", icon: "activity", body: <SquatApp /> },
      ]} />
  );
}
