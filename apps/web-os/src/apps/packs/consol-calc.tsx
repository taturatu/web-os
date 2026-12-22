/**
 * Consolidated hub apps (2026-12-16 catalogue slimming): the small
 * single-purpose apps that used to be separate catalogue entries
 * live here as sections of a hub app. The member components are
 * imported unchanged from their original packs, so every feature
 * and every saved-data key behaves exactly as before.
 */
import { BaseConvApp, EquationApp, FractionApp, GcdLcmApp, PercentApp, PrimesApp, RatioApp, RomanApp } from "./calc";
import { KnitcounterApp, TimelapseApp } from "./daily16";
import { CookingApp, PetAgeApp, ShoeSizeApp } from "./life";
import { CircleApp, GeometryApp, GpaApp, HensachiApp, LogCalcApp, MatrixApp, PointCalcApp, ProbabilityApp, SequenceApp, StatisticsApp, TriangleApp, VectorApp } from "./newcalc";
import { AngleconvApp, DensityApp, EnergyconvApp, PressureconvApp } from "./newtool";
import { TzConvertApp } from "./time";
import { BeadsCalcApp, CandleCalcApp, FabricCalcApp, GaugeCalcApp, PaperbookApp, ResinCalcApp, SoapCalcApp, YarnCalcApp } from "./wave10b";
import { HubShell, PairTabs } from "./hubShell";

export function CraftcalcApp() {
  return (
    <HubShell storageKey="webos.hub.craftcalc.v1" title="手芸計算ボックス" sub="毛糸・布・レジン・キャンドル・石けん・ビーズなど、手芸の材料計算と編み物カウンター" icon="scissors"
      sections={[
      { id: "yarncalc", title: "毛糸の必要量", icon: "ruler", body: <YarnCalcApp /> },
      { id: "fabriccalc", title: "布の用尺", icon: "ruler", body: <FabricCalcApp /> },
      { id: "gaugecalc", title: "編み目ゲージ換算", icon: "ruler", body: <GaugeCalcApp /> },
      { id: "resincalc", title: "レジン液量", icon: "droplets", body: <ResinCalcApp /> },
      { id: "candlecalc", title: "キャンドルの蝋と香料", icon: "flame", body: <CandleCalcApp /> },
      { id: "soapcalc", title: "石けんの苛性ソーダ量", icon: "droplets", body: <SoapCalcApp /> },
      { id: "beadscalc", title: "ビーズ個数見積もり", icon: "grid-3x3", body: <BeadsCalcApp /> },
      { id: "paperbook", title: "紙と封筒の寸法帖", icon: "ruler", body: <PaperbookApp /> },
      { id: "knitcounter", title: "編み物カウンター", icon: "ruler", body: <KnitcounterApp /> },
      ]} />
  );
}

export function MathtoolsApp() {
  return (
    <HubShell storageKey="webos.hub.mathtools.v1" title="数学ツールボックス" sub="分数・方程式・素数・行列・統計など、数学の計算ツール集" icon="sigma"
      sections={[
      { id: "baseconv", title: "進数変換", icon: "binary", body: <BaseConvApp /> },
      { id: "roman", title: "ローマ数字変換", icon: "landmark", body: <RomanApp /> },
      { id: "fraction", title: "分数計算", icon: "divide", body: <FractionApp /> },
      { id: "equation", title: "二次方程式", icon: "radical", body: <EquationApp /> },
      { id: "primes", title: "素数チェッカー", icon: "hash", body: <PrimesApp /> },
      { id: "gcdlcm", title: "公約数・公倍数", icon: "x", body: <GcdLcmApp /> },
      { id: "ratio", title: "比率ソルバー", icon: "scale", body: <RatioApp /> },
      { id: "percent", title: "パーセント計算", icon: "percent", body: <PercentApp /> },
      { id: "matrix", title: "行列計算", icon: "grid-3x3", body: <MatrixApp /> },
      { id: "vector", title: "ベクトル計算", icon: "spline", body: <VectorApp /> },
      { id: "statistics", title: "統計計算", icon: "chart-bar", body: <StatisticsApp /> },
      { id: "probability", title: "確率・組合せ計算", icon: "dices", body: <ProbabilityApp /> },
      { id: "triangle", title: "三角形ソルバー", icon: "triangle", body: <TriangleApp /> },
      { id: "circle", title: "円・扇形計算", icon: "circle", body: <CircleApp /> },
      { id: "geometry", title: "図形の面積・体積", icon: "boxes", body: <GeometryApp /> },
      { id: "gpa", title: "GPA計算", icon: "graduation-cap", body: <GpaApp /> },
      { id: "hensachi", title: "偏差値計算", icon: "trending-up", body: <HensachiApp /> },
      { id: "logcalc", title: "対数計算", icon: "radical", body: <LogCalcApp /> },
      { id: "sequence", title: "数列計算", icon: "list-ordered", body: <SequenceApp /> },
      { id: "pointcalc", title: "ポイント還元計算", icon: "coins", body: <PointCalcApp /> },
      { id: "density", title: "密度計算", icon: "atom", body: <DensityApp /> },
      { id: "timelapse", title: "タイムラプス計算", icon: "camera", body: <TimelapseApp /> },
      ]} />
  );
}

export function ConvboxApp() {
  return (
    <HubShell storageKey="webos.hub.convbox.v1" title="単位・換算ボックス" sub="角度・圧力・エネルギーの変換と、料理・靴サイズ・ペット年齢・時差の換算" icon="ruler"
      sections={[
      { id: "angleconv", title: "角度変換", icon: "triangle", body: <AngleconvApp /> },
      { id: "pressureconv", title: "圧力変換", icon: "gauge", body: <PressureconvApp /> },
      { id: "energyconv", title: "エネルギー変換", icon: "zap", body: <EnergyconvApp /> },
      { id: "cooking", title: "料理の換算", icon: "chef-hat", body: <CookingApp /> },
      { id: "shoesize", title: "サイズ換算（靴）", icon: "pencil-ruler", body: <ShoeSizeApp /> },
      { id: "petage", title: "ペット年齢換算", icon: "paw-print", body: <PetAgeApp /> },
      { id: "tzconvert", title: "タイムゾーン変換", icon: "clock", body: <TzConvertApp /> },
      ]} />
  );
}
